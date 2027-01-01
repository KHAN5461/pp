import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Ban,
  Check,
  ChevronRight,
  ClipboardPaste,
  ExternalLink,
  Eye,
  EyeOff,
  Group,
  LayoutGrid,
  Lock,
  MessageSquarePlus,
  MoreHorizontal,
  Paintbrush,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Type,
  Unlock,
} from 'lucide-react';
import type { DesignToken, FiberNodeInfo } from '../../types/editor';
import { MorphLogo } from '../../components/MorphLogo';
import { formatShortcut } from '../../utils/shortcuts';
import { KeycapTooltip } from './ui/KeycapTooltip';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import {
  clearGlobalActivePopover,
  getCanvasUiStateSnapshot,
  isQuietGestureMode,
  useCanvasUiState,
} from '../hooks/useCanvasUiState';
import {
  buildCleanAncestors,
  clampFloatingToolbarRect,
  type SafeViewportBounds,
  type SimpleRect,
} from '../../core/dom/geometry';
import { safeQueryVreElement } from '../../core/dom/domHelpers';
import { buildIdeOpenUrl, formatIdeLabel, type IdeProtocol } from '../../utils/ideLinks';
import {
  computeSelectionScrollTop,
  INTERACTIVE_STATE_OPTIONS,
  isInteractiveElement,
  type InteractiveStatePreview,
} from '../../core/dom/canvasChrome';
import {
  FIT_CYCLE,
  FONT_SIZE_CYCLE,
  FONT_WEIGHT_CYCLE,
  GAP_CYCLE,
  PADDING_CYCLE,
  RADIUS_CYCLE,
  SHADOW_CYCLE,
  classifyElementKind,
  extractSitePaletteHexes,
  normalizeHex,
  pickReadableInk,
  stepCycleValue,
  type CycleStep,
} from '../../utils/quickStyle';

interface SelectionMiniToolbarProps {
  selectedNode: FiberNodeInfo;
  designTokens?: DesignToken[];
  editCount?: number;
  multiSelectedCount?: number;
  hasCopiedStyle?: boolean;
  copiedStyleSource?: string | null;
  inspectorOpen?: boolean;
  companionOpen?: boolean;
  closePopoverTrigger?: number;
  onPopoverOpenChange?: (open: boolean) => void;
  editScope?: 'instance' | 'all-instances';
  safeBounds?: SafeViewportBounds;
  ideProtocol?: IdeProtocol;
  repoPath?: string;
  instanceCount?: number;
  highlightInstances?: boolean;
  onToggleHighlightInstances?: () => void;
  onBoundsChange?: (bounds: SimpleRect | null) => void;
  onEditText: () => void;
  onApplyQuickStyle: (property: string, value: string) => void;
  onResetQuickStyle?: () => void;
  onSelectAncestor?: (vreId: string) => void;
  onToggleEditScope?: () => void;
  onCopyStyle?: () => void;
  onPasteStyle?: () => void;
  onTidyUp?: (gapPx?: number) => void;
  onToggleLock?: () => void;
  onToggleHide?: () => void;
  onGroupInFlex?: (direction?: 'row' | 'col') => void;
  onMatchStyles?: () => void;
  onEqualizeGap?: () => void;
  onAddNote?: () => void;
  onMorphIntoDna?: () => void;
  sectionDnaName?: string | null;
  onAskAgent: () => void;
  onOpenInspector: () => void;
}

export const SelectionMiniToolbar: React.FC<SelectionMiniToolbarProps> = React.memo(({
  selectedNode,
  designTokens,
  editCount = 0,
  multiSelectedCount = 0,
  hasCopiedStyle = false,
  copiedStyleSource = null,
  inspectorOpen = false,
  companionOpen: _companionOpen = false,
  closePopoverTrigger = 0,
  onPopoverOpenChange,
  editScope = 'instance',
  safeBounds,
  ideProtocol = 'cursor',
  repoPath = '',
  instanceCount: bridgeInstanceCount = 0,
  highlightInstances = false,
  onToggleHighlightInstances,
  onBoundsChange,
  onEditText,
  onApplyQuickStyle,
  onResetQuickStyle,
  onSelectAncestor,
  onToggleEditScope,
  onCopyStyle,
  onPasteStyle,
  onTidyUp,
  onToggleLock,
  onToggleHide,
  onGroupInFlex,
  onMatchStyles,
  onEqualizeGap,
  onAddNote,
  onMorphIntoDna,
  sectionDnaName = null,
  onAskAgent,
  onOpenInspector,
}) => {
  const { activePopover, setActivePopover, interactionMode } = useCanvasUiState();
  const openMenu: 'none' | 'style' | 'more' =
    activePopover === 'mini-style' ? 'style' : activePopover === 'mini-more' ? 'more' : 'none';
  const statesOpen = activePopover === 'mini-states';
  const setOpenMenu = useCallback(
    (next: 'none' | 'style' | 'more') => {
      if (next === 'none') {
        const cur = getCanvasUiStateSnapshot().activePopover;
        if (cur === 'mini-style' || cur === 'mini-more') {
          clearGlobalActivePopover(cur);
        }
        return;
      }
      setActivePopover(next === 'style' ? 'mini-style' : 'mini-more');
    },
    [setActivePopover]
  );
  const closeToolbarPopovers = useCallback(() => {
    const cur = getCanvasUiStateSnapshot().activePopover;
    if (cur === 'mini-style' || cur === 'mini-more' || cur === 'mini-states') {
      clearGlobalActivePopover(cur);
    }
  }, []);
  const [previewState, setPreviewState] = useState<InteractiveStatePreview>('default');
  const [deltaFlash, setDeltaFlash] = useState<string | null>(null);
  const [measuredSize, setMeasuredSize] = useState<{ width: number; height: number } | null>(null);
  const [isScrolling, setIsScrolling] = useState(false);
  const scrollTimerRef = useRef<number | null>(null);
  const deltaTimerRef = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const stackRef = useRef<HTMLDivElement | null>(null);
  const reducedMotion = usePrefersReducedMotion();

  const flashDelta = (text: string) => {
    setDeltaFlash(text);
    if (deltaTimerRef.current) window.clearTimeout(deltaTimerRef.current);
    deltaTimerRef.current = window.setTimeout(() => setDeltaFlash(null), 1900);
  };

  useEffect(() => {
    return () => {
      if (deltaTimerRef.current) window.clearTimeout(deltaTimerRef.current);
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
      onBoundsChange?.(null);
    };
  }, [onBoundsChange]);

  // Measure real toolbar+breadcrumb dimensions so wide crumbs never clip right or overlap Inspector
  useEffect(() => {
    const el = stackRef.current ?? rootRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const measure = () => {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const w = Math.round(r.width);
      const h = Math.round(r.height);
      setMeasuredSize((prev) =>
        prev && Math.abs(prev.width - w) <= 1 && Math.abs(prev.height - h) <= 1
          ? prev
          : { width: w, height: h }
      );
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [selectedNode.vreId, inspectorOpen, multiSelectedCount, editCount]);

  // Scroll-motion anti-jitter fade: hide briefly during scroll, settle smoothly after 140ms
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

  useEffect(() => {
    closeToolbarPopovers();
    setDeltaFlash(null);
  }, [closeToolbarPopovers, selectedNode.vreId]);

  useEffect(() => {
    if (inspectorOpen) closeToolbarPopovers();
  }, [closeToolbarPopovers, inspectorOpen]);

  useEffect(() => {
    if (closePopoverTrigger > 0) closeToolbarPopovers();
  }, [closePopoverTrigger, closeToolbarPopovers]);

  useEffect(() => {
    onPopoverOpenChange?.(openMenu !== 'none' || statesOpen);
  }, [onPopoverOpenChange, openMenu, statesOpen]);

  useEffect(() => {
    if (openMenu === 'none' && !statesOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return;
      const inside = typeof e.composedPath === 'function'
        ? e.composedPath().includes(root)
        : Boolean(e.target instanceof Node && root.contains(e.target));
      if (!inside) {
        closeToolbarPopovers();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeToolbarPopovers();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [closeToolbarPopovers, openMenu, statesOpen]);

  const toggleMenu = (target: 'style' | 'more') => {
    const mapped = target === 'style' ? 'mini-style' : 'mini-more';
    setActivePopover(activePopover === mapped ? 'none' : mapped);
  };

  const rect = selectedNode.computedBox.rect;
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportHeight = typeof window !== 'undefined' ? window.innerHeight : 800;
  const resolvedSafeBounds: SafeViewportBounds = safeBounds ?? {
    left: 12,
    top: 12,
    right: viewportWidth - 12,
    bottom: Math.max(120, viewportHeight - 72),
  };
  const estimatedSize = inspectorOpen
    ? { width: 280, height: 28 }
    : multiSelectedCount >= 2
      ? { width: 260, height: 42 }
      : { width: 260, height: 74 };
  const toolbarSize = measuredSize ?? estimatedSize;
  const clampedPos = clampFloatingToolbarRect(rect, toolbarSize, resolvedSafeBounds, {
    gap: 10,
    align: 'center',
    preferPlacement: 'above',
    viewportWidth,
    viewportHeight,
  });
  const top = clampedPos.top;
  const clampedLeft = clampedPos.left;
  const isOffscreen = clampedPos.visibility !== 'visible';
  const spaceAboveToolbar = top - resolvedSafeBounds.top;
  const spaceBelowToolbar = resolvedSafeBounds.bottom - (top + toolbarSize.height);
  const popoverPlacement: 'above' | 'below' =
    spaceBelowToolbar >= 260 || spaceBelowToolbar >= spaceAboveToolbar ? 'below' : 'above';

  const quietGestureHidden = isQuietGestureMode(interactionMode) || interactionMode === 'editing-text';
  const toolbarHidden = isScrolling || quietGestureHidden;

  useEffect(() => {
    if (!onBoundsChange) return;
    if (isOffscreen || toolbarHidden) {
      onBoundsChange(null);
      return;
    }
    onBoundsChange({
      left: clampedLeft,
      top,
      right: clampedLeft + toolbarSize.width,
      bottom: top + toolbarSize.height,
      width: toolbarSize.width,
      height: toolbarSize.height,
    });
  }, [clampedLeft, isOffscreen, onBoundsChange, toolbarHidden, toolbarSize.height, toolbarSize.width, top]);

  const elementKind = classifyElementKind(selectedNode);
  const showEditTextButton = elementKind === 'text' || elementKind === 'button';
  const instanceCount = Math.max(selectedNode.instanceCount ?? 1, bridgeInstanceCount);
  const ancestors = useMemo(
    () => buildCleanAncestors(selectedNode.ancestors ?? [], selectedNode.componentName, 1),
    [selectedNode.ancestors, selectedNode.componentName]
  );
  const sourceFile = selectedNode.sourceLocation?.fileName ?? null;
  const sourceLine = selectedNode.sourceLocation?.lineNumber ?? null;
  const sourceLabel = sourceFile
    ? `${sourceFile.split(/[\\/]/).pop()}${sourceLine ? `:${sourceLine}` : ''}`
    : null;
  const ideUrl = sourceFile ? buildIdeOpenUrl(sourceFile, sourceLine, ideProtocol, repoPath) : null;
  const ideName = formatIdeLabel(ideProtocol);

  const sitePalette = useMemo(
    () => extractSitePaletteHexes(designTokens, 6),
    [designTokens, selectedNode.vreId]
  );

  const padBox = selectedNode.computedBox.padding;
  const curPad = padBox.top;
  const curRadius = selectedNode.computedBox.borderRadius;
  const curGap = selectedNode.computedBox.gap;
  const curSize = selectedNode.computedBox.fontSize;
  const curWeight = selectedNode.computedBox.fontWeight;
  const curShadow = selectedNode.computedBox.boxShadow;
  const curBgHex = normalizeHex(selectedNode.computedBox.backgroundColor);

  const cycleControl = (
    label: string,
    property: string,
    steps: CycleStep[],
    currentRaw: string | undefined,
    dir: 1 | -1
  ) => {
    const { next, prevLabel } = stepCycleValue(steps, currentRaw, dir);
    onApplyQuickStyle(property, next.value);
    flashDelta(`${label}: ${prevLabel} → ${next.label} (${next.tw})`);
  };

  const buildCycleDefs = (): Array<{
    key: string;
    label: string;
    property: string;
    steps: CycleStep[];
    current: string | undefined;
    display: string;
  }> => {
    const padLabel = curPad === '0px' ? '0' : curPad || '0';
    const radLabel =
      parseFloat(curRadius || '0') >= 999 ? 'full' : curRadius === '0px' ? '0' : curRadius || '0';
    const gapLabel = curGap === '0px' ? '0' : curGap || '0';
    const sizeLabel = curSize || '14px';
    const wtLabel = curWeight || '400';
    const shadowLabel =
      !curShadow || curShadow === 'none'
        ? 'none'
        : curShadow.includes('28px')
          ? 'lg'
          : curShadow.includes('12px')
            ? 'md'
            : 'sm';

    if (elementKind === 'text') {
      return [
        { key: 'size', label: 'Size', property: 'fontSize', steps: FONT_SIZE_CYCLE, current: curSize, display: sizeLabel },
        { key: 'weight', label: 'Weight', property: 'fontWeight', steps: FONT_WEIGHT_CYCLE, current: curWeight, display: wtLabel },
        { key: 'pad', label: 'Pad', property: 'padding', steps: PADDING_CYCLE, current: curPad, display: padLabel },
      ];
    }
    if (elementKind === 'container') {
      return [
        { key: 'gap', label: 'Gap', property: 'gap', steps: GAP_CYCLE, current: curGap, display: gapLabel },
        { key: 'pad', label: 'Pad', property: 'padding', steps: PADDING_CYCLE, current: curPad, display: padLabel },
        { key: 'radius', label: 'Radius', property: 'borderRadius', steps: RADIUS_CYCLE, current: curRadius, display: radLabel },
      ];
    }
    if (elementKind === 'image') {
      return [
        { key: 'radius', label: 'Radius', property: 'borderRadius', steps: RADIUS_CYCLE, current: curRadius, display: radLabel },
        { key: 'fit', label: 'Fit', property: 'objectFit', steps: FIT_CYCLE, current: 'cover', display: 'cover' },
      ];
    }
    return [
      { key: 'pad', label: 'Pad', property: 'padding', steps: PADDING_CYCLE, current: curPad, display: padLabel },
      { key: 'radius', label: 'Radius', property: 'borderRadius', steps: RADIUS_CYCLE, current: curRadius, display: radLabel },
      { key: 'shadow', label: 'Shadow', property: 'boxShadow', steps: SHADOW_CYCLE, current: shadowLabel === 'none' ? 'none' : curShadow, display: shadowLabel },
    ];
  };

  const cycleDefs = buildCycleDefs();

  const breadcrumbPill = (
    <div className="flex w-fit max-w-[min(440px,calc(100vw-24px))] items-center gap-1.5">
      <nav
        aria-label="Component ancestors"
        className="morph-glass flex min-w-0 items-center gap-1.5 overflow-hidden rounded-full px-2.5 py-0.5 text-[11px] text-ink-muted ring-1 ring-outline-variant/75"
      >
        {ancestors.map((anc) => (
          <React.Fragment key={anc.vreId}>
            <button
              type="button"
              onClick={() => onSelectAncestor?.(anc.vreId)}
              title={`Select ${anc.displayName}${anc.tagName ? ` (${anc.tagName})` : ''}`}
              className="shrink-0 truncate font-mono text-[11px] hover:text-ink"
            >
              {anc.displayName}
            </button>
            <ChevronRight className="h-3 w-3 shrink-0 text-ink-subtle" strokeWidth={1.75} />
          </React.Fragment>
        ))}
        <span
          className="flex min-w-0 items-center gap-1 truncate font-mono font-semibold text-[var(--morph-primary-fg)]"
          title={`Selected ${elementKind}: <${selectedNode.componentName} />`}
        >
          <span className="truncate">&lt;{selectedNode.componentName} /&gt;</span>
        </span>
        {!inspectorOpen && (
          <span className="ml-0.5 shrink-0 border-l border-outline-variant/60 pl-1.5 font-mono text-[11px] text-ink-subtle tabular-nums">
            {Math.round(rect.width)}×{Math.round(rect.height)}
          </span>
        )}
        {editCount > 0 && (
          <span
            aria-label={`${editCount} edit${editCount === 1 ? '' : 's'}`}
            className="ml-0.5 shrink-0 rounded-full bg-[#2563EB] px-1.5 py-px font-mono text-[11px] font-semibold leading-none text-white tabular-nums"
          >
            {editCount}
          </span>
        )}
      </nav>

      {instanceCount >= 2 && (
        <div className="morph-glass flex shrink-0 items-center gap-0.5 rounded-full px-1 py-0.5 text-[11px] ring-1 ring-outline-variant/75">
          <button
            type="button"
            aria-pressed={editScope === 'all-instances'}
            onClick={onToggleEditScope}
            title={`Toggle editing this instance vs all ${instanceCount} <${selectedNode.componentName} /> instances`}
            className={`rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap transition-colors ${
              editScope === 'all-instances'
                ? 'bg-[#2563EB] text-white'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {editScope === 'all-instances'
              ? `All ${instanceCount} instances`
              : `1/${instanceCount} instances`}
          </button>
        </div>
      )}

      {deltaFlash && !inspectorOpen && (
        <div
          role="status"
          className="morph-enter shrink-0 rounded-full bg-surface-sc-highest px-2 py-0.5 font-mono text-[11px] font-medium text-ink shadow-md ring-1 ring-primary/40 tabular-nums"
        >
          {deltaFlash}
        </div>
      )}
    </div>
  );

  const fadeClass = toolbarHidden
    ? 'pointer-events-none opacity-0 transition-opacity duration-[120ms]'
    : 'pointer-events-auto opacity-100 transition-opacity duration-[120ms]';

  // Off-screen auto-hide: replace floating toolbar/breadcrumb with a single directional return pill
  if (isOffscreen) {
    const dir = clampedPos.visibility;
    const isBottom = dir === 'offscreen-bottom';
    const isLeft = dir === 'offscreen-left';
    const isRight = dir === 'offscreen-right';
    const ArrowIcon = isBottom
      ? ArrowDown
      : isLeft
        ? ArrowLeft
        : isRight
          ? ArrowRight
          : ArrowUp;
    const positionStyle: React.CSSProperties = isBottom
      ? { bottom: 76, left: '50%', transform: 'translateX(-50%)', zIndex: Z_LAYERS.MINI_TOOLBAR }
      : isLeft
        ? { top: '50%', left: 12, transform: 'translateY(-50%)', zIndex: Z_LAYERS.MINI_TOOLBAR }
        : isRight
          ? { top: '50%', right: 12, transform: 'translateY(-50%)', zIndex: Z_LAYERS.MINI_TOOLBAR }
          : { top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: Z_LAYERS.MINI_TOOLBAR };

    return (
      <button
        type="button"
        data-morph-ignore="true"
        style={positionStyle}
        onClick={(e) => {
          e.stopPropagation();
          const el = safeQueryVreElement(selectedNode.vreId);
          if (!el) return;
          const r = el.getBoundingClientRect();
          const topTarget = computeSelectionScrollTop(r.top, window.scrollY, window.innerHeight);
          window.scrollTo({
            top: topTarget,
            behavior: reducedMotion ? 'auto' : 'smooth',
          });
        }}
        title={`Scroll back to <${selectedNode.componentName} />`}
        className="morph-glass morph-press pointer-events-auto fixed inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-medium text-ink shadow-lg ring-1 ring-primary/40 hover:ring-primary"
      >
        <ArrowIcon className="h-3.5 w-3.5 shrink-0 text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
        <span className="max-w-[200px] truncate">&lt;{selectedNode.componentName} /&gt;</span>
      </button>
    );
  }

  // When InspectorDock is open: collapse to a single ultra-clean 1-line breadcrumb pill
  if (inspectorOpen) {
    return (
      <div
        ref={rootRef}
        data-morph-ignore="true"
        style={{ top, left: clampedLeft, zIndex: Z_LAYERS.MINI_TOOLBAR }}
        onMouseDown={(e) => e.stopPropagation()}
        className={`fixed ${fadeClass}`}
      >
        <div ref={stackRef}>{breadcrumbPill}</div>
      </div>
    );
  }

  // Multi-select batch bar mode
  if (multiSelectedCount >= 2) {
    return (
      <div
        ref={rootRef}
        data-morph-ignore="true"
        style={{ top, left: clampedLeft, zIndex: Z_LAYERS.MINI_TOOLBAR }}
        onMouseDown={(e) => e.stopPropagation()}
        className={`fixed flex flex-col items-center gap-1.5 ${fadeClass}`}
      >
        <div ref={stackRef}>
        <div
          role="toolbar"
          aria-label={`${multiSelectedCount} elements selected`}
          className="morph-surface morph-enter morph-glass flex w-fit items-center gap-1 rounded-full px-2 py-1 text-[11px] text-ink ring-1 ring-outline-variant/85"
        >
          <span className="rounded-full bg-primary-container/70 px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap text-primary-on-container tabular-nums">
            {multiSelectedCount} selected
          </span>
          {(onMatchStyles || (hasCopiedStyle && onPasteStyle)) && (
            <KeycapTooltip label="Copy active element styles to all selected">
              <button
                type="button"
                onClick={() => {
                  if (onMatchStyles) onMatchStyles();
                  else onPasteStyle?.();
                }}
                aria-label="Match Styles"
                className="morph-press inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full bg-surface-sc-high px-2.5 text-[11px] font-medium text-ink transition-colors hover:bg-surface-sc-highest"
              >
                <Paintbrush className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
                <span>Match Styles</span>
              </button>
            </KeycapTooltip>
          )}
          {(onEqualizeGap || onTidyUp) && (
            <KeycapTooltip label="Equalize spacing across selected elements">
              <button
                type="button"
                onClick={() => {
                  if (onEqualizeGap) onEqualizeGap();
                  else onTidyUp?.(12);
                }}
                aria-label="Equalize Gap"
                className="morph-press inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full bg-surface-sc-high px-2.5 text-[11px] font-medium text-ink transition-colors hover:bg-surface-sc-highest"
              >
                <Sparkles className="h-3.5 w-3.5 text-[var(--morph-emerald-fg)]" strokeWidth={1.75} />
                <span>Equalize Gap</span>
              </button>
            </KeycapTooltip>
          )}
          {onGroupInFlex && (
            <KeycapTooltip label="Group in Flex" shortcut={formatShortcut('Shift+A')}>
              <button
                type="button"
                onClick={() => onGroupInFlex('row')}
                aria-label="Group in Flex [Shift+A]"
                className="morph-press inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface-sc-high text-ink transition-colors hover:bg-surface-sc-highest"
              >
                <Group className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
              </button>
            </KeycapTooltip>
          )}
          <KeycapTooltip label="Ask Morph about selection" shortcut="/">
            <button
              type="button"
              onClick={onAskAgent}
              aria-label={`Ask Morph (${multiSelectedCount} selected)`}
              className="morph-press inline-flex h-7 items-center gap-1 whitespace-nowrap rounded-full bg-[#2563EB] px-2.5 text-[11px] font-medium text-white transition-opacity hover:opacity-90"
            >
              <MessageSquarePlus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
              <span>Ask Morph ({multiSelectedCount} selected)</span>
            </button>
          </KeycapTooltip>
        </div>
        </div>
      </div>
    );
  }

  const stackAbove = clampedPos.placement === 'above';
  const toolbarCenterX = clampedLeft + toolbarSize.width / 2;
  const popoverAlignClass =
    toolbarCenterX - 144 < resolvedSafeBounds.left
      ? 'left-0'
      : toolbarCenterX + 144 > resolvedSafeBounds.right
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';
  const popoverPositionClass =
    popoverPlacement === 'above'
      ? `absolute bottom-full mb-1.5 ${popoverAlignClass}`
      : `absolute top-full mt-1.5 ${popoverAlignClass}`;

  const actionToolbarPill = (
    <div
      role="toolbar"
      aria-label={`Quick actions for ${selectedNode.componentName}`}
      className="morph-surface morph-enter morph-glass flex w-fit items-center gap-0.5 rounded-[16px] p-1 text-ink"
    >
        {showEditTextButton && (
          <KeycapTooltip label="Edit Text" shortcut="T">
            <button
              type="button"
              onClick={onEditText}
              aria-label="Edit Text [T]"
              title="Edit Text (T)"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[12px] text-ink transition-colors duration-[120ms] hover:bg-surface-sc-high"
            >
              <Type className="h-4 w-4 text-ink-muted" strokeWidth={1.5} />
            </button>
          </KeycapTooltip>
        )}

        <KeycapTooltip label="Quick Style">
          <button
            type="button"
            onClick={() => toggleMenu('style')}
            aria-expanded={openMenu === 'style'}
            aria-label="Quick Style"
            title="Quick Style"
            className={`inline-flex h-8 w-8 items-center justify-center rounded-[12px] transition-colors duration-[120ms] ${
              openMenu === 'style'
                ? 'bg-[#2563EB] text-white'
                : 'text-ink hover:bg-surface-sc-high'
            }`}
          >
            <Palette className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </KeycapTooltip>

        {ideUrl && (
          <KeycapTooltip label={`Open in ${ideName}`}>
            <a
              href={ideUrl}
              onClick={(e) => e.stopPropagation()}
              aria-label={`Open in ${ideName}`}
              title={`Open in ${ideName} (${sourceLabel ?? ''})`}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[12px] text-[var(--morph-primary-fg)] transition-colors duration-[120ms] hover:bg-surface-sc-high"
            >
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
            </a>
          </KeycapTooltip>
        )}

        {instanceCount > 1 && onToggleHighlightInstances && (
          <button
            type="button"
            aria-pressed={highlightInstances}
            onClick={onToggleHighlightInstances}
            title={`Highlight all ${instanceCount} instances`}
            className={`inline-flex h-7 items-center rounded-[10px] border px-2 font-mono text-[11px] font-medium tabular-nums transition-colors ${
              highlightInstances
                ? 'border-[#2563EB]/45 bg-[#2563EB]/16 text-[var(--morph-primary-fg)]'
                : 'border-[var(--morph-hairline)] bg-surface-sc-high text-ink-muted hover:text-ink'
            }`}
          >
            {instanceCount}×
          </button>
        )}

        <KeycapTooltip label="Ask Morph" shortcut="/">
          <button
            type="button"
            onClick={() => {
              setOpenMenu('none');
              onAskAgent();
            }}
            aria-label="Ask Morph [/]"
            title="Ask Morph (/)"
            className="inline-flex h-8 w-8 items-center justify-center rounded-[12px] text-[var(--morph-primary-fg)] transition-colors duration-[120ms] hover:bg-surface-sc-high"
          >
            <MorphLogo size={16} variant="mono" title="Ask Morph" />
          </button>
        </KeycapTooltip>

        {isInteractiveElement(selectedNode) && (
          <div className="relative">
            <button
              type="button"
              aria-expanded={statesOpen}
              onClick={() => {
                setActivePopover(activePopover === 'mini-states' ? 'none' : 'mini-states');
              }}
              className={`inline-flex h-8 min-w-[82px] items-center justify-center gap-1 whitespace-nowrap rounded-[10px] px-2 text-[11px] font-medium transition-colors duration-[120ms] ${
                statesOpen || previewState !== 'default'
                  ? 'bg-[#2563EB]/15 text-[var(--morph-pill-active-fg)]'
                  : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
              }`}
            >
              <span>{previewState === 'default' ? 'States' : previewState === 'focus-visible' ? 'Focus' : previewState.charAt(0).toUpperCase() + previewState.slice(1)}</span>
            </button>
            {statesOpen && (
              <div
                role="group"
                aria-label="Preview interactive state"
                className={`morph-glass morph-popover-enter absolute left-0 flex items-center gap-0.5 rounded-[10px] p-1 shadow-xl ${
                  popoverPlacement === 'above' ? 'bottom-full mb-1.5' : 'top-full mt-1.5'
                }`}
                style={{ border: '1px solid var(--morph-hairline)' }}
              >
                {INTERACTIVE_STATE_OPTIONS.map((opt) => {
                  const active = previewState === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setPreviewState(opt.id);
                        const el = safeQueryVreElement(selectedNode.vreId);
                        if (el) {
                          if (opt.id === 'default') el.removeAttribute('data-morph-preview-state');
                          else el.setAttribute('data-morph-preview-state', opt.id);
                        }
                        flashDelta(opt.id === 'default' ? 'Default state' : `Preview ${opt.tailwindPrefix || opt.label}`);
                      }}
                      className={`h-6 whitespace-nowrap rounded-[7px] px-2 text-[11px] font-medium transition-colors ${
                        active ? 'bg-[#2563EB] text-white' : 'text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <KeycapTooltip label="Inspector">
          <button
            type="button"
            onClick={() => {
              setOpenMenu('none');
              onOpenInspector();
            }}
            aria-label="Inspector"
            title="Inspector"
            aria-pressed={false}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[12px] text-ink transition-colors duration-[120ms] hover:bg-surface-sc-high"
          >
            <SlidersHorizontal className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </KeycapTooltip>

        <KeycapTooltip
          label={
            hasCopiedStyle
              ? `More · Paste from <${copiedStyleSource || 'element'} />`
              : 'More'
          }
        >
          <button
            type="button"
            onClick={() => toggleMenu('more')}
            aria-expanded={openMenu === 'more'}
            aria-label="More actions"
            title="More actions"
            className={`relative inline-flex h-8 w-8 items-center justify-center rounded-[12px] transition-colors duration-[120ms] ${
              openMenu === 'more'
                ? 'bg-surface-sc-high text-ink'
                : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
            }`}
          >
            <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
            {hasCopiedStyle && (
              <span
                aria-hidden="true"
                className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-[#10B981]"
              />
            )}
          </button>
        </KeycapTooltip>
      </div>
  );

  return (
    <div
      ref={rootRef}
      data-morph-ignore="true"
      style={{ top, left: clampedLeft, zIndex: Z_LAYERS.MINI_TOOLBAR }}
      onMouseDown={(e) => e.stopPropagation()}
      className={`fixed ${fadeClass}`}
    >
      <div ref={stackRef} className="relative flex flex-col items-center gap-1.5">
        {stackAbove ? (
          <>
            {actionToolbarPill}
            {breadcrumbPill}
          </>
        ) : (
          <>
            {breadcrumbPill}
            {actionToolbarPill}
          </>
        )}
      </div>

      {/* Unified Quick Style Popover (direction-aware above/below toolbar) */}
      {openMenu === 'style' && (
        <div
          className={`morph-surface morph-popover-enter morph-glass w-[276px] space-y-2.5 rounded-2xl p-2.5 text-ink ring-1 ring-outline-variant/85 ${popoverPositionClass}`}
        >
          <div className="flex items-center justify-between px-0.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[-0.01em] text-ink">
              <span>Quick Style</span>
              <span className="rounded-full bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                {elementKind}
              </span>
            </span>
            {editCount > 0 && onResetQuickStyle && (
              <button
                type="button"
                onClick={() => {
                  onResetQuickStyle();
                  flashDelta('Reset element styles');
                }}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset
              </button>
            )}
          </div>

          <div className={`grid gap-1.5 ${cycleDefs.length === 2 ? 'grid-cols-2' : 'grid-cols-3'}`}>
            {cycleDefs.map((def) => (
              <button
                key={def.key}
                type="button"
                onClick={(e) =>
                  cycleControl(def.label, def.property, def.steps, def.current, e.shiftKey ? -1 : 1)
                }
                onContextMenu={(e) => {
                  e.preventDefault();
                  cycleControl(def.label, def.property, def.steps, def.current, -1);
                }}
                title={`Click to cycle ${def.label} · Shift / Right-click to step back`}
                className="group flex flex-col items-center justify-center rounded-xl bg-surface-sc-low px-2 py-1.5 ring-1 ring-outline-variant/55 transition-colors hover:bg-surface-sc-high hover:ring-primary/45 active:scale-[0.97]"
              >
                <span className="text-[11px] font-medium uppercase tracking-wide text-ink-subtle">
                  {def.label}
                </span>
                <span className="mt-0.5 font-mono text-[11px] font-semibold text-ink tabular-nums group-hover:text-[var(--morph-primary-fg)]">
                  {def.display}
                </span>
              </button>
            ))}
          </div>

          {elementKind === 'container' && (
            <div className="grid grid-cols-2 gap-1 rounded-full bg-surface-sc-low p-0.5 ring-1 ring-outline-variant/50">
              {(
                [
                  { label: 'Row', value: 'row', tw: 'flex-row' },
                  { label: 'Column', value: 'column', tw: 'flex-col' },
                ] as const
              ).map((dir) => {
                const isActive =
                  dir.value === 'column'
                    ? (selectedNode.computedBox.flexDirection || '').startsWith('column')
                    : !(selectedNode.computedBox.flexDirection || '').startsWith('column');
                return (
                  <button
                    key={dir.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      if (!selectedNode.computedBox.display.includes('flex')) {
                        onApplyQuickStyle('display', 'flex');
                      }
                      onApplyQuickStyle('flexDirection', dir.value);
                      flashDelta(`Direction: ${dir.tw}`);
                    }}
                    className={`rounded-full py-1 text-[11px] font-medium transition-colors ${
                      isActive ? 'bg-[#2563EB] text-white' : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
                    }`}
                  >
                    {dir.label}
                  </button>
                );
              })}
            </div>
          )}

          <div className="space-y-1.5 border-t border-outline-variant/45 pt-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[11px] font-medium text-ink-subtle">Surface</span>
              <span className="font-mono text-[11px] text-ink-muted">
                {curBgHex ?? 'none'}
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onApplyQuickStyle('backgroundColor', 'transparent');
                  flashDelta('Surface: bg-transparent');
                }}
                aria-label="No background color"
                title="No color (transparent)"
                className={`flex h-7 shrink-0 items-center justify-center gap-1 rounded-full bg-surface-sc-low px-2 text-[11px] font-medium ring-1 transition-transform hover:scale-105 ${
                  !curBgHex ? 'ring-2 ring-primary text-[var(--morph-primary-fg)]' : 'ring-outline-variant/70 text-ink-subtle hover:text-ink'
                }`}
              >
                <Ban className="h-3 w-3" />
                <span>None</span>
              </button>
              {sitePalette.map((hex) => {
                const isActive = curBgHex === hex;
                const ink = pickReadableInk(hex);
                return (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Set surface ${hex}`}
                    aria-pressed={isActive}
                    onClick={() => {
                      onApplyQuickStyle('backgroundColor', hex);
                      onApplyQuickStyle('color', ink);
                      flashDelta(`Surface: ${hex}`);
                    }}
                    title={`Site color ${hex} (auto-contrasts text)`}
                    className={`flex h-7 flex-1 items-center justify-center rounded-full ring-1 transition-transform hover:scale-105 ${
                      isActive ? 'ring-2 ring-primary ring-offset-1 ring-offset-surface' : 'ring-inset ring-black/20'
                    }`}
                    style={{ backgroundColor: hex, color: ink }}
                  >
                    {isActive && <Check className="h-3 w-3" strokeWidth={3} />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Lean 6-action More (...) Popover (direction-aware above/below toolbar) */}
      {openMenu === 'more' && (
        <div
          role="menu"
          aria-label="More element actions"
          className={`morph-surface morph-popover-enter morph-glass w-[224px] space-y-0.5 rounded-[16px] p-1.5 text-[12px] text-ink ring-1 ring-outline-variant/85 ${popoverPositionClass}`}
        >
          {/* 1. Add Note (C) */}
          {onAddNote && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onAddNote();
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-ink hover:bg-surface-sc-high"
            >
              <span className="flex items-center gap-2">
                <MessageSquarePlus className="h-3.5 w-3.5 text-amber-400" strokeWidth={1.75} />
                <span>Add Note</span>
              </span>
              <kbd className="font-mono text-[11px] text-ink-subtle">C</kbd>
            </button>
          )}

          {/* 2. Copy Style / Paste Style toggle */}
          {hasCopiedStyle && onPasteStyle ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onPasteStyle();
                flashDelta(`Pasted from <${copiedStyleSource || 'element'} />`);
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[var(--morph-emerald-fg)] hover:bg-surface-sc-high"
            >
              <span className="flex min-w-0 items-center gap-2">
                <ClipboardPaste className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">Paste Style</span>
              </span>
              <kbd className="font-mono text-[11px] opacity-80">{formatShortcut('Alt+Mod+V')}</kbd>
            </button>
          ) : (
            onCopyStyle && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  onCopyStyle();
                  flashDelta(`Copied style from <${selectedNode.componentName} />`);
                  setOpenMenu('none');
                }}
                className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-ink hover:bg-surface-sc-high"
              >
                <span className="flex items-center gap-2">
                  <Paintbrush className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
                  <span>Copy Styles</span>
                </span>
                <kbd className="font-mono text-[11px] text-ink-subtle">{formatShortcut('Alt+Mod+C')}</kbd>
              </button>
            )
          )}

          {/* 2b. Morph into Grabbed Section DNA */}
          {onMorphIntoDna && sectionDnaName && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onMorphIntoDna();
                flashDelta(`Morphed into ${sectionDnaName}`);
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[var(--morph-pill-active-fg)] hover:bg-surface-sc-high"
            >
              <span className="flex min-w-0 items-center gap-2">
                <LayoutGrid className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">Morph into Grabbed Layout</span>
              </span>
            </button>
          )}

          {/* 3. Lock / Unlock */}
          {onToggleLock && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onToggleLock();
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-ink hover:bg-surface-sc-high"
            >
              <span className="flex items-center gap-2">
                {selectedNode.isLocked ? (
                  <Unlock className="h-3.5 w-3.5 text-amber-400" strokeWidth={1.75} />
                ) : (
                  <Lock className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
                )}
                <span>{selectedNode.isLocked ? 'Unlock' : 'Lock'}</span>
              </span>
              <kbd className="font-mono text-[11px] text-ink-subtle">{formatShortcut('Shift+Mod+L')}</kbd>
            </button>
          )}

          {/* 4. Hide / Show */}
          {onToggleHide && (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                onToggleHide();
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-ink hover:bg-surface-sc-high"
            >
              <span className="flex items-center gap-2">
                {selectedNode.isHidden ? (
                  <Eye className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
                ) : (
                  <EyeOff className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
                )}
                <span>{selectedNode.isHidden ? 'Show' : 'Hide'}</span>
              </span>
              <kbd className="font-mono text-[11px] text-ink-subtle">{formatShortcut('Shift+Mod+H')}</kbd>
            </button>
          )}

          {/* 5. Open in IDE */}
          {ideUrl && sourceLabel && (
            <a
              href={ideUrl}
              role="menuitem"
              onClick={(e) => {
                e.stopPropagation();
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[var(--morph-primary-fg)] hover:bg-surface-sc-high"
            >
              <span className="flex min-w-0 items-center gap-2">
                <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span className="truncate">Open in {ideName}</span>
              </span>
              <span className="ml-2 max-w-[72px] truncate font-mono text-[11px] text-ink-subtle">
                {sourceLabel}
              </span>
            </a>
          )}

          {/* 6. Reset Element */}
          {onResetQuickStyle && (
            <>
              <div className="my-1 border-t border-[var(--morph-hairline)]" />
              <button
                type="button"
                role="menuitem"
                disabled={editCount === 0}
                onClick={() => {
                  onResetQuickStyle();
                  flashDelta('Reset element overrides');
                  setOpenMenu('none');
                }}
                className="flex w-full items-center justify-between rounded-[10px] px-2.5 py-1.5 text-[var(--morph-danger-fg)] hover:bg-figma-red/12 disabled:pointer-events-none disabled:opacity-40"
              >
                <span className="flex items-center gap-2">
                  <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                  <span>Reset Element</span>
                </span>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
});
