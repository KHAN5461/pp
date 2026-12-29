import React from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  Copy,
  Diamond,
  ExternalLink,
  MessageSquarePlus,
  RotateCcw,
  Sparkles,
  Type,
  type LucideIcon,
} from 'lucide-react';
import type { FiberNodeInfo, StackedLayerItem } from '../../types/editor';
import { clampFloatingToolbarRect, type SafeViewportBounds } from '../../core/dom/geometry';
import { buildIdeOpenUrl, formatIdeLabel, type IdeProtocol } from '../../utils/ideLinks';

interface ContextMenuProps {
  x: number;
  y: number;
  node: FiberNodeInfo;
  hasEdits: boolean;
  hasDeltas?: boolean;
  hasSavedVibe?: boolean;
  stackedLayers?: StackedLayerItem[];
  hasCopiedStyle?: boolean;
  multiSelectedCount?: number;
  safeBounds?: SafeViewportBounds;
  ideProtocol?: IdeProtocol;
  repoPath?: string;
  onEditText: () => void;
  onSelectParent?: () => void;
  onSelectLayer?: (vreId: string) => void;
  onDuplicate?: () => void;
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
  onStealVibe?: () => void;
  onApplyVibe?: () => void;
  onCopyTailwindDeltas?: () => void;
  onCopyComputedTailwind?: () => void;
  onCopyDesignPrompt?: () => void;
  onCopySelector?: () => void;
  onCopyComponentInfo: () => void;
  onResetElement: () => void;
  onDeleteElement?: () => void;
  onClose: () => void;
}

interface MenuRowProps {
  icon: LucideIcon;
  label: string;
  shortcut?: string;
  accentClass?: string;
  disabled?: boolean;
  onClick: () => void;
}

const MenuRow: React.FC<MenuRowProps> = ({
  icon: Icon,
  label,
  shortcut,
  accentClass,
  disabled = false,
  onClick,
}) => (
  <button
    type="button"
    disabled={disabled}
    onClick={onClick}
    className="flex w-full items-center justify-between gap-2 rounded-[12px] px-2.5 py-1.5 text-left text-[12px] font-medium leading-tight text-ink transition-colors hover:bg-surface-sc-high disabled:pointer-events-none disabled:opacity-40"
  >
    <span className="flex min-w-0 items-center gap-2">
      <Icon
        className={`h-3.5 w-3.5 shrink-0 ${accentClass ?? 'opacity-80'}`}
        strokeWidth={1.75}
      />
      <span className="truncate">{label}</span>
    </span>
    {shortcut && (
      <kbd className="shrink-0 font-mono text-[11px] font-normal text-ink-subtle tabular-nums">
        {shortcut}
      </kbd>
    )}
  </button>
);

/**
 * Calm right-click menu capped strictly to 5 grouped actions:
 * 1. Edit Text (T)
 * 2. Ask Morph (/)
 * 3. Add Note (C)
 * 4. Copy Spec / Open in IDE
 * 5. Reset Element
 */
export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  node,
  hasEdits,
  safeBounds,
  ideProtocol = 'cursor',
  repoPath = '',
  onEditText,
  onFocusComment,
  onAskMorph,
  onCopyComponentInfo,
  onResetElement,
  onClose,
}) => {
  const menuW = 240;
  const estimatedMenuH = 240;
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

  const sourceFile = node.sourceLocation?.fileName ?? null;
  const sourceLine = node.sourceLocation?.lineNumber ?? null;
  const ideUrl = sourceFile
    ? buildIdeOpenUrl(sourceFile, sourceLine, ideProtocol, repoPath)
    : null;
  const ideLabel = formatIdeLabel(ideProtocol);

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      data-morph-context-menu="true"
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
      className="pointer-events-none fixed inset-0"
    >
      <div
        role="menu"
        aria-label="Element actions"
        style={{ left: clampedMenu.left, top: clampedMenu.top, width: menuW }}
        className="morph-surface morph-enter pointer-events-auto fixed rounded-[16px] p-1.5 text-ink"
      >
        {/* Compact Tonal Header */}
        <div className="mb-1 flex items-center justify-between gap-2 rounded-[12px] bg-surface-sc-low px-2.5 py-1.5">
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

        {/* Group 1: Edit & Ask */}
        <MenuRow
          icon={Type}
          label="Edit Text"
          shortcut="T"
          disabled={node.textContent === null}
          onClick={() => run(onEditText)}
        />
        {onAskMorph && (
          <MenuRow
            icon={Sparkles}
            label="Ask Morph"
            shortcut="/"
            accentClass="text-[#2563EB]"
            onClick={() => run(onAskMorph)}
          />
        )}
        <MenuRow
          icon={MessageSquarePlus}
          label="Add Note"
          shortcut="C"
          accentClass="text-amber-400"
          onClick={() => run(onFocusComment)}
        />

        <div className="my-1 h-px bg-outline-variant/40" />

        {/* Group 2: Copy Spec / Open in IDE */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => run(onCopyComponentInfo)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-[12px] px-2.5 py-1.5 text-left text-[12px] font-medium text-ink transition-colors hover:bg-surface-sc-high"
          >
            <Copy className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.75} />
            <span className="truncate">Copy Spec</span>
          </button>
          {ideUrl && (
            <a
              href={ideUrl}
              onClick={onClose}
              title={`Open in ${ideLabel}`}
              aria-label={`Open in ${ideLabel}`}
              className="flex h-7 shrink-0 items-center gap-1 rounded-[10px] bg-surface-sc-low px-2 text-[11px] font-medium text-[#2563EB] transition-colors hover:bg-surface-sc-high"
            >
              <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span>IDE</span>
            </a>
          )}
        </div>

        <div className="my-1 h-px bg-outline-variant/40" />

        {/* Group 3: Reset */}
        <MenuRow
          icon={RotateCcw}
          label="Reset Element"
          disabled={!hasEdits}
          onClick={() => run(onResetElement)}
        />
      </div>
    </div>
  );
};
