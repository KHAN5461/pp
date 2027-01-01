import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  ArrowUpRight,
  Check,
  ChevronDown,
  Copy,
  Download,
  FileCode2,
  HelpCircle,
  ImagePlus,
  Layers,
  MessageSquare,
  MousePointer2,
  Palette,
  Pause,
  PenTool,
  Play,
  ScanSearch,
  Sparkles,
  Square,
  Trash2,
  Type,
  Undo2,
  Upload,
} from 'lucide-react';
import { MorphLogo } from '../../components/MorphLogo';
import {
  computeViewportSafeArea,
  placeFloatingSurface,
} from '../../core/dom/floatingLayout';
import type { SimpleRect } from '../../core/dom/geometry';
import { formatShortcut } from '../../utils/shortcuts';
import {
  type DockActiveTool,
  type DockFlyoutId,
  type DockMode,
  type DockSlotId,
  type DockSubToolId,
  type DrawSubTool,
  useCanvasUiState,
} from '../hooks/useCanvasUiState';
import type {
  ParallelAgentJob,
  ParallelQueueSummary,
} from '../hooks/useParallelAgentQueue';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import {
  AI_SKILLS_FLYOUT_ITEMS,
  DOCK_SHORTCUT_HELP_ROWS,
  DRAW_FLYOUT_ITEMS,
  EXPORT_FLYOUT_ITEMS,
  INTERACT_FLYOUT_ITEMS,
  getPrimaryActionDescriptor,
  shouldShowProgressiveUndo,
  type AiSkillsFlyoutItem,
  type ExportFlyoutItem,
} from './dockConfig';
import type { SmartExportActionId } from './SmartExportSplitButton';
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
  ideName?: string;
  directPatchCount?: number;
  aiPlanCount?: number;
  affectedFilesCount?: number;
  promptCommentCount?: number;
  wcagIssues?: number;
  mobileOverflows?: number;
  snapshotArmed?: boolean;
  onSmartExportAction?: (action: SmartExportActionId) => void;
  onCloseStudio?: () => void;
  onDockSubToolAction?: (slot: DockSlotId, subTool: DockSubToolId) => void;
  onClearSketch?: () => void;
  onOpenSkillsSpotlight?: () => void;
  onAiSkillAction?: (action: AiSkillsFlyoutItem['id']) => void;
  onDockModeChange?: (mode: DockMode) => void;
  onPlayModeChange?: (enabled: boolean) => void;
  reviewContext?: {
    label: string;
    blinking?: boolean;
    onDecline: () => void;
    onAccept: () => void;
    onToggleBlink?: () => void;
    onDone: () => void;
  } | null;
  multiSelectContext?: {
    count: number;
    onAlignCenter: () => void;
    onTidyGap: () => void;
    onGroup: () => void;
    onDone: () => void;
  } | null;
  agentRunContext?: {
    current: number;
    total: number;
    targetLabel: string;
    paused: boolean;
    onPause: () => void;
    onResume: () => void;
    onStop: () => void;
  } | null;
  agentSummaryContext?: {
    appliedCount: number;
    queuedCount?: number;
    blinking?: boolean;
    onToggleBlink?: () => void;
    onKeepAll: () => void;
    onUndoAll: () => void;
    onExport: () => void;
  } | null;
  parallelQueue?: {
    jobs: ParallelAgentJob[];
    summary: ParallelQueueSummary;
    onPreview: (job: ParallelAgentJob | null) => void;
    onAccept: (jobId: string) => void;
    onDiscard: (jobId: string) => void;
  } | null;
}

type RailMode = 'primary' | 'agentRun' | 'agentSummary' | 'review' | 'multiSelect';

function getInteractIcon(tool: DockActiveTool) {
  switch (tool) {
    case 'text':
      return Type;
    case 'comment':
      return MessageSquare;
    default:
      return MousePointer2;
  }
}

function getInteractLabel(tool: DockActiveTool): { label: string; shortcut: string } {
  switch (tool) {
    case 'text':
      return { label: 'Edit Text', shortcut: 'T' };
    case 'comment':
      return { label: 'Comment for Prompt', shortcut: 'C' };
    default:
      return { label: 'Select / Move', shortcut: 'V' };
  }
}

function getDrawIcon(subTool: DrawSubTool) {
  switch (subTool) {
    case 'sketch-box':
      return Square;
    case 'sketch-arrow':
      return ArrowUpRight;
    default:
      return PenTool;
  }
}

function getAiSkillIcon(id: AiSkillsFlyoutItem['id']) {
  switch (id) {
    case 'try-3-directions':
      return Layers;
    case 'theme-remix':
      return Palette;
    case 'spec-xray':
      return ScanSearch;
    case 'paste-screenshot':
      return ImagePlus;
  }
}

function getExportItemIcon(id: ExportFlyoutItem['id']) {
  switch (id) {
    case 'push-ide':
      return Upload;
    case 'copy-prompt':
      return Copy;
    case 'copy-diff':
      return FileCode2;
    case 'review-snapshot':
      return Download;
  }
}

/**
 * Morph's Ultra-Lean 48px Figma UI3 Floating Dock Pill (~285px–320px wide):
 * `[ ▸ Interact ▾ ] [ ✎ Draw ▾ ] [ ✦ AI / Skills ] | [ ↩ ] [ ● Push · N | ▾ ] [ ? ]`
 *
 * - No far-left `+` button, no Frame (`#`), no Box (`□`), no 3-mode switcher capsule.
 * - Slot 1: Unified Interact tool (Select / Move · Edit Text · Comment for Prompt · Play).
 * - Slot 2: Draw-to-Morph toggle + Pen / Box / Arrow / Clear flyout.
 * - Slot 3: AI & Skills popover (Try 3 Directions · Theme Remix · Spec X-Ray · Paste Screenshot).
 * - Progressive Undo (`⌘Z`) visible only when `stagedEdits > 0`.
 * - Context-aware merged `Push / Copy` split pill with hover readiness peek card.
 * - Far right `?` circular Shortcuts Help button.
 * - Play mode collapses the dock into a quiet bottom pill.
 */
export const StitchToolRail: React.FC<StitchToolRailProps> = React.memo(({
  theme: _theme,
  activeCount = 0,
  canUndo,
  lastUndoLabel,
  mcpConnected = false,
  ideName = 'IDE',
  directPatchCount = 0,
  affectedFilesCount = 0,
  promptCommentCount,
  wcagIssues = 0,
  mobileOverflows = 0,
  snapshotArmed = true,
  onSelectTool,
  onUndo,
  onQuickCopyPrompt,
  onSmartExportAction,
  onClearSketch,
  onAiSkillAction,
  onDockModeChange,
  onPlayModeChange,
  reviewContext = null,
  multiSelectContext = null,
  agentRunContext = null,
  agentSummaryContext = null,
}) => {
  const {
    activeTool,
    drawSubTool,
    promptComments,
    stagedCount,
    openFlyout,
    playMode,
    safeArea,
    setActiveTool,
    setDrawSubTool,
    setDockFlyout,
    setPlayMode,
  } = useCanvasUiState();

  const reducedMotion = usePrefersReducedMotion();
  const shellRef = useRef<HTMLDivElement | null>(null);
  const flyoutRef = useRef<HTMLDivElement | null>(null);
  const triggerRefs = useRef<Record<string, HTMLElement | null>>({});
  const prevWidthRef = useRef<number | null>(null);
  const animRef = useRef<Animation | null>(null);
  const [flyoutLeft, setFlyoutLeft] = useState<number>(12);
  const [copiedFlash, setCopiedFlash] = useState(false);
  const [peekOpen, setPeekOpen] = useState(false);
  const copiedTimerRef = useRef<number | null>(null);

  const effectivePromptComments = promptCommentCount ?? promptComments.length;
  const effectiveStagedCount = Math.max(stagedCount, activeCount);
  const showUndo = shouldShowProgressiveUndo(effectiveStagedCount) && canUndo;
  const primaryAction = getPrimaryActionDescriptor({
    mcpConnected,
    stagedCount: effectiveStagedCount,
  });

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

  useEffect(() => {
    return () => {
      if (copiedTimerRef.current !== null) {
        window.clearTimeout(copiedTimerRef.current);
      }
    };
  }, []);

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

  // Clamp every flyout inside viewport bounds & clear of right-hand docked panels
  useLayoutEffect(() => {
    if (openFlyout === 'none') return;
    const triggerEl = triggerRefs.current[openFlyout];
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const flyoutWidth =
      openFlyout === 'help' ? 316 : openFlyout === 'export' ? 256 : 228;
    const flyoutHeight = openFlyout === 'help' ? 228 : 156;

    const anchorDomRect = triggerEl?.getBoundingClientRect();
    const anchorRect: SimpleRect = anchorDomRect
      ? {
          left: anchorDomRect.left,
          top: anchorDomRect.top,
          right: anchorDomRect.right,
          bottom: anchorDomRect.bottom,
          width: anchorDomRect.width,
          height: anchorDomRect.height,
        }
      : {
          left: vw / 2 - 20,
          top: vh - 64,
          right: vw / 2 + 20,
          bottom: vh - 16,
          width: 40,
          height: 48,
        };

    const rightReserve = vw >= 640 ? Math.max(0, vw - safeArea.right) : 0;
    const viewportSafe = computeViewportSafeArea({
      vw,
      vh,
      stickyHeaderBottom: safeArea.top,
      rightReserve,
      bottomReserve: 58,
    });
    const placed = placeFloatingSurface({
      anchorRect,
      surfaceSize: { width: flyoutWidth, height: flyoutHeight },
      safeArea: viewportSafe,
      preferredPlacements: ['top-center', 'top-start'],
      gap: 8,
    });
    const maxLeft = Math.max(12, Math.min(vw - flyoutWidth - 12, viewportSafe.right - flyoutWidth));
    setFlyoutLeft(Math.max(12, Math.min(maxLeft, placed.rect.left)));
  }, [openFlyout, safeArea.right, safeArea.top]);

  // Dismiss flyouts on outside pointerdown or Escape
  useEffect(() => {
    if (openFlyout === 'none') return;
    const onPointerDown = (e: PointerEvent) => {
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      const insideFlyout = flyoutRef.current ? path.includes(flyoutRef.current) : false;
      const insideDock = shellRef.current ? path.includes(shellRef.current) : false;
      if (!insideFlyout && !insideDock) {
        setDockFlyout('none');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setDockFlyout('none');
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [openFlyout, setDockFlyout]);

  const handleToggleFlyout = useCallback(
    (id: DockFlyoutId) => {
      setPeekOpen(false);
      setDockFlyout(openFlyout === id ? 'none' : id);
    },
    [openFlyout, setDockFlyout]
  );

  const handlePickInteractItem = useCallback(
    (itemId: 'select' | 'text' | 'comment' | 'play') => {
      if (itemId === 'play') {
        setPlayMode(true);
        onPlayModeChange?.(true);
        return;
      }
      setActiveTool(itemId);
      onDockModeChange?.('design');
      onSelectTool(itemId);
    },
    [setPlayMode, onPlayModeChange, setActiveTool, onDockModeChange, onSelectTool]
  );

  const handlePickDrawItem = useCallback(
    (itemId: DrawSubTool | 'clear') => {
      if (itemId === 'clear') {
        setDockFlyout('none');
        onClearSketch?.();
        return;
      }
      setDrawSubTool(itemId);
      onDockModeChange?.('sketch');
    },
    [setDockFlyout, onClearSketch, setDrawSubTool, onDockModeChange]
  );

  const handlePrimaryExportClick = useCallback(() => {
    setDockFlyout('none');
    setPeekOpen(false);
    if (primaryAction.mode === 'push') {
      onSmartExportAction?.('smart-push');
      return;
    }
    onQuickCopyPrompt?.();
    setCopiedFlash(true);
    if (copiedTimerRef.current !== null) {
      window.clearTimeout(copiedTimerRef.current);
    }
    copiedTimerRef.current = window.setTimeout(() => {
      setCopiedFlash(false);
      copiedTimerRef.current = null;
    }, 1500);
  }, [primaryAction.mode, onSmartExportAction, onQuickCopyPrompt, setDockFlyout]);

  const handleExportFlyoutItem = useCallback(
    (itemId: ExportFlyoutItem['id']) => {
      setDockFlyout('none');
      if (itemId === 'push-ide') {
        if (!mcpConnected) return;
        onSmartExportAction?.('smart-push');
        return;
      }
      if (itemId === 'copy-prompt') {
        onQuickCopyPrompt?.();
        return;
      }
      if (itemId === 'copy-diff') {
        onSmartExportAction?.('copy-diff');
        return;
      }
      onSmartExportAction?.('review-snapshot');
    },
    [mcpConnected, onSmartExportAction, onQuickCopyPrompt, setDockFlyout]
  );

  // Play Mode collapses the entire dock to a quiet bottom pill
  if (playMode && modeKey === 'primary') {
    return (
      <div
        style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
        className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[96vw] -translate-x-1/2 justify-center"
      >
        <button
          type="button"
          data-morph-play-pill="true"
          data-morph-rail-mode="play"
          onClick={() => {
            setPlayMode(false);
            onPlayModeChange?.(false);
          }}
          className="morph-dock-surface morph-pill-surface morph-tool-btn pointer-events-auto flex h-10 items-center gap-2 rounded-full px-4 text-[12px] font-medium text-ink"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" aria-hidden="true" />
          <span>Playing live site · Exit Play</span>
          <kbd className="rounded bg-black/20 px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted tabular-nums">
            Esc
          </kbd>
        </button>
      </div>
    );
  }

  const dividerClass = 'bg-[var(--morph-dock-border)]';
  const idleBtn = 'text-ink-muted hover:bg-surface-sc-high hover:text-ink';
  const InteractIcon = getInteractIcon(activeTool);
  const interactMeta = getInteractLabel(activeTool);
  const DrawIcon = getDrawIcon(drawSubTool);
  const isInteractActive = activeTool !== 'draw';
  const isDrawActive = activeTool === 'draw';

  let role: 'toolbar' | 'status' = 'toolbar';
  let ariaLabel = 'Morph Canvas Controls';
  let content: React.ReactNode;

  if (agentRunContext) {
    role = 'status';
    ariaLabel = 'Morph AI editing progress';
    content = (
      <>
        <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[10px] bg-[#10B981]/14 text-[var(--morph-emerald-fg)]">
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
        <div className={`mx-0.5 h-6 w-px shrink-0 ${dividerClass}`} />
        <button
          type="button"
          onClick={agentRunContext.paused ? agentRunContext.onResume : agentRunContext.onPause}
          aria-label={agentRunContext.paused ? 'Resume Morph AI' : 'Pause Morph AI'}
          className="morph-tool-btn inline-flex h-8 items-center gap-1 rounded-[9px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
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
          className="morph-tool-btn inline-flex h-8 items-center gap-1 rounded-[9px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-rose-400"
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
        <div className={`mx-0.5 h-6 w-px shrink-0 ${dividerClass}`} />
        <button
          type="button"
          onClick={agentSummaryContext.onKeepAll}
          className="morph-tool-btn inline-flex h-8 items-center rounded-[9px] px-2.5 text-[12px] font-medium text-ink hover:bg-surface-sc-highest"
        >
          Keep all
        </button>
        {agentSummaryContext.onToggleBlink && (
          <button
            type="button"
            onClick={agentSummaryContext.onToggleBlink}
            aria-pressed={Boolean(agentSummaryContext.blinking)}
            title="Toggle original CSS comparison (\)"
            className={`morph-tool-btn inline-flex h-8 items-center gap-1 rounded-[9px] px-2.5 text-[12px] font-medium ${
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
          className="morph-tool-btn inline-flex h-8 items-center rounded-[9px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
        >
          Undo all
        </button>
        <button
          type="button"
          onClick={agentSummaryContext.onExport}
          className="morph-tool-btn inline-flex h-8 items-center gap-1.5 rounded-[9px] bg-[var(--morph-emerald-btn)] px-3 text-[12px] font-medium text-white hover:bg-[var(--morph-emerald-btn-hover)]"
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
        <div className={`mx-0.5 h-6 w-px shrink-0 ${dividerClass}`} />
        <button
          type="button"
          onClick={reviewContext.onDecline}
          className="morph-tool-btn inline-flex h-8 items-center rounded-[9px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
        >
          Decline
        </button>
        <button
          type="button"
          onClick={reviewContext.onAccept}
          className="morph-tool-btn inline-flex h-8 items-center rounded-[9px] bg-[var(--morph-emerald-btn)] px-3 text-[12px] font-medium text-white hover:bg-[var(--morph-emerald-btn-hover)]"
        >
          Accept
        </button>
        {reviewContext.onToggleBlink && (
          <button
            type="button"
            onClick={reviewContext.onToggleBlink}
            aria-pressed={Boolean(reviewContext.blinking)}
            className={`morph-tool-btn inline-flex h-8 items-center rounded-[9px] px-2.5 text-[12px] font-medium ${
              reviewContext.blinking
                ? 'bg-[#2563EB]/15 text-[var(--morph-pill-active-fg)]'
                : 'text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
            }`}
          >
            Blink
          </button>
        )}
        <div className={`mx-0.5 h-6 w-px shrink-0 ${dividerClass}`} />
        <button
          type="button"
          onClick={reviewContext.onDone}
          className="morph-tool-btn inline-flex h-8 items-center rounded-[9px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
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
        <div className={`mx-0.5 h-6 w-px shrink-0 ${dividerClass}`} />
        <button
          type="button"
          onClick={multiSelectContext.onAlignCenter}
          className="morph-tool-btn inline-flex h-8 items-center rounded-[9px] px-2.5 text-[12px] font-medium text-ink hover:bg-surface-sc-highest"
        >
          Align
        </button>
        <button
          type="button"
          onClick={multiSelectContext.onTidyGap}
          className="morph-tool-btn inline-flex h-8 items-center rounded-[9px] px-2.5 text-[12px] font-medium text-ink hover:bg-surface-sc-highest"
        >
          Tidy gap
        </button>
        <button
          type="button"
          onClick={multiSelectContext.onGroup}
          className="morph-tool-btn inline-flex h-8 items-center rounded-[9px] px-2.5 text-[12px] font-medium text-ink hover:bg-surface-sc-highest"
        >
          Group
        </button>
        <div className={`mx-0.5 h-6 w-px shrink-0 ${dividerClass}`} />
        <button
          type="button"
          onClick={multiSelectContext.onDone}
          className="morph-tool-btn inline-flex h-8 items-center rounded-[9px] bg-[#2563EB] px-3 text-[12px] font-medium text-white hover:opacity-90"
        >
          Done
        </button>
      </>
    );
  } else {
    content = (
      <>
        {/* Slot 1 · Unified Interact Tool (Select / Move · Edit Text · Comment for Prompt · Play) */}
        <div
          ref={(el) => {
            triggerRefs.current.interact = el;
          }}
          data-morph-dock-slot="interact"
          className="flex shrink-0 items-center"
        >
          <KeycapTooltip label={interactMeta.label} shortcut={interactMeta.shortcut}>
            <button
              type="button"
              aria-label={`Interact: ${interactMeta.label} [${interactMeta.shortcut}]`}
              aria-pressed={isInteractActive}
              onClick={() => {
                if (activeTool === 'draw') {
                  handlePickInteractItem('select');
                } else {
                  handleToggleFlyout('interact');
                }
              }}
              className={`morph-tool-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-l-[9px] rounded-r-[4px] ${
                isInteractActive ? 'bg-[#2563EB] text-white shadow-sm' : idleBtn
              }`}
            >
              <InteractIcon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            </button>
          </KeycapTooltip>
          <button
            type="button"
            aria-label="Open Interact menu"
            aria-expanded={openFlyout === 'interact'}
            aria-haspopup="menu"
            onClick={() => handleToggleFlyout('interact')}
            className={`morph-tool-btn flex h-9 w-4 shrink-0 items-center justify-center rounded-l-[4px] rounded-r-[9px] ${
              openFlyout === 'interact'
                ? 'bg-surface-sc-highest text-ink'
                : 'text-ink-subtle hover:bg-surface-sc-high hover:text-ink'
            }`}
          >
            <ChevronDown className="h-3 w-3 shrink-0" strokeWidth={2} />
          </button>
        </div>

        {/* Slot 2 · Draw-to-Morph (P) */}
        <div
          ref={(el) => {
            triggerRefs.current.draw = el;
          }}
          data-morph-dock-slot="draw"
          className="flex shrink-0 items-center"
        >
          <KeycapTooltip label="Draw-to-Morph" shortcut="P">
            <button
              type="button"
              aria-label="Draw-to-Morph [P]"
              aria-pressed={isDrawActive}
              onClick={() => {
                if (isDrawActive) {
                  handlePickInteractItem('select');
                } else {
                  handlePickDrawItem(drawSubTool);
                }
              }}
              className={`morph-tool-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-l-[9px] rounded-r-[4px] ${
                isDrawActive ? 'bg-[#8B5CF6] text-white shadow-sm' : idleBtn
              }`}
            >
              <DrawIcon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            </button>
          </KeycapTooltip>
          <button
            type="button"
            aria-label="Open Draw menu"
            aria-expanded={openFlyout === 'draw'}
            aria-haspopup="menu"
            onClick={() => handleToggleFlyout('draw')}
            className={`morph-tool-btn flex h-9 w-4 shrink-0 items-center justify-center rounded-l-[4px] rounded-r-[9px] ${
              openFlyout === 'draw'
                ? 'bg-surface-sc-highest text-ink'
                : 'text-ink-subtle hover:bg-surface-sc-high hover:text-ink'
            }`}
          >
            <ChevronDown className="h-3 w-3 shrink-0" strokeWidth={2} />
          </button>
        </div>

        {/* Slot 3 · AI & Skills (⌘K) */}
        <KeycapTooltip label="AI & Skills" shortcut={formatShortcut('Mod+K')}>
          <button
            ref={(el) => {
              triggerRefs.current.skills = el;
            }}
            type="button"
            data-morph-skills-trigger="true"
            aria-label={`AI & Skills [${formatShortcut('Mod+K')}]`}
            aria-expanded={openFlyout === 'skills'}
            aria-haspopup="menu"
            onClick={() => handleToggleFlyout('skills')}
            className={`morph-tool-btn flex h-9 w-9 shrink-0 items-center justify-center rounded-[9px] ${
              openFlyout === 'skills' ? 'bg-[#2563EB] text-white shadow-sm' : idleBtn
            }`}
          >
            <Sparkles className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          </button>
        </KeycapTooltip>

        {/* 1px × 24px divider */}
        <div className={`mx-1 h-6 w-px shrink-0 ${dividerClass}`} aria-hidden="true" />

        {/* Progressive Undo (only rendered when staged edits > 0) */}
        {showUndo && (
          <KeycapTooltip
            label={lastUndoLabel ? `Undo ${lastUndoLabel}` : 'Undo'}
            shortcut={formatShortcut('Mod+Z')}
          >
            <button
              type="button"
              data-morph-undo-btn="true"
              aria-label="Undo staged edit"
              onClick={onUndo}
              className="morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-[9px] text-ink-muted hover:bg-surface-sc-high hover:text-ink"
            >
              <Undo2 className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            </button>
          </KeycapTooltip>
        )}

        {/* Merged Context-Aware Push / Copy Split Pill (height 36px) */}
        <div
          ref={(el) => {
            triggerRefs.current.export = el;
          }}
          data-morph-export-split="true"
          className="flex h-9 shrink-0 items-center"
          onMouseOver={() => {
            if (effectiveStagedCount > 0 && openFlyout === 'none') {
              setPeekOpen(true);
            }
          }}
          onPointerOver={() => {
            if (effectiveStagedCount > 0 && openFlyout === 'none') {
              setPeekOpen(true);
            }
          }}
          onFocus={() => {
            if (effectiveStagedCount > 0 && openFlyout === 'none') {
              setPeekOpen(true);
            }
          }}
          onMouseLeave={() => setPeekOpen(false)}
          onPointerLeave={() => setPeekOpen(false)}
          onMouseOut={(e) => {
            if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
              setPeekOpen(false);
            }
          }}
          onBlur={() => setPeekOpen(false)}
        >
          <button
            type="button"
            data-morph-primary-cta={primaryAction.mode}
            aria-label={
              copiedFlash
                ? 'Copied prompt'
                : primaryAction.mode === 'push'
                  ? `${primaryAction.label} to ${ideName}`
                  : `${primaryAction.label} AI prompt`
            }
            onClick={handlePrimaryExportClick}
            className={`morph-tool-btn flex h-9 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-l-[9px] rounded-r-[4px] px-3 text-[12px] font-medium text-white shadow-sm ${
              copiedFlash ? 'bg-[var(--morph-emerald-btn)]' : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
            }`}
          >
            {copiedFlash ? (
              <>
                <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.5} />
                <span>Copied</span>
              </>
            ) : (
              <>
                {primaryAction.showEmeraldDot && (
                  <span
                    aria-label={`${ideName} bridge connected`}
                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]"
                  />
                )}
                <span className="font-mono text-[12px] font-semibold tabular-nums">
                  {primaryAction.label}
                </span>
              </>
            )}
          </button>
          <button
            type="button"
            aria-label="Open export menu"
            aria-expanded={openFlyout === 'export'}
            aria-haspopup="menu"
            onClick={() => handleToggleFlyout('export')}
            className={`morph-tool-btn flex h-9 w-5 shrink-0 items-center justify-center rounded-l-[4px] rounded-r-[9px] border-l border-white/20 text-white ${
              copiedFlash ? 'bg-[var(--morph-emerald-btn)]' : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
            }`}
          >
            <ChevronDown className="h-3 w-3 shrink-0" strokeWidth={2.25} />
          </button>
        </div>

        {/* Far Right · Shortcuts Help (?) circular button */}
        <KeycapTooltip label="Keyboard shortcuts" shortcut="?">
          <button
            ref={(el) => {
              triggerRefs.current.help = el;
            }}
            type="button"
            aria-label="Keyboard shortcuts [?]"
            aria-expanded={openFlyout === 'help'}
            data-morph-help-trigger="true"
            onClick={() => handleToggleFlyout('help')}
            className={`morph-tool-btn ml-[2px] flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
              openFlyout === 'help' ? 'bg-[#2563EB] text-white shadow-sm' : idleBtn
            }`}
          >
            <HelpCircle className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          </button>
        </KeycapTooltip>
      </>
    );
  }

  return (
    <>
      {/* Hover-to-Peek Readiness Card (8px above dock when N > 0) */}
      {peekOpen && effectiveStagedCount > 0 && openFlyout === 'none' && modeKey === 'primary' && (
        <div
          role="status"
          data-morph-readiness-peek="true"
          style={{ bottom: 58, zIndex: Z_LAYERS.OVERLAY_MENUS + 10 }}
          className="morph-dock-elevated morph-popover-enter pointer-events-none fixed left-1/2 w-[252px] -translate-x-1/2 rounded-[12px] p-2.5 text-ink"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2 text-[11px] font-semibold">
            <span>Ready to {primaryAction.mode === 'push' ? 'Push' : 'Copy'}</span>
            <span className="font-mono text-[11px] text-ink-muted tabular-nums">
              {effectiveStagedCount} staged
            </span>
          </div>
          <div className="grid grid-cols-2 gap-1.5 text-[11px]">
            <div className="rounded-md bg-surface-sc-low px-2 py-1">
              <span className="text-ink-subtle">Files</span>{' '}
              <span className="font-mono font-semibold text-ink tabular-nums">
                {affectedFilesCount}
              </span>
            </div>
            <div className="rounded-md bg-surface-sc-low px-2 py-1">
              <span className="text-ink-subtle">Edits</span>{' '}
              <span className="font-mono font-semibold text-ink tabular-nums">
                {directPatchCount}
              </span>
            </div>
            <div className="rounded-md bg-surface-sc-low px-2 py-1">
              <span className="text-ink-subtle">Notes</span>{' '}
              <span className="font-mono font-semibold text-ink tabular-nums">
                {effectivePromptComments}
              </span>
            </div>
            <div className="rounded-md bg-surface-sc-low px-2 py-1">
              <span
                className={
                  wcagIssues > 0 || mobileOverflows > 0
                    ? 'font-semibold text-[var(--morph-amber-fg)]'
                    : 'font-semibold text-[var(--morph-emerald-fg)]'
                }
              >
                {wcagIssues > 0 || mobileOverflows > 0
                  ? `${wcagIssues + mobileOverflows} warn`
                  : 'WCAG AA ✓'}
              </span>
            </div>
          </div>
          {snapshotArmed && (
            <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
              <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" aria-hidden="true" />
              <span>Snapshot Armed</span>
            </div>
          )}
        </div>
      )}

      {/* Mutually Exclusive Flyout Popover anchored 8px above the 48px dock */}
      {openFlyout !== 'none' && (
        <div
          ref={flyoutRef}
          role={openFlyout === 'help' ? 'dialog' : 'menu'}
          aria-label={
            openFlyout === 'help'
              ? 'Keyboard shortcuts'
              : openFlyout === 'interact'
                ? 'Interact tools'
                : openFlyout === 'draw'
                  ? 'Draw tools'
                  : openFlyout === 'skills'
                    ? 'AI & Skills'
                    : 'Export options'
          }
          data-morph-dock-flyout={openFlyout}
          style={{
            left: flyoutLeft,
            bottom: 58,
            width: openFlyout === 'help' ? 316 : openFlyout === 'export' ? 256 : 228,
            zIndex: Z_LAYERS.OVERLAY_MENUS,
          }}
          className="morph-dock-elevated morph-popover-enter pointer-events-auto fixed rounded-[12px] p-1.5 text-ink"
        >
          {openFlyout === 'interact' && (
            <div className="space-y-0.5">
              {INTERACT_FLYOUT_ITEMS.map((item) => {
                const isActive = item.id !== 'play' && activeTool === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    aria-checked={isActive}
                    onClick={() => handlePickInteractItem(item.id)}
                    className={`morph-tool-btn flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] font-medium ${
                      isActive ? 'bg-[#2563EB] text-white' : 'text-ink hover:bg-surface-sc-high'
                    }`}
                  >
                    <span className="flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                      {isActive && <Check className="h-3.5 w-3.5" strokeWidth={2.5} />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    <kbd
                      className={`shrink-0 font-mono text-[11px] font-medium tabular-nums ${
                        isActive ? 'text-white/90' : 'text-ink-subtle'
                      }`}
                    >
                      {item.shortcut}
                    </kbd>
                  </button>
                );
              })}
            </div>
          )}

          {openFlyout === 'draw' && (
            <div className="space-y-0.5">
              {DRAW_FLYOUT_ITEMS.map((item) => {
                const isClear = item.id === 'clear';
                const isActive = !isClear && activeTool === 'draw' && drawSubTool === item.id;
                const Icon =
                  item.id === 'sketch-pen'
                    ? PenTool
                    : item.id === 'sketch-box'
                      ? Square
                      : item.id === 'sketch-arrow'
                        ? ArrowUpRight
                        : Trash2;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    aria-checked={isClear ? undefined : isActive}
                    onClick={() => handlePickDrawItem(item.id)}
                    className={`morph-tool-btn flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] font-medium ${
                      isActive
                        ? 'bg-[#2563EB] text-white'
                        : isClear
                          ? 'text-ink-muted hover:bg-rose-500/15 hover:text-rose-400'
                          : 'text-ink hover:bg-surface-sc-high'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    <kbd
                      className={`shrink-0 font-mono text-[11px] font-medium tabular-nums ${
                        isActive ? 'text-white/90' : 'text-ink-subtle'
                      }`}
                    >
                      {item.shortcut}
                    </kbd>
                  </button>
                );
              })}
            </div>
          )}

          {openFlyout === 'skills' && (
            <div className="space-y-0.5">
              {AI_SKILLS_FLYOUT_ITEMS.map((item) => {
                const Icon = getAiSkillIcon(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setDockFlyout('none');
                      onAiSkillAction?.(item.id);
                    }}
                    className="morph-tool-btn flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] font-medium text-ink hover:bg-surface-sc-high"
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.75} />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.shortcut && (
                      <kbd className="shrink-0 font-mono text-[11px] font-medium text-ink-subtle tabular-nums">
                        {item.shortcut}
                      </kbd>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {openFlyout === 'export' && (
            <div className="space-y-0.5">
              {EXPORT_FLYOUT_ITEMS.map((item) => {
                const Icon = getExportItemIcon(item.id);
                const disabled = item.id === 'push-ide' && !mcpConnected;
                return (
                  <button
                    key={item.id}
                    type="button"
                    role="menuitem"
                    disabled={disabled}
                    aria-disabled={disabled}
                    onClick={() => handleExportFlyoutItem(item.id)}
                    className={`morph-tool-btn flex h-7 w-full items-center gap-2 rounded-md px-2 text-left text-[12px] font-medium ${
                      disabled
                        ? 'cursor-not-allowed text-ink-subtle opacity-70'
                        : 'text-ink hover:bg-surface-sc-high'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {disabled && item.offlineHint ? (
                      <span className="shrink-0 text-[11px] font-normal text-ink-subtle">
                        {item.offlineHint}
                      </span>
                    ) : (
                      item.shortcut && (
                        <kbd className="shrink-0 font-mono text-[11px] font-medium text-ink-subtle tabular-nums">
                          {item.shortcut}
                        </kbd>
                      )
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {openFlyout === 'help' && (
            <div className="space-y-1">
              <div className="px-2 py-1 text-[11px] font-semibold tracking-tight text-ink-muted">
                Shortcuts
              </div>
              {DOCK_SHORTCUT_HELP_ROWS.map((row) => (
                <div
                  key={row.keys}
                  className="flex h-7 items-center justify-between gap-3 rounded-md px-2 text-[12px]"
                >
                  <span className="truncate text-ink">{row.label}</span>
                  <kbd className="shrink-0 rounded bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted tabular-nums">
                    {row.keys}
                  </kbd>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Dock Container: fixed bottom-center, 48px tall, 14px radius, 0 6px pad, 4px gap */}
      <div
        style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
        className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[96vw] -translate-x-1/2 justify-center"
      >
        <div
          ref={shellRef}
          role={role}
          aria-live={role === 'status' ? 'polite' : undefined}
          aria-label={ariaLabel}
          data-morph-rail-mode={modeKey}
          className="morph-dock-surface morph-pill-surface morph-enter no-scrollbar pointer-events-auto flex h-[48px] w-fit max-w-[96vw] items-center gap-[4px] overflow-x-auto rounded-[14px] px-[6px] text-ink"
        >
          <div
            key={modeKey}
            className="morph-tool-pill-spring flex items-center gap-[4px] whitespace-nowrap"
          >
            {content}
          </div>
        </div>
      </div>
    </>
  );
});
