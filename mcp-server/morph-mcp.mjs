#!/usr/bin/env node
import http from 'http';
import crypto from 'crypto';
import readline from 'readline';

const PORT = Number(process.env.MORPH_PORT || 4567);
let latestManifest = null;

function decodeWsFrame(buf) {
  if (buf.length < 2) return null;
  const opcode = buf[0] & 0x0f;
  if (opcode === 0x8) return { close: true };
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
  if (!masked || buf.length < offset + 4 + len) return null;
  const mask = buf.subarray(offset, offset + 4);
  const payload = Buffer.alloc(len);
  for (let i = 0; i < len; i++) {
    payload[i] = buf[offset + 4 + i] ^ mask[i % 4];
  }
  return { text: payload.toString('utf8') };
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  if (req.method === 'POST' && req.url === '/api/ui-edits') {
    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      try {
        latestManifest = JSON.parse(body);
        process.stderr.write(`[morph-mcp] Received ${latestManifest?.edits?.length ?? 0} UI edits via HTTP\n`);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true }));
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: false, error: 'Invalid JSON' }));
      }
    });
    return;
  }

  if (req.method === 'GET' && req.url === '/api/ui-edits') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(latestManifest ?? { edits: [] }));
    return;
  }

  res.writeHead(404);
  res.end();
});

server.on('upgrade', (req, socket) => {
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
  socket.on('data', (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    const frame = decodeWsFrame(buffer);
    if (!frame) return;
    if (frame.close) {
      socket.end();
      return;
    }
    if (frame.text) {
      try {
        latestManifest = JSON.parse(frame.text);
        process.stderr.write(`[morph-mcp] Received ${latestManifest?.edits?.length ?? 0} UI edits via WebSocket\n`);
      } catch {
        // Ignore malformed frame
      }
    }
    buffer = Buffer.alloc(0);
  });
});

server.listen(PORT, '127.0.0.1', () => {
  process.stderr.write(`[morph-mcp] Listening on http://127.0.0.1:${PORT} and ws://127.0.0.1:${PORT}\n`);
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
            description: 'Return the latest react-visual-intent/v1 UI edits, comments, and motion specs pushed from Morph Chrome Extension.',
            inputSchema: { type: 'object', properties: {} },
          },
          {
            name: 'clear_ui_edits',
            description: 'Clear the pending UI edits buffer after applying them to the codebase.',
            inputSchema: { type: 'object', properties: {} },
          },
        ],
      },
    });
  } else if (method === 'tools/call') {
    const name = params?.name;
    if (name === 'get_ui_edits') {
      sendRpc({
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: latestManifest
                ? JSON.stringify(latestManifest, null, 2)
                : 'No UI edits pushed yet. Click "Push MCP" or "WS Bridge" in Morph.',
            },
          ],
        },
      });
    } else if (name === 'clear_ui_edits') {
      latestManifest = null;
      sendRpc({
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: 'Cleared pending Morph UI edits.' }] },
      });
    } else {
      sendRpc({ jsonrpc: '2.0', id, error: { code: -32601, message: `Unknown tool: ${name}` } });
    }
  } else if (id !== undefined) {
    sendRpc({ jsonrpc: '2.0', id, result: {} });
  }
});
