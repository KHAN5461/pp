"""Tier 3 — Cross-Feature Combination Tests for Morph."""

from __future__ import annotations

import re

from .helpers import (
    RunContext,
    SHADOW_HOST,
    apply_inspector_border_radius,
    apply_inspector_opacity,
    ensure_inspector_tab,
    get_changes_badge_count,
    get_morph_theme,
    new_context_and_page,
    open_lens,
    open_studio,
    press_mod,
    register_test,
    sample_panel_luminance,
    select_sandbox_element,
    shadow_root,
    toggle_theme_via_palette,
    wait_for_lens_scan_complete,
)


@register_test(3, "t3_tweak_to_changes_to_export_diff")
def t3_tweak_to_changes_to_export_diff(ctx: RunContext) -> None:
    """Element tweak -> Changes tab entry -> ExportModal Diff contains the modified CSS property."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        apply_inspector_opacity(page, "0.8")
        page.wait_for_function(
            """() => Math.abs(parseFloat(getComputedStyle(document.querySelector('main h1')).opacity) - 0.8) < 0.05"""
        )

        ensure_inspector_tab(page, "Changes")
        badge = get_changes_badge_count(page)
        assert badge >= 1, f"Expected at least 1 change in badge, got {badge}"

        press_mod(page, "e")
        sr = shadow_root(page)
        dialog = sr.get_by_role("dialog", name="Export Visual Intent")
        dialog.wait_for(state="visible")

        dialog.get_by_role("tab", name="Diff", exact=True).click()
        diff_text = dialog.inner_text().lower()
        assert "opacity" in diff_text and "0.8" in diff_text, (
            f"Expected opacity: 0.8 in ExportModal Diff tab, got: {diff_text[:500]}"
        )
        tracker.assert_clean("tweak->changes->diff")
    finally:
        bctx.close()


@register_test(3, "t3_lens_audit_to_grab_to_studio_transition")
def t3_lens_audit_to_grab_to_studio_transition(ctx: RunContext) -> None:
    """Lens Audit -> Grab tab -> transition into Studio leaves no broken state or Lens overlay clutter."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_lens(page, ctx.base_url, preset="audit", tab="audit")
        wait_for_lens_scan_complete(page)
        sr = shadow_root(page)
        lens = sr.locator('[aria-label="Morph Lens"]')
        lens.get_by_role("tab", name=re.compile(r"^Grab")).click()
        page.wait_for_timeout(200)

        # Transition to Studio cleanly via Close Lens + Launch Studio URL/toolbar or quick action.
        close_btn = sr.get_by_role("button", name="Close Morph Lens")
        close_btn.click()
        page.wait_for_timeout(200)

        page.evaluate(
            """() => chrome.runtime.sendMessage({ type: 'OPEN_SURFACE', surface: 'studio' })"""
        )
        rail = sr.get_by_role("toolbar", name="Morph Canvas Controls")
        rail.wait_for(state="visible")
        assert not (lens.count() > 0 and lens.first.is_visible()), (
            "Morph Lens drawer remained visible after switching to Studio"
        )
        tracker.assert_clean("lens->grab->studio")
    finally:
        bctx.close()


@register_test(3, "t3_theme_toggle_mid_session_sync")
def t3_theme_toggle_mid_session_sync(ctx: RunContext) -> None:
    """Toggling dark <-> light mid-session updates InspectorDock and StitchCompanion synchronously."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        sr = shadow_root(page)
        sr.get_by_role("button", name=re.compile(r"Toggle Ask Morph", re.I)).click()
        sr.locator("textarea").first.wait_for(state="visible")

        toggle_theme_via_palette(page, "dark")
        page.wait_for_timeout(200)
        dark_inspector_lum = sample_panel_luminance(page, '[role="tablist"][aria-label="Inspector views"]')
        dark_companion_lum = sample_panel_luminance(page, "textarea")

        toggle_theme_via_palette(page, "light")
        page.wait_for_timeout(250)
        light_inspector_lum = sample_panel_luminance(page, '[role="tablist"][aria-label="Inspector views"]')
        light_companion_lum = sample_panel_luminance(page, "textarea")

        assert get_morph_theme(page) == "light"
        if dark_inspector_lum is not None and light_inspector_lum is not None:
            assert light_inspector_lum > dark_inspector_lum + 0.25, (
                f"InspectorDock luminance did not flip dark->light: {dark_inspector_lum:.3f} -> {light_inspector_lum:.3f}"
            )
        if dark_companion_lum is not None and light_companion_lum is not None:
            assert light_companion_lum > dark_companion_lum + 0.25, (
                f"StitchCompanion luminance did not flip dark->light: {dark_companion_lum:.3f} -> {light_companion_lum:.3f}"
            )
        tracker.assert_clean("theme sync")
    finally:
        bctx.close()


@register_test(3, "t3_multi_route_hash_isolation")
def t3_multi_route_hash_isolation(ctx: RunContext) -> None:
    """Hash route navigation preserves isolation without corrupting Morph state or crashing."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        page.goto(ctx.base_url + "/?mode=studio#/route-a", wait_until="domcontentloaded")
        sr = shadow_root(page)
        sr.get_by_role("toolbar", name="Morph Canvas Controls").wait_for(state="visible")
        select_sandbox_element(page, "main h1")
        apply_inspector_border_radius(page, "22px")
        page.wait_for_function(
            """() => Object.keys(localStorage).some((k) => /morph|vre|session/i.test(k) && k.endsWith('#/route-a'))""",
            timeout=5000,
        )
        snap_a: dict[str, str] = page.evaluate(
            """() => {
                const out = {};
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && /morph|vre|session/i.test(k)) {
                        out[k] = localStorage.getItem(k) || '';
                    }
                }
                return out;
            }"""
        )
        route_a_keys = [k for k in snap_a if k.endswith("#/route-a")]
        assert route_a_keys, f"Expected route-scoped localStorage key(s) for #/route-a, got: {list(snap_a)}"
        route_a_vals = {k: snap_a[k] for k in route_a_keys}
        assert any("22px" in v for v in route_a_vals.values()), (
            f"Expected #/route-a storage entry to persist 22px border-radius, got: {route_a_vals}"
        )

        # Navigate to a different hash route, verify no premature contamination, apply a distinct edit, and verify isolation.
        page.evaluate("() => { window.location.hash = '#/route-b'; }")
        page.wait_for_timeout(450)
        sr.get_by_role("toolbar", name="Morph Canvas Controls").wait_for(state="visible")
        select_sandbox_element(page, "main h1")
        page.wait_for_timeout(450)
        pre_edit_recovery_b: dict[str, str] = page.evaluate(
            """() => {
                const out = {};
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && k.includes('morph_session_recovery_v1') && k.endsWith('#/route-b')) {
                        out[k] = localStorage.getItem(k) || '';
                    }
                }
                return out;
            }"""
        )
        for k, v in pre_edit_recovery_b.items():
            assert "22px" not in v, (
                f"#/route-b recovery key {k} was contaminated with #/route-a edit before editing #/route-b: {v}"
            )
        apply_inspector_border_radius(page, "8px")
        page.wait_for_function(
            """() => Object.keys(localStorage).some((k) => k.includes('morph_route_overrides') && k.endsWith('#/route-b') && (localStorage.getItem(k) || '').includes('8px'))""",
            timeout=5000,
        )
        snap_b: dict[str, str] = page.evaluate(
            """() => {
                const out = {};
                for (let i = 0; i < localStorage.length; i++) {
                    const k = localStorage.key(i);
                    if (k && /morph|vre|session/i.test(k)) {
                        out[k] = localStorage.getItem(k) || '';
                    }
                }
                return out;
            }"""
        )
        route_b_keys = [k for k in snap_b if k.endswith("#/route-b")]
        assert route_b_keys, f"Expected route-scoped localStorage key(s) for #/route-b, got: {list(snap_b)}"
        assert set(route_a_keys).isdisjoint(route_b_keys), (
            f"Expected disjoint storage keys for #/route-a and #/route-b: {route_a_keys} vs {route_b_keys}"
        )
        assert any("8px" in snap_b[k] for k in route_b_keys), (
            f"Expected #/route-b storage entry to persist 8px border-radius"
        )
        for k in route_b_keys:
            if "morph_session_recovery_v1" in k:
                assert "22px" not in snap_b[k], (
                    f"#/route-b recovery key {k} was contaminated with #/route-a edit: {snap_b[k]}"
                )
        for k in route_a_keys:
            assert k in snap_b, f"#/route-a key disappeared after navigating to #/route-b: {k}"
            assert "22px" in snap_b[k], f"#/route-a key {k} was overwritten by #/route-b edit"
        tracker.assert_clean("multi-route hash isolation")
    finally:
        bctx.close()


@register_test(3, "t3_local_ai_direct_prompt_or_style_fallback")
def t3_local_ai_direct_prompt_or_style_fallback(ctx: RunContext) -> None:
    """Offline @style / direct prompt returns a real response or visible fallback status without throwing."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        sr = shadow_root(page)
        sr.get_by_role("button", name=re.compile(r"Toggle Ask Morph", re.I)).click()
        composer = sr.locator("textarea").first
        composer.wait_for(state="visible")
        composer.fill("add subtle rounded corners and 20px padding")

        send_btn = sr.get_by_role("button", name="Send design intent")
        if send_btn.count() > 0 and send_btn.is_visible() and send_btn.is_enabled():
            send_btn.click()
        else:
            composer.press("Enter")

        # Verify Companion surfaces output or explicit status/fallback text within timeout.
        page.wait_for_function(
            """(sel) => {
                const root = document.querySelector(sel)?.shadowRoot;
                if (!root) return false;
                const statuses = Array.from(root.querySelectorAll('[role="status"], [role="alert"], p, div'))
                    .map((e) => (e.textContent || '').trim())
                    .join(' ');
                return /padding|radius|rounded|applied|local|offline|fallback|api key|configure|updated/i.test(statuses);
            }""",
            arg=SHADOW_HOST,
            timeout=15000,
        )
        tracker.assert_clean("local ai fallback")
    finally:
        bctx.close()
