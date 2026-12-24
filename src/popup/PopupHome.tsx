import React, { useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Check,
  Copy,
  Layers,
  Loader2,
  PauseCircle,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Terminal,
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
import { copyToClipboardSafe } from '../utils/download';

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
  mcpHealth: McpHealthStatus;
  isSitePaused: boolean;
  onOpenStudio: () => void;
  onOpenBugBot: () => void;
  onOpenLens: () => void;
  onReloadTab: () => void;
  onRetryInspect: () => void;
  onResumeSite: () => void;
}

function getScoreTone(score: number, isDark: boolean): string {
  if (score >= 85) {
    return isDark
      ? 'text-emerald-300 bg-emerald-500/15 border-emerald-500/30'
      : 'text-emerald-700 bg-emerald-50 border-emerald-600/25';
  }
  if (score >= 65) {
    return isDark
      ? 'text-amber-300 bg-amber-500/15 border-amber-500/30'
      : 'text-amber-800 bg-amber-50 border-amber-600/25';
  }
  return isDark
    ? 'text-rose-300 bg-rose-500/15 border-rose-500/30'
    : 'text-rose-700 bg-rose-50 border-rose-600/25';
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
  mcpHealth,
  isSitePaused,
  onOpenStudio,
  onOpenBugBot,
  onOpenLens,
  onReloadTab,
  onRetryInspect,
  onResumeSite,
}) => {
  const [copiedCmd, setCopiedCmd] = useState(false);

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
  const hasBugBotStats = hasCurrentScan && typeof lastScan?.bugBotScore === 'number';
  const bugBotScore = hasBugBotStats
    ? lastScan!.bugBotScore!
    : hasCurrentScan && typeof lastScan?.score === 'number'
      ? lastScan.score
      : null;
  const bugBotOpenCount =
    hasCurrentScan && typeof lastScan?.bugBotOpenCount === 'number'
      ? lastScan.bugBotOpenCount
      : hasCurrentScan && lastScan
        ? lastScan.auditCount
        : null;

  const handleCopyMcpCmd = async () => {
    const ok = await copyToClipboardSafe('npx morph-mcp');
    if (ok) {
      setCopiedCmd(true);
      window.setTimeout(() => setCopiedCmd(false), 1600);
    }
  };

  return (
    <div className="flex flex-col gap-2.5">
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
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium transition ${focusRing} ${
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
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-[10.5px] font-medium transition disabled:opacity-50 ${focusRing} ${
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

      {isSitePaused && !isBlocked && (
        <div
          role="status"
          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-[11px] ${
            isDark
              ? 'border-zinc-500/30 bg-zinc-500/10 text-zinc-200'
              : 'border-zinc-400/35 bg-zinc-100 text-zinc-800'
          }`}
        >
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <PauseCircle className="h-3.5 w-3.5 shrink-0 opacity-80" />
            <span className="truncate">Auto-attach paused on this host</span>
          </span>
          <button
            type="button"
            onClick={onResumeSite}
            className={`shrink-0 rounded-md px-2 py-0.5 text-[10.5px] font-semibold text-[#2563EB] hover:underline ${focusRing}`}
          >
            Resume
          </button>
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

      {/* Hero Primary CTA: Launch Studio */}
      <button
        type="button"
        disabled={primaryAction.disabled}
        onClick={status === 'stale' ? onReloadTab : onOpenStudio}
        className={`group flex w-full items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-left transition active:scale-[0.99] disabled:opacity-45 ${focusRing} ${
          status === 'stale'
            ? 'border-amber-500 bg-amber-600 text-white hover:bg-amber-500'
            : 'border-blue-500 bg-[#2563EB] text-white shadow-[0_6px_18px_rgba(37,99,235,0.28),inset_0_1px_0_rgba(255,255,255,0.2)] hover:bg-[#1D4ED8]'
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15">
            {pendingAction === 'studio' || pendingAction === 'canvas' || pendingAction === 'reload' ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : status === 'stale' ? (
              <RefreshCw className="h-4 w-4" />
            ) : (
              <MorphLogo size={19} variant="mono" title="Morph Studio" />
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[14px] font-semibold leading-tight tracking-tight">
              {status === 'stale'
                ? primaryAction.label
                : pendingAction === 'studio'
                  ? 'Opening Studio…'
                  : 'Launch Studio'}
            </div>
            <div className="mt-0.5 truncate text-[11px] text-white/80">
              {status === 'stale' ? 'Reconnect tab to edit' : 'Visual React Editor & Export'}
            </div>
          </div>
        </div>
        <span className="shrink-0 rounded-full bg-black/20 px-2.5 py-0.5 font-mono text-[9.5px] font-medium whitespace-nowrap">
          {status === 'stale' ? 'R' : 'Alt+M'}
        </span>
      </button>

      {/* Compact 2-Column Secondary Tiles: Bug Bot | Lens */}
      <div className="grid grid-cols-2 gap-2" role="group" aria-label="Secondary Morph tools">
        {/* Bug Bot */}
        <button
          type="button"
          disabled={modeDisabled}
          onClick={onOpenBugBot}
          title={
            bugBotScore !== null
              ? `Quality score ${bugBotScore}/100 with ${bugBotOpenCount ?? 0} open finding(s)`
              : 'Launch standalone Design Bug Bot QA reviewer'
          }
          className={`group flex flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition active:scale-[0.98] disabled:opacity-45 ${focusRing} ${borderCol} ${cardBg} ${
            isDark ? 'hover:border-amber-500/50 hover:bg-[#191C23]' : 'hover:border-amber-500/50 hover:bg-[#FAF9F6]'
          }`}
        >
          <div className="flex w-full items-center justify-between gap-1.5">
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                isDark
                  ? 'border-amber-500/25 bg-amber-500/12 text-amber-400'
                  : 'border-amber-600/20 bg-amber-50 text-amber-600'
              }`}
            >
              {pendingAction === 'bugbot' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Bot className="h-3.5 w-3.5" />
              )}
            </div>
            {bugBotScore !== null ? (
              <span
                className={`inline-flex shrink-0 items-center rounded-full border px-1.5 py-0.5 font-mono text-[9.5px] font-bold leading-none tabular-nums ${getScoreTone(bugBotScore, isDark)}`}
              >
                QA {bugBotScore}
              </span>
            ) : (
              <span className={`font-mono text-[9px] ${mutedText}`}>Alt+B</span>
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[12px] font-semibold leading-tight">Bug Bot</div>
            <div className={`mt-0.5 truncate text-[10px] ${mutedText}`}>
              {bugBotOpenCount !== null
                ? `${bugBotOpenCount} open issue${bugBotOpenCount === 1 ? '' : 's'}`
                : 'Auto QA audit'}
            </div>
          </div>
        </button>

        {/* Lens / System */}
        <button
          type="button"
          disabled={modeDisabled}
          onClick={onOpenLens}
          title="Inspect tokens, DESIGN.md, assets & layout audits"
          className={`group flex flex-col justify-between gap-2 rounded-2xl border p-3 text-left transition active:scale-[0.98] disabled:opacity-45 ${focusRing} ${borderCol} ${cardBg} ${
            isDark ? 'hover:border-emerald-500/45 hover:bg-[#191C23]' : 'hover:border-emerald-500/45 hover:bg-[#FAF9F6]'
          }`}
        >
          <div className="flex w-full items-center justify-between gap-1.5">
            <div
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border ${
                isDark
                  ? 'border-emerald-500/25 bg-emerald-500/12 text-emerald-400'
                  : 'border-emerald-600/20 bg-emerald-50 text-emerald-600'
              }`}
            >
              {pendingAction === 'system' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Layers className="h-3.5 w-3.5" />
              )}
            </div>
            {hasCurrentScan && lastScan && lastScan.paletteHexes.length > 0 && (
              <div className="flex shrink-0 items-center gap-0.5" aria-label="Scanned color swatches">
                {lastScan.paletteHexes.slice(0, 3).map((hex) => (
                  <span
                    key={hex}
                    className={`h-2.5 w-2.5 rounded-[3px] border ${isDark ? 'border-white/15' : 'border-black/10'}`}
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
              </div>
            )}
          </div>
          <div className="min-w-0">
            <div className="truncate text-[12px] font-semibold leading-tight">Lens</div>
            <div className={`mt-0.5 truncate text-[10px] ${mutedText}`}>
              Tokens &amp; DESIGN.md
            </div>
          </div>
        </button>
      </div>

      {/* Compact Scan Summary Strip */}
      {!loading && (hasCurrentScan || feedbackNote || lastScan) && (
        <div
          className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-1.5 text-[10.5px] ${borderCol} ${cardBg}`}
        >
          <p className={`min-w-0 truncate font-mono ${mutedText}`}>
            {feedbackNote ||
              (hasCurrentScan && lastScan
                ? `${lastScan.componentsCount} sections · ${
                    lastScan.contrastTotalCount > 0
                      ? `AA ${lastScan.contrastPassCount}/${lastScan.contrastTotalCount} · `
                      : ''
                  }${scanAge || 'just now'}`
                : lastScan
                  ? `Last scan: ${extractShortHost(lastScan.url)}${
                      typeof lastScan.bugBotScore === 'number' ? ` · QA ${lastScan.bugBotScore}` : ''
                    }`
                  : statusUi.label)}
          </p>
        </div>
      )}

      {/* Single Unified MCP Bridge Bar */}
      <div
        className={`flex items-center justify-between gap-2 rounded-xl border px-2.5 py-1.5 text-[10.5px] ${borderCol} ${
          mcpHealth === 'online'
            ? isDark
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300'
              : 'border-emerald-600/25 bg-emerald-50 text-emerald-800'
            : isDark
              ? 'bg-[#121419] text-[#969EAE]'
              : 'bg-[#ECEBE4]/70 text-[#555B68]'
        }`}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5 truncate font-mono">
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              mcpHealth === 'online'
                ? 'bg-emerald-400'
                : mcpHealth === 'checking'
                  ? 'animate-pulse bg-blue-400'
                  : 'bg-zinc-400'
            }`}
          />
          {mcpHealth === 'online' ? (
            <span className="truncate">MCP connected · localhost:4567</span>
          ) : mcpHealth === 'checking' ? (
            <span className="truncate">Checking MCP bridge…</span>
          ) : (
            <>
              <Terminal className="h-3 w-3 shrink-0 opacity-75" />
              <span className="truncate">MCP off · npx morph-mcp</span>
            </>
          )}
        </span>
        {mcpHealth !== 'online' && (
          <button
            type="button"
            onClick={() => void handleCopyMcpCmd()}
            aria-label="Copy npx morph-mcp command"
            className={`inline-flex shrink-0 items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-medium transition ${focusRing} ${borderCol} ${
              copiedCmd
                ? isDark
                  ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                  : 'border-emerald-600/30 bg-emerald-50 text-emerald-700'
                : isDark
                  ? 'bg-[#191C23] text-[#E4E6EC] hover:bg-[#222631]'
                  : 'bg-white text-[#18181B] hover:bg-[#F5F4F0]'
            }`}
          >
            {copiedCmd ? <Check className="h-2.5 w-2.5" /> : <Copy className="h-2.5 w-2.5" />}
            <span>{copiedCmd ? 'Copied' : 'Copy'}</span>
          </button>
        )}
      </div>
    </div>
  );
};
