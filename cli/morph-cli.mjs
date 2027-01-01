#!/usr/bin/env node
/**
 * Morph zero-MCP CLI over the local HTTP bridge (default http://127.0.0.1:4567).
 * Commands:
 *   morph status
 *   morph pull
 *   morph apply <manifest.json>
 *   morph audit
 *   morph skills list
 */
import fs from 'fs';
import path from 'path';

const DEFAULT_PORT = Number(process.env.MORPH_PORT || 4567);
const BASE_URL = (process.env.MORPH_BRIDGE_URL || `http://127.0.0.1:${DEFAULT_PORT}`).replace(/\/+$/, '');
const TOKEN = process.env.MORPH_TOKEN || '';

function out(value) {
  const line = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
  process.stdout.write(`${line}\n`);
}

function errOut(message) {
  process.stderr.write(`morph: ${message}\n`);
}

function buildHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (TOKEN) headers.Authorization = `Bearer ${TOKEN}`;
  return headers;
}

async function fetchJson(pathname, options = {}) {
  const res = await fetch(`${BASE_URL}${pathname}`, {
    ...options,
    headers: {
      ...buildHeaders(),
      ...(options.headers || {}),
    },
  });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (parseErr) {
    throw new Error(`Invalid JSON from ${pathname}: ${parseErr instanceof Error ? parseErr.message : String(parseErr)}`);
  }
  if (!res.ok) {
    const msg = data && typeof data.error === 'string' ? data.error : `HTTP ${res.status}`;
    throw new Error(`${pathname} failed: ${msg}`);
  }
  return data;
}

function listWorkspaceSkills(cwd) {
  const skillsDir = path.join(cwd, '.morph', 'skills');
  const results = [];
  if (fs.existsSync(skillsDir)) {
    for (const entry of fs.readdirSync(skillsDir)) {
      if (!entry.endsWith('.md')) continue;
      results.push({
        name: entry.replace(/\.md$/i, ''),
        file: path.join('.morph', 'skills', entry),
        source: 'repo',
      });
    }
  }
  const bundledSkill = path.join(cwd, 'morph-skill', 'SKILL.md');
  if (fs.existsSync(bundledSkill)) {
    results.push({
      name: 'morph-cli',
      file: path.join('morph-skill', 'SKILL.md'),
      source: 'bundled',
    });
  }
  return results;
}

function printHelp() {
  out([
    'Morph CLI (zero-MCP local bridge client)',
    '',
    'Usage:',
    '  morph status                 Check local bridge health and connected tabs',
    '  morph pull                   Fetch pending visual edits from the bridge',
    '  morph apply <file.json>      Post an edit manifest JSON file to the bridge',
    '  morph audit                  Summarize pending edits, structural flags, and contrast risks',
    '  morph skills list            List workspace .morph/skills/*.md and bundled SKILL.md',
    '',
    'Environment:',
    '  MORPH_PORT=4567              Bridge port override',
    '  MORPH_BRIDGE_URL=...         Full base URL override',
    '  MORPH_TOKEN=...              Optional Bearer token for authenticated bridges',
  ].join('\n'));
}

async function run() {
  const args = process.argv.slice(2);
  const cmd = args[0] || 'help';
  const sub = args[1] || '';

  if (cmd === 'help' || cmd === '--help' || cmd === '-h') {
    printHelp();
    return;
  }

  if (cmd === 'status') {
    const status = await fetchJson('/api/ui-edits/status');
    out({
      ok: true,
      bridgeUrl: BASE_URL,
      ...status,
    });
    return;
  }

  if (cmd === 'pull') {
    const data = await fetchJson('/api/ui-edits');
    out(data);
    return;
  }

  if (cmd === 'apply') {
    const fileArg = sub;
    if (!fileArg) {
      errOut('Missing manifest file path. Usage: morph apply <manifest.json>');
      process.exitCode = 1;
      return;
    }
    const resolved = path.resolve(process.cwd(), fileArg);
    const raw = fs.readFileSync(resolved, 'utf8');
    const payload = JSON.parse(raw);
    const data = await fetchJson('/api/ui-edits', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    out(data);
    return;
  }

  if (cmd === 'audit') {
    const data = await fetchJson('/api/ui-edits');
    const edits = Array.isArray(data.edits) ? data.edits : [];
    const directCount = edits.filter((e) => !e.structural).length;
    const structuralCount = edits.filter((e) => Boolean(e.structural)).length;
    const files = Array.from(
      new Set(edits.map((e) => e.sourceFile || e.target?.source_file).filter(Boolean)),
    );
    out({
      ok: true,
      totalEdits: edits.length,
      directCount,
      structuralCount,
      touchedFiles: files,
    });
    return;
  }

  if (cmd === 'skills' && sub === 'list') {
    const skills = listWorkspaceSkills(process.cwd());
    out({ ok: true, count: skills.length, skills });
    return;
  }

  errOut(`Unknown command: ${args.join(' ')}`);
  printHelp();
  process.exitCode = 1;
}

run().catch((err) => {
  errOut(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
