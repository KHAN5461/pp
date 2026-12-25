import React, { useEffect, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Check,
  ChevronRight,
  ClipboardPaste,
  CopyPlus,
  Eye,
  EyeOff,
  Group,
  Lock,
  MessageSquarePlus,
  MoreHorizontal,
  MoveVertical,
  Paintbrush,
  Palette,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Ungroup,
  Unlock,
  Unlink,
} from 'lucide-react';
import type { FiberNodeInfo } from '../../types/editor';

interface SelectionMiniToolbarProps {
  selectedNode: FiberNodeInfo;
  multiSelectedCount?: number;
  hasCopiedStyle?: boolean;
  copiedStyleSource?: string | null;
  inspectorOpen?: boolean;
  editScope?: 'instance' | 'all-instances';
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

const QUICK_PADDING_STEPS = ['8px', '12px', '16px', '24px'];
const QUICK_RADIUS_STEPS = ['0px', '8px', '12px', '9999px'];
const QUICK_SURFACE_SWATCHES = [
  { label: 'Obsidian', bg: '#18181b', color: '#f4f4f5' },
  { label: 'Cobalt', bg: '#2563eb', color: '#ffffff' },
  { label: 'Paper', bg: '#f4f4f5', color: '#18181b' },
  { label: 'Emerald', bg: '#059669', color: '#ffffff' },
];

export const SelectionMiniToolbar: React.FC<SelectionMiniToolbarProps> = ({
  selectedNode,
  multiSelectedCount = 0,
  hasCopiedStyle = false,
  copiedStyleSource = null,
  inspectorOpen = false,
  editScope = 'instance',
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
  const [openMenu, setOpenMenu] = useState<'none' | 'style' | 'position' | 'more'>('none');
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setOpenMenu('none');
  }, [selectedNode.vreId]);

  useEffect(() => {
    if (openMenu === 'none') return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node | null;
      if (rootRef.current && target && !rootRef.current.contains(target)) {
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

  const toggleMenu = (target: 'style' | 'position' | 'more') => {
    setOpenMenu((prev) => (prev === target ? 'none' : target));
  };

  const rect = selectedNode.computedBox.rect;
  const placeBelow = rect.top < 148 && rect.bottom + 96 < window.innerHeight;
  const top = placeBelow ? rect.bottom + 12 : Math.max(16, rect.top - 86);
  const clampedLeft = Math.max(12, Math.min(window.innerWidth - 360, rect.left));
  const isText = selectedNode.textContent !== null;
  const instanceCount = selectedNode.instanceCount ?? 1;
  const ancestors = (selectedNode.ancestors ?? []).slice(0, 2).reverse();

  // Compute active Quick Style indicators from current node styles
  const padBox = selectedNode.computedBox.padding;
  const activePadding =
    padBox.top === padBox.right && padBox.right === padBox.bottom && padBox.bottom === padBox.left
      ? padBox.top
      : null;
  const activeRadius = selectedNode.computedBox.borderRadius;
  const normalizeColor = (c?: string) => (c || '').replace(/\s+/g, '').toLowerCase();
  const hexToRgbStr = (hex: string) => {
    const clean = hex.replace('#', '');
    if (clean.length !== 6) return '';
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return `rgb(${r},${g},${b})`;
  };
  const currentBgNorm = normalizeColor(selectedNode.computedBox.backgroundColor);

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
      {/* Slim Ancestor Breadcrumb + Optional Instance Scope Pill */}
      {(ancestors.length > 0 || instanceCount > 1) && (
        <div className="flex w-fit max-w-[340px] items-center gap-1">
          {ancestors.length > 0 && (
            <nav
              aria-label="Component ancestors"
              className="morph-glass flex min-w-0 items-center gap-0.5 overflow-hidden rounded-full px-2 py-0.5 text-[11px] text-ink-muted ring-1 ring-outline-variant/75"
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
              <span className="truncate font-mono font-semibold text-primary">
                {selectedNode.componentName}
              </span>
            </nav>
          )}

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
        </div>
      )}

      {/* Main Compact Action Row */}
      <div
        role="toolbar"
        aria-label={`Quick actions for ${selectedNode.componentName}`}
        className="morph-surface morph-enter morph-glass flex w-fit items-center gap-0.5 rounded-full p-1 text-ink ring-1 ring-outline-variant/85"
      >
        <button
          type="button"
          onClick={onEditText}
          disabled={!isText}
          aria-label="Edit text"
          title={isText ? 'Edit text inline (T)' : 'No direct text node'}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-sc-high disabled:opacity-35"
        >
          <Type className="h-3.5 w-3.5 text-ink-muted" />
        </button>

        <button
          type="button"
          onClick={() => toggleMenu('style')}
          aria-expanded={openMenu === 'style'}
          aria-label="Quick style"
          title="Quick spacing, radius & color"
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
            openMenu === 'style'
              ? 'bg-primary-container text-on-primary-container'
              : 'text-ink hover:bg-surface-sc-high'
          }`}
        >
          <Palette className="h-3.5 w-3.5" />
        </button>

        {(onCopyStyle || onPasteStyle) && (
          <button
            type="button"
            onClick={() => (hasCopiedStyle && onPasteStyle ? onPasteStyle() : onCopyStyle?.())}
            onContextMenu={(e) => {
              if (!hasCopiedStyle || !onClearCopiedStyle) return;
              e.preventDefault();
              onClearCopiedStyle();
            }}
            aria-label={hasCopiedStyle ? 'Paste style' : 'Copy style'}
            title={
              hasCopiedStyle
                ? `Paste style from <${copiedStyleSource || 'element'} /> (⌥⌘V) · Right-click to clear`
                : 'Copy style — colors, radius, padding & font (⌥⌘C)'
            }
            className={`relative inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
              hasCopiedStyle
                ? 'bg-emerald-500/20 text-emerald-400 ring-1 ring-emerald-500/45 hover:bg-emerald-500/30'
                : 'text-ink hover:bg-surface-sc-high'
            }`}
          >
            {hasCopiedStyle ? (
              <>
                <ClipboardPaste className="h-3.5 w-3.5" />
                <span className="absolute right-0.5 top-0.5 h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </>
            ) : (
              <Paintbrush className="h-3.5 w-3.5" />
            )}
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
          title="Attach to Ask Morph companion (/)"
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
            onDetachInstance && instanceCount > 1 && !selectedNode.isDetached
              ? 'Duplicate, Detach, Ungroup, Delete'
              : 'Duplicate, Ungroup, Delete'
          }
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
            openMenu === 'more'
              ? 'bg-surface-sc-high text-ink'
              : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
          }`}
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Quick Style Popover */}
      {openMenu === 'style' && (
        <div className="morph-surface morph-enter morph-glass w-[288px] space-y-2.5 rounded-2xl p-3 text-ink ring-1 ring-outline-variant/85">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold tracking-[-0.01em] text-ink">
              Quick Style
            </span>
            {onResetQuickStyle && (
              <button
                type="button"
                onClick={onResetQuickStyle}
                className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10.5px] font-medium text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                Reset
              </button>
            )}
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-medium text-ink-subtle">Padding</span>
              {activePadding && (
                <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                  {activePadding}
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-0.5 rounded-full bg-surface-sc-low p-0.5 ring-1 ring-outline-variant/50">
              {QUICK_PADDING_STEPS.map((val) => {
                const isActive = activePadding === val;
                return (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onApplyQuickStyle('padding', val)}
                    className={`rounded-full py-1 font-mono text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'morph-pill-active shadow-sm'
                        : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
                    }`}
                  >
                    {val}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="text-[10.5px] font-medium text-ink-subtle">Radius</span>
              {activeRadius && (
                <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                  {activeRadius === '9999px' ? 'full' : activeRadius}
                </span>
              )}
            </div>
            <div className="grid grid-cols-4 gap-0.5 rounded-full bg-surface-sc-low p-0.5 ring-1 ring-outline-variant/50">
              {QUICK_RADIUS_STEPS.map((val) => {
                const isActive =
                  activeRadius === val || (val === '9999px' && parseFloat(activeRadius) >= 999);
                return (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => onApplyQuickStyle('borderRadius', val)}
                    className={`rounded-full py-1 font-mono text-[11px] font-medium transition-colors ${
                      isActive
                        ? 'morph-pill-active shadow-sm'
                        : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
                    }`}
                  >
                    {val === '9999px' ? 'full' : val}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[10.5px] font-medium text-ink-subtle">Surface</span>
            <div className="grid grid-cols-2 gap-1.5">
              {QUICK_SURFACE_SWATCHES.map((sw) => {
                const isActive = currentBgNorm === hexToRgbStr(sw.bg);
                return (
                  <button
                    key={sw.label}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      onApplyQuickStyle('backgroundColor', sw.bg);
                      onApplyQuickStyle('color', sw.color);
                    }}
                    title={`${sw.label} (${sw.bg})`}
                    className={`flex h-8 items-center gap-2 rounded-xl px-2.5 text-[11px] font-medium transition-all ${
                      isActive
                        ? 'bg-surface-sc-highest text-ink ring-1 ring-primary'
                        : 'bg-surface-sc-low text-ink-muted ring-1 ring-outline-variant/50 hover:bg-surface-sc-high hover:text-ink'
                    }`}
                  >
                    <span
                      className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full ring-1 ring-inset ring-black/20"
                      style={{ backgroundColor: sw.bg, color: sw.color }}
                    >
                      {isActive && <Check className="h-2.5 w-2.5" strokeWidth={3} />}
                    </span>
                    <span className="truncate">{sw.label}</span>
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
        <div className="morph-surface morph-enter morph-glass w-[196px] space-y-0.5 rounded-2xl p-1.5 text-[11px] text-ink ring-1 ring-outline-variant/85">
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
