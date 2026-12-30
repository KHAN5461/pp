"""Tier 2 — Boundaries, Click Safety, Focus Traps, WCAG AA Contrast & Reduced Motion."""

from __future__ import annotations

import re

from .helpers import (
    DEFAULT_VIEWPORT,
    POPUP_VIEWPORT,
    RunContext,
    SHADOW_HOST,
    SkipTest,
    apply_inspector_border_radius,
    assert_no_horizontal_overflow,
    audit_wcag_contrast,
    check_reduced_motion_active,
    check_undefined_token_classes,
    ensure_inspector_tab,
    new_context_and_page,
    open_command_palette,
    open_lens,
    open_studio,
    press_mod,
    rect_overlap_area,
    register_test,
    run_focus_trap_check,
    run_palette_command,
    sample_top_center_pills,
    select_sandbox_element,
    shadow_root,
    toggle_theme_via_palette,
    wait_for_lens_scan_complete,
)


@register_test(2, "t2_post_scan_highlights_click_through_safety")
def t2_post_scan_highlights_click_through_safety(ctx: RunContext) -> None:
    """After scan highlights fade (4.2s), no invisible buttons may intercept host page clicks."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        page.goto(ctx.base_url + "/", wait_until="domcontentloaded")
        scan_btn = page.get_by_role("button", name="Run Visual Scan")
        scan_btn.wait_for(state="visible")
        scan_btn.click()

        # Close Lens drawer once scan finishes so we test underlying page click-through directly.
        sr = shadow_root(page)
        wait_for_lens_scan_complete(page)
        close_lens = sr.get_by_role("button", name="Close Morph Lens")
        if close_lens.count() > 0 and close_lens.first.is_visible():
            close_lens.first.click()
            close_lens.first.wait_for(state="hidden")

        # Wait past the 4.2s morphPostScanPulse fade-out window.
        page.wait_for_timeout(4800)

        stranded = page.evaluate(
            """(sel) => {
                const root = document.querySelector(sel)?.shadowRoot;
                if (!root) return [];
                const hits = [];
                for (const el of root.querySelectorAll('.morph-post-scan-highlight')) {
                    const cs = getComputedStyle(el);
                    if (cs.pointerEvents !== 'none' && cs.display !== 'none' && cs.visibility !== 'hidden') {
                        const r = el.getBoundingClientRect();
                        hits.push({
                            opacity: parseFloat(cs.opacity),
                            pointerEvents: cs.pointerEvents,
                            title: el.getAttribute('title') || '',
                            w: Math.round(r.width),
                            h: Math.round(r.height),
                        });
                    }
                }
                return hits;
            }""",
            SHADOW_HOST,
        )
        assert not stranded, (
            f"Stranded pointer-events-enabled .morph-post-scan-highlight button(s) after 4.8s fade-out: {stranded}"
        )

        # Verify no Morph overlay intercepts hit-testing at the host control's coordinates.
        annual_btn = page.get_by_role("button", name="Annual", exact=True)
        annual_btn.scroll_into_view_if_needed()
        box = annual_btn.bounding_box()
        assert box is not None, "Annual button has no bounding box"
        top_hit = page.evaluate(
            """([x, y, hostSel]) => {
                const el = document.elementFromPoint(x, y);
                return { tag: el?.tagName || '', id: el?.id || '', isHost: Boolean(el && el.id === hostSel.slice(1)) };
            }""",
            [box["x"] + box["width"] / 2, box["y"] + box["height"] / 2, SHADOW_HOST],
        )
        assert not top_hit["isHost"], f"Shadow DOM host intercepted click at Annual button: {top_hit}"

        # Switch out of Design pick mode (or close Studio) so host button onClick fires normally.
        action_btn = sr.get_by_role("button", name=re.compile(r"Switch to Action mode", re.I))
        if action_btn.count() > 0 and action_btn.first.is_visible():
            action_btn.first.click()
        annual_btn.click()
        page.get_by_text("$15").wait_for(state="visible")
        tracker.assert_clean("post-scan click safety")
    finally:
        bctx.close()


@register_test(2, "t2_edits_queue_filter_correctness")
def t2_edits_queue_filter_correctness(ctx: RunContext) -> None:
    """EditsQueueSection All/Live/Plans/Notes filters must display matching items (no plural/singular bug)."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")

        # Create 1 live style edit.
        apply_inspector_border_radius(page, "14px")
        page.wait_for_function(
            """() => getComputedStyle(document.querySelector('main h1')).borderRadius === '14px'"""
        )

        # Switch to Changes tab and add 1 note.
        ensure_inspector_tab(page, "Changes")
        sr = shadow_root(page)
        note_text = "E2E-NOTE-CHECK tighten tracking"
        note_input = sr.get_by_label(re.compile(r"^Add note for "))
        note_input.wait_for(state="visible")
        note_input.fill(note_text)
        sr.get_by_role("button", name="Save note").click()
        sr.get_by_text(note_text).wait_for(state="visible")

        filter_group = sr.get_by_role("group", name="Filter change items")
        filter_group.wait_for(state="visible")

        # Live filter must show the border-radius edit.
        filter_group.get_by_role("button", name="Live", exact=True).click()
        page.wait_for_timeout(120)
        empty_msg = sr.get_by_text(re.compile(r"No matching changes", re.I))
        assert not (empty_msg.count() > 0 and empty_msg.first.is_visible()), (
            "Live filter erroneously hid live style edit"
        )

        # Notes filter must show the note we just added (catches 'notes' vs 'note' mismatch!).
        filter_group.get_by_role("button", name="Notes", exact=True).click()
        page.wait_for_timeout(120)
        assert sr.get_by_text(note_text).is_visible(), (
            "Notes filter hid the saved note item (regression: plural 'notes' filter vs singular item.kind 'note')"
        )

        # All filter must restore both.
        filter_group.get_by_role("button", name="All", exact=True).click()
        sr.get_by_text(note_text).wait_for(state="visible")
        tracker.assert_clean("edits queue filters")
    finally:
        bctx.close()


@register_test(2, "t2_modal_focus_traps")
def t2_modal_focus_traps(ctx: RunContext) -> None:
    """Tab and Shift+Tab (x12) stay trapped inside CommandPalette, ExportModal, and ShortcutsModal."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        all_escapes: dict[str, list[str]] = {}

        # 1. CommandPalette
        open_command_palette(page)
        escapes = run_focus_trap_check(page, "Morph Command Palette", steps=12)
        if escapes:
            all_escapes["CommandPalette"] = escapes[:4]
        page.keyboard.press("Escape")
        shadow_root(page).get_by_role("dialog", name="Morph Command Palette").wait_for(state="hidden")

        # 2. ExportModal
        press_mod(page, "e")
        export_dlg = shadow_root(page).get_by_role("dialog", name="Export Visual Intent")
        export_dlg.wait_for(state="visible")
        escapes = run_focus_trap_check(page, "Export Visual Intent", steps=12)
        if escapes:
            all_escapes["ExportModal"] = escapes[:4]
        page.keyboard.press("Escape")
        export_dlg.wait_for(state="hidden")

        # 3. ShortcutsModal (open via CommandPalette so focus state is deterministic)
        run_palette_command(page, "Keyboard Shortcuts", re.compile(r"Keyboard Shortcuts", re.I))
        shortcuts_dlg = shadow_root(page).get_by_role("dialog", name="Morph Keyboard Shortcuts")
        shortcuts_dlg.wait_for(state="visible")
        escapes = run_focus_trap_check(page, "Morph Keyboard Shortcuts", steps=12)
        if escapes:
            all_escapes["ShortcutsModal"] = escapes[:4]
        page.keyboard.press("Escape")
        shortcuts_dlg.wait_for(state="hidden")

        assert not all_escapes, f"Focus escaped modal dialog(s) inside Shadow DOM: {all_escapes}"
        tracker.assert_clean("modal focus traps")
    finally:
        bctx.close()


@register_test(2, "t2_theme_toggle_wcag_aa_contrast")
def t2_theme_toggle_wcag_aa_contrast(ctx: RunContext) -> None:
    """Primary buttons, emerald CTAs, active tabs, and inputs meet WCAG 2.2 AA (>= 4.5:1) in dark & light themes."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        apply_inspector_border_radius(page, "12px")

        failures: dict[str, list[dict[str, object]]] = {}
        for theme in ("dark", "light"):
            toggle_theme_via_palette(page, theme)
            page.wait_for_timeout(200)
            res = audit_wcag_contrast(page, in_shadow=True, check_placeholders=True)
            assert res["checked"] > 0, f"WCAG audit checked 0 elements in {theme} theme"
            if res["violations"]:
                failures[theme] = res["violations"][:10]

        assert not failures, f"WCAG 2.2 AA contrast violation(s) found: {failures}"
        tracker.assert_clean("wcag aa contrast")
    finally:
        bctx.close()


@register_test(2, "t2_prefers_reduced_motion")
def t2_prefers_reduced_motion(ctx: RunContext) -> None:
    """Emulating prefers-reduced-motion: reduce collapses Morph animations and transitions."""
    bctx, page, tracker = new_context_and_page(ctx, reduced_motion="reduce")
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        sr = shadow_root(page)
        sr.get_by_role("button", name=re.compile(r"Toggle Ask Morph", re.I)).click()
        page.wait_for_timeout(250)

        offenders = check_reduced_motion_active(page, in_shadow=True)
        assert not offenders, (
            f"Morph elements still animate/transition > 15ms under prefers-reduced-motion: reduce: {offenders[:8]}"
        )
        tracker.assert_clean("reduced motion")
    finally:
        bctx.close()


@register_test(2, "t2_no_broken_tailwind_tokens_or_dark_leak")
def t2_no_broken_tailwind_tokens_or_dark_leak(ctx: RunContext) -> None:
    """No undefined text-on-primary-container class usage or OS-dark leakage when Studio theme is light."""
    bctx, page, tracker = new_context_and_page(ctx, color_scheme="dark")
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        toggle_theme_via_palette(page, "light")

        # Open CommandPalette + ExportModal briefly to inspect their DOM nodes too.
        open_command_palette(page)
        bad_classes = list(check_undefined_token_classes(page))
        page.keyboard.press("Escape")
        shadow_root(page).get_by_role("dialog", name="Morph Command Palette").wait_for(state="hidden")

        press_mod(page, "e")
        export_dlg = shadow_root(page).get_by_role("dialog", name="Export Visual Intent")
        export_dlg.wait_for(state="visible")
        bad_classes.extend(check_undefined_token_classes(page))
        page.keyboard.press("Escape")
        export_dlg.wait_for(state="hidden")

        assert not bad_classes, f"Undefined Tailwind token class(es) detected in DOM: {sorted(set(bad_classes))}"

        # Also inspect Tailwind dark:ring-[#141518] leak inside Shadow DOM CSS when [data-theme="light"].
        has_media_dark_ring = page.evaluate(
            """(sel) => {
                const root = document.querySelector(sel)?.shadowRoot;
                if (!root) return false;
                for (const s of root.querySelectorAll('style')) {
                    const txt = s.textContent || '';
                    if (txt.includes('@media (prefers-color-scheme: dark)') && txt.includes('ring-')) {
                        return true;
                    }
                }
                return false;
            }""",
            SHADOW_HOST,
        )
        assert not has_media_dark_ring, (
            "Shadow DOM CSS still uses prefers-color-scheme media query for dark: ring styles instead of [data-theme='dark']"
        )
        tracker.assert_clean("broken tokens")
    finally:
        bctx.close()


@register_test(2, "t2_viewport_overflow_1280x720")
def t2_viewport_overflow_1280x720(ctx: RunContext) -> None:
    """Studio, Companion, ExportModal, and Lens fit cleanly within 1280x720 with no overflow."""
    bctx, page, tracker = new_context_and_page(ctx, viewport=DEFAULT_VIEWPORT)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        shadow_root(page).get_by_role("button", name=re.compile(r"Toggle Ask Morph", re.I)).click()
        page.wait_for_timeout(200)
        assert_no_horizontal_overflow(page, "Studio + Inspector + Companion")

        press_mod(page, "e")
        export_dlg = shadow_root(page).get_by_role("dialog", name="Export Visual Intent")
        export_dlg.wait_for(state="visible")
        assert_no_horizontal_overflow(page, "ExportModal")
        page.keyboard.press("Escape")
        export_dlg.wait_for(state="hidden")

        open_lens(page, ctx.base_url, preset="audit", tab="design-md")
        wait_for_lens_scan_complete(page)
        assert_no_horizontal_overflow(page, "Lens DesignMdTab")

        shadow_root(page).get_by_role("tab", name=re.compile(r"^Audit")).click()
        page.wait_for_timeout(200)
        assert_no_horizontal_overflow(page, "Lens PageAuditTab")
        tracker.assert_clean("viewport overflow")
    finally:
        bctx.close()


@register_test(2, "t2_top_center_notification_pills_no_overlap")
def t2_top_center_notification_pills_no_overlap(ctx: RunContext) -> None:
    """Simultaneous top-center status pills stack without overlapping bounding rects."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        apply_inspector_border_radius(page, "16px")
        page.wait_for_timeout(150)

        # Ensure focus is outside Inspector inputs so bare shortcuts fire cleanly.
        page.evaluate(
            """(sel) => {
                if (document.activeElement && typeof document.activeElement.blur === 'function') {
                    document.activeElement.blur();
                }
                const sr = document.querySelector(sel)?.shadowRoot;
                if (sr && sr.activeElement && typeof sr.activeElement.blur === 'function') {
                    sr.activeElement.blur();
                }
            }""",
            SHADOW_HOST,
        )
        page.keyboard.press("Escape")  # dismiss any open popover
        page.keyboard.press("m")       # trigger real Move tool toast pill
        page.wait_for_timeout(100)
        page.keyboard.down("\\")       # hold override-peek pill simultaneously
        try:
            page.wait_for_timeout(200)
            pills = sample_top_center_pills(page)
        finally:
            page.keyboard.up("\\")

        assert len(pills) >= 2, (
            f"Expected at least 2 simultaneous top-center pills (toast + override peek), got {len(pills)}: {pills}"
        )
        overlaps = []
        for i in range(len(pills)):
            for j in range(i + 1, len(pills)):
                area = rect_overlap_area(pills[i], pills[j])
                if area > 1.0:
                    overlaps.append({"a": pills[i]["text"], "b": pills[j]["text"], "area": round(area, 1)})
        assert not overlaps, f"Top-center notification pills overlap: {overlaps}"
        tracker.assert_clean("notification pill overlap")
    finally:
        bctx.close()


@register_test(2, "t2_special_char_and_empty_prompt_resilience")
def t2_special_char_and_empty_prompt_resilience(ctx: RunContext) -> None:
    """Empty prompts and XSS / CSS-breakout payloads do not execute scripts or crash Morph."""
    bctx, page, tracker = new_context_and_page(ctx)
    try:
        open_studio(page, ctx.base_url)
        select_sandbox_element(page, "main h1")
        sr = shadow_root(page)

        payload = '<img src=x onerror="window.__morph_xss=1"> ; } background:url(javascript:alert(1)) /*'

        # 1. Note composer with special chars (Save note intentionally hides on whitespace-only draft)
        ensure_inspector_tab(page, "Changes")
        note_input = sr.get_by_label(re.compile(r"^Add note for "))
        note_input.fill("   ")
        assert sr.get_by_role("button", name="Save note").count() == 0, (
            "Save note button should stay hidden for whitespace-only draft"
        )
        note_input.fill(payload)
        sr.get_by_role("button", name="Save note").click()
        page.wait_for_timeout(200)

        # 2. Ask Morph composer with empty + adversarial payload
        sr.get_by_role("button", name=re.compile(r"Toggle Ask Morph", re.I)).click()
        composer = sr.locator("textarea").first
        composer.wait_for(state="visible")
        composer.fill("   ")
        composer.press("Enter")
        composer.fill(payload)
        send_btn = sr.get_by_role("button", name="Send design intent")
        if send_btn.count() > 0 and send_btn.is_visible() and send_btn.is_enabled():
            send_btn.click()
        else:
            composer.press("Enter")
        page.wait_for_timeout(500)

        xss_triggered = page.evaluate("() => Boolean(window.__morph_xss)")
        assert not xss_triggered, "XSS payload executed inside host page!"
        tracker.assert_clean("special char resilience")
    finally:
        bctx.close()


@register_test(2, "t2_dist_popup_a11y_contrast_and_motion", modes=("dist",))
def t2_dist_popup_a11y_contrast_and_motion(ctx: RunContext) -> None:
    """Built dist/popup.html passes placeholder WCAG AA contrast (>= 4.5:1) and reduced-motion rules."""
    if ctx.mode != "dist":
        raise SkipTest("Runs in --mode dist only")

    bctx, page, tracker = new_context_and_page(
        ctx, viewport=POPUP_VIEWPORT, reduced_motion="reduce", color_scheme="dark"
    )
    try:
        page.goto(ctx.base_url + "/popup.html", wait_until="domcontentloaded")
        page.get_by_role("button", name="Open settings").wait_for(state="visible")
        page.get_by_role("button", name="Open settings").click()
        page.get_by_role("button", name="Back to home").wait_for(state="visible")

        violations: dict[str, list[dict[str, object]]] = {}
        for theme_label in ("Dark", "Light"):
            btn = page.get_by_role("button", name=theme_label, exact=True)
            if btn.count() > 0 and btn.first.is_visible():
                btn.first.click()
                page.wait_for_timeout(150)
            res = audit_wcag_contrast(page, in_shadow=False, check_placeholders=True)
            if res["violations"]:
                violations[theme_label] = res["violations"][:10]

        offenders = check_reduced_motion_active(page, in_shadow=False)
        assert not violations, f"dist/popup.html WCAG AA violations: {violations}"
        assert not offenders, f"dist/popup.html ignores prefers-reduced-motion: {offenders[:8]}"
        tracker.assert_clean("dist popup a11y")
    finally:
        bctx.close()
