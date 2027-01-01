import * as http from 'http';
import * as crypto from 'crypto';
import type { Duplex } from 'stream';
import type { MorphProtocolRouter, ProtocolSocket } from './protocol';
import type { ServerHealthResponse, ServerStatus } from './types';

const WS_MAGIC = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_BODY_BYTES = 5 * 1024 * 1024;
const DEFAULT_BACKOFF_MS = 5000;

export interface MorphBridgeServerOptions {
  port: number;
  host?: string;
  token?: string;
  router: MorphProtocolRouter;
  onStatusChange?: (status: ServerStatus, message?: string) => void;
  backoffMs?: number;
}

export function isAllowedHostHeader(host: string | undefined): boolean {
  if (!host) return false;
  const trimmed = host.trim().toLowerCase();
  if (!trimmed) return false;
  try {
    const parsed = new URL(`http://${trimmed}`);
    return (
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === 'localhost' ||
      parsed.hostname === '[::1]' ||
      parsed.hostname === '::1'
    );
  } catch {
    return false;
  }
}

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  if (/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) return true;
  try {
    const u = new URL(origin);
    return (
      (u.protocol === 'http:' || u.protocol === 'https:') &&
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost' || u.hostname === '[::1]')
    );
  } catch {
    return false;
  }
}

function encodeWsFrame(payload: Buffer, opcode = 0x1): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | opcode;
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | opcode;
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | opcode;
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

interface DecodedFrame {
  fin: boolean;
  opcode: number;
  payload: Buffer;
  bytesConsumed: number;
}

function decodeWsFrame(buf: Buffer): DecodedFrame | null {
  if (buf.length < 2) return null;
  const b0 = buf[0];
  const b1 = buf[1];
  const fin = (b0 & 0x80) !== 0;
  const opcode = b0 & 0x0f;
  const masked = (b1 & 0x80) !== 0;
  let len = b1 & 0x7f;
  let offset = 2;

  if (len === 126) {
    if (buf.length < 4) return null;
    len = buf.readUInt16BE(2);
    offset = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    const bigLen = buf.readBigUInt64BE(2);
    if (bigLen > BigInt(MAX_BODY_BYTES)) {
      throw new Error('WebSocket frame too large');
    }
    len = Number(bigLen);
    offset = 10;
  }

  if (len > MAX_BODY_BYTES) {
    throw new Error('WebSocket frame too large');
  }

  let maskKey: Buffer | null = null;
  if (masked) {
    if (buf.length < offset + 4) return null;
    maskKey = buf.subarray(offset, offset + 4);
    offset += 4;
  }

  if (buf.length < offset + len) return null;
  const payload = Buffer.from(buf.subarray(offset, offset + len));
  if (maskKey) {
    for (let i = 0; i < payload.length; i++) {
      payload[i] ^= maskKey[i & 3];
    }
  }

  return { fin, opcode, payload, bytesConsumed: offset + len };
}

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

class BodyTooLargeError extends Error {
  readonly statusCode = 413;
  constructor(message = 'Payload too large') {
    super(message);
    this.name = 'BodyTooLargeError';
  }
}

function safeParseUrl(rawUrl: string | undefined, host: string, port: number): URL | null {
  try {
    return new URL(rawUrl ?? '/', `http://${host}:${port}`);
  } catch {
    return null;
  }
}

function readJsonBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let settled = false;

    const cleanup = () => {
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
    };

    const onData = (chunk: Buffer) => {
      if (settled) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        settled = true;
        cleanup();
        chunks.length = 0;
        req.resume();
        reject(new BodyTooLargeError('Body too large'));
        return;
      }
      chunks.push(chunk);
    };

    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      const raw = Buffer.concat(chunks).toString('utf8').trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    };

    const onError = (err: Error) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };

    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
  });
}

function probeHealth(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const req = http.request(
      { host, port, path: '/health', method: 'GET', timeout: 800 },
      (res) => {
        res.resume();
        resolve((res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300);
      }
    );
    req.on('timeout', () => {
      req.destroy();
      resolve(false);
    });
    req.on('error', () => resolve(false));
    req.end();
  });
}

/**
 * Zero-dependency HTTP + RFC 6455 WebSocket bridge server for Morph IDE extension.
 */
export class MorphBridgeServer {
  private readonly host: string;
  private readonly token: string | undefined;
  private readonly router: MorphProtocolRouter;
  private readonly onStatusChange?: (status: ServerStatus, message?: string) => void;
  private readonly backoffMs: number;
  private port: number;
  private server: http.Server | null = null;
  private sockets = new Set<Duplex>();
  private retryTimer: NodeJS.Timeout | null = null;
  private status: ServerStatus = 'stopped';
  private disposed = false;

  constructor(options: MorphBridgeServerOptions) {
    this.port = options.port;
    this.host = options.host ?? '127.0.0.1';
    this.token = options.token?.trim() || undefined;
    this.router = options.router;
    this.onStatusChange = options.onStatusChange;
    this.backoffMs = options.backoffMs ?? DEFAULT_BACKOFF_MS;
  }

  getPort(): number {
    return this.port;
  }

  getStatus(): ServerStatus {
    return this.status;
  }

  private setStatus(next: ServerStatus, message?: string): void {
    this.status = next;
    this.onStatusChange?.(next, message);
  }

  private isAuthorized(req: http.IncomingMessage, url?: URL): boolean {
    if (!this.token) return true;
    const headerVal = req.headers['x-morph-token'];
    const headerToken = Array.isArray(headerVal) ? headerVal[0] : headerVal;
    const queryToken = url?.searchParams.get('token') ?? undefined;
    const supplied = headerToken || queryToken;
    if (!supplied) return false;
    return safeTimingEqual(supplied, this.token);
  }

  private clearRetryTimer(): void {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  async start(): Promise<'listening' | 'backoff'> {
    this.disposed = false;
    this.clearRetryTimer();
    await this.stopServerOnly();

    const server = http.createServer((req, res) => {
      void this.handleHttp(req, res);
    });

    server.on('upgrade', (req, socket, head) => {
      this.handleUpgrade(req, socket, head);
    });

    return new Promise((resolve) => {
      const onError = async (err: NodeJS.ErrnoException) => {
        server.removeListener('listening', onListening);
        if (err.code === 'EADDRINUSE') {
          const healthy = await probeHealth(this.host, this.port);
          const msg = healthy
            ? `Port ${this.port} already active (MCP/bridge running)`
            : `Port ${this.port} in use; retrying`;
          this.setStatus('backoff', msg);
          if (!this.disposed && !this.retryTimer) {
            this.retryTimer = setTimeout(() => {
              this.retryTimer = null;
              if (!this.disposed) {
                void this.start();
              }
            }, this.backoffMs);
          }
          resolve('backoff');
          return;
        }
        this.setStatus('stopped', err.message);
        resolve('backoff');
      };

      const onListening = () => {
        server.removeListener('error', onError);
        this.server = server;
        const addr = server.address();
        if (addr && typeof addr === 'object') {
          this.port = addr.port;
        }
        this.setStatus('listening', `Listening on ${this.host}:${this.port}`);
        resolve('listening');
      };

      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(this.port, this.host);
    });
  }

  private async stopServerOnly(): Promise<void> {
    for (const sock of this.sockets) {
      try {
        sock.destroy();
      } catch {
        // Ignore
      }
    }
    this.sockets.clear();

    if (this.server) {
      const srv = this.server;
      this.server = null;
      await new Promise<void>((resolve) => {
        srv.close(() => resolve());
      });
    }
  }

  async stop(): Promise<void> {
    this.disposed = true;
    this.clearRetryTimer();
    await this.stopServerOnly();
    this.setStatus('stopped');
  }

  private async handleHttp(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
    if (!isAllowedHostHeader(req.headers.host)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Forbidden host' }));
      return;
    }
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin)) {
      res.writeHead(403, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Forbidden origin' }));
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

    const url = safeParseUrl(req.url, this.host, this.port);
    if (!url) {
      res.writeHead(400, { 'Content-Type': 'application/json', Connection: 'close' });
      res.end(JSON.stringify({ ok: false, error: 'Bad Request: invalid URL' }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/health') {
      const payload: ServerHealthResponse = {
        ok: true,
        server: 'morph-ide-extension',
        port: this.port,
        connectedTabs: this.router.getConnectedTabs().length,
      };
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(payload));
      return;
    }

    if (!this.isAuthorized(req, url)) {
      res.writeHead(401, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: false, error: 'Unauthorized' }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/ui-edits/status') {
      const stats = this.router.getStats();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, ...stats }));
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/ui-edits') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, edits: this.router.getPendingEdits() }));
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/ui-edits') {
      try {
        const body = await readJsonBody(req);
        const count = this.router.ingestHttpManifest(body);
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ ok: true, ingested: count }));
      } catch (err) {
        if (err instanceof BodyTooLargeError) {
          req.resume();
          const bodyText = JSON.stringify({
            ok: false,
            error: 'Payload too large',
          });
          res.writeHead(413, {
            'Content-Type': 'application/json',
            'Content-Length': Buffer.byteLength(bodyText),
            Connection: 'close',
          });
          res.end(bodyText);
          res.on('finish', () => {
            const socket = res.socket;
            if (!socket || socket.destroyed) return;
            socket.end();
            const timer = setTimeout(() => {
              if (!socket.destroyed) socket.destroy();
            }, 5000);
            timer.unref();
            const clearTimer = () => clearTimeout(timer);
            req.once('end', clearTimer);
            req.once('close', clearTimer);
          });
        } else {
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              ok: false,
              error: err instanceof Error ? err.message : 'Invalid JSON',
            })
          );
        }
      }
      return;
    }

    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false, error: 'Not found' }));
  }

  private handleUpgrade(req: http.IncomingMessage, socket: Duplex, head: Buffer): void {
    if (!isAllowedHostHeader(req.headers.host)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }
    const origin = req.headers.origin;
    if (!isAllowedOrigin(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return;
    }

    const url = safeParseUrl(req.url, this.host, this.port);
    if (!url) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    if (!this.isAuthorized(req, url)) {
      socket.write('HTTP/1.1 401 Unauthorized\r\n\r\n');
      socket.destroy();
      return;
    }

    const key = req.headers['sec-websocket-key'];
    if (!key || typeof key !== 'string') {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return;
    }

    const accept = crypto
      .createHash('sha1')
      .update(key + WS_MAGIC)
      .digest('base64');

    socket.write(
      [
        'HTTP/1.1 101 Switching Protocols',
        'Upgrade: websocket',
        'Connection: Upgrade',
        `Sec-WebSocket-Accept: ${accept}`,
        '\r\n',
      ].join('\r\n')
    );

    this.sockets.add(socket);

    const protocolSocket: ProtocolSocket = {
      send: (data: string) => {
        if (!socket.destroyed && socket.writable) {
          try {
            socket.write(encodeWsFrame(Buffer.from(data, 'utf8'), 0x1));
          } catch {
            socket.destroy();
          }
        }
      },
      close: () => {
        if (!socket.destroyed) {
          try {
            socket.write(encodeWsFrame(Buffer.alloc(0), 0x8));
          } catch {
            // Ignore
          }
          socket.end();
        }
      },
      isOpen: () => !socket.destroyed && socket.writable,
    };

    const pageKey = url.searchParams.get('pageKey') ?? 'default';
    const tabId = url.searchParams.get('tabId') ?? 'default';
    this.router.registerSocket(protocolSocket, pageKey, tabId);
    this.setStatus('connected');

    let buffer: Buffer = head.length > 0 ? Buffer.from(head) : Buffer.alloc(0);
    let fragments: Buffer[] = [];
    let fragmentBytes = 0;
    let fragOpcode: number | null = null;
    let cleaned = false;

    const cleanup = () => {
      if (cleaned) return;
      cleaned = true;
      fragments = [];
      fragmentBytes = 0;
      this.sockets.delete(socket);
      this.router.unregisterSocket(protocolSocket);
      if (this.status !== 'stopped' && this.status !== 'backoff') {
        this.setStatus(
          this.router.getConnectedTabs().length > 0 ? 'connected' : 'listening'
        );
      }
    };

    const processBuffer = () => {
      try {
        while (buffer.length > 0) {
          const frame = decodeWsFrame(buffer);
          if (!frame) break;
          buffer = buffer.subarray(frame.bytesConsumed);

          if (frame.opcode === 0x8) {
            // Close
            protocolSocket.close();
            cleanup();
            return;
          }
          if (frame.opcode === 0x9) {
            // Ping -> Pong
            if (!socket.destroyed && socket.writable) {
              try {
                socket.write(encodeWsFrame(frame.payload, 0xa));
              } catch {
                socket.destroy();
                cleanup();
                return;
              }
            }
            continue;
          }
          if (frame.opcode === 0xa) {
            // Pong
            continue;
          }

          if (frame.opcode === 0x0 && fragOpcode !== null) {
            fragmentBytes += frame.payload.length;
            if (fragmentBytes > MAX_BODY_BYTES) {
              socket.destroy();
              cleanup();
              return;
            }
            fragments.push(frame.payload);
            if (frame.fin) {
              const full = Buffer.concat(fragments).toString('utf8');
              fragments = [];
              fragmentBytes = 0;
              fragOpcode = null;
              this.router.handleRawMessage(protocolSocket, full);
            }
          } else if (frame.opcode === 0x1) {
            if (frame.fin) {
              this.router.handleRawMessage(protocolSocket, frame.payload.toString('utf8'));
            } else {
              if (frame.payload.length > MAX_BODY_BYTES) {
                socket.destroy();
                cleanup();
                return;
              }
              fragOpcode = 0x1;
              fragments = [frame.payload];
              fragmentBytes = frame.payload.length;
            }
          }
        }
      } catch {
        socket.destroy();
        cleanup();
      }
    };

    if (buffer.length > 0) {
      processBuffer();
    }

    socket.on('data', (chunk: Buffer) => {
      buffer = Buffer.concat([buffer, chunk]);
      processBuffer();
    });
    socket.on('close', cleanup);
    socket.on('end', cleanup);
    socket.on('error', cleanup);
  }
}
