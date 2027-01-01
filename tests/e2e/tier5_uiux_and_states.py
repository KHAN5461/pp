"""Tier 5 E2E: UI/UX geometry, typography, mutual exclusion, adversarial fixture, and states."""

from __future__ import annotations

import re

from tests.e2e.helpers import (
    RunContext,
    apply_inspector_border_radius,
    assert_no_horizontal_overflow,
    assert_typography_and_overflow,
    assert_zero_overlap,
    new_context_and_page,
    open_command_palette,
    open_lens,
    open_studio,
    register_test,
    select_sandbox_element,
    shadow_root,
    toggle_theme_via_palette,
    wait_for_lens_scan_complete,
)


@register_test(5, "zero_overlap_desktop_and_mobile")
def test_zero_overlap_desktop_and_mobile(ctx: RunContext) -> None:
    bctx, page, tracker = new_context_and_page(ctx, viewport={"width": 1280, "height": 800})
    try:
        open_studio(page, ctx.base_url, preset="saas")
        select_sandbox_element(page, "main h1")
        assert_zero_overlap(page, label="1280x800 selected")

        page.set_viewport_size({"width": 390, "height": 844})
        page.wait_for_timeout(200)
        assert_no_horizontal_overflow(page, label="390x844 studio rail")
        assert_zero_overlap(page, label="390x844 studio rail")
        tracker.assert_clean("t5_zero_overlap")
    finally:
        bctx.close()


@register_test(5, "typography_and_panel_overflow_themes")
def test_typography_and_panel_overflow_themes(ctx: RunContext) -> None:
    bctx, page, tracker = new_context_and_page(ctx, viewport={"width": 1280, "height": 800})
    try:
        open_lens(page, ctx.base_url, preset="saas", tab="audit")
        wait_for_lens_scan_complete(page)
        assert_typography_and_overflow(page, min_font_px=11.0, label="dark lens audit")

        open_studio(page, ctx.base_url, preset="paper")
        toggle_theme_via_palette(page, "light")
        select_sandbox_element(page, "main h1")
        assert_typography_and_overflow(page, min_font_px=11.0, label="light paper inspector")
        tracker.assert_clean("t5_typography_themes")
    finally:
        bctx.close()


@register_test(5, "evil_site_adversarial_resilience")
def test_evil_site_adversarial_resilience(ctx: RunContext) -> None:
    bctx, page, tracker = new_context_and_page(ctx, viewport={"width": 1280, "height": 800})
    try:
        open_studio(page, ctx.base_url, preset="evil")
        page.locator("#evil-injection h1").wait_for(state="visible")
        page.locator("iframe").wait_for(state="visible")
        assert_zero_overlap(page, label="evil site studio")
        assert_no_horizontal_overflow(page, label="evil site studio")
        tracker.assert_clean("t5_evil_site")
    finally:
        bctx.close()


@register_test(5, "quiet_chrome_play_mode")
def test_quiet_chrome_play_mode(ctx: RunContext) -> None:
    bctx, page, tracker = new_context_and_page(ctx, viewport={"width": 1280, "height": 800})
    try:
        open_studio(page, ctx.base_url, preset="saas")
        sr = shadow_root(page)
        play_btn = sr.get_by_role("button", name=re.compile(r"Switch to Action mode", re.I))
        play_btn.click()
        design_btn = sr.get_by_role("button", name=re.compile(r"Switch to Design mode", re.I))
        design_btn.wait_for(state="visible")
        assert design_btn.get_attribute("aria-pressed") == "true"
        tracker.assert_clean("t5_play_mode")
    finally:
        bctx.close()


@register_test(5, "mutual_exclusion_and_undo_integrity")
def test_mutual_exclusion_and_undo_integrity(ctx: RunContext) -> None:
    bctx, page, tracker = new_context_and_page(ctx, viewport={"width": 1280, "height": 800})
    try:
        open_studio(page, ctx.base_url, preset="saas")
        target = select_sandbox_element(page, "main section")
        before_radius = target.evaluate("el => getComputedStyle(el).borderRadius")

        apply_inspector_border_radius(page, "28px")
        after_radius = target.evaluate("el => getComputedStyle(el).borderRadius")
        assert after_radius != before_radius or after_radius == "28px", (
            f"Expected borderRadius change from {before_radius!r}"
        )

        undo_btn = shadow_root(page).get_by_role("button", name=re.compile(r"^Undo", re.I)).first
        undo_btn.click()
        page.wait_for_timeout(150)
        reverted_radius = target.evaluate("el => getComputedStyle(el).borderRadius")
        assert reverted_radius == before_radius, (
            f"Undo mismatch: expected {before_radius!r}, got {reverted_radius!r}"
        )
        tracker.assert_clean("t5_undo_integrity")
    finally:
        bctx.close()


@register_test(5, "popup_settings_renders_body")
def test_popup_settings_renders_body(ctx: RunContext) -> None:
    bctx, page, tracker = new_context_and_page(ctx, viewport={"width": 1280, "height": 800})
    try:
        page.goto(f"{ctx.base_url}/", wait_until="domcontentloaded")
        page.get_by_role("button", name=re.compile(r"Extension Popup", re.I)).click()
        popup = page.locator('[aria-label="Morph Extension Popup"]')
        popup.wait_for(state="visible")
        popup.get_by_role("button", name="Open settings").click()
        key_input = popup.locator("#morph-ai-key")
        key_input.wait_for(state="visible")
        assert key_input.bounding_box() is not None, "PopupSettings body failed to render"
        tracker.assert_clean("t5_popup_settings")
    finally:
        bctx.close()


@register_test(5, "keyboard_escape_closes_palette")
def test_keyboard_escape_closes_palette(ctx: RunContext) -> None:
    bctx, page, tracker = new_context_and_page(ctx, viewport={"width": 1280, "height": 800})
    try:
        open_studio(page, ctx.base_url, preset="saas")
        dialog = open_command_palette(page)
        page.keyboard.press("Escape")
        dialog.wait_for(state="hidden")
        tracker.assert_clean("t5_keyboard_escape")
    finally:
        bctx.close()
