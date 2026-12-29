#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = path.join(ROOT, 'src');

const ENTRY_ALLOWLIST = new Set([
  'src/main.tsx',
  'src/vite-env.d.ts',
  'src/background.ts',
  'src/page-bridge.ts',
  'src/popup/main.tsx',
  'src/popup/index.tsx',
  'src/content/index.tsx',
  'src/content/page-bridge.ts',
  'src/background/index.ts',
  'src/web/main.tsx',
]);

const SUB11_RE = /\btext-\[(?:9|9\.5|10|10\.5)px\]/g;
const IMPORT_RE =
  /(?:import|export)\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]\s*\)/g;

function walk(dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      out.push(...walk(full));
    } else if (/\.(ts|tsx|css)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function toPosixRel(absPath) {
  return path.relative(ROOT, absPath).split(path.sep).join('/');
}

function resolveImportCandidates(fromAbs, spec) {
  if (!spec.startsWith('.')) return [];
  const base = path.resolve(path.dirname(fromAbs), spec);
  return [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
  ];
}

const allFiles = walk(SRC_DIR);
const codeFiles = allFiles.filter((f) => /\.(ts|tsx)$/.test(f));

// 1. Check for <11px font-size regressions
const sub11Hits = [];
for (const file of allFiles) {
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split(/\r?\n/);
  for (let i = 0; i < lines.length; i += 1) {
    const matches = lines[i].match(SUB11_RE);
    if (matches) {
      sub11Hits.push(`${toPosixRel(file)}:${i + 1} -> ${matches.join(', ')}`);
    }
  }
}

// 2. Build incoming import reference graph across src/ (+ server.ts, scripts/)
const referenced = new Set();
const scanFiles = [...allFiles];
for (const extra of ['server.ts', 'vite.config.ts']) {
  const p = path.join(ROOT, extra);
  if (fs.existsSync(p)) scanFiles.push(p);
}

for (const file of scanFiles) {
  const content = fs.readFileSync(file, 'utf8');
  IMPORT_RE.lastIndex = 0;
  let match;
  while ((match = IMPORT_RE.exec(content)) !== null) {
    const spec = match[1] || match[2];
    if (!spec) continue;
    for (const candidate of resolveImportCandidates(file, spec)) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        referenced.add(path.normalize(candidate));
        break;
      }
    }
  }
}

const deadFiles = [];
for (const file of codeFiles) {
  const rel = toPosixRel(file);
  if (ENTRY_ALLOWLIST.has(rel)) continue;
  if (rel.includes('/__tests__/') || /\.(test|spec)\.(ts|tsx)$/.test(rel)) continue;
  if (rel.endsWith('.d.ts')) continue;
  if (!referenced.has(path.normalize(file))) {
    deadFiles.push(rel);
  }
}

// Also allow explicit barrel exports that are legitimately consumed only by tests or public API
let failed = false;

if (sub11Hits.length > 0) {
  failed = true;
  console.error(`\n[check:dead] Found ${sub11Hits.length} sub-11px font-size regression(s):`);
  for (const hit of sub11Hits) console.error(`  - ${hit}`);
}

if (deadFiles.length > 0) {
  failed = true;
  console.error(`\n[check:dead] Found ${deadFiles.length} unreferenced file(s) in src/:`);
  for (const f of deadFiles) console.error(`  - ${f}`);
}

if (failed) {
  process.exit(1);
}

console.log(
  `[check:dead] OK — ${codeFiles.length} TS/TSX files checked, 0 dead files, 0 sub-11px font sizes.`
);
