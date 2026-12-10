import React, { useEffect, useState } from 'react';
import { Diamond, Power, Trash2 } from 'lucide-react';
import type { EditSession, ExtensionMessage } from '../types/editor';

export const Popup: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [active, setActive] = useState(false);
  const [tabId, setTabId] = useState<number | undefined>();
  const [pageUrl, setPageUrl] = useState('');
  const [sessionKey, setSessionKey] = useState('');
  const [editCount, setEditCount] = useState(0);

  useEffect(() => {
    (async () => {
      try {
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) return;
        setTabId(tab.id);
        if (tab.url) {
          setPageUrl(tab.url);
          try {
            const u = new URL(tab.url);
            const key = `${u.origin}${u.pathname}`;
            setSessionKey(key);
            if (chrome.runtime?.id) {
              chrome.runtime.sendMessage(
                { type: 'LOAD_SESSION', sessionKey: key } satisfies ExtensionMessage,
                (res?: { edits?: EditSession[] }) => {
                  setEditCount(res?.edits?.filter((e) => e.enabled).length ?? 0);
                }
              );
            }
          } catch {
            // Ignore non-http URLs like chrome://
          }
        }
        if (chrome.runtime?.id) {
          chrome.runtime.sendMessage(
            { type: 'GET_TAB_STATE', tabId: tab.id } satisfies ExtensionMessage,
            (res?: { active?: boolean }) => {
              setActive(Boolean(res?.active));
            }
          );
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleToggle = () => {
    if (!tabId) return;
    chrome.runtime.sendMessage(
      { type: 'TOGGLE_EDITOR', tabId } satisfies ExtensionMessage,
      (res?: { active?: boolean }) => {
        setActive(Boolean(res?.active));
      }
    );
  };

  const handleClearSession = () => {
    if (!sessionKey) return;
    chrome.runtime.sendMessage(
      { type: 'SAVE_SESSION', sessionKey, edits: [] } satisfies ExtensionMessage,
      () => {
        setEditCount(0);
      }
    );
  };

  const isRestricted = pageUrl.startsWith('chrome://') || pageUrl.startsWith('edge://') || !pageUrl;

  return (
    <div className="w-72 bg-[#16181d] p-4 text-[#fafaf9]">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#0d99ff] text-white shadow">
            <Diamond className="h-3.5 w-3.5 fill-current" />
          </div>
          <div>
            <h1 className="text-xs font-semibold leading-tight tracking-[-0.015em] text-[#fafaf9]">Morph Studio</h1>
            <p className="text-[10px] text-[#a8aeba]">Visual React Editor</p>
          </div>
        </div>
        <span
          className={`rounded-full px-2 py-0.5 text-[9px] font-semibold tracking-wide ${
            active ? 'bg-[#14ae5c]/20 text-[#14ae5c]' : 'bg-[#20232a] text-[#a8aeba]'
          }`}
        >
          {active ? 'ACTIVE' : 'IDLE'}
        </span>
      </div>

      <div className="mt-3.5 rounded-lg border border-[#2e323d] bg-[#0e0f12] p-2.5">
        {loading ? (
          <div className="space-y-1.5 animate-pulse">
            <div className="h-3 w-4/5 rounded bg-[#20232a]" />
            <div className="h-2.5 w-1/2 rounded bg-[#20232a]" />
          </div>
        ) : (
          <>
            <div className="truncate font-mono text-[10px] text-[#e2e8f0]">{pageUrl || 'No active page'}</div>
            <div className="mt-1.5 flex items-center justify-between text-[10px] text-[#a8aeba]">
              <span>Saved edits: {editCount}</span>
              {editCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearSession}
                  className="flex items-center gap-1 text-[#f24822] hover:underline"
                >
                  <Trash2 className="h-3 w-3" />
                  Clear
                </button>
              )}
            </div>
          </>
        )}
      </div>

      <button
        type="button"
        disabled={isRestricted}
        onClick={handleToggle}
        className={`mt-3 flex w-full items-center justify-center gap-2 rounded-lg py-2 text-xs font-semibold transition ${
          active
            ? 'bg-[#f24822] text-white hover:opacity-90'
            : 'bg-[#0d99ff] text-white hover:bg-[#007be5]'
        } disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <Power className="h-3.5 w-3.5" />
        {isRestricted ? 'Unavailable on Browser Pages' : active ? 'Disable Studio' : 'Launch Morph Studio'}
      </button>
    </div>
  );
};
