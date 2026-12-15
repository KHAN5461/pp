import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  CheckCircle2,
  Code2,
  FileCode2,
  History,
  Moon,
  Paintbrush,
  Pin,
  Pipette,
  Radio,
  Sparkles,
  Sun,
  Terminal,
  Trash2,
  UploadCloud,
  X,
  Zap,
} from 'lucide-react';
import type { EditSession, ExtensionMessage, StudioMode } from '../types/editor';

interface SavedSessionItem {
  storageKey: string;
  route: string;
  count: number;
}

const MODE_TILES: Array<{
  id: StudioMode;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'design', label: 'Design', Icon: Paintbrush },
  { id: 'dev', label: 'Dev', Icon: Code2 },
  { id: 'annotate', label: 'Pin', Icon: Pin },
  { id: 'motion', label: 'Motion', Icon: Sparkles },
  { id: 'ai', label: 'AI', Icon: Sparkles },
];

export const Popup: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [active, setActive] = useState(false);
  const [tabId, setTabId] = useState<number | undefined>();
  const [pageUrl, setPageUrl] = useState('');
  const [hostLabel, setHostLabel] = useState('No active tab');
  const [pathLabel, setPathLabel] = useState('/');
  const [sessionKey, setSessionKey] = useState('');
  const [editCount, setEditCount] = useState(0);
  const [pinCount, setPinCount] = useState(0);
  const [savedSessions, setSavedSessions] = useState<SavedSessionItem[]>([]);
  const [showSessions, setShowSessions] = useState(false);
  const [mcpOnline, setMcpOnline] = useState<boolean | null>(null);
  const [selectedMode, setSelectedMode] = useState<StudioMode>('design');
  const [autoAttach, setAutoAttach] = useState(true);
  const [ideProtocol, setIdeProtocol] = useState<'cursor' | 'vscode'>('cursor');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const checkMcpStatus = useCallback(async () => {
    try {
      const ctrl = new AbortController();
      const timer = window.setTimeout(() => ctrl.abort(), 1200);
      const res = await fetch('http://127.0.0.1:4567/api/ui-edits/status', { signal: ctrl.signal });
      window.clearTimeout(timer);
      setMcpOnline(res.status === 200 || res.status === 401);
    } catch {
      setMcpOnline(false);
    }
  }, []);

  const loadStoredMeta = useCallback(async () => {
    if (!chrome.storage?.local) return;
    const stored = await chrome.storage.local.get(null);
    const items: SavedSessionItem[] = Object.keys(stored)
      .filter((k) => k.startsWith('morph_session_') && Array.isArray(stored[k]) && stored[k].length > 0)
      .map((k) => ({
        storageKey: k,
        route: k.replace('morph_session_', ''),
        count: (stored[k] as EditSession[]).filter((e) => e.enabled).length,
      }));
    setSavedSessions(items);
    if (typeof stored.morph_auto_attach === 'boolean') setAutoAttach(stored.morph_auto_attach);
    if (stored.morph_ide_protocol === 'vscode') setIdeProtocol('vscode');
    if (stored.morph_studio_theme === 'light') setTheme('light');
  }, []);

  useEffect(() => {
    (async () => {
      try {
        await loadStoredMeta();
        const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
        if (!tab?.id) return;
        setTabId(tab.id);
        if (tab.url) {
          setPageUrl(tab.url);
          try {
            const u = new URL(tab.url);
            setHostLabel(u.host || u.protocol.replace(':', ''));
            setPathLabel(u.pathname || '/');
            const key = `${u.origin}${u.pathname}`;
            setSessionKey(key);
            if (chrome.runtime?.id) {
              chrome.runtime.sendMessage(
                { type: 'LOAD_SESSION', sessionKey: key } satisfies ExtensionMessage,
                (res?: { edits?: EditSession[] }) => {
                  const list = res?.edits ?? [];
                  setEditCount(list.filter((e) => e.enabled).length);
                  setPinCount(list.reduce((sum, e) => sum + (e.comments?.length ?? 0), 0));
                }
              );
            }
          } catch {
            setHostLabel('Restricted page');
            setPathLabel(tab.url.slice(0, 28));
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
        void checkMcpStatus();
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not read active tab');
      } finally {
        setLoading(false);
      }
    })();
  }, [checkMcpStatus, loadStoredMeta]);

  const isRestricted = pageUrl.startsWith('chrome://') || pageUrl.startsWith('edge://') || !pageUrl;

  const handleToggle = () => {
    if (!tabId || isRestricted) return;
    setMutating(true);
    setErrorMsg(null);
    chrome.runtime.sendMessage(
      { type: 'TOGGLE_EDITOR', tabId } satisfies ExtensionMessage,
      (res?: { active?: boolean; error?: string }) => {
        if (chrome.runtime.lastError) {
          setErrorMsg(chrome.runtime.lastError.message || 'Failed to reach background worker');
          setMutating(false);
          return;
        }
        if (res?.error) {
          setErrorMsg(res.error);
        }
        setActive(Boolean(res?.active));
        setMutating(false);
      }
    );
  };

  const handleLaunchMode = (
    mode: StudioMode,
    action?: 'export' | 'audit' | 'theme' | 'design-md' | 'revert',
    nextTheme?: 'dark' | 'light',
    nextIde?: 'cursor' | 'vscode'
  ) => {
    setSelectedMode(mode);
    if (!tabId || isRestricted) return;
    setErrorMsg(null);
    chrome.runtime.sendMessage(
      {
        type: 'SET_STUDIO_MODE',
        tabId,
        mode,
        action,
        theme: nextTheme,
        ideProtocol: nextIde ?? ideProtocol,
      } satisfies ExtensionMessage,
      (res?: { ok?: boolean; error?: string }) => {
        if (chrome.runtime.lastError) {
          setErrorMsg(chrome.runtime.lastError.message || 'Failed to launch studio');
          return;
        }
        if (res && !res.ok && res.error) {
          setErrorMsg(res.error);
          return;
        }
        setActive(true);
      }
    );
  };

  const handleClearSession = () => {
    if (!sessionKey) return;
    chrome.runtime.sendMessage(
      { type: 'SAVE_SESSION', sessionKey, edits: [] } satisfies ExtensionMessage,
      () => {
        setEditCount(0);
        setPinCount(0);
        if (tabId && active) {
          handleLaunchMode(selectedMode, 'revert');
        }
        void loadStoredMeta();
      }
    );
  };

  const handleRemoveSavedSession = async (storageKey: string) => {
    await chrome.storage?.local?.remove(storageKey);
    if (storageKey === `morph_session_${sessionKey}`) {
      setEditCount(0);
      setPinCount(0);
      if (tabId && active) handleLaunchMode(selectedMode, 'revert');
    }
    void loadStoredMeta();
  };

  const toggleAutoAttach = () => {
    const next = !autoAttach;
    setAutoAttach(next);
    chrome.storage?.local?.set({ morph_auto_attach: next });
  };

  const toggleIdeProtocol = () => {
    const next = ideProtocol === 'cursor' ? 'vscode' : 'cursor';
    setIdeProtocol(next);
    chrome.storage?.local?.set({ morph_ide_protocol: next });
    if (tabId && active) {
      handleLaunchMode(selectedMode, undefined, undefined, next);
    }
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    chrome.storage?.local?.set({ morph_studio_theme: next });
    if (tabId && active) {
      handleLaunchMode(selectedMode, 'theme', next);
    }
  };

  const isDark = theme === 'dark';
  const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]';

  return (
    <section
      aria-label="Morph Studio Compact Extension Popup"
      className={`w-[336px] p-3.5 flex flex-col gap-2.5 font-sans select-none ${
        isDark ? 'bg-[#16181d] text-[#f4f4f5]' : 'bg-[#fafaf9] text-[#141518]'
      }`}
    >
      {/* 1. HEADER BAR */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
              isDark ? 'border-[#2e323d] bg-[#0e0f12]' : 'border-[#d6d4cd] bg-white'
            }`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 2L4.5 9.5L12 17L14.5 14.5L9.5 9.5L14.5 4.5L12 2Z" fill="#2563EB" />
              <path d="M12 22L19.5 14.5L12 7L9.5 9.5L14.5 14.5L9.5 19.5L12 22Z" fill="#10B981" />
            </svg>
          </div>
          <div className="min-w-0 flex flex-col">
            <h1 className="truncate text-[14px] font-semibold leading-[18px] tracking-[-0.15px]">
              Morph Studio
            </h1>
            <p className={`truncate text-[11px] leading-[15px] ${isDark ? 'text-[#9ca3af]' : 'text-[#525660]'}`}>
              Visual React Editor
            </p>
          </div>
        </div>

        {/* Single M3 Assist Chip */}
        <button
          type="button"
          onClick={checkMcpStatus}
          title="Click to ping local morph-mcp server (127.0.0.1:4567)"
          className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-semibold transition-colors ${focusRing} ${
            mcpOnline
              ? 'border-[#10b981]/35 bg-[#10b981]/15 text-[#6ee7b7]'
              : 'border-[#f59e0b]/35 bg-[#f59e0b]/10 text-[#fcd34d]'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${mcpOnline ? 'bg-[#10b981]' : 'bg-[#f59e0b]'}`}
            aria-hidden="true"
          />
          <Radio className="h-3 w-3" />
          <span>{mcpOnline === null ? 'Checking...' : mcpOnline ? 'MCP Online' : 'MCP Offline'}</span>
        </button>
      </header>

      {/* Error / Restricted Alert */}
      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-xl border border-[#f43f5e]/35 bg-[#f43f5e]/10 px-2.5 py-1.5 text-[11px] text-[#fda4af]"
        >
          <span className="min-w-0 truncate">{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0 font-semibold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* 2. ACTIVE TAB CARD (or Saved Sessions Drawer) */}
      {showSessions ? (
        <article
          className={`flex flex-col gap-2 rounded-2xl border p-3 ${
            isDark ? 'border-[#2e323d] bg-[#1e2128]' : 'border-[#d6d4cd] bg-white'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold">Saved Sessions ({savedSessions.length})</span>
            <button
              type="button"
              onClick={() => setShowSessions(false)}
              aria-label="Close sessions"
              className={`rounded p-0.5 text-[#9ca3af] hover:text-white ${focusRing}`}
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {savedSessions.length === 0 ? (
            <p className="py-2 text-[11px] text-[#9ca3af]">No saved route sessions yet.</p>
          ) : (
            <div className="max-h-28 space-y-1 overflow-y-auto">
              {savedSessions.map((s) => (
                <div
                  key={s.storageKey}
                  className={`flex items-center justify-between gap-2 rounded-lg px-2 py-1 text-[10px] ${
                    isDark ? 'bg-[#0e0f12]' : 'bg-[#f4f3ef]'
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate font-mono">{s.route}</span>
                  <span className="shrink-0 text-[#9ca3af]">{s.count}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveSavedSession(s.storageKey)}
                    aria-label={`Delete session ${s.route}`}
                    className="shrink-0 text-[#fda4af] hover:text-[#f43f5e]"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </article>
      ) : (
        <article
          className={`flex flex-col gap-2 rounded-2xl border p-3 ${
            isDark ? 'border-[#2e323d] bg-[#1e2128]' : 'border-[#d6d4cd] bg-white'
          }`}
        >
          {loading ? (
            <div className="space-y-2 animate-pulse">
              <div className="h-4 w-3/4 rounded bg-[#2e323d]" />
              <div className="h-3 w-1/2 rounded bg-[#2e323d]" />
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <div
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                      isDark ? 'border-[#2e323d] bg-[#0e0f12]' : 'border-[#d6d4cd] bg-[#f4f3ef]'
                    }`}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
                      <circle cx="12" cy="12" r="2.2" fill="#10B981" />
                      <ellipse cx="12" cy="12" rx="9.5" ry="3.8" stroke="#2563EB" strokeWidth="1.5" />
                      <ellipse
                        cx="12"
                        cy="12"
                        rx="9.5"
                        ry="3.8"
                        transform="rotate(60 12 12)"
                        stroke="#2563EB"
                        strokeWidth="1.5"
                      />
                      <ellipse
                        cx="12"
                        cy="12"
                        rx="9.5"
                        ry="3.8"
                        transform="rotate(120 12 12)"
                        stroke="#10B981"
                        strokeWidth="1.5"
                      />
                    </svg>
                  </div>
                  <div className="min-w-0 flex flex-col">
                    <span className="truncate text-[13px] font-semibold leading-[18px] tracking-[-0.1px]">
                      {hostLabel}
                    </span>
                    <span
                      className={`truncate font-mono text-[11px] leading-[15px] ${
                        isDark ? 'text-[#9ca3af]' : 'text-[#525660]'
                      }`}
                    >
                      {pathLabel}
                    </span>
                  </div>
                </div>

                <span
                  className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                    active
                      ? 'border-[#10b981]/30 bg-[#10b981]/15 text-[#6ee7b7]'
                      : 'border-[#2e323d] bg-[#0e0f12]/50 text-[#9ca3af]'
                  }`}
                >
                  {active ? 'Active' : 'React'}
                </span>
              </div>

              <div
                className={`flex items-center justify-between gap-2 border-t pt-2 ${
                  isDark ? 'border-[#2e323d]' : 'border-[#e4e2dc]'
                }`}
              >
                <span className={`font-mono text-[11px] tabular-nums ${isDark ? 'text-[#9ca3af]' : 'text-[#525660]'}`}>
                  {editCount} edit{editCount === 1 ? '' : 's'} · {pinCount} pin{pinCount === 1 ? '' : 's'}
                </span>

                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    disabled={isRestricted}
                    onClick={() => handleLaunchMode('design', 'export')}
                    className={`inline-flex items-center gap-1 rounded-full border border-[#10b981]/30 bg-[#10b981]/15 px-2 py-0.5 text-[11px] font-medium text-[#6ee7b7] transition-colors hover:bg-[#10b981]/25 disabled:opacity-40 ${focusRing}`}
                  >
                    <UploadCloud className="h-3 w-3" />
                    <span>Push</span>
                  </button>

                  {editCount > 0 && (
                    <button
                      type="button"
                      onClick={handleClearSession}
                      aria-label="Clear edits and pins"
                      title="Clear saved edits and revert live DOM"
                      className={`inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#f43f5e]/25 bg-[#f43f5e]/10 text-[#fda4af] transition-colors hover:bg-[#f43f5e]/20 ${focusRing}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              </div>
            </>
          )}
        </article>
      )}

      {/* 3. PRIMARY CTA */}
      <button
        type="button"
        disabled={isRestricted || mutating}
        onClick={handleToggle}
        className={`flex w-full items-center justify-between rounded-[14px] border px-3 py-2.5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.22)] transition active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45 ${focusRing} ${
          active ? 'border-[#f43f5e] bg-[#f43f5e] hover:opacity-95' : 'border-[#2563eb] bg-[#2563eb] hover:opacity-95'
        }`}
      >
        <span className="w-6" aria-hidden="true" />
        <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold">
          <Zap className="h-4 w-4" />
          <span>
            {isRestricted
              ? 'Unavailable on Browser Pages'
              : mutating
              ? 'Syncing...'
              : active
              ? 'Disable Morph Studio'
              : 'Launch Morph Studio'}
          </span>
        </span>
        <kbd className="rounded-md border border-white/20 bg-black/20 px-1.5 py-0.5 font-mono text-[10px]">
          ⌘\
        </kbd>
      </button>

      {/* 4. 5-MODE QUICK-LAUNCH ROW */}
      <section aria-label="Open in mode" className="flex flex-col gap-1.5">
        <h2 className={`text-[10px] font-semibold uppercase tracking-[0.6px] ${isDark ? 'text-[#9ca3af]' : 'text-[#525660]'}`}>
          OPEN IN MODE
        </h2>
        <div className="grid grid-cols-5 gap-1.5">
          {MODE_TILES.map(({ id, label, Icon }) => {
            const pressed = selectedMode === id;
            return (
              <button
                key={id}
                type="button"
                disabled={isRestricted}
                aria-pressed={pressed}
                onClick={() => handleLaunchMode(id)}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 transition-colors disabled:opacity-40 ${focusRing} ${
                  pressed
                    ? 'border-[#2563eb] bg-[#2563eb]/15 text-[#dbeafe]'
                    : isDark
                    ? 'border-[#2e323d] bg-[#1e2128] text-[#9ca3af] hover:text-[#f4f4f5]'
                    : 'border-[#d6d4cd] bg-white text-[#525660] hover:text-[#141518]'
                }`}
              >
                <Icon className="h-4 w-4" />
                <span className="text-[11px] font-medium">{label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* 5. QUICK EXTRACT & AI — 2x2 M3 TONAL GRID */}
      <section aria-label="Quick extract and AI tools" className="flex flex-col gap-1.5">
        <h2 className={`text-[10px] font-semibold uppercase tracking-[0.6px] ${isDark ? 'text-[#9ca3af]' : 'text-[#525660]'}`}>
          QUICK EXTRACT &amp; AI
        </h2>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isRestricted}
            onClick={() => handleLaunchMode('design', 'design-md')}
            className={`flex flex-col gap-2 rounded-[14px] border p-2.5 text-left transition-colors disabled:opacity-40 ${focusRing} ${
              isDark
                ? 'border-[#2e323d] bg-[#1e2128] hover:border-[#2563eb]/50'
                : 'border-[#d6d4cd] bg-white hover:border-[#2563eb]/50'
            }`}
          >
            <div className="flex items-start justify-between">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#2563eb]/15 text-[#93c5fd]">
                <FileCode2 className="h-4 w-4" />
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#9ca3af]" />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="truncate font-mono text-[12px] font-semibold">design.md</span>
              <span className={`truncate text-[11px] ${isDark ? 'text-[#9ca3af]' : 'text-[#525660]'}`}>
                Copy tokens &amp; spec
              </span>
            </div>
          </button>

          <button
            type="button"
            disabled={isRestricted}
            onClick={() => handleLaunchMode('design')}
            className={`flex flex-col gap-2 rounded-[14px] border p-2.5 text-left transition-colors disabled:opacity-40 ${focusRing} ${
              isDark
                ? 'border-[#2e323d] bg-[#1e2128] hover:border-[#8b5cf6]/50'
                : 'border-[#d6d4cd] bg-white hover:border-[#8b5cf6]/50'
            }`}
          >
            <div className="flex items-start justify-between">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#8b5cf6]/15 text-[#a78bfa]">
                <Pipette className="h-4 w-4" />
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#9ca3af]" />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="truncate text-[12px] font-semibold">Grab Component</span>
              <span className={`truncate text-[11px] ${isDark ? 'text-[#9ca3af]' : 'text-[#525660]'}`}>
                Pick UI &amp; Vibe DNA
              </span>
            </div>
          </button>

          <button
            type="button"
            disabled={isRestricted}
            onClick={() => handleLaunchMode('ai')}
            className={`flex flex-col gap-2 rounded-[14px] border p-2.5 text-left transition-colors disabled:opacity-40 ${focusRing} ${
              isDark
                ? 'border-[#2e323d] bg-[#1e2128] hover:border-[#10b981]/50'
                : 'border-[#d6d4cd] bg-white hover:border-[#10b981]/50'
            }`}
          >
            <div className="flex items-start justify-between">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#10b981]/15 text-[#34d399]">
                <Sparkles className="h-4 w-4" />
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#9ca3af]" />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="truncate text-[12px] font-semibold">AI Layout</span>
              <span className={`truncate text-[11px] ${isDark ? 'text-[#9ca3af]' : 'text-[#525660]'}`}>
                Suggest grid upgrades
              </span>
            </div>
          </button>

          <button
            type="button"
            disabled={isRestricted}
            onClick={() => handleLaunchMode('dev', 'audit')}
            className={`flex flex-col gap-2 rounded-[14px] border p-2.5 text-left transition-colors disabled:opacity-40 ${focusRing} ${
              isDark
                ? 'border-[#2e323d] bg-[#1e2128] hover:border-[#f59e0b]/50'
                : 'border-[#d6d4cd] bg-white hover:border-[#f59e0b]/50'
            }`}
          >
            <div className="flex items-start justify-between">
              <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#f59e0b]/15 text-[#fbbf24]">
                {isRestricted ? <AlertTriangle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
              </span>
              <ArrowUpRight className="h-3.5 w-3.5 text-[#9ca3af]" />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="truncate text-[12px] font-semibold">Page Audit</span>
              <span className={`truncate text-[11px] ${isDark ? 'text-[#9ca3af]' : 'text-[#525660]'}`}>
                Overflow &amp; a11y check
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* 6. MINIMAL FOOTER BAR */}
      <footer
        className={`flex items-center justify-between gap-1 border-t pt-2 ${
          isDark ? 'border-[#2e323d]' : 'border-[#d6d4cd]'
        }`}
      >
        <div className="flex items-center gap-1.5 shrink-0">
          <span className={`whitespace-nowrap text-[11px] ${isDark ? 'text-[#9ca3af]' : 'text-[#525660]'}`}>
            Auto-attach
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={autoAttach}
            aria-label="Auto-attach"
            onClick={toggleAutoAttach}
            title="Auto-attach Morph on localhost pages"
            className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full p-0.5 transition-colors ${focusRing} ${
              autoAttach ? 'bg-[#2563eb]' : 'bg-[#2e323d]'
            }`}
          >
            <span
              className={`flex h-3 w-3 items-center justify-center rounded-full bg-white text-[#2563eb] transition-transform ${
                autoAttach ? 'translate-x-4' : 'translate-x-0'
              }`}
            >
              {autoAttach && <Check className="h-2.5 w-2.5" />}
            </span>
          </button>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={() => setShowSessions((s) => !s)}
            title="View & manage saved page sessions"
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 font-mono text-[10px] tabular-nums transition-colors ${focusRing} ${
              showSessions
                ? 'border-[#2563eb] bg-[#2563eb]/15 text-[#93c5fd]'
                : isDark
                ? 'border-[#2e323d] bg-[#1e2128] hover:border-[#9ca3af]/40'
                : 'border-[#d6d4cd] bg-white hover:border-[#525660]/40'
            }`}
          >
            <History className="h-3 w-3 text-[#9ca3af]" />
            <span>Sessions · {savedSessions.length}</span>
          </button>

          <button
            type="button"
            onClick={toggleIdeProtocol}
            title="Switch IDE deep-link protocol (Cursor / VS Code)"
            className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] transition-colors ${focusRing} ${
              isDark
                ? 'border-[#2e323d] bg-[#1e2128] hover:border-[#9ca3af]/40'
                : 'border-[#d6d4cd] bg-white hover:border-[#525660]/40'
            }`}
          >
            <Terminal className="h-3 w-3 text-[#9ca3af]" />
            <span>{ideProtocol === 'cursor' ? 'Cursor' : 'VS Code'}</span>
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Switch theme"
            title="Switch theme"
            className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${focusRing} ${
              isDark
                ? 'border-[#2e323d] bg-[#1e2128] text-[#9ca3af] hover:text-[#f4f4f5]'
                : 'border-[#d6d4cd] bg-white text-[#525660] hover:text-[#141518]'
            }`}
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </footer>
    </section>
  );
};
