import type { ExtensionMessage } from '../types/editor';
import { requestRemoteVariants } from '../core/ai/aiClient';
import { getRouteStorageKey } from '../content/domFallback';
import { createStoredSessionRecord, readStoredSessionEdits, SESSION_PREFIX } from '../utils/sessionStorage';

type MessageListener = (
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: unknown) => void
) => boolean | void;

const STORAGE_PREFIX = 'morph_web_ext_';
const TAB_ID = 1;
const TAB_ACTIVE_KEY = `morph_tab_active_${TAB_ID}`;

function readStorage(keys?: string | string[] | Record<string, unknown> | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  try {
    if (keys === null || keys === undefined) {
      for (let i = 0; i < localStorage.length; i++) {
        const rawKey = localStorage.key(i);
        if (!rawKey || !rawKey.startsWith(STORAGE_PREFIX)) continue;
        const k = rawKey.slice(STORAGE_PREFIX.length);
        const val = localStorage.getItem(rawKey);
        if (val !== null) {
          try {
            out[k] = JSON.parse(val);
          } catch {
            out[k] = val;
          }
        }
      }
      return out;
    }

    const keyList =
      typeof keys === 'string'
        ? [keys]
        : Array.isArray(keys)
          ? keys
          : Object.keys(keys);

    for (const k of keyList) {
      const raw = localStorage.getItem(`${STORAGE_PREFIX}${k}`);
      if (raw !== null) {
        try {
          out[k] = JSON.parse(raw);
        } catch {
          out[k] = raw;
        }
      } else if (typeof keys === 'object' && !Array.isArray(keys) && keys !== null && k in keys) {
        out[k] = keys[k];
      }
    }
  } catch {
    // Ignore storage errors
  }
  return out;
}

function writeStorage(items: Record<string, unknown>): void {
  try {
    for (const [k, v] of Object.entries(items)) {
      localStorage.setItem(`${STORAGE_PREFIX}${k}`, JSON.stringify(v));
    }
  } catch {
    // Ignore storage errors
  }
}

function removeStorage(keys: string | string[]): void {
  const keyList = typeof keys === 'string' ? [keys] : keys;
  try {
    for (const k of keyList) {
      localStorage.removeItem(`${STORAGE_PREFIX}${k}`);
    }
  } catch {
    // Ignore storage errors
  }
}

export function installChromeWebShim(): void {
  const g = globalThis as unknown as { chrome?: Record<string, unknown> };
  if (g.chrome && (g.chrome.runtime as { id?: string } | undefined)?.id) {
    return;
  }

  // Default Morph Studio active on first load in web mode unless user explicitly toggled it off
  const existingState = readStorage(TAB_ACTIVE_KEY);
  if (existingState[TAB_ACTIVE_KEY] === undefined) {
    writeStorage({ [TAB_ACTIVE_KEY]: true });
  }

  const listeners = new Set<MessageListener>();
  const storageListeners = new Set<
    (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void
  >();

  const emitStorageChanges = (
    changes: Record<string, chrome.storage.StorageChange>
  ) => {
    if (Object.keys(changes).length === 0) return;
    for (const fn of Array.from(storageListeners)) {
      try {
        fn(changes, 'local');
      } catch {
        // Ignore storage listener errors
      }
    }
  };

  const dispatchToContent = (msg: ExtensionMessage) => {
    for (const fn of Array.from(listeners)) {
      try {
        fn(msg, { tab: { id: TAB_ID } as chrome.tabs.Tab }, () => undefined);
      } catch {
        // Ignore listener errors
      }
    }
  };

  const storageLocal = {
    get: (
      keys?: string | string[] | Record<string, unknown> | null,
      cb?: (items: Record<string, unknown>) => void
    ) => {
      const data = readStorage(keys);
      if (cb) cb(data);
      return Promise.resolve(data);
    },
    set: (items: Record<string, unknown>, cb?: () => void) => {
      const prev = readStorage(Object.keys(items));
      writeStorage(items);
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const [k, newValue] of Object.entries(items)) {
        changes[k] = { oldValue: prev[k], newValue };
      }
      emitStorageChanges(changes);
      if (cb) cb();
      return Promise.resolve();
    },
    remove: (keys: string | string[], cb?: () => void) => {
      const keyList = typeof keys === 'string' ? [keys] : keys;
      const prev = readStorage(keyList);
      removeStorage(keys);
      const changes: Record<string, chrome.storage.StorageChange> = {};
      for (const k of keyList) {
        changes[k] = { oldValue: prev[k], newValue: undefined };
      }
      emitStorageChanges(changes);
      if (cb) cb();
      return Promise.resolve();
    },
  };

  const handleRuntimeMessage = (
    message: ExtensionMessage,
    cb?: (response?: unknown) => void
  ) => {
    const respond = (payload?: unknown) => {
      if (cb) {
        queueMicrotask(() => cb(payload));
      }
    };

    switch (message.type) {
      case 'GET_EDITOR_STATE': {
        respond({ active: false });
        break;
      }
      case 'GET_TAB_STATE': {
        const stored = readStorage(TAB_ACTIVE_KEY);
        let editsCount = 0;
        try {
          const routeKey = getRouteStorageKey();
          const raw = window.localStorage.getItem(routeKey);
          if (raw) {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) editsCount = parsed.length;
          }
        } catch {
          // ignore
        }
        respond({
          active: Boolean(stored[TAB_ACTIVE_KEY]),
          tabId: TAB_ID,
          connected: true,
          discarded: false,
          loading: false,
          editsCount,
        });
        break;
      }
      case 'PING_CONTENT': {
        respond({
          ok: true,
          pong: true,
          connected: true,
          url: window.location.href,
        });
        break;
      }
      case 'TOGGLE_EDITOR': {
        const stored = readStorage(TAB_ACTIVE_KEY);
        const current = Boolean(stored[TAB_ACTIVE_KEY]);
        const next = message.active !== undefined ? message.active : !current;
        writeStorage({ [TAB_ACTIVE_KEY]: next });
        dispatchToContent({ type: 'EDITOR_STATE_CHANGED', active: next });
        respond({ active: next, tabId: TAB_ID });
        break;
      }
      case 'OPEN_SURFACE': {
        const isActive = message.surface !== 'none';
        writeStorage({ [TAB_ACTIVE_KEY]: isActive });
        dispatchToContent({
          type: 'OPEN_SURFACE',
          surface: message.surface,
          vreId: message.vreId,
          companionCommand: message.companionCommand,
        });
        respond({ ok: true, active: isActive, surface: message.surface, tabId: TAB_ID });
        break;
      }
      case 'LAUNCH_MORPH_LENS_FROM_CONTEXT': {
        writeStorage({ [TAB_ACTIVE_KEY]: true });
        dispatchToContent(message);
        respond({ ok: true });
        break;
      }
      case 'SET_STUDIO_MODE': {
        writeStorage({ [TAB_ACTIVE_KEY]: true });
        dispatchToContent({ type: 'EDITOR_STATE_CHANGED', active: true });
        dispatchToContent({
          type: 'SET_STUDIO_MODE',
          mode: message.mode,
          action: message.action,
          theme: message.theme,
          ideProtocol: message.ideProtocol,
        });
        respond({ ok: true });
        break;
      }
      case 'RUN_QUICK_ACTION': {
        writeStorage({ [TAB_ACTIVE_KEY]: true });
        dispatchToContent({ type: 'EDITOR_STATE_CHANGED', active: true });
        dispatchToContent({
          type: 'RUN_QUICK_ACTION',
          quickAction: message.quickAction,
          theme: message.theme,
        });
        respond({ ok: true });
        break;
      }
      case 'CLEAR_SITE_OVERRIDES': {
        dispatchToContent({ type: 'CLEAR_SITE_OVERRIDES' });
        respond({ ok: true });
        break;
      }
      case 'SAVE_SESSION': {
        writeStorage({
          [`${SESSION_PREFIX}${message.sessionKey}`]: createStoredSessionRecord(message.edits),
        });
        respond({ ok: true });
        break;
      }
      case 'LOAD_SESSION': {
        const key = `${SESSION_PREFIX}${message.sessionKey}`;
        const data = readStorage(key);
        respond({ edits: readStoredSessionEdits(data[key]) });
        break;
      }
      case 'CAPTURE_TAB': {
        respond({
          ok: false,
          error: 'Tab pixel capture requires the Chrome Extension API; JSON & CSS patches still export cleanly.',
        });
        break;
      }
      case 'PUSH_TO_MCP': {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (message.token) headers['X-Morph-Token'] = message.token;
        fetch(message.endpoint, {
          method: 'POST',
          headers,
          body: JSON.stringify(message.payload),
        })
          .then((res) => {
            respond(res.ok ? { ok: true } : { ok: false, error: `HTTP ${res.status} ${res.statusText}` });
          })
          .catch((err) => {
            respond({ ok: false, error: err instanceof Error ? err.message : 'Local MCP server offline' });
          });
        break;
      }
      case 'PUSH_WS_MCP': {
        respond({ ok: false, error: 'Local MCP WebSocket bridge is offline in browser preview' });
        break;
      }
      case 'CHECK_MCP_HEALTH': {
        const endpoint = message.endpoint || 'http://127.0.0.1:4567/health';
        fetch(endpoint, { method: 'GET' })
          .then((res) => respond({ ok: res.ok }))
          .catch(() => respond({ ok: false }));
        break;
      }
      case 'MORPH_AI_REQUEST': {
        if (typeof message.url === 'string' && message.url.startsWith('/api/gemini/')) {
          fetch(message.url, {
            method: message.method ?? 'POST',
            headers: message.headers,
            body: message.body,
          })
            .then(async (res) => {
              const text = await res.text();
              respond({ ok: res.ok, status: res.status, text });
            })
            .catch((err) => {
              respond({
                ok: false,
                status: 0,
                text: '',
                error: err instanceof Error ? err.message : 'AI proxy request failed',
              });
            });
          break;
        }
        respond({
          ok: false,
          status: 0,
          text: '',
          error: 'AI proxy unavailable in standalone shim',
        });
        break;
      }
      case 'ABORT_AI_REQUEST': {
        respond({ ok: true });
        break;
      }
      case 'GENERATE_AI_VARIANTS': {
        requestRemoteVariants({
          task: message.task,
          prompt: message.prompt,
          knowledgeBlock: message.knowledgeBlock,
          siteBriefSummary: message.siteBriefSummary,
          nodeSummary: message.nodeSummary,
          screenshotDataUrl: message.screenshotDataUrl,
          referenceRestyle: message.referenceRestyle,
          tasteInstruction: message.tasteInstruction,
          designContext: message.designContext,
          childSlots: message.childSlots as import('../core/ai/aiDesignContext').ChildSlotSummary[] | undefined,
          settings: message.settings,
        })
          .then((res) => respond(res))
          .catch((err) =>
            respond({ ok: false, error: err instanceof Error ? err.message : 'AI request failed' })
          );
        break;
      }
      default:
        respond({ ok: false });
    }
  };

  g.chrome = {
    runtime: {
      id: 'morph-web-studio',
      lastError: undefined,
      sendMessage: (
        message: ExtensionMessage,
        callback?: (response?: unknown) => void
      ) => {
        handleRuntimeMessage(message, callback);
      },
      onMessage: {
        addListener: (fn: MessageListener) => {
          listeners.add(fn);
        },
        removeListener: (fn: MessageListener) => {
          listeners.delete(fn);
        },
      },
    },
    storage: {
      local: storageLocal,
      onChanged: {
        addListener: (
          fn: (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void
        ) => {
          storageListeners.add(fn);
        },
        removeListener: (
          fn: (changes: Record<string, chrome.storage.StorageChange>, areaName: string) => void
        ) => {
          storageListeners.delete(fn);
        },
      },
    },
    tabs: {
      query: async () => [
        {
          id: TAB_ID,
          url: window.location.href,
          title: document.title,
          active: true,
          status: 'complete',
          discarded: false,
        },
      ],
      reload: async () => {
        window.location.reload();
      },
    },
  };
}

installChromeWebShim();
