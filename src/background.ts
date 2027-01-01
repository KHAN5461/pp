import type { AgentJsonManifest, ExtensionMessage } from './types/editor';
import { requestRemoteVariants } from './core/ai/aiClient';
import { isAllowedGeminiProxyUrl } from './utils/hardening';
import { buildMcpEndpoints, isHostBlocked, loadMorphSettings } from './utils/settingsStore';
import {
  SESSION_PREFIX,
  createStoredSessionRecord,
  getSessionKeysToPrune,
  readStoredSessionEdits,
} from './utils/sessionStorage';

const TAB_STATE_PREFIX = 'morph_tab_active_';

async function pruneStoredSessions(): Promise<void> {
  try {
    const all = await chrome.storage.local.get(null);
    const keysToPrune = getSessionKeysToPrune(all);
    if (keysToPrune.length > 0) {
      await chrome.storage.local.remove(keysToPrune);
    }
  } catch {
    // Ignore storage cleanup failures during service worker teardown
  }
}

interface StudioChannel {
  port: chrome.runtime.Port;
  ws: WebSocket | null;
  pageKey: string;
  keepaliveTimer: ReturnType<typeof setInterval> | null;
}
const studioChannels = new Map<number, StudioChannel>();
const activeAiRequests = new Map<string, AbortController>();

const KNOWN_AI_STREAM_HOSTS = new Set([
  'generativelanguage.googleapis.com',
  'api.openai.com',
  'api.anthropic.com',
  'openrouter.ai',
]);

const ALLOWED_FETCH_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE']);
const FORBIDDEN_SESSION_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isTrustedExtensionSender(sender: chrome.runtime.MessageSender | undefined): boolean {
  if (typeof chrome !== 'undefined' && chrome.runtime?.id && sender?.id) {
    return sender.id === chrome.runtime.id;
  }
  return true;
}

function isValidSessionKey(raw: unknown): raw is string {
  if (typeof raw !== 'string') return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 256) return false;
  if (FORBIDDEN_SESSION_KEYS.has(trimmed)) return false;
  for (let i = 0; i < trimmed.length; i++) {
    const code = trimmed.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return false;
  }
  return true;
}

function normalizeHttpMethod(raw: unknown, fallback = 'POST'): string {
  if (typeof raw !== 'string') return fallback;
  const upper = raw.trim().toUpperCase();
  return ALLOWED_FETCH_METHODS.has(upper) ? upper : fallback;
}

function resolveMessageTabId(
  messageTabId: number | undefined,
  sender: chrome.runtime.MessageSender
): number | undefined {
  // Content scripts should only target their own tab; popup/extension pages may pass an explicit tabId.
  return sender.tab?.id ?? messageTabId;
}

function isLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  return lower === '127.0.0.1' || lower === 'localhost' || lower === '::1' || lower === '[::1]';
}

function isAllowedLoopbackHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function isAllowedLoopbackWsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'ws:' && isLoopbackHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function isAllowedAiStreamUrl(rawUrl: string, configuredBaseUrl?: string): boolean {
  if (isAllowedGeminiProxyUrl(rawUrl)) return true;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === 'http:' && isLoopbackHostname(parsed.hostname)) {
      return true;
    }
    if (parsed.protocol === 'https:' && KNOWN_AI_STREAM_HOSTS.has(parsed.hostname.toLowerCase())) {
      return true;
    }
    if (parsed.protocol === 'https:' && configuredBaseUrl) {
      try {
        const base = new URL(configuredBaseUrl);
        if (base.protocol === 'https:' && parsed.origin === base.origin) {
          return true;
        }
      } catch {
        // Ignore malformed configuredBaseUrl
      }
    }
    return false;
  } catch {
    return false;
  }
}

function clearChannelKeepalive(channel: StudioChannel): void {
  if (channel.keepaliveTimer !== null) {
    clearInterval(channel.keepaliveTimer);
    channel.keepaliveTimer = null;
  }
}

async function isMcpServerReachable(wsUrl: string): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 800);
  try {
    const httpUrl = wsUrl.replace(/^ws(s?):\/\//i, 'http$1://').replace(/\/$/, '') + '/health';
    const res = await fetch(httpUrl, {
      method: 'GET',
      redirect: 'manual',
      signal: controller.signal,
    });
    return res.ok;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

function safePostToStudioChannel(
  tabId: number,
  channel: StudioChannel,
  message: ExtensionMessage
): boolean {
  if (studioChannels.get(tabId) !== channel) return false;
  try {
    channel.port.postMessage(message);
    return true;
  } catch {
    clearChannelKeepalive(channel);
    if (channel.ws) {
      try {
        channel.ws.close();
      } catch {
        // Ignore close error
      }
      channel.ws = null;
    }
    if (studioChannels.get(tabId) === channel) {
      studioChannels.delete(tabId);
    }
    return false;
  }
}

async function openStudioWebSocket(tabId: number, wsUrl: string, pageKey: string, token?: string) {
  const existing = studioChannels.get(tabId);
  if (existing?.ws) {
    try {
      existing.ws.close();
    } catch {
      // Ignore close error
    }
  }
  const channel = studioChannels.get(tabId);
  if (!channel) return;
  if (!isAllowedLoopbackWsUrl(wsUrl)) {
    channel.ws = null;
    safePostToStudioChannel(tabId, channel, {
      type: 'WS_STUDIO_STATUS',
      connected: false,
      error: 'Disallowed MCP WebSocket URL',
    });
    return;
  }
  const settings = await loadMorphSettings();
  if (!settings.mcpEnabled) {
    channel.ws = null;
    safePostToStudioChannel(tabId, channel, { type: 'WS_STUDIO_STATUS', connected: false });
    return;
  }
  const reachable = await isMcpServerReachable(wsUrl);
  // Tab/port may have disconnected or reconnected while awaiting /health
  if (studioChannels.get(tabId) !== channel) return;
  if (!reachable) {
    channel.ws = null;
    safePostToStudioChannel(tabId, channel, { type: 'WS_STUDIO_STATUS', connected: false });
    return;
  }
  channel.pageKey = pageKey;
  const params = new URLSearchParams({ pageKey, tabId: String(tabId) });
  if (token) params.set('token', token);
  const url = `${wsUrl}${wsUrl.includes('?') ? '&' : '?'}${params.toString()}`;
  try {
    const ws = new WebSocket(url);
    channel.ws = ws;
    ws.onopen = () => {
      if (studioChannels.get(tabId) !== channel || channel.ws !== ws) {
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        return;
      }
      try {
        ws.send(JSON.stringify({ type: 'REGISTER_STUDIO', pageKey, tabId }));
      } catch {
        // Socket closed mid-open
        return;
      }
      clearChannelKeepalive(channel);
      channel.keepaliveTimer = setInterval(() => {
        if (channel.ws !== ws || ws.readyState !== WebSocket.OPEN) {
          clearChannelKeepalive(channel);
          return;
        }
        safeWsSend(ws, { type: 'PING' });
      }, 25_000);
      safePostToStudioChannel(tabId, channel, { type: 'WS_STUDIO_STATUS', connected: true });
    };
    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data));
        if (msg.type === 'AGENT_STATUS') {
          safePostToStudioChannel(tabId, channel, { type: 'AGENT_STATUS', payload: msg.payload });
        } else if (msg.type === 'ASK_USER') {
          safePostToStudioChannel(tabId, channel, {
            type: 'AGENT_ASK_USER',
            payload: { requestId: msg.requestId, vreId: msg.vreId, question: msg.question, options: msg.options || [] },
          });
        } else if (msg.type === 'AGENT_VARIANTS') {
          safePostToStudioChannel(tabId, channel, {
            type: 'AGENT_PROPOSE_VARIANTS',
            payload: { requestId: msg.requestId, vreId: msg.vreId, prompt: msg.prompt, variants: msg.variants || [] },
          });
        } else if (msg.type === 'AGENT_HMR_CLEARED') {
          safePostToStudioChannel(tabId, channel, { type: 'AGENT_HMR_CLEARED', pageKey: msg.pageKey });
        } else if (msg.type === 'INSPECT_ELEMENT') {
          safePostToStudioChannel(tabId, channel, { type: 'INSPECT_LIVE_ELEMENT_REQ', requestId: msg.requestId, vreId: msg.vreId });
        } else if (msg.type === 'CAPTURE_ELEMENT') {
          safePostToStudioChannel(tabId, channel, { type: 'CAPTURE_ELEMENT_SNAPSHOT_REQ', requestId: msg.requestId, vreId: msg.vreId });
        } else if (msg.type === 'GET_PAGE_SKELETON') {
          safePostToStudioChannel(tabId, channel, { type: 'GET_PAGE_SKELETON_REQ', requestId: msg.requestId });
        } else if (msg.type === 'GET_DESIGN_TOKENS') {
          safePostToStudioChannel(tabId, channel, { type: 'GET_DESIGN_TOKENS_REQ', requestId: msg.requestId });
        } else if (msg.type === 'GET_RUNTIME_ERRORS') {
          safePostToStudioChannel(tabId, channel, { type: 'GET_RUNTIME_ERRORS_REQ', requestId: msg.requestId });
        } else if (msg.type === 'SYNC_TASTE_PROFILE') {
          safePostToStudioChannel(tabId, channel, { type: 'SYNC_TASTE_PROFILE', profile: msg.profile });
        } else if (msg.type === 'PROPOSE_LAYOUT_UPGRADES') {
          safePostToStudioChannel(tabId, channel, { type: 'PROPOSE_LAYOUT_UPGRADES', proposals: msg.proposals || [] });
        } else if (msg.type === 'SPOTLIGHT_SOURCE_LOCATION') {
          safePostToStudioChannel(tabId, channel, {
            type: 'SPOTLIGHT_SOURCE_LOCATION',
            fileName: String(msg.fileName ?? ''),
            lineNumber: Number(msg.lineNumber) || 1,
            columnNumber: typeof msg.columnNumber === 'number' ? msg.columnNumber : undefined,
            componentName: typeof msg.componentName === 'string' ? msg.componentName : undefined,
          });
        } else if (msg.type === 'SYNC_REPO_DESIGN_TOKENS') {
          safePostToStudioChannel(tabId, channel, {
            type: 'SYNC_REPO_DESIGN_TOKENS',
            tokens: Array.isArray(msg.tokens) ? msg.tokens : [],
            source: typeof msg.source === 'string' ? msg.source : undefined,
          });
        } else if (msg.type === 'SYNC_REPO_SKILLS') {
          safePostToStudioChannel(tabId, channel, {
            type: 'SYNC_REPO_SKILLS',
            skills: Array.isArray(msg.skills) ? msg.skills : [],
          });
        } else if (msg.type === 'SYNC_CODE_ANCHORS') {
          safePostToStudioChannel(tabId, channel, {
            type: 'SYNC_CODE_ANCHORS',
            anchors: Array.isArray(msg.anchors) ? msg.anchors : [],
          });
        } else if (msg.type === 'RESOLVE_COMMENT_PIN') {
          safePostToStudioChannel(tabId, channel, {
            type: 'RESOLVE_COMMENT_PIN',
            vreId: String(msg.vreId ?? ''),
            commentId: String(msg.commentId ?? ''),
            resolved: Boolean(msg.resolved),
          });
        }
      } catch {
        // Ignore malformed frame
      }
    };
    ws.onclose = () => {
      if (channel.ws === ws) {
        clearChannelKeepalive(channel);
        channel.ws = null;
        safePostToStudioChannel(tabId, channel, { type: 'WS_STUDIO_STATUS', connected: false });
      }
    };
    ws.onerror = () => {
      safePostToStudioChannel(tabId, channel, { type: 'WS_STUDIO_STATUS', connected: false, error: 'WS disconnected' });
    };
  } catch {
    safePostToStudioChannel(tabId, channel, { type: 'WS_STUDIO_STATUS', connected: false, error: 'WS init failed' });
  }
}

function safeWsSend(ws: WebSocket | null, payload: unknown): boolean {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  try {
    ws.send(JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

interface AiStreamPortMessage {
  type: 'START_STREAM' | 'ABORT_STREAM';
  requestId: string;
  url?: string;
  init?: {
    method: string;
    headers?: Record<string, string>;
    body?: string;
  };
}

chrome.runtime.onConnect.addListener((port) => {
  if (!isTrustedExtensionSender(port.sender)) {
    try {
      port.disconnect();
    } catch {
      // Ignore disconnect error
    }
    return;
  }
  if (port.name === 'morph-ai-stream') {
    const streamControllers = new Map<string, AbortController>();
    const safePostStream = (payload: Record<string, unknown>) => {
      try {
        port.postMessage(payload);
      } catch {
        // Port disconnected
      }
    };

    port.onMessage.addListener((msg: AiStreamPortMessage) => {
      if (!msg || typeof msg.requestId !== 'string' || !msg.requestId) return;
      const { requestId } = msg;

      if (msg.type === 'ABORT_STREAM') {
        const existing = streamControllers.get(requestId);
        if (existing) {
          streamControllers.delete(requestId);
          existing.abort();
        }
        return;
      }

      if (msg.type === 'START_STREAM') {
        const targetUrl = typeof msg.url === 'string' ? msg.url : '';
        const prev = streamControllers.get(requestId);
        if (prev) {
          streamControllers.delete(requestId);
          prev.abort();
        }
        const controller = new AbortController();
        streamControllers.set(requestId, controller);
        const streamTimer = setTimeout(() => controller.abort(), 60_000);

        (async () => {
          try {
            const settings = await loadMorphSettings();
            if (controller.signal.aborted) return;
            if (!isAllowedAiStreamUrl(targetUrl, settings.aiBaseUrl)) {
              safePostStream({
                type: 'STREAM_ERROR',
                requestId,
                error: 'Disallowed AI stream endpoint URL',
              });
              return;
            }
            const res = await fetch(targetUrl, {
              method: normalizeHttpMethod(msg.init?.method, 'POST'),
              headers: msg.init?.headers,
              body: msg.init?.body,
              redirect: 'manual',
              signal: controller.signal,
            });
            if (!res.ok) {
              const errText = await res.text().catch(() => '');
              safePostStream({
                type: 'STREAM_ERROR',
                requestId,
                status: res.status,
                error: errText || `HTTP ${res.status} ${res.statusText}`,
              });
              return;
            }
            if (!res.body) {
              const text = await res.text();
              if (text) {
                safePostStream({ type: 'STREAM_CHUNK', requestId, chunk: text });
              }
              safePostStream({ type: 'STREAM_DONE', requestId });
              return;
            }
            const reader = res.body.getReader();
            const decoder = new TextDecoder('utf-8');
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              const chunk = decoder.decode(value, { stream: true });
              if (chunk) {
                safePostStream({ type: 'STREAM_CHUNK', requestId, chunk });
              }
            }
            const tail = decoder.decode();
            if (tail) {
              safePostStream({ type: 'STREAM_CHUNK', requestId, chunk: tail });
            }
            safePostStream({ type: 'STREAM_DONE', requestId });
          } catch (err) {
            if (controller.signal.aborted) return;
            safePostStream({
              type: 'STREAM_ERROR',
              requestId,
              error: err instanceof Error ? err.message : 'AI stream failed',
            });
          } finally {
            clearTimeout(streamTimer);
            if (streamControllers.get(requestId) === controller) {
              streamControllers.delete(requestId);
            }
          }
        })();
      }
    });

    port.onDisconnect.addListener(() => {
      for (const controller of streamControllers.values()) {
        try {
          controller.abort();
        } catch {
          // Ignore abort errors on disconnect
        }
      }
      streamControllers.clear();
    });
    return;
  }

  if (port.name !== 'morph-studio-channel') return;
  const tabId = port.sender?.tab?.id;
  if (!tabId) return;

  const entry: StudioChannel = { port, ws: null, pageKey: 'default', keepaliveTimer: null };
  studioChannels.set(tabId, entry);

  port.onMessage.addListener((msg: ExtensionMessage) => {
    if (msg.type === 'WS_CONNECT_STUDIO') {
      openStudioWebSocket(tabId, msg.wsUrl, msg.pageKey, msg.token);
      return;
    }
    const ws = entry.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) return;
    if (msg.type === 'USER_REPLY_TO_AGENT') {
      safeWsSend(ws, { type: 'USER_REPLY', requestId: msg.requestId, answer: msg.answer });
    } else if (msg.type === 'USER_ACCEPT_VARIANT') {
      safeWsSend(ws, { type: 'VARIANT_ACCEPTED', requestId: msg.requestId, variantId: msg.variantId, variant: msg.variant });
    } else if (msg.type === 'LIVE_INSPECT_RESULT') {
      safeWsSend(ws, { type: 'LIVE_INSPECT_RESULT', requestId: msg.requestId, payload: msg.payload });
    } else if (msg.type === 'SNAPSHOT_RESULT') {
      safeWsSend(ws, { type: 'SNAPSHOT_RESULT', requestId: msg.requestId, dataUrl: msg.dataUrl, fallback: msg.fallback, error: msg.error });
    } else if (msg.type === 'PAGE_SKELETON_RESULT') {
      safeWsSend(ws, { type: 'PAGE_SKELETON_RESULT', requestId: msg.requestId, skeleton: msg.skeleton, screenshot: msg.screenshot });
    } else if (msg.type === 'DESIGN_TOKENS_RESULT') {
      safeWsSend(ws, { type: 'DESIGN_TOKENS_RESULT', requestId: msg.requestId, tokens: msg.tokens });
    } else if (msg.type === 'RUNTIME_ERRORS_RESULT') {
      safeWsSend(ws, { type: 'RUNTIME_ERRORS_RESULT', requestId: msg.requestId, errors: msg.errors });
    } else if (msg.type === 'PUSH_PAGE_SKELETON') {
      safeWsSend(ws, { type: 'PUSH_PAGE_SKELETON', pageKey: msg.pageKey, skeleton: msg.skeleton, screenshot: msg.screenshot });
    } else if (msg.type === 'SELECT_NODE') {
      safeWsSend(ws, msg);
    } else if (msg.type === 'PENDING_EDITS_SYNC') {
      safeWsSend(ws, msg);
    } else if (msg.type === 'SYNC_COMMENT_PINS') {
      safeWsSend(ws, msg);
    } else if (msg.type === 'RESOLVE_COMMENT_PIN') {
      safeWsSend(ws, msg);
    }
  });

  port.onDisconnect.addListener(() => {
    clearChannelKeepalive(entry);
    if (entry.ws) {
      try {
        entry.ws.close();
      } catch {
        // Ignore
      }
      entry.ws = null;
    }
    if (studioChannels.get(tabId) === entry) {
      studioChannels.delete(tabId);
    }
  });
});

async function getTabActive(tabId: number): Promise<boolean> {
  try {
    const key = `${TAB_STATE_PREFIX}${tabId}`;
    const data = await chrome.storage.local.get(key);
    return Boolean(data[key]);
  } catch {
    return false;
  }
}

async function setTabActive(tabId: number, active: boolean): Promise<void> {
  try {
    const key = `${TAB_STATE_PREFIX}${tabId}`;
    await chrome.storage.local.set({ [key]: active });
  } catch {
    // Storage temporarily unavailable
  }
  try {
    await chrome.action.setBadgeText({ tabId, text: active ? 'ON' : '' });
    if (active) {
      await chrome.action.setBadgeBackgroundColor({ tabId, color: '#6366f1' });
    }
  } catch {
    // Tab may have closed before badge update
  }
}

async function ensurePageBridge(tabId: number): Promise<void> {
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['page-bridge.js'],
      world: 'MAIN',
    });
  } catch (err) {
    console.warn('Morph: MAIN-world bridge blocked or unavailable (isolated fallback active):', err);
  }
}

const inFlightInjections = new Map<number, Promise<void>>();

async function injectContentScriptOnce(tabId: number): Promise<void> {
  const existing = inFlightInjections.get(tabId);
  if (existing) return existing;
  const promise = chrome.scripting
    .executeScript({ target: { tabId }, files: ['content.js'] })
    .then(() => undefined)
    .finally(() => {
      inFlightInjections.delete(tabId);
    });
  inFlightInjections.set(tabId, promise);
  return promise;
}

async function sendMessageWithRetry(tabId: number, msg: ExtensionMessage): Promise<{ ok: boolean; error?: string }> {
  try {
    await chrome.tabs.sendMessage(tabId, msg);
    return { ok: true };
  } catch {
    // Tab may not have content.js injected yet; deduplicate injection and retry with backoff
    try {
      await injectContentScriptOnce(tabId);
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'Cannot inject Morph into this page',
      };
    }
    const delays = [50, 100, 150, 250, 350, 500];
    for (const ms of delays) {
      await new Promise((r) => setTimeout(r, ms));
      try {
        await chrome.tabs.sendMessage(tabId, msg);
        return { ok: true };
      } catch {
        // Content script still mounting
      }
    }
    return { ok: false, error: 'Studio did not respond — refresh the tab and try again' };
  }
}

async function sendTabState(tabId: number, active: boolean): Promise<{ ok: boolean; error?: string }> {
  const msg: ExtensionMessage = { type: 'EDITOR_STATE_CHANGED', active };
  if (!active) {
    try {
      await chrome.tabs.sendMessage(tabId, msg);
    } catch {
      // Ignore if content script isn't mounted when disabling
    }
    return { ok: true };
  }
  return sendMessageWithRetry(tabId, msg);
}

async function pingContentScript(
  tabId: number,
  timeoutMs = 1500
): Promise<{ connected: boolean; editsCount?: number; error?: string }> {
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ connected: false, error: 'Content script ping timed out' });
    }, timeoutMs);

    try {
      chrome.tabs.sendMessage(
        tabId,
        { type: 'PING_CONTENT' } satisfies ExtensionMessage,
        (res?: { pong?: boolean; ok?: boolean; editsCount?: number }) => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          const lastErr = chrome.runtime?.lastError?.message;
          if (lastErr) {
            resolve({ connected: false, error: lastErr });
            return;
          }
          resolve({
            connected: Boolean(res?.pong || res?.ok),
            editsCount: typeof res?.editsCount === 'number' ? res.editsCount : undefined,
          });
        }
      );
    } catch (err) {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({
        connected: false,
        error: err instanceof Error ? err.message : 'Receiving end does not exist',
      });
    }
  });
}

async function pushViaWebSocket(wsUrl: string, payload: AgentJsonManifest, token?: string): Promise<{ ok: boolean; error?: string }> {
  if (!isAllowedLoopbackWsUrl(wsUrl)) {
    return {
      ok: false,
      error: 'Disallowed MCP WebSocket URL (must be ws://127.0.0.1 or ws://localhost)',
    };
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: { ok: boolean; error?: string }) => {
      if (settled) return;
      settled = true;
      resolve(res);
    };
    try {
      const targetUrl = token
        ? `${wsUrl}${wsUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`
        : wsUrl;
      const ws = new WebSocket(targetUrl);
      const timer = setTimeout(() => {
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        finish({ ok: false, error: 'WebSocket connection timed out' });
      }, 3000);

      ws.onopen = () => {
        clearTimeout(timer);
        const sent = safeWsSend(ws, payload);
        try {
          ws.close();
        } catch {
          // Ignore close error
        }
        finish(sent ? { ok: true } : { ok: false, error: 'Failed to serialize or send payload' });
      };

      ws.onerror = () => {
        clearTimeout(timer);
        finish({ ok: false, error: 'Could not connect to MCP WebSocket server' });
      };
    } catch (err) {
      finish({ ok: false, error: err instanceof Error ? err.message : 'WebSocket error' });
    }
  });
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
  const channel = studioChannels.get(tabId);
  if (channel) {
    clearChannelKeepalive(channel);
    if (channel.ws) {
      try {
        channel.ws.close();
      } catch {
        // Ignore close error
      }
      channel.ws = null;
    }
    studioChannels.delete(tabId);
  }
  try {
    await chrome.storage.local.remove(`${TAB_STATE_PREFIX}${tabId}`);
  } catch {
    // Ignore SW teardown / storage errors
  }
});

// Google-Lens-style native context menu registration
const CONTEXT_MENU_ROOT = 'morph-lens-root';
const CONTEXT_MENU_ACTIONS: Array<{
  id: string;
  title: string;
  action: 'grab-component' | 'page-audit' | 'design-md' | 'studio';
}> = [
  { id: 'morph-lens-grab', title: 'Grab Component or Region', action: 'grab-component' },
  { id: 'morph-lens-audit', title: 'Audit Page (WCAG & Vitals)', action: 'page-audit' },
  { id: 'morph-lens-design-md', title: 'Extract design.md & Tokens', action: 'design-md' },
  { id: 'morph-lens-studio', title: 'Edit in Morph Studio', action: 'studio' },
];

function registerMorphContextMenus() {
  if (!chrome.contextMenus?.create) return;
  try {
    chrome.contextMenus.removeAll(() => {
      chrome.contextMenus.create({
        id: CONTEXT_MENU_ROOT,
        title: 'Scan with Morph Lens',
        contexts: ['all'],
      });
      for (const item of CONTEXT_MENU_ACTIONS) {
        chrome.contextMenus.create({
          id: item.id,
          parentId: CONTEXT_MENU_ROOT,
          title: item.title,
          contexts: ['all'],
        });
      }
    });
  } catch {
    // Ignore if contextMenus is unavailable in restricted contexts
  }
}

if (chrome.runtime?.onInstalled) {
  chrome.runtime.onInstalled.addListener(() => {
    registerMorphContextMenus();
    void pruneStoredSessions();
  });
}

if (chrome.contextMenus?.onClicked) {
  chrome.contextMenus.onClicked.addListener(async (info, tab) => {
    const tabId = tab?.id;
    if (!tabId) return;
    const match = CONTEXT_MENU_ACTIONS.find((a) => a.id === info.menuItemId);
    if (!match) return;
    await setTabActive(tabId, true);
    await ensurePageBridge(tabId);
    await sendMessageWithRetry(tabId, {
      type: 'LAUNCH_MORPH_LENS_FROM_CONTEXT',
      action: match.action,
      mediaType: info.mediaType,
      srcUrl: info.srcUrl,
    });
  });
}

// Note: manifest.json retains the "tabs" permission because onUpdated reads tab.url
// for localhost auto-attach without a user gesture, and GET_TAB_STATE / Popup read tab status & url.
chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  try {
    if (changeInfo.url) {
      const active = await getTabActive(tabId);
      if (active) {
        try {
          await chrome.tabs.sendMessage(tabId, { type: 'ROUTE_CHANGED', url: changeInfo.url } satisfies ExtensionMessage);
        } catch {
          // Content script may not be mounted yet
        }
      }
    }
    if (changeInfo.status === 'complete') {
      let active = await getTabActive(tabId);
      if (!active) {
        const stateKey = `${TAB_STATE_PREFIX}${tabId}`;
        const [stored, settings] = await Promise.all([
          chrome.storage.local.get([stateKey]),
          loadMorphSettings(),
        ]);
        const explicitlyDisabled = stored[stateKey] === false;
        if (settings.autoAttach && !explicitlyDisabled) {
          const tab = await chrome.tabs.get(tabId).catch(() => null);
          if (
            tab?.url &&
            isAllowedLoopbackHttpUrl(tab.url) &&
            !isHostBlocked(tab.url, settings.blockedHosts)
          ) {
            active = true;
            await setTabActive(tabId, true);
          }
        }
      }
      if (active) {
        await ensurePageBridge(tabId);
        await sendTabState(tabId, true);
      }
    }
  } catch {
    // Ignore SW lifecycle / closed-tab rejections (e.g. Error: No SW)
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  if (!isTrustedExtensionSender(sender)) {
    return false;
  }
  (async () => {
    try {
    switch (message.type) {
      case 'PING_CONTENT': {
        let tabId = resolveMessageTabId(message.tabId, sender);
        if (!tabId) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
        }
        if (!tabId) {
          sendResponse({ ok: false, connected: false, error: 'No active tab found' });
          return;
        }
        const ping = await pingContentScript(tabId);
        sendResponse({ ok: ping.connected, connected: ping.connected, error: ping.error });
        break;
      }

      case 'GET_EDITOR_STATE': {
        let tabId = resolveMessageTabId(message.tabId, sender);
        if (!tabId) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
        }
        if (!tabId) {
          sendResponse({ active: false });
          return;
        }
        const active = await getTabActive(tabId);
        sendResponse({ active, tabId });
        break;
      }

      case 'GET_TAB_STATE': {
        let tabId = resolveMessageTabId(message.tabId, sender);
        let tabMeta: chrome.tabs.Tab | undefined;
        if (!tabId) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
          tabMeta = tab;
        } else {
          try {
            tabMeta = await chrome.tabs.get(tabId);
          } catch {
            tabMeta = undefined;
          }
        }
        if (!tabId) {
          sendResponse({ active: false, connected: false });
          return;
        }
        const active = await getTabActive(tabId);
        const discarded = Boolean(tabMeta?.discarded);
        const loading = tabMeta?.status === 'loading';
        let connected = true;
        let staleReason: string | undefined;
        let editsCount = 0;

        if (!discarded && !loading) {
          if (active) {
            await ensurePageBridge(tabId);
          }
          const ping = await pingContentScript(tabId);
          connected = ping.connected;
          if (typeof ping.editsCount === 'number') {
            editsCount = ping.editsCount;
          }
          if (!connected && active) {
            staleReason = ping.error || 'Receiving end does not exist';
          }
        } else {
          connected = false;
        }

        sendResponse({
          active,
          tabId,
          discarded,
          loading,
          connected,
          editsCount,
          staleReason,
        });
        break;
      }

      case 'TOGGLE_EDITOR': {
        let tabId = resolveMessageTabId(message.tabId, sender);
        if (!tabId) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
        }
        if (!tabId) {
          sendResponse({ active: false, error: 'No active tab found' });
          return;
        }
        const current = await getTabActive(tabId);
        const next = message.active !== undefined ? message.active : !current;
        if (next) {
          await ensurePageBridge(tabId);
        }
        const sent = await sendTabState(tabId, next);
        if (!sent.ok && next) {
          await setTabActive(tabId, false);
          sendResponse({ active: false, tabId, error: sent.error });
          return;
        }
        await setTabActive(tabId, next);
        sendResponse({ active: next, tabId });
        break;
      }

      case 'OPEN_SURFACE': {
        let tabId = resolveMessageTabId(message.tabId, sender);
        if (!tabId) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
        }
        if (!tabId) {
          sendResponse({ ok: false, error: 'No active tab found' });
          return;
        }
        const isActive = message.surface !== 'none';
        if (isActive) {
          await ensurePageBridge(tabId);
        }
        const surfaceRes: { ok: boolean; error?: string } = isActive
          ? await sendMessageWithRetry(tabId, {
              type: 'OPEN_SURFACE',
              surface: message.surface,
              vreId: message.vreId,
              companionCommand: message.companionCommand,
            })
          : await (async (): Promise<{ ok: boolean; error?: string }> => {
              try {
                await chrome.tabs.sendMessage(tabId, {
                  type: 'OPEN_SURFACE',
                  surface: 'none',
                } satisfies ExtensionMessage);
              } catch {
                // Ignore if content script is not mounted when closing
              }
              return { ok: true };
            })();
        if (!surfaceRes.ok && isActive) {
          await setTabActive(tabId, false);
          sendResponse({ ok: false, active: false, tabId, error: surfaceRes.error });
          return;
        }
        await setTabActive(tabId, isActive);
        sendResponse({ ok: true, active: isActive, surface: message.surface, tabId });
        break;
      }

      case 'SET_STUDIO_MODE': {
        let tabId = resolveMessageTabId(message.tabId, sender);
        if (!tabId) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
        }
        if (!tabId) {
          sendResponse({ ok: false, error: 'No active tab found' });
          return;
        }
        await setTabActive(tabId, true);
        await ensurePageBridge(tabId);
        const stateRes = await sendTabState(tabId, true);
        if (!stateRes.ok) {
          await setTabActive(tabId, false);
          sendResponse({ ok: false, error: stateRes.error });
          return;
        }
        const modeRes = await sendMessageWithRetry(tabId, {
          type: 'SET_STUDIO_MODE',
          mode: message.mode,
          action: message.action,
          theme: message.theme,
          ideProtocol: message.ideProtocol,
        });
        sendResponse(modeRes);
        break;
      }

      case 'RUN_QUICK_ACTION': {
        let tabId = resolveMessageTabId(message.tabId, sender);
        if (!tabId) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
        }
        if (!tabId) {
          sendResponse({ ok: false, error: 'No active tab found' });
          return;
        }
        await setTabActive(tabId, true);
        await ensurePageBridge(tabId);
        const stateRes = await sendTabState(tabId, true);
        if (!stateRes.ok) {
          await setTabActive(tabId, false);
          sendResponse({ ok: false, error: stateRes.error });
          return;
        }
        const actionRes = await sendMessageWithRetry(tabId, {
          type: 'RUN_QUICK_ACTION',
          quickAction: message.quickAction,
          theme: message.theme,
        });
        sendResponse(actionRes);
        break;
      }

      case 'CLEAR_SITE_OVERRIDES': {
        let tabId = resolveMessageTabId(message.tabId, sender);
        if (!tabId) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
        }
        if (!tabId) {
          sendResponse({ ok: false, error: 'No active tab found' });
          return;
        }
        try {
          await chrome.tabs.sendMessage(tabId, { type: message.type });
          sendResponse({ ok: true });
        } catch {
          sendResponse({ ok: false, error: 'Content script not attached on this tab' });
        }
        break;
      }

      case 'SAVE_SESSION': {
        if (!isValidSessionKey(message.sessionKey)) {
          sendResponse({ ok: false, error: 'Invalid session key' });
          break;
        }
        try {
          const key = `${SESSION_PREFIX}${message.sessionKey}`;
          await chrome.storage.local.set({
            [key]: createStoredSessionRecord(message.edits),
          });
          await pruneStoredSessions();
          sendResponse({ ok: true });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : 'Failed to save session' });
        }
        break;
      }

      case 'LOAD_SESSION': {
        if (!isValidSessionKey(message.sessionKey)) {
          sendResponse({ edits: [] });
          break;
        }
        try {
          const key = `${SESSION_PREFIX}${message.sessionKey}`;
          const data = await chrome.storage.local.get(key);
          sendResponse({ edits: readStoredSessionEdits(data[key]) });
        } catch {
          sendResponse({ edits: [] });
        }
        break;
      }

      case 'CAPTURE_TAB': {
        try {
          const dataUrl = await chrome.tabs.captureVisibleTab({ format: 'png' });
          sendResponse({ ok: true, dataUrl });
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : 'Capture failed' });
        }
        break;
      }

      case 'PUSH_TO_MCP': {
        if (!isAllowedLoopbackHttpUrl(message.endpoint)) {
          sendResponse({
            ok: false,
            error: 'Disallowed MCP endpoint URL (must be http://127.0.0.1 or http://localhost)',
          });
          break;
        }
        const pushController = new AbortController();
        const pushTimer = setTimeout(() => pushController.abort(), 5000);
        try {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (message.token) {
            headers['X-Morph-Token'] = message.token;
          }
          const res = await fetch(message.endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(message.payload),
            redirect: 'manual',
            signal: pushController.signal,
          });
          if (!res.ok) {
            const errMsg = res.status === 401 ? 'HTTP 401 Unauthorized — check Morph MCP token' : `HTTP ${res.status} ${res.statusText}`;
            sendResponse({ ok: false, error: errMsg });
          } else {
            sendResponse({ ok: true });
          }
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : 'Network error' });
        } finally {
          clearTimeout(pushTimer);
        }
        break;
      }

      case 'PUSH_WS_MCP': {
        if (!isAllowedLoopbackWsUrl(message.wsUrl)) {
          sendResponse({
            ok: false,
            error: 'Disallowed MCP WebSocket URL (must be ws://127.0.0.1 or ws://localhost)',
          });
          break;
        }
        const result = await pushViaWebSocket(message.wsUrl, message.payload, message.token);
        sendResponse(result);
        break;
      }

      case 'CHECK_MCP_HEALTH': {
        const settings = await loadMorphSettings();
        const endpoint = message.endpoint || buildMcpEndpoints(settings.mcpPort).healthUrl;
        if (!isAllowedLoopbackHttpUrl(endpoint)) {
          sendResponse({ ok: false });
          break;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1000);
        try {
          const res = await fetch(endpoint, {
            method: 'GET',
            redirect: 'manual',
            signal: controller.signal,
          });
          sendResponse({ ok: res.ok });
        } catch {
          sendResponse({ ok: false });
        } finally {
          clearTimeout(timer);
        }
        break;
      }

      case 'MORPH_AI_REQUEST': {
        const settings = await loadMorphSettings();
        if (!isAllowedAiStreamUrl(message.url, settings.aiBaseUrl)) {
          sendResponse({ ok: false, status: 0, text: '', error: 'Disallowed AI endpoint URL' });
          break;
        }
        const requestId = message.requestId;
        if (requestId) {
          const prev = activeAiRequests.get(requestId);
          if (prev) {
            activeAiRequests.delete(requestId);
            prev.abort();
          }
        }
        const controller = new AbortController();
        if (requestId) {
          activeAiRequests.set(requestId, controller);
        }
        const clampedTimeout = Math.min(60_000, Math.max(1000, typeof message.timeoutMs === 'number' ? message.timeoutMs : 20_000));
        const timer = setTimeout(() => controller.abort(), clampedTimeout);
        try {
          const res = await fetch(message.url, {
            method: normalizeHttpMethod(message.method, 'POST'),
            headers: message.headers,
            body: message.body,
            redirect: 'manual',
            signal: controller.signal,
          });
          const text = await res.text();
          sendResponse({ ok: res.ok, status: res.status, text });
        } catch (err) {
          sendResponse({
            ok: false,
            status: 0,
            text: '',
            error: err instanceof Error ? err.message : 'Proxied AI request failed',
          });
        } finally {
          clearTimeout(timer);
          if (requestId && activeAiRequests.get(requestId) === controller) {
            activeAiRequests.delete(requestId);
          }
        }
        break;
      }

      case 'ABORT_AI_REQUEST': {
        const controller = activeAiRequests.get(message.requestId);
        if (controller) {
          activeAiRequests.delete(message.requestId);
          controller.abort();
          sendResponse({ ok: true, aborted: true });
        } else {
          sendResponse({ ok: true, aborted: false });
        }
        break;
      }

      case 'GENERATE_AI_VARIANTS': {
        const requestId = message.requestId;
        if (requestId) {
          const prev = activeAiRequests.get(requestId);
          if (prev) {
            activeAiRequests.delete(requestId);
            prev.abort();
          }
        }
        const controller = new AbortController();
        if (requestId) {
          activeAiRequests.set(requestId, controller);
        }
        try {
          const res = await requestRemoteVariants({
            task: message.task,
            prompt: message.prompt,
            knowledgeBlock: message.knowledgeBlock,
            siteBriefSummary: message.siteBriefSummary,
            nodeSummary: message.nodeSummary,
            screenshotDataUrl: message.screenshotDataUrl,
            referenceRestyle: message.referenceRestyle,
            tasteInstruction: message.tasteInstruction,
            designContext: message.designContext,
            childSlots: message.childSlots as import('./core/ai/aiDesignContext').ChildSlotSummary[] | undefined,
            settings: message.settings,
            signal: controller.signal,
          });
          sendResponse(res);
        } finally {
          if (requestId && activeAiRequests.get(requestId) === controller) {
            activeAiRequests.delete(requestId);
          }
        }
        break;
      }

      default:
        sendResponse({ ok: false });
    }
    } catch {
      try {
        sendResponse({ ok: false });
      } catch {
        // Response channel already closed
      }
    }
  })();
  return true;
});
