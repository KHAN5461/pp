import type { AgentJsonManifest, EditSession, ExtensionMessage } from './types/editor';

const TAB_STATE_PREFIX = 'morph_tab_active_';
const SESSION_PREFIX = 'morph_session_';
const injectedTabs = new Set<number>();

async function getTabActive(tabId: number): Promise<boolean> {
  const key = `${TAB_STATE_PREFIX}${tabId}`;
  const data = await chrome.storage.local.get(key);
  return Boolean(data[key]);
}

async function setTabActive(tabId: number, active: boolean): Promise<void> {
  const key = `${TAB_STATE_PREFIX}${tabId}`;
  await chrome.storage.local.set({ [key]: active });
  await chrome.action.setBadgeText({ tabId, text: active ? 'ON' : '' });
  if (active) {
    await chrome.action.setBadgeBackgroundColor({ tabId, color: '#6366f1' });
  }
}

async function ensurePageBridge(tabId: number): Promise<void> {
  if (injectedTabs.has(tabId)) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      files: ['page-bridge.js'],
      world: 'MAIN',
    });
    injectedTabs.add(tabId);
  } catch (err) {
    console.warn('Morph: failed to inject page-bridge into MAIN world:', err);
  }
}

async function sendTabState(tabId: number, active: boolean): Promise<void> {
  const msg: ExtensionMessage = { type: 'EDITOR_STATE_CHANGED', active };
  try {
    await chrome.tabs.sendMessage(tabId, msg);
  } catch {
    // Tab was likely already open before extension load/reload; inject content.js dynamically
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ['content.js'],
      });
      await chrome.tabs.sendMessage(tabId, msg);
    } catch (err) {
      console.warn('Morph: failed to inject/notify content script:', err);
    }
  }
}

async function pushViaWebSocket(wsUrl: string, payload: AgentJsonManifest, token?: string): Promise<{ ok: boolean; error?: string }> {
  return new Promise((resolve) => {
    try {
      const targetUrl = token
        ? `${wsUrl}${wsUrl.includes('?') ? '&' : '?'}token=${encodeURIComponent(token)}`
        : wsUrl;
      const ws = new WebSocket(targetUrl);
      const timer = setTimeout(() => {
        ws.close();
        resolve({ ok: false, error: 'WebSocket connection timed out' });
      }, 3000);

      ws.onopen = () => {
        ws.send(JSON.stringify(payload));
        clearTimeout(timer);
        ws.close();
        resolve({ ok: true });
      };

      ws.onerror = () => {
        clearTimeout(timer);
        resolve({ ok: false, error: 'Could not connect to MCP WebSocket server' });
      };
    } catch (err) {
      resolve({ ok: false, error: err instanceof Error ? err.message : 'WebSocket error' });
    }
  });
}

chrome.tabs.onRemoved.addListener(async (tabId) => {
  injectedTabs.delete(tabId);
  await chrome.storage.local.remove(`${TAB_STATE_PREFIX}${tabId}`);
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo) => {
  if (changeInfo.status === 'loading') {
    injectedTabs.delete(tabId);
  }
  if (changeInfo.status === 'complete') {
    const active = await getTabActive(tabId);
    if (active) {
      await ensurePageBridge(tabId);
      try {
        await chrome.tabs.sendMessage(tabId, { type: 'EDITOR_STATE_CHANGED', active: true } satisfies ExtensionMessage);
      } catch {
        // Content script may not be ready on restricted URLs
      }
    }
  }
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, sender, sendResponse) => {
  (async () => {
    switch (message.type) {
      case 'GET_TAB_STATE': {
        let tabId = message.tabId ?? sender.tab?.id;
        if (!tabId) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
        }
        if (!tabId) {
          sendResponse({ active: false });
          return;
        }
        const active = await getTabActive(tabId);
        if (active) {
          await ensurePageBridge(tabId);
        }
        sendResponse({ active, tabId });
        break;
      }

      case 'TOGGLE_EDITOR': {
        let tabId = message.tabId ?? sender.tab?.id;
        if (!tabId) {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
          tabId = tab?.id;
        }
        if (!tabId) {
          sendResponse({ active: false });
          return;
        }
        const current = await getTabActive(tabId);
        const next = message.active !== undefined ? message.active : !current;
        await setTabActive(tabId, next);
        if (next) {
          await ensurePageBridge(tabId);
        }
        await sendTabState(tabId, next);
        sendResponse({ active: next, tabId });
        break;
      }

      case 'SAVE_SESSION': {
        const key = `${SESSION_PREFIX}${message.sessionKey}`;
        await chrome.storage.local.set({ [key]: message.edits });
        sendResponse({ ok: true });
        break;
      }

      case 'LOAD_SESSION': {
        const key = `${SESSION_PREFIX}${message.sessionKey}`;
        const data = await chrome.storage.local.get(key);
        sendResponse({ edits: (data[key] as EditSession[] | undefined) ?? [] });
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
        try {
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (message.token) {
            headers['X-Morph-Token'] = message.token;
          }
          const res = await fetch(message.endpoint, {
            method: 'POST',
            headers,
            body: JSON.stringify(message.payload),
          });
          if (!res.ok) {
            const errMsg = res.status === 401 ? 'HTTP 401 Unauthorized — check Morph MCP token' : `HTTP ${res.status} ${res.statusText}`;
            sendResponse({ ok: false, error: errMsg });
          } else {
            sendResponse({ ok: true });
          }
        } catch (err) {
          sendResponse({ ok: false, error: err instanceof Error ? err.message : 'Network error' });
        }
        break;
      }

      case 'PUSH_WS_MCP': {
        const result = await pushViaWebSocket(message.wsUrl, message.payload, message.token);
        sendResponse(result);
        break;
      }

      default:
        sendResponse({ ok: false });
    }
  })();
  return true;
});
