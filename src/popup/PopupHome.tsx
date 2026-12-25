import React from 'react';
import {
  AlertTriangle,
  Layers,
  Loader2,
  PauseCircle,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import { MorphLogo } from '../components/MorphLogo';
import type {
  LastScanSummary,
  PageUrlClassification,
  PopupActionKind,
  PopupStatus,
  PrimaryActionMeta,
  RuntimeErrorClassification,
  StatusPresentation,
} from './popupState';
import { extractShortHost, formatRelativeAge } from './popupState';

export type McpHealthStatus = 'checking' | 'online' | 'offline';

interface PopupHomeProps {
  isDark: boolean;
  loading: boolean;
  status: PopupStatus;
  statusUi: StatusPresentation;
  primaryAction: PrimaryActionMeta;
  pageMeta: PageUrlClassification;
  pendingAction: PopupActionKind | null;
  errorState: RuntimeErrorClassification | null;
  tabDiscarded: boolean;
  hasCurrentScan: boolean;
  lastScan: LastScanSummary | null;
  nowTick: number;
  feedbackNote: string | null;
  mcpEnabled: boolean;
  mcpHealth: McpHealthStatus;
  mcpPort: number;
  isSitePaused: boolean;
  onOpenStudio: () => void;
  onOpenLens: () => void;
  onReloadTab: () => void;
  onRetryInspect: () => void;
  onResumeSite: () => void;
}

export const PopupHome: React.FC<PopupHomeProps> = ({
  isDark,
  loading,
  status,
  statusUi,
  primaryAction,
  pageMeta,
  pendingAction,
  errorState,
  tabDiscarded,
  hasCurrentScan,
  lastScan,
  nowTick,
  feedbackNote,
  mcpEnabled,
  mcpHealth,
  mcpPort,
  isSitePaused,
  onOpenStudio,
  onOpenLens,
  onReloadTab,
  onRetryInspect,
  onResumeSite,
}) => {
  const isBlocked = status === 'restricted' || status === 'preview';
  const isBusy = pendingAction !== null || status === 'checking' || status === 'loading-tab';
  const modeDisabled = isBlocked || isBusy || status === 'stale';
  const borderCol = isDark ? 'border-[#252833]' : 'border-[#E0DED6]';
  const cardBg = isDark ? 'bg-[#14161B]' : 'bg-white';
  const mutedText = isDark ? 'text-[#969EAE]' : 'text-[#5C6270]';
  const focusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-1 ' +
    (isDark ? 'focus-visible:ring-offset-[#0D0E12]' : 'focus-visible:ring-offset-[#F5F4F0]');

  const scanAge = lastScan ? formatRelativeAge(lastScan.scannedAt, nowTick) : '';

  return (
    <div className="flex flex-col gap-3">
      {/* Recovery / State Banners */}
      {(status === 'stale' || status === 'error') && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] leading-snug ${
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
                  ? 'This tab went to sleep. Reload to reconnect Morph.'
                  : 'Reload this tab to reconnect Morph.')}
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {status === 'error' && errorState?.canRetry && (
              <button
                type="button"
                onClick={onRetryInspect}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition ${focusRing} ${
                  isDark
                    ? 'border-rose-400/35 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25'
                    : 'border-rose-600/30 bg-white text-rose-800 hover:bg-rose-100'
                }`}
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Retry
              </button>
            )}
            {(status === 'stale' || errorState?.canReloadTab) && (
              <button
                type="button"
                disabled={pendingAction === 'reload'}
                onClick={onReloadTab}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[11px] font-medium transition disabled:opacity-50 ${focusRing} ${
                  isDark
                    ? 'border-amber-400/35 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                    : 'border-amber-600/35 bg-white text-amber-900 hover:bg-amber-100'
                }`}
              >
                <RefreshCw className={`h-2.5 w-2.5 ${pendingAction === 'reload' ? 'animate-spin' : ''}`} />
                Reload
              </button>
            )}
          </div>
        </div>
      )}

      {status === 'restricted' && pageMeta.reason && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-[11px] leading-snug ${borderCol} ${cardBg} ${mutedText}`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{pageMeta.reason}</span>
        </div>
      )}

      {/* Primary CTA: Open Studio */}
      <button
        type="button"
        disabled={primaryAction.disabled}
        onClick={status === 'stale' ? onReloadTab : onOpenStudio}
        className={`group flex w-full items-center justify-between gap-3 rounded-[16px] px-4 py-3.5 text-left transition-all duration-150 [transition-timing-function:cubic-bezier(0.2,0,0,1)] active:scale-[0.97] disabled:opacity-45 ${focusRing} ${
          status === 'stale'
            ? 'bg-amber-600 text-white hover:bg-amber-500'
            : 'bg-[#2563EB] text-white shadow-[0_6px_18px_rgba(37,99,235,0.28)] hover:bg-[#1D4ED8]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/15">
            {pendingAction === 'studio' || pendingAction === 'canvas' || pendingAction === 'reload' ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" strokeWidth={1.75} />
            ) : status === 'stale' ? (
              <RefreshCw className="h-[18px] w-[18px]" strokeWidth={1.75} />
            ) : (
              <MorphLogo size={18} variant="mono" title="Morph Studio" />
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold leading-tight tracking-tight">
              {status === 'stale'
                ? primaryAction.label
                : pendingAction === 'studio'
                  ? 'Opening Studio…'
                  : 'Open Studio'}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-white/85">
              {status === 'stale' ? 'Reconnect tab to edit' : 'Visual React Editor'}
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-black/20 px-2.5 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap">
          {status === 'stale' ? 'R' : 'Alt+M'}
        </span>
      </button>

      {/* Secondary Card: Morph Lens (Borderless M3 Tonal Card) */}
      <button
        type="button"
        disabled={modeDisabled}
        onClick={onOpenLens}
        title="Inspect tokens, DESIGN.md, assets & layout audits"
        className={`group flex w-full items-center justify-between gap-3 rounded-[16px] px-4 py-3 text-left transition-all duration-150 [transition-timing-function:cubic-bezier(0.2,0,0,1)] active:scale-[0.97] disabled:opacity-45 ${focusRing} ${
          isDark
            ? 'bg-[#17181E] hover:bg-[#1E2028]'
            : 'bg-[#FFFFFF] hover:bg-[#EFEFF3]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${
              isDark
                ? 'bg-emerald-500/15 text-emerald-400'
                : 'bg-emerald-100 text-emerald-700'
            }`}
          >
            {pendingAction === 'system' ? (
              <Loader2 className="h-[18px] w-[18px] animate-spin" strokeWidth={1.75} />
            ) : (
              <Layers className="h-[18px] w-[18px]" strokeWidth={1.75} />
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[13px] font-semibold leading-tight">Morph Lens</div>
            <div className={`mt-0.5 truncate text-[11px] ${mutedText}`}>
              Tokens, DESIGN.md, Assets &amp; Audit
            </div>
          </div>
        </div>
        {hasCurrentScan && lastScan && lastScan.paletteHexes.length > 0 && (
          <div className="flex shrink-0 items-center gap-1" aria-label="Scanned color swatches">
            {lastScan.paletteHexes.slice(0, 3).map((hex) => (
              <span
                key={hex}
                className="h-4 w-4 rounded-full ring-1 ring-inset ring-black/15"
                style={{ backgroundColor: hex }}
                title={hex}
              />
            ))}
          </div>
        )}
      </button>

      {/* Single quiet borderless metadata / pause line (only when relevant) */}
      {!loading && isSitePaused && !isBlocked ? (
        <div className={`flex items-center justify-between gap-2 px-1 text-[11px] ${mutedText}`}>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <PauseCircle className="h-3 w-3 shrink-0" />
            <span className="truncate">Paused on this host</span>
          </span>
          <button
            type="button"
            onClick={onResumeSite}
            className={`shrink-0 font-semibold text-[#2563EB] hover:underline ${focusRing}`}
          >
            Resume
          </button>
        </div>
      ) : !loading && (feedbackNote || hasCurrentScan || lastScan || (mcpEnabled && mcpHealth === 'online')) ? (
        <p className={`truncate px-1 font-mono text-[11px] ${mutedText}`}>
          {feedbackNote ||
            (mcpEnabled && mcpHealth === 'online'
              ? `MCP connected · localhost:${mcpPort}`
              : hasCurrentScan && lastScan
                ? `${lastScan.componentsCount} sections · ${
                    lastScan.contrastTotalCount > 0
                      ? `AA ${lastScan.contrastPassCount}/${lastScan.contrastTotalCount} · `
                      : ''
                  }${scanAge || 'just now'}`
                : lastScan
                  ? `Last scan: ${extractShortHost(lastScan.url)}`
                  : statusUi.label)}
        </p>
      ) : null}
    </div>
  );
};
