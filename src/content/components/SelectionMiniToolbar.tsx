import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Ban,
  Check,
  ChevronRight,
  ClipboardPaste,
  CopyPlus,
  Eye,
  EyeOff,
  Group,
  Image as ImageIcon,
  LayoutGrid,
  Lock,
  MessageSquarePlus,
  MoreHorizontal,
  MoveVertical,
  Paintbrush,
  Palette,
  Pipette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Ungroup,
  Unlock,
  Unlink,
} from 'lucide-react';
import type { DesignToken, FiberNodeInfo } from '../../types/editor';
import { clampFloatingToolbarRect, type SafeViewportBounds } from '../../utils/geometry';
import { buildIdeOpenUrl, formatIdeLabel, type IdeProtocol } from '../../utils/ideLinks';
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
  editScope?: 'instance' | 'all-instances';
  safeBounds?: SafeViewportBounds;
  ideProtocol?: IdeProtocol;
  repoPath?: string;
  onEyedropper?: (target: 'auto' | 'color') => void;
  onEditText: () => void;
  onApplyQuickStyle: (property: string, value: string) => void;
  onResetQuickStyle?: () => void;
  onSelectAncestor?: (vreId: string) => void;
  onToggleEditScope?: () => void;
  onDetachInstance?: () => void;
  onCopyStyle?: () => void;
  onPasteStyle?: () => void;
  onClearCopiedStyle?: () => void;
  onBringForward?: () => void;
  onSendBackward?: () => void;
  onAlign?: (align: 'left' | 'center' | 'right') => void;
  onTidyUp?: (gapPx?: number) => void;
  onToggleLock?: () => void;
  onToggleHide?: () => void;
  onDuplicate?: () => void;
  onUngroup?: () => void;
  onGroupInFlex?: (direction?: 'row' | 'col') => void;
  onDelete?: () => void;
  onAskAgent: () => void;
  onOpenInspector: () => void;
}

export const SelectionMiniToolbar: React.FC<SelectionMiniToolbarProps> = ({
  selectedNode,
  designTokens,
  editCount = 0,
  multiSelectedCount = 0,
  hasCopiedStyle = false,
  copiedStyleSource = null,
  inspectorOpen = false,
  editScope = 'instance',
  safeBounds,
  ideProtocol = 'cursor',
  repoPath = '',
  onEyedropper,
  onEditText,
  onApplyQuickStyle,
  onResetQuickStyle,
  onSelectAncestor,
  onToggleEditScope,
  onDetachInstance,
  onCopyStyle,
  onPasteStyle,
  onClearCopiedStyle,
  onBringForward,
  onSendBackward,
  onAlign,
  onTidyUp,
  onToggleLock,
  onToggleHide,
  onDuplicate,
  onUngroup,
  onGroupInFlex,
  onDelete,
  onAskAgent,
  onOpenInspector,
}) => {
  const [openMenu, setOpenMenu] = useState<'none' | 'layout' | 'style' | 'position' | 'more'>('none');
  const [deltaFlash, setDeltaFlash] = useState<string | null>(null);
  const deltaTimerRef = useRef<number | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const flashDelta = (text: string) => {
    setDeltaFlash(text);
    if (deltaTimerRef.current) window.clearTimeout(deltaTimerRef.current);
    deltaTimerRef.current = window.setTimeout(() => setDeltaFlash(null), 1900);
  };

  useEffect(() => {
    return () => {
      if (deltaTimerRef.current) window.clearTimeout(deltaTimerRef.current);
    };
  }, []);

  useEffect(() => {
    setOpenMenu('none');
    setDeltaFlash(null);
  }, [selectedNode.vreId]);

  useEffect(() => {
    if (openMenu === 'none') return;
    const onPointerDown = (e: PointerEvent) => {
      const root = rootRef.current;
      if (!root) return;
      // Use composedPath() so clicks inside the Shadow DOM root are never misclassified as outside clicks
      const inside = typeof e.composedPath === 'function'
        ? e.composedPath().includes(root)
        : Boolean(e.target instanceof Node && root.contains(e.target));
      if (!inside) {
        setOpenMenu('none');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenMenu('none');
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [openMenu]);

  const toggleMenu = (target: 'layout' | 'style' | 'position' | 'more') => {
    setOpenMenu((prev) => (prev === target ? 'none' : target));
  };

  const rect = selectedNode.computedBox.rect;
  const resolvedSafeBounds: SafeViewportBounds = safeBounds ?? {
    left: 12,
    top: 12,
    right: window.innerWidth - 12,
    bottom: Math.max(120, window.innerHeight - 72),
  };
  const toolbarSize = multiSelectedCount >= 2 ? { width: 290, height: 42 } : { width: 320, height: 74 };
  const clampedPos = clampFloatingToolbarRect(rect, toolbarSize, resolvedSafeBounds, {
    gap: 10,
    align: 'center',
    preferPlacement: 'above',
  });
  const top = clampedPos.top;
  const clampedLeft = clampedPos.left;
  const isText = selectedNode.textContent !== null;
  const elementKind = classifyElementKind(selectedNode);
  const instanceCount = selectedNode.instanceCount ?? 1;
  const ancestors = (selectedNode.ancestors ?? []).slice(0, 2).reverse();
  const hasEyeDropper = typeof window !== 'undefined' && 'EyeDropper' in window;
  const sourceFile = selectedNode.sourceLocation?.fileName ?? null;
  const sourceLine = selectedNode.sourceLocation?.lineNumber ?? null;
  const sourceLabel = sourceFile
    ? `${sourceFile.split(/[\\/]/).pop()}${sourceLine ? `:${sourceLine}` : ''}`
    : null;
  const ideUrl = sourceFile ? buildIdeOpenUrl(sourceFile, sourceLine, ideProtocol, repoPath) : null;
  const ideName = formatIdeLabel(ideProtocol);

  // Extract live site colors when Quick Style is open or node changes
  const sitePalette = useMemo(
    () => extractSitePaletteHexes(designTokens, 6),
    [designTokens, selectedNode.vreId]
  );

  // Current computed values for cycle pills
  const padBox = selectedNode.computedBox.padding;
  const curPad =
    padBox.top === padBox.right && padBox.right === padBox.bottom && padBox.bottom === padBox.left
      ? padBox.top
      : padBox.top;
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

  // Multi-select batch bar mode
  if (multiSelectedCount >= 2) {
    return (
      <div
        data-morph-ignore="true"
        style={{ top, left: clampedLeft, zIndex: Z_LAYERS.MINI_TOOLBAR }}
        onMouseDown={(e) => e.stopPropagation()}
        className="pointer-events-auto fixed flex flex-col gap-1.5"
      >
        <div
          role="toolbar"
          aria-label={`${multiSelectedCount} elements selected`}
          className="morph-surface morph-enter morph-glass flex w-fit items-center gap-1 rounded-full px-2 py-1 text-[11px] text-ink ring-1 ring-outline-variant/85"
        >
          <span className="rounded-full bg-primary-container/70 px-2 py-0.5 font-mono text-[11px] font-semibold text-on-primary-container">
            {multiSelectedCount} selected
          </span>
          {onGroupInFlex && (
            <button
              type="button"
              onClick={() => onGroupInFlex('row')}
              title="Group in Flex (Shift+A)"
              className="inline-flex h-7 items-center gap-1 rounded-full bg-surface-sc-high px-2.5 text-[11px] font-medium text-ink transition-colors hover:bg-surface-sc-highest"
            >
              <Group className="h-3.5 w-3.5 text-primary" />
              <span>Group</span>
            </button>
          )}
          {onTidyUp && (
            <button
              type="button"
              onClick={() => onTidyUp(12)}
              title="Tidy sibling spacing"
              className="inline-flex h-7 items-center gap-1 rounded-full bg-surface-sc-high px-2.5 text-[11px] font-medium text-ink transition-colors hover:bg-surface-sc-highest"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              <span>Tidy</span>
            </button>
          )}
          <button
            type="button"
            onClick={onAskAgent}
            title="Ask Morph about selection (/)"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-ink text-surface-sc-lowest transition-opacity hover:opacity-90"
          >
            <MessageSquarePlus className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={rootRef}
      data-morph-ignore="true"
      style={{ top, left: clampedLeft, zIndex: Z_LAYERS.MINI_TOOLBAR }}
      onMouseDown={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed flex flex-col gap-1"
    >
      {/* Unified Breadcrumb + Live W×H + Change Dot + Instance Scope Pill + Transient Delta */}
      <div className="flex w-fit max-w-[440px] flex-wrap items-center gap-1">
        <nav
          aria-label="Component ancestors"
          className="morph-glass flex min-w-0 items-center gap-1 overflow-hidden rounded-full px-2.5 py-0.5 text-[11px] text-ink-muted ring-1 ring-outline-variant/75"
        >
          {ancestors.map((anc) => (
            <React.Fragment key={anc.vreId}>
              <button
                type="button"
                onClick={() => onSelectAncestor?.(anc.vreId)}
                title={`Select <${anc.componentName} /> (${anc.tagName})`}
                className="truncate font-mono hover:text-ink"
              >
                {anc.componentName}
              </button>
              <ChevronRight className="h-2.5 w-2.5 shrink-0 text-ink-subtle" />
            </React.Fragment>
          ))}
          <span
            className="flex min-w-0 items-center gap-1 truncate font-mono font-semibold text-primary"
            title={`Selected ${elementKind}: <${selectedNode.componentName} />`}
          >
            {editCount > 0 && (
              <span
                aria-label={`${editCount} edit${editCount === 1 ? '' : 's'}`}
                title={`${editCount} edit${editCount === 1 ? '' : 's'} on <${selectedNode.componentName} />`}
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-400"
              />
            )}
            <span className="truncate">{selectedNode.componentName}</span>
          </span>
          <span className="ml-0.5 shrink-0 border-l border-outline-variant/60 pl-1.5 font-mono text-[10.5px] text-ink-subtle tabular-nums">
            {Math.round(rect.width)}×{Math.round(rect.height)}
          </span>
          {sourceLabel && ideUrl && (
            <a
              href={ideUrl}
              onClick={(e) => e.stopPropagation()}
              title={`Open in ${ideName} (${sourceFile}${sourceLine ? `:${sourceLine}` : ''})`}
              className="ml-0.5 shrink-0 border-l border-outline-variant/60 pl-1.5 font-mono text-[10.5px] text-primary transition-colors hover:text-primary-hover hover:underline"
            >
              {sourceLabel}
            </a>
          )}
        </nav>

        {instanceCount > 1 && (
          <div className="morph-glass flex shrink-0 items-center gap-0.5 rounded-full px-1 py-0.5 text-[11px] ring-1 ring-outline-variant/75">
            <button
              type="button"
              onClick={onToggleEditScope}
              title="Toggle editing this instance vs all matching instances"
              className={`rounded-full px-1.5 py-0.5 font-mono font-semibold transition-colors ${
                editScope === 'all-instances'
                  ? 'bg-primary text-white'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {editScope === 'all-instances' ? `All ${instanceCount}` : `1 of ${instanceCount}`}
            </button>
            {onDetachInstance && !selectedNode.isDetached && (
              <button
                type="button"
                onClick={onDetachInstance}
                aria-label="Detach instance"
                title="Detach instance (Opt+Cmd+B)"
                className="flex h-4 w-4 items-center justify-center rounded-full text-ink-muted hover:bg-surface-sc-high hover:text-ink"
              >
                <Unlink className="h-2.5 w-2.5" />
              </button>
            )}
          </div>
        )}
        {deltaFlash && (
          <div
            role="status"
            className="morph-enter shrink-0 rounded-full bg-surface-sc-highest px-2 py-0.5 font-mono text-[10px] font-medium text-ink shadow-md ring-1 ring-primary/40 tabular-nums"
          >
            {deltaFlash}
          </div>
        )}
      </div>

      {/* Main Compact Contextual Action Row */}
      <div
        role="toolbar"
        aria-label={`Quick actions for ${selectedNode.componentName}`}
        className="morph-surface morph-enter morph-glass flex w-fit items-center gap-0.5 rounded-full p-1 text-ink ring-1 ring-outline-variant/85"
      >
        {/* Contextual Primary Action by Element Type */}
        {elementKind === 'image' ? (
          <button
            type="button"
            onClick={() => cycleControl('Fit', 'objectFit', FIT_CYCLE, 'cover', 1)}
            onContextMenu={(e) => {
              e.preventDefault();
              cycleControl('Fit', 'objectFit', FIT_CYCLE, 'cover', -1);
            }}
            aria-label="Cycle image fit"
            title="Cycle image fit (cover / contain / fill)"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-sc-high"
          >
            <ImageIcon className="h-3.5 w-3.5 text-ink-muted" />
          </button>
        ) : elementKind === 'container' ? (
          <button
            type="button"
            onClick={() => toggleMenu('layout')}
            aria-expanded={openMenu === 'layout'}
            aria-label="Layout & gap controls"
            title={`Auto Layout · ${selectedNode.computedBox.display} · gap ${curGap || '0'}`}
            className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
              openMenu === 'layout'
                ? 'bg-primary-container text-on-primary-container'
                : 'text-ink hover:bg-surface-sc-high'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
          </button>
        ) : isText ? (
          <button
            type="button"
            onClick={onEditText}
            aria-label="Edit text"
            title={`Edit text <${selectedNode.componentName} /> · ${curSize || 'auto'} · ${curWeight || '400'} (T)`}
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-sc-high"
          >
            <Type className="h-3.5 w-3.5 text-ink-muted" />
          </button>
        ) : null}

        <button
          type="button"
          onClick={() => toggleMenu('style')}
          aria-expanded={openMenu === 'style'}
          aria-label="Quick style"
          title={
            elementKind === 'text'
              ? `Quick style · Size ${curSize || 'auto'} · Weight ${curWeight || '400'}`
              : elementKind === 'container'
                ? `Quick style · Gap ${curGap || '0'} · Pad ${curPad || '0'}`
                : `Quick style · Pad ${curPad || '0'} · Radius ${curRadius || '0'}`
          }
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
            openMenu === 'style'
              ? 'bg-primary-container text-on-primary-container'
              : 'text-ink hover:bg-surface-sc-high'
          }`}
        >
          <Palette className="h-3.5 w-3.5" />
        </button>

        {hasEyeDropper && onEyedropper && (
          <button
            type="button"
            onClick={(e) => onEyedropper(e.shiftKey ? 'color' : 'auto')}
            aria-label="Pick color from screen"
            title="Eyedropper (I · Shift+I for text color)"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-sc-high"
          >
            <Pipette className="h-3.5 w-3.5 text-ink-muted" />
          </button>
        )}

        <button
          type="button"
          onClick={() => toggleMenu('position')}
          aria-expanded={openMenu === 'position'}
          aria-label="Position and layer state"
          title="Position, Align, Tidy Up, Lock & Hide"
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
            openMenu === 'position'
              ? 'bg-primary-container text-on-primary-container'
              : 'text-ink hover:bg-surface-sc-high'
          }`}
        >
          <MoveVertical className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onAskAgent}
          aria-label="Ask Morph"
          title={`Ask Morph about <${selectedNode.componentName} /> (/)`}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-sc-high"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-primary" />
        </button>

        <div className="mx-0.5 h-4 w-px bg-outline-variant/70" />

        <button
          type="button"
          onClick={onOpenInspector}
          aria-label="Open Inspector"
          aria-pressed={inspectorOpen}
          title="Open full Inspector drawer"
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
            inspectorOpen
              ? 'bg-ink text-surface-sc-lowest'
              : 'text-ink hover:bg-surface-sc-high'
          }`}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={() => toggleMenu('more')}
          aria-expanded={openMenu === 'more'}
          aria-label="More actions"
          title={
            hasCopiedStyle
              ? `More actions · Paste style ready from <${copiedStyleSource || 'element'} />`
              : 'Copy style, Duplicate, Ungroup, Delete'
          }
          className={`relative inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
            openMenu === 'more'
              ? 'bg-surface-sc-high text-ink'
              : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
          }`}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
          {hasCopiedStyle && (
            <span
              aria-hidden="true"
              className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-emerald-400"
            />
          )}
        </button>
      </div>

      {/* Dedicated Auto Layout & Gap Popover (for Flex / Grid containers) */}
      {openMenu === 'layout' && (
        <div className="morph-surface morph-enter morph-glass w-[248px] space-y-2.5 rounded-2xl p-2.5 text-[11px] text-ink ring-1 ring-outline-variant/85">
          <div className="flex items-center justify-between px-0.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[-0.01em] text-ink">
              <span>Auto Layout</span>
              <span className="rounded-full bg-surface-sc-high px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-wide text-ink-subtle">
                {selectedNode.computedBox.display.includes('grid') ? 'grid' : 'flex'}
              </span>
            </span>
            <button
              type="button"
              onClick={(e) => cycleControl('Gap', 'gap', GAP_CYCLE, curGap, e.shiftKey ? -1 : 1)}
              onContextMenu={(e) => {
                e.preventDefault();
                cycleControl('Gap', 'gap', GAP_CYCLE, curGap, -1);
              }}
              title="Click to cycle gap · Shift / Right-click to step back"
              className="rounded-full bg-surface-sc-low px-2 py-0.5 font-mono text-[10.5px] font-semibold text-ink ring-1 ring-outline-variant/60 transition-colors hover:bg-surface-sc-high hover:text-primary tabular-nums"
            >
              gap {curGap === '0px' ? '0' : curGap || '0'}
            </button>
          </div>

          <div className="space-y-1">
            <span className="px-0.5 text-[10px] font-medium text-ink-subtle">Direction</span>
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
                      isActive ? 'morph-pill-active shadow-sm' : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
                    }`}
                  >
                    {dir.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="px-0.5 text-[10px] font-medium text-ink-subtle">Justify</span>
            <div className="grid grid-cols-4 gap-0.5 rounded-full bg-surface-sc-low p-0.5 ring-1 ring-outline-variant/50">
              {(
                [
                  { label: 'Start', value: 'flex-start', tw: 'justify-start' },
                  { label: 'Center', value: 'center', tw: 'justify-center' },
                  { label: 'Split', value: 'space-between', tw: 'justify-between' },
                  { label: 'End', value: 'flex-end', tw: 'justify-end' },
                ] as const
              ).map((j) => {
                const isActive = selectedNode.computedBox.justifyContent === j.value;
                return (
                  <button
                    key={j.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      onApplyQuickStyle('justifyContent', j.value);
                      flashDelta(j.tw);
                    }}
                    className={`rounded-full py-1 text-[10.5px] font-medium transition-colors ${
                      isActive ? 'morph-pill-active shadow-sm' : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
                    }`}
                  >
                    {j.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="px-0.5 text-[10px] font-medium text-ink-subtle">Align Items</span>
            <div className="grid grid-cols-3 gap-0.5 rounded-full bg-surface-sc-low p-0.5 ring-1 ring-outline-variant/50">
              {(
                [
                  { label: 'Start', value: 'flex-start', tw: 'items-start' },
                  { label: 'Center', value: 'center', tw: 'items-center' },
                  { label: 'End', value: 'flex-end', tw: 'items-end' },
                ] as const
              ).map((a) => {
                const isActive = selectedNode.computedBox.alignItems === a.value;
                return (
                  <button
                    key={a.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      onApplyQuickStyle('alignItems', a.value);
                      flashDelta(a.tw);
                    }}
                    className={`rounded-full py-1 text-[10.5px] font-medium transition-colors ${
                      isActive ? 'morph-pill-active shadow-sm' : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
                    }`}
                  >
                    {a.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* Compact 1-Row Cycle Pills + Live Site Palette Quick Style Popover */}
      {openMenu === 'style' && (
        <div className="morph-surface morph-enter morph-glass w-[276px] space-y-2.5 rounded-2xl p-2.5 text-ink ring-1 ring-outline-variant/85">
          <div className="flex items-center justify-between px-0.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold tracking-[-0.01em] text-ink">
              <span>Quick Style</span>
              <span className="rounded-full bg-surface-sc-high px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-wide text-ink-subtle">
                {elementKind}
              </span>
            </span>
            {onResetQuickStyle && (
              <button
                type="button"
                onClick={() => {
                  onResetQuickStyle();
                  flashDelta('Reset element styles');
                }}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset
              </button>
            )}
          </div>

          {/* 1-Row Click-to-Cycle Pills (Shift / Right-click steps backward) */}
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
                <span className="text-[9.5px] font-medium uppercase tracking-wide text-ink-subtle">
                  {def.label}
                </span>
                <span className="mt-0.5 font-mono text-[11.5px] font-semibold text-ink tabular-nums group-hover:text-primary">
                  {def.display}
                </span>
              </button>
            ))}
          </div>

          {/* Live Site Surface Row: None + Extracted Website Colors */}
          <div className="space-y-1.5 border-t border-outline-variant/45 pt-2">
            <div className="flex items-center justify-between px-0.5">
              <span className="text-[10px] font-medium text-ink-subtle">Surface</span>
              <span className="font-mono text-[10px] text-ink-muted">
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
                className={`flex h-7 shrink-0 items-center justify-center gap-1 rounded-full bg-surface-sc-low px-2 text-[10.5px] font-medium ring-1 transition-transform hover:scale-105 ${
                  !curBgHex ? 'ring-2 ring-primary text-primary' : 'ring-outline-variant/70 text-ink-subtle hover:text-ink'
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

      {/* Position & Layer State Popover */}
      {openMenu === 'position' && (
        <div className="morph-surface morph-enter morph-glass w-[236px] space-y-2 rounded-2xl p-2.5 text-[11px] text-ink ring-1 ring-outline-variant/85">
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => {
                onBringForward?.();
                setOpenMenu('none');
              }}
              className="flex items-center justify-center gap-1 rounded-full bg-surface-sc-high py-1.5 text-[11px] font-medium hover:bg-surface-sc-highest"
            >
              <ArrowUp className="h-3 w-3" />
              <span>Forward</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onSendBackward?.();
                setOpenMenu('none');
              }}
              className="flex items-center justify-center gap-1 rounded-full bg-surface-sc-high py-1.5 text-[11px] font-medium hover:bg-surface-sc-highest"
            >
              <ArrowDown className="h-3 w-3" />
              <span>Backward</span>
            </button>
          </div>
          {onAlign && (
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => onAlign('left')}
                title="Align Left"
                className="flex items-center justify-center rounded-full bg-surface-sc-high py-1.5 hover:bg-surface-sc-highest"
              >
                <AlignLeft className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAlign('center')}
                title="Align Center"
                className="flex items-center justify-center rounded-full bg-surface-sc-high py-1.5 hover:bg-surface-sc-highest"
              >
                <AlignCenter className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onAlign('right')}
                title="Align Right"
                className="flex items-center justify-center rounded-full bg-surface-sc-high py-1.5 hover:bg-surface-sc-highest"
              >
                <AlignRight className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          <div className="flex items-center gap-1 border-t border-outline-variant/50 pt-2">
            {onTidyUp && (
              <button
                type="button"
                onClick={() => {
                  onTidyUp(12);
                  setOpenMenu('none');
                }}
                className="flex h-7 flex-1 items-center justify-center gap-1 rounded-full bg-surface-sc-high text-[11px] font-medium hover:bg-surface-sc-highest"
              >
                <Sparkles className="h-3 w-3 text-emerald-400" />
                <span>Tidy</span>
              </button>
            )}
            {onToggleLock && (
              <button
                type="button"
                onClick={() => {
                  onToggleLock();
                  setOpenMenu('none');
                }}
                title={selectedNode.isLocked ? 'Unlock Layer' : 'Lock Layer (Shift+Cmd+L)'}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-sc-high hover:bg-surface-sc-highest"
              >
                {selectedNode.isLocked ? (
                  <Unlock className="h-3.5 w-3.5 text-amber-400" />
                ) : (
                  <Lock className="h-3.5 w-3.5" />
                )}
              </button>
            )}
            {onToggleHide && (
              <button
                type="button"
                onClick={() => {
                  onToggleHide();
                  setOpenMenu('none');
                }}
                title={selectedNode.isHidden ? 'Show Layer' : 'Hide Layer (Shift+Cmd+H)'}
                className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-sc-high hover:bg-surface-sc-highest"
              >
                {selectedNode.isHidden ? (
                  <Eye className="h-3.5 w-3.5 text-sky-400" />
                ) : (
                  <EyeOff className="h-3.5 w-3.5" />
                )}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Overflow (...) Popover */}
      {openMenu === 'more' && (
        <div className="morph-surface morph-enter morph-glass w-[216px] space-y-0.5 rounded-2xl p-1.5 text-[11px] text-ink ring-1 ring-outline-variant/85">
          {onCopyStyle && (
            <button
              type="button"
              onClick={() => {
                onCopyStyle();
                flashDelta(`Copied style from <${selectedNode.componentName} />`);
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 hover:bg-surface-sc-high"
            >
              <span className="flex items-center gap-2">
                <Paintbrush className="h-3.5 w-3.5" />
                Copy style
              </span>
              <kbd className="font-mono text-[10.5px] text-ink-subtle">⌥⌘C</kbd>
            </button>
          )}
          {hasCopiedStyle && onPasteStyle && (
            <div className="flex items-center gap-0.5 rounded-xl bg-emerald-500/12 pr-1 text-emerald-400">
              <button
                type="button"
                onClick={() => {
                  onPasteStyle();
                  flashDelta(`Pasted from <${copiedStyleSource || 'element'} />`);
                  setOpenMenu('none');
                }}
                className="flex flex-1 items-center justify-between rounded-xl px-2.5 py-1.5 text-left hover:bg-emerald-500/15"
              >
                <span className="flex min-w-0 items-center gap-2">
                  <ClipboardPaste className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">Paste style</span>
                </span>
                <kbd className="font-mono text-[10.5px] opacity-80">⌥⌘V</kbd>
              </button>
              {onClearCopiedStyle && (
                <button
                  type="button"
                  onClick={() => {
                    onClearCopiedStyle();
                    setOpenMenu('none');
                  }}
                  title="Clear copied style"
                  className="rounded-lg px-1.5 py-1 text-[10px] text-emerald-300/80 hover:bg-emerald-500/20 hover:text-emerald-200"
                >
                  Clear
                </button>
              )}
            </div>
          )}
          {(onCopyStyle || (hasCopiedStyle && onPasteStyle)) && (
            <div className="my-1 border-t border-outline-variant/45" />
          )}
          {onDuplicate && (
            <button
              type="button"
              onClick={() => {
                onDuplicate();
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 hover:bg-surface-sc-high"
            >
              <span className="flex items-center gap-2">
                <CopyPlus className="h-3.5 w-3.5" />
                Duplicate
              </span>
              <kbd className="font-mono text-[11px] text-ink-subtle">⌘D</kbd>
            </button>
          )}
          {onUngroup && (
            <button
              type="button"
              onClick={() => {
                onUngroup();
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 hover:bg-surface-sc-high"
            >
              <span className="flex items-center gap-2">
                <Ungroup className="h-3.5 w-3.5" />
                Ungroup
              </span>
              <kbd className="font-mono text-[11px] text-ink-subtle">⇧⌘G</kbd>
            </button>
          )}
          {onDetachInstance && instanceCount > 1 && !selectedNode.isDetached && (
            <button
              type="button"
              onClick={() => {
                onDetachInstance();
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 hover:bg-surface-sc-high"
            >
              <span className="flex items-center gap-2">
                <Unlink className="h-3.5 w-3.5" />
                Detach
              </span>
              <kbd className="font-mono text-[11px] text-ink-subtle">⌥⌘B</kbd>
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              onClick={() => {
                onDelete();
                setOpenMenu('none');
              }}
              className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-figma-red hover:bg-figma-red/15"
            >
              <span className="flex items-center gap-2">
                <Trash2 className="h-3.5 w-3.5" />
                Hide / Delete
              </span>
              <kbd className="font-mono text-[11px] text-figma-red">Del</kbd>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
