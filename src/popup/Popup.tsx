import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, RefreshCw, Settings } from 'lucide-react';
import { MorphLogo } from '../components/MorphLogo';
import type { ExtensionMessage } from '../types/editor';
import {
  DEFAULT_MORPH_SETTINGS,
  type MorphSettings,
  buildMcpEndpoints,
  extractHostFromUrl,
  isHostBlocked,
  loadMorphSettings,
  resolveEffectiveTheme,
  saveMorphSettings,
  subscribeMorphSettings,
  toggleBlockedHost,
} from '../utils/settingsStore';
import {
  type LastScanSummary,
  type PopupActionKind,
  type RuntimeErrorClassification,
  classifyPageUrl,
  classifyRuntimeError,
  getPrimaryActionMeta,
  getStatusPresentation,
  isScanForCurrentPage,
  resolvePopupStatus,
} from './popupState';
import { type McpHealthStatus, PopupHome } from './PopupHome';
import { PopupSettings } from './PopupSettings';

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
  const [view, setView] = useState<'home' | 'settings'>('home');
  const [loading, setLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<PopupActionKind | null>(null);
  const [active, setActive] = useState(false);
  const [tabId, setTabId] = useState<number | undefined>();
  const [pageUrl, setPageUrl] = useState('');
  const [tabLoading, setTabLoading] = useState(false);
  const [tabDiscarded, setTabDiscarded] = useState(false);
  const [contentConnected, setContentConnected] = useState(true);
  const [hasChromeTabs, setHasChromeTabs] = useState(true);
  const [lastScan, setLastScan] = useState<LastScanSummary | null>(null);
  const [settings, setSettings] = useState<MorphSettings>(DEFAULT_MORPH_SETTINGS);
  const [mcpHealth, setMcpHealth] = useState<McpHealthStatus>('checking');
  const [errorState, setErrorState] = useState<RuntimeErrorClassification | null>(null);
  const [nowTick, setNowTick] = useState(() => Date.now());
  const [feedbackNote, setFeedbackNote] = useState<string | null>(null);

  const effectiveTheme = useMemo(
    () => resolveEffectiveTheme(settings.theme),
    [settings.theme]
  );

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

  const checkMcpHealth = useCallback(async (port: number) => {
    if (!mountedRef.current) return;
    setMcpHealth('checking');
    const { healthUrl } = buildMcpEndpoints(port);
    const res = await sendRuntimeMessageWithTimeout<{ ok?: boolean }>(
      { type: 'CHECK_MCP_HEALTH', endpoint: healthUrl },
      1800
    );
    if (!mountedRef.current) return;
    setMcpHealth(res.ok && res.data?.ok ? 'online' : 'offline');
  }, []);

  const loadStoredMeta = useCallback(async () => {
    const loadedSettings = await loadMorphSettings();
    if (!mountedRef.current) return loadedSettings;
    setSettings(loadedSettings);

    if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
      try {
        const stored = await chrome.storage.local.get(['morph_last_scan']);
        if (!mountedRef.current) return loadedSettings;
        if (stored.morph_last_scan && typeof stored.morph_last_scan === 'object') {
          setLastScan(stored.morph_last_scan as LastScanSummary);
        }
      } catch {
        // Ignore storage read errors in restricted contexts
      }
    }
    return loadedSettings;
  }, []);

  const inspectActiveTab = useCallback(
    async (showSpinner = false) => {
      if (showSpinner && mountedRef.current) setLoading(true);
      setErrorState(null);

      try {
        const loadedSettings = await loadStoredMeta();
        if (loadedSettings.mcpEnabled) {
          void checkMcpHealth(loadedSettings.mcpPort);
        } else {
          setMcpHealth('offline');
        }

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
    },
    [checkMcpHealth, loadStoredMeta]
  );

  useEffect(() => {
    void inspectActiveTab(true);
  }, [inspectActiveTab]);

  // Live sync settings + scan summary via chrome.storage.onChanged
  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (mountedRef.current) setNowTick(Date.now());
    }, 15000);

    const unsubSettings = subscribeMorphSettings((next, prev) => {
      if (!mountedRef.current) return;
      setSettings(next);
      if (!next.mcpEnabled) {
        setMcpHealth('offline');
      } else if (next.mcpPort !== prev.mcpPort || (!prev.mcpEnabled && next.mcpEnabled)) {
        void checkMcpHealth(next.mcpPort);
      }
    });

    const onStorageChanged = (
      changes: Record<string, chrome.storage.StorageChange>,
      area: string
    ) => {
      if (area !== 'local' || !mountedRef.current) return;
      if (changes.morph_last_scan?.newValue && typeof changes.morph_last_scan.newValue === 'object') {
        setLastScan(changes.morph_last_scan.newValue as LastScanSummary);
        setFeedbackNote(null);
      }
    };

    const hasStorageEvents =
      typeof chrome !== 'undefined' && Boolean(chrome.storage?.onChanged?.addListener);
    if (hasStorageEvents) {
      chrome.storage.onChanged.addListener(onStorageChanged);
    }

    return () => {
      window.clearInterval(intervalId);
      unsubSettings();
      if (hasStorageEvents) {
        chrome.storage.onChanged.removeListener(onStorageChanged);
      }
    };
  }, [checkMcpHealth]);

  // Watch tab load completion to recover cleanly from reload/navigation
  useEffect(() => {
    if (typeof chrome === 'undefined' || !chrome.tabs?.onUpdated?.addListener || !tabId) {
      return;
    }

    const onUpdated = (
      updatedId: number,
      changeInfo: chrome.tabs.TabChangeInfo,
      tab: chrome.tabs.Tab
    ) => {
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
    return () => chrome.tabs.onUpdated.removeListener(onUpdated);
  }, [tabId, inspectActiveTab]);

  const pageMeta = useMemo(
    () => classifyPageUrl(pageUrl, hasChromeTabs),
    [pageUrl, hasChromeTabs]
  );

  const activeHost = useMemo(() => extractHostFromUrl(pageUrl), [pageUrl]);
  const isSitePaused = useMemo(
    () => Boolean(activeHost) && isHostBlocked(activeHost, settings.blockedHosts),
    [activeHost, settings.blockedHosts]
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
  const canControlSite = !isBlocked && Boolean(activeHost);

  const handleUpdateSettings = useCallback((patch: Partial<MorphSettings>) => {
    setSettings((prev) => ({ ...prev, ...patch }));
    void saveMorphSettings(patch);
  }, []);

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

  const ensureOptionalHostPermission = useCallback(async (url: string): Promise<boolean> => {
    try {
      const parsed = new URL(url);
      if (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1') {
        return true;
      }
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return true;
      const originPattern = `${parsed.origin}/*`;
      if (typeof chrome === 'undefined' || !chrome.permissions?.contains || !chrome.permissions?.request) {
        return true;
      }
      const already = await chrome.permissions.contains({ origins: [originPattern] });
      if (already) return true;
      return await chrome.permissions.request({ origins: [originPattern] });
    } catch {
      return true;
    }
  }, []);

  const handleOpenSurface = useCallback(
    async (surface: 'studio' | 'lens') => {
      if (!tabId || isBlocked || pendingAction !== null) return;
      setErrorState(null);
      const granted = await ensureOptionalHostPermission(pageUrl);
      if (!granted) {
        setErrorState(classifyRuntimeError('Permission denied for this origin. Allow access to inspect this site.'));
        return;
      }
      setPendingAction(surface === 'lens' ? 'system' : surface);

      const res = await sendRuntimeMessageWithTimeout<{ ok?: boolean; active?: boolean; error?: string }>({
        type: 'OPEN_SURFACE',
        tabId,
        surface,
      });

      if (!mountedRef.current) return;
      setPendingAction(null);

      if (!res.ok || res.data?.ok === false) {
        setErrorState(
          classifyRuntimeError(res.error || res.data?.error || `Could not open ${surface}`)
        );
        return;
      }

      setActive(true);
      flashNote(surface === 'lens' ? 'Lens opened' : 'Studio opened');
      onActionTriggered?.();
    },
    [tabId, pageUrl, isBlocked, pendingAction, ensureOptionalHostPermission, flashNote, onActionTriggered]
  );

  const handleClearSiteOverrides = useCallback(() => {
    if (!tabId) return;
    void sendRuntimeMessageWithTimeout({ type: 'CLEAR_SITE_OVERRIDES', tabId });
  }, [tabId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key.toLowerCase() === 'r' && status === 'stale' && pendingAction === null && view === 'home') {
        e.preventDefault();
        void handleReloadTab();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [status, pendingAction, view, handleReloadTab]);

  const isDark = effectiveTheme === 'dark';
  const borderCol = isDark ? 'border-[#252833]' : 'border-[#E0DED6]';
  const mutedText = isDark ? 'text-[#969EAE]' : 'text-[#5C6270]';
  const focusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-1 ' +
    (isDark ? 'focus-visible:ring-offset-[#0D0E12]' : 'focus-visible:ring-offset-[#F5F4F0]');

  const logoVariant =
    status === 'launching' || status === 'checking' || status === 'loading-tab'
      ? 'wireframe'
      : status === 'restricted' || status === 'stale'
        ? 'mono'
        : 'dual';

  return (
    <section
      aria-label="Morph Extension Popup"
      data-popup-status={status}
      data-popup-view={view}
      className={`flex w-[340px] max-w-full flex-col gap-3 p-3.5 font-sans select-none tabular-nums transition-colors ${
        isDark ? 'bg-[#0D0E12] text-[#F4F3EF]' : 'bg-[#F5F4F0] text-[#14161B]'
      }`}
    >
      {/* Unified Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${borderCol} ${
              isDark ? 'bg-[#14161B]' : 'bg-white'
            }`}
          >
            <MorphLogo size={16} variant={logoVariant} title="Morph" />
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            <h1 className="text-[13.5px] font-semibold leading-none tracking-[-0.015em]">
              {view === 'settings' ? 'Settings' : 'Morph'}
            </h1>
            {view === 'home' && (
              <span
                className={`max-w-[116px] truncate rounded-md border px-1.5 py-0.5 font-mono text-[9.5px] font-medium leading-none ${borderCol} ${
                  isDark ? 'bg-[#14161B] text-[#B7BDC9]' : 'bg-white text-[#4A505E]'
                }`}
                title={pageMeta.hostLabel}
              >
                {pageMeta.hostLabel}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {view === 'settings' && settings.mcpEnabled && (
            <button
              type="button"
              onClick={() => void checkMcpHealth(settings.mcpPort)}
              title={`MCP status on port ${settings.mcpPort} — click to refresh`}
              aria-label={`MCP status: ${mcpHealth}`}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 font-mono text-[9.5px] font-medium leading-none transition ${focusRing} ${
                mcpHealth === 'online'
                  ? isDark
                    ? 'border-emerald-500/35 bg-emerald-500/12 text-emerald-300'
                    : 'border-emerald-600/30 bg-emerald-50 text-emerald-700'
                  : mcpHealth === 'checking'
                    ? isDark
                      ? 'border-blue-500/30 bg-blue-500/10 text-blue-300'
                      : 'border-blue-600/25 bg-blue-50 text-blue-700'
                    : `${borderCol} ${isDark ? 'bg-[#14161B] text-[#969EAE]' : 'bg-white text-[#646A78]'}`
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  mcpHealth === 'online'
                    ? 'bg-emerald-400'
                    : mcpHealth === 'checking'
                      ? 'animate-pulse bg-blue-400'
                      : 'bg-zinc-400'
                }`}
              />
              <span>{mcpHealth === 'online' ? 'MCP' : mcpHealth === 'checking' ? '…' : 'Off'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setView((v) => (v === 'home' ? 'settings' : 'home'))}
            aria-label={view === 'home' ? 'Open settings' : 'Back to home'}
            title={view === 'home' ? 'Settings' : 'Back'}
            className={`flex h-7 w-7 items-center justify-center rounded-lg border transition ${focusRing} ${borderCol} ${
              view === 'settings'
                ? isDark
                  ? 'bg-[#222631] text-white'
                  : 'bg-[#18181B] text-white'
                : isDark
                  ? 'bg-[#14161B] text-[#A2AAB9] hover:text-white'
                  : 'bg-white text-[#525866] hover:text-[#14161B]'
            }`}
          >
            {view === 'settings' ? (
              <ArrowLeft className="h-3.5 w-3.5" />
            ) : (
              <Settings className="h-3.5 w-3.5" />
            )}
          </button>
        </div>
      </header>

      {/* Main View */}
      {view === 'home' ? (
        <PopupHome
          isDark={isDark}
          loading={loading}
          status={status}
          statusUi={statusUi}
          primaryAction={primaryAction}
          pageMeta={pageMeta}
          pendingAction={pendingAction}
          errorState={errorState}
          tabDiscarded={tabDiscarded}
          hasCurrentScan={hasCurrentScan}
          lastScan={lastScan}
          nowTick={nowTick}
          feedbackNote={feedbackNote}
          mcpEnabled={settings.mcpEnabled}
          mcpHealth={mcpHealth}
          mcpPort={settings.mcpPort}
          isSitePaused={isSitePaused}
          onOpenStudio={() => void handleOpenSurface('studio')}
          onOpenLens={() => void handleOpenSurface('lens')}
          onReloadTab={() => void handleReloadTab()}
          onRetryInspect={() => void inspectActiveTab(true)}
          onResumeSite={() => {
            if (!activeHost) return;
            handleUpdateSettings({
              blockedHosts: toggleBlockedHost(settings.blockedHosts, activeHost, false),
            });
          }}
        />
      ) : (
        <PopupSettings
          isDark={isDark}
          settings={settings}
          activeHost={activeHost}
          canControlSite={canControlSite}
          mcpHealth={mcpHealth}
          onUpdateSettings={handleUpdateSettings}
          onTestMcpConnection={() => void checkMcpHealth(settings.mcpPort)}
          onClearSiteOverrides={handleClearSiteOverrides}
        />
      )}

      {/* Quiet Footer */}
      {view === 'home' && (
        <footer className={`flex items-center justify-between gap-2 border-t pt-2 text-[10.5px] ${borderCol} ${mutedText}`}>
          <span className="inline-flex items-center gap-1.5" aria-live="polite">
            <span className={`h-1.5 w-1.5 rounded-full ${statusUi.dotClass}`} />
            <span>{statusUi.label}</span>
            {settings.autoAttach && !isSitePaused && !isBlocked && (
              <span className="opacity-65">· Auto</span>
            )}
          </span>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={pendingAction !== null}
              onClick={() => void inspectActiveTab(true)}
              aria-label="Refresh connection state"
              title="Re-check tab and MCP status"
              className={`inline-flex h-5 w-5 items-center justify-center rounded transition hover:text-current disabled:opacity-40 ${focusRing}`}
            >
              <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </footer>
      )}
    </section>
  );
};
