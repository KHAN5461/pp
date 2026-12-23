import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  Pipette,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import { MorphLogo } from '../components/MorphLogo';
import type { ExtensionMessage, QuickActionKind } from '../types/editor';
import {
  type LastScanSummary,
  type PopupActionKind,
  type RuntimeErrorClassification,
  classifyPageUrl,
  classifyRuntimeError,
  extractShortHost,
  formatRelativeAge,
  getPrimaryActionMeta,
  getStatusPresentation,
  isScanForCurrentPage,
  resolvePopupStatus,
} from './popupState';

const MESSAGE_TIMEOUT_MS = 4500;

interface SendMessageResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
}

function sendRuntimeMessageWithTimeout<T>(
  message: ExtensionMessage,
  timeoutMs = MESSAGE_TIMEOUT_MS
): Promise<SendMessageResult<T>> {
  return new Promise((resolve) => {
    if (typeof chrome === 'undefined' || !chrome.runtime?.sendMessage) {
      resolve({ ok: false, error: 'Extension runtime unavailable' });
      return;
    }

    let settled = false;
    const timer = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      resolve({ ok: false, error: 'Request timed out — worker did not respond' });
    }, timeoutMs);

    try {
      chrome.runtime.sendMessage(message, (res?: T) => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        const lastErr = chrome.runtime?.lastError?.message;
        if (lastErr) {
          resolve({ ok: false, error: lastErr });
          return;
        }
        resolve({ ok: true, data: res });
      });
    } catch (err) {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to message extension runtime',
      });
    }
  });
}

export const Popup: React.FC<{ onActionTriggered?: () => void }> = ({ onActionTriggered }) => {
  const mountedRef = useRef(true);
  const [loading, setLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<PopupActionKind | null>(null);
  const [active, setActive] = useState(false);
  const [tabId, setTabId] = useState<number | undefined>();
  const [pageUrl, setPageUrl] = useState('');
  const [tabLoading, setTabLoading] = useState(false);
  const [tabDiscarded, setTabDiscarded] = useState(false);
  const [contentConnected, setContentConnected] = useState<boolean>(true);
  const [hasChromeTabs, setHasChromeTabs] = useState(true);
  const [lastScan, setLastScan] = useState<LastScanSummary | null>(null);
  const [autoAttach, setAutoAttach] = useState(true);
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [errorState, setErrorState] = useState<RuntimeErrorClassification | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [feedbackNote, setFeedbackNote] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const flashNote = useCallback((msg: string) => {
    if (!mountedRef.current) return;
    setFeedbackNote(msg);
    window.setTimeout(() => {
      if (mountedRef.current) setFeedbackNote((prev) => (prev === msg ? null : prev));
    }, 2200);
  }, []);

  const loadStoredMeta = useCallback(async () => {
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) return;
    try {
      const stored = await chrome.storage.local.get([
        'morph_auto_attach',
        'morph_studio_theme',
        'morph_last_scan',
      ]);
      if (!mountedRef.current) return;
      if (typeof stored.morph_auto_attach === 'boolean') setAutoAttach(stored.morph_auto_attach);
      if (stored.morph_studio_theme === 'light' || stored.morph_studio_theme === 'dark') {
        setTheme(stored.morph_studio_theme);
      }
      if (stored.morph_last_scan && typeof stored.morph_last_scan === 'object') {
        setLastScan(stored.morph_last_scan as LastScanSummary);
      }
    } catch {
      // Ignore storage read errors in restricted contexts
    }
  }, []);

  const inspectActiveTab = useCallback(async (showSpinner = false) => {
    if (showSpinner && mountedRef.current) setLoading(true);
    setErrorState(null);

    try {
      await loadStoredMeta();
      const canQueryTabs = typeof chrome !== 'undefined' && Boolean(chrome.tabs?.query);
      if (!mountedRef.current) return;
      setHasChromeTabs(canQueryTabs);

      if (!canQueryTabs) {
        setActive(false);
        return;
      }

      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!mountedRef.current) return;
      if (!tab?.id) {
        setTabId(undefined);
        setPageUrl('');
        setActive(false);
        return;
      }

      setTabId(tab.id);
      setPageUrl(tab.url || '');
      setTabLoading(tab.status === 'loading');
      setTabDiscarded(Boolean(tab.discarded));

      const pageCheck = classifyPageUrl(tab.url || '', true);
      if (pageCheck.kind === 'restricted') {
        setActive(false);
        return;
      }

      const stateRes = await sendRuntimeMessageWithTimeout<{
        active?: boolean;
        discarded?: boolean;
        loading?: boolean;
        connected?: boolean;
        staleReason?: string;
      }>({ type: 'GET_TAB_STATE', tabId: tab.id });

      if (!mountedRef.current) return;
      if (!stateRes.ok) {
        setActive(false);
        setContentConnected(false);
        setErrorState(classifyRuntimeError(stateRes.error || 'Could not check tab state'));
        return;
      }

      const isActive = Boolean(stateRes.data?.active);
      const isDiscarded = Boolean(stateRes.data?.discarded);
      const isLoading = Boolean(stateRes.data?.loading);
      let isConnected = stateRes.data?.connected !== false;

      // Single quiet auto-retry ping to absorb transient worker wake-ups before flagging stale
      if (isActive && !isDiscarded && !isLoading && !isConnected) {
        await new Promise((r) => window.setTimeout(r, 180));
        if (!mountedRef.current) return;
        const retryPing = await sendRuntimeMessageWithTimeout<{
          ok?: boolean;
          connected?: boolean;
          error?: string;
        }>({ type: 'PING_CONTENT', tabId: tab.id }, 1500);
        if (!mountedRef.current) return;
        isConnected = Boolean(retryPing.ok && retryPing.data?.connected !== false);
        if (!isConnected) {
          setErrorState(
            classifyRuntimeError(
              retryPing.data?.error ||
                stateRes.data?.staleReason ||
                'Receiving end does not exist'
            )
          );
        }
      }

      setActive(isActive);
      setContentConnected(isConnected);
      if (typeof stateRes.data?.discarded === 'boolean') {
        setTabDiscarded(stateRes.data.discarded);
      }
      if (typeof stateRes.data?.loading === 'boolean') {
        setTabLoading(stateRes.data.loading);
      }
    } catch (err) {
      if (!mountedRef.current) return;
      setErrorState(
        classifyRuntimeError(err instanceof Error ? err.message : 'Could not inspect active tab')
      );
    } finally {
      if (mountedRef.current) setLoading(false);
    }
  }, [loadStoredMeta]);

  useEffect(() => {
    void inspectActiveTab(true);
  }, [inspectActiveTab]);

  // Listen to storage changes instead of 1s aggressive polling
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (mountedRef.current) setNowTick(Date.now());
    }, 15000);

    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string
    ) => {
      if (area !== 'local' || !mountedRef.current) return;
      if (changes.morph_last_scan?.newValue && typeof changes.morph_last_scan.newValue === 'object') {
        setLastScan(changes.morph_last_scan.newValue as LastScanSummary);
        setFeedbackNote(null);
      }
      if (typeof changes.morph_auto_attach?.newValue === 'boolean') {
        setAutoAttach(changes.morph_auto_attach.newValue);
      }
      if (changes.morph_studio_theme?.newValue === 'light' || changes.morph_studio_theme?.newValue === 'dark') {
        setTheme(changes.morph_studio_theme.newValue);
      }
    };

    const hasStorageEvents =
      typeof chrome !== 'undefined' && Boolean(chrome.storage?.onChanged?.addListener);
    if (hasStorageEvents) {
      chrome.storage.onChanged.addListener(onStorageChanged);
    }

    return () => {
      window.clearInterval(intervalId);
      if (hasStorageEvents) {
        chrome.storage.onChanged.removeListener(onStorageChanged);
      }
    };
  }, []);

  // Watch tab completion updates so loading-tab / reload transitions self-recover
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs?.onUpdated?.addListener || !tabId) {
      return;
    }

    const onUpdated = (updatedId: number, changeInfo: chrome.tabs.TabChangeInfo, tab: chrome.tabs.Tab) => {
      if (updatedId !== tabId || !mountedRef.current) return;
      if (changeInfo.url) setPageUrl(changeInfo.url);
      if (changeInfo.status === 'loading') {
        setTabLoading(true);
      } else if (changeInfo.status === 'complete') {
        setTabLoading(false);
        setTabDiscarded(Boolean(tab.discarded));
        setPendingAction((prev) => (prev === 'reload' ? null : prev));
        setErrorState(null);
        void inspectActiveTab(false);
      }
    };

    chrome.tabs.onUpdated.addListener(onUpdated);
    return () => {
      chrome.tabs.onUpdated.removeListener(onUpdated);
    };
  }, [tabId, inspectActiveTab]);

  const pageMeta = useMemo(
    () => classifyPageUrl(pageUrl, hasChromeTabs),
    [pageUrl, hasChromeTabs]
  );

  const status = useMemo(
    () =>
      resolvePopupStatus({
        loading,
        pageKind: pageMeta.kind,
        tabLoading,
        tabDiscarded,
        connected: contentConnected,
        pendingAction,
        active,
        errorStatus: errorState?.status ?? null,
      }),
    [loading, pageMeta.kind, tabLoading, tabDiscarded, contentConnected, pendingAction, active, errorState]
  );

  const statusUi = useMemo(() => getStatusPresentation(status), [status]);
  const hasCurrentScan = useMemo(() => isScanForCurrentPage(lastScan, pageUrl), [lastScan, pageUrl]);
  const primaryAction = useMemo(
    () => getPrimaryActionMeta(status, pendingAction, hasCurrentScan),
    [status, pendingAction, hasCurrentScan]
  );

  const isBlocked = status === 'restricted' || status === 'preview';
  const isBusy = pendingAction !== null || status === 'checking' || status === 'loading-tab';

  const handleReloadTab = useCallback(async () => {
    if (!tabId || typeof chrome === 'undefined' || !chrome.tabs?.reload) {
      void inspectActiveTab(true);
      return;
    }
    setPendingAction('reload');
    setErrorState(null);
    setTabLoading(true);
    setTabDiscarded(false);
    try {
      await chrome.tabs.reload(tabId);
      // Fallback clear in case onUpdated never fires (e.g. cached reload)
      window.setTimeout(() => {
        if (mountedRef.current) {
          setPendingAction((prev) => (prev === 'reload' ? null : prev));
          setTabLoading(false);
          void inspectActiveTab(false);
        }
      }, 2800);
    } catch (err) {
      if (!mountedRef.current) return;
      setPendingAction(null);
      setTabLoading(false);
      setErrorState(
        classifyRuntimeError(err instanceof Error ? err.message : 'Failed to reload tab')
      );
    }
  }, [tabId, inspectActiveTab]);

  const handleRunQuickAction = useCallback(
    async (quickAction: QuickActionKind, actionKey: PopupActionKind) => {
      if (!tabId || isBlocked || pendingAction !== null) return;
      if (status === 'stale' && actionKey === 'scan') {
        void handleReloadTab();
        return;
      }

      setErrorState(null);
      setPendingAction(actionKey);

      const res = await sendRuntimeMessageWithTimeout<{ ok?: boolean; error?: string }>({
        type: 'RUN_QUICK_ACTION',
        tabId,
        quickAction,
        theme,
      });

      if (!mountedRef.current) return;
      setPendingAction(null);

      if (!res.ok) {
        setErrorState(classifyRuntimeError(res.error || 'Failed to reach Morph on this page'));
        return;
      }
      if (res.data && res.data.ok === false) {
        setErrorState(classifyRuntimeError(res.data.error || 'Action failed to run on this page'));
        return;
      }

      setActive(true);
      flashNote(actionKey === 'grab' ? 'Element picker active' : 'Scan started on page');
      onActionTriggered?.();
    },
    [tabId, isBlocked, pendingAction, status, theme, handleReloadTab, flashNote, onActionTriggered]
  );

  const handleOpenStudio = useCallback(async () => {
    if (!tabId || isBlocked || pendingAction !== null) return;
    setErrorState(null);
    setPendingAction('studio');

    const res = await sendRuntimeMessageWithTimeout<{ ok?: boolean; error?: string }>({
      type: 'SET_STUDIO_MODE',
      tabId,
      mode: 'design',
      theme,
    });

    if (!mountedRef.current) return;
    setPendingAction(null);

    if (!res.ok) {
      setErrorState(classifyRuntimeError(res.error || 'Failed to launch Studio'));
      return;
    }
    if (res.data && res.data.ok === false) {
      setErrorState(classifyRuntimeError(res.data.error || 'Studio failed to attach'));
      return;
    }

    setActive(true);
    flashNote('Studio opened on page');
    onActionTriggered?.();
  }, [tabId, isBlocked, pendingAction, theme, flashNote, onActionTriggered]);

  const handleToggleLens = useCallback(async () => {
    if (!tabId || isBlocked || pendingAction !== null) return;
    setErrorState(null);
    setPendingAction('toggle');

    const res = await sendRuntimeMessageWithTimeout<{ active?: boolean; error?: string }>({
      type: 'TOGGLE_EDITOR',
      tabId,
    });

    if (!mountedRef.current) return;
    setPendingAction(null);

    if (!res.ok) {
      setErrorState(classifyRuntimeError(res.error || 'Failed to toggle Lens'));
      return;
    }
    if (res.data?.error) {
      setActive(Boolean(res.data.active));
      setErrorState(classifyRuntimeError(res.data.error));
      return;
    }

    const nextActive = Boolean(res.data?.active);
    setActive(nextActive);
    flashNote(nextActive ? 'Lens attached' : 'Lens hidden');
  }, [tabId, isBlocked, pendingAction, flashNote]);

  const toggleAutoAttach = () => {
    const next = !autoAttach;
    setAutoAttach(next);
    try {
      if (typeof chrome !== 'undefined') chrome.storage?.local?.set({ morph_auto_attach: next });
    } catch {
      // Ignore storage error
    }
  };

  const toggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    try {
      if (typeof chrome !== 'undefined') chrome.storage?.local?.set({ morph_studio_theme: next });
    } catch {
      // Ignore storage error
    }
    if (tabId && active && !isBlocked) {
      void sendRuntimeMessageWithTimeout({
        type: 'SET_STUDIO_MODE',
        tabId,
        mode: 'design',
        action: 'theme',
        theme: next,
      });
    }
  };

  // Keyboard shortcut: R to reload when stale
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'r' && status === 'stale' && !isBusy) {
        e.preventDefault();
        void handleReloadTab();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, isBusy, handleReloadTab]);

  const isDark = theme === 'dark';
  const focusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-1 ' +
    (isDark ? 'focus-visible:ring-offset-[#0E0F12]' : 'focus-visible:ring-offset-[#F4F3EF]');
  const borderCol = isDark ? 'border-[#262933]' : 'border-[#DFDDD5]';
  const panelBg = isDark ? 'bg-[#16181D]' : 'bg-white';
  const mutedText = isDark ? 'text-[#969EAE]' : 'text-[#5A606E]';
  const logoVariant =
    status === 'launching' || status === 'checking' || status === 'loading-tab'
      ? 'wireframe'
      : status === 'restricted' || status === 'stale'
      ? 'mono'
      : 'dual';

  const scanAge = lastScan ? formatRelativeAge(lastScan.scannedAt, nowTick) : '';
  const contrastLabel =
    hasCurrentScan && lastScan && lastScan.contrastTotalCount > 0
      ? `${lastScan.contrastPassCount}/${lastScan.contrastTotalCount} AA`
      : null;

  return (
    <section
      aria-label="Morph Extension Popup"
      data-popup-status={status}
      className={`w-[328px] max-w-full p-4 flex flex-col gap-3 font-sans select-none tabular-nums transition-colors ${
        isDark ? 'bg-[#0E0F12] text-[#F4F3EF]' : 'bg-[#F4F3EF] text-[#14161B]'
      }`}
    >
      {/* HEADER */}
      <header className="flex items-center justify-between gap-2.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${borderCol} ${
              isDark ? 'bg-[#16181D]' : 'bg-white'
            }`}
          >
            <MorphLogo size={18} variant={logoVariant} title="Morph" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className="truncate text-[14px] font-semibold leading-tight tracking-[-0.015em]">
                Morph
              </h1>
              <span
                aria-live="polite"
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-medium leading-none ${
                  isDark
                    ? `${statusUi.bgClassDark} ${statusUi.textClassDark}`
                    : `${statusUi.bgClassLight} ${statusUi.textClassLight}`
                }`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${statusUi.dotClass}`} />
                {statusUi.label}
              </span>
            </div>
            <p className={`truncate text-[11px] leading-tight mt-0.5 ${mutedText}`}>
              Visual React Lens & Studio
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={isBlocked || isBusy || status === 'stale'}
          onClick={handleToggleLens}
          title={active ? 'Hide Lens overlay on this tab' : 'Show Lens overlay on this tab'}
          aria-label={active ? 'Turn Lens off' : 'Turn Lens on'}
          className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors disabled:opacity-40 ${focusRing} ${borderCol} ${
            active
              ? isDark
                ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300 hover:bg-emerald-500/20'
                : 'border-emerald-600/30 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
              : `${mutedText} hover:text-current`
          }`}
        >
          {pendingAction === 'toggle' ? (
            <Loader2 className="h-3 w-3 animate-spin" />
          ) : active ? (
            <Eye className="h-3 w-3" />
          ) : (
            <EyeOff className="h-3 w-3" />
          )}
          <span>{active ? 'Hide' : 'Show'}</span>
        </button>
      </header>

      {/* STATE RECOVERY BANNER (STALE / ERROR / RESTRICTED / PREVIEW) */}
      {(status === 'stale' || status === 'error') && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-2.5 rounded-xl border px-3 py-2.5 text-[11px] leading-snug ${
            status === 'stale'
              ? isDark
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                : 'border-amber-500/40 bg-amber-50 text-amber-900'
              : isDark
              ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
              : 'border-rose-500/35 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex min-w-0 items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-90" />
            <span className="min-w-0">
              {errorState?.message ||
                (tabDiscarded
                  ? 'This tab went to sleep in Chrome. Reload to reconnect Morph.'
                  : 'Tab needs a quick reload to reconnect Morph.')}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {status === 'error' && errorState?.canRetry && (
              <button
                type="button"
                onClick={() => void inspectActiveTab(true)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium transition ${focusRing} ${
                  isDark
                    ? 'border-rose-400/35 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25'
                    : 'border-rose-600/30 bg-white text-rose-800 hover:bg-rose-100'
                }`}
              >
                <RotateCcw className="h-3 w-3" />
                Retry
              </button>
            )}
            {(status === 'stale' || errorState?.canReloadTab) && (
              <button
                type="button"
                disabled={pendingAction === 'reload'}
                onClick={() => void handleReloadTab()}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 font-medium transition disabled:opacity-50 ${focusRing} ${
                  isDark
                    ? 'border-amber-400/35 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                    : 'border-amber-600/35 bg-white text-amber-900 hover:bg-amber-100'
                }`}
              >
                <RefreshCw className={`h-3 w-3 ${pendingAction === 'reload' ? 'animate-spin' : ''}`} />
                Reload
              </button>
            )}
          </div>
        </div>
      )}

      {status === 'restricted' && pageMeta.reason && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-snug ${borderCol} ${panelBg} ${mutedText}`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{pageMeta.reason}</span>
        </div>
      )}

      {/* PAGE CONTEXT & FRESH SCAN SUMMARY */}
      <article className={`flex flex-col gap-2.5 rounded-xl border ${borderCol} ${panelBg} p-3`}>
        {loading ? (
          <div className="space-y-2 animate-pulse" aria-label="Checking active tab">
            <div className={`h-3.5 w-2/3 rounded ${isDark ? 'bg-[#262933]' : 'bg-[#e6e4dc]'}`} />
            <div className={`h-2.5 w-1/2 rounded ${isDark ? 'bg-[#262933]' : 'bg-[#e6e4dc]'}`} />
            <div className={`mt-2 h-3 w-4/5 rounded ${isDark ? 'bg-[#262933]' : 'bg-[#e6e4dc]'}`} />
          </div>
        ) : (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="truncate text-[12.5px] font-semibold leading-snug">
                  {pageMeta.hostLabel}
                </p>
                <p className={`truncate font-mono text-[10.5px] ${mutedText}`}>
                  {pageMeta.pathLabel}
                </p>
              </div>
              {hasCurrentScan && lastScan && lastScan.paletteHexes.length > 0 && (
                <div className="flex shrink-0 items-center gap-1 pt-0.5" aria-label="Scanned palette preview">
                  {lastScan.paletteHexes.slice(0, 4).map((hex) => (
                    <span
                      key={hex}
                      className="h-3 w-3 rounded-[4px] border border-white/15"
                      style={{ backgroundColor: hex }}
                      title={hex}
                    />
                  ))}
                </div>
              )}
            </div>

            <div className={`flex items-center justify-between gap-2 border-t pt-2 font-mono text-[10.5px] ${borderCol} ${mutedText}`}>
              {feedbackNote ? (
                <span className={isDark ? 'text-emerald-300' : 'text-emerald-700'}>
                  {feedbackNote}
                </span>
              ) : hasCurrentScan && lastScan ? (
                <span className="truncate">
                  {typeof lastScan.score === 'number' ? (
                    <strong className={isDark ? 'text-[#F4F3EF]' : 'text-[#14161B]'}>
                      {lastScan.score}/100
                    </strong>
                  ) : null}
                  {typeof lastScan.score === 'number' ? ' · ' : ''}
                  {lastScan.componentsCount} sections · {lastScan.auditCount} issue
                  {lastScan.auditCount === 1 ? '' : 's'}
                  {contrastLabel ? ` · ${contrastLabel}` : ''}
                </span>
              ) : status === 'loading-tab' ? (
                <span>Waiting for page load to finish…</span>
              ) : status === 'stale' ? (
                <span>Connection paused on this tab</span>
              ) : status === 'restricted' ? (
                <span>Inspection disabled on this URL</span>
              ) : status === 'preview' ? (
                <span>Standalone preview mode</span>
              ) : lastScan ? (
                <span className="truncate">
                  No scan here · last {extractShortHost(lastScan.url)}
                </span>
              ) : (
                <span>Ready to scan live page</span>
              )}

              {hasCurrentScan && scanAge && !feedbackNote && (
                <span className="shrink-0 opacity-75">{scanAge}</span>
              )}
            </div>

            {pageMeta.kind === 'file' && !errorState && (
              <p className={`text-[10px] leading-snug ${mutedText}`}>{pageMeta.reason}</p>
            )}
          </>
        )}
      </article>

      {/* ACTIONS: 1 PRIMARY + 2 SECONDARY */}
      <div className="flex flex-col gap-2">
        <button
          type="button"
          disabled={primaryAction.disabled}
          onClick={() =>
            status === 'stale'
              ? void handleReloadTab()
              : void handleRunQuickAction('page-audit', 'scan')
          }
          className={`flex w-full items-center justify-between rounded-xl border px-3.5 py-2.5 text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.16)] transition active:scale-[0.99] disabled:opacity-45 ${focusRing} ${
            status === 'stale'
              ? 'border-amber-500 bg-amber-600 hover:bg-amber-500'
              : 'border-blue-500 bg-[#2563EB] hover:bg-blue-500'
          }`}
        >
          <span className="inline-flex items-center gap-2 text-[13px] font-semibold whitespace-nowrap">
            {primaryAction.busy ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : status === 'stale' ? (
              <RefreshCw className="h-4 w-4" />
            ) : (
              <MorphLogo size={16} variant="mono" title="Morph" />
            )}
            <span>{primaryAction.label}</span>
          </span>
          <span className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[10px]">
            {primaryAction.shortcut}
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={isBlocked || isBusy || status === 'stale'}
            onClick={() => void handleRunQuickAction('grab-component', 'grab')}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[12px] font-medium transition disabled:opacity-40 ${focusRing} ${borderCol} ${panelBg} ${
              isDark
                ? 'hover:border-blue-500/55 hover:bg-[#1C1F26]'
                : 'hover:border-blue-500/55 hover:bg-[#FAF9F6]'
            }`}
          >
            {pendingAction === 'grab' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400" />
            ) : (
              <Pipette className="h-3.5 w-3.5 text-blue-500" />
            )}
            <span>{pendingAction === 'grab' ? 'Picking…' : 'Grab Element'}</span>
          </button>

          <button
            type="button"
            disabled={isBlocked || isBusy || status === 'stale'}
            onClick={() => void handleOpenStudio()}
            className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-[12px] font-medium transition disabled:opacity-40 ${focusRing} ${borderCol} ${panelBg} ${
              isDark
                ? 'hover:border-emerald-500/55 hover:bg-[#1C1F26]'
                : 'hover:border-emerald-500/55 hover:bg-[#FAF9F6]'
            }`}
          >
            {pendingAction === 'studio' ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-400" />
            ) : (
              <SlidersHorizontal className="h-3.5 w-3.5 text-emerald-500" />
            )}
            <span>{pendingAction === 'studio' ? 'Opening…' : 'Open Studio'}</span>
          </button>
        </div>
      </div>

      {/* QUIET FOOTER */}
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
              autoAttach ? 'bg-[#2563EB]' : isDark ? 'bg-[#262933]' : 'bg-[#D4D2CA]'
            }`}
          >
            <span
              className={`flex h-3 w-3 items-center justify-center rounded-full bg-white text-[#2563EB] transition-transform ${
                autoAttach ? 'translate-x-3' : 'translate-x-0'
              }`}
            >
              {autoAttach && <Check className="h-2 w-2" />}
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => void inspectActiveTab(true)}
            aria-label="Refresh connection state"
            title="Re-check tab connection"
            className={`inline-flex h-6 w-6 items-center justify-center rounded-md ${mutedText} transition-colors hover:text-current disabled:opacity-40 ${focusRing}`}
          >
            <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            aria-label="Switch theme"
            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] ${mutedText} transition-colors hover:text-current ${focusRing}`}
          >
            {isDark ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            <span>{isDark ? 'Light' : 'Dark'}</span>
          </button>
        </div>
      </footer>
    </section>
  );
};
