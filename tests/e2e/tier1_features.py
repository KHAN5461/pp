"""Tier 1 — Core Feature Coverage for Morph (opaque-box browser assertions)."""

from __future__ import annotations

import re

from .helpers import (
    RunContext,
    SHADOW_HOST,
    apply_inspector_border_radius,
    apply_inspector_opacity,
    get_changes_badge_count,
    get_computed_styles,
    get_morph_theme,
    new_context_and_page,
    open_command_palette,
    open_lens,
    open_studio,
    press_mod,
    register_test,
    select_sandbox_element,
    shadow_root,
    wait_for_lens_scan_complete,
)


@register_test(1, "t1_sandbox_loads_cleanly")
def t1_sandbox_loads_cleanly(ctx: RunContext) -> None:
    """Sandbox renders core marketing/grid content with zero uncaught/console errors."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        page.goto(ctx.base_url + "/", wait_until="domcontentloaded")
        page.locator("main h1").wait_for(state="visible")
        page.get_by_role("button", name="Run Visual Scan").wait_for(state="visible")
        page.get_by_text("Editable Layout Grid").wait_for(state="visible")
        page.wait_for_timeout(400)
        tracker.assert_clean("sandbox load")
    finally:
        bctx.close()


@register_test(1, "t1_launch_morph_studio_shadow_dom")
def t1_launch_morph_studio_shadow_dom(ctx: RunContext) -> None:
    """Launching Morph Studio mounts open Shadow DOM host #visual-react-editor-root."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        info = page.evaluate(
            """(sel) => {
                const h = document.querySelector(sel);
                return {
                    exists: Boolean(h),
                    hasShadow: Boolean(h && h.shadowRoot),
                    mode: h && h.shadowRoot ? h.shadowRoot.mode : null,
                    theme: h && h.shadowRoot ? h.shadowRoot.querySelector('[data-theme]')?.getAttribute('data-theme') : null,
                };
            }""",
            SHADOW_HOST,
        )
        assert info["exists"] and info["hasShadow"], f"Shadow host missing: {info}"
        assert info["mode"] == "open", f"Expected open shadowRoot, got {info['mode']!r}"
        assert info["theme"] in ("dark", "light"), f"Unexpected data-theme: {info['theme']!r}"
        sr = shadow_root(page)
        sr.get_by_role("toolbar", name="Morph Canvas Controls").wait_for(state="visible")
        tracker.assert_clean("launch studio")
    finally:
        bctx.close()


@register_test(1, "t1_select_element_and_inspector_tabs")
def t1_select_element_and_inspector_tabs(ctx: RunContext) -> None:
    """Selecting a host element opens InspectorDock with Design and Changes tabs."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        sr = shadow_root(page)
        tablist = sr.get_by_role("tablist", name="Inspector views")
        design_tab = tablist.get_by_role("tab", name="Design", exact=True)
        changes_tab = tablist.get_by_role("tab", name=re.compile(r"^Changes(\s*\(\d+\))?$"))
        design_tab.wait_for(state="visible")
        changes_tab.wait_for(state="visible")

        changes_tab.click()
        assert changes_tab.get_attribute("aria-selected") == "true", "Changes tab should become selected"
        design_tab.click()
        assert design_tab.get_attribute("aria-selected") == "true", "Design tab should become selected"
        tracker.assert_clean("inspector tabs")
    finally:
        bctx.close()


@register_test(1, "t1_apply_live_style_tweak_and_changes_badge")
def t1_apply_live_style_tweak_and_changes_badge(ctx: RunContext) -> None:
    """Live Inspector style tweak mutates target DOM computed style and increments Changes badge."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        before_badge = get_changes_badge_count(page)
        before_css = get_computed_styles(page, "main h1", ["opacity", "border-radius"])

        apply_inspector_opacity(page, "0.65")
        page.wait_for_function(
            """() => {
                const el = document.querySelector('main h1');
                if (!el) return false;
                return Math.abs(parseFloat(getComputedStyle(el).opacity) - 0.65) < 0.05;
            }"""
        )
        after_css = get_computed_styles(page, "main h1", ["opacity", "border-radius"])
        after_badge = get_changes_badge_count(page)

        assert after_css["opacity"] != before_css["opacity"], (
            f"Expected opacity change on main h1: {before_css} -> {after_css}"
        )
        assert after_badge >= before_badge + 1, (
            f"Expected Changes badge to increment: {before_badge} -> {after_badge}"
        )
        tracker.assert_clean("live tweak")
    finally:
        bctx.close()


@register_test(1, "t1_undo_redo_style_tweak")
def t1_undo_redo_style_tweak(ctx: RunContext) -> None:
    """Undo reverts computed style to baseline and Redo reapplies the tweak."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        baseline = get_computed_styles(page, "main h1", ["border-radius"])["border-radius"]

        apply_inspector_border_radius(page, "20px")
        page.wait_for_function(
            """() => {
                const el = document.querySelector('main h1');
                return Boolean(el && getComputedStyle(el).borderRadius === '20px');
            }"""
        )

        # Prefer toolbar Undo button so shortcut focus inside input never interferes.
        sr = shadow_root(page)
        undo_btn = sr.get_by_role("button", name=re.compile(r"^Undo")).first
        undo_btn.wait_for(state="visible")
        undo_btn.click()
        page.wait_for_function(
            """(want) => {
                const el = document.querySelector('main h1');
                return Boolean(el && getComputedStyle(el).borderRadius === want);
            }""",
            arg=baseline,
        )

        redo_btn = sr.get_by_role("button", name=re.compile(r"^Redo")).first
        redo_btn.wait_for(state="visible")
        redo_btn.click()
        page.wait_for_function(
            """() => {
                const el = document.querySelector('main h1');
                return Boolean(el && getComputedStyle(el).borderRadius === '20px');
            }"""
        )
        tracker.assert_clean("undo/redo")
    finally:
        bctx.close()


@register_test(1, "t1_command_palette_filter_and_escape")
def t1_command_palette_filter_and_escape(ctx: RunContext) -> None:
    """Ctrl+K opens CommandPalette, filters items, and Escape closes cleanly."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        dialog = open_command_palette(page)
        search = dialog.locator("input").first
        search.fill("Export")
        dialog.get_by_role("button", name=re.compile(r"Export", re.I)).first.wait_for(state="visible")

        page.keyboard.press("Escape")
        dialog.wait_for(state="hidden")
        assert get_morph_theme(page) in ("dark", "light")
        tracker.assert_clean("command palette")
    finally:
        bctx.close()


@register_test(1, "t1_export_modal_tabs_and_diff")
def t1_export_modal_tabs_and_diff(ctx: RunContext) -> None:
    """ExportModal switches Prompt | Diff | Connect IDE tabs and Diff shows the real CSS tweak."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        apply_inspector_border_radius(page, "18px")
        page.wait_for_function(
            """() => getComputedStyle(document.querySelector('main h1')).borderRadius === '18px'"""
        )

        # Open Export modal via rail button or Ctrl+E.
        sr = shadow_root(page)
        export_btn = sr.get_by_role("button", name=re.compile(r"Open full Export modal|Export edits", re.I)).first
        if export_btn.count() > 0 and export_btn.is_visible():
            export_btn.click()
        else:
            press_mod(page, "e")

        dialog = sr.get_by_role("dialog", name="Export Visual Intent")
        dialog.wait_for(state="visible")

        tablist = dialog.get_by_role("tablist", name="Export views")
        prompt_tab = tablist.get_by_role("tab", name="Prompt", exact=True)
        diff_tab = tablist.get_by_role("tab", name="Diff", exact=True)
        connect_tab = tablist.get_by_role("tab", name="Connect IDE", exact=True)

        assert prompt_tab.get_attribute("aria-selected") == "true"

        diff_tab.click()
        assert diff_tab.get_attribute("aria-selected") == "true"
        diff_text = dialog.inner_text()
        assert "border-radius" in diff_text.lower() or "18px" in diff_text.lower(), (
            f"Expected Diff tab to reflect border-radius: 18px edit, got snippet: {diff_text[:500]}"
        )

        connect_tab.click()
        assert connect_tab.get_attribute("aria-selected") == "true"
        connect_text = dialog.inner_text().lower()
        assert "mcp" in connect_text or "repo" in connect_text, (
            f"Expected Connect IDE tab to mention MCP/repo config, got snippet: {connect_text[:400]}"
        )

        page.keyboard.press("Escape")
        dialog.wait_for(state="hidden")
        tracker.assert_clean("export modal")
    finally:
        bctx.close()


@register_test(1, "t1_morph_lens_tabs_audit_system_grab")
def t1_morph_lens_tabs_audit_system_grab(ctx: RunContext) -> None:
    """Morph Lens renders Audit score, System tokens/DESIGN.md, and Grab component tab."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_lens(page, ctx.base_url, preset="audit", tab="audit")
        wait_for_lens_scan_complete(page)
        sr = shadow_root(page)
        lens = sr.locator('[aria-label="Morph Lens"]')
        tablist = lens.get_by_role("tablist", name="Morph Lens views")

        audit_text = lens.inner_text()
        assert re.search(r"\b\d{1,3}/100\b", audit_text), (
            f"Expected Audit score N/100 in Morph Lens Audit tab, got: {audit_text[:400]}"
        )

        tablist.get_by_role("tab", name=re.compile(r"^System")).click()
        page.wait_for_timeout(200)
        system_text = lens.inner_text()
        assert re.search(r"DESIGN\.md|Color|Token|Asset|Copy", system_text, re.I), (
            f"Expected DESIGN.md/token controls in System tab, got: {system_text[:400]}"
        )

        tablist.get_by_role("tab", name=re.compile(r"^Grab")).click()
        page.wait_for_timeout(200)
        grab_text = lens.inner_text()
        assert re.search(r"Pick|Grab|Component|Click|Inspect|Element", grab_text, re.I), (
            f"Expected Grab picker UI in Grab tab, got: {grab_text[:400]}"
        )
        tracker.assert_clean("morph lens tabs")
    finally:
        bctx.close()


@register_test(1, "t1_companion_ask_morph_local_prompt")
def t1_companion_ask_morph_local_prompt(ctx: RunContext) -> None:
    """Opening Ask Morph and submitting a deterministic local prompt renders feedback cleanly."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        sr = shadow_root(page)
        toggle = sr.get_by_role("button", name=re.compile(r"Toggle Ask Morph", re.I))
        toggle.click()

        composer = sr.locator("textarea").first
        composer.wait_for(state="visible")
        composer.fill("@review")
        send_btn = sr.get_by_role("button", name="Send design intent")
        if send_btn.count() > 0 and send_btn.is_visible() and send_btn.is_enabled():
            send_btn.click()
        else:
            composer.press("Enter")

        # Wait for either a status/alert update or response text inside Shadow DOM.
        page.wait_for_function(
            """(sel) => {
                const root = document.querySelector(sel)?.shadowRoot;
                if (!root) return false;
                const txt = root.textContent || '';
                return /contrast|spacing|review|audit|recommendation|fix|applied|fallback|local|issue/i.test(txt);
            }""",
            arg=SHADOW_HOST,
            timeout=15000,
        )
        tracker.assert_clean("companion local prompt")
    finally:
        bctx.close()


@register_test(1, "t1_minimize_studio_to_edge_pill_and_reopen")
def t1_minimize_studio_to_edge_pill_and_reopen(ctx: RunContext) -> None:
    """Minimizing Studio collapses to EdgeLauncher pill and clicking it reopens Studio."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        sr = shadow_root(page)
        rail = sr.get_by_role("toolbar", name="Morph Canvas Controls")
        rail.wait_for(state="visible")

        press_mod(page, "\\")
        edge_btn = sr.get_by_role("button", name=re.compile(r"^Restore Morph Studio", re.I))
        edge_btn.wait_for(state="visible")
        assert not rail.is_visible(), "Studio toolbar should hide when minimized to Edge pill"

        edge_btn.click()
        rail.wait_for(state="visible")
        tracker.assert_clean("minimize and reopen")
    finally:
        bctx.close()
