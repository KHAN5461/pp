# Morph Architecture & Scaling Guide

## 1. Execution Contexts (Manifest V3)
Morph isolates all runtime concerns across three execution contexts:

- **Main World (`src/page-bridge.ts`)** — Zero-dependency script that reads React Fiber internals (`__reactFiber$`, `_debugSource`, props), applies live style overrides and `PREVIEW_BUG_FIX` patches, manages inline text editing and pointer motion presets, detects post-HMR settles (`HMR_SETTLED`), and emits typed `PageToContentMessage` events.
- **Isolated World UI (`src/content/index.tsx`)** — Mounts the full-viewport Shadow DOM host (`#visual-react-editor-root`) with scoped Tailwind CSS. Hosts **Visual Lens** (`VisualIntelligenceModal`, `VisualScanOverlay`, `MorphLensBar`), **Studio** (`StudioWorkspace`), **Design Bug Bot** (`DesignBugBotPanel`), the zero-dependency WAAPI scan sweep (`src/components/motion/wave-reveal.tsx`), and the unified `CommandPalette` (mode-scoped `lens`, `studio`, and `Bug Bot` groups).
- **Service Worker (`src/background.ts`)** — Manages per-tab activation, `chrome.storage.local` session persistence, optional `chrome.debugger` viewport emulation, and bidirectional WebSocket bridging to `mcp-server/morph-mcp.mjs` (`127.0.0.1:4567`). All port sends go through `safePostToStudioChannel` and WebSocket sends through `safeWsSend`.

## 2. Directory Structure

```text
docs/                          # Brand book and design reference assets
src/
├── background.ts              # MV3 service worker (tabs, debugger, WS/MCP bridge)
├── page-bridge.ts             # Zero-dep main-world React Fiber inspector & DOM engine
├── components/motion/
│   └── wave-reveal.tsx        # Zero-dep WAAPI scan sweep (reduced-motion & Esc-to-skip)
├── lib/                       # Small shared UI helpers (ease.ts, focusable.ts)
├── types/editor.ts            # Shared protocol, manifest, Bug Bot, and UI state types
├── popup/                     # Compact extension popup launcher
├── web/                       # Standalone browser sandbox & chrome.* shim
├── content/
│   ├── index.tsx              # Shadow DOM root, scan milestones, Lens/Studio/Bug Bot router
│   ├── hooks/                 # useEditHistory, useShortcuts
│   ├── utils/snapshot.ts      # HUD-free tab capture & JPEG cropping
│   └── components/
│       ├── AgentCanvasWidgets.tsx
│       ├── CanvasOverlay.tsx
│       ├── CommandPalette.tsx         # Unified palette (Lens, Studio & Bug Bot actions)
│       ├── ContextMenu.tsx
│       ├── DesignBugBotPanel.tsx      # Automated UI/UX reviewer + Current/Fixed previews
│       ├── EdgeLauncher.tsx
│       ├── ExportModal.tsx
│       ├── InspectorDock.tsx
│       ├── KeyframeDrawer.tsx
│       ├── LayersDrawer.tsx
│       ├── ModeSwitcher.tsx
│       ├── MorphLensBar.tsx
│       ├── SketchLayer.tsx
│       ├── StitchCompanion.tsx
│       ├── StitchToolRail.tsx
│       ├── StudioWorkspace.tsx
│       ├── VisualIntelligenceModal.tsx
│       ├── VisualScanOverlay.tsx
│       ├── lens-tabs/         # AiLayoutTab, AssetsTab, ComponentInventoryPanel,
│       │                      # DesignMdTab, GrabComponentTab, IaTreeMapView,
│       │                      # MotionFlowTab, PageAuditTab, ThemeRemixTab, UxStructurePanel
│       └── panels/            # AiLayoutPanel, AnnotatePanel, DevPanel, MotionPanel, design/
└── utils/                     # Pure, testable engines (+ __tests__/utils.test.ts)
    ├── antiSlop.ts            # Train AI taste profile, font pairings, AGENTS.md export
    ├── contrast.ts            # WCAG contrast & color luminance math
    ├── deepScan.ts            # Deep probe: Web Vitals, SEO, fonts, images, links, score
    ├── designBugBot.ts        # Live-DOM + token + Taste rule analyzer & fix patches
    ├── domHelpers.ts          # Shared DOM traversal helpers
    ├── domScanner.ts          # Real DOM scan, WCAG contrast, landmarks, assets
    ├── download.ts            # Client-side blob download helper
    ├── geometry.ts            # Bounding-box and viewport geometry utilities
    ├── hoverHighlight.ts      # Hover-to-highlight overlay specs & tag positioning
    ├── htmlReport.ts          # Self-contained shareable critique report
    ├── ideLinks.ts            # VS Code / Cursor source-line URI builders
    ├── jsonCompiler.ts        # react-visual-intent/v1 manifest compiler
    ├── overrideDiff.ts        # Fast structural equality for override rules
    ├── playwrightExporter.ts  # Runnable morph.spec.ts generator
    ├── promptBuilder.ts       # Framework auto-detect + direct-paste agent prompt
    ├── scanDiff.ts            # Before/after scan snapshot diffing & delta badges
    ├── scanTiming.ts          # Scan stage milestones & sweep timing
    ├── spring.ts              # Lightweight spring math for UI overlays
    ├── studioBridge.ts        # Studio ↔ Lens override & review bundle helpers
    ├── tailwindMapper.ts      # CSS → Tailwind v3/v4 reverse-mapper
    ├── tokenDrift.ts          # Brand token drift analyzer
    ├── tokenMemory.ts         # Single source of truth for token & brand baseline storage
    ├── uxTaxonomy.ts          # IA tree & UX category classification
    ├── visualAnalyzer.ts      # Design.md, tokens, layouts, motion & theme remixing
    └── zipPackager.ts         # Asset pack ZIP exporter

mcp-server/
├── morph-mcp.mjs              # Zero-dep HTTP/WS/MCP bridge (127.0.0.1:4567) + CLI `check`
└── scan-store.mjs             # Persists scan history & diffs in .morph/scans.json
```

## 3. Real Scan, Design Bug Bot & Bidirectional MCP Flow

1. `startVisualScan()` drives milestone progress (`12%` → `38%` tokens → `75%` DOM scan → `90%` backend sync → `100%`) using the zero-dependency WAAPI `WaveReveal` sweep.
2. `collectDeepScanReport()` + `computeScanScore()` attach real fonts, broken/unsized images, dead links, duplicate IDs, SEO meta, Performance API vitals (`ttfbMs`, `fcpMs`, `lcpMs`), and React Fiber `_debugSource` locations.
3. Results POST to `POST http://127.0.0.1:4567/api/scan` (guarded by `readJsonBody`'s 5 MB limit) and persist via `mcp-server/scan-store.mjs` in `.morph/scans.json` (last 10 per `origin + pathname`).
4. **Design Bug Bot** evaluates the live scan, token drift, anti-slop rules, and Taste memory via `src/utils/designBugBot.ts`:
   - `PREVIEW_BUG_FIX` toggles proposed `fixedCss` patches directly in the main world without mutating source files.
   - `HMR_SETTLED` triggers post-HMR re-checks and surfaces score deltas.
   - Headless CLI (`node mcp-server/morph-mcp.mjs check [--commit <ref>] [--strict]`) runs static diff checks against git history and Taste files.
5. Agents interact over stdio MCP with `get_ui_edits`, `clear_ui_edits`, `apply_simple_patch`, `get_latest_scan`, `report_agent_status`, `ask_user_on_element`, `propose_style_variants`, `inspect_live_element`, `capture_element_snapshot`, `get_page_skeleton`, `propose_layout_upgrades`, `get_connection_status`, `get_design_tokens`, `get_runtime_errors`, `sync_taste_profile`, `watch_hmr_diff`, `run_design_bug_bot`, and `check_component_reuse`.

## 4. Recommended Next Scaling Splits
- Extract remaining layout/typography/fill sections in `InspectorDock.tsx` into `src/content/components/panels/design/`.
- Lazy-load `VisualIntelligenceModal` and `DesignBugBotPanel` with `React.lazy()` to reduce initial `dist/content.js` parse time further.
- Keep all new logic pure inside `src/utils/` with Vitest coverage in `src/utils/__tests__/`.
