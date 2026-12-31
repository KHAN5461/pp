# Morph IDE Extension

Zero-config VS Code / Cursor / Windsurf / Antigravity companion extension for the **Morph Visual React Editor** Chrome extension.

## Port Alignment Note

This extension defaults to **`127.0.0.1:4567`** (configurable via `morph.port`) so it auto-pairs zero-config with the Morph Chrome Extension (`DEFAULT_MCP_PORT = 4567` in `src/utils/settingsStore.ts`) and `mcp-server/morph-mcp.mjs`.

- Exposes `GET /health` returning `200 OK` JSON (`{ ok: true, server: "morph-ide-extension", port, connectedTabs }`) required by the Chrome extension's `800ms` preflight check.
- If `morph-mcp.mjs` already holds port `4567` (`EADDRINUSE`), the extension probes `GET /health` and enters graceful backoff/retry mode (`Morph: MCP Active`) instead of crashing.

## Features

1. **Inline CodeLens + Native Diff (`src/codeLens.ts`)**
   - Displays `Morph: N visual edit(s)`, `Preview Diff`, `Apply`, and `Discard` above matched component lines in `*.tsx`, `*.jsx`, `*.ts`, `*.js`.
   - `Preview Diff` computes the patched buffer using `mcp-server/jsx-patch.mjs` and opens a virtual `morph-preview:` document in `vscode.diff`.
   - `Apply` writes the patch via `WorkspaceEdit` (native `Ctrl+Z` / `Cmd+Z` undo).
2. **True Two-Way Sync (`src/sync.ts`)**
   - **Chrome → IDE**: `SELECT_NODE` with `sourceLocation` opens the file at `lineNumber` and applies a subtle Cobalt (`#2563eb` / `#3b82f6`) gutter decoration.
   - **IDE → Chrome**: Debounced cursor movement inside a React component sends `SPOTLIGHT_SOURCE_LOCATION` over WebSocket so Morph scrolls to and highlights the live component in Chrome.
3. **Live Repo Design-Token & `.morph/skills/*.md` Push (`src/repoContext.ts`)**
   - Watches `**/tailwind.config.*`, `**/globals.css`, `**/index.css`, and `.morph/skills/*.md`.
   - Parses CSS variables (skipping `--morph-*`), Tailwind `theme.extend` / `theme` (`colors`, `spacing`, `borderRadius`), and `.morph/skills/*.md` frontmatter and streams them to Chrome on connect and save.
4. **Pending Edits Sidebar & Git Checkpoints (`src/sidebar.ts`)**
   - Activity bar TreeView listing connected browser tabs and pending edits grouped by file.
   - 1-click **Apply to New Branch (`morph/ui-polish`)** via VS Code's built-in Git API.
   - **Copy / Send Full Context to IDE AI Chat** for structural morphs.
5. **Canvas Comment Pins → VS Code Comment Threads (`src/comments.ts`)**
   - Mirrors Morph canvas pins via `vscode.comments.createCommentController('morph', 'Morph Visual Pins')`.
   - Syncs `Resolve` / `Reopen` back to Chrome over WebSocket.

## Development & Packaging

```bash
cd ide-extension
npm install
npm run compile
npm run package
```

## Settings

| Setting | Default | Description |
|---|---|---|
| `morph.port` | `4567` | Localhost WebSocket/HTTP bridge port |
| `morph.autoStart` | `true` | Auto-start bridge server on activation |
| `morph.branchName` | `morph/ui-polish` | Branch name for `Apply to New Branch` |
