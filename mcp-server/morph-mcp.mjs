#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import http from 'http';
import crypto from 'crypto';
import readline from 'readline';
import { createScanStore } from './scan-store.mjs';
import { createUnifiedDiff, patchJsxClassName } from './jsx-patch.mjs';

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

function makeSocketKey(pageKey, tabId) {
  const cleanPage = pageKey || 'default';
  const cleanTab =
    tabId !== undefined && tabId !== null && String(tabId).trim() !== ''
      ? String(tabId).trim()
      : 'default';
  return `${cleanTab}::${cleanPage}`;
}

function isSocketAlive(sock) {
  return Boolean(sock && !sock.destroyed && sock.readable && sock.writable && !sock.writableEnded);
}

function pruneDeadSockets() {
  for (const [k, sock] of activeSockets.entries()) {
    if (!isSocketAlive(sock)) {
      activeSockets.delete(k);
    }
  }
}

function findSocketForPageKey(pageKey) {
  pruneDeadSockets();
  if (!pageKey) {
    return activeSockets.values().next().value;
  }
  const direct = activeSockets.get(pageKey);
  if (direct && isSocketAlive(direct)) return direct;
  const suffix = `::${pageKey}`;
  let match = undefined;
  for (const [k, sock] of activeSockets.entries()) {
    if (k.endsWith(suffix) && isSocketAlive(sock)) {
      match = sock;
    }
  }
  return match;
}

function sendWsJson(pageKey, payload) {
  const key = pageKey || latestPageKey;
  const sock = findSocketForPageKey(key);
  if (!sock || !isSocketAlive(sock)) return false;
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

const CHROME_EXT_ORIGIN_RE = /^chrome-extension:\/\/([a-p]{32})$/;

function isAllowedOrigin(origin) {
  if (!origin) return true; // Local CLI / non-browser requests with valid token
  if (CHROME_EXT_ORIGIN_RE.test(origin)) return true;
  try {
    const u = new URL(origin);
    return (u.protocol === 'http:' || u.protocol === 'https:') && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  } catch {
    return false;
  }
}

function tokensMatch(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  try {
    const a = Buffer.from(provided, 'utf8');
    const b = Buffer.from(expected, 'utf8');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function isAuthorizedHttp(req) {
  if (NO_AUTH) return true;
  try {
    const token = req.headers['x-morph-token'];
    return tokensMatch(token, SESSION_TOKEN);
  } catch {
    return false;
  }
}

function isAuthorizedWs(req) {
  if (NO_AUTH) return true;
  try {
    const url = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    const queryToken = url.searchParams.get('token') || '';
    const headerToken = typeof req.headers['x-morph-token'] === 'string' ? req.headers['x-morph-token'] : '';
    const token = queryToken || headerToken;
    return tokensMatch(token, SESSION_TOKEN);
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
    pruneDeadSockets();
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
    pruneDeadSockets();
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

  if (req.method === 'GET' && req.url?.startsWith('/api/project-config')) {
    const cwd = path.resolve(process.cwd());
    const configPath = path.resolve(cwd, '.morph', 'config.json');
    if (!configPath.startsWith(cwd + path.sep)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Refused path outside workspace' }));
      return;
    }
    try {
      const config = fs.existsSync(configPath)
        ? JSON.parse(fs.readFileSync(configPath, 'utf8'))
        : {};
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, path: '.morph/config.json', config }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
    }
    return;
  }

  if (req.method === 'POST' && req.url === '/api/project-config') {
    readJsonBody(req, res, (parsed) => {
      const cwd = path.resolve(process.cwd());
      const configDir = path.resolve(cwd, '.morph');
      const configPath = path.resolve(configDir, 'config.json');
      if (!configPath.startsWith(cwd + path.sep)) {
        res.writeHead(403, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Refused path outside workspace' }));
        return;
      }
      try {
        const nextPatch =
          parsed && typeof parsed.config === 'object' && parsed.config !== null
            ? parsed.config
            : parsed && typeof parsed === 'object'
            ? parsed
            : null;
        if (!nextPatch) {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false, error: 'Expected JSON object config' }));
          return;
        }
        let existing = {};
        if (fs.existsSync(configPath)) {
          try {
            existing = JSON.parse(fs.readFileSync(configPath, 'utf8')) || {};
          } catch {
            existing = {};
          }
        }
        const merged = { ...existing, ...nextPatch, updatedAt: new Date().toISOString() };
        fs.mkdirSync(configDir, { recursive: true });
        fs.writeFileSync(configPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, path: '.morph/config.json', config: merged }));
      } catch (err) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
      }
    });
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
  let socketTabId = 'default';
  try {
    const u = new URL(req.url || '/', `http://127.0.0.1:${PORT}`);
    socketPageKey = u.searchParams.get('pageKey') || 'default';
    socketTabId = u.searchParams.get('tabId') || 'default';
  } catch {
    socketPageKey = 'default';
    socketTabId = 'default';
  }
  let socketKey = makeSocketKey(socketPageKey, socketTabId);
  activeSockets.set(socketKey, socket);

  const cleanupSocket = () => {
    if (activeSockets.get(socketKey) === socket) {
      activeSockets.delete(socketKey);
    }
  };
  const onSocketEnd = () => {
    cleanupSocket();
    if (!socket.destroyed) {
      socket.destroy();
    }
  };
  socket.on('close', cleanupSocket);
  socket.on('end', onSocketEnd);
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
              if (parsed.tabId !== undefined && parsed.tabId !== null) {
                socketTabId = String(parsed.tabId);
              }
              socketKey = makeSocketKey(socketPageKey, socketTabId);
              activeSockets.set(socketKey, socket);
              if (!latestPageKey) latestPageKey = socketPageKey;
              process.stderr.write(`[morph-mcp] Studio WS registered for ${socketKey}\n`);
            } else if (
              parsed?.type === 'USER_REPLY' ||
              parsed?.type === 'VARIANT_ACCEPTED' ||
              parsed?.type === 'LIVE_INSPECT_RESULT' ||
              parsed?.type === 'SNAPSHOT_RESULT' ||
              parsed?.type === 'PAGE_SKELETON_RESULT' ||
              parsed?.type === 'DESIGN_TOKENS_RESULT' ||
              parsed?.type === 'RUNTIME_ERRORS_RESULT'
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
    pruneDeadSockets();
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
      const original = fs.readFileSync(targetPath, 'utf8');
      let src = original;
      let changed = false;
      let strategy = 'text-replace';
      let patchedLine = Number(args.lineNumber) || 1;
      let diff = '';
      if (typeof args.oldText === 'string' && typeof args.newText === 'string' && src.includes(args.oldText)) {
        src = src.replace(args.oldText, args.newText);
        changed = true;
      }
      const addCls = Array.isArray(args.addTailwindClasses) ? args.addTailwindClasses : [];
      const remCls = Array.isArray(args.removeTailwindClasses) ? args.removeTailwindClasses : [];
      if (addCls.length > 0 || remCls.length > 0) {
        const relPath = path.relative(cwd, targetPath);
        const result = patchJsxClassName(src, Number(args.lineNumber) || 1, addCls, remCls, relPath);
        if (result.changed) {
          src = result.source;
          changed = true;
          strategy = result.strategy || 'jsx-class-patch';
          patchedLine = result.line || patchedLine;
          diff = result.diff || '';
        }
      }
      if (!changed) {
        return { content: [{ type: 'text', text: `No matching target found in ${args.filePath}.` }], isError: true };
      }
      if (!diff) {
        diff = createUnifiedDiff(path.relative(cwd, targetPath), original, src);
      }
      fs.writeFileSync(targetPath, src, 'utf8');
      return {
        content: [
          {
            type: 'text',
            text: JSON.stringify(
              {
                ok: true,
                file: path.relative(cwd, targetPath),
                strategy,
                line: patchedLine,
                diff,
              },
              null,
              2
            ),
          },
        ],
      };
    } catch (err) {
      return {
        content: [{ type: 'text', text: `Patch failed: ${err instanceof Error ? err.message : String(err)}` }],
        isError: true,
      };
    }
  }

  if (name === 'sync_project_config') {
    const cwd = path.resolve(process.cwd());
    const configDir = path.resolve(cwd, '.morph');
    const configPath = path.resolve(configDir, 'config.json');
    if (!configPath.startsWith(cwd + path.sep)) {
      return { content: [{ type: 'text', text: 'Refused path outside workspace.' }], isError: true };
    }
    try {
      let existing = {};
      if (fs.existsSync(configPath)) {
        try {
          existing = JSON.parse(fs.readFileSync(configPath, 'utf8')) || {};
        } catch {
          existing = {};
        }
      }
      if (args.config && typeof args.config === 'object') {
        const merged = { ...existing, ...args.config, updatedAt: new Date().toISOString() };
        fs.mkdirSync(configDir, { recursive: true });
        fs.writeFileSync(configPath, `${JSON.stringify(merged, null, 2)}\n`, 'utf8');
        return {
          content: [{ type: 'text', text: JSON.stringify({ ok: true, path: '.morph/config.json', config: merged }, null, 2) }],
        };
      }
      return {
        content: [{ type: 'text', text: JSON.stringify({ ok: true, path: '.morph/config.json', config: existing }, null, 2) }],
      };
    } catch (err) {
      return {
        content: [{ type: 'text', text: `Config sync failed: ${err instanceof Error ? err.message : String(err)}` }],
        isError: true,
      };
    }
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
            name: 'sync_project_config',
            description: 'Read or merge-update .morph/config.json in the workspace root so browser and coding agent share project preferences and taste settings.',
            inputSchema: {
              type: 'object',
              properties: {
                config: { type: 'object', description: 'Optional partial config object to merge into .morph/config.json.' },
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
