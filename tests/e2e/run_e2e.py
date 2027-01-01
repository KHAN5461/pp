#!/usr/bin/env python3
"""Zero-npm-dependency Python Playwright E2E runner for Morph (Tiers 1-4)."""

from __future__ import annotations

import argparse
import inspect
import json
import sys
import time
import traceback
from pathlib import Path
from typing import Any

# Allow running directly as `python3 tests/e2e/run_e2e.py` from repo root.
if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from playwright.sync_api import sync_playwright

from tests.e2e import (
    tier1_features,
    tier2_boundaries_a11y,
    tier3_cross_feature,
    tier4_scenarios,
    tier5_uiux_and_states,
)
from tests.e2e.helpers import (
    DistStaticServer,
    PROJECT_ROOT,
    RunContext,
    SkipTest,
    TestFn,
    TestResult,
    ViteDevServer,
    capture_failure_screenshot,
)

_TIER_MODULES = {
    1: tier1_features,
    2: tier2_boundaries_a11y,
    3: tier3_cross_feature,
    4: tier4_scenarios,
    5: tier5_uiux_and_states,
}


def discover_tests(selected_tier: str) -> list[tuple[dict[str, Any], TestFn]]:
    tiers = [1, 2, 3, 4, 5] if selected_tier == "all" else [int(selected_tier)]
    discovered: list[tuple[dict[str, Any], TestFn]] = []
    for tier_num in tiers:
        mod = _TIER_MODULES[tier_num]
        for _, obj in inspect.getmembers(mod, inspect.isfunction):
            meta = getattr(obj, "_morph_e2e_meta", None)
            if meta and meta["tier"] == tier_num:
                discovered.append((meta, obj))
    return discovered


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        prog="run_e2e.py",
        description="Run Morph opaque-box Python Playwright E2E tests (Tiers 1-4).",
    )
    parser.add_argument(
        "--mode",
        choices=("sandbox", "dist"),
        default="sandbox",
        help="Target mode: 'sandbox' starts Vite dev server; 'dist' serves built dist/ statically.",
    )
    parser.add_argument(
        "--tier",
        choices=("1", "2", "3", "4", "5", "all"),
        default="all",
        help="Select a single tier (1-5) or 'all' (default: all).",
    )
    parser.add_argument(
        "--json-report",
        type=Path,
        default=None,
        help="Optional path to write structured JSON results.",
    )
    parser.add_argument(
        "--screenshots-dir",
        type=Path,
        default=None,
        help="Optional directory to save failure screenshots (disabled by default).",
    )
    parser.add_argument(
        "--headed",
        action="store_true",
        help="Launch Chromium in headed mode for debugging.",
    )
    parser.add_argument(
        "--timeout-ms",
        type=int,
        default=15000,
        help="Default Playwright locator/action timeout in ms (default: 15000).",
    )
    parser.add_argument(
        "--server-timeout-s",
        type=float,
        default=35.0,
        help="Max seconds to wait for HTTP readiness (default: 35.0).",
    )
    parser.add_argument(
        "--dist-dir",
        type=Path,
        default=PROJECT_ROOT / "dist",
        help="Path to built extension directory for --mode dist (default: ./dist).",
    )
    parser.add_argument(
        "--list",
        action="store_true",
        help="List matching tests without starting browser or server.",
    )
    return parser.parse_args(argv)


def _format_status(status: str) -> str:
    return f"[{status:5s}]"


def _write_json_report(
    path: Path, args: argparse.Namespace, results: list[TestResult], total_ms: int
) -> None:
    counts = {"PASS": 0, "FAIL": 0, "ERROR": 0, "SKIP": 0}
    for r in results:
        counts[r.status] = counts.get(r.status, 0) + 1
    payload = {
        "mode": args.mode,
        "tier": args.tier,
        "total_duration_ms": total_ms,
        "summary": counts,
        "tests": [
            {
                "tier": r.tier,
                "name": r.name,
                "status": r.status,
                "duration_ms": r.duration_ms,
                "message": r.message,
                "screenshot": r.screenshot,
            }
            for r in results
        ],
    }
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    tests = discover_tests(args.tier)

    if args.list:
        for meta, _ in tests:
            modes = ",".join(meta["modes"])
            print(f"T{meta['tier']}  {meta['name']}  (modes: {modes})")
        print(f"Total: {len(tests)} test(s)")
        return 0

    if not tests:
        print(f"No tests discovered for --tier {args.tier}", file=sys.stderr)
        return 1

    server_cm = (
        ViteDevServer(cwd=PROJECT_ROOT, timeout_s=args.server_timeout_s)
        if args.mode == "sandbox"
        else DistStaticServer(directory=args.dist_dir, timeout_s=min(args.server_timeout_s, 15.0))
    )

    results: list[TestResult] = []
    suite_start = time.monotonic()

    print(f"Morph E2E Runner — mode={args.mode} tier={args.tier} tests={len(tests)}")

    with server_cm as server:
        print(f"Server ready at {server.base_url}")
        with sync_playwright() as pw:
            browser = pw.chromium.launch(headless=not args.headed)
            try:
                ctx = RunContext(
                    browser=browser,
                    base_url=server.base_url,
                    mode=args.mode,
                    timeout_ms=args.timeout_ms,
                    screenshots_dir=args.screenshots_dir,
                    dist_dir=args.dist_dir,
                )

                for meta, fn in tests:
                    tier_num = int(meta["tier"])
                    name = str(meta["name"])
                    modes = tuple(meta["modes"])
                    t0 = time.monotonic()

                    if args.mode not in modes:
                        res = TestResult(
                            tier=tier_num,
                            name=name,
                            status="SKIP",
                            duration_ms=0,
                            message=f"Only runs in mode(s): {', '.join(modes)}",
                        )
                        results.append(res)
                        print(f"  {_format_status(res.status)} T{tier_num} {name} — {res.message}")
                        continue

                    ctx.current_test_name = name
                    ctx.last_screenshot = None

                    try:
                        fn(ctx)
                        dur = int((time.monotonic() - t0) * 1000)
                        res = TestResult(tier=tier_num, name=name, status="PASS", duration_ms=dur)
                    except SkipTest as exc:
                        dur = int((time.monotonic() - t0) * 1000)
                        res = TestResult(
                            tier=tier_num, name=name, status="SKIP", duration_ms=dur, message=str(exc)
                        )
                    except AssertionError as exc:
                        dur = int((time.monotonic() - t0) * 1000)
                        shot = ctx.last_screenshot
                        if shot is None and args.screenshots_dir and browser.contexts:
                            pages = browser.contexts[-1].pages
                            if pages:
                                shot = capture_failure_screenshot(pages[-1], args.screenshots_dir, name)
                        res = TestResult(
                            tier=tier_num,
                            name=name,
                            status="FAIL",
                            duration_ms=dur,
                            message=str(exc),
                            screenshot=shot,
                        )
                    except Exception as exc:  # noqa: BLE001
                        dur = int((time.monotonic() - t0) * 1000)
                        shot = ctx.last_screenshot
                        if shot is None and args.screenshots_dir and browser.contexts:
                            pages = browser.contexts[-1].pages
                            if pages:
                                shot = capture_failure_screenshot(pages[-1], args.screenshots_dir, name)
                        tb = traceback.format_exc(limit=4).strip()
                        res = TestResult(
                            tier=tier_num,
                            name=name,
                            status="ERROR",
                            duration_ms=dur,
                            message=f"{type(exc).__name__}: {exc}\n{tb}",
                            screenshot=shot,
                        )

                    results.append(res)
                    suffix = f" ({res.duration_ms}ms)"
                    if res.message:
                        first_line = res.message.splitlines()[0][:180]
                        print(f"  {_format_status(res.status)} T{tier_num} {name}{suffix} — {first_line}")
                    else:
                        print(f"  {_format_status(res.status)} T{tier_num} {name}{suffix}")
            finally:
                browser.close()

    total_ms = int((time.monotonic() - suite_start) * 1000)
    counts = {"PASS": 0, "FAIL": 0, "ERROR": 0, "SKIP": 0}
    for r in results:
        counts[r.status] = counts.get(r.status, 0) + 1

    print(
        f"\nSummary ({total_ms}ms): "
        f"{counts['PASS']} PASS, {counts['FAIL']} FAIL, {counts['ERROR']} ERROR, {counts['SKIP']} SKIP"
    )

    if args.json_report is not None:
        _write_json_report(args.json_report, args, results, total_ms)
        print(f"JSON report written to {args.json_report}")

    return 0 if (counts["FAIL"] == 0 and counts["ERROR"] == 0) else 1


if __name__ == "__main__":
    raise SystemExit(main())
