# Morph Architecture & Scaling Guide

## 1. Execution Contexts (Manifest V3)
Morph isolates all runtime concerns across three execution contexts:

- **Main World (`src/page-bridge.ts`)** — Reads React Fiber internals (`__reactFiber$`, `_debugSource`, props), applies live style overrides, manages inline text editing, pointer motion presets, and emits typed `PageToContentMessage` events.
- **Isolated World UI (`src/content/index.tsx`)** — Mounts the full-viewport Shadow DOM host (`#visual-react-editor-root`) with scoped Tailwind CSS. Hosts both **Visual Lens** (`VisualIntelligenceModal`, `VisualScanOverlay`, `MorphLensBar`) and **Studio** (`StudioWorkspace`).
- **Service Worker (`src/background.ts`)** — Manages per-tab activation, `chrome.storage.local` session persistence, optional `chrome.debugger` viewport emulation, and bidirectional WebSocket bridging to `mcp-server/morph-mcp.mjs` (`127.0.0.1:4567`). All port sends go through `safePostToStudioChannel` and WebSocket sends through `safeWsSend`.

## 2. Directory Structure

```text
src/
├── background.ts              # MV3 service worker (tabs, debugger, WS/MCP bridge)
├── page-bridge.ts             # Main-world React Fiber inspector & DOM engine
├── types/editor.ts            # Shared protocol, manifest, and UI state types
├── popup/                     # Compact extension popup launcher
├── web/                       # Standalone browser sandbox & chrome.* shim
├── content/
│   ├── index.tsx              # Shadow DOM root, scan milestones, Lens/Studio router
│   ├── hooks/                 # useEditHistory, useShortcuts
│   ├── utils/snapshot.ts      # HUD-free tab capture & JPEG cropping
│   └── components/
│       ├── StudioWorkspace.tsx
│       ├── InspectorDock.tsx
│       ├── CanvasOverlay.tsx
│       ├── BottomToolbar.tsx
│       ├── ExportModal.tsx
│       ├── KeyframeDrawer.tsx
│       ├── VisualIntelligenceModal.tsx
│       ├── lens-tabs/         # AiLayoutTab, AssetsTab, MotionFlowTab, PageAuditTab, ThemeRemixTab
│       └── panels/            # AiLayoutPanel, AnnotatePanel, DevPanel, MotionPanel
└── utils/                     # Pure, testable engines (+ __tests__/utils.test.ts)
    ├── domScanner.ts          # Real DOM scan, WCAG contrast, landmarks, assets
    ├── deepScan.ts            # Deep probe: Web Vitals, SEO, fonts, images, links, score
    ├── visualAnalyzer.ts      # Design.md, tokens, layouts, motion & theme remixing
    ├── antiSlop.ts            # Train AI taste profile, font pairings, AGENTS.md export
    ├── tailwindMapper.ts      # CSS → Tailwind v3/v4 reverse-mapper
    ├── jsonCompiler.ts        # react-visual-intent/v1 manifest compiler
    ├── promptBuilder.ts       # Framework auto-detect + direct-paste agent prompt
    ├── overrideDiff.ts        # Fast structural equality for override rules
    ├── playwrightExporter.ts  # Runnable morph.spec.ts generator
    ├── htmlReport.ts          # Self-contained shareable critique report
    ├── tokenDrift.ts          # Brand token drift analyzer
    ├── zipPackager.ts         # Asset pack ZIP exporter
    └── studioBridge.ts        # Studio ↔ Lens override & review bundle helpers

mcp-server/
└── morph-mcp.mjs              # Local HTTP/WS/MCP bridge (127.0.0.1:4567)
                               # Persists real scan history & diffs in .morph/scans.json
```

## 3. Real Scan & Bidirectional MCP Flow

1. `startVisualScan()` drives real milestone progress (`12%` → `38%` tokens → `75%` DOM scan → `90%` backend sync → `100%`).
2. `collectDeepScanReport()` + `computeScanScore()` attach real fonts, broken/unsized images, dead links, duplicate IDs, SEO meta, and Performance API vitals (`ttfbMs`, `fcpMs`, `lcpMs`).
3. Results POST to `POST http://127.0.0.1:4567/api/scan` (persisted in `.morph/scans.json`, last 10 per `origin + pathname`).
4. Agents query `get_latest_scan`, `get_ui_edits`, `get_design_tokens`, `get_runtime_errors`, `sync_taste_profile`, and `watch_hmr_diff` over stdio MCP.

## 4. Recommended Next Scaling Splits
- Move `DesignMdTab.tsx` and `GrabComponentTab.tsx` into `src/content/components/lens-tabs/`.
- Extract `InspectorDock.tsx` (1,558L) layout/typography/fill sections into `src/content/components/panels/design/`.
- Lazy-load `VisualIntelligenceModal` and `LottieScanner` with `React.lazy()` to reduce initial `dist/content.js` parse time.
- Keep all new logic pure inside `src/utils/` with Vitest coverage in `src/utils/__tests__/`.
