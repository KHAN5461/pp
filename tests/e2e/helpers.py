"""Shared helpers, fixtures, server lifecycle, and WCAG/DOM auditors for Morph E2E."""

from __future__ import annotations

import functools
import http.server
import json
import mimetypes
import os
import re
import signal
import socket
import socketserver
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Callable, Optional

from playwright.sync_api import Browser, BrowserContext, Locator, Page

SHADOW_HOST = "#visual-react-editor-root"
PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_VIEWPORT = {"width": 1280, "height": 720}
POPUP_VIEWPORT = {"width": 380, "height": 600}

# Register MIME types not always present in minimal container images.
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("application/javascript", ".mjs")
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
mimetypes.add_type("application/json", ".json")

# Known benign external font warnings when running offline in sandboxed CI.
_IGNORED_CONSOLE_SUBSTRINGS = (
    "fonts.googleapis.com",
    "fonts.gstatic.com",
)


class SkipTest(Exception):
    """Raised by a test when it does not apply to the active runner mode."""


@dataclass
class TestResult:
    tier: int
    name: str
    status: str  # "PASS" | "FAIL" | "SKIP" | "ERROR"
    duration_ms: int
    message: str = ""
    details: dict[str, Any] = field(default_factory=dict)
    screenshot: Optional[str] = None


@dataclass
class RunContext:
    browser: Browser
    base_url: str
    mode: str  # "sandbox" | "dist"
    timeout_ms: int = 15000
    screenshots_dir: Optional[Path] = None
    dist_dir: Path = PROJECT_ROOT / "dist"
    current_test_name: str = ""
    last_screenshot: Optional[str] = None


TestFn = Callable[[RunContext], None]


def register_test(tier: int, name: str, *, modes: tuple[str, ...] = ("sandbox",)):
    """Attach metadata to an E2E test function."""

    def decorator(fn: TestFn) -> TestFn:
        setattr(fn, "_morph_e2e_meta", {"tier": tier, "name": name, "modes": modes})
        return fn

    return decorator


class ErrorTracker:
    """Collects uncaught page errors and console.error messages for a Page."""

    def __init__(self, page: Page) -> None:
        self.page_errors: list[str] = []
        self.console_errors: list[str] = []
        self.ignored_console_errors: list[str] = []
        page.on("pageerror", self._on_page_error)
        page.on("console", self._on_console)

    def _on_page_error(self, err: Any) -> None:
        self.page_errors.append(str(err))

    def _on_console(self, msg: Any) -> None:
        if msg.type != "error":
            return
        text = msg.text or ""
        if any(tok in text for tok in _IGNORED_CONSOLE_SUBSTRINGS):
            self.ignored_console_errors.append(text)
            return
        # Also ignore Chrome's generic failed-to-load-resource for blocked Google Fonts offline.
        loc = msg.location or {}
        url = loc.get("url", "") if isinstance(loc, dict) else ""
        if any(tok in url for tok in _IGNORED_CONSOLE_SUBSTRINGS):
            self.ignored_console_errors.append(f"{text} ({url})")
            return
        self.console_errors.append(text)

    def assert_clean(self, label: str = "") -> None:
        prefix = f"[{label}] " if label else ""
        if self.page_errors:
            raise AssertionError(
                f"{prefix}Uncaught pageerror(s): {self.page_errors[:5]}"
            )
        if self.console_errors:
            raise AssertionError(
                f"{prefix}console.error(s): {self.console_errors[:5]}"
            )


def pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def wait_for_http_ready(url: str, timeout_s: float = 35.0) -> None:
    deadline = time.monotonic() + timeout_s
    last_err: Optional[Exception] = None
    while time.monotonic() < deadline:
        try:
            with urllib.request.urlopen(url, timeout=2.0) as resp:
                if 200 <= resp.status < 400:
                    return
        except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as exc:
            last_err = exc
        time.sleep(0.2)
    raise RuntimeError(f"Server at {url} did not become ready within {timeout_s}s: {last_err}")


class ViteDevServer:
    """Starts Vite dev server in a dedicated process group and always cleans it up."""

    def __init__(self, cwd: Path = PROJECT_ROOT, timeout_s: float = 35.0) -> None:
        self.cwd = cwd
        self.timeout_s = timeout_s
        self.port = pick_free_port()
        self.base_url = f"http://127.0.0.1:{self.port}"
        self._proc: Optional[subprocess.Popen[str]] = None
        self._log_lines: list[str] = []
        self._drain_thread: Optional[threading.Thread] = None

    def _drain_stdout(self) -> None:
        if not self._proc or not self._proc.stdout:
            return
        for line in self._proc.stdout:
            self._log_lines.append(line.rstrip())
            if len(self._log_lines) > 200:
                self._log_lines.pop(0)

    def __enter__(self) -> "ViteDevServer":
        cmd = [
            "npx",
            "vite",
            "--host",
            "127.0.0.1",
            "--port",
            str(self.port),
            "--strictPort",
        ]
        self._proc = subprocess.Popen(
            cmd,
            cwd=str(self.cwd),
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            start_new_session=True,
            env={**os.environ, "BROWSER": "none"},
        )
        self._drain_thread = threading.Thread(target=self._drain_stdout, daemon=True)
        self._drain_thread.start()
        try:
            wait_for_http_ready(self.base_url + "/", timeout_s=self.timeout_s)
        except Exception as exc:
            tail = "\n".join(self._log_lines[-30:])
            self.stop()
            raise RuntimeError(f"Vite failed to start on {self.base_url}: {exc}\n{tail}") from exc
        return self

    def stop(self) -> None:
        proc = self._proc
        if proc is None:
            return
        self._proc = None
        try:
            pgid = os.getpgid(proc.pid)
        except ProcessLookupError:
            return
        try:
            os.killpg(pgid, signal.SIGTERM)
            proc.wait(timeout=5.0)
        except subprocess.TimeoutExpired:
            try:
                os.killpg(pgid, signal.SIGKILL)
                proc.wait(timeout=3.0)
            except (ProcessLookupError, subprocess.TimeoutExpired):
                pass
        except ProcessLookupError:
            pass

    def __exit__(self, *_: object) -> None:
        self.stop()


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args: Any) -> None:  # noqa: A002
        return


class _ReusableThreadingHTTPServer(socketserver.ThreadingMixIn, http.server.HTTPServer):
    allow_reuse_address = True
    daemon_threads = True


class DistStaticServer:
    """Serves built dist/ directory on an ephemeral loopback port."""

    def __init__(self, directory: Path = PROJECT_ROOT / "dist", timeout_s: float = 10.0) -> None:
        self.directory = directory
        self.timeout_s = timeout_s
        self.port = pick_free_port()
        self.base_url = f"http://127.0.0.1:{self.port}"
        self._httpd: Optional[_ReusableThreadingHTTPServer] = None
        self._thread: Optional[threading.Thread] = None

    def __enter__(self) -> "DistStaticServer":
        if not self.directory.is_dir():
            raise RuntimeError(f"dist directory does not exist: {self.directory}")
        handler = functools.partial(_QuietHandler, directory=str(self.directory))
        self._httpd = _ReusableThreadingHTTPServer(("127.0.0.1", self.port), handler)
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._thread.start()
        wait_for_http_ready(self.base_url + "/popup.html", timeout_s=self.timeout_s)
        return self

    def __exit__(self, *_: object) -> None:
        if self._httpd is not None:
            self._httpd.shutdown()
            self._httpd.server_close()
            self._httpd = None
        if self._thread is not None:
            self._thread.join(timeout=3.0)
            self._thread = None


class _FailureAwareContext:
    """Thin proxy around BrowserContext that saves a failure PNG before closing."""

    def __init__(self, inner: BrowserContext, page: Page, ctx: RunContext) -> None:
        self._inner = inner
        self._page = page
        self._ctx = ctx

    def __getattr__(self, name: str) -> Any:
        return getattr(self._inner, name)

    def close(self) -> None:
        exc_type = sys.exc_info()[0]
        if (
            exc_type is not None
            and exc_type is not SkipTest
            and self._ctx.screenshots_dir is not None
            and self._ctx.last_screenshot is None
        ):
            self._ctx.last_screenshot = capture_failure_screenshot(
                self._page, self._ctx.screenshots_dir, self._ctx.current_test_name or "failure"
            )
        self._inner.close()


def new_context_and_page(
    ctx: RunContext,
    *,
    viewport: Optional[dict[str, int]] = None,
    reduced_motion: str = "no-preference",
    color_scheme: str = "dark",
) -> tuple[Any, Page, ErrorTracker]:
    bctx = ctx.browser.new_context(
        viewport=viewport or DEFAULT_VIEWPORT,
        reduced_motion=reduced_motion,
        color_scheme=color_scheme,
    )
    bctx.set_default_timeout(ctx.timeout_ms)
    page = bctx.new_page()
    tracker = ErrorTracker(page)
    return _FailureAwareContext(bctx, page, ctx), page, tracker


def capture_failure_screenshot(
    page: Optional[Page], screenshots_dir: Optional[Path], test_name: str
) -> Optional[str]:
    if page is None or screenshots_dir is None:
        return None
    try:
        screenshots_dir.mkdir(parents=True, exist_ok=True)
        safe = re.sub(r"[^a-zA-Z0-9_-]+", "_", test_name)
        out = screenshots_dir / f"{safe}.png"
        page.screenshot(path=str(out), full_page=False)
        return str(out)
    except Exception:
        return None


# ---------------------------------------------------------------------------
# Shadow DOM & Morph surface helpers
# ---------------------------------------------------------------------------


def shadow_root(page: Page) -> Locator:
    """Return Playwright locator rooted at Morph's open Shadow DOM host."""
    return page.locator(SHADOW_HOST)


def wait_for_shadow_host(page: Page, timeout_ms: int = 12000) -> None:
    page.wait_for_function(
        """(sel) => {
            const h = document.querySelector(sel);
            return Boolean(h && h.shadowRoot);
        }""",
        arg=SHADOW_HOST,
        timeout=timeout_ms,
    )


def get_morph_theme(page: Page) -> Optional[str]:
    return page.evaluate(
        """(sel) => {
            const h = document.querySelector(sel);
            const root = h && h.shadowRoot;
            const themed = root && root.querySelector('[data-theme]');
            return themed ? themed.getAttribute('data-theme') : null;
        }""",
        SHADOW_HOST,
    )


def open_studio(page: Page, base_url: str, *, preset: str = "saas", extra_query: str = "") -> None:
    qs = f"?preset={preset}&mode=studio"
    if extra_query:
        qs += f"&{extra_query.lstrip('&')}"
    page.goto(f"{base_url}/{qs}", wait_until="domcontentloaded")
    wait_for_shadow_host(page)
    sr = shadow_root(page)
    sr.get_by_role("toolbar", name="Morph Canvas Controls").wait_for(state="visible")


def open_lens(page: Page, base_url: str, *, preset: str = "saas", tab: str = "audit") -> None:
    page.goto(f"{base_url}/?preset={preset}&mode=lens&tab={tab}", wait_until="domcontentloaded")
    wait_for_shadow_host(page)
    shadow_root(page).locator('[aria-label="Morph Lens"]').wait_for(state="visible")


def press_mod(page: Page, key: str) -> None:
    """Send Mod+<key> (Control on Linux)."""
    page.keyboard.press(f"Control+{key}")


def open_command_palette(page: Page) -> Locator:
    # Click safe neutral area inside shadow or just press Ctrl+K on window.
    press_mod(page, "k")
    dialog = shadow_root(page).get_by_role("dialog", name="Morph Command Palette")
    dialog.wait_for(state="visible")
    return dialog


def run_palette_command(page: Page, query: str, button_name_pattern: str | re.Pattern[str]) -> None:
    dialog = open_command_palette(page)
    search = dialog.locator("input").first
    search.fill(query)
    if isinstance(button_name_pattern, str):
        item = dialog.get_by_role("button", name=re.compile(re.escape(button_name_pattern), re.I)).first
    else:
        item = dialog.get_by_role("button", name=button_name_pattern).first
    item.wait_for(state="visible")
    item.click()


def toggle_theme_via_palette(page: Page, target: str) -> None:
    assert target in ("light", "dark")
    current = get_morph_theme(page)
    if current == target:
        return
    if target == "light":
        run_palette_command(page, "light", re.compile(r"Switch to Light", re.I))
    else:
        run_palette_command(page, "dark", re.compile(r"Switch to Dark", re.I))
    page.wait_for_function(
        """([sel, want]) => {
            const h = document.querySelector(sel);
            const t = h && h.shadowRoot && h.shadowRoot.querySelector('[data-theme]');
            return Boolean(t && t.getAttribute('data-theme') === want);
        }""",
        arg=[SHADOW_HOST, target],
    )


def select_sandbox_element(page: Page, selector: str = "main h1") -> Locator:
    target = page.locator(selector).first
    target.wait_for(state="visible")
    target.scroll_into_view_if_needed()
    box = target.bounding_box()
    if box is None:
        raise AssertionError(f"Element {selector!r} has no bounding box")
    # Click center with mouse so page-bridge captures the hit-test accurately.
    page.mouse.click(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    sr = shadow_root(page)
    tablist = sr.get_by_role("tablist", name="Inspector views")
    inspector_btn = sr.get_by_role("button", name="Inspector", exact=True)
    # Single-click intentionally opens SelectionMiniToolbar first; open InspectorDock if not already visible.
    inspector_btn.or_(tablist).first.wait_for(state="visible")
    if not tablist.is_visible():
        inspector_btn.click()
    tablist.wait_for(state="visible")
    return target


def ensure_inspector_tab(page: Page, tab_name: str) -> Locator:
    tablist = shadow_root(page).get_by_role("tablist", name="Inspector views")
    tablist.wait_for(state="visible")
    if tab_name.lower() == "changes":
        tab = tablist.get_by_role("tab", name=re.compile(r"^Changes(\s*\(\d+\))?$"))
    else:
        tab = tablist.get_by_role("tab", name=tab_name, exact=True)
    tab.click()
    return tab


def get_changes_badge_count(page: Page) -> int:
    tablist = shadow_root(page).get_by_role("tablist", name="Inspector views")
    text = tablist.get_by_role("tab", name=re.compile(r"^Changes")).inner_text()
    m = re.search(r"\((\d+)\)", text)
    return int(m.group(1)) if m else 0


def expand_inspector_section_if_collapsed(page: Page, section_name: str) -> None:
    btn = shadow_root(page).get_by_role("button", name=section_name, exact=True).first
    if btn.count() > 0 and btn.get_attribute("aria-expanded") == "false":
        btn.click()


def apply_inspector_border_radius(page: Page, value: str = "24px") -> None:
    ensure_inspector_tab(page, "Design")
    expand_inspector_section_if_collapsed(page, "Frame")
    inp = shadow_root(page).get_by_label("Border radius", exact=True)
    inp.wait_for(state="visible")
    inp.fill(value)
    inp.press("Enter")
    inp.dispatch_event("change")


def apply_inspector_opacity(page: Page, value: str = "0.75") -> None:
    ensure_inspector_tab(page, "Design")
    expand_inspector_section_if_collapsed(page, "Frame")
    inp = shadow_root(page).get_by_label("Opacity", exact=True)
    inp.wait_for(state="visible")
    inp.fill(value)
    inp.press("Enter")
    inp.dispatch_event("change")


def get_computed_styles(page: Page, selector: str, props: list[str]) -> dict[str, str]:
    return page.evaluate(
        """([sel, propList]) => {
            const el = document.querySelector(sel);
            if (!el) return {};
            const cs = getComputedStyle(el);
            const out = {};
            for (const p of propList) out[p] = cs.getPropertyValue(p) || cs[p] || '';
            return out;
        }""",
        [selector, props],
    )


def wait_for_lens_scan_complete(page: Page, timeout_ms: int = 12000) -> None:
    page.wait_for_function(
        """(sel) => {
            const h = document.querySelector(sel);
            const root = h && h.shadowRoot;
            if (!root) return false;
            const lens = root.querySelector('[aria-label="Morph Lens"]');
            if (!lens) return false;
            const txt = lens.textContent || '';
            return /\\b\\d{1,3}\\/100\\b/.test(txt) || /Scanning/i.test(txt) === false;
        }""",
        arg=SHADOW_HOST,
        timeout=timeout_ms,
    )
    # Give React one frame to settle scan score text.
    page.wait_for_timeout(350)


# ---------------------------------------------------------------------------
# Accessibility, focus trap, WCAG 2.2 AA contrast & layout audits
# ---------------------------------------------------------------------------


def parse_css_rgba(color: str) -> tuple[float, float, float, float]:
    s = color.strip().lower()
    m = re.match(r"rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:\s*[,/]\s*([\d.]+))?\s*\)", s)
    if not m:
        return (0.0, 0.0, 0.0, 0.0)
    r, g, b = float(m.group(1)), float(m.group(2)), float(m.group(3))
    a = float(m.group(4)) if m.group(4) is not None else 1.0
    return (r, g, b, a)


def relative_luminance(rgb: tuple[float, float, float]) -> float:
    def channel(v: float) -> float:
        c = max(0.0, min(1.0, v / 255.0))
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4

    return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2])


def contrast_ratio(fg_rgba: tuple[float, float, float, float], bg_rgb: tuple[float, float, float]) -> float:
    a = max(0.0, min(1.0, fg_rgba[3]))
    eff_fg = (
        fg_rgba[0] * a + bg_rgb[0] * (1 - a),
        fg_rgba[1] * a + bg_rgb[1] * (1 - a),
        fg_rgba[2] * a + bg_rgb[2] * (1 - a),
    )
    l1 = relative_luminance(eff_fg)
    l2 = relative_luminance(bg_rgb)
    hi, lo = max(l1, l2), min(l1, l2)
    return (hi + 0.05) / (lo + 0.05)


_WCAG_SAMPLER_JS = """([hostSelector, inShadow, checkPlaceholders]) => {
    function parseRgba(str) {
        if (!str) return null;
        const s = str.trim().toLowerCase();
        if (s === 'transparent') return [0, 0, 0, 0];
        const m = s.match(/rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:\\s*[,/]\\s*([\\d.]+))?\\s*\\)/);
        if (!m) return null;
        return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), m[4] !== undefined ? parseFloat(m[4]) : 1];
    }
    function blend(top, bot) {
        const a = top[3];
        const outA = a + bot[3] * (1 - a);
        if (outA <= 0) return [0, 0, 0, 0];
        return [
            (top[0] * a + bot[0] * bot[3] * (1 - a)) / outA,
            (top[1] * a + bot[1] * bot[3] * (1 - a)) / outA,
            (top[2] * a + bot[2] * bot[3] * (1 - a)) / outA,
            outA,
        ];
    }
    function lum(c) {
        const ch = (v) => {
            const x = Math.max(0, Math.min(1, v / 255));
            return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2]);
    }
    function ratio(fg, bg) {
        const effFg = blend(fg, [bg[0], bg[1], bg[2], 1]);
        const l1 = lum(effFg);
        const l2 = lum(bg);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function parseZIndex(cs) {
        if (!cs.zIndex || cs.zIndex === 'auto') return 0;
        const n = parseInt(cs.zIndex, 10);
        return Number.isNaN(n) ? 0 : n;
    }
    function effectiveBg(el) {
        const rect = el.getBoundingClientRect();
        const cx = rect.left + rect.width / 2;
        const cy = rect.top + rect.height / 2;
        const stack = [];
        let cur = el;
        let childFrom = null;
        while (cur) {
            if (cur instanceof Element) {
                const cs = getComputedStyle(cur);
                if (childFrom && cs.position !== 'static') {
                    const childCs = getComputedStyle(childFrom);
                    const childZ = childCs.position !== 'static' ? parseZIndex(childCs) : 0;
                    const children = cur.children;
                    for (let i = children.length - 1; i >= 0; i--) {
                        const sib = children[i];
                        if (sib === childFrom) continue;
                        if (sib.getAttribute('aria-hidden') !== 'true') continue;
                        if (!sib.classList.contains('morph-segmented-indicator')) continue;
                        const sibCs = getComputedStyle(sib);
                        if (sibCs.position === 'static' || sibCs.display === 'none' || sibCs.visibility === 'hidden') continue;
                        const sibOp = parseFloat(sibCs.opacity);
                        if (Number.isNaN(sibOp) || sibOp < 0.05) continue;
                        const sibZ = parseZIndex(sibCs);
                        if (sibZ > childZ) continue;
                        if (sibZ === childZ && (sib.compareDocumentPosition(childFrom) & Node.DOCUMENT_POSITION_PRECEDING)) continue;
                        const sr = sib.getBoundingClientRect();
                        if (cx >= sr.left && cx <= sr.right && cy >= sr.top && cy <= sr.bottom) {
                            const sbg = parseRgba(sibCs.backgroundColor);
                            if (sbg && sbg[3] > 0) {
                                const effA = Math.min(1, sbg[3] * sibOp);
                                stack.push([sbg[0], sbg[1], sbg[2], effA]);
                                if (effA >= 0.999) {
                                    cur = null;
                                    break;
                                }
                            }
                        }
                    }
                    if (!cur) break;
                }
                const bg = parseRgba(cs.backgroundColor);
                if (bg && bg[3] > 0) stack.push(bg);
                if (bg && bg[3] >= 0.999) break;
            }
            if (cur.parentElement) {
                childFrom = cur;
                cur = cur.parentElement;
            } else {
                const root = cur.getRootNode && cur.getRootNode();
                if (root && root instanceof ShadowRoot) {
                    childFrom = null;
                    cur = root.host;
                } else break;
            }
        }
        let acc = [14, 15, 18, 1];
        for (let i = stack.length - 1; i >= 0; i--) {
            acc = blend(stack[i], acc);
        }
        return acc;
    }
    function isVisible(el) {
        let cur = el;
        while (cur) {
            if (cur instanceof Element) {
                const cs = getComputedStyle(cur);
                if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) return false;
            }
            if (cur.parentElement) {
                cur = cur.parentElement;
            } else {
                const root = cur.getRootNode && cur.getRootNode();
                if (root && root instanceof ShadowRoot) cur = root.host;
                else break;
            }
        }
        const r = el.getBoundingClientRect();
        return r.width > 1 && r.height > 1;
    }

    let root = document;
    if (inShadow) {
        const host = document.querySelector(hostSelector);
        if (!host || !host.shadowRoot) return { checked: 0, violations: [] };
        root = host.shadowRoot;
    }

    const candidates = root.querySelectorAll(
        'button, [role="tab"], input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, select, span, p, a, label'
    );
    const violations = [];
    let checked = 0;

    for (const el of candidates) {
        if (!isVisible(el)) continue;
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
        if (el.closest('[aria-hidden="true"], button:disabled, [aria-disabled="true"]')) continue;
        const cs = getComputedStyle(el);
        const bg = effectiveBg(el);

        // Audit visible text controls, primary buttons, emerald CTAs, active tabs, inputs, and direct-text spans/p/a/label.
        const tag = el.tagName.toLowerCase();
        const isInput = tag === 'input' || tag === 'textarea' || tag === 'select';
        const isInlineTextTag = tag === 'span' || tag === 'p' || tag === 'a' || tag === 'label';
        const directText = isInlineTextTag
            ? Array.from(el.childNodes)
                .filter((n) => n.nodeType === 3)
                .map((n) => (n.textContent || '').trim())
                .filter(Boolean)
                .join(' ')
            : '';
        const text = isInput
            ? (el.value || el.getAttribute('placeholder') || '')
            : isInlineTextTag
                ? directText
                : (el.textContent || '').trim();
        const fg = parseRgba(cs.color);

        if (fg && text.length > 0 && !isInput) {
            const ownBg = parseRgba(cs.backgroundColor);
            const hasSolidBg = ownBg && ownBg[3] >= 0.6;
            const isTabActive = el.getAttribute('role') === 'tab' && el.getAttribute('aria-selected') === 'true';
            const cls = typeof el.className === 'string' ? el.className : '';
            const isColoredText = /text-(primary|emerald|amber|rose|blue|red|#)/.test(cls);
            const shouldAudit = isInlineTextTag
                ? directText.length > 0
                : (hasSolidBg || isTabActive || isColoredText);
            if (shouldAudit) {
                const fontSize = parseFloat(cs.fontSize) || 14;
                const fontWeight = parseInt(cs.fontWeight, 10) || 400;
                const isLarge = fontSize >= 24 || (fontSize >= 18.67 && fontWeight >= 700);
                const threshold = isLarge ? 3.0 : 4.5;
                const r = ratio(fg, bg);
                checked += 1;
                if (r < threshold) {
                    violations.push({
                        kind: 'text',
                        tag,
                        text: text.slice(0, 48),
                        fg: cs.color,
                        bg: `rgb(${Math.round(bg[0])}, ${Math.round(bg[1])}, ${Math.round(bg[2])})`,
                        ratio: Number(r.toFixed(2)),
                        threshold,
                        ariaLabel: el.getAttribute('aria-label') || '',
                    });
                }
            }
        }

        if (isInput && fg && (el.value || '').length > 0) {
            const r = ratio(fg, bg);
            checked += 1;
            if (r < 4.5) {
                violations.push({
                    kind: 'input-value',
                    tag,
                    text: (el.value || '').slice(0, 32),
                    fg: cs.color,
                    bg: `rgb(${Math.round(bg[0])}, ${Math.round(bg[1])}, ${Math.round(bg[2])})`,
                    ratio: Number(r.toFixed(2)),
                    threshold: 4.5,
                    ariaLabel: el.getAttribute('aria-label') || '',
                });
            }
        }

        if (checkPlaceholders && (tag === 'input' || tag === 'textarea') && el.getAttribute('placeholder')) {
            const pcs = getComputedStyle(el, '::placeholder');
            const pfg = parseRgba(pcs.color);
            if (pfg) {
                const r = ratio(pfg, bg);
                checked += 1;
                if (r < 4.5) {
                    violations.push({
                        kind: 'placeholder',
                        tag,
                        text: el.getAttribute('placeholder').slice(0, 48),
                        fg: pcs.color,
                        bg: `rgb(${Math.round(bg[0])}, ${Math.round(bg[1])}, ${Math.round(bg[2])})`,
                        ratio: Number(r.toFixed(2)),
                        threshold: 4.5,
                        ariaLabel: el.getAttribute('aria-label') || '',
                    });
                }
            }
        }
    }
    return { checked, violations };
}"""


def audit_wcag_contrast(
    page: Page, *, in_shadow: bool = True, check_placeholders: bool = True
) -> dict[str, Any]:
    return page.evaluate(_WCAG_SAMPLER_JS, [SHADOW_HOST, in_shadow, check_placeholders])


def run_focus_trap_check(
    page: Page, dialog_aria_label: str, *, steps: int = 12, in_shadow: bool = True
) -> list[str]:
    """Press Tab and Shift+Tab `steps` times; return list of escaped element descriptions."""
    escapes: list[str] = []

    def check_active(direction: str, idx: int) -> None:
        info = page.evaluate(
            """([hostSel, label, useShadow]) => {
                const root = useShadow
                    ? document.querySelector(hostSel)?.shadowRoot
                    : document;
                if (!root) return { inside: false, desc: '<no-root>' };
                const dialog = root.querySelector(`[role="dialog"][aria-label="${label}"]`);
                if (!dialog) return { inside: false, desc: '<dialog-missing>' };
                const active = useShadow ? root.activeElement : document.activeElement;
                if (!active) return { inside: false, desc: `<none> (doc.active=${document.activeElement?.tagName})` };
                const inside = dialog.contains(active);
                const desc = `${active.tagName.toLowerCase()}[aria-label="${active.getAttribute?.('aria-label') || ''}"]`;
                return { inside, desc };
            }""",
            [SHADOW_HOST, dialog_aria_label, in_shadow],
        )
        if not info.get("inside"):
            escapes.append(f"{direction}#{idx}: escaped to {info.get('desc')}")

    for i in range(1, steps + 1):
        page.keyboard.press("Tab")
        check_active("Tab", i)
    for i in range(1, steps + 1):
        page.keyboard.press("Shift+Tab")
        check_active("Shift+Tab", i)
    return escapes


def check_undefined_token_classes(page: Page) -> list[str]:
    return page.evaluate(
        """(hostSel) => {
            const bad = ['text-on-primary-container'];
            const hits = [];
            const roots = [document];
            const host = document.querySelector(hostSel);
            if (host && host.shadowRoot) roots.push(host.shadowRoot);
            for (const r of roots) {
                for (const cls of bad) {
                    const els = r.querySelectorAll(`.${cls}`);
                    for (const el of els) {
                        hits.push(`${cls} on <${el.tagName.toLowerCase()}> "${(el.textContent || '').trim().slice(0, 32)}"`);
                    }
                }
            }
            return hits;
        }""",
        SHADOW_HOST,
    )


def assert_no_horizontal_overflow(page: Page, label: str = "") -> None:
    res = page.evaluate(
        """(hostSel) => {
            const docOverflow = document.documentElement.scrollWidth - window.innerWidth;
            const clipped = [];
            const host = document.querySelector(hostSel);
            const root = host && host.shadowRoot;
            if (root) {
                const panels = root.querySelectorAll('[aria-label="Morph Lens"], [role="dialog"], [role="toolbar"][aria-label="Morph Canvas Controls"]');
                for (const p of panels) {
                    const cs = getComputedStyle(p);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
                    const r = p.getBoundingClientRect();
                    if (r.width < 4 || r.height < 4) continue;
                    if (r.right > window.innerWidth + 2 || r.left < -2 || r.bottom > window.innerHeight + 2) {
                        clipped.push({
                            label: p.getAttribute('aria-label') || p.tagName.toLowerCase(),
                            left: Math.round(r.left),
                            right: Math.round(r.right),
                            bottom: Math.round(r.bottom),
                            vw: window.innerWidth,
                            vh: window.innerHeight,
                        });
                    }
                }
            }
            return { docOverflow, clipped };
        }""",
        SHADOW_HOST,
    )
    prefix = f"[{label}] " if label else ""
    if res["docOverflow"] > 1:
        raise AssertionError(f"{prefix}Horizontal scrollbar detected: overflow={res['docOverflow']}px")
    if res["clipped"]:
        raise AssertionError(f"{prefix}Clipped Morph panel(s) outside viewport: {res['clipped']}")


def parse_duration_ms(value: str) -> float:
    """Parse CSS animation/transition duration list and return maximum duration in ms."""
    max_ms = 0.0
    for part in (value or "").split(","):
        p = part.strip().lower()
        if not p or p == "none":
            continue
        if p.endswith("ms"):
            try:
                max_ms = max(max_ms, float(p[:-2]))
            except ValueError:
                pass
        elif p.endswith("s"):
            try:
                max_ms = max(max_ms, float(p[:-1]) * 1000.0)
            except ValueError:
                pass
    return max_ms


def rect_overlap_area(a: dict[str, float], b: dict[str, float]) -> float:
    x1 = max(a["x"], b["x"])
    y1 = max(a["y"], b["y"])
    x2 = min(a["x"] + a["width"], b["x"] + b["width"])
    y2 = min(a["y"] + a["height"], b["y"] + b["height"])
    if x2 <= x1 or y2 <= y1:
        return 0.0
    return (x2 - x1) * (y2 - y1)


def sample_top_center_pills(page: Page) -> list[dict[str, Any]]:
    return page.evaluate(
        """(hostSel) => {
            const host = document.querySelector(hostSel);
            const root = host && host.shadowRoot;
            if (!root) return [];
            const vw = window.innerWidth;
            const out = [];
            const nodes = root.querySelectorAll('[role="status"], [role="alert"], button[aria-label="Dismiss highlights"]');
            for (const el of nodes) {
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
                const r = el.getBoundingClientRect();
                if (r.width < 10 || r.height < 10) continue;
                // Only count floating pills inside top-center region (top 160px, center 60%).
                const cx = r.left + r.width / 2;
                if (r.top >= 0 && r.top <= 160 && cx >= vw * 0.2 && cx <= vw * 0.8) {
                    out.push({
                        text: (el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 60),
                        x: r.left,
                        y: r.top,
                        width: r.width,
                        height: r.height,
                    });
                }
            }
            return out;
        }""",
        SHADOW_HOST,
    )


def sample_panel_luminance(page: Page, selector: str) -> Optional[float]:
    rgba = page.evaluate(
        """([hostSel, sel]) => {
            const root = document.querySelector(hostSel)?.shadowRoot;
            if (!root) return null;
            const el = root.querySelector(sel);
            if (!el) return null;
            let cur = el;
            while (cur) {
                if (cur instanceof Element) {
                    const bg = getComputedStyle(cur).backgroundColor;
                    const m = bg.match(/rgba?\\(\\s*([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:\\s*[,/]\\s*([\\d.]+))?\\s*\\)/);
                    if (m) {
                        const a = m[4] !== undefined ? parseFloat(m[4]) : 1;
                        if (a >= 0.5) return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), a];
                    }
                }
                cur = cur.parentElement;
            }
            return null;
        }""",
        [SHADOW_HOST, selector],
    )
    if not rgba:
        return None
    return relative_luminance((rgba[0], rgba[1], rgba[2]))


def check_reduced_motion_active(page: Page, *, in_shadow: bool = True) -> list[dict[str, Any]]:
    """Return Morph elements whose CSS animation/transition exceeds 10ms under reduced motion."""
    return page.evaluate(
        """([hostSel, useShadow]) => {
            function maxDur(str) {
                let m = 0;
                for (const part of (str || '').split(',')) {
                    const p = part.trim().toLowerCase();
                    if (!p) continue;
                    if (p.endsWith('ms')) m = Math.max(m, parseFloat(p) || 0);
                    else if (p.endsWith('s')) m = Math.max(m, (parseFloat(p) || 0) * 1000);
                }
                return m;
            }
            const root = useShadow ? document.querySelector(hostSel)?.shadowRoot : document;
            if (!root) return [];
            const offenders = [];
            const els = root.querySelectorAll('*');
            for (const el of els) {
                const cs = getComputedStyle(el);
                const animName = cs.animationName;
                const animDur = maxDur(cs.animationDuration);
                const transDur = maxDur(cs.transitionDuration);
                const cls = typeof el.className === 'string' ? el.className : '';
                const hasAnim = animName && animName !== 'none' && animDur > 15;
                // Only flag transitions > 15ms on animated/morph utility classes or buttons when reduced motion is active.
                const hasLongTrans = transDur > 15 && (/animate-|morph-|transition/.test(cls));
                if (hasAnim || hasLongTrans) {
                    offenders.push({
                        tag: el.tagName.toLowerCase(),
                        cls: cls.slice(0, 60),
                        animationName: animName,
                        animationDuration: cs.animationDuration,
                        transitionDuration: cs.transitionDuration,
                    });
                    if (offenders.length >= 15) break;
                }
            }
            return offenders;
        }""",
        [SHADOW_HOST, in_shadow],
    )


def assert_zero_overlap(page: Page, label: str = "") -> None:
    """Assert major visible Morph floating surfaces do not collide (AABB) or exit viewport."""
    result = page.evaluate(
        """(hostSel) => {
            const host = document.querySelector(hostSel);
            const root = host && host.shadowRoot;
            if (!root) return { rects: [], overlaps: [], outOfBounds: [] };
            const selectors = [
                '[role="toolbar"][aria-label="Morph Canvas Controls"]',
                '[aria-label="Morph Lens"]',
                '[aria-label="Inspector"]',
                '[role="dialog"][aria-label="Ask Morph"]',
                '[role="toolbar"][aria-label="Selection quick actions"]',
            ];
            const rects = [];
            for (const sel of selectors) {
                for (const el of root.querySelectorAll(sel)) {
                    const cs = getComputedStyle(el);
                    if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
                    const r = el.getBoundingClientRect();
                    if (r.width < 8 || r.height < 8) continue;
                    rects.push({
                        label: el.getAttribute('aria-label') || sel,
                        x: r.left,
                        y: r.top,
                        width: r.width,
                        height: r.height,
                        right: r.right,
                        bottom: r.bottom,
                    });
                }
            }
            const overlaps = [];
            for (let i = 0; i < rects.length; i++) {
                for (let j = i + 1; j < rects.length; j++) {
                    const a = rects[i];
                    const b = rects[j];
                    const ix = Math.max(0, Math.min(a.right, b.right) - Math.max(a.x, b.x));
                    const iy = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.y, b.y));
                    if (ix > 2 && iy > 2) {
                        overlaps.push({ a: a.label, b: b.label, area: Math.round(ix * iy) });
                    }
                }
            }
            const outOfBounds = [];
            for (const r of rects) {
                if (r.x < -2 || r.right > window.innerWidth + 2 || r.bottom > window.innerHeight + 2) {
                    outOfBounds.push({
                        label: r.label,
                        left: Math.round(r.x),
                        right: Math.round(r.right),
                        bottom: Math.round(r.bottom),
                        vw: window.innerWidth,
                        vh: window.innerHeight,
                    });
                }
            }
            return { rects, overlaps, outOfBounds };
        }""",
        SHADOW_HOST,
    )
    prefix = f"[{label}] " if label else ""
    if result["overlaps"]:
        raise AssertionError(f"{prefix}Floating surface AABB overlap(s): {result['overlaps']}")
    if result["outOfBounds"]:
        raise AssertionError(f"{prefix}Floating surface(s) outside viewport: {result['outOfBounds']}")


def assert_typography_and_overflow(page: Page, *, min_font_px: float = 11.0, label: str = "") -> None:
    """Assert visible Morph Shadow DOM text is >= min_font_px and no panel/document clips horizontally."""
    assert_no_horizontal_overflow(page, label=label)
    offenders = page.evaluate(
        """([hostSel, minPx]) => {
            const host = document.querySelector(hostSel);
            const root = host && host.shadowRoot;
            if (!root) return [];
            const bad = [];
            for (const el of root.querySelectorAll('button, span, p, a, label, kbd, input, h1, h2, h3')) {
                const cs = getComputedStyle(el);
                if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) < 0.05) continue;
                const r = el.getBoundingClientRect();
                if (r.width < 2 || r.height < 2) continue;
                const directText = Array.from(el.childNodes)
                    .filter((n) => n.nodeType === 3)
                    .map((n) => (n.textContent || '').trim())
                    .join('');
                if (!directText && el.tagName.toLowerCase() !== 'input') continue;
                const fs = parseFloat(cs.fontSize) || 0;
                if (fs > 0 && fs < minPx - 0.1) {
                    bad.push({ tag: el.tagName.toLowerCase(), fontSize: fs, text: directText.slice(0, 32) });
                    if (bad.length >= 12) break;
                }
            }
            return bad;
        }""",
        [SHADOW_HOST, min_font_px],
    )
    prefix = f"[{label}] " if label else ""
    if offenders:
        raise AssertionError(f"{prefix}Sub-{min_font_px}px typography inside Morph UI: {offenders}")

