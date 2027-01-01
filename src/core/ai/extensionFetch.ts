import type { ExtensionMessage } from '../../types/editor';
import { isAllowedGeminiProxyUrl } from '../../utils/hardening';
import { isExtensionContextValid } from '../../utils/morphErrors';

export interface ProxiedFetchResult {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
}

const KNOWN_DIRECT_AI_HOSTS = new Set([
  'generativelanguage.googleapis.com',
  'api.openai.com',
  'api.anthropic.com',
  'openrouter.ai',
]);

let aiRequestCounter = 0;
function createAiRequestId(): string {
  aiRequestCounter += 1;
  return `morph-ai-${Date.now()}-${aiRequestCounter}`;
}

function isLoopbackHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === 'localhost' || lower === '127.0.0.1' || lower === '::1' || lower === '[::1]';
}

function isAllowedDirectAiUrl(rawUrl: string, allowedBaseUrl?: string): boolean {
  if (isAllowedGeminiProxyUrl(rawUrl)) return true;
  if (rawUrl.startsWith('/api/gemini/')) return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname)) {
      return true;
    }
    if (parsed.protocol === 'https:' && KNOWN_DIRECT_AI_HOSTS.has(parsed.hostname.toLowerCase())) {
      return true;
    }
    if (allowedBaseUrl) {
      const base = new URL(allowedBaseUrl);
      if (
        (parsed.protocol === 'https:' || (parsed.protocol === 'http:' && isLoopbackHost(parsed.hostname))) &&
        parsed.origin === base.origin
      ) {
        return true;
      }
    }
    return false;
  } catch {
    return false;
  }
}

function sendAbortAiRequest(requestId: string): void {
  try {
    if (isExtensionContextValid() && typeof chrome.runtime.sendMessage === 'function') {
      void chrome.runtime.sendMessage({
        type: 'ABORT_AI_REQUEST',
        requestId,
      } satisfies ExtensionMessage);
    }
  } catch {
    // Ignore abort forwarding errors during teardown
  }
}

/**
 * Routes AI requests through the MV3 background service worker when running
 * inside the Chrome extension (bypassing host-page CSP `connect-src`).
 * Falls back to direct `fetch()` only in the standalone web sandbox / tests.
 */
export async function fetchGeminiViaBackgroundOrDirect(params: {
  url: string;
  method?: 'POST' | 'GET';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  requestId?: string;
  allowedBaseUrl?: string;
}): Promise<ProxiedFetchResult> {
  const method = params.method ?? 'POST';
  const timeoutMs = params.timeoutMs ?? 20_000;
  const hasExtensionRuntime =
    isExtensionContextValid() && typeof chrome.runtime.sendMessage === 'function';

  if (hasExtensionRuntime) {
    const requestId = params.requestId || createAiRequestId();
    return new Promise((resolve) => {
      let settled = false;
      const finish = (result: ProxiedFetchResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(proxyTimer);
        params.signal?.removeEventListener('abort', onAbort);
        resolve(result);
      };
      const onAbort = () => {
        sendAbortAiRequest(requestId);
        finish({ ok: false, status: 0, text: '', error: 'AbortError: Request aborted' });
      };
      const proxyTimer = setTimeout(() => {
        sendAbortAiRequest(requestId);
        finish({ ok: false, status: 0, text: '', error: 'AbortError: AI request timed out' });
      }, timeoutMs + 1_000);
      if (params.signal?.aborted) {
        finish({ ok: false, status: 0, text: '', error: 'AbortError: Request aborted' });
        return;
      }
      params.signal?.addEventListener('abort', onAbort, { once: true });

      try {
        chrome.runtime.sendMessage(
          {
            type: 'MORPH_AI_REQUEST',
            requestId,
            url: params.url,
            method,
            headers: params.headers,
            body: params.body,
            timeoutMs,
          } satisfies ExtensionMessage,
          (res?: ProxiedFetchResult) => {
            const lastErr = chrome.runtime?.lastError?.message;
            if (lastErr) {
              finish({ ok: false, status: 0, text: '', error: lastErr });
              return;
            }
            if (!res) {
              finish({ ok: false, status: 0, text: '', error: 'Empty response from background AI proxy' });
              return;
            }
            finish(res);
          }
        );
      } catch (err) {
        finish({
          ok: false,
          status: 0,
          text: '',
          error: err instanceof Error ? err.message : 'Background AI proxy failed',
        });
      }
    });
  }

  if (!isAllowedDirectAiUrl(params.url, params.allowedBaseUrl)) {
    return { ok: false, status: 0, text: '', error: 'Disallowed AI endpoint URL' };
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort();
  if (params.signal?.aborted) {
    return { ok: false, status: 0, text: '', error: 'AbortError: Request aborted' };
  }
  params.signal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(params.url, {
      method,
      headers: params.headers,
      body: params.body,
      redirect: 'manual',
      signal: controller.signal,
    });
    const text =
      typeof res.text === 'function'
        ? await res.text()
        : typeof res.json === 'function'
          ? JSON.stringify(await res.json())
          : '';
    return { ok: res.ok, status: res.status, text };
  } catch (err) {
    return {
      ok: false,
      status: 0,
      text: '',
      error: err instanceof Error ? err.message : 'Direct AI request failed',
    };
  } finally {
    clearTimeout(timer);
    params.signal?.removeEventListener('abort', onExternalAbort);
  }
}
