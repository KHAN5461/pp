import React, { useLayoutEffect, useRef } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  Check,
  ChevronUp,
  Copy,
  Download,
  Hand,
  Layers,
  Loader2,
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
import { useCanvasUiState } from '../hooks/useCanvasUiState';
import type {
  ParallelAgentJob,
  ParallelQueueSummary,
} from '../hooks/useParallelAgentQueue';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { KeycapTooltip } from './ui/KeycapTooltip';
import {
  SmartExportSplitButton,
  type SmartExportActionId,
} from './SmartExportSplitButton';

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
  ideName?: string;
  directPatchCount?: number;
  aiPlanCount?: number;
  wcagIssues?: number;
  mobileOverflows?: number;
  snapshotArmed?: boolean;
  onSmartExportAction?: (action: SmartExportActionId) => void;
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
  /** Non-blocking parallel agent queue status chip ("N working · M to review") */
  parallelQueue?: {
    jobs: ParallelAgentJob[];
    summary: ParallelQueueSummary;
    onPreview: (job: ParallelAgentJob | null) => void;
    onAccept: (jobId: string) => void;
    onDiscard: (jobId: string) => void;
  } | null;
}

type RailMode = 'primary' | 'agentRun' | 'agentSummary' | 'review' | 'multiSelect';

/**
 * Lean 5-item primary rail:
 * 1. Select (V) — click to select, drag to move/nudge (M acts as alias)
 * 2. Ask Morph (/)
 * 3. Lens (Audit | System | Grab)
 * 4. Undo / Redo
 * 5. Export (Mod+E) — quiet neutral at 0 items; Agent Emerald at ≥ 1 queued item
 *
 * Contextual rail morphs smoothly across 5 modes inside one persistent .morph-pill-surface shell.
 */
export const StitchToolRail: React.FC<StitchToolRailProps> = React.memo(({
  theme: _theme,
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
  ideName = 'IDE',
  directPatchCount,
  aiPlanCount,
  wcagIssues,
  mobileOverflows,
  snapshotArmed,
  onSmartExportAction,
  onCloseStudio,
  reviewContext = null,
  multiSelectContext = null,
  agentRunContext = null,
  agentSummaryContext = null,
  parallelQueue = null,
}) => {
  const { activePopover, setActivePopover } = useCanvasUiState();
  const queuePopoverOpen = activePopover === 'parallel-queue';
  const envInfo = React.useMemo(() => classifyEnvironmentHost(), []);
  const reducedMotion = usePrefersReducedMotion();
  const shellRef = useRef<HTMLDivElement | null>(null);
  const prevWidthRef = useRef<number | null>(null);
  const animRef = useRef<Animation | null>(null);

  const modeKey: RailMode = agentRunContext
    ? 'agentRun'
    : agentSummaryContext
      ? 'agentSummary'
      : reviewContext
        ? 'review'
        : multiSelectContext
          ? 'multiSelect'
          : 'primary';

  const prevModeRef = useRef<RailMode>(modeKey);

  useLayoutEffect(() => {
    const el = shellRef.current;
    if (!el) return;
    const nextWidth = el.getBoundingClientRect().width;
    const prevWidth = prevWidthRef.current;
    const modeChanged = prevModeRef.current !== modeKey;
    prevWidthRef.current = nextWidth;
    prevModeRef.current = modeKey;

    if (
      !modeChanged ||
      reducedMotion ||
      prevWidth === null ||
      Math.abs(nextWidth - prevWidth) < 4 ||
      typeof el.animate !== 'function'
    ) {
      return;
    }

    animRef.current?.cancel();
    animRef.current = el.animate(
      [
        { width: `${prevWidth}px`, transform: 'scale(0.985)' },
        { width: `${nextWidth}px`, transform: 'scale(1)' },
      ],
      {
        duration: 240,
        easing: 'cubic-bezier(0.2, 0, 0, 1)',
      }
    );
    return () => {
      animRef.current?.cancel();
      animRef.current = null;
    };
  }, [modeKey, reducedMotion]);

  const activeToolBtn = 'bg-[#2563EB] text-white shadow-sm';
  const activeCircle = 'morph-pill-active';
  const idleBtn = 'text-ink-muted hover:bg-surface-sc-high hover:text-ink';
  const dividerClass = 'bg-[var(--morph-hairline)]';

  const selectActive = (activeTool === 'select' || activeTool === 'move') && !systemActive;
  const hasQueuedItems = activeCount > 0;

  let role: 'toolbar' | 'status' = 'toolbar';
  let ariaLabel = 'Morph Canvas Controls';
  let content: React.ReactNode;

  if (agentRunContext) {
    role = 'status';
    ariaLabel = 'Morph AI editing progress';
    content = (
      <>
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] bg-[#10B981]/14 text-[var(--morph-emerald-fg)]">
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
      </>
    );
  } else if (agentSummaryContext) {
    const totalUpdates = agentSummaryContext.appliedCount + (agentSummaryContext.queuedCount ?? 0);
    role = 'status';
    ariaLabel = 'Morph AI applied updates summary';
    content = (
      <>
        <span className="inline-flex h-8 items-center gap-1.5 px-2.5 text-[12px] font-medium tabular-nums text-ink">
          <Check className="h-4 w-4 shrink-0 text-[var(--morph-emerald-fg)]" strokeWidth={2.25} />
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
                ? 'bg-[#2563EB]/15 text-[var(--morph-pill-active-fg)]'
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
          className="morph-press inline-flex h-8 items-center gap-1.5 rounded-[12px] bg-[var(--morph-emerald-btn)] px-3 text-[12px] font-medium text-white hover:bg-[var(--morph-emerald-btn-hover)]"
        >
          <Download className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span>Export</span>
          <span className="font-mono text-[11px] opacity-85">{formatShortcut('Mod+E')}</span>
        </button>
      </>
    );
  } else if (reviewContext) {
    ariaLabel = 'Review Staged Proposal';
    content = (
      <>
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
          className="morph-press inline-flex h-8 items-center rounded-[12px] bg-[var(--morph-emerald-btn)] px-3 text-[12px] font-medium text-white hover:bg-[var(--morph-emerald-btn-hover)]"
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
                ? 'bg-[#2563EB]/15 text-[var(--morph-pill-active-fg)]'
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
      </>
    );
  } else if (multiSelectContext) {
    ariaLabel = 'Multi-selection actions';
    content = (
      <>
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
      </>
    );
  } else {
    content = (
      <>
        {/* Zone 1: Left 32×32 icon tools (Select, Play, Ask Morph) */}
        <div className="flex items-center gap-0.5">
          <KeycapTooltip label="Select & Move" shortcut="V">
            <button
              type="button"
              onClick={() => {
                if (systemActive && onToggleSystem) onToggleSystem();
                onSelectTool('select');
              }}
              aria-label="Select and move tool [V]"
              aria-pressed={selectActive && interactionMode === 'design'}
              className={`morph-tool-btn morph-press flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${
                selectActive && interactionMode === 'design' ? `${activeToolBtn} morph-tool-pill-spring` : idleBtn
              }`}
            >
              <MousePointer2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            </button>
          </KeycapTooltip>

          {onToggleInteractionMode && (
            <KeycapTooltip
              label={interactionMode === 'action' ? 'Play Mode active (click through page)' : 'Play Mode (interact with page)'}
              shortcut={formatShortcut('Shift+A')}
            >
              <button
                type="button"
                onClick={onToggleInteractionMode}
                aria-label={interactionMode === 'action' ? 'Switch to Design mode [Shift+A]' : 'Switch to Action mode [Shift+A]'}
                aria-pressed={interactionMode === 'action'}
                className={`morph-tool-btn morph-press flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${
                  interactionMode === 'action'
                    ? `${activeToolBtn} morph-tool-pill-spring`
                    : idleBtn
                }`}
              >
                <Hand className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              </button>
            </KeycapTooltip>
          )}

          {onToggleCompanion && (
            <KeycapTooltip label={companionOpen ? 'Hide Ask Morph' : 'Ask Morph'} shortcut="/">
              <button
                type="button"
                onClick={onToggleCompanion}
                aria-label="Toggle Ask Morph [/]"
                aria-pressed={companionOpen}
                className={`morph-tool-btn morph-press flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${
                  companionOpen ? `${activeToolBtn} morph-tool-pill-spring` : idleBtn
                }`}
              >
                <Sparkles className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              </button>
            </KeycapTooltip>
          )}
        </div>

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* Zone 2: Center-right recessed Studio | Lens mode capsule */}
        {onToggleSystem && (
          <>
            <div
              role="group"
              aria-label="Workspace mode"
              data-morph-mode-capsule="true"
              className="flex h-8 shrink-0 items-center gap-0.5 rounded-[10px] bg-surface-sc-high p-0.5 ring-1 ring-[var(--morph-hairline)]"
            >
              <KeycapTooltip label="Studio Canvas">
                <button
                  type="button"
                  onClick={() => {
                    if (systemActive) onToggleSystem();
                  }}
                  aria-pressed={!systemActive}
                  className={`morph-tool-btn morph-press flex h-7 shrink-0 items-center gap-1 rounded-[8px] px-2.5 text-[11px] font-medium whitespace-nowrap ${
                    !systemActive ? `${activeCircle} morph-tool-pill-spring` : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <span>Studio</span>
                </button>
              </KeycapTooltip>
              <KeycapTooltip label="Morph Lens (Audit · System · Grab)" shortcut={formatShortcut('Shift+E')}>
                <button
                  type="button"
                  onClick={() => {
                    if (!systemActive) onToggleSystem();
                  }}
                  aria-label="Toggle Morph Lens [Shift+E]"
                  aria-pressed={systemActive}
                  className={`morph-tool-btn morph-press flex h-7 shrink-0 items-center gap-1 rounded-[8px] px-2.5 text-[11px] font-medium whitespace-nowrap ${
                    systemActive ? `${activeCircle} morph-tool-pill-spring` : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Layers className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                  <span>Lens</span>
                </button>
              </KeycapTooltip>
            </div>

            <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />
          </>
        )}

        {/* Zone 3: Undo / Redo + single docked adaptive SmartExportSplitButton */}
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
              className={`morph-tool-btn morph-press flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] disabled:opacity-30 ${idleBtn}`}
            >
              <Undo2 className="h-4 w-4" strokeWidth={1.75} />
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
              className={`morph-tool-btn morph-press flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] disabled:opacity-30 ${idleBtn}`}
            >
              <Redo2 className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </KeycapTooltip>
        </div>

        {parallelQueue && parallelQueue.summary.totalCount > 0 && (
          <>
            <div className="relative">
              <button
                type="button"
                aria-expanded={queuePopoverOpen}
                onClick={() => setActivePopover(queuePopoverOpen ? 'none' : 'parallel-queue')}
                data-morph-parallel-chip="true"
                className="morph-press inline-flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] bg-surface-sc-high px-2.5 text-[11px] font-medium whitespace-nowrap text-ink tabular-nums ring-1 ring-[var(--morph-hairline)] hover:bg-surface-sc-highest"
              >
                {parallelQueue.summary.workingCount > 0 ? (
                  <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
                ) : (
                  <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--morph-emerald-fg)]" strokeWidth={1.75} />
                )}
                <span>{parallelQueue.summary.label}</span>
              </button>

              {queuePopoverOpen && (
                <div
                  role="dialog"
                  aria-label="Parallel agent queue"
                  className="morph-popover-enter absolute bottom-full right-0 mb-2 w-72 space-y-1.5 rounded-[12px] bg-surface-sc p-2 text-ink shadow-2xl ring-1 ring-[var(--morph-hairline)]"
                  style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
                >
                  <div className="flex items-center justify-between px-1 pb-1 text-[11px] font-semibold text-ink">
                    <span>Parallel Queue</span>
                    <button
                      type="button"
                      aria-label="Close queue popover"
                      onClick={() => setActivePopover('none')}
                      className="flex h-5 w-5 items-center justify-center rounded-[6px] text-ink-muted hover:bg-surface-sc-high hover:text-ink"
                    >
                      <X className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  </div>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto">
                    {parallelQueue.jobs.map((job) => (
                      <div
                        key={job.id}
                        onMouseEnter={() => {
                          if (job.status === 'ready') parallelQueue.onPreview(job);
                        }}
                        onMouseLeave={() => parallelQueue.onPreview(null)}
                        className="space-y-1.5 rounded-[10px] bg-surface-sc-high p-2 ring-1 ring-[var(--morph-hairline)]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate font-mono text-[11px] font-medium text-ink">
                            &lt;{job.componentName} /&gt;
                          </span>
                          <span className="shrink-0 text-[11px] text-ink-muted">
                            {job.status === 'working'
                              ? 'Working'
                              : job.status === 'ready'
                                ? 'Ready'
                                : 'Failed'}
                          </span>
                        </div>
                        <p className="line-clamp-2 text-[11px] leading-snug text-ink-subtle">
                          {job.status === 'working' ? job.prompt : job.summary}
                        </p>
                        <div className="flex items-center gap-1.5">
                          {job.status === 'ready' && (
                            <button
                              type="button"
                              onClick={() => parallelQueue.onAccept(job.id)}
                              className="morph-press inline-flex h-6 items-center gap-1 rounded-[7px] bg-[var(--morph-emerald-btn)] px-2 text-[11px] font-medium text-white hover:bg-[var(--morph-emerald-btn-hover)]"
                            >
                              <Check className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                              <span>Accept</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => parallelQueue.onDiscard(job.id)}
                            className="morph-press inline-flex h-6 items-center gap-1 rounded-[7px] bg-surface-sc px-2 text-[11px] font-medium text-ink-muted hover:text-ink"
                          >
                            <span>Discard</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {onSmartExportAction ? (
          <SmartExportSplitButton
            ideBridgeConnected={mcpConnected}
            ideName={ideName}
            editCount={activeCount}
            directPatchCount={directPatchCount}
            aiPlanCount={aiPlanCount}
            wcagIssues={wcagIssues}
            mobileOverflows={mobileOverflows}
            snapshotArmed={snapshotArmed}
            onAction={onSmartExportAction}
            className={exportPulse ? 'morph-export-pulse' : ''}
          />
        ) : hasQueuedItems && onQuickCopyPrompt ? (
          <div
            data-morph-export-split="true"
            className={`flex h-8 shrink-0 items-center overflow-hidden rounded-[10px] bg-[var(--morph-emerald-btn)] text-white ${
              exportPulse ? 'morph-export-pulse' : ''
            }`}
          >
            <KeycapTooltip label={activeCountTitle || 'Copy AI Prompt · Paste in Cursor/Claude'}>
              <button
                type="button"
                onClick={onQuickCopyPrompt}
                aria-label={`Copy prompt for ${activeCount} edit${activeCount === 1 ? '' : 's'}`}
                className="morph-tool-btn relative flex h-8 shrink-0 items-center gap-1.5 pl-3 pr-2 text-[12px] font-medium whitespace-nowrap transition-colors hover:bg-[var(--morph-emerald-btn-hover)]"
              >
                {mcpConnected && (
                  <span
                    aria-label="MCP bridge connected"
                    title="MCP bridge connected"
                    className="h-2 w-2 shrink-0 rounded-full bg-[#34D399] ring-1 ring-white/85"
                  />
                )}
                <Copy className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Copy Prompt</span>
                <span className="rounded-[8px] bg-black/20 px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium tabular-nums">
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
                className="morph-tool-btn flex h-8 w-7 shrink-0 items-center justify-center transition-colors hover:bg-[var(--morph-emerald-btn-hover)]"
              >
                <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </KeycapTooltip>
          </div>
        ) : (
          <KeycapTooltip label={activeCountTitle || 'Export Prompt & Diff'} shortcut={formatShortcut('Mod+E')}>
            <button
              type="button"
              onClick={onOpenExport}
              aria-label="Export edits [Cmd+E]"
              className={`morph-tool-btn relative flex h-8 shrink-0 items-center gap-1.5 rounded-[10px] px-3 text-[12px] font-medium whitespace-nowrap transition-colors ${
                hasQueuedItems
                  ? 'bg-[var(--morph-emerald-btn)] text-white hover:bg-[var(--morph-emerald-btn-hover)]'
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
              <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              <span>Export</span>
              {hasQueuedItems && (
                <span className="rounded-[8px] bg-black/20 px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium tabular-nums">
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
            <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
            <KeycapTooltip label="Close Morph Studio" shortcut="Alt+M">
              <button
                type="button"
                onClick={onCloseStudio}
                aria-label="Close Morph Studio [Alt+M]"
                className={`morph-tool-btn morph-press flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] ${idleBtn}`}
              >
                <X className="h-4 w-4" strokeWidth={1.75} />
              </button>
            </KeycapTooltip>
          </>
        )}
      </>
    );
  }

  return (
    <div
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
      className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-16px)] -translate-x-1/2 justify-center"
    >
      <div
        ref={shellRef}
        role={role}
        aria-live={role === 'status' ? 'polite' : undefined}
        aria-label={ariaLabel}
        data-morph-rail-mode={modeKey}
        className="morph-pill-surface morph-enter pointer-events-auto flex w-fit max-w-full items-center overflow-visible rounded-[16px] p-1 text-ink"
      >
        <div
          key={modeKey}
          className="morph-tool-pill-spring flex items-center gap-1 whitespace-nowrap"
        >
          {content}
        </div>
      </div>
    </div>
  );
});
