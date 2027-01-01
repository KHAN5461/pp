---
name: morph-cli
description: Drive the Morph visual React editor directly from the terminal using the zero-MCP `morph` CLI over the local bridge.
compatibility: Claude Code, OpenAI Codex, Cursor Agent Skills
---

# Morph CLI Skill

Use this skill when inspecting, applying, or auditing live visual React + Tailwind edits queued in the Morph Chrome Extension or VS Code/Cursor bridge without requiring MCP configuration.

## Available Commands

Run against the local bridge (`http://127.0.0.1:4567` by default; override with `MORPH_PORT`, `MORPH_BRIDGE_URL`, or `MORPH_TOKEN`):

1. **Check bridge health and connected browser tabs**
   ```bash
   morph status
   ```
2. **Pull pending visual edits queued from Chrome**
   ```bash
   morph pull
   ```
3. **Apply an edit manifest JSON file to the bridge**
   ```bash
   morph apply ./edits.morph.json
   ```
4. **Audit pending direct vs. structural changes and touched files**
   ```bash
   morph audit
   ```
5. **List repo and bundled Agent Skills**
   ```bash
   morph skills list
   ```

## Workflow Guidelines

1. Always run `morph status` first to confirm a connected tab or active bridge.
2. Run `morph pull` to inspect deterministic Tailwind/class deltas before editing TSX files directly.
3. Respect component-level code anchors:
   - `// @morph-skill <skill-name>` activates the named design skill automatically.
   - `// @morph-tokens` locks edits to deterministic token/DIRECT patching.
4. Keep structural refactors on a review branch (`morph/ui-polish`) when `structuralCount > 0`.
5. After applying changes, re-run `morph audit` and confirm zero unintended file touches.
