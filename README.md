# Morph

Live visual design layer, automated Design Bug Bot, and MCP bridge for React applications and AI coding agents.

Morph runs both as a **Manifest V3 Chrome Extension** (injected inside an isolated Shadow DOM over any live React app) and as a **standalone Web Sandbox** (`npm run dev`). It combines three integrated workspaces:

- **Visual Lens** — Live DOM scanning, WCAG contrast and typography audits, Information Architecture (IA) tree map, component inventory, token drift detection, `DESIGN.md` baseline memory, and AI-ready JSON prompt export.
- **Studio Workspace** — Direct-manipulation React canvas with Fiber `_debugSource` line pinning, Tailwind v3/v4 reverse-mapping, inline text editing, motion presets, keyframe timeline, annotations, and Playwright/HTML report exports.
- **Design Bug Bot** — Automated live-DOM + post-HMR + MCP UI/UX reviewer that scores the page (0–100), supports `Current / Fixed` live CSS previews, saves learned rules to your Taste profile (`AGENTS.md` / `.cursorrules`), dispatches fixes via MCP, and runs headless checks on git diffs.

## Architecture Overview

- **Main World (`src/page-bridge.ts`)** — Zero-dependency React Fiber inspector (`__reactFiber$`, `_debugSource`, props), live CSS override engine, `PREVIEW_BUG_FIX` patching, HMR settle detection (`HMR_SETTLED`), and typed message bridge.
- **Isolated World UI (`src/content/index.tsx`)** — Shadow DOM host (`#visual-react-editor-root`) with scoped Tailwind CSS, zero-dependency WAAPI scan sweep (`src/components/motion/wave-reveal.tsx`), unified `CommandPalette`, Visual Lens, Studio, and Design Bug Bot panels.
- **Service Worker (`src/background.ts`)** — Per-tab activation, `chrome.storage.local` persistence, optional debugger viewport emulation, and WebSocket bridge to the local MCP server.
- **MCP Server (`mcp-server/morph-mcp.mjs`)** — Zero-dependency Node.js HTTP/WS/stdio MCP server (`127.0.0.1:4567`) with a 5 MB JSON payload guard and scan persistence in `.morph/scans.json` via `mcp-server/scan-store.mjs`.

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full directory layout and message flows, and `docs/` for the Morph brand book.

## Getting Started

**Prerequisites:** Node.js

```bash
npm install
```

### Web Sandbox

```bash
npm run dev
```

Starts the local Vite sandbox on `http://localhost:3000`.

### Chrome Extension Build

```bash
npm run build
```

Type-checks and bundles the extension into `dist/`. Load `dist/` via `chrome://extensions` with **Developer mode** enabled (`Load unpacked`).

### Checks & Tests

```bash
npm run typecheck   # TypeScript verification (tsc --noEmit)
npm test            # Vitest unit tests
```

## MCP Server & Design Bug Bot CLI

Start the local MCP bridge (`127.0.0.1:4567`):

```bash
npm run mcp
```

Run Design Bug Bot headlessly against your working tree or a specific commit:

```bash
node mcp-server/morph-mcp.mjs check
node mcp-server/morph-mcp.mjs check --commit HEAD
node mcp-server/morph-mcp.mjs check --strict
```

When linked or installed globally, use `npx morph-mcp check [--commit <ref>] [--strict]`.

### Design Bug Bot Workflow

1. Run a **Visual Scan** or click **Bug Bot** in the top switcher (or open it from the unified Command Palette with `Cmd/Ctrl + K`).
2. Review findings grouped by severity (`critical`, `warning`, `suggestion`) across contrast, layout overflow, token drift, anti-slop, typography, component reuse, and runtime errors.
3. Toggle **Current / Fixed** to preview proposed CSS patches directly on the live DOM before editing source code.
4. Click **Save to Taste** to persist preferences into `AGENTS.md` / `.cursorrules`, **Apply to Code** to send targeted fixes through the MCP server, or **Dismiss / Restore** individual rules.
5. Edits trigger automatic post-HMR re-checks (`HMR_SETTLED`) with live score deltas.
