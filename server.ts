import express from 'express';
import type { Request, Response } from 'express';
import { GoogleGenAI } from '@google/genai';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const DEFAULT_GEMINI_MODEL = 'gemini-2.5-flash';
const MODEL_ID_RE = /^[a-zA-Z0-9._-]{1,80}$/;
const DEPRECATED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

const DATA_URL_RE = /^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/;
const MAX_PROMPT_LENGTH = 24000;
const MAX_SYSTEM_LENGTH = 16000;
const MAX_IMAGE_BASE64_LENGTH = 6 * 1024 * 1024;

let cachedApiKey = '';
let cachedClient: GoogleGenAI | null = null;

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  if (!apiKey) return null;
  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return cachedClient;
}

function resolveModel(raw: unknown): { ok: true; model: string } | { ok: false; error: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  const model = trimmed || DEFAULT_GEMINI_MODEL;
  if (!MODEL_ID_RE.test(model)) {
    return { ok: false, error: 'Invalid Gemini model name.' };
  }
  if (DEPRECATED_MODELS.has(model.toLowerCase())) {
    return { ok: false, error: `Model "${model}" is no longer supported. Use "${DEFAULT_GEMINI_MODEL}".` };
  }
  return { ok: true, model };
}

function extractUpstreamStatus(err: unknown): number {
  if (err && typeof err === 'object') {
    const candidate = err as { status?: unknown; statusCode?: unknown; code?: unknown };
    for (const value of [candidate.status, candidate.statusCode, candidate.code]) {
      if (typeof value === 'number' && value >= 400 && value <= 599) {
        return value;
      }
    }
  }
  return 502;
}

function formatServerGeminiError(status: number, err: unknown): string {
  if (status === 401 || status === 403) {
    return `Gemini HTTP ${status} (check GEMINI_API_KEY in Settings > Secrets)`;
  }
  if (status === 404) {
    return 'Gemini HTTP 404 (model not found)';
  }
  if (status === 429) {
    return 'Gemini HTTP 429 (rate limit reached — try again shortly)';
  }
  const msg = err instanceof Error ? err.message : '';
  if (/API_KEY_INVALID|invalid api key/i.test(msg)) {
    return 'Gemini HTTP 400 (check GEMINI_API_KEY in Settings > Secrets)';
  }
  if (msg && msg.length <= 220) {
    return `Gemini HTTP ${status}: ${msg}`;
  }
  return `Gemini HTTP ${status} (upstream request failed)`;
}

const CHROME_EXT_ORIGIN_RE = /^chrome-extension:\/\/([a-p]{32})$/;
const DEV_LOCAL_ORIGIN_RE = /^https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\])(?::\d{1,5})?$/i;

function getAllowedExtensionIds(): Set<string> | null {
  const raw = process.env.ALLOWED_EXTENSION_ID?.trim();
  if (!raw) return null;
  const ids = raw
    .split(',')
    .map((id) => id.trim().toLowerCase())
    .filter((id) => /^[a-p]{32}$/.test(id));
  return ids.length > 0 ? new Set(ids) : new Set();
}

function isAllowedCorsOrigin(origin: string): boolean {
  const extMatch = CHROME_EXT_ORIGIN_RE.exec(origin);
  if (extMatch) {
    const allowlist = getAllowedExtensionIds();
    if (allowlist === null) return true;
    return allowlist.has(extMatch[1]);
  }
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.origin !== origin) return false;
  return DEV_LOCAL_ORIGIN_RE.test(origin);
}

function applyCorsForExtension(req: Request, res: Response, next: () => void): void {
  const origin = req.headers.origin;
  if (origin) {
    if (isAllowedCorsOrigin(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    } else {
      res.status(403).end();
      return;
    }
  }
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }
  next();
}

type ImagePart = {
  type: 'image';
  mime_type: 'image/png' | 'image/jpeg' | 'image/webp';
  data: string;
};

function parseScreenshotDataUrl(
  raw: unknown
): { ok: true; imagePart: ImagePart | null } | { ok: false; error: string } {
  const screenshotDataUrl = typeof raw === 'string' ? raw.trim() : '';
  if (!screenshotDataUrl) return { ok: true, imagePart: null };
  const match = DATA_URL_RE.exec(screenshotDataUrl);
  if (!match) {
    return { ok: false, error: 'Invalid screenshot data URL format.' };
  }
  if (match[2].length > MAX_IMAGE_BASE64_LENGTH) {
    return { ok: false, error: 'Screenshot payload is too large.' };
  }
  return {
    ok: true,
    imagePart: {
      type: 'image',
      mime_type: match[1] as 'image/png' | 'image/jpeg' | 'image/webp',
      data: match[2],
    },
  };
}

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use('/api', applyCorsForExtension);

app.post('/api/gemini/generate', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
    });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const modelResult = resolveModel(body.model);
  if (!modelResult.ok) {
    res.status(400).json({ ok: false, error: modelResult.error });
    return;
  }

  const userPrompt = typeof body.userPrompt === 'string' ? body.userPrompt.trim() : '';
  if (!userPrompt) {
    res.status(400).json({ ok: false, error: 'userPrompt is required.' });
    return;
  }
  if (userPrompt.length > MAX_PROMPT_LENGTH) {
    res.status(400).json({ ok: false, error: 'userPrompt exceeds maximum length.' });
    return;
  }

  const systemPrompt = typeof body.systemPrompt === 'string' ? body.systemPrompt.trim() : '';
  if (systemPrompt.length > MAX_SYSTEM_LENGTH) {
    res.status(400).json({ ok: false, error: 'systemPrompt exceeds maximum length.' });
    return;
  }

  const imgResult = parseScreenshotDataUrl(body.screenshotDataUrl);
  if (!imgResult.ok) {
    res.status(400).json({ ok: false, error: imgResult.error });
    return;
  }
  const imagePart = imgResult.imagePart;

  const wantsJson = body.responseMimeType === 'application/json';

  try {
    const interaction = await ai.interactions.create({
      model: modelResult.model,
      input: imagePart
        ? [imagePart, { type: 'text', text: userPrompt }]
        : userPrompt,
      ...(systemPrompt ? { system_instruction: systemPrompt } : {}),
      ...(wantsJson
        ? {
            response_format: {
              type: 'text',
              mime_type: 'application/json',
            },
          }
        : {}),
      store: false,
    });

    res.json({ ok: true, text: interaction.output_text ?? '' });
  } catch (err) {
    const status = extractUpstreamStatus(err);
    res.status(status).json({
      ok: false,
      error: formatServerGeminiError(status, err),
    });
  }
});

app.post('/api/gemini/test', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
    });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const modelResult = resolveModel(body.model);
  if (!modelResult.ok) {
    res.status(400).json({ ok: false, error: modelResult.error });
    return;
  }

  try {
    await ai.interactions.create({
      model: modelResult.model,
      input: 'Reply with OK',
      store: false,
    });
    res.json({ ok: true, model: modelResult.model });
  } catch (err) {
    const status = extractUpstreamStatus(err);
    res.status(status).json({
      ok: false,
      error: formatServerGeminiError(status, err),
    });
  }
});

app.post('/api/gemini/stream', async (req: Request, res: Response) => {
  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      ok: false,
      error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
    });
    return;
  }

  const body = (req.body && typeof req.body === 'object' ? req.body : {}) as Record<string, unknown>;
  const modelResult = resolveModel(body.model);
  if (!modelResult.ok) {
    res.status(400).json({ ok: false, error: modelResult.error });
    return;
  }

  const userPrompt = typeof body.userPrompt === 'string' ? body.userPrompt.trim() : '';
  if (!userPrompt) {
    res.status(400).json({ ok: false, error: 'userPrompt is required.' });
    return;
  }
  if (userPrompt.length > MAX_PROMPT_LENGTH) {
    res.status(400).json({ ok: false, error: 'userPrompt exceeds maximum length.' });
    return;
  }

  const systemPrompt = typeof body.systemPrompt === 'string' ? body.systemPrompt.trim() : '';
  if (systemPrompt.length > MAX_SYSTEM_LENGTH) {
    res.status(400).json({ ok: false, error: 'systemPrompt exceeds maximum length.' });
    return;
  }

  const imgResult = parseScreenshotDataUrl(body.screenshotDataUrl);
  if (!imgResult.ok) {
    res.status(400).json({ ok: false, error: imgResult.error });
    return;
  }
  const imagePart = imgResult.imagePart;

  res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  let clientClosed = false;
  const abortController = new AbortController();
  res.on('close', () => {
    if (!res.writableEnded) {
      clientClosed = true;
      abortController.abort();
    }
  });

  const writeEvent = (payload: Record<string, unknown>) => {
    if (clientClosed || res.writableEnded) return;
    res.write(`data: ${JSON.stringify(payload)}\n\n`);
  };

  try {
    const stream = await ai.interactions.create(
      {
        model: modelResult.model,
        input: imagePart
          ? [imagePart, { type: 'text', text: userPrompt }]
          : userPrompt,
        ...(systemPrompt ? { system_instruction: systemPrompt } : {}),
        stream: true,
        store: false,
      },
      { signal: abortController.signal }
    );

    let fullText = '';
    for await (const event of stream) {
      if (clientClosed) break;
      if (event.event_type === 'step.delta' && event.delta.type === 'text' && event.delta.text) {
        fullText += event.delta.text;
        writeEvent({ type: 'delta', text: event.delta.text });
      }
    }
    writeEvent({ type: 'done', text: fullText });
  } catch (err) {
    if (clientClosed || abortController.signal.aborted) return;
    const status = extractUpstreamStatus(err);
    writeEvent({ type: 'error', error: formatServerGeminiError(status, err) });
  } finally {
    if (!res.writableEnded) {
      res.end();
    }
  }
});

const rootDir = resolve(import.meta.dirname);
const distDir = resolve(rootDir, 'dist');
const isProd = process.env.NODE_ENV === 'production';

async function startServer() {
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (existsSync(distDir)) {
    app.use(express.static(distDir));
    app.use((req, res) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ ok: false, error: 'Not found' });
        return;
      }
      const target = req.path === '/popup.html' ? 'popup.html' : 'index.html';
      res.sendFile(resolve(distDir, target));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  app.listen(port, '0.0.0.0', () => {
    console.log(`Morph server listening on http://localhost:${port}`);
  });
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  void startServer();
}
