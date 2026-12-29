import React, { useEffect, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  AlignCenterHorizontal,
  ArrowDown,
  ArrowUp,
  ArrowUpCircle,
  Braces,
  ChevronRight,
  ClipboardCopy,
  Code2,
  Copy,
  CopyPlus,
  Diamond,
  Eye,
  EyeOff,
  Group,
  Layers,
  LayoutGrid,
  Lock,
  MessageSquarePlus,
  Paintbrush,
  Pipette,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  Ungroup,
  Unlock,
  Unlink,
  Wand2,
  Wind,
  type LucideIcon,
} from 'lucide-react';
import type { FiberNodeInfo, StackedLayerItem } from '../../types/editor';
import { clampFloatingToolbarRect, type SafeViewportBounds } from '../../utils/geometry';

type SubmenuId = 'layers' | 'arrange' | 'copy';

interface ContextMenuProps {
  x: number;
  y: number;
  node: FiberNodeInfo;
  hasEdits: boolean;
  hasDeltas: boolean;
  hasSavedVibe: boolean;
  stackedLayers?: StackedLayerItem[];
  hasCopiedStyle?: boolean;
  multiSelectedCount?: number;
  safeBounds?: SafeViewportBounds;
  onEditText: () => void;
  onSelectParent: () => void;
  onSelectLayer?: (vreId: string) => void;
  onDuplicate: () => void;
  onGroupInFlex?: () => void;
  onUngroup?: () => void;
  onDetachInstance?: () => void;
  onCopyStyle?: () => void;
  onPasteStyle?: () => void;
  onBringForward?: () => void;
  onSendBackward?: () => void;
  onTidyUp?: () => void;
  onCenterInParent?: () => void;
  onToggleLock?: () => void;
  onToggleHide?: () => void;
  onFocusComment: () => void;
  onAskMorph?: () => void;
  onStealVibe: () => void;
  onApplyVibe: () => void;
  onCopyTailwindDeltas: () => void;
  onCopyComputedTailwind: () => void;
  onCopyDesignPrompt: () => void;
  onCopySelector: () => void;
  onCopyComponentInfo: () => void;
  onResetElement: () => void;
  onDeleteElement: () => void;
  onClose: () => void;
}

interface MenuRowProps {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  danger?: boolean;
  accentClass?: string;
  disabled?: boolean;
  onClick: () => void;
  onMouseEnter?: () => void;
}

const MenuRow: React.FC<MenuRowProps> = ({
  icon: Icon,
  label,
  shortcut,
  danger = false,
  accentClass,
  disabled = false,
  onClick,
  onMouseEnter,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    onMouseEnter={onMouseEnter}
    className={`flex w-full items-center justify-between gap-2 rounded-[12px] px-2.5 py-1.5 text-left text-[12px] font-medium leading-tight transition-colors disabled:pointer-events-none disabled:opacity-40 ${
      danger
        ? 'text-figma-red hover:bg-figma-red/15'
        : 'text-ink hover:bg-primary-container hover:text-on-primary-container'
    }`}
  >
    <span className="flex min-w-0 items-center gap-2">
      <Icon
        className={`h-3.5 w-3.5 shrink-0 ${accentClass ?? (danger ? 'text-figma-red' : 'opacity-80')}`}
        strokeWidth={1.75}
      />
      <span className="truncate">{label}</span>
    </span>
    {shortcut && (
      <kbd className="shrink-0 font-mono text-[11px] font-normal opacity-60 tabular-nums">
        {shortcut}
      </kbd>
    )}
  </button>
);

export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  node,
  hasEdits,
  hasDeltas,
  hasSavedVibe,
  stackedLayers = [],
  hasCopiedStyle = false,
  multiSelectedCount = 0,
  safeBounds,
  onEditText,
  onSelectParent,
  onSelectLayer,
  onDuplicate,
  onGroupInFlex,
  onUngroup,
  onDetachInstance,
  onCopyStyle,
  onPasteStyle,
  onBringForward,
  onSendBackward,
  onTidyUp,
  onCenterInParent,
  onToggleLock,
  onToggleHide,
  onFocusComment,
  onAskMorph,
  onStealVibe,
  onApplyVibe,
  onCopyTailwindDeltas,
  onCopyComputedTailwind,
  onCopyDesignPrompt,
  onCopySelector,
  onCopyComponentInfo,
  onResetElement,
  onDeleteElement,
  onClose,
}) => {
  const [activeSubmenu, setActiveSubmenu] = useState<SubmenuId | null>(null);
  const [submenuTop, setSubmenuTop] = useState(0);
  const closeTimerRef = useRef<number | null>(null);

  const cancelCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const scheduleCloseSubmenu = () => {
    cancelCloseTimer();
    closeTimerRef.current = window.setTimeout(() => {
      closeTimerRef.current = null;
      setActiveSubmenu(null);
    }, 100);
  };

  useEffect(() => () => cancelCloseTimer(), []);

  const menuW = 232;
  const submenuW = 216;
  const estimatedMenuH = 380;
  const resolvedSafeBounds: SafeViewportBounds = safeBounds ?? {
    left: 12,
    top: 12,
    right: window.innerWidth - 12,
    bottom: Math.max(120, window.innerHeight - 72),
  };
  const clampedMenu = clampFloatingToolbarRect(
    { left: x, top: y, width: 0, height: 0 },
    { width: menuW, height: estimatedMenuH },
    resolvedSafeBounds,
    { gap: 0, align: 'start', preferPlacement: 'below' }
  );
  const left = clampedMenu.left;
  const top = clampedMenu.top;
  const flipSubmenuLeft = left + menuW + submenuW + 4 > resolvedSafeBounds.right;
  const submenuLeft = flipSubmenuLeft
    ? Math.max(resolvedSafeBounds.left, left - submenuW - 4)
    : Math.min(Math.max(resolvedSafeBounds.left, resolvedSafeBounds.right - submenuW), left + menuW + 4);
  const hasParent = node.hierarchy.length > 1;
  const canDetach = Boolean(onDetachInstance && (node.instanceCount ?? 1) > 1 && !node.isDetached);
  const hasSelectLayerMenu = hasParent || (stackedLayers.length > 0 && Boolean(onSelectLayer));

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  const openSubmenu = (id: SubmenuId, el: HTMLElement) => {
    cancelCloseTimer();
    const r = el.getBoundingClientRect();
    const estH = id === 'copy' ? 292 : id === 'arrange' ? 228 : 220;
    const clampedSub = clampFloatingToolbarRect(
      { left: submenuLeft, top: r.top - 4, width: 0, height: 0 },
      { width: submenuW, height: estH },
      resolvedSafeBounds,
      { gap: 0, align: 'start', preferPlacement: 'below' }
    );
    setSubmenuTop(clampedSub.top);
    setActiveSubmenu(id);
  };

  const SubmenuTrigger: React.FC<{ id: SubmenuId; icon: LucideIcon; label: string }> = ({
    id,
    icon: Icon,
    label,
  }) => {
    const isOpen = activeSubmenu === id;
    return (
      <button
        type="button"
        data-submenu-trigger={id}
        onMouseEnter={(e) => openSubmenu(id, e.currentTarget)}
        onClick={(e) => {
          if (isOpen) {
            setActiveSubmenu(null);
          } else {
            openSubmenu(id, e.currentTarget);
          }
        }}
        className={`flex w-full items-center justify-between gap-2 rounded-[12px] px-2.5 py-1.5 text-left text-[12px] font-medium leading-tight transition-colors ${
          isOpen
            ? 'morph-pill-active'
            : 'text-ink hover:bg-primary-container hover:text-on-primary-container'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2">
          <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.75} />
          <span className="truncate">{label}</span>
        </span>
        <ChevronRight className="h-3.5 w-3.5 shrink-0 opacity-60" strokeWidth={1.75} />
      </button>
    );
  };

  return (
    <div
      data-morph-context-menu="true"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
      className="pointer-events-none fixed inset-0"
    >
      {/* Main Compact Figma-Style Menu */}
      <div
        style={{ left, top, width: menuW, maxHeight: 'calc(100vh - 16px)' }}
        onMouseEnter={cancelCloseTimer}
        onMouseLeave={scheduleCloseSubmenu}
        className="morph-surface morph-enter morph-glass pointer-events-auto fixed overflow-y-auto rounded-[16px] p-1.5 text-ink"
      >
        {/* Compact Tonal Header */}
        <div
          onMouseEnter={() => setActiveSubmenu(null)}
          className="mb-1 flex items-center justify-between gap-2 rounded-[12px] bg-surface-sc-low px-2.5 py-1.5"
        >
          <div className="flex min-w-0 items-center gap-1.5">
            <Diamond className="h-2.5 w-2.5 shrink-0 fill-primary text-primary" />
            <span className="truncate font-mono text-[11px] font-semibold text-primary">
              &lt;{node.componentName} /&gt;
            </span>
          </div>
          <span className="shrink-0 rounded-md bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted tabular-nums">
            {Math.round(node.computedBox.rect.width)}×{Math.round(node.computedBox.rect.height)}
          </span>
        </div>

        {/* Primary Group */}
        {node.textContent !== null && (
          <MenuRow
            icon={Type}
            label="Edit Text"
            shortcut="T"
            onMouseEnter={() => setActiveSubmenu(null)}
            onClick={() => run(onEditText)}
          />
        )}
        <MenuRow
          icon={MessageSquarePlus}
          label="Add Comment"
          shortcut="C"
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => run(onFocusComment)}
        />
        {onAskMorph && (
          <MenuRow
            icon={Sparkles}
            label="Ask Morph"
            shortcut="/"
            accentClass="text-primary"
            onMouseEnter={() => setActiveSubmenu(null)}
            onClick={() => run(onAskMorph)}
          />
        )}

        <div className="my-1 h-px bg-outline-variant/40" />

        {/* Submenu Group */}
        {hasSelectLayerMenu && <SubmenuTrigger id="layers" icon={Layers} label="Select Layer" />}
        <SubmenuTrigger id="arrange" icon={LayoutGrid} label="Arrange & Layout" />
        <SubmenuTrigger id="copy" icon={ClipboardCopy} label="Copy / Paste as" />

        <div className="my-1 h-px bg-outline-variant/40" />

        {/* Manage Group */}
        <MenuRow
          icon={CopyPlus}
          label="Duplicate"
          shortcut="⌘D"
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => run(onDuplicate)}
        />
        {onToggleLock && (
          <MenuRow
            icon={node.isLocked ? Unlock : Lock}
            label={node.isLocked ? 'Unlock' : 'Lock'}
            shortcut="⇧⌘L"
            onMouseEnter={() => setActiveSubmenu(null)}
            onClick={() => run(onToggleLock)}
          />
        )}
        {onToggleHide && (
          <MenuRow
            icon={node.isHidden ? Eye : EyeOff}
            label={node.isHidden ? 'Show' : 'Hide'}
            shortcut="⇧⌘H"
            onMouseEnter={() => setActiveSubmenu(null)}
            onClick={() => run(onToggleHide)}
          />
        )}

        <div className="my-1 h-px bg-outline-variant/40" />

        {/* Footer */}
        {hasEdits && (
          <MenuRow
            icon={RotateCcw}
            label="Reset Overrides"
            onMouseEnter={() => setActiveSubmenu(null)}
            onClick={() => run(onResetElement)}
          />
        )}
        <MenuRow
          icon={Trash2}
          label="Remove"
          shortcut="Del"
          danger
          onMouseEnter={() => setActiveSubmenu(null)}
          onClick={() => run(onDeleteElement)}
        />
      </div>

      {/* Exclusive Active Hover Submenu */}
      {activeSubmenu && (
        <div
          data-submenu-panel={activeSubmenu}
          onMouseEnter={cancelCloseTimer}
          onMouseLeave={scheduleCloseSubmenu}
          style={{
            left: submenuLeft,
            top: Math.max(12, Math.min(submenuTop, window.innerHeight - 360)),
            width: submenuW,
            maxHeight: 'calc(100vh - 88px)',
          }}
          className="morph-surface morph-enter morph-glass pointer-events-auto fixed overflow-y-auto rounded-[16px] p-1.5 text-ink"
        >
          {/* Invisible hover bridge between main menu and submenu */}
          <div
            className={`absolute top-0 h-full w-2 ${flipSubmenuLeft ? '-right-2' : '-left-2'}`}
            aria-hidden="true"
          />

          {activeSubmenu === 'layers' && (
            <>
              {hasParent && (
                <MenuRow
                  icon={ArrowUpCircle}
                  label="Select Parent"
                  shortcut="⇧↵"
                  onClick={() => run(onSelectParent)}
                />
              )}
              {hasParent && stackedLayers.length > 0 && (
                <div className="my-1 h-px bg-outline-variant/40" />
              )}
              {onSelectLayer &&
                stackedLayers.map((layer) => (
                  <button
                    key={`${layer.vreId}-${layer.depth}`}
                    type="button"
                    onClick={() => run(() => onSelectLayer(layer.vreId))}
                    className="flex w-full items-center justify-between gap-2 rounded-[12px] px-2.5 py-1.5 text-left text-[12px] text-ink transition-colors hover:bg-primary-container hover:text-on-primary-container"
                  >
                    <span className="truncate font-mono text-[11px]">{layer.componentName}</span>
                    <span className="shrink-0 font-mono text-[11px] opacity-60">{layer.tagName}</span>
                  </button>
                ))}
            </>
          )}

          {activeSubmenu === 'arrange' && (
            <>
              {onGroupInFlex && (
                <MenuRow
                  icon={Group}
                  label="Group in Flex"
                  shortcut="⇧A"
                  disabled={multiSelectedCount < 2}
                  onClick={() => run(onGroupInFlex)}
                />
              )}
              {onUngroup && (
                <MenuRow
                  icon={Ungroup}
                  label="Ungroup"
                  shortcut="⇧⌘G"
                  onClick={() => run(onUngroup)}
                />
              )}
              {canDetach && onDetachInstance && (
                <MenuRow
                  icon={Unlink}
                  label="Detach Instance"
                  shortcut="⌥⌘B"
                  onClick={() => run(onDetachInstance)}
                />
              )}
              {(onGroupInFlex || onUngroup || canDetach) && (onTidyUp || onCenterInParent) && (
                <div className="my-1 h-px bg-outline-variant/40" />
              )}
              {onTidyUp && (
                <MenuRow icon={Sparkles} label="Tidy Up" onClick={() => run(onTidyUp)} />
              )}
              {onCenterInParent && (
                <MenuRow
                  icon={AlignCenterHorizontal}
                  label="Center in Parent"
                  onClick={() => run(onCenterInParent)}
                />
              )}
              {(onBringForward || onSendBackward) && (
                <div className="my-1 h-px bg-outline-variant/40" />
              )}
              {onBringForward && (
                <MenuRow
                  icon={ArrowUp}
                  label="Bring Forward"
                  shortcut="]"
                  onClick={() => run(onBringForward)}
                />
              )}
              {onSendBackward && (
                <MenuRow
                  icon={ArrowDown}
                  label="Send Backward"
                  shortcut="["
                  onClick={() => run(onSendBackward)}
                />
              )}
            </>
          )}

          {activeSubmenu === 'copy' && (
            <>
              {onCopyStyle && (
                <MenuRow
                  icon={Paintbrush}
                  label="Copy Style"
                  shortcut="⌥⌘C"
                  onClick={() => run(onCopyStyle)}
                />
              )}
              {onPasteStyle && hasCopiedStyle && (
                <MenuRow
                  icon={Paintbrush}
                  label="Paste Style"
                  shortcut="⌥⌘V"
                  accentClass="text-emerald-500"
                  onClick={() => run(onPasteStyle)}
                />
              )}
              <MenuRow
                icon={Pipette}
                label="Steal Vibe"
                onClick={() => run(onStealVibe)}
              />
              {hasSavedVibe && (
                <MenuRow
                  icon={Paintbrush}
                  label="Apply Vibe"
                  accentClass="text-emerald-500"
                  onClick={() => run(onApplyVibe)}
                />
              )}
              <div className="my-1 h-px bg-outline-variant/40" />
              {hasDeltas && (
                <MenuRow
                  icon={Code2}
                  label="Copy Tailwind Diff"
                  onClick={() => run(onCopyTailwindDeltas)}
                />
              )}
              <MenuRow
                icon={Wind}
                label="Copy Computed Tailwind"
                onClick={() => run(onCopyComputedTailwind)}
              />
              <MenuRow
                icon={Wand2}
                label="Copy Agent Prompt"
                onClick={() => run(onCopyDesignPrompt)}
              />
              <MenuRow
                icon={Braces}
                label="Copy Component Info"
                onClick={() => run(onCopyComponentInfo)}
              />
              <MenuRow
                icon={Copy}
                label="Copy Selector"
                onClick={() => run(onCopySelector)}
              />
            </>
          )}
        </div>
      )}
    </div>
  );
};
