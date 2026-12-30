# Morph E2E Test Infrastructure (`TEST_INFRA.md`)

Opaque-box, zero-npm-dependency **Python Playwright** E2E suite verifying Morph's web sandbox (`src/web/DemoSandbox.tsx`) and built Chrome extension popup/bundle (`dist/`) across Tiers 1–4.

## Why Python Playwright?
- Pre-installed in the environment: Python `playwright 1.65.2` (`/opt/pyenv/shims/playwright`) with cached browsers at `PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright` (`chromium-1255`, `chromium_headless_shell-1255`).
- Node `playwright` is not installed, so this suite requires **zero npm installs** and never touches `package.json` or `package-lock.json`.

## Directory Layout
```text
tests/e2e/
├── __init__.py                # Package marker
├── helpers.py                 # Shadow DOM helpers, WCAG 2.2 AA audit, Vite/dist servers, fixtures
├── tier1_features.py          # Tier 1: Core feature coverage (10 tests)
├── tier2_boundaries_a11y.py   # Tier 2: Boundaries, click safety, focus traps, WCAG, motion (10 tests)
├── tier3_cross_feature.py     # Tier 3: Cross-feature workflows (5 tests)
├── tier4_scenarios.py         # Tier 4: Real-world builder scenarios & dist verification (5 tests)
└── run_e2e.py                 # Unified CLI runner with process-group cleanup & JSON reporting
```

## Runner CLI (`tests/e2e/run_e2e.py`)

```bash
# Run all tiers against the live Vite dev sandbox (auto-starts & tears down free-port server)
python3 tests/e2e/run_e2e.py --mode sandbox --tier all

# Run a single tier
python3 tests/e2e/run_e2e.py --mode sandbox --tier 2

# Run dist checks (manifest, asset leakage, popup.html contrast, reduced motion, Home <-> Settings)
python3 tests/e2e/run_e2e.py --mode dist --tier all

# Emit structured JSON report and optional failure screenshots
python3 tests/e2e/run_e2e.py --mode sandbox --tier all \
  --json-report /path/to/e2e-report.json \
  --screenshots-dir /path/to/screenshots
```

### Flags
| Flag | Default | Description |
|---|---|---|
| `--mode` | `sandbox` | `sandbox` (starts `npx vite --host 127.0.0.1 --port <free> --strictPort`) or `dist` (serves `dist/` statically via Python `ThreadingHTTPServer`) |
| `--tier` | `all` | `1`, `2`, `3`, `4`, or `all` |
| `--json-report` | `None` | Optional path to write structured JSON results |
| `--screenshots-dir` | `None` | Optional path to save failure PNG screenshots (disabled by default to avoid clutter) |
| `--headed` | `False` | Run Chromium headed for local debugging |
| `--timeout-ms` | `15000` | Default Playwright action/locator timeout |
| `--server-timeout-s` | `35.0` | Max wait for Vite/static server HTTP 200 readiness |

## Process & Resource Isolation
- **Sandbox mode** spawns `npx vite --host 127.0.0.1 --port <free_port> --strictPort` inside a dedicated process group (`start_new_session=True`) and terminates the entire group (`SIGTERM`, fallback `SIGKILL`) in a `finally:` block so zero stray Vite/esbuild processes leak.
- **Dist mode** runs Python's `ThreadingHTTPServer` on an ephemeral `127.0.0.1:0` port in a daemon thread and cleanly calls `shutdown()` / `server_close()` in `finally:`.
- Every test creates a fresh browser `BrowserContext` + `Page` (isolated `localStorage`, cookies, theme, reduced-motion preference) and collects uncaught `pageerror` + `console.error` events via `ErrorTracker`.

## Shadow DOM Strategy
Morph renders its content-script UI inside `#visual-react-editor-root`'s **open `shadowRoot`**, wrapped in `<div data-theme="dark|light">`.
- Locators use Playwright's native open-shadow piercing via `page.locator("#visual-react-editor-root")` chained with `.get_by_role(...)` / `.get_by_label(...)` / `.locator(...)`.
- Low-level inspection (focus trap checks against `shadowRoot.activeElement`, computed styles, bounding boxes, alpha-composited WCAG 2.2 AA contrast sampling, pseudo-element `::placeholder` colors, animation/transition durations) runs via focused `page.evaluate(...)` helpers in `tests/e2e/helpers.py`.

## Coverage Matrix (30 Tests)

| Tier | Test ID | Mode | Requirement / Risk Covered |
|---|---|---|---|
| 1 | `t1_sandbox_loads_cleanly` | sandbox | Sandbox loads with zero uncaught/console errors |
| 1 | `t1_launch_morph_studio_shadow_dom` | sandbox | Studio launches inside `#visual-react-editor-root` open Shadow DOM |
| 1 | `t1_select_element_and_inspector_tabs` | sandbox | Pick element; `InspectorDock` shows `Design` & `Changes` tabs |
| 1 | `t1_apply_live_style_tweak_and_changes_badge` | sandbox | Live style tweak updates target DOM node & increments `Changes (N)` |
| 1 | `t1_undo_redo_style_tweak` | sandbox | Undo reverts & Redo reapplies computed CSS |
| 1 | `t1_command_palette_filter_and_escape` | sandbox | `Ctrl+K` opens palette, filters commands, `Escape` closes |
| 1 | `t1_export_modal_tabs_and_diff` | sandbox | `ExportModal` switches `Prompt \| Diff \| Connect IDE`; diff has real edit |
| 1 | `t1_morph_lens_tabs_audit_system_grab` | sandbox | Lens `Audit \| System \| Grab` tabs render score, tokens, and grab UI |
| 1 | `t1_companion_ask_morph_local_prompt` | sandbox | `StitchCompanion` executes deterministic local prompt without errors |
| 1 | `t1_minimize_studio_to_edge_pill_and_reopen` | sandbox | Minimize (`Ctrl+\` / palette) to Edge pill & reopen Studio |
| 2 | `t2_post_scan_highlights_click_through_safety` | sandbox | Wait 4.8s post-scan; invisible highlights must not block host clicks |
| 2 | `t2_edits_queue_filter_correctness` | sandbox | `All`/`Live`/`Plans`/`Notes` filters match singular `kind` (catches plural bug) |
| 2 | `t2_modal_focus_traps` | sandbox | `Tab`/`Shift+Tab` × 12 stay trapped in `CommandPalette`, `ExportModal`, `ShortcutsModal` |
| 2 | `t2_theme_toggle_wcag_aa_contrast` | sandbox | Dark & light computed WCAG 2.2 AA contrast (`>= 4.5:1`) on CTAs/tabs/inputs |
| 2 | `t2_prefers_reduced_motion` | sandbox | `reduced_motion="reduce"` collapses Morph animations/transitions |
| 2 | `t2_no_broken_tailwind_tokens_or_dark_leak` | sandbox | Zero `text-on-primary-container` usage & theme-consistent surfaces |
| 2 | `t2_viewport_overflow_1280x720` | sandbox | Zero horizontal overflow & no clipped panels at `1280×720` |
| 2 | `t2_top_center_notification_pills_no_overlap` | sandbox | Top-center floating status pills stack with zero bounding-rect overlap |
| 2 | `t2_special_char_and_empty_prompt_resilience` | sandbox | Empty & adversarial XSS/CSS-breakout inputs cause no injection or crash |
| 2 | `t2_dist_popup_a11y_contrast_and_motion` | dist | `dist/popup.html` dark/light placeholder contrast `>= 4.5:1` & reduced motion |
| 3 | `t3_tweak_to_changes_to_export_diff` | sandbox | Element tweak flows through `Changes` tab into `ExportModal` `Diff` |
| 3 | `t3_lens_audit_to_grab_to_studio_transition` | sandbox | Lens `Audit` → `Grab` → Studio transitions cleanly |
| 3 | `t3_theme_toggle_mid_session_sync` | sandbox | Dark ↔ light toggle syncs `InspectorDock` & `StitchCompanion` together |
| 3 | `t3_multi_route_hash_isolation` | sandbox | Hash navigation isolates route state / recovery storage without corruption |
| 3 | `t3_local_ai_direct_prompt_or_style_fallback` | sandbox | Offline `@style` / direct prompt yields response or explicit fallback |
| 4 | `t4_builder_loop_audit_to_studio_to_export` | sandbox | Full loop: Lens Audit → Studio edit → DOM verify → Export Prompt & Diff |
| 4 | `t4_keyboard_first_workflow` | sandbox | Keyboard-driven palette, tweak, undo, redo, export, Escape teardown |
| 4 | `t4_light_mode_reduced_motion_workflow` | sandbox | Light mode + reduced motion across Studio, Export, and Lens |
| 4 | `t4_rapid_tweaks_and_reset_all_baseline` | sandbox | 4 rapid tweaks followed by Reset All restores baseline computed styles |
| 4 | `t4_dist_manifest_assets_and_popup_flow` | dist | Manifest validity, asset refs, `aistudio/` leak check, Popup Home↔Settings |

## Authoritative Sources
- Requirements & Feature Inventory: `PROJECT.md` (items #19–#33)
- DOM/ARIA/IPC Contracts: `src/web/DemoSandbox.tsx`, `src/content/index.tsx`, `src/content/lensRegistry.ts`, `src/content/components/*`, `src/popup/*`, `src/content/hooks/useShortcuts.ts`
- Survey Findings: `.agents/teamwork/explorer_survey_1/handoff.md`, `.agents/teamwork/spec_miner_survey_1/handoff.md`
