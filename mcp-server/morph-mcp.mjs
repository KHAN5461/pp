#!/usr/bin/env node
import http from 'http';
import crypto from 'crypto';
import readline from 'readline';
import fs from 'fs';
import path from 'path';

const PORT = Number(process.env.MORPH_PORT || 4567);
const SESSION_TOKEN = process.env.MORPH_TOKEN || crypto.randomBytes(32).toString('hex');
/** @type {Map<string, any>} */
const manifestQueue = new Map();
let latestPageKey = null;
let lastClearedAt = 0;

function getPageKey(manifest) {
  const rawUrl = manifest?.page_context?.url;
  if (!rawUrl) return 'default';
  try {
    const u = new URL(rawUrl);
    return `${u.origin}${u.pathname}`;
  } catch {
    return String(rawUrl);
  }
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
  return origin.startsWith('chrome-extension://');
}

function isAuthorizedHttp(req) {
  const token = req.headers['x-morph-token'];
  if (typeof token !== 'string' || token.length !== SESSION_TOKEN.length) return false;
  return crypto.timingSafeEqual(Buffer.from(token), Buffer.from(SESSION_TOKEN));
}

function isAuthorizedWs(req) {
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

  if (!isAuthorizedHttp(req)) {
    res.writeHead(401, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Unauthorized: invalid or missing X-Morph-Token' }));
    return;
  }

  if (req.method === 'POST' && req.url === '/api/ui-edits') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      try {
        const parsed = JSON.parse(body);
        const key = storeManifest(parsed);
        process.stderr.write(`[morph-mcp] Received ${parsed?.edits?.length ?? 0} UI edits for ${key} via HTTP\n`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, pageKey: key }));
      } catch {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }));
      }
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
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify({
        pendingCount: manifestQueue.size,
        lastClearedAt,
      })
    );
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
            const pageKey = storeManifest(parsed);
            process.stderr.write(`[morph-mcp] Received ${parsed?.edits?.length ?? 0} UI edits for ${pageKey} via WebSocket\n`);
          } catch {
            // Ignore malformed JSON payload
          }
        }
      }
    }
  });
});

server.listen(PORT, '127.0.0.1', () => {
  process.stderr.write(`[morph-mcp] Listening on http://127.0.0.1:${PORT} and ws://127.0.0.1:${PORT}\n`);
  process.stderr.write(`[morph-mcp] Session token: ${SESSION_TOKEN}\n`);
});

// Minimal MCP stdio JSON-RPC 2.0 server
const rl = readline.createInterface({ input: process.stdin, crlfDelay: Infinity });
function sendRpc(msg) {
  process.stdout.write(`${JSON.stringify(msg)}\n`);
}

rl.on('line', (line) => {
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
        capabilities: { tools: {} },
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
        ],
      },
    });
  } else if (method === 'tools/call') {
    const name = params?.name;
    if (name === 'get_ui_edits') {
      const requestedKey = typeof params?.arguments?.pageKey === 'string' ? params.arguments.pageKey : null;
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
          for (const [editId, dataUrl] of Object.entries(screenshots)) {
            if (typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
              const commaIdx = dataUrl.indexOf(',');
              if (commaIdx > 0) {
                const mimeMatch = dataUrl.slice(5, commaIdx).split(';')[0];
                content.push({ type: 'text', text: `Element screenshot for ${editId}:` });
                content.push({
                  type: 'image',
                  data: dataUrl.slice(commaIdx + 1),
                  mimeType: mimeMatch || 'image/jpeg',
                });
              }
            }
          }
        }
      } else {
        content.push({ type: 'text', text: 'No UI edits pushed yet. Click "Push MCP" or "WS Bridge" in Morph.' });
      }
      sendRpc({ jsonrpc: '2.0', id, result: { content } });
    } else if (name === 'clear_ui_edits') {
      const requestedKey = typeof params?.arguments?.pageKey === 'string' ? params.arguments.pageKey : null;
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
      sendRpc({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: requestedKey ? `Cleared Morph UI edits for ${requestedKey}.` : 'Cleared all pending Morph UI edits.',
            },
          ],
        },
      });
    } else if (name === 'apply_simple_patch') {
      const args = params?.arguments || {};
      const cwd = path.resolve(process.cwd());
      const targetPath = path.resolve(cwd, String(args.filePath || ''));
      if (!targetPath.startsWith(cwd + path.sep) && targetPath !== cwd) {
        sendRpc({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: `Refused path outside workspace: ${args.filePath}` }], isError: true },
        });
        return;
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
          sendRpc({
            jsonrpc: '2.0',
            id,
            result: { content: [{ type: 'text', text: `No matching target found in ${args.filePath}.` }], isError: true },
          });
          return;
        }
        fs.writeFileSync(targetPath, src, 'utf8');
        sendRpc({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: `Patched ${path.relative(cwd, targetPath)} cleanly.` }] },
        });
      } catch (err) {
        sendRpc({
          jsonrpc: '2.0',
          id,
          result: { content: [{ type: 'text', text: `Patch failed: ${err instanceof Error ? err.message : String(err)}` }], isError: true },
        });
      }
    } else {
      sendRpc({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } });
    }
  } else if (id !== undefined) {
    sendRpc({ jsonrpc: '2.0', id, result: {} });
  }
});
