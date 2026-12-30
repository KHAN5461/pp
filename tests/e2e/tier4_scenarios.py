"""Tier 4 — End-to-End Real-World Builder Scenarios & dist/ Verification."""

from __future__ import annotations

import json
import re

from .helpers import (
    DEFAULT_VIEWPORT,
    POPUP_VIEWPORT,
    RunContext,
    SkipTest,
    apply_inspector_border_radius,
    apply_inspector_opacity,
    assert_no_horizontal_overflow,
    audit_wcag_contrast,
    check_reduced_motion_active,
    ensure_inspector_tab,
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
    toggle_theme_via_palette,
    wait_for_lens_scan_complete,
)


@register_test(4, "t4_builder_loop_audit_to_studio_to_export")
def t4_builder_loop_audit_to_studio_to_export(ctx: RunContext) -> None:
    """Audit Lab -> Lens Audit -> switch to Studio -> edit element -> Changes -> Export Prompt & Diff."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_lens(page, ctx.base_url, preset="audit", tab="audit")
        wait_for_lens_scan_complete(page)
        sr = shadow_root(page)
        lens_text = sr.locator('[aria-label="Morph Lens"]').inner_text()
        assert re.search(r"\b\d{1,3}/100\b", lens_text), "Audit Lab should report numeric /100 score"

        # Close Lens and enter Studio on the same page.
        sr.get_by_role("button", name="Close Morph Lens").click()
        page.evaluate("() => chrome.runtime.sendMessage({ type: 'OPEN_SURFACE', surface: 'studio' })")
        sr.get_by_role("toolbar", name="Morph Canvas Controls").wait_for(state="visible")

        select_sandbox_element(page, "main h1")
        apply_inspector_border_radius(page, "16px")
        page.wait_for_function(
            """() => getComputedStyle(document.querySelector('main h1')).borderRadius === '16px'"""
        )

        ensure_inspector_tab(page, "Changes")
        assert get_changes_badge_count(page) >= 1

        press_mod(page, "e")
        dialog = sr.get_by_role("dialog", name="Export Visual Intent")
        dialog.wait_for(state="visible")
        prompt_text = dialog.inner_text()
        assert len(prompt_text.strip()) > 40, "Export Prompt tab should contain non-empty intent prompt"

        dialog.get_by_role("tab", name="Diff", exact=True).click()
        diff_text = dialog.inner_text().lower()
        assert ("border-radius" in diff_text or "borderradius" in diff_text) and "16px" in diff_text, (
            f"Export Diff should contain border-radius/borderRadius: 16px, got: {diff_text[:500]}"
        )
        tracker.assert_clean("builder loop audit->studio->export")
    finally:
        bctx.close()


@register_test(4, "t4_keyboard_first_workflow")
def t4_keyboard_first_workflow(ctx: RunContext) -> None:
    """Keyboard-first loop: Ctrl+K palette -> Escape -> tweak -> Undo -> Redo -> Ctrl+E -> Escape."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)

        # Open & close Command Palette purely with keyboard.
        dlg = open_command_palette(page)
        dlg.locator("input").first.fill("Theme")
        page.keyboard.press("Escape")
        dlg.wait_for(state="hidden")

        # Select target, tweak border-radius, then blur input so shortcuts fire globally.
        select_sandbox_element(page, "main h1")
        baseline = get_computed_styles(page, "main h1", ["border-radius"])["border-radius"]
        apply_inspector_border_radius(page, "28px")
        page.wait_for_function(
            """() => getComputedStyle(document.querySelector('main h1')).borderRadius === '28px'"""
        )
        # Click neutral toolbar header / blur active input before pressing global shortcuts.
        page.keyboard.press("Tab")
        page.evaluate(
            """() => {
                const root = document.querySelector('#visual-react-editor-root')?.shadowRoot;
                if (root && root.activeElement && root.activeElement.blur) root.activeElement.blur();
            }"""
        )

        press_mod(page, "z")
        page.wait_for_function(
            """(want) => getComputedStyle(document.querySelector('main h1')).borderRadius === want""",
            arg=baseline,
        )

        press_mod(page, "Shift+z")
        page.wait_for_function(
            """() => getComputedStyle(document.querySelector('main h1')).borderRadius === '28px'"""
        )

        press_mod(page, "e")
        export_dlg = shadow_root(page).get_by_role("dialog", name="Export Visual Intent")
        export_dlg.wait_for(state="visible")
        page.keyboard.press("Escape")
        export_dlg.wait_for(state="hidden")

        # Assert zero modal dialogs remain open.
        open_dialogs = shadow_root(page).get_by_role("dialog").count()
        assert open_dialogs == 0, f"Expected 0 open dialogs after Escape teardown, got {open_dialogs}"
        tracker.assert_clean("keyboard-first workflow")
    finally:
        bctx.close()


@register_test(4, "t4_light_mode_reduced_motion_workflow")
def t4_light_mode_reduced_motion_workflow(ctx: RunContext) -> None:
    """Light color scheme + reduced motion across Studio, ExportModal, and Lens at 1280x720."""
    bctx, page, tracker = new_context_and_page(
        ctx,
        viewport=DEFAULT_VIEWPORT,
        color_scheme="light",
        reduced_motion="reduce",
    )
    try:
        open_studio(page, ctx.base_url, preset="paper")
        toggle_theme_via_palette(page, "light")
        assert get_morph_theme(page) == "light"
        assert_no_horizontal_overflow(page, "Studio light")

        press_mod(page, "e")
        shadow_root(page).get_by_role("dialog", name="Export Visual Intent").wait_for(state="visible")
        assert_no_horizontal_overflow(page, "Export light")
        page.keyboard.press("Escape")

        open_lens(page, ctx.base_url, preset="paper", tab="audit")
        wait_for_lens_scan_complete(page)
        assert_no_horizontal_overflow(page, "Lens light")

        offenders = check_reduced_motion_active(page, in_shadow=True)
        assert not offenders, f"Reduced-motion violations in light workflow: {offenders[:6]}"
        tracker.assert_clean("light + reduced motion workflow")
    finally:
        bctx.close()


@register_test(4, "t4_rapid_tweaks_and_reset_all_baseline")
def t4_rapid_tweaks_and_reset_all_baseline(ctx: RunContext) -> None:
    """Rapid sequential tweaks mutate styles, and Reset All returns DOM cleanly to baseline."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        baseline = get_computed_styles(page, "main h1", ["border-radius", "opacity"])

        for radius in ("8px", "12px", "20px", "24px"):
            apply_inspector_border_radius(page, radius)
        apply_inspector_opacity(page, "0.7")

        page.wait_for_function(
            """() => {
                const cs = getComputedStyle(document.querySelector('main h1'));
                return cs.borderRadius === '24px' && Math.abs(parseFloat(cs.opacity) - 0.7) < 0.05;
            }"""
        )

        ensure_inspector_tab(page, "Changes")
        sr = shadow_root(page)
        reset_all = sr.get_by_role("button", name="Reset all edits")
        reset_all.wait_for(state="visible")
        reset_all.click()
        # Handle optional confirmation dialog if present (never re-click the trigger button).
        page.wait_for_timeout(150)
        dlg = sr.get_by_role("dialog")
        if dlg.count() > 0 and dlg.first.is_visible():
            confirm = dlg.first.get_by_role("button", name=re.compile(r"Confirm|Reset|Revert|Yes", re.I))
            if confirm.count() > 0 and confirm.first.is_visible():
                confirm.first.click()

        page.wait_for_function(
            """(base) => {
                const cs = getComputedStyle(document.querySelector('main h1'));
                return cs.borderRadius === base['border-radius']
                    && Math.abs(parseFloat(cs.opacity) - parseFloat(base['opacity'])) < 0.02;
            }""",
            arg=baseline,
        )
        tracker.assert_clean("rapid tweaks reset baseline")
    finally:
        bctx.close()


@register_test(4, "t4_dist_manifest_assets_and_popup_flow", modes=("dist",))
def t4_dist_manifest_assets_and_popup_flow(ctx: RunContext) -> None:
    """Validate dist/manifest.json, referenced files, aistudio/ leakage, and Popup Home<->Settings flow."""
    if ctx.mode != "dist":
        raise SkipTest("Runs in --mode dist only")

    dist = ctx.dist_dir
    manifest_path = dist / "manifest.json"
    assert manifest_path.is_file(), f"Missing {manifest_path}"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    assert manifest.get("manifest_version") == 3, f"Expected MV3, got {manifest.get('manifest_version')!r}"

    # Verify core built scripts/assets referenced by manifest exist.
    required = [
        dist / "background.js",
        dist / "content.js",
        dist / "page-bridge.js",
        dist / "popup.html",
    ]
    for icon_path in (manifest.get("icons") or {}).values():
        required.append(dist / icon_path)
    missing = [str(p.relative_to(dist)) for p in required if not p.is_file()]
    assert not missing, f"Missing built extension artifact(s): {missing}"

    # Flag stale internal QA report leakage in dist/assets/aistudio/.
    leaked_dir = dist / "assets" / "aistudio"
    leaked_files = (
        sorted(str(p.relative_to(dist)) for p in leaked_dir.rglob("*") if p.is_file())
        if leaked_dir.is_dir()
        else []
    )

    bctx, page, tracker = new_context_and_page(ctx, viewport=POPUP_VIEWPORT, reduced_motion="reduce")
    try:
        page.goto(ctx.base_url + "/popup.html", wait_until="domcontentloaded")
        page.get_by_role("button", name="Open settings").wait_for(state="visible")
        page.get_by_text("Morph Lens").wait_for(state="visible")
        page.get_by_text("AI Review").wait_for(state="visible")

        # Home -> Settings -> toggle Dark/Light -> Back to Home
        page.get_by_role("button", name="Open settings").click()
        page.get_by_role("button", name="Back to home").wait_for(state="visible")

        for label in ("Dark", "Light"):
            btn = page.get_by_role("button", name=label, exact=True)
            if btn.count() > 0 and btn.first.is_visible():
                btn.first.click()
                page.wait_for_timeout(120)

        contrast_res = audit_wcag_contrast(page, in_shadow=False, check_placeholders=True)
        motion_offenders = check_reduced_motion_active(page, in_shadow=False)

        page.get_by_role("button", name="Back to home").click()
        page.get_by_role("button", name="Open settings").wait_for(state="visible")

        tracker.assert_clean("dist popup flow")

        issues = []
        if leaked_files:
            issues.append(f"Stale internal asset(s) leaked in dist/assets/aistudio/: {leaked_files}")
        if contrast_res["violations"]:
            issues.append(f"Popup WCAG violations: {contrast_res['violations'][:6]}")
        if motion_offenders:
            issues.append(f"Popup reduced-motion violations: {motion_offenders[:6]}")
        assert not issues, " | ".join(issues)
    finally:
        bctx.close()
