import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  FileCode2,
  Images,
  LayoutGrid,
  Moon,
  Palette,
  Pipette,
  SlidersHorizontal,
  Sparkles,
  Sun,
} from 'lucide-react';
import type { ExtensionMessage, QuickActionKind } from '../types/editor';

interface LastScanSummary {
  url: string;
  title: string;
  componentsCount: number;
  colorCount: number;
  contrastPassCount: number;
  contrastTotalCount: number;
  h1BodyRatio: number;
  auditCount: number;
  paletteHexes: string[];
  scannedAt: number;
}

export const Popup: React.FC<{ onActionTriggered?: () => void }> = ({ onActionTriggered }) => {
  const [loading, setLoading] = useState(true);
  const [mutating, setMutating] = useState(false);
  const [active, setActive] = useState(false);
  const [tabId, setTabId] = useState<number | undefined>();
  const [pageUrl, setPageUrl] = useState('');
  const [hostLabel, setHostLabel] = useState('No active tab');
  const [pathLabel, setPathLabel] = useState('/');
  const [lastScan, setLastScan] = useState<LastScanSummary | null>(null);
  const [autoAttach, setAutoAttach] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadStoredMeta = useCallback(async () => {
    if (!chrome.storage?.local) return;
    const stored = await chrome.storage.local.get(['morph_auto_attach', 'morph_studio_theme', 'morph_last_scan']);
    if (typeof stored.morph_auto_attach === 'boolean') setAutoAttach(stored.morph_auto_attach);
    if (stored.morph_studio_theme === 'light') setTheme('light');
    if (stored.morph_last_scan && typeof stored.morph_last_scan === 'object') {
      setLastScan(stored.morph_last_scan as LastScanSummary);
    }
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
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Could not inspect active tab');
      } finally {
        setLoading(false);
      }
    })();
  }, [loadStoredMeta]);

  // Periodically sync scan metadata while popup stays open in web preview
  useEffect(() => {
    const id = window.setInterval(() => {
      void loadStoredMeta();
    }, 1000);
    return () => window.clearInterval(id);
  }, [loadStoredMeta]);

  const isRestricted = pageUrl.startsWith('chrome://') || pageUrl.startsWith('edge://') || !pageUrl;

  const handleRunQuickAction = (quickAction: QuickActionKind) => {
    if (!tabId || isRestricted) return;
    setErrorMsg(null);
    chrome.runtime.sendMessage(
      {
        type: 'RUN_QUICK_ACTION',
        tabId,
        quickAction,
        theme,
      } satisfies ExtensionMessage,
      (res?: { ok?: boolean; error?: string }) => {
        if (chrome.runtime.lastError) {
          setErrorMsg(chrome.runtime.lastError.message || 'Failed to reach studio');
          return;
        }
        if (res && !res.ok && res.error) {
          setErrorMsg(res.error);
          return;
        }
        setActive(true);
        onActionTriggered?.();
      }
    );
  };

  const handleOpenStudio = () => {
    if (!tabId || isRestricted) return;
    setErrorMsg(null);
    chrome.runtime.sendMessage(
      {
        type: 'SET_STUDIO_MODE',
        tabId,
        mode: 'design',
        theme,
      } satisfies ExtensionMessage,
      (res?: { ok?: boolean; error?: string }) => {
        if (chrome.runtime.lastError) {
          setErrorMsg(chrome.runtime.lastError.message || 'Failed to launch Editor Studio');
          return;
        }
        if (res && !res.ok && res.error) {
          setErrorMsg(res.error);
          return;
        }
        setActive(true);
        onActionTriggered?.();
      }
    );
  };

  const handleToggleLens = () => {
    if (!tabId || isRestricted) return;
    setMutating(true);
    chrome.runtime.sendMessage(
      { type: 'TOGGLE_EDITOR', tabId } satisfies ExtensionMessage,
      (res?: { active?: boolean; error?: string }) => {
        if (res?.error) setErrorMsg(res.error);
        setActive(Boolean(res?.active));
        setMutating(false);
      }
    );
  };

  const toggleAutoAttach = () => {
    const next = !autoAttach;
    setAutoAttach(next);
    chrome.storage?.local?.set({ morph_auto_attach: next });
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    chrome.storage?.local?.set({ morph_studio_theme: next });
    if (tabId && active) {
      chrome.runtime.sendMessage({
        type: 'SET_STUDIO_MODE',
        tabId,
        mode: 'design',
        action: 'theme',
        theme: next,
      } satisfies ExtensionMessage);
    }
  };

  const isDark = theme === 'dark';
  const focusRing = 'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563eb]';
  const borderCol = isDark ? 'border-[#2b2f3a]' : 'border-[#dedcd5]';
  const panelBg = isDark ? 'bg-[#1a1d24]' : 'bg-white';
  const mutedText = isDark ? 'text-[#9ca3af]' : 'text-[#5a5f6b]';

  return (
    <section
      aria-label="Morph Visual Lens Extension Popup"
      className={`w-[348px] p-4 flex flex-col gap-3.5 font-sans select-none tabular-nums ${
        isDark ? 'bg-[#14161b] text-[#f4f4f2]' : 'bg-[#faf9f6] text-[#141518]'
      }`}
    >
      {/* 1. HEADER */}
      <header className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${borderCol} ${
              isDark ? 'bg-[#0e0f12]' : 'bg-white'
            }`}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
              <path d="M12 2L4.5 9.5L12 17L14.5 14.5L9.5 9.5L14.5 4.5L12 2Z" fill="#2563EB" />
              <path d="M12 22L19.5 14.5L12 7L9.5 9.5L14.5 14.5L9.5 19.5L12 22Z" fill="#10B981" />
            </svg>
          </div>
          <div className="min-w-0 flex flex-col">
            <h1 className="truncate text-[14px] font-semibold leading-tight tracking-[-0.01em]">
              Morph Visual Lens
            </h1>
            <p className={`truncate text-[11px] leading-tight ${mutedText}`}>
              Zero-Dock AI Design Intelligence
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isRestricted || mutating}
          onClick={handleToggleLens}
          title={active ? 'Hide floating Lens bar' : 'Show floating Lens bar'}
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${focusRing} ${borderCol} ${
            active
              ? isDark
                ? 'text-emerald-400 bg-emerald-500/10'
                : 'text-emerald-700 bg-emerald-50'
              : `${mutedText} hover:text-current`
          }`}
        >
          {active ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
          <span>{active ? 'Lens On' : 'Lens Off'}</span>
        </button>
      </header>

      {errorMsg && (
        <div
          role="alert"
          className="flex items-center justify-between gap-2 rounded-lg border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-[11px] text-rose-300"
        >
          <span className="min-w-0 truncate">{errorMsg}</span>
          <button type="button" onClick={() => setErrorMsg(null)} className="shrink-0 font-semibold hover:underline">
            Dismiss
          </button>
        </div>
      )}

      {/* 2. TARGET PAGE CONTEXT + LIVE SCAN TELEMETRY */}
      <article className={`flex flex-col gap-2.5 rounded-xl border ${borderCol} ${panelBg} p-3`}>
        {loading ? (
          <div className="space-y-2 animate-pulse">
            <div className="h-4 w-3/4 rounded bg-[#2b2f3a]" />
            <div className="h-3 w-1/2 rounded bg-[#2b2f3a]" />
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0 flex flex-col">
                <span className="truncate text-[13px] font-semibold leading-snug">{hostLabel}</span>
                <span className={`truncate font-mono text-[11px] ${mutedText}`}>{pathLabel}</span>
              </div>
              {lastScan && (
                <div className="flex shrink-0 items-center gap-1" aria-label="Scanned palette preview">
                  {lastScan.paletteHexes.slice(0, 5).map((hex) => (
                    <span
                      key={hex}
                      className="h-3.5 w-3.5 rounded-full border border-white/20"
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className={`flex items-center justify-between gap-2 border-t pt-2 font-mono text-[11px] ${borderCol} ${mutedText}`}>
              {lastScan ? (
                <span>
                  {lastScan.componentsCount} components · {lastScan.contrastPassCount}/{lastScan.contrastTotalCount} AA ·{' '}
                  {lastScan.auditCount} finding{lastScan.auditCount === 1 ? '' : 's'}
                </span>
              ) : (
                <span>Click Analyze to scan live page visually</span>
              )}
            </div>
          </>
        )}
      </article>

      {/* 3. PRIMARY GEMINI SCAN & EDITOR STUDIO ACTIONS */}
      <div className="flex flex-col gap-1.5">
        <button
          type="button"
          disabled={isRestricted}
          onClick={() => handleRunQuickAction('ai-layout')}
          className={`flex w-full items-center justify-between rounded-xl border border-[#2563eb] bg-[#2563eb] px-3.5 py-2.5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.18)] transition hover:bg-[#1d4ed8] active:scale-[0.99] disabled:opacity-45 ${focusRing}`}
        >
          <span className="inline-flex items-center gap-2 text-[13px] font-semibold whitespace-nowrap">
            <Sparkles className="h-4 w-4" />
            <span>{isRestricted ? 'Unavailable on Browser Pages' : 'Analyze Page with Gemini'}</span>
          </span>
          <span className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[10px]">Scan</span>
        </button>

        <button
          type="button"
          disabled={isRestricted}
          onClick={handleOpenStudio}
          className={`flex w-full items-center justify-between rounded-xl border px-3 py-2 text-[12px] font-semibold transition disabled:opacity-45 ${focusRing} ${borderCol} ${panelBg} ${
            isDark ? 'hover:border-[#3b82f6]/50 hover:bg-[#20242d]' : 'hover:border-[#2563eb]/50 hover:bg-[#f4f3ef]'
          }`}
        >
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[#a78bfa]" />
            <span>Open Full Editor Studio</span>
          </span>
          <span className={`font-mono text-[10px] ${mutedText}`}>Inspector + Canvas</span>
        </button>
      </div>

      {/* 4. CORE QUICK ACTIONS (UNIFIED WITH PAGE LENS) */}
      <section aria-label="Core Quick Actions" className="flex flex-col gap-1.5">
        <h2 className={`text-[11px] font-medium ${mutedText}`}>Quick Intelligence</h2>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isRestricted}
            onClick={() => handleRunQuickAction('design-md')}
            className={`group flex flex-col gap-1.5 rounded-xl border p-2.5 text-left transition-colors disabled:opacity-40 ${focusRing} ${borderCol} ${panelBg} ${
              isDark ? 'hover:border-[#3b82f6]/50 hover:bg-[#20242d]' : 'hover:border-[#2563eb]/50 hover:bg-[#f4f3ef]'
            }`}
          >
            <div className="flex items-center justify-between">
              <FileCode2 className="h-4 w-4 text-[#60a5fa]" />
              <ArrowUpRight className={`h-3.5 w-3.5 opacity-50 transition-opacity group-hover:opacity-100 ${mutedText}`} />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="truncate font-mono text-[12px] font-semibold">design.md</span>
              <span className={`truncate text-[11px] ${mutedText}`}>Palette, fonts & spec</span>
            </div>
          </button>

          <button
            type="button"
            disabled={isRestricted}
            onClick={() => handleRunQuickAction('grab-component')}
            className={`group flex flex-col gap-1.5 rounded-xl border p-2.5 text-left transition-colors disabled:opacity-40 ${focusRing} ${borderCol} ${panelBg} ${
              isDark ? 'hover:border-[#a78bfa]/50 hover:bg-[#20242d]' : 'hover:border-[#8b5cf6]/50 hover:bg-[#f4f3ef]'
            }`}
          >
            <div className="flex items-center justify-between">
              <Pipette className="h-4 w-4 text-[#a78bfa]" />
              <ArrowUpRight className={`h-3.5 w-3.5 opacity-50 transition-opacity group-hover:opacity-100 ${mutedText}`} />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="truncate text-[12px] font-semibold">Grab Component</span>
              <span className={`truncate text-[11px] ${mutedText}`}>Pick UI & TSX DNA</span>
            </div>
          </button>

          <button
            type="button"
            disabled={isRestricted}
            onClick={() => handleRunQuickAction('ai-layout')}
            className={`group flex flex-col gap-1.5 rounded-xl border p-2.5 text-left transition-colors disabled:opacity-40 ${focusRing} ${borderCol} ${panelBg} ${
              isDark ? 'hover:border-[#34d399]/50 hover:bg-[#20242d]' : 'hover:border-[#10b981]/50 hover:bg-[#f4f3ef]'
            }`}
          >
            <div className="flex items-center justify-between">
              <LayoutGrid className="h-4 w-4 text-[#34d399]" />
              <ArrowUpRight className={`h-3.5 w-3.5 opacity-50 transition-opacity group-hover:opacity-100 ${mutedText}`} />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="truncate text-[12px] font-semibold">AI Layout</span>
              <span className={`truncate text-[11px] ${mutedText}`}>Live layout previews</span>
            </div>
          </button>

          <button
            type="button"
            disabled={isRestricted}
            onClick={() => handleRunQuickAction('page-audit')}
            className={`group flex flex-col gap-1.5 rounded-xl border p-2.5 text-left transition-colors disabled:opacity-40 ${focusRing} ${borderCol} ${panelBg} ${
              isDark ? 'hover:border-[#fbbf24]/50 hover:bg-[#20242d]' : 'hover:border-[#f59e0b]/50 hover:bg-[#f4f3ef]'
            }`}
          >
            <div className="flex items-center justify-between">
              <CheckCircle2 className="h-4 w-4 text-[#fbbf24]" />
              <ArrowUpRight className={`h-3.5 w-3.5 opacity-50 transition-opacity group-hover:opacity-100 ${mutedText}`} />
            </div>
            <div className="min-w-0 flex flex-col">
              <span className="truncate text-[12px] font-semibold">Page Audit</span>
              <span className={`truncate text-[11px] ${mutedText}`}>Contrast, overflow & a11y</span>
            </div>
          </button>
        </div>
      </section>

      {/* 5. IDEATED FLOWS */}
      <section aria-label="Ideated Visual Flows" className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          disabled={isRestricted}
          onClick={() => handleRunQuickAction('assets')}
          className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-left transition-colors disabled:opacity-40 ${focusRing} ${borderCol} ${panelBg} ${
            isDark ? 'hover:border-orange-400/50 hover:bg-[#20242d]' : 'hover:border-orange-500/50 hover:bg-[#f4f3ef]'
          }`}
        >
          <Images className="h-3.5 w-3.5 shrink-0 text-orange-400" />
          <span className="truncate text-[11px] font-semibold">Assets</span>
        </button>

        <button
          type="button"
          disabled={isRestricted}
          onClick={() => handleRunQuickAction('motion-flow')}
          className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-left transition-colors disabled:opacity-40 ${focusRing} ${borderCol} ${panelBg} ${
            isDark ? 'hover:border-pink-400/50 hover:bg-[#20242d]' : 'hover:border-pink-500/50 hover:bg-[#f4f3ef]'
          }`}
        >
          <Sparkles className="h-3.5 w-3.5 shrink-0 text-pink-400" />
          <span className="truncate text-[11px] font-semibold">Motion</span>
        </button>

        <button
          type="button"
          disabled={isRestricted}
          onClick={() => handleRunQuickAction('theme-remix')}
          className={`flex items-center justify-center gap-1.5 rounded-xl border px-2.5 py-2 text-left transition-colors disabled:opacity-40 ${focusRing} ${borderCol} ${panelBg} ${
            isDark ? 'hover:border-cyan-400/50 hover:bg-[#20242d]' : 'hover:border-cyan-500/50 hover:bg-[#f4f3ef]'
          }`}
        >
          <Palette className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
          <span className="truncate text-[11px] font-semibold">Remix</span>
        </button>
      </section>

      {/* 6. QUIET FOOTER */}
      <footer className={`flex items-center justify-between gap-2 border-t pt-2.5 ${borderCol}`}>
        <div className="flex items-center gap-2">
          <span className={`whitespace-nowrap text-[11px] ${mutedText}`}>Auto-attach</span>
          <button
            type="button"
            role="switch"
            aria-checked={autoAttach}
            aria-label="Auto-attach"
            onClick={toggleAutoAttach}
            className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full p-0.5 transition-colors ${focusRing} ${
              autoAttach ? 'bg-[#2563eb]' : isDark ? 'bg-[#2b2f3a]' : 'bg-[#d4d2ca]'
            }`}
          >
            <span
              className={`flex h-3 w-3 items-center justify-center rounded-full bg-white text-[#2563eb] transition-transform ${
                autoAttach ? 'translate-x-3' : 'translate-x-0'
              }`}
            >
              {autoAttach && <Check className="h-2 w-2" />}
            </span>
          </button>
        </div>

        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Switch theme"
          title="Switch theme"
          className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] ${mutedText} transition-colors hover:text-current ${focusRing}`}
        >
          {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
          <span>{isDark ? 'Light' : 'Dark'}</span>
        </button>
      </footer>
    </section>
  );
};
