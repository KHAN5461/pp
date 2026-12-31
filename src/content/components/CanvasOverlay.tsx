import React, { useEffect, useRef, useState } from 'react';
import {
  classifySelectionSemantic,
  computeEdgePaddingDrag,
  computeSnapGapSuggestion,
  GHOST_QUICK_INSERT_PRESETS,
  isTopLevelLandmark,
  stepLayerInTree,
  type GhostQuickInsertPreset,
  type PaddingEdge,
} from '../../core/dom/canvasChrome';
import { Z_LAYERS } from '../zLayers';
import { Code2, Move, ArrowLeftRight, Check, Diamond, Plus, Type, Trash2, Copy, MessageSquarePlus, RotateCcw, Send, Sparkles, Square, X } from 'lucide-react';
import { MorphLogo } from '../../components/MorphLogo';
import type {
  ElementComment,
  FiberNodeInfo,
  LayoutReorder,
  OverflowCulprit,
  StudioMode,
  ZIndexBadge,
} from '../../types/editor';
import {
  clampFloatingToolbarRect,
  computeAnyToAnyRedlines,
  computeCursorHudPosition,
  getAnchorViewportVisibility,
  isRectInViewport,
  rectIntersects,
  type SafeViewportBounds,
  type SimpleRect,
} from '../../core/dom/geometry';
import {
  getCachedDraft,
  getDirectPromptChips,
  pushPromptHistory,
  setCachedDraft,
  type CachedDraftEntry,
  type DirectPromptState,
} from '../../utils/directPrompt';
import { classifyElementKind } from '../../utils/quickStyle';
import { safeQueryVreElement } from '../../core/dom/domHelpers';
import { QuickGeminiKeySetup } from './ui/QuickGeminiKeySetup';
import { snapGapToTailwind, snapRadiusToTailwind } from '../../core/dom/canvasMath';
import {
  computeLiveAlignmentGuides,
  computeRectDistanceGuides,
  type AlignmentSnapLine,
  type DistanceGuideSegment,
} from '../../core/dom/distanceGuides';

interface CanvasOverlayProps {
  studioMode?: StudioMode;
  viewportMode?: 'full' | 'tablet' | 'mobile';
  hoveredNode: FiberNodeInfo | null;
  selectedNode: FiberNodeInfo | null;
  isManipulating?: boolean;
  comments: ElementComment[];
  zIndices?: ZIndexBadge[];
  overflows?: OverflowCulprit[];
  allPins?: Array<{ vreId: string; pinNumber: number; text: string; top: number; left: number }>;
  editedVreIds?: string[];
  editedMeta?: Array<{ vreId: string; label: string }>;
  hasTailwindDeltas: boolean;
  activeTool?: 'select' | 'move' | 'text' | 'comment';
  openCommentTrigger?: number;
  closeCommentTrigger?: number;
  onCommentOpenChange?: (open: boolean) => void;
  onSelectBreadcrumb: (vreId: string) => void;
  onResize: (width: string, height: string, transient?: boolean) => void;
  onMoveOffset: (translateX: number, translateY: number, transient?: boolean) => void;
  onFlexReorder: (reorder: LayoutReorder, orderCss: string) => void;
  onGroupedDragWarning?: (parentName: string) => void;
  onAdjustRadius?: (px: number, token: string, transient?: boolean) => void;
  onAdjustGap?: (px: number, token: string, transient?: boolean) => void;
  onAdjustPadding?: (px: number, transient?: boolean) => void;
  multiSelectedRects?: Array<{ vreId: string; rect: { top: number; left: number; width: number; height: number } }>;
  onStartInlineEdit: () => void;
  onAddComment: (text: string) => void;
  onDeleteComment?: (commentId: string) => void;
  onToggleResolveComment?: (commentId: string) => void;
  onCopyTailwind: () => void;
  onDeleteSelected: () => void;
  onGestureStart: () => void;
  hideActionBar?: boolean;
  stagedReviewPill?: {
    vreId: string;
    label: string;
    kind: 'live' | 'code';
    blinking?: boolean;
    onAccept: () => void;
    onDecline: () => void;
    onToggleBlink?: () => void;
  } | null;
  ghostPreviewSlot?: {
    id: string;
    title: string;
    sectionLabel: string;
    variant: 'split-hero' | 'bento-grid' | 'social-proof' | 'section';
    targetVreId?: string;
    targetFiles?: string[];
  } | null;
  directPromptNode?: FiberNodeInfo | null;
  directPromptState?: DirectPromptState;
  directPromptScopeBadge?: string | null;
  hasAiApiKey?: boolean;
  onAiApiKeySaved?: (apiKey: string) => void;
  onSubmitDirectPrompt?: (node: FiberNodeInfo, prompt: string, apiKeyOverride?: string) => void;
  onStopDirectPrompt?: () => void;
  onUndoDirectPrompt?: () => void;
  onResetDirectPromptState?: () => void;
  onDismissDirectPrompt?: () => void;
  overridePeek?: boolean;
  onToggleOverridePeek?: () => void;
  inlineAiRecallNudgeSeen?: boolean;
  onInlineAiRecallNudgeShown?: () => void;
  safeBounds?: SafeViewportBounds;
  highlightedInstanceRects?: Array<{ vreId?: string; top: number; left: number; width: number; height: number }>;
  selectedToolbarBounds?: SimpleRect | null;
  agentActive?: boolean;
  onJumpToSource?: (node: FiberNodeInfo) => void;
  onQuickInsertGhost?: (preset: GhostQuickInsertPreset, targetVreId: string) => void;
  onSnapGap?: (vreId: string, px: number) => void;
}

type ResizeDir = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

const HANDLE_CURSORS: Record<ResizeDir, string> = {
  nw: 'nwse-resize',
  n: 'ns-resize',
  ne: 'nesw-resize',
  e: 'ew-resize',
  se: 'nwse-resize',
  s: 'ns-resize',
  sw: 'nesw-resize',
  w: 'ew-resize',
};

const HANDLE_LABELS: Record<ResizeDir, string> = {
  nw: 'Resize top-left corner',
  n: 'Resize top edge',
  ne: 'Resize top-right corner',
  e: 'Resize right edge',
  se: 'Resize bottom-right corner',
  s: 'Resize bottom edge',
  sw: 'Resize bottom-left corner',
  w: 'Resize left edge',
};

const HANDLE_POSITIONS: Record<ResizeDir, React.CSSProperties> = {
  nw: { top: -10, left: -10 },
  n: { top: -10, left: '50%', transform: 'translateX(-50%)' },
  ne: { top: -10, right: -10 },
  e: { top: '50%', right: -10, transform: 'translateY(-50%)' },
  se: { bottom: -10, right: -10 },
  s: { bottom: -10, left: '50%', transform: 'translateX(-50%)' },
  sw: { bottom: -10, left: -10 },
  w: { top: '50%', left: -10, transform: 'translateY(-50%)' },
};

export const CanvasOverlay: React.FC<CanvasOverlayProps> = ({
  studioMode = 'design',
  viewportMode = 'full',
  hoveredNode,
  selectedNode,
  isManipulating = false,
  comments,
  zIndices = [],
  overflows = [],
  allPins = [],
  editedVreIds = [],
  editedMeta = [],
  hasTailwindDeltas,
  activeTool = 'select',
  openCommentTrigger = 0,
  closeCommentTrigger = 0,
  onCommentOpenChange,
  onSelectBreadcrumb,
  onResize,
  onMoveOffset,
  onFlexReorder,
  onGroupedDragWarning,
  onAdjustRadius,
  onAdjustGap,
  onAdjustPadding,
  multiSelectedRects = [],
  onStartInlineEdit,
  onAddComment,
  onDeleteComment,
  onToggleResolveComment,
  onCopyTailwind,
  onDeleteSelected,
  onGestureStart,
  hideActionBar = false,
  stagedReviewPill = null,
  ghostPreviewSlot = null,
  directPromptNode = null,
  directPromptState = { phase: 'idle', appliedCount: 0, errorMessage: null },
  directPromptScopeBadge = null,
  hasAiApiKey = true,
  onAiApiKeySaved,
  onSubmitDirectPrompt,
  onStopDirectPrompt,
  onUndoDirectPrompt,
  onResetDirectPromptState,
  onDismissDirectPrompt,
  overridePeek = false,
  onToggleOverridePeek,
  inlineAiRecallNudgeSeen = false,
  onInlineAiRecallNudgeShown,
  safeBounds,
  highlightedInstanceRects = [],
  selectedToolbarBounds = null,
  agentActive = false,
  onJumpToSource,
  onQuickInsertGhost,
  onSnapGap,
}) => {
  const [ghostMenuOpen, setGhostMenuOpen] = useState(false);
  const [edgePadReadout, setEdgePadReadout] = useState<string | null>(null);
  const [isScrolling, setIsScrolling] = useState(false);
  const scrollTimerRef = useRef<number | null>(null);

  // Shift + Wheel nested layer stepper (peel up/down DOM tree)
  useEffect(() => {
    if (!selectedNode?.vreId) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.shiftKey || Math.abs(e.deltaY) < 4) return;
      const curEl = safeQueryVreElement(selectedNode.vreId);
      if (!curEl) return;
      const nextEl = stepLayerInTree(curEl, e.deltaY < 0 ? 'parent' : 'child');
      if (!nextEl) return;
      const nextId = nextEl.getAttribute('data-vre-id');
      if (!nextId) return;
      e.preventDefault();
      onSelectBreadcrumb(nextId);
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, [selectedNode?.vreId, onSelectBreadcrumb]);
  useEffect(() => {
    const onScroll = () => {
      setIsScrolling(true);
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = window.setTimeout(() => {
        scrollTimerRef.current = null;
        setIsScrolling(false);
      }, 140);
    };
    window.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      if (scrollTimerRef.current) {
        window.clearTimeout(scrollTimerRef.current);
        scrollTimerRef.current = null;
      }
    };
  }, []);
  const [stagedPillRect, setStagedPillRect] = useState<DOMRect | null>(null);
  const [directPromptDraft, setDirectPromptDraft] = useState('');
  const [directPromptRect, setDirectPromptRect] = useState<DOMRect | null>(null);
  const [directPillSize, setDirectPillSize] = useState<{ width: number; height: number }>({
    width: 320,
    height: 82,
  });
  const directInputRef = useRef<HTMLInputElement | null>(null);
  const directPillRef = useRef<HTMLDivElement | null>(null);
  const directDraftRef = useRef('');
  const directDraftCacheRef = useRef<Map<string, CachedDraftEntry>>(new Map());
  const directHistoryRef = useRef<string[]>([]);
  const directHistoryIndexRef = useRef(-1);
  const directHistorySavedDraftRef = useRef('');
  const directPromptOpenCountRef = useRef(0);
  const lastDirectPromptVreIdRef = useRef<string | null>(null);
  const [showRecallHint, setShowRecallHint] = useState(false);
  const [pendingKeyPrompt, setPendingKeyPrompt] = useState<string | null>(null);
  const recallNudgeSeenRef = useRef(inlineAiRecallNudgeSeen);
  recallNudgeSeenRef.current = inlineAiRecallNudgeSeen;
  const onRecallNudgeShownRef = useRef(onInlineAiRecallNudgeShown);
  onRecallNudgeShownRef.current = onInlineAiRecallNudgeShown;
  directDraftRef.current = directPromptDraft;
  const [ghostSlotRect, setGhostSlotRect] = useState<{
    top: number;
    left: number;
    width: number;
    height: number;
  } | null>(null);
  const [dragMode, setDragMode] = useState<'transform' | 'flex_grid'>('transform');
  const [dropPreviewIndex, setDropPreviewIndex] = useState<number | null>(null);
  const [commentOpen, setCommentOpen] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [handleTip, setHandleTip] = useState<string | null>(null);
  const [cursorHud, setCursorHud] = useState<{ x: number; y: number; label: string } | null>(null);
  const [editedDots, setEditedDots] = useState<Array<{ vreId: string; top: number; left: number }>>([]);
  const [altHeld, setAltHeld] = useState(false);
  const [localDragging, setLocalDragging] = useState(false);
  const [pointerInSelected, setPointerInSelected] = useState(false);
  const selectedRectRef = useRef<{ top: number; left: number; width: number; height: number } | null>(null);
  const [liveGuides, setLiveGuides] = useState<{
    spacingGuides: DistanceGuideSegment[];
    alignmentLines: AlignmentSnapLine[];
  }>({ spacingGuides: [], alignmentLines: [] });
  const dragClearTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const vreId = stagedReviewPill?.vreId;
    if (!vreId) {
      setStagedPillRect(null);
      return;
    }
    let rafId = 0;
    const updateRect = () => {
      const el = safeQueryVreElement(vreId);
      if (!el) {
        setStagedPillRect(null);
        return;
      }
      setStagedPillRect(el.getBoundingClientRect());
    };
    const schedule = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        updateRect();
      });
    };
    updateRect();
    const el = safeQueryVreElement(vreId);
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    const mo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver((mutations) => {
            const hasPageChange = mutations.some((m) => {
              const target = m.target instanceof Element ? m.target : m.target.parentElement;
              return !target?.closest('[data-morph-ignore="true"], #visual-react-editor-root');
            });
            if (hasPageChange) schedule();
          })
        : null;
    if (el) {
      ro?.observe(el);
      mo?.observe(el, {
        attributes: true,
        attributeFilter: ['style', 'class'],
        subtree: false,
      });
      if (el.parentElement) {
        ro?.observe(el.parentElement);
      }
    }
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [stagedReviewPill?.vreId]);

  useEffect(() => {
    if (!directPromptNode) {
      lastDirectPromptVreIdRef.current = null;
      setShowRecallHint(false);
      setPendingKeyPrompt(null);
      setDirectPromptDraft('');
      setDirectPromptRect(null);
      directHistoryIndexRef.current = -1;
      directHistorySavedDraftRef.current = '';
      return;
    }
    const targetVreId = directPromptNode.vreId;
    if (lastDirectPromptVreIdRef.current !== targetVreId) {
      lastDirectPromptVreIdRef.current = targetVreId;
      directPromptOpenCountRef.current += 1;
      if (
        directPromptOpenCountRef.current >= 2 &&
        directHistoryRef.current.length > 0 &&
        !recallNudgeSeenRef.current
      ) {
        setShowRecallHint(true);
        onRecallNudgeShownRef.current?.();
      } else {
        setShowRecallHint(false);
      }
    }
    const restored = getCachedDraft(directDraftCacheRef.current, targetVreId);
    setDirectPromptDraft(restored);
    directHistoryIndexRef.current = -1;
    directHistorySavedDraftRef.current = restored;

    const updateRect = () => {
      const el = safeQueryVreElement(targetVreId);
      setDirectPromptRect(el ? el.getBoundingClientRect() : null);
    };
    updateRect();

    const onOutsidePointerDown = (e: PointerEvent) => {
      const pill = directPillRef.current;
      if (!pill) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (path.includes(pill) || (e.target instanceof Node && pill.contains(e.target))) {
        return;
      }
      setCachedDraft(directDraftCacheRef.current, targetVreId, directDraftRef.current);
      onDismissDirectPrompt?.();
    };

    window.addEventListener('scroll', updateRect, { passive: true, capture: true });
    window.addEventListener('resize', updateRect, { passive: true });
    window.addEventListener('pointerdown', onOutsidePointerDown, true);
    return () => {
      window.removeEventListener('scroll', updateRect, { capture: true });
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('pointerdown', onOutsidePointerDown, true);
    };
  }, [directPromptNode, onDismissDirectPrompt]);

  useEffect(() => {
    if (!directPromptNode || directPromptState.phase !== 'idle') return;
    const focusTimer = window.setTimeout(() => {
      directInputRef.current?.focus();
    }, 10);
    return () => window.clearTimeout(focusTimer);
  }, [directPromptNode, directPromptState.phase]);

  useEffect(() => {
    if (!directPromptNode || !directPillRef.current) return;
    const el = directPillRef.current;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        setDirectPillSize((prev) =>
          Math.abs(prev.width - r.width) < 1 && Math.abs(prev.height - r.height) < 1
            ? prev
            : { width: Math.round(r.width), height: Math.round(r.height) }
        );
      }
    };
    measure();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(measure);
      ro.observe(el);
      return () => ro.disconnect();
    }
    return undefined;
  }, [directPromptNode, directPromptState.phase, directPromptDraft, directPromptScopeBadge]);

  useEffect(() => {
    if (!ghostPreviewSlot) {
      setGhostSlotRect(null);
      return;
    }
    const resolveTargetSection = (): HTMLElement | null => {
      if (ghostPreviewSlot.targetVreId) {
        const direct = safeQueryVreElement(ghostPreviewSlot.targetVreId);
        if (direct) return direct;
      }
      const hint = `${ghostPreviewSlot.sectionLabel} ${ghostPreviewSlot.title}`.toLowerCase();
      const candidates = Array.from(
        document.querySelectorAll<HTMLElement>('main section, section, header, main > div, [role="region"]')
      ).filter(
        (el) =>
          !el.closest('#visual-react-editor-root, [data-morph-ignore="true"]') &&
          el.getBoundingClientRect().height >= 48 &&
          el.getBoundingClientRect().width >= 240
      );
      if (/hero|headline|above the fold|above-the-fold/.test(hint)) {
        const h1 = document.querySelector<HTMLElement>('main h1, h1');
        const heroWrap = h1?.closest('section, header, main > div') as HTMLElement | null;
        if (heroWrap) return heroWrap;
      }
      if (/nav|header|top bar/.test(hint)) {
        const nav = document.querySelector<HTMLElement>('header, nav');
        if (nav) return nav;
      }
      if (/footer/.test(hint)) {
        const footer = document.querySelector<HTMLElement>('footer');
        if (footer) return footer;
      }
      if (/pricing|plan|tier/.test(hint)) {
        const matched = candidates.find((el) => /pricing|plan|tier|month|annual/i.test(el.textContent || ''));
        if (matched) return matched;
      }
      if (/proof|testimonial|logo|trust|customer/.test(hint)) {
        const matched = candidates.find((el) => /trust|customer|logo|review|testimonial|rated/i.test(el.textContent || ''));
        if (matched) return matched;
      }
      if (/bento|feature|grid|metric|stat|kpi/.test(hint)) {
        const matched = candidates.find((el) => /feature|metric|stat|capability|grid|overview/i.test(el.textContent || ''));
        if (matched) return matched;
      }
      return candidates[0] ?? document.querySelector<HTMLElement>('main') ?? null;
    };

    const measure = () => {
      const target = resolveTargetSection();
      if (!target) {
        setGhostSlotRect(null);
        return;
      }
      const r = target.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const height = Math.max(
        112,
        Math.min(
          ghostPreviewSlot.variant === 'social-proof' ? 116 : 240,
          Math.round(r.height > 80 ? r.height : 180)
        )
      );
      const top = Math.max(56, Math.min(vh - height - 20, Math.round(r.top)));
      const left = Math.max(16, Math.min(vw - 280, Math.round(r.left)));
      const width = Math.max(240, Math.min(vw - left - 16, Math.round(r.width)));
      setGhostSlotRect({ top, left, width, height });
    };

    measure();
    window.addEventListener('scroll', measure, { passive: true, capture: true });
    window.addEventListener('resize', measure, { passive: true });
    return () => {
      window.removeEventListener('scroll', measure, { capture: true });
      window.removeEventListener('resize', measure);
    };
  }, [ghostPreviewSlot]);

  const lastHandledTriggerRef = useRef(0);
  const lastCloseTriggerRef = useRef(0);
  const prevVreIdRef = useRef<string | null>(selectedNode?.vreId ?? null);

  const startDragPulse = () => {
    if (dragClearTimerRef.current !== null) {
      window.clearTimeout(dragClearTimerRef.current);
      dragClearTimerRef.current = null;
    }
    setLocalDragging(true);
  };

  const endDragPulse = () => {
    if (dragClearTimerRef.current !== null) {
      window.clearTimeout(dragClearTimerRef.current);
    }
    dragClearTimerRef.current = window.setTimeout(() => {
      dragClearTimerRef.current = null;
      setLocalDragging(false);
    }, 150);
  };

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt' || e.altKey) setAltHeld(true);
      if (e.key === 'Escape') {
        setCursorHud(null);
        setHandleTip(null);
      }
    };
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Alt' || !e.altKey) setAltHeld(false);
    };
    const onMouseMove = (e: MouseEvent) => {
      setAltHeld(e.altKey);
    };
    const onBlur = () => {
      setAltHeld(false);
      setCursorHud(null);
      setHandleTip(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('mousemove', onMouseMove, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('mousemove', onMouseMove, true);
      window.removeEventListener('blur', onBlur);
      if (dragClearTimerRef.current !== null) {
        window.clearTimeout(dragClearTimerRef.current);
      }
    };
  }, []);

  const isActivelyManipulating = Boolean(isManipulating || localDragging);

  useEffect(() => {
    if (!isActivelyManipulating || !selectedNode?.vreId) {
      setLiveGuides((prev) =>
        prev.spacingGuides.length === 0 && prev.alignmentLines.length === 0
          ? prev
          : { spacingGuides: [], alignmentLines: [] }
      );
      return;
    }
    const el = safeQueryVreElement(selectedNode.vreId);
    if (!el) return;
    setLiveGuides(computeLiveAlignmentGuides(el));
  }, [
    isActivelyManipulating,
    selectedNode?.vreId,
    selectedNode?.computedBox.rect.top,
    selectedNode?.computedBox.rect.left,
    selectedNode?.computedBox.rect.width,
    selectedNode?.computedBox.rect.height,
    selectedNode?.computedBox.padding.top,
    selectedNode?.computedBox.padding.right,
    selectedNode?.computedBox.padding.bottom,
    selectedNode?.computedBox.padding.left,
    selectedNode?.computedBox.margin.top,
    selectedNode?.computedBox.margin.right,
    selectedNode?.computedBox.margin.bottom,
    selectedNode?.computedBox.margin.left,
    selectedNode?.computedBox.gap,
    selectedNode?.computedBox.borderRadius,
  ]);

  useEffect(() => {
    onCommentOpenChange?.(commentOpen);
  }, [commentOpen, onCommentOpenChange]);

  useEffect(() => {
    if (editedVreIds.length === 0) {
      setEditedDots([]);
      return;
    }
    let rafId = 0;
    const measure = () => {
      rafId = 0;
      const next: Array<{ vreId: string; top: number; left: number }> = [];
      for (const id of editedVreIds) {
        if (selectedNode && id === selectedNode.vreId) continue;
        const el = safeQueryVreElement(id);
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (
          rect.width === 0 ||
          rect.height === 0 ||
          rect.top < 56 ||
          rect.bottom < 0 ||
          rect.top > window.innerHeight - 60 ||
          rect.right < 0 ||
          rect.left > window.innerWidth
        ) {
          continue;
        }
        next.push({ vreId: id, top: rect.top, left: rect.right });
      }
      setEditedDots((prev) => {
        if (
          prev.length === next.length &&
          prev.every(
            (p, i) =>
              p.vreId === next[i].vreId &&
              Math.abs(p.top - next[i].top) < 0.5 &&
              Math.abs(p.left - next[i].left) < 0.5
          )
        ) {
          return prev;
        }
        return next;
      });
    };
    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(measure);
    };
    measure();

    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    const mo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver((mutations) => {
            const hasPageChange = mutations.some((m) => {
              const target = m.target instanceof Element ? m.target : m.target.parentElement;
              return !target?.closest('[data-morph-ignore="true"], #visual-react-editor-root');
            });
            if (hasPageChange) schedule();
          })
        : null;

    for (const id of editedVreIds) {
      const el = safeQueryVreElement(id);
      if (el) {
        ro?.observe(el);
        mo?.observe(el, {
          attributes: true,
          attributeFilter: ['style', 'class'],
          characterData: true,
          subtree: true,
        });
      }
    }
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      ro?.disconnect();
      mo?.disconnect();
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [editedVreIds.join('|'), selectedNode?.vreId]);

  useEffect(() => {
    const curVreId = selectedNode?.vreId ?? null;
    const hasFreshTrigger = openCommentTrigger > lastHandledTriggerRef.current;
    const vreIdChanged = curVreId !== prevVreIdRef.current;
    prevVreIdRef.current = curVreId;

    if (hasFreshTrigger && selectedNode) {
      lastHandledTriggerRef.current = openCommentTrigger;
      setCommentOpen(true);
      return;
    }
    if (hasFreshTrigger && !selectedNode) {
      lastHandledTriggerRef.current = openCommentTrigger;
      setCommentOpen(false);
      return;
    }
    if (vreIdChanged) {
      setCommentOpen(false);
    }
  }, [openCommentTrigger, selectedNode?.vreId]);

  useEffect(() => {
    if (closeCommentTrigger > lastCloseTriggerRef.current) {
      lastCloseTriggerRef.current = closeCommentTrigger;
      setCommentOpen(false);
    }
  }, [closeCommentTrigger]);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    startW: number;
    startH: number;
  } | null>(null);

  const startResize = (dir: ResizeDir, e: React.PointerEvent<HTMLElement>) => {
    if (!selectedNode) return;
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget;
    const pointerId = e.pointerId;
    try {
      target.setPointerCapture?.(pointerId);
    } catch {
      // Ignore synthetic events without active pointer
    }
    onGestureStart();
    startDragPulse();

    const { width, height } = selectedNode.computedBox.rect;
    const aspect = height > 0 ? width / height : 1;
    dragRef.current = { startX: e.clientX, startY: e.clientY, startW: width, startH: height };

    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.startX;
      const dy = ev.clientY - dragRef.current.startY;
      let nextW = dragRef.current.startW;
      let nextH = dragRef.current.startH;

      if (dir.includes('e')) nextW = Math.max(16, dragRef.current.startW + dx);
      if (dir.includes('w')) nextW = Math.max(16, dragRef.current.startW - dx);
      if (dir.includes('s')) nextH = Math.max(16, dragRef.current.startH + dy);
      if (dir.includes('n')) nextH = Math.max(16, dragRef.current.startH - dy);

      if (ev.shiftKey) {
        if (dir === 'n' || dir === 's') {
          nextW = nextH * aspect;
        } else {
          nextH = nextW / aspect;
        }
      }

      const wRounded = Math.round(nextW);
      const hRounded = Math.round(nextH);
      setCursorHud({ x: ev.clientX, y: ev.clientY, label: `${wRounded} × ${hRounded}` });
      onResize(`${wRounded}px`, `${hRounded}px`, true);
    };

    const onUp = () => {
      try {
        if (target.hasPointerCapture?.(pointerId)) {
          target.releasePointerCapture?.(pointerId);
        }
      } catch {
        // Ignore release errors
      }
      dragRef.current = null;
      setCursorHud(null);
      endDragPulse();
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const handleResizeKeyDown = (dir: ResizeDir, e: React.KeyboardEvent<HTMLElement>) => {
    if (!selectedNode) return;
    if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
    e.preventDefault();
    e.stopPropagation();
    const step = e.shiftKey ? 10 : 1;
    let nextW = Math.round(selectedNode.computedBox.rect.width);
    let nextH = Math.round(selectedNode.computedBox.rect.height);
    if (e.key === 'ArrowRight' && (dir.includes('e') || dir.includes('w'))) {
      nextW = Math.max(16, nextW + (dir.includes('e') ? step : -step));
    } else if (e.key === 'ArrowLeft' && (dir.includes('e') || dir.includes('w'))) {
      nextW = Math.max(16, nextW + (dir.includes('e') ? -step : step));
    } else if (e.key === 'ArrowDown' && (dir.includes('s') || dir.includes('n'))) {
      nextH = Math.max(16, nextH + (dir.includes('s') ? step : -step));
    } else if (e.key === 'ArrowUp' && (dir.includes('s') || dir.includes('n'))) {
      nextH = Math.max(16, nextH + (dir.includes('s') ? -step : step));
    } else {
      return;
    }
    onGestureStart();
    setHandleTip(`${nextW} × ${nextH}`);
    onResize(`${nextW}px`, `${nextH}px`, false);
    window.setTimeout(() => setHandleTip(null), 900);
  };

  const startMove = (e: React.MouseEvent) => {
    if (!selectedNode) return;
    e.preventDefault();
    e.stopPropagation();
    onGestureStart();
    startDragPulse();

    const startX = e.clientX;
    const startY = e.clientY;
    const { parentDisplay, parentFlexDirection, siblingIndex, siblingCount } = selectedNode.computedBox;
    const isFlexOrGrid = parentDisplay.includes('flex') || parentDisplay.includes('grid');
    const activeMode = isFlexOrGrid && dragMode === 'flex_grid' ? 'flex_grid' : 'transform';
    let warnedGrouped = false;

    const onMove = (ev: MouseEvent) => {
      const dx = Math.round(ev.clientX - startX);
      const dy = Math.round(ev.clientY - startY);

      if (!warnedGrouped && isFlexOrGrid && activeMode === 'transform' && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
        warnedGrouped = true;
        const parentNode = selectedNode.ancestors?.[0] ?? selectedNode.hierarchy[selectedNode.hierarchy.length - 2];
        onGroupedDragWarning?.(parentNode?.componentName || 'Parent');
      }

      if (activeMode === 'flex_grid') {
        const isRow = parentFlexDirection.startsWith('row');
        const deltaSteps = Math.round((isRow ? dx : dy) / 48);
        const targetIdx = Math.max(0, Math.min(siblingCount - 1, siblingIndex + deltaSteps));
        setDropPreviewIndex(targetIdx);
        setCursorHud({ x: ev.clientX, y: ev.clientY, label: `index ${targetIdx}` });
        onFlexReorder(
          { mode: 'flex_grid', fromIndex: siblingIndex, toIndex: targetIdx },
          String(targetIdx - siblingIndex)
        );
      } else {
        setCursorHud({ x: ev.clientX, y: ev.clientY, label: `${dx >= 0 ? '+' : ''}${dx}, ${dy >= 0 ? '+' : ''}${dy}px` });
        onMoveOffset(dx, dy, true);
      }
    };

    const onUp = () => {
      setDropPreviewIndex(null);
      setCursorHud(null);
      endDragPulse();
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('pointerup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('pointerup', onUp);
  };

  const isParentFlexOrGrid =
    selectedNode &&
    (selectedNode.computedBox.parentDisplay.includes('flex') ||
      selectedNode.computedBox.parentDisplay.includes('grid'));

  const frameWidth = viewportMode === 'tablet' ? 768 : viewportMode === 'mobile' ? 390 : null;
  const winW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const winH = typeof window !== 'undefined' ? window.innerHeight : 800;
  const frameLeft = frameWidth ? Math.max(0, Math.round((winW - frameWidth) / 2)) : 0;
  const frameRight = frameWidth ? Math.min(winW, frameLeft + frameWidth) : winW;
  const rawRect = selectedNode?.computedBox.rect;
  const rect = rawRect
    ? frameWidth
      ? (() => {
          const clampedLeft = Math.max(frameLeft, Math.min(frameRight - 4, rawRect.left));
          const clampedRight = Math.min(frameRight, rawRect.left + rawRect.width);
          return {
            top: rawRect.top,
            left: clampedLeft,
            width: Math.max(4, clampedRight - clampedLeft),
            height: rawRect.height,
          };
        })()
      : rawRect
    : undefined;
  selectedRectRef.current = rect ?? null;
  const showDirectHandles =
    pointerInSelected ||
    Boolean(handleTip) ||
    (hoveredNode != null && selectedNode != null && hoveredNode.vreId === selectedNode.vreId);

  useEffect(() => {
    if (!selectedNode) {
      setPointerInSelected(false);
      return;
    }
    const onMove = (e: MouseEvent) => {
      const r = selectedRectRef.current;
      if (!r) {
        setPointerInSelected(false);
        return;
      }
      const pad = 10;
      const inside =
        e.clientX >= r.left - pad &&
        e.clientX <= r.left + r.width + pad &&
        e.clientY >= r.top - pad &&
        e.clientY <= r.top + r.height + pad;
      setPointerInSelected((prev) => (prev === inside ? prev : inside));
    };
    window.addEventListener('mousemove', onMove, { passive: true });
    return () => window.removeEventListener('mousemove', onMove);
  }, [selectedNode?.vreId]);

  const isSmallForPath = rect ? rect.width < 110 || rect.height < 28 : false;
  const isMicroSelected = rect ? rect.width < 64 || rect.height < 40 : false;
  const isSelectedOffscreen = rect
    ? getAnchorViewportVisibility(rect, winW, typeof window !== 'undefined' ? window.innerHeight : 800) !== 'visible'
    : false;
  const placePathBelow = rect ? rect.top < 36 : false;

  // Hover-vs-Selection tag anti-collision: flip or hide hover tag when it intersects the active toolbar/breadcrumb
  const hoverTagPlacement: 'above' | 'below' | 'hidden' = (() => {
    if (!hoveredNode) return 'hidden';
    const hr = hoveredNode.computedBox.rect;
    const tagWidth = Math.max(96, Math.min(260, hoveredNode.componentName.length * 7.2 + 76));
    const tagHeight = 22;
    const aboveBox: SimpleRect = {
      left: hr.left,
      top: hr.top - tagHeight - 4,
      right: hr.left + tagWidth,
      bottom: hr.top - 4,
      width: tagWidth,
      height: tagHeight,
    };
    const belowBox: SimpleRect = {
      left: hr.left,
      top: hr.top + hr.height + 4,
      right: hr.left + tagWidth,
      bottom: hr.top + hr.height + 4 + tagHeight,
      width: tagWidth,
      height: tagHeight,
    };
    const prefersBelow = hr.top < 40;
    const collidesAbove =
      aboveBox.top < 4 || (selectedToolbarBounds ? rectIntersects(aboveBox, selectedToolbarBounds) : false);
    const collidesBelow = selectedToolbarBounds ? rectIntersects(belowBox, selectedToolbarBounds) : false;

    if (prefersBelow) {
      if (!collidesBelow) return 'below';
      if (!collidesAbove) return 'above';
      return 'hidden';
    }
    if (!collidesAbove) return 'above';
    if (!collidesBelow) return 'below';
    return 'hidden';
  })();
  const hoverPlaceBelow = hoverTagPlacement === 'below';
  const hoverTagOffsetX = hoveredNode
    ? Math.min(Math.max(8, winW - 180), Math.max(8, hoveredNode.computedBox.rect.left)) -
      hoveredNode.computedBox.rect.left
    : 0;

  return (
    <div
      data-active-tool={activeTool}
      className="pointer-events-none fixed inset-0"
      style={{ zIndex: Z_LAYERS.CANVAS_OVERLAY }}
    >
      {/* Z-Index & Overflow Debug Overlays */}
      {zIndices.map((z) => (
        <div
          key={`z-${z.vreId}`}
          className="fixed border border-emerald-400/50"
          style={{ top: z.rect.top, left: z.rect.left, width: z.rect.width, height: z.rect.height }}
        >
          <span className="absolute right-0 top-0 rounded-bl bg-emerald-600 px-1 py-0.2 font-mono text-[11px] font-bold text-white">
            z:{z.zIndex}
          </span>
        </div>
      ))}
      {overflows.map((ov) => (
        <div
          key={`ov-${ov.vreId}`}
          className="fixed border-2 border-dashed border-figma-red bg-figma-red/10"
          style={{ top: ov.rect.top, left: ov.rect.left, width: ov.rect.width, height: ov.rect.height }}
        >
          <span className="absolute left-0 top-0 rounded-br bg-figma-red px-1.5 py-0.5 font-mono text-[11px] font-bold text-white">
            +{ov.overflowX}px overflow
          </span>
        </div>
      ))}

      {/* On-Canvas Edited Dots (clickable, visible even when inspector is closed) */}
      {editedDots.map((dot) => {
        if (dot.top < 0 || dot.top > winH || dot.left < frameLeft || dot.left > frameRight) {
          return null;
        }
        const meta = editedMeta.find((m) => m.vreId === dot.vreId);
        const label = meta?.label ?? 'Edited in Morph — click to select';
        return (
          <button
            key={`edited-${dot.vreId}`}
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onSelectBreadcrumb(dot.vreId);
            }}
            aria-label={label}
            title={label}
            style={{ top: Math.max(2, dot.top - 5), left: Math.max(2, dot.left - 5) }}
            className="pointer-events-auto fixed h-2.5 w-2.5 cursor-pointer rounded-full bg-emerald-400 ring-2 ring-emerald-950/70 shadow-[0_0_8px_rgba(52,211,153,0.9)] transition-transform hover:scale-125"
          />
        );
      })}

      {/* Numbered Annotate Mode Pins (single circular badge per node, clamped to viewport frame) */}
      {studioMode === 'annotate' &&
        allPins.map((pin) => {
          if (pin.top < 0 || pin.top > winH || pin.left < frameLeft || pin.left > frameRight) {
            return null;
          }
          const clampedLeft = Math.max(frameLeft + 4, Math.min(frameRight - 22, pin.left - 9));
          return (
            <div
              key={`pin-${pin.vreId}-${pin.pinNumber}`}
              title={pin.text}
              style={{ top: Math.max(4, pin.top - 9), left: clampedLeft }}
              className="fixed flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full border border-white bg-[#B45309] px-1 text-[11px] font-bold leading-none text-white shadow-lg"
            >
              {pin.pinNumber}
            </div>
          );
        })}

      {/* Dev Mode Any-to-Any Redlines (suppressed while Alt-hover measures live) */}
      {studioMode === 'dev' &&
        !altHeld &&
        selectedNode &&
        hoveredNode &&
        hoveredNode.vreId !== selectedNode.vreId &&
        computeAnyToAnyRedlines(selectedNode.computedBox.rect, hoveredNode.computedBox.rect).map((seg, i) => {
          const isVert = Math.abs(seg.x2 - seg.x1) < 1;
          const left = Math.min(seg.x1, seg.x2);
          const top = Math.min(seg.y1, seg.y2);
          const len = isVert ? Math.abs(seg.y2 - seg.y1) : Math.abs(seg.x2 - seg.x1);
          return (
            <div
              key={`rl-${i}`}
              className={`fixed ${seg.kind === 'align' ? 'border-t border-dashed border-emerald-400' : 'bg-figma-red'}`}
              style={{
                left,
                top,
                width: isVert ? 1 : len,
                height: isVert ? len : 1,
              }}
            >
              {seg.kind !== 'align' && (
                <span
                  className="absolute whitespace-nowrap rounded bg-figma-red px-1 py-0.5 font-mono text-[11px] font-semibold text-white shadow"
                  style={{
                    top: isVert ? len / 2 - 8 : -18,
                    left: isVert ? 6 : len / 2 - 20,
                  }}
                >
                  {seg.distance}px · {seg.tailwindToken}
                </span>
              )}
            </div>
          );
        })}

      {/* Alt-Hover Target Outline + Live Redline Distance Guides */}
      {altHeld &&
        selectedNode &&
        hoveredNode &&
        hoveredNode.vreId !== selectedNode.vreId && (
          <>
            <div
              data-morph-guide="alt-target"
              className="fixed border border-pink-500 bg-pink-500/5"
              style={{
                top: hoveredNode.computedBox.rect.top,
                left: hoveredNode.computedBox.rect.left,
                width: hoveredNode.computedBox.rect.width,
                height: hoveredNode.computedBox.rect.height,
              }}
            >
              {hoverTagPlacement !== 'hidden' && (
                <div
                  style={{ left: hoverTagOffsetX }}
                  className={`absolute flex items-center gap-1 whitespace-nowrap rounded bg-pink-600 px-1.5 py-0.5 text-[11px] font-medium text-white shadow-md transition-opacity duration-[100ms] ${
                    hoverPlaceBelow ? 'top-full mt-1' : '-top-6'
                  } ${isScrolling ? 'opacity-0' : 'opacity-100'}`}
                >
                  <span>{hoveredNode.componentName}</span>
                  <span className="font-mono text-[11px] text-white/85 tabular-nums">
                    {Math.round(hoveredNode.computedBox.rect.width)} × {Math.round(hoveredNode.computedBox.rect.height)}
                  </span>
                </div>
              )}
            </div>
            {computeRectDistanceGuides(selectedNode.computedBox.rect, hoveredNode.computedBox.rect).map((g, i) => {
              const isVert = g.direction === 'top' || g.direction === 'bottom';
              const left = Math.min(g.x1, g.x2);
              const top = Math.min(g.y1, g.y2);
              const len = isVert ? Math.abs(g.y2 - g.y1) : Math.abs(g.x2 - g.x1);
              return (
                <React.Fragment key={`alt-g-${g.direction}-${i}`}>
                  {g.helper && (() => {
                    const hVert = Math.abs(g.helper.x2 - g.helper.x1) < 1;
                    return (
                      <div
                        className="fixed border-pink-400/75"
                        style={{
                          left: Math.min(g.helper.x1, g.helper.x2),
                          top: Math.min(g.helper.y1, g.helper.y2),
                          width: hVert ? 0 : Math.abs(g.helper.x2 - g.helper.x1),
                          height: hVert ? Math.abs(g.helper.y2 - g.helper.y1) : 0,
                          borderLeftWidth: hVert ? 1 : 0,
                          borderTopWidth: hVert ? 0 : 1,
                          borderStyle: 'dashed',
                        }}
                      />
                    );
                  })()}
                  <div
                    data-morph-guide="distance"
                    className="fixed bg-pink-500"
                    style={{
                      left,
                      top,
                      width: isVert ? 1 : len,
                      height: isVert ? len : 1,
                    }}
                  >
                    {(() => {
                      const snap = computeSnapGapSuggestion(len, 'gap');
                      return (
                        <span
                          className="pointer-events-auto absolute flex items-center gap-1 whitespace-nowrap rounded bg-pink-600 px-1.5 py-[1px] font-mono text-[11px] font-semibold text-white shadow tabular-nums"
                          style={
                            isVert
                              ? { top: Math.max(0, len / 2 - 9), left: 6 }
                              : { top: -20, left: Math.max(-8, len / 2 - 18) }
                          }
                        >
                          <span>{snap.isOnScale ? g.label : snap.label}</span>
                          {!snap.isOnScale && onSnapGap && selectedNode && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onSnapGap(selectedNode.vreId, snap.nearestPx);
                              }}
                              className="rounded bg-white/20 px-1 text-[11px] font-semibold text-white hover:bg-white/35"
                            >
                              Snap
                            </button>
                          )}
                        </span>
                      );
                    })()}
                  </div>
                </React.Fragment>
              );
            })}
          </>
        )}

      {/* Hover Bounding Box (hidden while Alt-hover shows the pink target outline) */}
      {!altHeld && hoveredNode && hoveredNode.vreId !== selectedNode?.vreId && (
        <div
          className="fixed border border-dashed border-figma-blue bg-figma-blue/5 transition-[transform,opacity] duration-75"
          style={{
            top: hoveredNode.computedBox.rect.top,
            left: hoveredNode.computedBox.rect.left,
            width: hoveredNode.computedBox.rect.width,
            height: hoveredNode.computedBox.rect.height,
          }}
        >
          {hoverTagPlacement !== 'hidden' && (
            <div
              style={{ left: hoverTagOffsetX }}
              className={`absolute flex items-center gap-1 whitespace-nowrap rounded bg-figma-violet px-1.5 py-0.5 text-[11px] font-medium text-white shadow-md transition-opacity duration-[100ms] ${
                hoverPlaceBelow ? 'top-full mt-1' : '-top-6'
              } ${isScrolling ? 'opacity-0' : 'opacity-100'}`}
            >
              <Diamond className="h-2.5 w-2.5 fill-current" />
              <span>{hoveredNode.componentName}</span>
              <span className="font-mono text-[11px] text-white/80">
                {Math.round(hoveredNode.computedBox.rect.width)} × {Math.round(hoveredNode.computedBox.rect.height)}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Active Selection Box (completely hidden when scrolled off-screen) */}
      {selectedNode && rect && !isSelectedOffscreen && (
        <>
          {/* Live Smart Spacing & Magenta Alignment Snap Guides (ONLY while dragging, resizing, scrubbing, or nudging) */}
          {isActivelyManipulating &&
            liveGuides.alignmentLines.map((line, i) => {
              const isVert = line.orientation === 'vertical';
              return (
                <div
                  key={`align-${i}`}
                  data-morph-guide="alignment"
                  className="fixed bg-fuchsia-500"
                  style={{
                    left: Math.min(line.x1, line.x2),
                    top: Math.min(line.y1, line.y2),
                    width: isVert ? 1 : Math.abs(line.x2 - line.x1),
                    height: isVert ? Math.abs(line.y2 - line.y1) : 1,
                  }}
                />
              );
            })}
          {isActivelyManipulating &&
            liveGuides.spacingGuides.map((g, i) => {
              const isVert = g.direction === 'top' || g.direction === 'bottom';
              const left = Math.min(g.x1, g.x2);
              const top = Math.min(g.y1, g.y2);
              const len = isVert ? Math.abs(g.y2 - g.y1) : Math.abs(g.x2 - g.x1);
              return (
                <div
                  key={`live-g-${g.direction}-${i}`}
                  data-morph-guide="distance"
                  className="fixed bg-figma-red"
                  style={{
                    left,
                    top,
                    width: isVert ? 1 : len,
                    height: isVert ? len : 1,
                  }}
                >
                  <span
                    className="absolute whitespace-nowrap rounded bg-figma-red px-1 py-[1px] font-mono text-[11px] font-semibold text-white shadow tabular-nums"
                    style={
                      isVert
                        ? { top: Math.max(0, len / 2 - 8), left: 6 }
                        : { top: -18, left: Math.max(-8, len / 2 - 14) }
                    }
                  >
                    {g.label}
                  </span>
                </div>
              );
            })}

          {(() => {
            const sem = classifySelectionSemantic(selectedNode, agentActive);
            const showLandmarkInsert = Boolean(onQuickInsertGhost && isTopLevelLandmark(selectedNode));
            const padT = parseFloat(selectedNode.computedBox.padding.top) || 0;
            const padR = parseFloat(selectedNode.computedBox.padding.right) || 0;
            const padB = parseFloat(selectedNode.computedBox.padding.bottom) || 0;
            const padL = parseFloat(selectedNode.computedBox.padding.left) || 0;
            const marT = parseFloat(selectedNode.computedBox.margin.top) || 0;
            const marR = parseFloat(selectedNode.computedBox.margin.right) || 0;
            const marB = parseFloat(selectedNode.computedBox.margin.bottom) || 0;
            const marL = parseFloat(selectedNode.computedBox.margin.left) || 0;
            const hatchColor = sem.kind === 'component' ? 'rgba(139,92,246,0.22)' : 'rgba(37,99,235,0.22)';
            const paddingHatch = `repeating-linear-gradient(-45deg, ${hatchColor}, ${hatchColor} 3px, transparent 3px, transparent 7px)`;
            const marginHatch = 'repeating-linear-gradient(-45deg, rgba(245,158,11,0.24), rgba(245,158,11,0.24) 3px, transparent 3px, transparent 7px)';

            return (
              <div
                onMouseDown={activeTool === 'move' ? startMove : undefined}
                data-morph-selection-kind={sem.kind}
                className={`group fixed ${sem.pulse ? 'animate-pulse' : ''} ${
                  activeTool === 'move' ? 'pointer-events-auto cursor-grab active:cursor-grabbing' : ''
                }`}
                style={{
                  top: rect.top,
                  left: rect.left,
                  width: rect.width,
                  height: rect.height,
                  border: `${sem.borderWidthPx}px ${sem.borderStyle} ${sem.strokeColor}`,
                }}
              >
                {/* Diagonal hatched padding overlays (visible on Alt/Option) */}
                {altHeld && padT > 0 && (
                  <div className="pointer-events-none absolute left-0 right-0 top-0" style={{ height: padT, backgroundImage: paddingHatch }} />
                )}
                {altHeld && padB > 0 && (
                  <div className="pointer-events-none absolute bottom-0 left-0 right-0" style={{ height: padB, backgroundImage: paddingHatch }} />
                )}
                {altHeld && padL > 0 && (
                  <div className="pointer-events-none absolute bottom-0 left-0 top-0" style={{ width: padL, backgroundImage: paddingHatch }} />
                )}
                {altHeld && padR > 0 && (
                  <div className="pointer-events-none absolute bottom-0 right-0 top-0" style={{ width: padR, backgroundImage: paddingHatch }} />
                )}
                {/* Diagonal hatched margin overlays (Amber, visible on Alt/Option) */}
                {altHeld && marT > 0 && (
                  <div className="pointer-events-none absolute left-0 right-0" style={{ top: -marT, height: marT, backgroundImage: marginHatch }} />
                )}
                {altHeld && marB > 0 && (
                  <div className="pointer-events-none absolute left-0 right-0" style={{ bottom: -marB, height: marB, backgroundImage: marginHatch }} />
                )}
                {altHeld && marL > 0 && (
                  <div className="pointer-events-none absolute bottom-0 top-0" style={{ left: -marL, width: marL, backgroundImage: marginHatch }} />
                )}
                {altHeld && marR > 0 && (
                  <div className="pointer-events-none absolute bottom-0 top-0" style={{ right: -marR, width: marR, backgroundImage: marginHatch }} />
                )}

                {/* 4 Interactive Padding Edge Drag Pills (top, right, bottom, left) */}
                {(['top', 'right', 'bottom', 'left'] as const).map((edge: PaddingEdge) => {
                  const isHoriz = edge === 'top' || edge === 'bottom';
                  const startPad =
                    edge === 'top' ? padT : edge === 'right' ? padR : edge === 'bottom' ? padB : padL;
                  const posStyle: React.CSSProperties =
                    edge === 'top'
                      ? { top: Math.max(4, Math.min(padT, rect.height / 3)), left: '50%', transform: 'translateX(-50%)', width: 24, height: 5, cursor: 'ns-resize' }
                      : edge === 'bottom'
                        ? { bottom: Math.max(4, Math.min(padB, rect.height / 3)), left: '50%', transform: 'translateX(-50%)', width: 24, height: 5, cursor: 'ns-resize' }
                        : edge === 'left'
                          ? { left: Math.max(4, Math.min(padL, rect.width / 3)), top: '50%', transform: 'translateY(-50%)', width: 5, height: 24, cursor: 'ew-resize' }
                          : { right: Math.max(4, Math.min(padR, rect.width / 3)), top: '50%', transform: 'translateY(-50%)', width: 5, height: 24, cursor: 'ew-resize' };
                  return (
                    <button
                      key={`pad-edge-${edge}`}
                      type="button"
                      aria-label={`Drag ${edge} padding`}
                      title={`Drag to adjust ${edge} padding`}
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        onGestureStart();
                        const startX = e.clientX;
                        const startY = e.clientY;
                        let lastSnapped = startPad;
                        const onMove = (ev: PointerEvent) => {
                          const drag = computeEdgePaddingDrag(edge, startPad, ev.clientX - startX, ev.clientY - startY);
                          lastSnapped = drag.snappedPx;
                          setEdgePadReadout(drag.label);
                          onAdjustPadding?.(drag.snappedPx, true);
                        };
                        const onUp = () => {
                          window.removeEventListener('pointermove', onMove);
                          window.removeEventListener('pointerup', onUp);
                          onAdjustPadding?.(lastSnapped, false);
                          setEdgePadReadout(null);
                        };
                        window.addEventListener('pointermove', onMove);
                        window.addEventListener('pointerup', onUp);
                      }}
                      className={`pointer-events-auto absolute rounded-full opacity-0 transition-opacity group-hover:opacity-90 focus-visible:opacity-100 ${
                        isHoriz ? 'hover:scale-y-125' : 'hover:scale-x-125'
                      }`}
                      style={{
                        ...posStyle,
                        backgroundColor: sem.strokeColor,
                      }}
                    />
                  );
                })}
                {edgePadReadout && (
                  <span
                    className="pointer-events-none absolute -bottom-11 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-[#141518] px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white shadow-lg tabular-nums"
                    style={{ border: `1px solid ${sem.strokeColor}` }}
                  >
                    {edgePadReadout}
                  </span>
                )}

                {/* Semantic top-left Component / DOM badge */}
                <span
                  className="pointer-events-none absolute -top-5 left-0 inline-flex h-[18px] items-center gap-1 whitespace-nowrap rounded-t-[4px] px-1.5 font-mono text-[11px] font-medium leading-none text-white shadow-sm"
                  style={{ backgroundColor: sem.strokeColor }}
                >
                  {sem.badgeLabel}
                </span>

                {/* Semantic top-right clickable </> source jump badge for React components */}
                {sem.showJumpBadge && (
                  <button
                    type="button"
                    aria-label={`Jump to ${selectedNode.componentName} source`}
                    title="Jump to component source in IDE"
                    onClick={(e) => {
                      e.stopPropagation();
                      onJumpToSource?.(selectedNode);
                    }}
                    className="pointer-events-auto absolute -top-5 right-0 inline-flex h-[18px] items-center gap-0.5 rounded-t-[4px] bg-[#8B5CF6] px-1.5 font-mono text-[11px] font-medium leading-none text-white shadow-sm hover:bg-[#7C3AED]"
                  >
                    <Code2 className="h-3 w-3" strokeWidth={1.75} />
                    <span>&lt;/&gt;</span>
                  </button>
                )}

                {/* Bottom centered W × H dimension pill (11px tabular-nums) */}
                <div className="pointer-events-none absolute -bottom-6 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1">
                  <span
                    className="inline-flex h-[18px] items-center whitespace-nowrap rounded-[4px] px-1.5 font-mono text-[11px] font-semibold leading-none text-white shadow-sm tabular-nums"
                    style={{ backgroundColor: sem.strokeColor }}
                  >
                    {Math.round(rect.width)} × {Math.round(rect.height)}
                  </span>
                  {showLandmarkInsert && (
                    <div className="pointer-events-auto relative">
                      <button
                        type="button"
                        aria-expanded={ghostMenuOpen}
                        aria-label="Insert Ghost Blueprint section below"
                        title="Insert section below"
                        onClick={(e) => {
                          e.stopPropagation();
                          setGhostMenuOpen((v) => !v);
                        }}
                        className="flex h-5 w-5 items-center justify-center rounded-[5px] bg-[#8B5CF6] text-white shadow-md transition-transform hover:scale-110 hover:bg-[#7C3AED]"
                      >
                        <Plus className="h-3.5 w-3.5" strokeWidth={2.25} />
                      </button>
                      {ghostMenuOpen && (
                        <div
                          className="morph-glass morph-popover-enter absolute left-1/2 top-full mt-1.5 w-44 -translate-x-1/2 rounded-[10px] p-1 text-left shadow-xl"
                          style={{ border: '1px solid var(--morph-hairline)' }}
                        >
                          {GHOST_QUICK_INSERT_PRESETS.map((preset) => (
                            <button
                              key={preset.id}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onQuickInsertGhost?.(preset, selectedNode.vreId);
                                setGhostMenuOpen(false);
                              }}
                              className="flex h-7 w-full items-center rounded-[7px] px-2 text-[11px] font-medium text-ink transition-colors hover:bg-surface-sc-highest"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
            {/* Hierarchy Breadcrumb Bar: hidden when SelectionMiniToolbar renders the unified pill */}
            {!isSmallForPath && !hideActionBar && (
              <div
                className={`pointer-events-auto absolute left-0 flex w-max max-w-[90vw] items-center gap-0.5 overflow-x-auto rounded-md border border-surface-border bg-surface-sc px-1.5 py-0.5 text-[11px] text-ink-muted shadow-xl ${
                  placePathBelow ? 'top-full mt-1.5' : 'bottom-full mb-1.5'
                }`}
              >
                {selectedNode.hierarchy.map((node, idx) => {
                  const isCurrent = idx === selectedNode.hierarchy.length - 1;
                  return (
                    <React.Fragment key={`${node.vreId}-${idx}`}>
                      {idx > 0 && <span className="shrink-0 text-ink-subtle">/</span>}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onSelectBreadcrumb(node.vreId);
                        }}
                        className={`flex shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 font-mono text-[11px] transition ${
                          isCurrent
                            ? 'bg-figma-blue font-semibold text-white'
                            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                        }`}
                      >
                        {isCurrent && <Diamond className="h-2.5 w-2.5 shrink-0 fill-current" />}
                        {node.componentName}
                      </button>
                    </React.Fragment>
                  );
                })}
                <span className="ml-1 shrink-0 whitespace-nowrap border-l border-surface-border pl-1.5 font-mono text-[11px] font-semibold text-sky-300 tabular-nums">
                  {Math.round(rect.width)} × {Math.round(rect.height)}
                </span>
              </div>
            )}

            {/* Quick Action Bar (suppressed when SelectionMiniToolbar handles quick actions or in Dev mode) */}
            {studioMode !== 'dev' && !hideActionBar && (
            <div
              className={`pointer-events-auto absolute flex w-max max-w-[90vw] items-center gap-0.5 overflow-x-auto rounded-lg border border-surface-border bg-surface-sc p-1 shadow-xl ${
                placePathBelow && !isSmallForPath
                  ? 'left-0 top-full mt-9'
                  : 'left-0 top-full mt-1.5'
              }`}
            >
              <button
                type="button"
                onMouseDown={startMove}
                title={dragMode === 'flex_grid' ? 'Drag to reorder sibling' : 'Drag to offset transform'}
                className="flex cursor-grab items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium text-[var(--morph-primary-fg)] hover:bg-surface-hover active:cursor-grabbing"
              >
                <Move className="h-3 w-3 shrink-0" />
                <span>{dragMode === 'flex_grid' ? 'Reorder' : 'Move'}</span>
              </button>
              {isParentFlexOrGrid && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setDragMode((m) => (m === 'transform' ? 'flex_grid' : 'transform'));
                  }}
                  aria-label="Toggle Transform Offset vs Flex/Grid Reorder"
                  title="Toggle Transform Offset vs Flex/Grid Reorder"
                  className="rounded-md p-1 text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <ArrowLeftRight className="h-3 w-3" />
                </button>
              )}
              {selectedNode.textContent !== null && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onStartInlineEdit();
                  }}
                  title="Edit inline text (T or double-click)"
                  className="flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium text-ink-muted transition hover:bg-surface-hover hover:text-ink"
                >
                  <Type className="h-3 w-3 shrink-0" />
                  <span>Edit</span>
                </button>
              )}
              {hasTailwindDeltas && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onCopyTailwind();
                  }}
                  title="Copy mapped Tailwind classes"
                  className="flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium text-[var(--morph-primary-fg)] transition hover:bg-figma-blue/15"
                >
                  <Copy className="h-3 w-3 shrink-0" />
                  <span>Copy TW</span>
                </button>
              )}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCommentOpen((v) => !v);
                }}
                title="Add comment for AI agent (C)"
                className={`flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium transition ${
                  commentOpen || comments.length > 0
                    ? 'bg-figma-blue/15 text-[var(--morph-primary-fg)]'
                    : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                }`}
              >
                <MessageSquarePlus className="h-3 w-3 shrink-0" />
                <span>{comments.length > 0 ? comments.length : 'Comment'}</span>
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onDeleteSelected();
                }}
                title="Delete / Hide element (Del)"
                className="flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-medium text-[var(--morph-danger-fg)] transition hover:bg-figma-red/15"
              >
                <Trash2 className="h-3 w-3 shrink-0" />
                <span>Hide</span>
              </button>
            </div>
            )}

            {/* Canvas Comment Pin + Inline Popover (deduplicated against Annotate mode pin) */}
            {comments.length > 0 &&
              !commentOpen &&
              !(studioMode === 'annotate' && allPins.some((p) => p.vreId === selectedNode?.vreId)) && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCommentOpen(true);
                }}
                title={`${comments.length} comment(s)`}
                className="pointer-events-auto absolute -right-2.5 -top-2.5 flex h-[18px] min-w-[18px] shrink-0 items-center justify-center rounded-full border border-white bg-figma-blue px-1 text-[11px] font-bold leading-none text-white shadow-md"
              >
                {comments.length}
              </button>
            )}

            {commentOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                className="pointer-events-auto morph-enter absolute left-0 top-full z-20 mt-8 w-[272px] rounded-2xl bg-surface-sc p-3 text-ink shadow-2xl ring-1 ring-outline-variant"
              >
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[-0.01em] text-ink">
                    <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />
                    <span>Agent Comments</span>
                    <span className="rounded-full bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted tabular-nums">
                      {comments.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setCommentOpen(false)}
                    aria-label="Close comment popover"
                    className="flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-surface-sc-high hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
                {comments.length > 0 && (
                  <div className="mb-2 max-h-28 space-y-1.5 overflow-y-auto pr-0.5">
                    {comments.map((c) => (
                      <div
                        key={c.id}
                        className="group flex items-start justify-between gap-1.5 rounded-xl bg-surface-sc-high px-2.5 py-1.5 text-[11px] leading-snug text-ink"
                      >
                        <span
                          className={`min-w-0 flex-1 break-words ${
                            c.resolved ? 'line-through text-ink-subtle' : ''
                          }`}
                        >
                          {c.text}
                        </span>
                        <div className="mt-0.5 flex shrink-0 items-center gap-0.5">
                          {onToggleResolveComment && (
                            <button
                              type="button"
                              onClick={() => onToggleResolveComment(c.id)}
                              aria-label={c.resolved ? 'Reopen comment' : 'Resolve comment'}
                              title={c.resolved ? 'Reopen' : 'Resolve'}
                              className={`flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded-md transition-colors hover:bg-surface-sc-highest ${
                                c.resolved ? 'text-[var(--morph-emerald-fg)]' : 'text-ink-subtle hover:text-[var(--morph-emerald-fg)]'
                              }`}
                            >
                              <Check className="h-3 w-3" strokeWidth={2.25} />
                            </button>
                          )}
                          {onDeleteComment && (
                            <button
                              type="button"
                              onClick={() => onDeleteComment(c.id)}
                              aria-label="Delete comment"
                              title="Delete"
                              className="flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded-md text-ink-subtle transition-colors hover:bg-surface-sc-highest hover:text-[var(--morph-danger-fg)]"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
                <div className="flex items-center gap-1.5 rounded-full bg-surface-sc-high p-1 ring-1 ring-outline-variant focus-within:ring-primary/60">
                  <input
                    type="text"
                    autoFocus
                    placeholder="Add note for AI agent..."
                    value={commentDraft}
                    onChange={(e) => setCommentDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && commentDraft.trim()) {
                        onAddComment(commentDraft.trim());
                        setCommentDraft('');
                      } else if (e.key === 'Escape') {
                        setCommentOpen(false);
                      }
                    }}
                    className="min-w-0 flex-1 bg-transparent px-2.5 py-1 text-[11px] text-ink outline-none placeholder:text-ink-subtle"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!commentDraft.trim()) return;
                      onAddComment(commentDraft.trim());
                      setCommentDraft('');
                    }}
                    disabled={!commentDraft.trim()}
                    aria-label="Send comment"
                    className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary text-white transition-colors hover:bg-primary-hover disabled:opacity-35"
                  >
                    <Send className="h-3 w-3" />
                  </button>
                </div>
              </div>
            )}

            {dropPreviewIndex !== null && (
              <div className="absolute -bottom-6 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-figma-blue px-2 py-0.5 text-[11px] font-semibold text-white shadow">
                Index {dropPreviewIndex}
              </div>
            )}

            {/* Multi-select subtle outlines on additional selected nodes */}
            {multiSelectedRects.map((m) => (
              <div
                key={`multi-${m.vreId}`}
                className="pointer-events-none fixed border border-dashed border-[#2563EB]/70 bg-[#2563EB]/[0.05]"
                style={{ top: m.rect.top, left: m.rect.left, width: m.rect.width, height: m.rect.height }}
              />
            ))}

            {/* 8-Point Figma Resize Handles (20x20px invisible hit target around crisp 8x8px dot) */}
            {(Object.keys(HANDLE_POSITIONS) as ResizeDir[]).map((dir) => (
              <div
                key={dir}
                role="separator"
                tabIndex={0}
                aria-label={HANDLE_LABELS[dir]}
                aria-orientation={dir === 'n' || dir === 's' ? 'horizontal' : 'vertical'}
                onPointerDown={(e) => startResize(dir, e)}
                onKeyDown={(e) => handleResizeKeyDown(dir, e)}
                style={{
                  ...HANDLE_POSITIONS[dir],
                  cursor: HANDLE_CURSORS[dir],
                }}
                className="pointer-events-auto absolute flex h-5 w-5 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <span
                  aria-hidden="true"
                  className="block h-2 w-2 rounded-[1px] border-[1.5px] border-figma-blue bg-white shadow-sm"
                />
              </div>
            ))}

            {/* Direct Corner Radius Drag Dot (only on padded card/container boxes so it never covers text) */}
            {onAdjustRadius &&
              rect.width >= 96 &&
              rect.height >= 48 &&
              ((parseFloat(selectedNode.computedBox.padding.left) || 0) >= 12 ||
                (parseFloat(selectedNode.computedBox.padding.top) || 0) >= 12) && (
              <div
                role="slider"
                tabIndex={0}
                aria-label="Adjust border radius"
                aria-valuemin={0}
                aria-valuemax={9999}
                aria-valuenow={Math.round(parseFloat(selectedNode.computedBox.borderRadius) || 0)}
                title="Drag or press Arrow keys to adjust border radius (snaps to Tailwind tokens)"
                onPointerDown={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  const target = e.currentTarget;
                  const pointerId = e.pointerId;
                  try {
                    target.setPointerCapture?.(pointerId);
                  } catch {
                    // Ignore synthetic events
                  }
                  onGestureStart();
                  startDragPulse();
                  const startX = e.clientX;
                  const baseRadius = parseFloat(selectedNode.computedBox.borderRadius) || 0;
                  const onMove = (ev: PointerEvent) => {
                    const snapped = snapRadiusToTailwind(baseRadius + (ev.clientX - startX) * 0.6);
                    const tip = `${snapped.token} · ${snapped.px >= 9999 ? 'full' : `${snapped.px}px`}`;
                    setHandleTip(tip);
                    setCursorHud({ x: ev.clientX, y: ev.clientY, label: tip });
                    onAdjustRadius(snapped.px, snapped.token, true);
                  };
                  const onUp = () => {
                    try {
                      if (target.hasPointerCapture?.(pointerId)) {
                        target.releasePointerCapture?.(pointerId);
                      }
                    } catch {
                      // Ignore release errors
                    }
                    setHandleTip(null);
                    setCursorHud(null);
                    endDragPulse();
                    window.removeEventListener('pointermove', onMove);
                    window.removeEventListener('pointerup', onUp);
                    window.removeEventListener('pointercancel', onUp);
                  };
                  window.addEventListener('pointermove', onMove);
                  window.addEventListener('pointerup', onUp);
                  window.addEventListener('pointercancel', onUp);
                }}
                onKeyDown={(e) => {
                  if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) return;
                  e.preventDefault();
                  e.stopPropagation();
                  const delta = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? 4 : -4;
                  const baseRadius = parseFloat(selectedNode.computedBox.borderRadius) || 0;
                  const snapped = snapRadiusToTailwind(Math.max(0, baseRadius + delta * (e.shiftKey ? 2 : 1)));
                  const tip = `${snapped.token} · ${snapped.px >= 9999 ? 'full' : `${snapped.px}px`}`;
                  onGestureStart();
                  setHandleTip(tip);
                  onAdjustRadius(snapped.px, snapped.token, false);
                  window.setTimeout(() => setHandleTip(null), 900);
                }}
                className={`pointer-events-auto absolute left-1 top-1 flex h-5 w-5 cursor-ew-resize items-center justify-center rounded-full focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  isActivelyManipulating ? '' : 'transition-[transform,opacity] duration-150'
                } ${
                  showDirectHandles ? 'opacity-100' : 'opacity-0'
                } hover:scale-110 hover:opacity-100`}
              >
                <span
                  aria-hidden="true"
                  className="block h-2.5 w-2.5 rounded-full border-[1.5px] border-[#2563EB] bg-white shadow-sm"
                />
              </div>
            )}

            {/* Direct Padding Scrub Handle (suppressed on micro-elements < 64×40) */}
            {onAdjustPadding &&
              !isMicroSelected &&
              rect.width >= 96 &&
              rect.height >= 48 &&
              !['img', 'svg', 'input', 'textarea', 'select'].includes(
                selectedNode.componentName.replace(/Element$/i, '').toLowerCase()
              ) && (
                <div
                  title="Drag to adjust padding"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onGestureStart();
                    startDragPulse();
                    const startX = e.clientX;
                    const basePad = Math.round(
                      (parseFloat(selectedNode.computedBox.padding.top) ||
                        parseFloat(selectedNode.computedBox.padding.left) ||
                        0)
                    );
                    const onMove = (ev: MouseEvent) => {
                      const raw = Math.max(0, Math.min(128, basePad + (ev.clientX - startX) * 0.5));
                      const snapped = Math.round(raw / 4) * 4;
                      const tip = `p ${snapped}px`;
                      setHandleTip(tip);
                      setCursorHud({ x: ev.clientX, y: ev.clientY, label: tip });
                      onAdjustPadding(snapped, true);
                    };
                    const onUp = () => {
                      setHandleTip(null);
                      setCursorHud(null);
                      endDragPulse();
                      window.removeEventListener('mousemove', onMove);
                      window.removeEventListener('mouseup', onUp);
                      window.removeEventListener('pointerup', onUp);
                    };
                    window.addEventListener('mousemove', onMove);
                    window.addEventListener('mouseup', onUp);
                    window.addEventListener('pointerup', onUp);
                  }}
                  className={`pointer-events-auto absolute left-1/2 top-2 inline-flex h-4 -translate-x-1/2 cursor-ew-resize items-center rounded-full border border-[#2563EB]/60 bg-surface-sc px-1.5 font-mono text-[11px] leading-none font-medium text-[var(--morph-primary-fg)] shadow-sm tabular-nums transition-opacity duration-150 hover:opacity-100 ${
                    showDirectHandles ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  p {Math.round(parseFloat(selectedNode.computedBox.padding.top) || 0)}
                </div>
              )}

            {/* Direct Flex/Grid Gap Drag Pill (suppressed on micro-elements < 64×40) */}
            {onAdjustGap &&
              !isMicroSelected &&
              rect.width >= 120 &&
              rect.height >= 64 &&
              !['button', 'a', 'li'].includes(selectedNode.componentName.replace(/Element$/i, '').toLowerCase()) &&
              (selectedNode.computedBox.display.includes('flex') ||
                selectedNode.computedBox.display.includes('grid')) && (
                <div
                  title="Drag to adjust flex/grid gap (snaps to Tailwind 4px scale)"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    onGestureStart();
                    startDragPulse();
                    const isCol = selectedNode.computedBox.flexDirection.startsWith('col');
                    const startPos = isCol ? e.clientY : e.clientX;
                    const baseGap = parseFloat(selectedNode.computedBox.gap) || 0;
                    const onMove = (ev: MouseEvent) => {
                      const delta = (isCol ? ev.clientY : ev.clientX) - startPos;
                      const snapped = snapGapToTailwind(baseGap + delta * 0.5);
                      const tip = `${snapped.token} · ${snapped.px}px`;
                      setHandleTip(tip);
                      setCursorHud({ x: ev.clientX, y: ev.clientY, label: tip });
                      onAdjustGap(snapped.px, snapped.token, true);
                    };
                    const onUp = () => {
                      setHandleTip(null);
                      setCursorHud(null);
                      endDragPulse();
                      window.removeEventListener('mousemove', onMove);
                      window.removeEventListener('mouseup', onUp);
                      window.removeEventListener('pointerup', onUp);
                    };
                    window.addEventListener('mousemove', onMove);
                    window.addEventListener('mouseup', onUp);
                    window.addEventListener('pointerup', onUp);
                  }}
                  className={`pointer-events-auto absolute bottom-2.5 left-1/2 inline-flex h-4 -translate-x-1/2 cursor-ew-resize items-center rounded-full border border-[#10B981]/60 bg-surface-sc px-1.5 font-mono text-[11px] leading-none font-medium text-[var(--morph-emerald-fg)] shadow-sm tabular-nums transition-opacity duration-150 hover:opacity-100 ${
                    showDirectHandles ? 'opacity-100' : 'opacity-0'
                  }`}
                >
                  g {Math.round(parseFloat(selectedNode.computedBox.gap) || 0)}
                </div>
              )}

            {/* Live Direct-Manipulation Tooltip (fallback when cursorHud isn't shown) */}
            {handleTip && !cursorHud && (
              <div className="pointer-events-none absolute -top-6 left-1/2 inline-flex h-4 -translate-x-1/2 items-center whitespace-nowrap rounded-full bg-ink px-1.5 font-mono text-[11px] leading-none font-medium text-surface-sc shadow-lg tabular-nums">
                {handleTip}
              </div>
            )}
          </div>
            );
          })()}
        </>
      )}

      {/* Staged Review Floating Action Pill beside the actively spotlighted canvas element */}
      {stagedReviewPill && stagedPillRect && isRectInViewport(stagedPillRect, winW, winH) && (
        <div
          role="group"
          aria-label={`Review ${stagedReviewPill.label}`}
          style={{
            left: Math.max(
              12,
              Math.min(
                (typeof window !== 'undefined' ? window.innerWidth : 1280) - 236,
                Math.round(stagedPillRect.left)
              )
            ),
            top: Math.max(
              12,
              stagedPillRect.top >= 48
                ? Math.round(stagedPillRect.top - 40)
                : Math.min(
                    (typeof window !== 'undefined' ? window.innerHeight : 800) - 48,
                    Math.round(stagedPillRect.bottom + 8)
                  )
            ),
            zIndex: Z_LAYERS.OVERLAY_MENUS,
          }}
          className="morph-enter pointer-events-auto fixed flex items-center gap-1 rounded-full bg-surface-sc-highest p-1 text-[11px] font-medium text-ink shadow-xl ring-1 ring-[#2563EB]/60"
        >
          <span
            className={`ml-1.5 mr-0.5 h-1.5 w-1.5 shrink-0 rounded-full ${
              stagedReviewPill.kind === 'live' ? 'bg-[#10B981]' : 'bg-[#2563EB]'
            }`}
          />
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              stagedReviewPill.onAccept();
            }}
            className="morph-press inline-flex h-6 items-center gap-1 rounded-full bg-[var(--morph-emerald-btn)] px-2.5 text-[11px] font-semibold text-white hover:bg-[var(--morph-emerald-btn-hover)]"
          >
            <Check className="h-3 w-3" strokeWidth={2.5} />
            <span>Accept</span>
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              stagedReviewPill.onDecline();
            }}
            className="morph-press inline-flex h-6 items-center gap-1 rounded-full bg-surface-sc-high px-2.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
          >
            <X className="h-3 w-3" strokeWidth={2.2} />
            <span>Decline</span>
          </button>
          {stagedReviewPill.kind === 'live' && stagedReviewPill.onToggleBlink && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                stagedReviewPill.onToggleBlink?.();
              }}
              aria-pressed={Boolean(stagedReviewPill.blinking)}
              title="Toggle before/after preview blink"
              className={`morph-press inline-flex h-6 items-center rounded-full px-2 text-[11px] font-medium ${
                stagedReviewPill.blinking
                  ? 'bg-[#2563EB] text-white'
                  : 'bg-surface-sc-high text-ink-muted hover:text-ink'
              }`}
            >
              Blink
            </button>
          )}
        </div>
      )}

      {/* Wireframe Ghost Preview Slot for hovered Code Plan (zero JSX mutation) */}
      {ghostPreviewSlot && ghostSlotRect && (
        <div
          aria-hidden="true"
          data-morph-ghost-slot={ghostPreviewSlot.variant}
          style={{
            top: ghostSlotRect.top,
            left: ghostSlotRect.left,
            width: ghostSlotRect.width,
            height: ghostSlotRect.height,
            zIndex: Z_LAYERS.OVERLAY_MENUS - 1,
          }}
          className="morph-enter pointer-events-none fixed rounded-[16px] border border-dashed border-[#2563EB]/70 bg-[#2563EB]/[0.06] p-3"
        >
          <div className="mb-2 flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-[8px] bg-[#2563EB] px-2 py-0.5 font-mono text-[11px] font-medium text-white">
              <span>Wireframe Ghost · {ghostPreviewSlot.sectionLabel}</span>
            </span>
            <span className="truncate rounded-[8px] bg-surface-sc px-2 py-0.5 text-[11px] font-medium text-ink">
              {ghostPreviewSlot.title}
            </span>
          </div>

          {ghostPreviewSlot.variant === 'split-hero' && (
            <div className="grid h-[calc(100%-30px)] grid-cols-12 gap-2.5">
              <div className="col-span-7 flex flex-col justify-center gap-2 rounded-xl border border-dashed border-[#2563EB]/60 bg-[#2563EB]/[0.05] p-3">
                <div className="h-4 w-4/5 rounded bg-[#2563EB]/25" />
                <div className="h-2.5 w-3/5 rounded bg-[#2563EB]/18" />
                <div className="mt-1 flex gap-2">
                  <div className="h-6 w-24 rounded-full bg-[#2563EB]/35" />
                  <div className="h-6 w-20 rounded-full border border-dashed border-[#2563EB]/50" />
                </div>
              </div>
              <div className="col-span-5 flex items-center justify-center rounded-xl border border-dashed border-[#2563EB]/60 bg-[#2563EB]/[0.08]">
                <span className="font-mono text-[11px] font-semibold uppercase tracking-wide text-[var(--morph-primary-fg)]">
                  Visual Slot
                </span>
              </div>
            </div>
          )}

          {ghostPreviewSlot.variant === 'bento-grid' && (
            <div className="grid h-[calc(100%-30px)] grid-cols-3 grid-rows-2 gap-2">
              <div className="col-span-2 row-span-2 rounded-xl border border-dashed border-[#2563EB]/60 bg-[#2563EB]/[0.06] p-2.5">
                <div className="h-2.5 w-2/5 rounded bg-[#2563EB]/28" />
                <div className="mt-2 h-12 rounded-lg bg-[#2563EB]/12" />
              </div>
              <div className="rounded-xl border border-dashed border-[#2563EB]/60 bg-[#2563EB]/[0.05] p-2">
                <div className="h-2 w-1/2 rounded bg-[#2563EB]/25" />
              </div>
              <div className="rounded-xl border border-dashed border-[#2563EB]/60 bg-[#2563EB]/[0.05] p-2">
                <div className="h-2 w-3/5 rounded bg-[#2563EB]/25" />
              </div>
            </div>
          )}

          {ghostPreviewSlot.variant === 'social-proof' && (
            <div className="flex h-[calc(100%-30px)] flex-col justify-center gap-2 rounded-xl border border-dashed border-[#2563EB]/60 bg-[#2563EB]/[0.05] px-4">
              <div className="flex items-center justify-between gap-3">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <div
                    key={idx}
                    className="h-5 flex-1 rounded-md border border-dashed border-[#2563EB]/45 bg-[#2563EB]/15"
                  />
                ))}
              </div>
              <div className="mx-auto h-2 w-1/2 rounded bg-[#2563EB]/20" />
            </div>
          )}

          {ghostPreviewSlot.variant === 'section' && (
            <div className="flex h-[calc(100%-30px)] flex-col justify-center gap-2 rounded-xl border border-dashed border-[#2563EB]/55 bg-[#2563EB]/[0.05] p-3">
              <div className="h-3 w-2/5 rounded bg-[#2563EB]/25" />
              <div className="h-2 w-4/5 rounded bg-[#2563EB]/16" />
              <div className="h-2 w-3/5 rounded bg-[#2563EB]/12" />
            </div>
          )}
        </div>
      )}

      {/* Highlighted sibling React component instances (dashed Cobalt outlines) */}
      {highlightedInstanceRects.length > 0 &&
        highlightedInstanceRects.map((rect, idx) => (
          <div
            key={`${rect.vreId ?? 'inst'}-${idx}`}
            aria-hidden="true"
            style={{
              top: Math.round(rect.top),
              left: Math.round(rect.left),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              zIndex: Z_LAYERS.CANVAS_OVERLAY,
            }}
            className="pointer-events-none fixed rounded-[6px] border border-dashed border-[#2563EB]/80 bg-[#2563EB]/[0.06]"
          />
        ))}

      {/* Inline "Point & Direct" Canvas Pill (Alt+Click or Ask Morph on mini toolbar) */}
      {directPromptNode && (() => {
        const rect = directPromptRect ?? directPromptNode.computedBox.rect;
        const rectBounds: SimpleRect = {
          left: rect.left,
          top: rect.top,
          right: rect.left + rect.width,
          bottom: rect.top + rect.height,
          width: rect.width,
          height: rect.height,
        };
        const resolvedSafeBounds: SafeViewportBounds = safeBounds ?? {
          left: 12,
          top: 12,
          right: Math.max(260, winW - 12),
          bottom: Math.max(180, winH - 72),
        };
        const pillWidth = directPromptState.phase === 'applied' && onToggleOverridePeek ? 378 : 320;
        const clampedPos = clampFloatingToolbarRect(
          rectBounds,
          { width: pillWidth, height: directPillSize.height },
          resolvedSafeBounds,
          {
            gap: 10,
            align: 'center',
            preferPlacement: 'above',
            viewportWidth: winW,
            viewportHeight: winH,
          }
        );
        if (clampedPos.visibility !== 'visible') return null;

        const chips = getDirectPromptChips(classifyElementKind(directPromptNode));
        const submitPromptText = (rawText: string) => {
          const trimmed = rawText.trim();
          if (!trimmed) {
            setCachedDraft(directDraftCacheRef.current, directPromptNode.vreId, '');
            onDismissDirectPrompt?.();
            return;
          }
          directHistoryRef.current = pushPromptHistory(directHistoryRef.current, trimmed);
          directHistoryIndexRef.current = -1;
          directHistorySavedDraftRef.current = '';
          setCachedDraft(directDraftCacheRef.current, directPromptNode.vreId, '');
          setDirectPromptDraft('');
          if (!hasAiApiKey) {
            setPendingKeyPrompt(trimmed);
            return;
          }
          onSubmitDirectPrompt?.(directPromptNode, trimmed);
        };

        const isThinking = directPromptState.phase === 'thinking';
        const isApplied = directPromptState.phase === 'applied';
        const isError = directPromptState.phase === 'error';
        const ringClass = isThinking
          ? 'ring-1 ring-[#10B981]'
          : isApplied
            ? 'ring-1 ring-[#10B981]/80'
            : isError
              ? 'ring-1 ring-rose-500/80'
              : 'ring-1 ring-[#2563EB]';

        return (
          <div
            ref={directPillRef}
            role="dialog"
            data-morph-direct-prompt={directPromptState.phase}
            aria-label={`Direct Morph AI on ${directPromptNode.componentName}`}
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => e.stopPropagation()}
            style={{
              top: Math.round(clampedPos.top),
              left: Math.round(clampedPos.left),
              width: pillWidth,
              zIndex: Z_LAYERS.INLINE_DIRECT,
            }}
            className={`morph-enter morph-pill-surface fixed rounded-[16px] p-1.5 text-ink transition-opacity duration-[100ms] ${ringClass} ${
              isScrolling ? 'pointer-events-none opacity-0' : 'pointer-events-auto opacity-100'
            }`}
          >
            {pendingKeyPrompt ? (
              <QuickGeminiKeySetup
                compact
                onSavedAndRun={(savedKey) => {
                  const nextPrompt = pendingKeyPrompt;
                  setPendingKeyPrompt(null);
                  onAiApiKeySaved?.(savedKey);
                  onSubmitDirectPrompt?.(directPromptNode, nextPrompt, savedKey);
                }}
                onDismiss={() => {
                  setDirectPromptDraft(pendingKeyPrompt);
                  setPendingKeyPrompt(null);
                }}
              />
            ) : isThinking ? (
              <div className="flex items-center gap-2 px-1 py-0.5">
                <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[11px] bg-[#10B981]/14 text-[var(--morph-emerald-fg)]">
                  <Sparkles className="h-3.5 w-3.5" strokeWidth={1.75} />
                </span>
                <span className="morph-text-shimmer min-w-0 flex-1 truncate text-[12px] font-medium">
                  Refining &lt;{directPromptNode.componentName} /&gt;…
                </span>
                <button
                  type="button"
                  onClick={() => onStopDirectPrompt?.()}
                  aria-label="Stop inline AI refinement"
                  className="morph-press inline-flex h-7 shrink-0 items-center gap-1 rounded-[10px] bg-surface-sc-high px-2 text-[11px] font-medium text-ink hover:bg-surface-hover"
                >
                  <Square className="h-3 w-3 fill-current" strokeWidth={1.75} />
                  <span>Stop</span>
                </button>
              </div>
            ) : isApplied ? (
              <div className="flex items-center gap-1.5 px-1 py-0.5">
                <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#10B981]/15 text-[var(--morph-emerald-fg)]">
                  <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
                </span>
                <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-ink tabular-nums">
                  Applied {directPromptState.appliedCount}{' '}
                  {directPromptState.appliedCount === 1 ? 'edit' : 'edits'}
                </span>
                <button
                  type="button"
                  onClick={() => onDismissDirectPrompt?.()}
                  className="morph-press inline-flex h-6 shrink-0 items-center rounded-[8px] bg-[var(--morph-emerald-btn)] px-2 text-[11px] font-semibold text-white hover:bg-[var(--morph-emerald-btn-hover)]"
                >
                  Keep
                </button>
                <button
                  type="button"
                  onClick={() => onUndoDirectPrompt?.()}
                  className="morph-press inline-flex h-6 shrink-0 items-center gap-1 rounded-[8px] bg-surface-sc-high px-2 text-[11px] font-medium text-ink hover:bg-surface-hover"
                >
                  <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                  <span>Undo</span>
                </button>
                {onToggleOverridePeek && (
                  <button
                    type="button"
                    aria-pressed={overridePeek}
                    title="Compare original CSS (\\)"
                    onClick={() => onToggleOverridePeek()}
                    className={`morph-press inline-flex h-6 shrink-0 items-center rounded-[8px] px-2 text-[11px] font-medium ${
                      overridePeek
                        ? 'bg-[#2563EB] text-white'
                        : 'bg-surface-sc-high text-ink hover:bg-surface-hover'
                    }`}
                  >
                    {overridePeek ? 'Original' : 'Blink (\\)'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onResetDirectPromptState?.();
                    window.setTimeout(() => directInputRef.current?.focus(), 10);
                  }}
                  className="morph-press inline-flex h-6 shrink-0 items-center rounded-[8px] bg-surface-sc-high px-2 text-[11px] font-medium text-ink hover:bg-surface-hover"
                >
                  Refine
                </button>
              </div>
            ) : isError ? (
              <div className="flex items-center gap-1.5 px-1 py-0.5">
                <span className="min-w-0 flex-1 truncate text-[11px] text-ink">
                  {directPromptState.errorMessage || 'Try a more specific style tweak'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onResetDirectPromptState?.();
                    window.setTimeout(() => directInputRef.current?.focus(), 10);
                  }}
                  className="morph-press inline-flex h-6 shrink-0 items-center rounded-[8px] bg-surface-sc-high px-2 text-[11px] font-medium text-ink hover:bg-surface-hover"
                >
                  Try again
                </button>
                <button
                  type="button"
                  onClick={() => onDismissDirectPrompt?.()}
                  aria-label="Dismiss error"
                  className="morph-press inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5">
                {directPromptScopeBadge && (
                  <div className="flex items-center justify-between px-1">
                    <span className="truncate text-[11px] text-ink-subtle">
                      &lt;{directPromptNode.componentName} /&gt;
                    </span>
                    <span className="inline-flex shrink-0 items-center rounded-[6px] bg-[#2563EB]/14 px-1.5 py-0.5 text-[11px] font-semibold leading-none text-[var(--morph-primary-fg)] tabular-nums">
                      {directPromptScopeBadge}
                    </span>
                  </div>
                )}
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    submitPromptText(directPromptDraft);
                  }}
                  className="flex items-center gap-1.5"
                >
                  <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[11px] bg-[#2563EB]/14 text-[var(--morph-primary-fg)]">
                    <MorphLogo size={14} variant="mono" title="Morph AI" />
                  </span>
                  <input
                    ref={directInputRef}
                    type="text"
                    value={directPromptDraft}
                    onChange={(e) => {
                      const val = e.target.value;
                      setDirectPromptDraft(val);
                      directHistoryIndexRef.current = -1;
                      setCachedDraft(directDraftCacheRef.current, directPromptNode.vreId, val);
                    }}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Escape') {
                        e.preventDefault();
                        setCachedDraft(
                          directDraftCacheRef.current,
                          directPromptNode.vreId,
                          directPromptDraft
                        );
                        onDismissDirectPrompt?.();
                        return;
                      }
                      const history = directHistoryRef.current;
                      if (e.key === 'ArrowUp' && history.length > 0) {
                        if (directHistoryIndexRef.current === -1 && directPromptDraft !== '') {
                          return;
                        }
                        e.preventDefault();
                        if (directHistoryIndexRef.current === -1) {
                          directHistorySavedDraftRef.current = directPromptDraft;
                        }
                        const nextIdx = Math.min(
                          history.length - 1,
                          directHistoryIndexRef.current + 1
                        );
                        directHistoryIndexRef.current = nextIdx;
                        setDirectPromptDraft(history[nextIdx]);
                        return;
                      }
                      if (e.key === 'ArrowDown' && directHistoryIndexRef.current >= 0) {
                        e.preventDefault();
                        const nextIdx = directHistoryIndexRef.current - 1;
                        directHistoryIndexRef.current = nextIdx;
                        setDirectPromptDraft(
                          nextIdx < 0 ? directHistorySavedDraftRef.current : history[nextIdx]
                        );
                      }
                    }}
                    placeholder={
                      showRecallHint
                        ? 'Press ↑ to reuse last prompt…'
                        : `Ask Morph to refine <${directPromptNode.componentName} />…`
                    }
                    aria-label={`Ask Morph to refine ${directPromptNode.componentName}`}
                    className="min-w-0 flex-1 rounded-[10px] bg-surface-sc-high px-2 py-1.5 text-[12px] text-ink placeholder:text-ink-subtle outline-none focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[#2563EB]"
                  />
                  <button
                    type="submit"
                    disabled={!directPromptDraft.trim()}
                    aria-label="Run Morph AI refinement"
                    className="morph-press inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[10px] bg-[#2563EB] text-white hover:opacity-90 disabled:opacity-35"
                  >
                    <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </form>
                {directPromptDraft === '' && (
                  <div className="flex items-center gap-1 overflow-x-auto px-0.5 pb-0.5">
                    {chips.map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => submitPromptText(chip.prompt)}
                        className="morph-press shrink-0 whitespace-nowrap rounded-[8px] bg-surface-sc-high px-2 py-1 text-[11px] font-medium leading-none text-ink-muted hover:bg-surface-hover hover:text-ink"
                      >
                        {chip.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })()}

      {/* Live Cursor HUD Pill during Drag, Resize, Radius & Gap */}
      {cursorHud && (() => {
        const hudPos = computeCursorHudPosition(cursorHud.x, cursorHud.y, 132, 28, winW, winH);
        return (
          <div
            role="status"
            style={{
              left: hudPos.left,
              top: hudPos.top,
              zIndex: Z_LAYERS.OVERLAY_MENUS,
            }}
            className="morph-pill-surface pointer-events-none fixed inline-flex h-4 items-center whitespace-nowrap rounded-full px-1.5 font-mono text-[11px] leading-none font-medium text-ink shadow-lg tabular-nums ring-1 ring-outline-variant/80"
          >
            {cursorHud.label}
          </div>
        );
      })()}
    </div>
  );
};
