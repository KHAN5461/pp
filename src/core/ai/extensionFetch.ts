import type { ExtensionMessage } from '../../types/editor';
import { isAllowedGeminiProxyUrl } from '../../utils/hardening';
import { isExtensionContextValid } from '../../utils/morphErrors';

export interface ProxiedFetchResult {
  ok: boolean;
  status: number;
  text: string;
  error?: string;
}

/**
 * Routes Gemini requests through the MV3 background service worker when running
 * inside the Chrome extension (bypassing host-page CSP `connect-src`).
 * Falls back to direct `fetch()` only in the standalone web sandbox.
 */
export async function fetchGeminiViaBackgroundOrDirect(params: {
  url: string;
  method?: 'POST' | 'GET';
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
}): Promise<ProxiedFetchResult> {
  const method = params.method ?? 'POST';
  const timeoutMs = params.timeoutMs ?? 20_000;
  const hasExtensionRuntime =
    isExtensionContextValid() && typeof chrome.runtime.sendMessage === 'function';

  if (hasExtensionRuntime) {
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
        finish({ ok: false, status: 0, text: '', error: 'AbortError: Request aborted' });
      };
      const proxyTimer = setTimeout(() => {
        finish({ ok: false, status: 0, text: '', error: 'AbortError: AI request timed out' });
      }, timeoutMs + 1_000);
      if (params.signal?.aborted) {
        onAbort();
        return;
      }
      params.signal?.addEventListener('abort', onAbort, { once: true });

      try {
        chrome.runtime.sendMessage(
          {
            type: 'MORPH_AI_REQUEST',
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

  if (!isAllowedGeminiProxyUrl(params.url)) {
    return { ok: false, status: 0, text: '', error: 'Disallowed AI endpoint URL' };
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), params.timeoutMs ?? 20000);
  try {
    const res = await fetch(params.url, {
      method,
      headers: params.headers,
      body: params.body,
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
  }
}
