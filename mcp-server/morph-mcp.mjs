#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import readline from 'readline';
import { execFileSync } from 'child_process';
import { createScanStore } from './scan-store.mjs';

const PORT = Number(process.env.MORPH_PORT || 4567);
const NO_AUTH = process.env.MORPH_NO_AUTH === '1' || process.env.MORPH_NO_AUTH === 'true';
const SESSION_TOKEN = process.env.MORPH_TOKEN || crypto.randomBytes(32).toString('hex');
let isProxyMode = false;
/** @type {Map<string, any>} */
const MAX_BODY_BYTES = 5 * 1024 * 1024; // 5 MB safety guard

function readJsonBody(req, res, onParsed) {
  let body = '';
  let size = 0;
  let aborted = false;
  req.on('data', (chunk) => {
    if (aborted) return;
    size += chunk.length;
    if (size > MAX_BODY_BYTES) {
      aborted = true;
      res.writeHead(413, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Payload too large (max 5MB)' }));
      req.destroy();
      return;
    }
    body += chunk;
  });
  req.on('end', () => {
    if (aborted) return;
    try {
      onParsed(JSON.parse(body));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }));
    }
  });
}

const manifestQueue = new Map();
/** @type {Map<string, any>} */
const skeletonQueue = new Map();
const scanStore = createScanStore();
/** @type {Map<string, import('net').Socket>} */
const activeSockets = new Map();
/** @type {Map<string, { resolve: (val: any) => void; timer: NodeJS.Timeout; progressTimer?: NodeJS.Timeout }>} */
const pendingRpcRequests = new Map();
let latestPageKey = null;
let lastClearedAt = 0;

function sendWsJson(pageKey, payload) {
  const key = pageKey || latestPageKey;
  const sock = (key && activeSockets.get(key)) || activeSockets.values().next().value;
  if (!sock || sock.destroyed) return false;
  sock.write(encodeWsFrame(0x1, Buffer.from(JSON.stringify(payload))));
  return true;
}

function resolvePendingRpc(requestId, value) {
  const entry = pendingRpcRequests.get(requestId);
  if (!entry) return false;
  clearTimeout(entry.timer);
  if (entry.progressTimer) clearInterval(entry.progressTimer);
  pendingRpcRequests.delete(requestId);
  entry.resolve(value);
  return true;
}

function requestFromBrowser(pageKey, msgType, payload, timeoutMs, fallbackValue, onProgress) {
  const requestId = `rpc_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  return new Promise((resolve) => {
    const sent = sendWsJson(pageKey, { type: msgType, requestId, ...payload });
    if (!sent) {
      resolve({ timedOut: false, noSocket: true, data: fallbackValue });
      return;
    }
    const progressTimer = onProgress
      ? setInterval(() => onProgress(), 15000)
      : undefined;
    const timer = setTimeout(() => {
      if (progressTimer) clearInterval(progressTimer);
      pendingRpcRequests.delete(requestId);
      resolve({ timedOut: true, data: fallbackValue });
    }, timeoutMs);
    pendingRpcRequests.set(requestId, {
      resolve: (data) => resolve({ timedOut: false, data }),
      timer,
      progressTimer,
    });
  });
}

function normalizePageKey(rawUrl) {
  if (!rawUrl) return 'default';
  try {
    const u = new URL(rawUrl);
    return `${u.origin}${u.pathname}`;
  } catch {
    return String(rawUrl);
  }
}

function getPageKey(manifest) {
  return normalizePageKey(manifest?.page_context?.url);
}

function storeManifest(manifest) {
  const key = getPageKey(manifest);
  manifestQueue.set(key, {
    ...manifest,
    received_at: new Date().toISOString(),
  });
  latestPageKey = key;
  return key;
}

function isAllowedOrigin(origin) {
  if (!origin) return true; // Local CLI / non-browser requests with valid token
  if (origin.startsWith('chrome-extension://')) return true;
  try {
    const u = new URL(origin);
    return (u.protocol === 'http:' || u.protocol === 'https:') && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  } catch {
    return false;
  }
}

function isAuthorizedHttp(req) {
  if (NO_AUTH) return true;
  const token = req.headers['x-morph-token'];
  if (typeof token !== 'string' || token.length !== SESSION_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(SESSION_TOKEN));
}

function isAuthorizedWs(req) {
  if (NO_AUTH) return true;
  try {
    const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    const queryToken = url.searchParams.get('token') || '';
    const headerToken = typeof req.headers['x-morph-token'] === 'string' ? req.headers['x-morph-token'] : '';
    const token = queryToken || headerToken;
    if (token.length !== SESSION_TOKEN.length) return false;
    return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(SESSION_TOKEN));
  } catch {
    return false;
  }
}

function encodeWsFrame(opcode, payload = Buffer.alloc(0)) {
  const len = payload.length;
  let header;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

function decodeWsFrame(buf) {
  if (buf.length < 2) return null;
  const fin = (buf[0] & 0x80) !== 0;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f;
  let offset = 2;
  if (len === 126) {
    if (buf.length < 4) return null;
    len = buf.readUInt16BE(2);
    offset = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    len = Number(buf.readBigUInt64BE(2));
    offset = 10;
  }
  const maskBytes = masked ? 4 : 0;
  if (buf.length < offset + maskBytes + len) return null;
  let payload = buf.subarray(offset + maskBytes, offset + maskBytes + len);
  if (masked) {
    const mask = buf.subarray(offset, offset + 4);
    const unmasked = Buffer.alloc(len);
    for (let i = 0; i < len; i++) {
      unmasked[i] = payload[i] ^ mask[i % 4];
    }
    payload = unmasked;
  }
  return {
    fin,
    opcode,
    payload,
    bytesConsumed: offset + maskBytes + len,
  };
}

const server = http.createServer((req, res) => {
  const origin = req.headers.origin;
  if (!isAllowedOrigin(origin)) {
    res.writeHead(403, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Origin not allowed' }));
    return;
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-Morph-Token');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'GET' && req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        server: 'morph-mcp',
        port: PORT,
        connectedTabs: activeSockets.size,
      })
    );
    return;
  }

  if (!isAuthorizedHttp(req)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Unauthorized: invalid or missing X-Morph-Token' }));
    return;
  }

  if (req.method === 'POST' && req.url === '/api/ui-edits') {
    readJsonBody(req, res, (parsed) => {
      const key = storeManifest(parsed);
      process.stderr.write(`[morph-mcp] Received ${parsed?.edits?.length ?? 0} UI edits for ${key} via HTTP\n`);
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, pageKey: key }));
    });
    return;
  }

  if (req.method === 'GET' && req.url === '/api/ui-edits') {
    const latest = latestPageKey ? manifestQueue.get(latestPageKey) : null;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        latest: latest ?? { edits: [] },
        queued_pages: Array.from(manifestQueue.keys()),
        lastClearedAt,
      })
    );
    return;
  }

  if (req.method === 'GET' && req.url === '/api/ui-edits/status') {
    const pages = Array.from(manifestQueue.entries()).map(([pageKey, manifest]) => ({
      pageKey,
      editCount: Array.isArray(manifest?.edits) ? manifest.edits.length : 0,
    }));
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        pendingCount: manifestQueue.size,
        pages,
        connectedTabs: Array.from(activeSockets.keys()),
        lastClearedAt,
      })
    );
    return;
  }

  if (req.method === 'POST' && req.url === '/api/scan') {
    readJsonBody(req, res, (parsed) => {
      const key = normalizePageKey(parsed?.url || parsed?.pageKey || 'default');
      const { entry, diff, historyCount } = scanStore.save(key, parsed);
      latestPageKey = key;
      process.stderr.write(
        `[morph-mcp] Saved real scan for ${key} (score=${entry.score ?? 'n/a'}, issues=${entry.auditIssues?.length ?? 0})\n`
      );
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(
        JSON.stringify({
          ok: true,
          pageKey: key,
          score: entry.score ?? null,
          diff,
          historyCount,
        })
      );
    });
    return;
  }

  if (req.method === 'GET' && req.url?.startsWith('/api/scan')) {
    const u = new URL(req.url, `http://127.0.0.1:${PORT}`);
    const requestedKey = u.searchParams.get('pageKey')
      ? normalizePageKey(u.searchParams.get('pageKey'))
      : latestPageKey;
    const { list, latest, diff } = scanStore.get(requestedKey);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        ok: true,
        pageKey: requestedKey,
        latest,
        diff,
        history: list.map((s) => ({
          scannedAt: s.scannedAt,
          score: s.score ?? null,
          overflowCount: s.overflowCount ?? 0,
          issueCount: s.auditIssues?.length ?? 0,
        })),
      })
    );
    return;
  }

  if (req.method === 'POST' && req.url === '/api/mcp-call') {
    readJsonBody(req, res, async (parsed) => {
      try {
        if (!parsed || typeof parsed.name !== 'string') {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ content: [{ type: 'text', text: 'Missing tool name' }], isError: true }));
          return;
        }
        const result = await executeTool(parsed.name, parsed.arguments || {});
        if (!result) {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ content: [{ type: 'text', text: `Unknown tool: ${parsed.name}` }], isError: true }));
          return;
        }
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(result));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(
          JSON.stringify({
            content: [{ type: 'text', text: err instanceof Error ? err.message : String(err) }],
            isError: true,
          })
        );
      }
    });
    return;
  }

  res.writeHead(404);
  res.end();
});

server.on('upgrade', (req, socket) => {
  const origin = req.headers.origin;
  if (!isAllowedOrigin(origin) || !isAuthorizedWs(req)) {
    socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
    socket.destroy();
    return;
  }
  const key = req.headers['sec-websocket-key'];
  if (!key) {
    socket.destroy();
    return;
  }
  const accept = crypto
    .createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64');

  socket.write(
    [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${accept}`,
      '',
      '',
    ].join('\r\n')
  );

  let socketPageKey = 'default';
  try {
    const u = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    socketPageKey = u.searchParams.get('pageKey') || 'default';
  } catch {
    socketPageKey = 'default';
  }
  activeSockets.set(socketPageKey, socket);

  const cleanupSocket = () => {
    if (activeSockets.get(socketPageKey) === socket) {
      activeSockets.delete(socketPageKey);
    }
  };
  socket.on('close', cleanupSocket);
  socket.on('error', cleanupSocket);

  let buffer = Buffer.alloc(0);
  let fragmentedChunks = [];
  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (true) {
      const frame = decodeWsFrame(buffer);
      if (!frame) break;
      buffer = buffer.subarray(frame.bytesConsumed);

      if (frame.opcode === 0x8) {
        socket.write(encodeWsFrame(0x8));
        socket.end();
        cleanupSocket();
        return;
      }
      if (frame.opcode === 0x9) {
        socket.write(encodeWsFrame(0xa, frame.payload));
        continue;
      }
      if (frame.opcode === 0xa) {
        continue;
      }
      if (frame.opcode === 0x1 || frame.opcode === 0x0) {
        fragmentedChunks.push(frame.payload);
        if (frame.fin) {
          const text = Buffer.concat(fragmentedChunks).toString('utf8');
          fragmentedChunks = [];
          try {
            const parsed = JSON.parse(text);
            if (parsed?.type === 'REGISTER_STUDIO' && typeof parsed.pageKey === 'string') {
              cleanupSocket();
              socketPageKey = parsed.pageKey;
              activeSockets.set(socketPageKey, socket);
              if (!latestPageKey) latestPageKey = socketPageKey;
              process.stderr.write(`[morph-mcp] Studio WS registered for ${socketPageKey}\n`);
            } else if (
              parsed?.type === 'USER_REPLY' ||
              parsed?.type === 'VARIANT_ACCEPTED' ||
              parsed?.type === 'LIVE_INSPECT_RESULT' ||
              parsed?.type === 'SNAPSHOT_RESULT' ||
              parsed?.type === 'PAGE_SKELETON_RESULT' ||
              parsed?.type === 'DESIGN_TOKENS_RESULT' ||
              parsed?.type === 'RUNTIME_ERRORS_RESULT' ||
              parsed?.type === 'DESIGN_BUG_BOT_RESULT'
            ) {
              resolvePendingRpc(parsed.requestId, parsed);
            } else if (parsed?.type === 'PUSH_PAGE_SKELETON') {
              skeletonQueue.set(parsed.pageKey || socketPageKey, {
                skeleton: parsed.skeleton,
                screenshot: parsed.screenshot || null,
                received_at: new Date().toISOString(),
              });
              process.stderr.write(`[morph-mcp] Received Page Skeleton for ${parsed.pageKey || socketPageKey}\n`);
            } else {
              const pageKey = storeManifest(parsed);
              process.stderr.write(`[morph-mcp] Received ${parsed?.edits?.length ?? 0} UI edits for ${pageKey} via WebSocket\n`);
            }
          } catch {
            // Ignore malformed JSON payload
          }
        }
      }
    }
  });
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    isProxyMode = true;
    process.stderr.write(`[morph-mcp] Port ${PORT} already active — running in multi-window proxy mode\n`);
    return;
  }
  process.stderr.write(`[morph-mcp] Server error: ${err instanceof Error ? err.message : String(err)}\n`);
});

// ---------- Shared Static Design QA Helpers (zero-dependency) ----------
const PRIMITIVE_TO_COMPONENT = {
  button: ['Button', 'IconButton'],
  input: ['Input', 'TextField', 'SearchInput'],
  select: ['Select', 'Dropdown'],
  textarea: ['Textarea', 'TextArea'],
  dialog: ['Dialog', 'Modal', 'Sheet', 'Drawer'],
};

const BUG_BOT_WEIGHT = { critical: 12, warning: 5, suggestion: 2 };

function collectSharedComponents(cwd = process.cwd()) {
  const found = new Set();
  const roots = ['src/components', 'components'];
  const walk = (dir) => {
    if (!fs.existsSync(dir)) return;
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.name.startsWith('.') || entry.name === 'node_modules' || entry.name === '__tests__') continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(full);
      } else if (/\.(tsx|jsx)$/.test(entry.name)) {
        const base = entry.name.replace(/\.(tsx|jsx)$/, '');
        if (/^[A-Z]/.test(base)) found.add(base);
        try {
          const content = fs.readFileSync(full, 'utf8');
          const exportRe = /export\s+(?:default\s+)?(?:function|const|class)\s+([A-Z][A-Za-z0-9_]*)/g;
          let m;
          while ((m = exportRe.exec(content))) found.add(m[1]);
        } catch {
          // Ignore unreadable file
        }
      }
    }
  };
  for (const r of roots) walk(path.resolve(cwd, r));
  return Array.from(found).sort();
}

function detectComponentReuseInText(source, filePath, sharedComponents) {
  const findings = [];
  if (!source) return findings;
  const sharedSet = new Set(sharedComponents);
  const normalizedPath = String(filePath || 'unknown').replace(/\\/g, '/');
  const lines = source.split('\n');
  const rawRe = /<(button|input|select|textarea|dialog)\b[^>]*className=/g;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim().startsWith('//') || line.trim().startsWith('*')) continue;
    rawRe.lastIndex = 0;
    let m;
    while ((m = rawRe.exec(line))) {
      const tag = m[1];
      const candidates = (PRIMITIVE_TO_COMPONENT[tag] || []).filter((c) => sharedSet.has(c));
      if (candidates.length === 0) continue;
      const baseName = path.basename(normalizedPath).replace(/\.(tsx|jsx)$/, '');
      if (candidates.includes(baseName)) continue;
      findings.push({
        id: `reuse:${normalizedPath}:${i + 1}:${tag}`,
        category: 'component-reuse',
        severity: 'warning',
        title: `Raw <${tag}> duplicates shared <${candidates[0]} />`,
        detail: `${normalizedPath}:${i + 1} uses inline className on <${tag}>; reuse <${candidates[0]} /> from your components library.`,
        sourceLocation: { fileName: normalizedPath, lineNumber: i + 1 },
        suggestedTasteRule: `Prefer shared <${candidates[0]} /> instead of raw <${tag} className="...">`,
        status: 'open',
      });
    }
  }
  return findings;
}

function loadRepoTasteRules(cwd = process.cwd()) {
  const sources = [];
  const rules = [];
  const tasteJsonPath = path.join(cwd, '.morph', 'taste.json');
  if (fs.existsSync(tasteJsonPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(tasteJsonPath, 'utf8'));
      if (Array.isArray(parsed?.antiSlopRules)) {
        for (const r of parsed.antiSlopRules) {
          if (typeof r === 'string' && r.trim()) rules.push(r.trim());
        }
      }
      sources.push('.morph/taste.json');
    } catch {
      // Ignore malformed taste.json
    }
  }
  for (const name of ['AGENTS.md', '.cursorrules']) {
    const fp = path.join(cwd, name);
    if (!fs.existsSync(fp)) continue;
    try {
      const text = fs.readFileSync(fp, 'utf8');
      sources.push(name);
      for (const line of text.split('\n')) {
        const trimmed = line.trim();
        if (trimmed.startsWith('- ') && trimmed.length > 6 && trimmed.length < 180) {
          rules.push(trimmed.slice(2));
        }
      }
    } catch {
      // Ignore unreadable rule file
    }
  }
  return { sources, rules: Array.from(new Set(rules)).slice(0, 40) };
}

function parseAddedDiffLines(diffText) {
  const additions = [];
  let currentFile = null;
  let newLine = 0;
  for (const rawLine of String(diffText || '').split('\n')) {
    if (rawLine.startsWith('+++ b/')) {
      currentFile = rawLine.slice(6).trim();
      continue;
    }
    if (rawLine.startsWith('@@ ')) {
      const m = rawLine.match(/\+(\d+)/);
      if (m) newLine = parseInt(m[1], 10);
      continue;
    }
    if (!currentFile || !/\.(tsx|jsx|css)$/.test(currentFile)) continue;
    if (rawLine.startsWith('+') && !rawLine.startsWith('+++')) {
      additions.push({ file: currentFile, line: newLine, text: rawLine.slice(1) });
      newLine += 1;
    } else if (!rawLine.startsWith('-')) {
      newLine += 1;
    }
  }
  return additions;
}

function runStaticDiffCheck(cwd = process.cwd(), opts = {}) {
  const commitRef = typeof opts.commitRef === 'string' && /^[A-Za-z0-9._/~^-]+$/.test(opts.commitRef)
    ? opts.commitRef
    : null;
  let diffText = '';
  let diffError = null;
  try {
    const args = commitRef
      ? ['show', '--unified=0', '--no-color', commitRef, '--', '*.tsx', '*.jsx', '*.css']
      : ['diff', '--unified=0', '--no-color', '--', '*.tsx', '*.jsx', '*.css'];
    diffText = execFileSync('git', args, {
      cwd,
      encoding: 'utf8',
      maxBuffer: 5 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    if (!diffText.trim() && !commitRef) {
      diffText = execFileSync('git', ['diff', '--cached', '--unified=0', '--no-color', '--', '*.tsx', '*.jsx', '*.css'], {
        cwd,
        encoding: 'utf8',
        maxBuffer: 5 * 1024 * 1024,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    }
  } catch (err) {
    diffError = err instanceof Error ? err.message : String(err);
  }

  const sharedComponents = collectSharedComponents(cwd);
  const taste = loadRepoTasteRules(cwd);
  const additions = parseAddedDiffLines(diffText);
  const findings = [];
  const sharedSet = new Set(sharedComponents);
  const rawPrimitiveRe = /<(button|input|select|textarea|dialog)\b[^>]*className=/g;
  const tinyTextRe = /text-\[(?:[0-9]|1[01])px\]/;
  const hardcodedHexRe = /(?:bg|text|border)-\[#[0-9a-fA-F]{3,8}\]/;
  const slopGradientRe = /from-(?:purple|violet|fuchsia|pink)-\d+.*to-(?:indigo|blue|cyan|pink)-\d+/;

  for (const item of additions) {
    const t = item.text.trim();
    if (!t || t.startsWith('//') || t.startsWith('*')) continue;

    // 1. Component reuse
    if (/\.(tsx|jsx)$/.test(item.file)) {
      rawPrimitiveRe.lastIndex = 0;
      let m;
      while ((m = rawPrimitiveRe.exec(item.text))) {
        const tag = m[1];
        const candidates = (PRIMITIVE_TO_COMPONENT[tag] || []).filter((c) => sharedSet.has(c));
        const baseName = path.basename(item.file).replace(/\.(tsx|jsx)$/, '');
        if (candidates.length > 0 && !candidates.includes(baseName)) {
          findings.push({
            severity: 'warning',
            category: 'component-reuse',
            file: item.file,
            line: item.line,
            title: `Raw <${tag}> duplicates shared <${candidates[0]} />`,
          });
        }
      }
    }

    // 2. Tiny illegible text (< 12px)
    if (tinyTextRe.test(item.text) && !/uppercase|tracking-wider/.test(item.text)) {
      findings.push({
        severity: 'critical',
        category: 'typography',
        file: item.file,
        line: item.line,
        title: 'Text size below 12px floor detected',
      });
    }

    // 3. Hardcoded arbitrary hex token
    if (hardcodedHexRe.test(item.text)) {
      findings.push({
        severity: 'warning',
        category: 'token-drift',
        file: item.file,
        line: item.line,
        title: 'Arbitrary hex utility class bypasses semantic tokens',
      });
    }

    // 4. Generic purple/indigo slop gradient
    if (slopGradientRe.test(item.text)) {
      findings.push({
        severity: 'suggestion',
        category: 'anti-slop',
        file: item.file,
        line: item.line,
        title: 'Generic purple/indigo gradient detected',
      });
    }
  }

  let penalty = 0;
  for (const f of findings) penalty += BUG_BOT_WEIGHT[f.severity] || 2;
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const criticalCount = findings.filter((f) => f.severity === 'critical').length;

  return {
    score,
    criticalCount,
    checkedLines: additions.length,
    sharedComponentCount: sharedComponents.length,
    tasteSources: taste.sources,
    findings,
    diffError,
  };
}

function runCliCheck(argv) {
  let commitRef = null;
  let strict = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--strict') strict = true;
    else if (argv[i] === '--commit' && argv[i + 1]) {
      commitRef = argv[i + 1];
      i += 1;
    }
  }
  const result = runStaticDiffCheck(process.cwd(), { commitRef, strict });
  console.log(`Morph Design Bug Bot — Score ${result.score}/100`);
  console.log(
    `Checked ${result.checkedLines} added line(s) · ${result.sharedComponentCount} shared component(s) · Taste: ${
      result.tasteSources.length > 0 ? result.tasteSources.join(', ') : 'default'
    }`
  );
  if (result.diffError) {
    console.log(`Note: git diff unavailable (${result.diffError.split('\n')[0]})`);
  }
  if (result.findings.length === 0) {
    console.log('✓ No design bugs detected in diff.');
  } else {
    for (const f of result.findings) {
      const tag = f.severity === 'critical' ? 'CRIT' : f.severity === 'warning' ? 'WARN' : 'TIP ';
      console.log(`[${tag}] ${f.file}:${f.line}  ${f.title} (${f.category})`);
    }
  }
  const exitCode = strict && result.criticalCount > 0 ? 1 : 0;
  process.exit(exitCode);
}

if (process.argv[2] === 'check') {
  runCliCheck(process.argv.slice(3));
}

server.listen(PORT, '127.0.0.1', () => {
  process.stderr.write(`[morph-mcp] Listening on http://127.0.0.1:${PORT} and ws://127.0.0.1:${PORT}\n`);
  process.stderr.write(`[morph-mcp] Auth mode: ${NO_AUTH ? 'disabled (MORPH_NO_AUTH=1)' : `token (${SESSION_TOKEN})`}\n`);
});

// Minimal MCP stdio JSON-RPC 2.0 server
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
function sendRpc(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

function forwardProxyToolCall(name, args) {
  return new Promise((resolve) => {
    const payload = JSON.stringify({ name, arguments: args || {} });
    const req = http.request(
      {
        hostname: '127.0.0.1',
        port: PORT,
        path: '/api/mcp-call',
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Content-Length': Buffer.byteLength(payload),
          'X-Morph-Token': SESSION_TOKEN,
        },
      },
      (res) => {
        let body = '';
        res.on('data', (c) => (body += c));
        res.on('end', () => {
          try {
            resolve(JSON.parse(body));
          } catch {
            resolve({ content: [{ type: 'text', text: `Proxy parse error (HTTP ${res.statusCode})` }], isError: true });
          }
        });
      }
    );
    req.on('error', (err) => {
      resolve({ content: [{ type: 'text', text: `Proxy error: ${err.message}` }], isError: true });
    });
    req.write(payload);
    req.end();
  });
}

async function executeTool(name, args = {}) {
  const pushImageBlock = (content, label, dataUrl) => {
    if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
      const commaIdx = dataUrl.indexOf(',');
      if (commaIdx > 0) {
        const mimeMatch = dataUrl.slice(5, commaIdx).split(';')[0];
        content.push({ type: 'text', text: label });
        content.push({
          type: 'image',
          data: dataUrl.slice(commaIdx + 1),
          mimeType: mimeMatch || 'image/jpeg',
        });
      }
    }
  };

  if (name === 'get_connection_status') {
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              port: PORT,
              httpUrl: `http://127.0.0.1:${PORT}`,
              wsUrl: `ws://127.0.0.1:${PORT}`,
              authMode: NO_AUTH ? 'disabled' : 'token',
              token: NO_AUTH ? null : SESSION_TOKEN,
              connectedTabs: Array.from(activeSockets.keys()),
              queuedPages: Array.from(manifestQueue.keys()),
              lastClearedAt,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === 'get_design_tokens') {
    const requestedKey = typeof args.pageKey === 'string' ? args.pageKey : latestPageKey;
    const res = await requestFromBrowser(requestedKey, 'GET_DESIGN_TOKENS', {}, 6000, null);
    return {
      content: [
        {
          type: 'text',
          text: res.data?.tokens
            ? JSON.stringify(res.data.tokens, null, 2)
            : 'No active Morph tab connected or no :root CSS tokens harvested.',
        },
      ],
    };
  }

  if (name === 'get_latest_scan') {
    const requestedKey = typeof args.pageKey === 'string' ? normalizePageKey(args.pageKey) : latestPageKey;
    const { list, latest, diff } = scanStore.get(requestedKey);
    if (list.length === 0) {
      return {
        content: [
          {
            type: 'text',
            text: `No scans saved yet${requestedKey ? ` for ${requestedKey}` : ''}. Trigger a scan in Morph Lens to populate /api/scan.`,
          },
        ],
      };
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              pageKey: requestedKey,
              diff,
              historyCount: list.length,
              latest,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === 'get_runtime_errors') {
    const requestedKey = typeof args.pageKey === 'string' ? args.pageKey : latestPageKey;
    const res = await requestFromBrowser(requestedKey, 'GET_RUNTIME_ERRORS', {}, 6000, null);
    return {
      content: [
        {
          type: 'text',
          text: res.data?.errors
            ? JSON.stringify(res.data.errors, null, 2)
            : 'No active Morph tab connected.',
        },
      ],
    };
  }

  if (name === 'sync_taste_profile') {
    const profile = args.profile && typeof args.profile === 'object' ? args.profile : null;
    if (!profile) {
      return {
        content: [{ type: 'text', text: 'Missing profile object ({ preset, antiSlopRules, customPrompt }).' }],
        isError: true,
      };
    }
    const ok = sendWsJson(args.pageKey, {
      type: 'SYNC_TASTE_PROFILE',
      profile,
    });
    return {
      content: [
        {
          type: 'text',
          text: ok
            ? `Synced Train AI taste profile (${profile.preset || 'custom'}) to Morph.`
            : 'No active Morph studio WebSocket connected.',
        },
      ],
    };
  }

  if (name === 'watch_hmr_diff') {
    const vreId = String(args.vreId || '');
    const before = args.beforeBox && typeof args.beforeBox === 'object' ? args.beforeBox : null;
    const res = await requestFromBrowser(args.pageKey, 'INSPECT_ELEMENT', { vreId }, 10000, null);
    const live = res.data?.payload;
    if (!live) {
      return {
        content: [{ type: 'text', text: `Element "${vreId}" not found or no active Morph tab connected.` }],
      };
    }
    const warnings = [];
    const liveRect = live.computedBox?.rect;
    if (before && liveRect) {
      const beforeH = Number(before.height || 0);
      const afterH = Number(liveRect.height || 0);
      if (beforeH > 0 && Math.abs(afterH - beforeH) / beforeH > 0.25) {
        warnings.push(`Height shifted ${Math.round(beforeH)}px -> ${Math.round(afterH)}px (>25%)`);
      }
      const beforeW = Number(before.width || 0);
      const afterW = Number(liveRect.width || 0);
      if (beforeW > 0 && Math.abs(afterW - beforeW) / beforeW > 0.25) {
        warnings.push(`Width shifted ${Math.round(beforeW)}px -> ${Math.round(afterW)}px (>25%)`);
      }
    }
    if (live.overflowX || live.overflowY) {
      warnings.push(`Overflow detected (x=${Boolean(live.overflowX)}, y=${Boolean(live.overflowY)})`);
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              vreId,
              regressed: warnings.length > 0,
              warnings,
              liveRect,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  if (name === 'get_ui_edits') {
    const requestedKey = typeof args.pageKey === 'string' ? args.pageKey : null;
    const manifest = requestedKey
      ? manifestQueue.get(requestedKey)
      : latestPageKey
      ? manifestQueue.get(latestPageKey)
      : null;
    const queuedKeys = Array.from(manifestQueue.keys());
    const content = [];
    if (manifest) {
      const { screenshots, ...rest } = manifest;
      const payload = queuedKeys.length > 1 && !requestedKey ? { active: rest, queued_pages: queuedKeys } : rest;
      content.push({ type: 'text', text: JSON.stringify(payload, null, 2) });
      if (screenshots && typeof screenshots === 'object') {
        for (const [editId, entry] of Object.entries(screenshots)) {
          if (typeof entry === 'string') {
            pushImageBlock(content, `Element screenshot for ${editId}:`, entry);
          } else if (entry && typeof entry === 'object') {
            if (entry.before) pushImageBlock(content, `Before edit (${editId}):`, entry.before);
            if (entry.after) pushImageBlock(content, `After edit (${editId}):`, entry.after);
          }
        }
      }
    } else {
      content.push({ type: 'text', text: 'No UI edits pushed yet. Click "Push" in Morph.' });
    }
    return { content };
  }

  if (name === 'get_page_skeleton') {
    const requestedKey = typeof args.pageKey === 'string' ? args.pageKey : latestPageKey;
    const res = await requestFromBrowser(requestedKey, 'GET_PAGE_SKELETON', {}, 10000, null);
    const cached = requestedKey ? skeletonQueue.get(requestedKey) : skeletonQueue.values().next().value;
    const skeleton = res.data?.skeleton || cached?.skeleton;
    const screenshot = res.data?.screenshot || cached?.screenshot;
    const content = [];
    if (skeleton) {
      content.push({ type: 'text', text: JSON.stringify(skeleton, null, 2) });
      if (screenshot) pushImageBlock(content, 'Viewport screenshot:', screenshot);
    } else {
      content.push({ type: 'text', text: 'No page skeleton available. Click "Analyze Page" in Morph AI Layout Mode.' });
    }
    return { content };
  }

  if (name === 'propose_layout_upgrades') {
    const ok = sendWsJson(args.pageKey, {
      type: 'PROPOSE_LAYOUT_UPGRADES',
      proposals: Array.isArray(args.proposals) ? args.proposals : [],
    });
    return {
      content: [
        {
          type: 'text',
          text: ok
            ? `Sent ${args.proposals?.length ?? 0} layout proposal(s) to Morph AI Layout panel.`
            : 'No active Morph studio WebSocket connected.',
        },
      ],
    };
  }

  if (name === 'clear_ui_edits') {
    const requestedKey = typeof args.pageKey === 'string' ? args.pageKey : null;
    if (requestedKey) {
      manifestQueue.delete(requestedKey);
      if (latestPageKey === requestedKey) {
        latestPageKey = Array.from(manifestQueue.keys()).pop() ?? null;
      }
    } else {
      manifestQueue.clear();
      latestPageKey = null;
    }
    lastClearedAt = Date.now();
    sendWsJson(requestedKey, { type: 'AGENT_HMR_CLEARED', pageKey: requestedKey || latestPageKey || 'default' });
    return {
      content: [
        {
          type: 'text',
          text: requestedKey ? `Cleared Morph UI edits for ${requestedKey}.` : 'Cleared all pending Morph UI edits.',
        },
      ],
    };
  }

  if (name === 'report_agent_status') {
    const ok = sendWsJson(args.pageKey, {
      type: 'AGENT_STATUS',
      payload: {
        vreId: String(args.vreId || ''),
        state: args.state || 'reading',
        message: typeof args.message === 'string' ? args.message : undefined,
        sourceFile: typeof args.sourceFile === 'string' ? args.sourceFile : undefined,
        sourceLine: typeof args.sourceLine === 'number' ? args.sourceLine : undefined,
      },
    });
    return {
      content: [{ type: 'text', text: ok ? `Updated Ghost Halo (${args.state}) on ${args.vreId}.` : 'No active Morph studio WebSocket connected.' }],
    };
  }

  if (name === 'ask_user_on_element') {
    const res = await requestFromBrowser(
      args.pageKey,
      'ASK_USER',
      {
        vreId: String(args.vreId || ''),
        question: String(args.question || ''),
        options: Array.isArray(args.options) ? args.options.map(String) : [],
      },
      90000,
      { timedOut: true }
    );
    const answerText = res.data?.timedOut
      ? 'No reply yet—ask in chat or retry.'
      : `User replied on ${args.vreId}: ${res.data?.answer ?? ''}`;
    return { content: [{ type: 'text', text: answerText }] };
  }

  if (name === 'propose_style_variants') {
    const res = await requestFromBrowser(
      args.pageKey,
      'AGENT_VARIANTS',
      {
        vreId: String(args.vreId || ''),
        prompt: typeof args.prompt === 'string' ? args.prompt : '',
        variants: Array.isArray(args.variants) ? args.variants : [],
      },
      120000,
      { timedOut: true }
    );
    const resultText = res.data?.timedOut
      ? 'No variant accepted yet—user may still be comparing in browser.'
      : res.data?.variantId
      ? `User accepted variant "${res.data.variantId}": ${JSON.stringify(res.data.variant)}`
      : 'User dismissed proposed variants.';
    return { content: [{ type: 'text', text: resultText }] };
  }

  if (name === 'inspect_live_element') {
    const res = await requestFromBrowser(args.pageKey, 'INSPECT_ELEMENT', { vreId: String(args.vreId || '') }, 10000, null);
    return {
      content: [
        {
          type: 'text',
          text: res.data?.payload
            ? JSON.stringify(res.data.payload, null, 2)
            : 'Element not found or no active Morph tab connected.',
        },
      ],
    };
  }

  if (name === 'capture_element_snapshot') {
    const res = await requestFromBrowser(args.pageKey, 'CAPTURE_ELEMENT', { vreId: String(args.vreId || '') }, 15000, null);
    const content = [];
    if (res.data?.dataUrl) {
      pushImageBlock(content, `Live HUD-free snapshot for ${args.vreId}:`, res.data.dataUrl);
    } else {
      content.push({
        type: 'text',
        text: res.data?.fallback
          ? `Snapshot unavailable (${res.data.error || 'tab unfocused'}). Live computed telemetry:\n${JSON.stringify(res.data.fallback, null, 2)}`
          : `Snapshot unavailable (${res.data?.error || 'no active studio tab'}).`,
      });
    }
    return { content };
  }

  if (name === 'apply_simple_patch') {
    const cwd = path.resolve(process.cwd());
    const targetPath = path.resolve(cwd, String(args.filePath || ''));
    if (!targetPath.startsWith(cwd + path.sep) && targetPath !== cwd) {
      return { content: [{ type: 'text', text: `Refused path outside workspace: ${args.filePath}` }], isError: true };
    }
    try {
      let src = fs.readFileSync(targetPath, 'utf8');
      let changed = false;
      if (typeof args.oldText === 'string' && typeof args.newText === 'string' && src.includes(args.oldText)) {
        src = src.replace(args.oldText, args.newText);
        changed = true;
      }
      const addCls = Array.isArray(args.addTailwindClasses) ? args.addTailwindClasses : [];
      const remCls = Array.isArray(args.removeTailwindClasses) ? args.removeTailwindClasses : [];
      if (addCls.length > 0 || remCls.length > 0) {
        const lines = src.split('\n');
        const anchor = Math.max(0, Math.min(lines.length - 1, (Number(args.lineNumber) || 1) - 1));
        for (let offset = 0; offset <= 12; offset++) {
          const candidates = offset === 0 ? [anchor] : [anchor - offset, anchor + offset];
          let patchedLine = false;
          for (const idx of candidates) {
            if (idx < 0 || idx >= lines.length) continue;
            const m = lines[idx].match(/className=(["'`])([^"'`]*)\1/);
            if (m) {
              const quote = m[1];
              let tokens = m[2].split(/\s+/).filter(Boolean).filter((t) => !remCls.includes(t));
              for (const c of addCls) {
                if (!tokens.includes(c)) tokens.push(c);
              }
              lines[idx] = lines[idx].replace(m[0], `className=${quote}${tokens.join(' ')}${quote}`);
              changed = true;
              patchedLine = true;
              break;
            }
          }
          if (patchedLine) break;
        }
        src = lines.join('\n');
      }
      if (!changed) {
        return { content: [{ type: 'text', text: `No matching target found in ${args.filePath}.` }], isError: true };
      }
      fs.writeFileSync(targetPath, src, 'utf8');
      return { content: [{ type: 'text', text: `Patched ${path.relative(cwd, targetPath)} cleanly.` }] };
    } catch (err) {
      return {
        content: [{ type: 'text', text: `Patch failed: ${err instanceof Error ? err.message : String(err)}` }],
        isError: true,
      };
    }
  }

  if (name === 'run_design_bug_bot') {
    const requestedKey = typeof args.pageKey === 'string' && args.pageKey ? args.pageKey : latestPageKey || 'default';
    const prevSaved = scanStore.getBugBotReport(requestedKey);
    const liveRes = await requestFromBrowser(requestedKey, 'RUN_DESIGN_BUG_BOT', {}, 12000, null);
    const runtimeRes = await requestFromBrowser(requestedKey, 'GET_RUNTIME_ERRORS', {}, 4000, null);
    const runtimeErrors = Array.isArray(runtimeRes?.data?.errors) ? runtimeRes.data.errors : [];
    const baseReport = liveRes?.ok && liveRes?.data?.report ? liveRes.data.report : null;

    if (!baseReport) {
      const staticRes = runStaticDiffCheck(process.cwd(), { commitRef: null, strict: false });
      const fallback = scanStore.saveBugBotReport(requestedKey, {
        score: staticRes.score,
        previousScore: prevSaved?.score,
        timestamp: Date.now(),
        pageKey: requestedKey,
        findings: staticRes.findings.map((f, idx) => ({
          id: `static:${idx}:${f.file}:${f.line}`,
          category: f.category,
          severity: f.severity,
          title: f.title,
          detail: `${f.file}:${f.line}`,
          sourceLocation: { fileName: f.file, lineNumber: f.line },
          status: 'open',
        })),
      });
      return {
        content: [{ type: 'text', text: JSON.stringify({ source: 'static-fallback', report: fallback }, null, 2) }],
      };
    }

    const mergedFindings = Array.isArray(baseReport.findings) ? [...baseReport.findings] : [];
    const existingIds = new Set(mergedFindings.map((f) => f.id));
    for (const err of runtimeErrors) {
      const id = `rt:${(err.message || '').slice(0, 48)}`;
      if (existingIds.has(id)) continue;
      mergedFindings.push({
        id,
        category: 'runtime-error',
        severity: /hydration/i.test(err.message || '') ? 'critical' : 'warning',
        title: (err.message || 'Runtime console error').slice(0, 96),
        detail: err.source || 'Captured via get_runtime_errors',
        status: 'open',
      });
    }
    const saved = scanStore.saveBugBotReport(requestedKey, {
      ...baseReport,
      previousScore: prevSaved?.score ?? baseReport.previousScore,
      findings: mergedFindings,
    });
    return {
      content: [{ type: 'text', text: JSON.stringify({ source: 'live-browser', report: saved }, null, 2) }],
    };
  }

  if (name === 'check_component_reuse') {
    const cwd = path.resolve(process.cwd());
    const sharedComponents = collectSharedComponents(cwd);
    let findings = [];
    if (typeof args.diffText === 'string' && args.diffText.trim()) {
      const additions = parseAddedDiffLines(args.diffText);
      const byFile = new Map();
      for (const a of additions) {
        if (!byFile.has(a.file)) byFile.set(a.file, []);
        byFile.get(a.file).push(`${a.line}:${a.text}`);
      }
      for (const [file, lines] of byFile.entries()) {
        for (const item of lines) {
          const sep = item.indexOf(':');
          const lineNo = Number(item.slice(0, sep));
          const text = item.slice(sep + 1);
          for (const f of detectComponentReuseInText(text, file, sharedComponents)) {
            findings.push({
              ...f,
              id: `reuse:${file}:${lineNo}:${f.category}`,
              detail: `${file}:${lineNo} uses inline className on raw primitive instead of shared component.`,
              sourceLocation: { fileName: file, lineNumber: lineNo },
            });
          }
        }
      }
    } else if (typeof args.filePath === 'string' && args.filePath.trim()) {
      const targetPath = path.resolve(cwd, args.filePath);
      if (!targetPath.startsWith(cwd + path.sep) && targetPath !== cwd) {
        return { content: [{ type: 'text', text: `Refused path outside workspace: ${args.filePath}` }], isError: true };
      }
      try {
        const src = fs.readFileSync(targetPath, 'utf8');
        findings = detectComponentReuseInText(src, path.relative(cwd, targetPath), sharedComponents);
      } catch (err) {
        return {
          content: [{ type: 'text', text: `Unable to read file: ${err instanceof Error ? err.message : String(err)}` }],
          isError: true,
        };
      }
    } else {
      const diffCheck = runStaticDiffCheck(cwd, { commitRef: args.commitRef || null, strict: false });
      findings = diffCheck.findings.filter((f) => f.category === 'component-reuse');
    }
    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              sharedComponentsCount: sharedComponents.length,
              sharedComponents: sharedComponents.slice(0, 40),
              findingsCount: findings.length,
              findings,
            },
            null,
            2
          ),
        },
      ],
    };
  }

  return null;
}

rl.on('line', async (line) => {
  if (!line.trim()) return;
  let req;
  try {
    req = JSON.parse(line);
  } catch {
    return;
  }
  const { id, method, params } = req;
  if (method === 'initialize') {
    sendRpc({
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {}, prompts: {} },
        serverInfo: { name: 'morph-mcp', version: '1.0.0' },
      },
    });
  } else if (method === 'tools/list') {
    sendRpc({
      jsonrpc: '2.0',
      id,
      result: {
        tools: [
          {
            name: 'get_ui_edits',
            description: 'Return the latest react-visual-intent/v1 UI edits, comments, and motion specs pushed from Morph Chrome Extension (or a specific pageKey).',
            inputSchema: {
              type: 'object',
              properties: {
                pageKey: { type: 'string', description: 'Optional origin + pathname key to fetch a specific page manifest.' },
              },
            },
          },
          {
            name: 'clear_ui_edits',
            description: 'Clear the pending UI edits buffer after applying them to the codebase.',
            inputSchema: {
              type: 'object',
              properties: {
                pageKey: { type: 'string', description: 'Optional origin + pathname key to clear only that page.' },
              },
            },
          },
          {
            name: 'apply_simple_patch',
            description:
              'Fast-path local source patcher for simple Tailwind className swaps or inline text replacements in a React/TSX file.',
            inputSchema: {
              type: 'object',
              required: ['filePath'],
              properties: {
                filePath: { type: 'string', description: 'Relative or absolute path inside the current workspace.' },
                lineNumber: { type: 'number', description: 'Approximate 1-based line number from React _debugSource.' },
                oldText: { type: 'string', description: 'Exact text snippet to replace.' },
                newText: { type: 'string', description: 'Replacement text snippet.' },
                addTailwindClasses: { type: 'array', items: { type: 'string' }, description: 'Tailwind classes to add near lineNumber.' },
                removeTailwindClasses: { type: 'array', items: { type: 'string' }, description: 'Tailwind classes to remove near lineNumber.' },
              },
            },
          },
          {
            name: 'get_latest_scan',
            description: 'Return the latest real website scan saved via POST /api/scan, including score, delta vs previous scan, WCAG audit issues, and deep telemetry (Web Vitals, SEO, fonts, broken/unsized images, dead links).',
            inputSchema: {
              type: 'object',
              properties: {
                pageKey: { type: 'string', description: 'Optional origin + pathname key.' },
              },
            },
          },
          {
            name: 'report_agent_status',
            description: 'Show a live Ghost Halo and multiplayer status tag on a React component in the user browser while reading or editing it.',
            inputSchema: {
              type: 'object',
              required: ['vreId', 'state'],
              properties: {
                vreId: { type: 'string', description: 'Target element data-vre-id (e.g. vre-3).' },
                state: { type: 'string', enum: ['reading', 'editing', 'done', 'error'] },
                message: { type: 'string', description: 'Short status label (e.g. "Editing PricingCard.tsx:34").' },
                pageKey: { type: 'string', description: 'Optional origin + pathname key.' },
              },
            },
          },
          {
            name: 'ask_user_on_element',
            description: 'Drop a spatial clarifying question bubble directly onto a live DOM element in the browser and wait for the user click/text reply.',
            inputSchema: {
              type: 'object',
              required: ['vreId', 'question'],
              properties: {
                vreId: { type: 'string' },
                question: { type: 'string' },
                options: { type: 'array', items: { type: 'string' }, description: 'Clickable quick-reply chips.' },
                pageKey: { type: 'string' },
              },
            },
          },
          {
            name: 'propose_style_variants',
            description: 'Push 2-3 live CSS/Tailwind A/B variants onto an element in the browser and wait until the user clicks Apply on the winner.',
            inputSchema: {
              type: 'object',
              required: ['vreId', 'variants'],
              properties: {
                vreId: { type: 'string' },
                prompt: { type: 'string' },
                variants: {
                  type: 'array',
                  items: {
                    type: 'object',
                    required: ['id', 'label', 'styles'],
                    properties: {
                      id: { type: 'string' },
                      label: { type: 'string' },
                      tailwindClasses: { type: 'string' },
                      styles: { type: 'object' },
                    },
                  },
                },
                pageKey: { type: 'string' },
              },
            },
          },
          {
            name: 'inspect_live_element',
            description: 'Query fresh computedBox, overflow clipping state, and textContent from the live browser element after HMR.',
            inputSchema: {
              type: 'object',
              required: ['vreId'],
              properties: {
                vreId: { type: 'string' },
                pageKey: { type: 'string' },
              },
            },
          },
          {
            name: 'capture_element_snapshot',
            description: 'Capture a fresh HUD-free cropped JPEG snapshot of a live element (falls back to computed telemetry if tab is unfocused).',
            inputSchema: {
              type: 'object',
              required: ['vreId'],
              properties: {
                vreId: { type: 'string' },
                pageKey: { type: 'string' },
              },
            },
          },
          {
            name: 'get_page_skeleton',
            description: 'Fetch the Semantic DOM Skeleton (with pre-assigned vreIds) and HUD-free viewport screenshot for AI layout analysis.',
            inputSchema: {
              type: 'object',
              properties: {
                pageKey: { type: 'string' },
              },
            },
          },
          {
            name: 'propose_layout_upgrades',
            description: 'Push 2-4 structured AI layout upgrade proposals (with livePreviewPatches) to the Morph AI Layout drawer.',
            inputSchema: {
              type: 'object',
              required: ['proposals'],
              properties: {
                proposals: { type: 'array', items: { type: 'object' } },
                pageKey: { type: 'string' },
              },
            },
          },
          {
            name: 'get_connection_status',
            description: 'Return Morph MCP server port, auth status/token, connected browser tabs, and pending edit queues.',
            inputSchema: { type: 'object', properties: {} },
          },
          {
            name: 'get_design_tokens',
            description: 'Fetch harvested :root / @theme CSS custom properties from the active Morph browser tab.',
            inputSchema: { type: 'object', properties: { pageKey: { type: 'string' } } },
          },
          {
            name: 'get_runtime_errors',
            description: 'Fetch recent console.error and React hydration warnings captured on the active Morph browser tab.',
            inputSchema: { type: 'object', properties: { pageKey: { type: 'string' } } },
          },
          {
            name: 'sync_taste_profile',
            description: 'Push a Design Taste & Anti-Slop profile ({ preset, antiSlopRules, customPrompt }) from the IDE into Morph Train AI drawer.',
            inputSchema: {
              type: 'object',
              required: ['profile'],
              properties: {
                profile: { type: 'object' },
                pageKey: { type: 'string' },
              },
            },
          },
          {
            name: 'watch_hmr_diff',
            description: 'Compare a before bounding box against the live post-HMR element to flag layout/overflow regressions.',
            inputSchema: {
              type: 'object',
              required: ['vreId'],
              properties: {
                vreId: { type: 'string' },
                beforeBox: { type: 'object' },
                pageKey: { type: 'string' },
              },
            },
          },
          {
            name: 'run_design_bug_bot',
            description: 'Run Morph Design Bug Bot against the live browser tab (falling back to static git diff checks), merge runtime errors, persist score history, and return a DesignBugReport.',
            inputSchema: {
              type: 'object',
              properties: {
                pageKey: { type: 'string' },
              },
            },
          },
          {
            name: 'check_component_reuse',
            description: 'Scan src/components/ or components/ for exported React components and flag raw <button|input|select|textarea|dialog className=...> primitives in a file, diffText, or current git diff.',
            inputSchema: {
              type: 'object',
              properties: {
                filePath: { type: 'string' },
                diffText: { type: 'string' },
                commitRef: { type: 'string' },
              },
            },
          },
        ],
      },
    });
  } else if (method === 'prompts/list') {
    sendRpc({
      jsonrpc: '2.0',
      id,
      result: {
        prompts: [
          {
            name: 'morph-apply',
            description: 'Pull pending Morph visual edits, apply them to React/Tailwind source files, verify live DOM via inspect_live_element, and clear queue.',
          },
        ],
      },
    });
  } else if (method === 'prompts/get') {
    if (params?.name === 'morph-apply') {
      sendRpc({
        jsonrpc: '2.0',
        id,
        result: {
          description: 'Apply pending Morph visual edits with live verification.',
          messages: [
            {
              role: 'user',
              content: {
                type: 'text',
                text: '1. Call get_ui_edits (and get_design_tokens if needed).\n2. For each edit, call report_agent_status(state="reading"), inspect the target source file, and apply the style/motion/comment updates using existing Tailwind classes.\n3. Call report_agent_status(state="done") and inspect_live_element to verify layout/contrast after HMR.\n4. Call clear_ui_edits.',
              },
            },
          ],
        },
      });
    } else {
      sendRpc({ jsonrpc: '2.0', id, error: { code: -32602, message: `Unknown prompt: ${params?.name}` } });
    }
  } else if (method === 'tools/call') {
    const name = params?.name;
    const args = params?.arguments || {};
    const result = isProxyMode
      ? await forwardProxyToolCall(name, args)
      : await executeTool(name, args);
    if (!result) {
      sendRpc({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } });
    } else {
      sendRpc({ jsonrpc: '2.0', id, result });
    }
  } else if (id !== undefined) {
    sendRpc({ jsonrpc: '2.0', id, result: {} });
  }
});
