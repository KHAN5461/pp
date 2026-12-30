import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Settings } from 'lucide-react';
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
import { usePrefersReducedMotion } from '../content/hooks/usePrefersReducedMotion';
import { type McpHealthStatus, PopupHome } from './PopupHome';
import { PopupSettings } from './PopupSettings';

const MESSAGE_TIMEOUT_MS = 4500;

type ViewTransitionDoc = Document & {
  startViewTransition?: (
    cbOrOpts: (() => void) | { update: () => void; types?: string[] }
  ) => { finished?: Promise<void> };
};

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
  const prefersReducedMotion = usePrefersReducedMotion();
  const [view, setView] = useState<'home' | 'settings'>('home');
  const [viewDirection, setViewDirection] = useState<'forward' | 'backward'>('forward');
  const [loading, setLoading] = useState(true);
  const [pendingAction, setPendingAction] = useState<PopupActionKind | null>(null);
  const [active, setActive] = useState(false);
  const [tabId, setTabId] = useState<number | undefined>();
  const [pageUrl, setPageUrl] = useState('');
  const [tabLoading, setTabLoading] = useState(false);
  const [tabDiscarded, setTabDiscarded] = useState(false);
  const [activeEditsCount, setActiveEditsCount] = useState(0);
  const [contentConnected, setContentConnected] = useState(true);
  const [hasChromeTabs, setHasChromeTabs] = useState(true);
  const [lastScan, setLastScan] = useState<LastScanSummary | null>(null);
  const [settings, setSettings] = useState<MorphSettings>(DEFAULT_MORPH_SETTINGS);
  const [mcpHealth, setMcpHealth] = useState<McpHealthStatus>('checking');
  const [errorState, setErrorState] = useState<RuntimeErrorClassification | null>(null);
  const [feedbackNote, setFeedbackNote] = useState<string | null>(null);

  const effectiveTheme = useMemo(
    () => resolveEffectiveTheme(settings.theme),
    [settings.theme]
  );

  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.theme = effectiveTheme;
    document.documentElement.style.colorScheme = effectiveTheme;
  }, [effectiveTheme]);

  const toggleView = useCallback(() => {
    const nextView = view === 'home' ? 'settings' : 'home';
    const direction = nextView === 'settings' ? 'forward' : 'backward';
    const apply = () => {
      setViewDirection(direction);
      setView(nextView);
    };
    const vtDoc = typeof document !== 'undefined' ? (document as ViewTransitionDoc) : null;
    if (!prefersReducedMotion && vtDoc?.startViewTransition) {
      try {
        vtDoc.startViewTransition({ update: apply, types: [direction] });
        return;
      } catch {
        // Fallback when options object overload is unsupported
      }
    }
    apply();
  }, [view, prefersReducedMotion]);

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
          editsCount?: number;
          staleReason?: string;
        }>({ type: 'GET_TAB_STATE', tabId: tab.id });

        if (!mountedRef.current) return;
        if (!stateRes.ok) {
          setActive(false);
          setContentConnected(false);
          setActiveEditsCount(0);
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
        setActiveEditsCount(typeof stateRes.data?.editsCount === 'number' ? stateRes.data.editsCount : 0);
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
    async (surface: 'studio' | 'lens', companionCommand?: 'review') => {
      if (!tabId || isBlocked || pendingAction !== null) return;
      setErrorState(null);
      const granted = await ensureOptionalHostPermission(pageUrl);
      if (!granted) {
        setErrorState(classifyRuntimeError('Permission denied for this origin. Allow access to inspect this site.'));
        return;
      }
      setPendingAction(companionCommand === 'review' ? 'review' : surface === 'lens' ? 'system' : surface);

      const res = await sendRuntimeMessageWithTimeout<{ ok?: boolean; active?: boolean; error?: string }>({
        type: 'OPEN_SURFACE',
        tabId,
        surface,
        companionCommand,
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
      flashNote(
        companionCommand === 'review'
          ? 'AI Review opened'
          : surface === 'lens'
            ? 'Lens opened'
            : 'Studio opened'
      );
      onActionTriggered?.();
    },
    [tabId, pageUrl, isBlocked, pendingAction, ensureOptionalHostPermission, flashNote, onActionTriggered]
  );

  const handleTogglePauseHost = useCallback(() => {
    if (!canControlSite || !activeHost) return;
    const nextPaused = !isSitePaused;
    handleUpdateSettings({
      blockedHosts: toggleBlockedHost(settings.blockedHosts, activeHost, nextPaused),
    });
    flashNote(nextPaused ? `Paused on ${activeHost}` : `Resumed on ${activeHost}`);
  }, [activeHost, canControlSite, flashNote, handleUpdateSettings, isSitePaused, settings.blockedHosts]);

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
  const borderCol = isDark ? 'border-[#2A2C34]' : 'border-[#DAD7D0]';
  const focusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-1 ' +
    (isDark ? 'focus-visible:ring-offset-[#141518]' : 'focus-visible:ring-offset-[#F1F0EC]');

  const logoVariant =
    status === 'launching' || status === 'checking' || status === 'loading-tab'
      ? 'wireframe'
      : status === 'restricted' || status === 'stale'
        ? 'mono'
        : 'dual';

  return (
    <section
      data-morph-ignore="true"
      aria-label="Morph Extension Popup"
      data-popup-status={status}
      data-popup-view={view}
      data-theme={effectiveTheme}
      className={`flex w-[320px] max-w-full flex-col gap-3 p-4 font-sans select-none tabular-nums transition-colors ${
        isDark ? 'bg-[#141518] text-[#ECEDF0]' : 'bg-[#F1F0EC] text-[#1A1A1D]'
      }`}
    >
      {/* Unified Header */}
      <header className="flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <div
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
              isDark ? 'bg-[#1C1D22]' : 'bg-[#FAF9F6]'
            }`}
          >
            <MorphLogo size={16} variant={logoVariant} title="Morph" />
          </div>
          <h1 className="truncate text-[13px] font-semibold leading-none tracking-[-0.015em]">
            {view === 'settings' ? 'Settings' : 'Morph'}
          </h1>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {view === 'home' && (
            canControlSite ? (
              <button
                type="button"
                onClick={handleTogglePauseHost}
                aria-pressed={isSitePaused}
                aria-label={
                  isSitePaused
                    ? `Resume Morph on ${pageMeta.hostLabel}`
                    : `Pause Morph on ${pageMeta.hostLabel}`
                }
                title={
                  isSitePaused
                    ? `Paused on ${pageMeta.hostLabel} — click to resume`
                    : `${statusUi.label} on ${pageMeta.hostLabel} — click to pause on this host`
                }
                className={`inline-flex max-w-[144px] items-center gap-1.5 rounded-full px-2.5 py-1.5 font-mono text-[11px] font-medium leading-none transition-all duration-150 active:scale-[0.97] ${focusRing} ${
                  isSitePaused
                    ? isDark
                      ? 'bg-amber-500/15 text-[#FBBF24] hover:bg-amber-500/25'
                      : 'bg-amber-100 text-[#92400E] hover:bg-amber-200'
                    : isDark
                      ? 'bg-[#1C1D22] text-[#B8BFCC] hover:bg-[#25272E]'
                      : 'bg-[#FAF9F6] text-[#383E48] hover:bg-[#E6E4DE]'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                    isSitePaused ? 'bg-amber-400' : statusUi.dotClass
                  }`}
                />
                <span className="truncate" title={pageMeta.hostLabel}>{pageMeta.hostLabel}</span>
              </button>
            ) : (
              <span
                aria-live="polite"
                title={`${statusUi.label} · ${pageMeta.hostLabel}`}
                className={`inline-flex max-w-[136px] items-center gap-1.5 rounded-full px-2.5 py-1.5 font-mono text-[11px] font-medium leading-none ${
                  isDark ? 'bg-[#1C1D22] text-[#969EAF]' : 'bg-[#FAF9F6] text-[#525863]'
                }`}
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusUi.dotClass}`} />
                <span className="truncate" title={pageMeta.hostLabel}>{pageMeta.hostLabel}</span>
              </span>
            )
          )}

          {view === 'settings' && settings.mcpEnabled && (
            <button
              type="button"
              onClick={() => void checkMcpHealth(settings.mcpPort)}
              title={`MCP status on port ${settings.mcpPort} — click to refresh`}
              aria-label={`MCP status: ${mcpHealth}`}
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 font-mono text-[11px] font-medium leading-none transition ${focusRing} ${
                mcpHealth === 'online'
                  ? isDark
                    ? 'border-emerald-500/35 bg-emerald-500/12 text-[#34D399]'
                    : 'border-emerald-600/30 bg-emerald-50 text-[#047857]'
                  : mcpHealth === 'checking'
                    ? isDark
                      ? 'border-blue-500/30 bg-blue-500/10 text-[#60A5FA]'
                      : 'border-blue-600/25 bg-blue-50 text-[#1D4ED8]'
                    : `${borderCol} ${isDark ? 'bg-[#1C1D22] text-[#969EAF]' : 'bg-[#FAF9F6] text-[#525863]'}`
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
            onClick={toggleView}
            aria-label={view === 'home' ? 'Open settings' : 'Back to home'}
            title={view === 'home' ? 'Settings' : 'Back'}
            className={`flex h-8 w-8 items-center justify-center rounded-full transition-all duration-150 active:scale-[0.97] ${focusRing} ${
              view === 'settings'
                ? isDark
                  ? 'bg-[#1E3A8A] text-[#DBEAFE]'
                  : 'bg-[#DBEAFE] text-[#1E3A8A]'
                : isDark
                  ? 'bg-[#1C1D22] text-[#B8BFCC] hover:bg-[#25272E] hover:text-[#ECEDF0]'
                  : 'bg-[#E6E4DE] text-[#383E48] hover:bg-[#DAD7D0] hover:text-[#1A1A1D]'
            }`}
          >
            {view === 'settings' ? (
              <ArrowLeft className="h-4 w-4" strokeWidth={1.75} />
            ) : (
              <Settings className="h-4 w-4" strokeWidth={1.75} />
            )}
          </button>
        </div>
      </header>

      {/* Main View with smooth directional transition */}
      <div
        key={view}
        data-direction={viewDirection}
        className={prefersReducedMotion ? '' : 'morph-view-enter'}
      >
        {view === 'home' ? (
          <PopupHome
            isDark={isDark}
            loading={loading}
            status={status}
            primaryAction={primaryAction}
            pageMeta={pageMeta}
            pendingAction={pendingAction}
            errorState={errorState}
            tabDiscarded={tabDiscarded}
            activeEditsCount={activeEditsCount}
            hasCurrentScan={hasCurrentScan}
            lastScan={lastScan}
            feedbackNote={feedbackNote}
            mcpEnabled={settings.mcpEnabled}
            mcpHealth={mcpHealth}
            mcpPort={settings.mcpPort}
            onOpenStudio={() => void handleOpenSurface('studio')}
            onOpenLens={() => void handleOpenSurface('lens')}
            onOpenAiReview={() => void handleOpenSurface('studio', 'review')}
            onReloadTab={() => void handleReloadTab()}
            onRetryInspect={() => void inspectActiveTab(true)}
          />
        ) : (
          <PopupSettings
            isDark={isDark}
            settings={settings}
            canControlSite={canControlSite}
            mcpHealth={mcpHealth}
            onUpdateSettings={handleUpdateSettings}
            onTestMcpConnection={() => void checkMcpHealth(settings.mcpPort)}
            onClearSiteOverrides={handleClearSiteOverrides}
          />
        )}
      </div>
    </section>
  );
};
