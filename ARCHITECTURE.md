# Morph Architecture & Developer Guide

Morph is an in-situ visual React editor (**Morph Studio**), read-only design-system & audit drawer (**Morph Lens**), and opt-in **MCP bridge** shipped as a **Manifest V3 Chrome Extension** (`dist/`) plus a standalone **Express 5 + Vite Web Sandbox** (`server.ts`, `src/web/DemoSandbox.tsx`).

---

## 1. Execution Boundaries (Manifest V3 + Web Sandbox)

1. **MAIN World Bridge (`src/page-bridge.ts`)** — Zero-dependency IIFE (`__MORPH_BRIDGE_VERSION__ = 1`). Walks React Fiber internals (`__reactFiber$`, `_debugSource`, props), compiles safe CSS overrides via `formatSafeOverrideRulesCss()`, handles inline text editing, structural undo/redo (`safeInsertBefore()`), two-pass layout telemetry, Shadow-DOM/same-origin-iframe piercing, SPA backup pruning on `ROUTE_CHANGED`, and enforces the `window.postMessage` session nonce handshake (`MORPH_HANDSHAKE` / `BRIDGE_READY`).
2. **Isolated Content Script UI (`src/content/index.tsx`)** — Mounts `#visual-react-editor-root` open Shadow DOM with scoped Tailwind CSS (`darkMode: ['selector', '[data-theme="dark"]']`). Lazily mounts the React tree (`PING_CONTENT` listener answers before `createRoot`). Hosts Studio, Lens, `VisualScanOverlay`, `CanvasOverlay`, `AgentCanvasWidgets`, and the unified top-center notification rail (`data-morph-notification-rail="true"`).
3. **MV3 Service Worker (`src/background.ts`)** — ES module. Manages per-tab activation, `chrome.storage.local` session persistence, `captureVisibleTab`, tab URL/SPA `ROUTE_CHANGED` notifications (using `"tabs"` permission — no `chrome.debugger`), localhost-validated `PUSH_TO_MCP`, CSP-safe AI proxying (`MORPH_AI_REQUEST`, `GENERATE_AI_VARIANTS`, `ABORT_AI_REQUEST` with tracked `AbortController`s), the `morph-ai-stream` `chrome.runtime.connect` streaming port, and MCP WebSocket keepalive (`studioChannels` keyed by `tabId`).
4. **Extension Popup (`popup.html`, `src/popup/*`)** — Launch/status surface (`PopupHome`) and AI/MCP configuration (`PopupSettings`) sharing Studio's Obsidian Graphite / Warm Alabaster token ladder, light-mode flash guard, directional Home ↔ Settings transitions, and `prefers-reduced-motion: reduce` support.
5. **Opt-in MCP Server (`mcp-server/morph-mcp.mjs`)** — Zero-dependency Node.js HTTP/WebSocket/stdio MCP bridge on `127.0.0.1:4567` with a 5 MB JSON body guard, multi-tab `activeSockets` keyed by `${tabId}::${pageKey}`, scan persistence (`.morph/scans.json` via `scan-store.mjs`), and JSX patching (`jsx-patch.mjs`).
6. **Optional Gemini Proxy Server (`server.ts`)** — Express 5 + Vite middleware; **sole importer of `@google/genai`**. Serves `POST /api/gemini/generate`, `POST /api/gemini/test`, and `POST /api/gemini/stream` with optional `ALLOWED_EXTENSION_ID` CORS allowlisting, screenshot forwarding, and client-disconnect `AbortController` cancellation.

### Manifest Permissions (`manifest.json`)
- `permissions`: `activeTab`, `contextMenus`, `scripting`, `storage`, `tabs`
- `host_permissions`: `http://localhost:*/*`, `http://127.0.0.1:*/*`
- `optional_host_permissions`: `https://*/*`, `http://*/*`
- **No `chrome.debugger` permission** is declared or used. `"tabs"` is intentionally retained for multi-tab SPA `ROUTE_CHANGED` tracking (`chrome.tabs.onUpdated`), tab URL inspection, and popup status synchronization.

---

## 2. Live Directory Structure

```text
docs/                              # Brand book and design reference assets
mcp-server/
├── morph-mcp.mjs                  # Zero-dep HTTP/WS/stdio MCP server (127.0.0.1:4567)
├── scan-store.mjs                 # Persists scan history & diffs in .morph/scans.json
├── jsx-patch.mjs                  # Targeted JSX patch helper
└── jsx-patch.d.mts
scripts/
├── build.mjs                      # Multi-pass Vite build (popup/web, content IIFE, page-bridge IIFE, SW ES)
├── check-dead.mjs                 # Unreferenced file & sub-11px Tailwind font-size guard
└── generate-icons.mjs
server.ts                          # Express 5 + Vite + @google/genai proxy server
src/
├── background.ts                  # MV3 service worker (tabs, storage, AI RPC/stream proxy, MCP WS)
├── page-bridge.ts                 # Zero-dep MAIN-world React Fiber & DOM engine
├── components/
│   ├── MorphLogo.tsx              # Split-diamond mark with theme-aware CSS vars
│   └── motion/wave-reveal.tsx     # Zero-dep WAAPI scan sweep (fade & optional radial clip-path)
├── state/
│   ├── SelectionStore.tsx
│   ├── SessionStore.tsx
│   ├── SurfaceStore.tsx
│   └── studioReducer.ts
├── types/editor.ts                # 100 typed IPC contracts & domain interfaces
├── popup/                         # Popup.tsx, PopupHome.tsx, PopupSettings.tsx, popup.css, popupState.ts, main.tsx
├── web/                           # DemoSandbox.tsx, chromeShim.ts, main.tsx
├── content/
│   ├── index.tsx                  # Shadow DOM root, nonce handshake, notification rail, surface router
│   ├── styles.css                 # Obsidian Graphite / Warm Alabaster tokens, frosted shells, GPU motion
│   ├── domFallback.ts             # Route-keyed fallback (pathname + hash) & DOM utilities
│   ├── lensRegistry.ts            # Morph Lens tab metadata
│   ├── icons.ts
│   ├── zLayers.ts
│   ├── utils/snapshot.ts          # HUD-free tab capture & cropping (bounded rAF fallback)
│   ├── hooks/                     # 17 hooks: useAgentChoreographer, useCanvasShortcuts,
│   │                              #   useCompanionDirector, useDialogFocusTrap, useEditHistory,
│   │                              #   useExportQueue, useHmrVerifier, usePrefersReducedMotion,
│   │                              #   useResponsiveAudit, useSessionRecovery, useShortcuts,
│   │                              #   useStudioDrawers, useStudioHistory, useStudioSelection,
│   │                              #   useStudioState, useTreeNavigation, useVisualScan
│   └── components/
│       ├── AgentCanvasWidgets.tsx # rAF-throttled halo/badge widgets (GPU scale)
│       ├── CanvasOverlay.tsx      # Observer-driven selection & 20x20 pointer-captured handles
│       ├── CommandPalette.tsx     # Focus-trapped unified palette (Ctrl/Cmd+K)
│       ├── CompanionMentionMenu.tsx
│       ├── ContextMenu.tsx        # Role=menuitem arrow-nav menu
│       ├── DesignDiffOverlay.tsx
│       ├── EdgeLauncher.tsx       # Minimized floating pill (Mod+\ / Alt+M)
│       ├── ExportModal.tsx        # Prompt | Diff | Connect IDE (focus-trapped)
│       ├── FirstLaunchHint.tsx
│       ├── InspectorDock.tsx      # Design | Changes with sliding segmented pills
│       ├── LayersDrawer.tsx
│       ├── SelectionMiniToolbar.tsx
│       ├── ShortcutsModal.tsx     # Focus-trapped shortcut legend
│       ├── StitchCompanion.tsx    # Ask Morph chat + @review/@diff/@issue + fallback badges
│       ├── StitchToolRail.tsx     # 5-mode morphing persistent pill rail
│       ├── StudioWorkspace.tsx    # Main Studio orchestrator
│       ├── VisualIntelligenceModal.tsx
│       ├── VisualScanOverlay.tsx
│       ├── companion/             # AgentActivity, ApprovalDeck, MessageRow, MessageScroller,
│       │                          #   PromptComposer, StreamingResponse, ThinkingShimmer, TodoChecklist
│       ├── lens-tabs/             # DesignMdTab, GrabComponentTab, PageAuditTab
│       ├── panels/design/         # AutoLayoutSection, EditsQueueSection, EffectsSection,
│       │                          #   FillStrokeSection, FrameSection, TailwindTokenBar,
│       │                          #   TypographySection, shared
│       └── ui/                    # KeycapTooltip, MorphEmptyState, MorphWindowFrame,
│                                  #   QuickGeminiKeySetup, SurfaceErrorBoundary
├── core/
│   ├── ai/                        # aiAutoHeal, aiClient, aiDesignContext, aiIntentParser,
│   │                              #   designMdExtractor, director, extensionFetch, providers
│   ├── audit/                     # antiSlop, attentionHeatmap, auditStandards (isLargeTextWcagAA),
│   │                              #   directorVerify, polishAudit, responsiveAudit, siteIntelligence
│   ├── dom/                       # canvasMath, distanceGuides, domHelpers (escapeCssIdent,
│   │                              #   safeQueryVreElement, formatSafeOverrideRulesCss, walkVisibleElements),
│   │                              #   domScanner, geometry (+ geometry.test.ts)
│   ├── export/                    # jsonCompiler, overrideDiff, preExportGuardrails, promptBuilder, studioBridge
│   └── tokens/                    # contrast, designMdParser, tailwindMapper, tokenDrift, tokenMemory, visualAnalyzer
└── utils/                         # 27 pure modules (agentChoreographer, companion*, deepScan,
                                   #   designKnowledge, directPrompt, discoveryState, domToMarkdown,
                                   #   download, hardening, historyLabels, hoverHighlight, ideLinks,
                                   #   morphErrors, quickStyle, safeStorage, scanDiff, scanTiming,
                                   #   sessionStorage, settingsStore, shellState, shortcuts,
                                   #   tasteMemory, uiHelpers, viewportMediaShim, zipPackager)
                                   #   + __tests__/ (42 Vitest files; 43 total with core/dom/geometry.test.ts)
tests/e2e/                         # Zero-npm Python Playwright suite (30 tests: 28 sandbox + 2 dist)
```

---

## 3. Typed IPC Contracts (`src/types/editor.ts`)

Total: **100 typed contracts** + 1 streaming port (`morph-ai-stream`).

- **`PageToContentMessage` (17)** — `BRIDGE_READY`, `HOVER_NODE`, `SELECT_NODE`, `CONTEXT_SELECT_NODE`, `REFRESH_BOX`, `INLINE_EDIT_COMMIT`, `INLINE_EDIT_CANCEL`, `DESIGN_TOKENS`, `LIVE_INSPECT_RESULT`, `LAYOUT_DEBUG_OVERLAYS`, `RUNTIME_ERRORS`, `ASSET_EXTRACT_RESULT`, `PAGE_SKELETON`, `LAYERS_AT_POINT_RESULT`, `VISUAL_SCAN_RESULT`, `COMPONENT_INSTANCES_RESULT`, `CROSS_ORIGIN_IFRAME_CLICK`.
- **`ContentToPageMessage` (42)** — `MORPH_HANDSHAKE` (per-load session nonce), `SET_ACTIVE`, `SET_PAUSED`, `SET_INTERACTION_MODE`, `SET_PICK_MODE`, `HIGHLIGHT_COMPONENT_INSTANCES`, `RUN_VISUAL_SCAN`, `SCROLL_TO_VRE_ID`, `SELECT_BY_VRE_ID`, `REQUEST_REFRESH`, `REQUEST_LIVE_INSPECT`, `REQUEST_DESIGN_TOKENS`, `SET_LAYOUT_DEBUG`, `SET_PUSH_CANVAS`, `EXTRACT_ASSET`, `REQUEST_RUNTIME_ERRORS`, `EXTRACT_PAGE_SKELETON`, `APPLY_OVERRIDES`, `APPLY_GLOBAL_CSS`, `APPLY_TEXT`, `START_INLINE_EDIT`, `SET_WIREFRAME`, `SET_VIEWPORT`, `SET_COMPARE`, `DUPLICATE_ELEMENT`, `SET_MULTI_SELECT`, `SELECT_ANCESTOR`, `QUERY_LAYERS_AT_POINT`, `SET_EDIT_SCOPE`, `DETACH_INSTANCE`, `UNGROUP_WRAPPER`, `GROUP_IN_FLEX`, `UNDO_STRUCTURAL_ACTION`, `REDO_STRUCTURAL_ACTION`, `APPLY_STYLE_SNAPSHOT`, `SET_LAYER_LOCK`, `SET_LAYER_VISIBILITY`, `TIDY_UP_SIBLINGS`, `LOAD_FONT`, `REHYDRATE_TARGETS`, `ROUTE_CHANGED`, `REVERT_ALL`.
- **`ExtensionMessage` (41)** — `GET_TAB_STATE`, `GET_EDITOR_STATE`, `PING_CONTENT`, `TOGGLE_EDITOR`, `OPEN_SURFACE`, `LAUNCH_MORPH_LENS_FROM_CONTEXT`, `EDITOR_STATE_CHANGED`, `ROUTE_CHANGED`, `RUN_QUICK_ACTION`, `SET_STUDIO_MODE`, `CLEAR_SITE_OVERRIDES`, `SAVE_SESSION`, `LOAD_SESSION`, `CAPTURE_TAB`, `PUSH_TO_MCP`, `PUSH_WS_MCP`, `CHECK_MCP_HEALTH`, `MORPH_AI_REQUEST`, `ABORT_AI_REQUEST`, `WS_CONNECT_STUDIO`, `WS_STUDIO_STATUS`, `AGENT_STATUS`, `AGENT_ASK_USER`, `AGENT_PROPOSE_VARIANTS`, `AGENT_HMR_CLEARED`, `INSPECT_LIVE_ELEMENT_REQ`, `CAPTURE_ELEMENT_SNAPSHOT_REQ`, `USER_REPLY_TO_AGENT`, `USER_ACCEPT_VARIANT`, `LIVE_INSPECT_RESULT`, `SNAPSHOT_RESULT`, `GET_PAGE_SKELETON_REQ`, `PAGE_SKELETON_RESULT`, `GET_DESIGN_TOKENS_REQ`, `DESIGN_TOKENS_RESULT`, `GET_RUNTIME_ERRORS_REQ`, `RUNTIME_ERRORS_RESULT`, `SYNC_TASTE_PROFILE`, `PROPOSE_LAYOUT_UPGRADES`, `PUSH_PAGE_SKELETON`, `GENERATE_AI_VARIANTS`.
- **Streaming Port (`chrome.runtime.connect({ name: 'morph-ai-stream' })`)** — Streams SSE chunks (`STREAM_CHUNK` / `STREAM_DONE` / `STREAM_ERROR`) from `background.ts` to the content script so host-page CSP never blocks AI calls, with `START_STREAM` and `ABORT_STREAM` messages keyed by `requestId`.

---

## 4. MCP Bridge (`mcp-server/morph-mcp.mjs`)

- Listens on `127.0.0.1:4567` (HTTP + WebSocket + stdio MCP).
- **Multi-tab isolation**: `activeSockets` is keyed by `${tabId}::${pageKey}` so multiple tabs on `http://localhost:3000/` never overwrite each other.
- **17 MCP Tools**: `get_ui_edits`, `clear_ui_edits`, `apply_simple_patch`, `get_latest_scan`, `report_agent_status`, `ask_user_on_element`, `propose_style_variants`, `inspect_live_element`, `capture_element_snapshot`, `get_page_skeleton`, `propose_layout_upgrades`, `get_connection_status`, `get_design_tokens`, `get_runtime_errors`, `sync_taste_profile`, `watch_hmr_diff`, `sync_project_config`.
- **1 MCP Prompt**: `morph-apply`.

---

## 5. AI Transport, Security & Fallbacks

- **Default Settings (`src/utils/settingsStore.ts`)**: `aiProvider: 'none'`, `mcpEnabled: false`, `aiAutonomyMode: 'autopilot'`.
- **CSP-Safe Execution**: External provider calls and SSE streaming route through `background.ts` (`MORPH_AI_REQUEST`, `morph-ai-stream`) with `ABORT_AI_REQUEST` cancellation and localhost/HTTPS allowlisting. `PUSH_TO_MCP` is restricted to `localhost`/`127.0.0.1`.
- **Explicit Source & Fallback Attribution**: `providers.ts` returns structured `source` (`'ai' | 'server' | 'on-device' | 'local' | 'remote'`) and `fallbackReason` so Studio surfaces non-blocking warning badges rather than silently swallowing errors.
- **Zero-HTML-Injection Posture**: No `innerHTML`, `dangerouslySetInnerHTML`, `document.write`, or `eval(`. Dynamic CSS rules pass through `formatSafeOverrideRulesCss()` and selectors through `escapeCssIdent()` / `safeQueryVreElement()`.
- **Shared WCAG Thresholds**: `isLargeTextWcagAA()` in `src/core/audit/auditStandards.ts` is the single source of truth shared by `domScanner.ts`, `aiAutoHeal.ts`, and `preExportGuardrails.ts`.

---

## 6. Known Future Scaling Opportunities

- **Decompose giant UI orchestrators**: `StudioWorkspace.tsx` and `src/content/index.tsx` can be split into focused layer components to shrink re-render blast radius.
- **Content/Popup bundle splitting**: `@google/genai` is already isolated to `server.ts`, but `providers.ts` and `designKnowledge.ts` are still statically imported into `content.js` and `popup.js` (and `scripts/build.mjs` sets `inlineDynamicImports: true` for `content.js`). Moving AI execution strictly behind `background.ts` RPC would significantly reduce per-tab parse weight.
