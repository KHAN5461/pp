import React from 'react';
import {
  AlertTriangle,
  Layers,
  Loader2,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { MorphLogo } from '../components/MorphLogo';
import type {
  LastScanSummary,
  PageUrlClassification,
  PopupActionKind,
  PopupStatus,
  PrimaryActionMeta,
  RuntimeErrorClassification,
} from './popupState';

export type McpHealthStatus = 'checking' | 'online' | 'offline';

interface PopupHomeProps {
  isDark: boolean;
  loading: boolean;
  status: PopupStatus;
  primaryAction: PrimaryActionMeta;
  pageMeta: PageUrlClassification;
  pendingAction: PopupActionKind | null;
  errorState: RuntimeErrorClassification | null;
  tabDiscarded: boolean;
  activeEditsCount: number;
  hasCurrentScan: boolean;
  lastScan: LastScanSummary | null;
  feedbackNote: string | null;
  mcpEnabled: boolean;
  mcpHealth: McpHealthStatus;
  mcpPort: number;
  onOpenStudio: () => void;
  onOpenLens: () => void;
  onOpenAiReview: () => void;
  onReloadTab: () => void;
  onRetryInspect: () => void;
}

export const PopupHome: React.FC<PopupHomeProps> = ({
  isDark,
  loading,
  status,
  primaryAction,
  pageMeta,
  pendingAction,
  errorState,
  tabDiscarded,
  activeEditsCount,
  hasCurrentScan,
  lastScan,
  feedbackNote,
  mcpEnabled,
  mcpHealth,
  mcpPort,
  onOpenStudio,
  onOpenLens,
  onOpenAiReview,
  onReloadTab,
  onRetryInspect,
}) => {
  const isBlocked = status === 'restricted' || status === 'preview';
  const isBusy = pendingAction !== null || status === 'checking' || status === 'loading-tab';
  const modeDisabled = isBlocked || isBusy || status === 'stale';
  const borderCol = isDark ? 'border-[#2A2C34]' : 'border-[#DAD7D0]';
  const tileBg = isDark
    ? 'bg-[#1C1D22] hover:bg-[#25272E]'
    : 'bg-[#FAF9F6] hover:bg-[#E6E4DE]';
  const mutedText = isDark ? 'text-[#969EAF]' : 'text-[#525863]';
  const focusRing =
    'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2563EB] focus-visible:ring-offset-1 ' +
    (isDark ? 'focus-visible:ring-offset-[#141518]' : 'focus-visible:ring-offset-[#F1F0EC]');

  const studioTitle =
    status === 'stale'
      ? primaryAction.label
      : pendingAction === 'studio'
        ? 'Opening Studio…'
        : activeEditsCount > 0
          ? `Resume Studio · ${activeEditsCount} edit${activeEditsCount === 1 ? '' : 's'}`
          : 'Open Studio';

  const studioSubtitle =
    status === 'stale'
      ? 'Reconnect tab to edit'
      : activeEditsCount > 0
        ? 'Pick up your live edits'
        : 'Edit & refine live UI visually';

  const showMcpChip = !loading && mcpEnabled && mcpHealth === 'online';

  return (
    <div className="flex flex-col gap-2.5">
      {/* Conditional Recovery / Restricted Banners */}
      {(status === 'stale' || status === 'error') && (
        <div
          role="alert"
          className={`flex items-start justify-between gap-2 rounded-2xl border px-3 py-2 text-[11px] leading-snug ${
            status === 'stale'
              ? isDark
                ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                : 'border-amber-600/35 bg-amber-50 text-amber-900'
              : isDark
                ? 'border-rose-500/35 bg-rose-500/10 text-rose-200'
                : 'border-rose-600/30 bg-rose-50 text-rose-900'
          }`}
        >
          <div className="flex min-w-0 items-start gap-2">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 opacity-90" strokeWidth={1.75} />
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
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition ${focusRing} ${
                  isDark
                    ? 'border-rose-400/35 bg-rose-500/15 text-rose-100 hover:bg-rose-500/25'
                    : 'border-rose-600/30 bg-[#FAF9F6] text-rose-800 hover:bg-rose-100'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                Retry
              </button>
            )}
            {(status === 'stale' || errorState?.canReloadTab) && (
              <button
                type="button"
                disabled={pendingAction === 'reload'}
                onClick={onReloadTab}
                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium transition disabled:opacity-50 ${focusRing} ${
                  isDark
                    ? 'border-amber-400/35 bg-amber-500/20 text-amber-100 hover:bg-amber-500/30'
                    : 'border-amber-600/35 bg-[#FAF9F6] text-amber-900 hover:bg-amber-100'
                }`}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${pendingAction === 'reload' ? 'animate-spin' : ''}`}
                  strokeWidth={1.75}
                />
                Reload
              </button>
            )}
          </div>
        </div>
      )}

      {status === 'restricted' && pageMeta.reason && (
        <div
          role="status"
          className={`flex items-start gap-2 rounded-2xl border px-3 py-2 text-[11px] leading-snug ${borderCol} ${
            isDark ? 'bg-[#1C1D22]' : 'bg-[#FAF9F6]'
          } ${mutedText}`}
        >
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span>{pageMeta.reason}</span>
        </div>
      )}

      {/* Primary Hero Card: Open / Resume Studio */}
      <button
        type="button"
        disabled={primaryAction.disabled}
        onClick={status === 'stale' ? onReloadTab : onOpenStudio}
        className={`group flex w-full items-center justify-between gap-3 rounded-[16px] px-4 py-3.5 text-left transition-all duration-150 [transition-timing-function:cubic-bezier(0.2,0,0,1)] active:scale-[0.98] disabled:opacity-45 ${focusRing} ${
          status === 'stale'
            ? 'bg-[#B45309] text-white hover:bg-[#92400E]'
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
            <div className="truncate text-[13px] font-semibold leading-tight tracking-tight">
              {studioTitle}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-white/90">
              {studioSubtitle}
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-black/20 px-2 py-0.5 font-mono text-[11px] font-medium whitespace-nowrap">
          {status === 'stale' ? 'R' : 'Alt+M'}
        </span>
      </button>

      {/* 2-Column Tonal Tile Grid: Morph Lens + AI Review */}
      <div className="grid grid-cols-2 gap-2.5">
        {/* Left Tile: Morph Lens */}
        <button
          type="button"
          disabled={modeDisabled}
          onClick={onOpenLens}
          title="Inspect tokens, design.md & assets (Alt+L)"
          className={`flex min-h-[124px] flex-col rounded-[16px] border p-3 text-left transition-all duration-150 [transition-timing-function:cubic-bezier(0.2,0,0,1)] hover:-translate-y-[1px] active:scale-[0.97] disabled:opacity-45 ${borderCol} ${focusRing} ${tileBg}`}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                isDark ? 'bg-emerald-500/15 text-[#34D399]' : 'bg-emerald-100 text-[#047857]'
              }`}
            >
              {pendingAction === 'system' ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <Layers className="h-4 w-4" strokeWidth={1.75} />
              )}
            </div>
            <span
              className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none ${
                isDark ? 'bg-[#25272E] text-[#B8BFCC]' : 'bg-[#F1F0EC] text-[#383E48]'
              }`}
            >
              Alt+L
            </span>
          </div>

          <div className="mt-3 min-w-0">
            <div className="truncate text-[12px] font-semibold leading-tight">Morph Lens</div>
            <div className={`mt-1 line-clamp-2 text-[11px] leading-snug ${mutedText}`}>
              Audit contrast &amp; extract DESIGN.md
            </div>
          </div>

          {hasCurrentScan && lastScan && lastScan.paletteHexes.length > 0 && (
            <div className="mt-auto flex items-center gap-1 pt-2.5" aria-label="Scanned color palette">
              {lastScan.paletteHexes.slice(0, 4).map((hex) => (
                <span
                  key={hex}
                  className="h-3 w-3 rounded-full ring-1 ring-inset ring-black/15"
                  style={{ backgroundColor: hex }}
                  title={hex}
                />
              ))}
            </div>
          )}
        </button>

        {/* Right Tile: AI Review */}
        <button
          type="button"
          disabled={modeDisabled}
          onClick={onOpenAiReview}
          title="Open Studio with @review focused in Companion"
          className={`flex min-h-[124px] flex-col rounded-[16px] border p-3 text-left transition-all duration-150 [transition-timing-function:cubic-bezier(0.2,0,0,1)] hover:-translate-y-[1px] active:scale-[0.97] disabled:opacity-45 ${borderCol} ${focusRing} ${tileBg}`}
        >
          <div className="flex w-full items-center justify-between gap-2">
            <div
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                isDark ? 'bg-[#2563EB]/18 text-[#60A5FA]' : 'bg-[#2563EB]/12 text-[#1D4ED8]'
              }`}
            >
              {pendingAction === 'review' ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.75} />
              ) : (
                <Sparkles className="h-4 w-4" strokeWidth={1.75} />
              )}
            </div>
            <span
              className={`rounded-full px-1.5 py-0.5 font-mono text-[11px] leading-none ${
                isDark ? 'bg-[#25272E] text-[#B8BFCC]' : 'bg-[#F1F0EC] text-[#383E48]'
              }`}
            >
              @review
            </span>
          </div>

          <div className="mt-3 min-w-0">
            <div className="truncate text-[12px] font-semibold leading-tight">AI Review</div>
            <div className={`mt-1 line-clamp-2 text-[11px] leading-snug ${mutedText}`}>
              Top 3 UI &amp; a11y fixes for this tab
            </div>
          </div>
        </button>
      </div>

      {/* Quiet opt-in MCP online chip or transient feedback */}
      {(showMcpChip || feedbackNote) && (
        <div className="flex items-center justify-between gap-2 px-1">
          {showMcpChip ? (
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-mono text-[11px] leading-none ${
                isDark
                  ? 'bg-emerald-500/12 text-emerald-300'
                  : 'bg-emerald-100/80 text-emerald-800'
              }`}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              <span>MCP · :{mcpPort}</span>
            </span>
          ) : (
            <span />
          )}
          {feedbackNote && (
            <span className={`truncate text-[11px] ${mutedText}`}>{feedbackNote}</span>
          )}
        </div>
      )}
    </div>
  );
};
