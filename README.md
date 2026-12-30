# Morph

*Shape the live app. Ship the real code.*

Morph is an in-situ, Shadow-DOM-isolated visual React editor (**Morph Studio**), read-only design-system & audit drawer (**Morph Lens**), and opt-in **MCP bridge** shipped as a **Manifest V3 Chrome Extension** (`dist/`) plus a standalone **Express 5 + Vite Web Sandbox** (`server.ts`, `src/web/DemoSandbox.tsx`).

## Product Surfaces

- **Morph Studio** — Live direct-manipulation React canvas (`Select V | Move M | Comment C`), Fiber `_debugSource` pinning, inline text editing, pointer-captured resize/radius handles, 2-tab `InspectorDock` (`Design | Changes`), floating `SelectionMiniToolbar`, `CommandPalette` (`Ctrl/⌘+K`), `StitchCompanion` (`Ask Morph` with `@review`, `@diff`, `@issue`, `@style`, `@copy`), embodied AI choreographer (autopilot default with visible fallback badges), and 3-tab `ExportModal` (`Prompt | Diff | Connect IDE`).
- **Morph Lens** — Read-only inspection and extraction drawer with 3 focused tabs (`Grab | System | Audit`): component grab & spec export (`GrabComponentTab`), `DESIGN.md` & token extraction (`DesignMdTab`), and WCAG 2.2 AA / layout / typography / runtime audit scoring (`PageAuditTab`).
- **Extension Popup** — Launch & status surface (`PopupHome`) with unified dark/light theme tokens, directional Home ↔ Settings transitions (`PopupSettings`), AI provider configuration, and MCP connection controls.

## Design & Architecture Principles

- **Selective frosted glass, matte data surfaces** — Consolidated `.morph-surface`, `.morph-island`, `.morph-glass`, and `.morph-pill-surface` shells keep subtle `backdrop-filter: blur(14px)` on floating overlays/popovers while keeping data tables, inputs, and code surfaces matte and opaque for legibility.
- **Zero-dependency Morph motion grammar** — Native CSS curves (`--morph-ease-expressive` vs `--morph-ease-spring`), WAAPI/FLIP layout transitions (`MorphWindowFrame`, `StitchToolRail`, `WaveReveal`), GPU-composited sliding segmented pills and `.morph-collapse` accordions, `@starting-style` popover entrances, and strict `prefers-reduced-motion: reduce` support.
- **WCAG 2.2 AA Contrast & Shadow-DOM A11y** — Obsidian Graphite (`dark`) and Warm Alabaster (`light`) semantic token ladders with verified `>= 4.5:1` foreground contrast on panel, input, and hover surfaces, plus Shadow-DOM-safe focus trapping (`useDialogFocusTrap`) and keyboard navigation across modals and menus.
- **AI Autonomy with Explicit Fallbacks** — Defaults to `aiAutonomyMode: 'autopilot'` with `aiProvider: 'none'` (deterministic offline engine). Supports Gemini BYOK, Express server proxy (`/api/gemini/*`), OpenAI, Anthropic, Custom/Ollama OpenAI-compatible endpoints, and Chrome on-device `LanguageModel` — routed CSP-safely through `background.ts` RPC and the `morph-ai-stream` port with real `ABORT_AI_REQUEST` cancellation and visible `fallbackReason` badges.
- **Minimal Permissions (No `chrome.debugger`)** — `manifest.json` requests `activeTab`, `contextMenus`, `scripting`, `storage`, and `tabs`. `"tabs"` is intentionally retained for multi-tab SPA `ROUTE_CHANGED` tracking (`chrome.tabs.onUpdated`), tab status queries, and popup launch state. Morph does **not** use `chrome.debugger`.

## Architecture Overview

- **MAIN World Bridge (`src/page-bridge.ts`)** — Zero-dependency IIFE (`__MORPH_BRIDGE_VERSION__ = 1`). React Fiber inspection, safe CSS override compilation, inline text editing, structural undo/redo with SPA-safe rollbacks, Shadow-DOM/same-origin-iframe piercing, and `window.postMessage` session nonce handshake.
- **Isolated Content UI (`src/content/index.tsx`)** — Shadow DOM host (`#visual-react-editor-root`) with scoped Tailwind CSS (`darkMode: ['selector', '[data-theme="dark"]']`), non-overlapping top-center notification rail, Studio & Lens workspaces, and lazy-mounted root (`PING_CONTENT` responds before `createRoot`).
- **MV3 Service Worker (`src/background.ts`)** — Per-tab lifecycle, `chrome.storage.local` persistence, `captureVisibleTab`, CSP-safe `MORPH_AI_REQUEST` / `GENERATE_AI_VARIANTS` / `ABORT_AI_REQUEST` proxy, `morph-ai-stream` `chrome.runtime.connect` streaming port, and MCP WebSocket keepalive (`studioChannels` keyed by `tabId`).
- **Opt-in MCP Server (`mcp-server/morph-mcp.mjs`)** — Zero-dependency Node.js HTTP/WebSocket/stdio MCP server (`127.0.0.1:4567`) exposing **17 tools + 1 prompt (`morph-apply`)**, multi-tab `activeSockets` keyed by `${tabId}::${pageKey}`, a 5 MB JSON guard, JSX patching (`jsx-patch.mjs`), and scan persistence in `.morph/scans.json` (`scan-store.mjs`).
- **Web Sandbox & Gemini Proxy (`server.ts`)** — Express 5 + Vite middleware (sole importer of `@google/genai`), serving `POST /api/gemini/generate`, `POST /api/gemini/test`, and `POST /api/gemini/stream` with optional `ALLOWED_EXTENSION_ID` CORS allowlisting and disconnect `AbortController` handling.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the live directory map, all **100 typed IPC contracts**, MCP tool list, and security boundaries.

## Getting Started

**Prerequisites:** Node.js (and Python 3 + Playwright for E2E tests)

```bash
npm install
```

### Web Sandbox

```bash
npm run dev
```

Starts the Express 5 + Vite sandbox on `http://localhost:3000`.

### Chrome Extension Build

```bash
npm run build
```

Runs `tsc --noEmit` and builds the Manifest V3 bundle into `dist/` (`content.js` IIFE, `page-bridge.js` IIFE, `background.js` ES module, popup & web sandbox assets, `manifest.json`, and icons — `~2.7 MB` total). Load `dist/` via `chrome://extensions` with **Developer mode** enabled (`Load unpacked`).

### MCP Server (Opt-in)

```bash
npm run mcp
```

Starts the local stdio/HTTP/WS MCP server on `127.0.0.1:4567`.

## Verification & Testing

```bash
npm run typecheck    # Strict TypeScript check (tsc --noEmit)
npm run check:dead   # Dead-file & sub-11px font-size regression check
npm test             # Vitest unit & contract suite (43 suites / 380 tests)
npm run build        # Full typecheck + extension & web production build
```

### End-to-End Suite (Python Playwright)

Zero-npm-dependency E2E suite covering core Studio/Lens workflows, `postScanHighlights` click-through safety, `EditsQueueSection` filters, Shadow DOM modal focus traps, dark/light WCAG 2.2 AA contrast, `prefers-reduced-motion: reduce`, viewport overflow, top-center pill overlap, XSS/CSS-breakout resilience, and built `dist/` manifest/asset/popup checks (**30 tests**: 28 sandbox + 2 dist). See [TEST_INFRA.md](./TEST_INFRA.md) and [TEST_READY.md](./TEST_READY.md).

```bash
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright python3 tests/e2e/run_e2e.py --mode sandbox --tier all
PLAYWRIGHT_BROWSERS_PATH=/opt/ms-playwright python3 tests/e2e/run_e2e.py --mode dist --tier all
```
