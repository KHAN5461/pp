import React from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  Check,
  ChevronUp,
  Copy,
  Download,
  Hand,
  Layers,
  MousePointer2,
  Pause,
  Play,
  Redo2,
  Sparkles,
  Square,
  Undo2,
  X,
} from 'lucide-react';
import { MorphLogo } from '../../components/MorphLogo';
import { classifyEnvironmentHost } from '../../utils/hardening';
import { formatShortcut } from '../../utils/shortcuts';
import { KeycapTooltip } from './ui/KeycapTooltip';

interface StitchToolRailProps {
  theme: 'dark' | 'light';
  activeTool: 'select' | 'move' | 'text' | 'comment';
  canUndo: boolean;
  canRedo: boolean;
  lastUndoLabel?: string;
  lastRedoLabel?: string;
  systemActive?: boolean;
  companionOpen?: boolean;
  activeCount?: number;
  activeCountTitle?: string;
  exportPulse?: boolean;
  mcpConnected?: boolean;
  interactionMode?: 'design' | 'action';
  onToggleInteractionMode?: () => void;
  onSelectTool: (tool: 'select' | 'move' | 'text' | 'comment') => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleCompanion?: () => void;
  onToggleSystem?: () => void;
  onOpenExport: () => void;
  onQuickCopyPrompt?: () => void;
  onCloseStudio?: () => void;
  /** Contextual AI review bar rendered in-place inside the single bottom rail */
  reviewContext?: {
    label: string;
    blinking?: boolean;
    onDecline: () => void;
    onAccept: () => void;
    onToggleBlink?: () => void;
    onDone: () => void;
  } | null;
  /** Contextual multi-select bar rendered in-place inside the single bottom rail */
  multiSelectContext?: {
    count: number;
    onAlignCenter: () => void;
    onTidyGap: () => void;
    onGroup: () => void;
    onDone: () => void;
  } | null;
  /** Contextual embodied agent progress bar while useAgentChoreographer is running */
  agentRunContext?: {
    current: number;
    total: number;
    targetLabel: string;
    paused: boolean;
    onPause: () => void;
    onResume: () => void;
    onStop: () => void;
  } | null;
  /** Contextual autopilot summary bar once the sweep completes */
  agentSummaryContext?: {
    appliedCount: number;
    queuedCount?: number;
    blinking?: boolean;
    onToggleBlink?: () => void;
    onKeepAll: () => void;
    onUndoAll: () => void;
    onExport: () => void;
  } | null;
}

/**
 * Lean 5-item primary rail:
 * 1. Select (V) — click to select, drag to move/nudge (M acts as alias)
 * 2. Ask Morph (/)
 * 3. Lens (Audit | System | Grab)
 * 4. Undo / Redo
 * 5. Export (Mod+E) — quiet neutral at 0 items; Agent Emerald (#10B981) at ≥ 1 queued item
 *
 * Contextual rail morphs appear only when reviewing AI proposals or multi-selecting 2+ elements.
 */
export const StitchToolRail: React.FC<StitchToolRailProps> = React.memo(({
  theme,
  activeTool,
  canUndo,
  canRedo,
  lastUndoLabel,
  lastRedoLabel,
  systemActive = false,
  companionOpen = false,
  activeCount = 0,
  activeCountTitle,
  exportPulse = false,
  mcpConnected = false,
  interactionMode = 'design',
  onToggleInteractionMode,
  onSelectTool,
  onUndo,
  onRedo,
  onToggleCompanion,
  onToggleSystem,
  onOpenExport,
  onQuickCopyPrompt,
  onCloseStudio,
  reviewContext = null,
  multiSelectContext = null,
  agentRunContext = null,
  agentSummaryContext = null,
}) => {
  const isLight = theme === 'light';
  const envInfo = React.useMemo(() => classifyEnvironmentHost(), []);
  const railSurfaceStyle: React.CSSProperties = {
    backgroundColor: isLight ? 'rgba(250, 249, 246, 0.92)' : 'rgba(20, 21, 24, 0.92)',
    opacity: 1,
    isolation: 'isolate',
    backdropFilter: 'blur(14px) saturate(135%)',
    WebkitBackdropFilter: 'blur(14px) saturate(135%)',
    border: isLight ? '1px solid rgba(15, 23, 42, 0.08)' : '1px solid rgba(255, 255, 255, 0.08)',
    boxShadow: isLight
      ? 'inset 0 1px 0 rgba(255, 255, 255, 0.75), 0 0 0 1px rgba(15, 23, 42, 0.06), 0 10px 26px rgba(15, 23, 42, 0.1)'
      : 'inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 0 0 1px rgba(0, 0, 0, 0.36), 0 12px 32px rgba(0, 0, 0, 0.38)',
  };
  const activeCircle = 'morph-pill-active';
  const idleBtn = 'text-ink-muted hover:bg-surface-sc-high hover:text-ink';
  const dividerClass = 'bg-[var(--morph-hairline)]';

  const selectActive = (activeTool === 'select' || activeTool === 'move') && !systemActive;
  const hasQueuedItems = activeCount > 0;

  if (agentRunContext) {
    return (
      <div
        style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
        className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-24px)] -translate-x-1/2 justify-center"
      >
        <div
          role="status"
          aria-live="polite"
          aria-label="Morph AI editing progress"
          style={railSurfaceStyle}
          className="pointer-events-auto morph-enter morph-pill-surface flex w-fit max-w-full items-center gap-1 rounded-[16px] p-1 text-ink"
        >
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] bg-[#10B981]/14 text-[#10B981]">
            <MorphLogo
              size={16}
              variant="mono"
              state={agentRunContext.paused ? 'idle' : 'thinking'}
              title="Morph AI"
            />
          </span>
          <span className="max-w-[260px] truncate px-1.5 text-[12px] font-medium tabular-nums text-ink">
            {agentRunContext.paused ? 'Paused' : 'Editing'} {agentRunContext.current} of{' '}
            {agentRunContext.total}
            {agentRunContext.targetLabel ? (
              <span className="text-ink-muted"> · {agentRunContext.targetLabel}</span>
            ) : null}
          </span>
          <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
          <button
            type="button"
            onClick={agentRunContext.paused ? agentRunContext.onResume : agentRunContext.onPause}
            aria-label={agentRunContext.paused ? 'Resume Morph AI' : 'Pause Morph AI'}
            className="morph-press inline-flex h-8 items-center gap-1 rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            {agentRunContext.paused ? (
              <>
                <Play className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Resume</span>
              </>
            ) : (
              <>
                <Pause className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Pause</span>
              </>
            )}
          </button>
          <button
            type="button"
            onClick={agentRunContext.onStop}
            aria-label="Stop Morph AI"
            className="morph-press inline-flex h-8 items-center gap-1 rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-rose-400"
          >
            <Square className="h-3 w-3 shrink-0" strokeWidth={1.75} />
            <span>Stop</span>
          </button>
        </div>
      </div>
    );
  }

  if (agentSummaryContext) {
    const totalUpdates = agentSummaryContext.appliedCount + (agentSummaryContext.queuedCount ?? 0);
    return (
      <div
        style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
        className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-24px)] -translate-x-1/2 justify-center"
      >
        <div
          role="status"
          aria-live="polite"
          aria-label="Morph AI applied updates summary"
          style={railSurfaceStyle}
          className="pointer-events-auto morph-enter morph-pill-surface flex w-fit max-w-full items-center gap-1 rounded-[16px] p-1 text-ink"
        >
          <span className="inline-flex h-8 items-center gap-1.5 px-2.5 text-[12px] font-medium tabular-nums text-ink">
            <Check className="h-4 w-4 shrink-0 text-[#10B981]" strokeWidth={2.25} />
            <span>
              Applied {totalUpdates} update{totalUpdates === 1 ? '' : 's'}
            </span>
          </span>
          <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
          <button
            type="button"
            onClick={agentSummaryContext.onKeepAll}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink hover:bg-surface-sc-highest"
          >
            Keep all
          </button>
          {agentSummaryContext.onToggleBlink && (
            <button
              type="button"
              onClick={agentSummaryContext.onToggleBlink}
              aria-pressed={Boolean(agentSummaryContext.blinking)}
              title="Toggle original CSS comparison (\)"
              className={`morph-press inline-flex h-8 items-center gap-1 rounded-[12px] px-2.5 text-[12px] font-medium ${
                agentSummaryContext.blinking
                  ? 'bg-[#2563EB]/15 text-[#2563EB]'
                  : 'text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
              }`}
            >
              <span>Blink</span>
              <span className="font-mono text-[11px] opacity-75">(\)</span>
            </button>
          )}
          <button
            type="button"
            onClick={agentSummaryContext.onUndoAll}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            Undo all
          </button>
          <button
            type="button"
            onClick={agentSummaryContext.onExport}
            className="morph-press inline-flex h-8 items-center gap-1.5 rounded-[12px] bg-[#10B981] px-3 text-[12px] font-medium text-white hover:bg-[#059669]"
          >
            <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
            <span>Export</span>
            <span className="font-mono text-[11px] opacity-85">{formatShortcut('Mod+E')}</span>
          </button>
        </div>
      </div>
    );
  }

  if (reviewContext) {
    return (
      <div
        style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
        className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-24px)] -translate-x-1/2 justify-center"
      >
        <div
          role="toolbar"
          aria-label="Review Staged Proposal"
          style={railSurfaceStyle}
          className="pointer-events-auto morph-enter morph-pill-surface flex w-fit max-w-full items-center gap-1 rounded-[16px] p-1 text-ink"
        >
          <span className="max-w-[240px] truncate px-2 text-[11px] font-medium tabular-nums text-ink-muted">
            {reviewContext.label}
          </span>
          <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
          <button
            type="button"
            onClick={reviewContext.onDecline}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={reviewContext.onAccept}
            className="morph-press inline-flex h-8 items-center rounded-[12px] bg-[#10B981] px-3 text-[12px] font-medium text-white hover:bg-[#059669]"
          >
            Accept
          </button>
          {reviewContext.onToggleBlink && (
            <button
              type="button"
              onClick={reviewContext.onToggleBlink}
              aria-pressed={Boolean(reviewContext.blinking)}
              className={`morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium ${
                reviewContext.blinking
                  ? 'bg-[#2563EB]/15 text-[#2563EB]'
                  : 'text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
              }`}
            >
              Blink
            </button>
          )}
          <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
          <button
            type="button"
            onClick={reviewContext.onDone}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  if (multiSelectContext) {
    return (
      <div
        style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
        className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-24px)] -translate-x-1/2 justify-center"
      >
        <div
          role="toolbar"
          aria-label="Multi-selection actions"
          style={railSurfaceStyle}
          className="pointer-events-auto morph-enter morph-pill-surface flex w-fit max-w-full items-center gap-1 rounded-[16px] p-1 text-ink"
        >
          <span className="px-2 text-[11px] font-medium tabular-nums text-ink-muted">
            {multiSelectContext.count} selected
          </span>
          <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
          <button
            type="button"
            onClick={multiSelectContext.onAlignCenter}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink hover:bg-surface-sc-highest"
          >
            Align
          </button>
          <button
            type="button"
            onClick={multiSelectContext.onTidyGap}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink hover:bg-surface-sc-highest"
          >
            Tidy gap
          </button>
          <button
            type="button"
            onClick={multiSelectContext.onGroup}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink hover:bg-surface-sc-highest"
          >
            Group
          </button>
          <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
          <button
            type="button"
            onClick={multiSelectContext.onDone}
            className="morph-press inline-flex h-8 items-center rounded-[12px] bg-[#2563EB] px-3 text-[12px] font-medium text-white hover:opacity-90"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
      className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-16px)] -translate-x-1/2 justify-center"
    >
      <div
        role="toolbar"
        aria-label="Morph Canvas Controls"
        style={railSurfaceStyle}
        className="pointer-events-auto morph-enter morph-pill-surface flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-[16px] p-1 text-ink [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* 1. Select (V) — click selects, drag moves/nudges */}
        <KeycapTooltip label="Select & Move" shortcut="V">
          <button
            type="button"
            onClick={() => {
              if (systemActive && onToggleSystem) onToggleSystem();
              onSelectTool('select');
            }}
            aria-label="Select and move tool [V]"
            aria-pressed={selectActive && interactionMode === 'design'}
            className={`morph-tool-btn flex h-8 shrink-0 items-center gap-1.5 rounded-[12px] px-2.5 text-[12px] font-medium ${
              selectActive && interactionMode === 'design' ? `${activeCircle} morph-tool-pill-spring` : idleBtn
            }`}
          >
            <MousePointer2 className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span className="hidden sm:inline">Select</span>
          </button>
        </KeycapTooltip>

        {/* Design vs. Action Mode toggle (Onlook-inspired) */}
        {onToggleInteractionMode && (
          <KeycapTooltip
            label={interactionMode === 'action' ? 'Action Mode (click through page)' : 'Switch to Action Mode'}
            shortcut={formatShortcut('Shift+A')}
          >
            <button
              type="button"
              onClick={onToggleInteractionMode}
              aria-label={interactionMode === 'action' ? 'Switch to Design mode [Shift+A]' : 'Switch to Action mode [Shift+A]'}
              aria-pressed={interactionMode === 'action'}
              className={`morph-tool-btn flex h-8 shrink-0 items-center gap-1 rounded-[12px] px-2 text-[11px] font-medium whitespace-nowrap ${
                interactionMode === 'action'
                  ? 'bg-amber-500/18 text-amber-400 ring-1 ring-amber-500/35'
                  : idleBtn
              }`}
            >
              <Hand className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span className="hidden sm:inline">{interactionMode === 'action' ? 'Action' : 'Play'}</span>
            </button>
          </KeycapTooltip>
        )}

        {/* 2. Ask Morph (/) */}
        {onToggleCompanion && (
          <KeycapTooltip label={companionOpen ? 'Hide Ask Morph' : 'Ask Morph'} shortcut="/">
            <button
              type="button"
              onClick={onToggleCompanion}
              aria-label="Toggle Ask Morph [/]"
              aria-pressed={companionOpen}
              className={`morph-tool-btn flex h-8 shrink-0 items-center gap-1.5 rounded-[12px] px-2.5 text-[12px] font-medium whitespace-nowrap ${
                companionOpen ? `${activeCircle} morph-tool-pill-spring` : idleBtn
              }`}
            >
              <Sparkles className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span className="hidden sm:inline">Ask Morph</span>
            </button>
          </KeycapTooltip>
        )}

        {/* 3. Lens (Audit | System | Grab) */}
        {onToggleSystem && (
          <KeycapTooltip label={systemActive ? 'Close Lens' : 'Morph Lens (Audit · System · Grab)'} shortcut={formatShortcut('Shift+E')}>
            <button
              type="button"
              onClick={onToggleSystem}
              aria-label="Toggle Morph Lens [Shift+E]"
              aria-pressed={systemActive}
              className={`morph-tool-btn flex h-8 shrink-0 items-center gap-1.5 rounded-[12px] px-2.5 text-[12px] font-medium ${
                systemActive ? `${activeCircle} morph-tool-pill-spring` : idleBtn
              }`}
            >
              <Layers className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span className="hidden sm:inline">Lens</span>
            </button>
          </KeycapTooltip>
        )}

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* 4. Undo / Redo */}
        <div className="flex items-center gap-0.5">
          <KeycapTooltip
            label={lastUndoLabel ? `Undo: ${lastUndoLabel}` : 'Undo'}
            shortcut={formatShortcut('Mod+Z')}
          >
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label={
                lastUndoLabel
                  ? `Undo: ${lastUndoLabel} (${formatShortcut('Mod+Z')})`
                  : `Undo (${formatShortcut('Mod+Z')})`
              }
              className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] disabled:opacity-30 ${idleBtn}`}
            >
              <Undo2 className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </KeycapTooltip>
          <KeycapTooltip
            label={lastRedoLabel ? `Redo: ${lastRedoLabel}` : 'Redo'}
            shortcut={formatShortcut('Mod+Shift+Z')}
          >
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label={
                lastRedoLabel
                  ? `Redo: ${lastRedoLabel} (${formatShortcut('Mod+Shift+Z')})`
                  : `Redo (${formatShortcut('Mod+Shift+Z')})`
              }
              className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] disabled:opacity-30 ${idleBtn}`}
            >
              <Redo2 className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </KeycapTooltip>
        </div>

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* 5. Export — quiet neutral at 0; 1-click Copy Prompt split pill at ≥ 1 queued item */}
        {hasQueuedItems && onQuickCopyPrompt ? (
          <div
            data-morph-export-split="true"
            className={`flex h-8 shrink-0 items-center overflow-hidden rounded-[12px] bg-[#10B981] text-white ${
              exportPulse ? 'morph-export-pulse' : ''
            }`}
          >
            <KeycapTooltip label={activeCountTitle || 'Copy AI Prompt · Paste in Cursor/Claude'}>
              <button
                type="button"
                onClick={onQuickCopyPrompt}
                aria-label={`Copy prompt for ${activeCount} edit${activeCount === 1 ? '' : 's'}`}
                className="morph-tool-btn relative flex h-8 shrink-0 items-center gap-1.5 pl-3 pr-2 text-[12px] font-medium whitespace-nowrap transition-colors hover:bg-[#059669]"
              >
                {mcpConnected && (
                  <span
                    aria-label="MCP bridge connected"
                    title="MCP bridge connected"
                    className="h-2 w-2 shrink-0 rounded-full bg-[#10B981] ring-1 ring-white/85"
                  />
                )}
                <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Copy Prompt</span>
                <span className="rounded-[8px] bg-white/20 px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium tabular-nums">
                  {activeCount}
                </span>
              </button>
            </KeycapTooltip>
            <div className="h-4 w-px shrink-0 bg-white/25" />
            <KeycapTooltip label="Open Export (Prompt / Diff / IDE)" shortcut={formatShortcut('Mod+E')}>
              <button
                type="button"
                onClick={onOpenExport}
                aria-label={`Open full Export modal (${formatShortcut('Mod+E')})`}
                className="morph-tool-btn flex h-8 w-7 shrink-0 items-center justify-center transition-colors hover:bg-[#059669]"
              >
                <ChevronUp className="h-3.5 w-3.5" strokeWidth={2} />
              </button>
            </KeycapTooltip>
          </div>
        ) : (
          <KeycapTooltip label={activeCountTitle || 'Export Prompt & Diff'} shortcut={formatShortcut('Mod+E')}>
            <button
              type="button"
              onClick={onOpenExport}
              aria-label="Export edits [Cmd+E]"
              className={`morph-tool-btn relative flex h-8 shrink-0 items-center gap-1.5 rounded-[12px] px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                hasQueuedItems
                  ? 'bg-[#10B981] text-white hover:bg-[#059669]'
                  : 'bg-surface-sc-high text-ink ring-1 ring-outline-variant/60 hover:bg-surface-sc-highest'
              } ${exportPulse ? 'morph-export-pulse' : ''}`}
            >
              {mcpConnected && (
                <span
                  aria-label="MCP bridge connected"
                  title="MCP bridge connected"
                  className={`h-2 w-2 shrink-0 rounded-full bg-[#10B981] ${
                    hasQueuedItems ? 'ring-1 ring-white/85' : ''
                  }`}
                />
              )}
              <Download className="h-4 w-4 shrink-0" strokeWidth={1.5} />
              <span>Export</span>
              {hasQueuedItems && (
                <span className="rounded-[8px] bg-white/20 px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium tabular-nums">
                  {activeCount}
                </span>
              )}
            </button>
          </KeycapTooltip>
        )}

        <span
          title={`Environment: ${envInfo.label}`}
          aria-label={`Environment ${envInfo.label}`}
          className={`mx-1 hidden h-2 w-2 shrink-0 rounded-full sm:inline-block ${envInfo.dotClass}`}
        />

        {onCloseStudio && (
          <>
            <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />
            <KeycapTooltip label="Close Morph Studio" shortcut="Alt+M">
              <button
                type="button"
                onClick={onCloseStudio}
                aria-label="Close Morph Studio [Alt+M]"
                className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] ${idleBtn}`}
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </KeycapTooltip>
          </>
        )}
      </div>
    </div>
  );
});
