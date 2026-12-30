import React, { useEffect, useRef } from 'react';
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
import type { FiberNodeInfo } from '../../types/editor';
import { clampFloatingToolbarRect, type SafeViewportBounds } from '../../core/dom/geometry';
import { buildIdeOpenUrl, formatIdeLabel, type IdeProtocol } from '../../utils/ideLinks';

interface ContextMenuProps {
  x: number;
  y: number;
  node: FiberNodeInfo;
  hasEdits: boolean;
  safeBounds?: SafeViewportBounds;
  ideProtocol?: IdeProtocol;
  repoPath?: string;
  onEditText: () => void;
  onFocusComment: () => void;
  onAskMorph?: () => void;
  onCopyComponentInfo: () => void;
  onResetElement: () => void;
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
    role="menuitem"
    disabled={disabled}
    onClick={onClick}
    className="flex w-full items-center justify-between gap-2 rounded-[12px] px-2.5 py-1.5 text-left text-[12px] font-medium leading-tight text-ink transition-colors hover:bg-surface-sc-high focus-visible:bg-surface-sc-high disabled:pointer-events-none disabled:opacity-40"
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

function getMenuItems(menuEl: HTMLElement): HTMLElement[] {
  return Array.from(menuEl.querySelectorAll<HTMLElement>('[role="menuitem"]')).filter(
    (el) => !el.hasAttribute('disabled') && el.getAttribute('aria-disabled') !== 'true'
  );
}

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
  const menuRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    const menuEl = menuRef.current;
    if (!menuEl) return;
    const root = menuEl.getRootNode?.() as Document | ShadowRoot | undefined;
    const previouslyFocused =
      ((root && 'activeElement' in root ? root.activeElement : document.activeElement) as
        | HTMLElement
        | null) ?? null;

    const firstItem = getMenuItems(menuEl)[0];
    if (firstItem && typeof firstItem.focus === 'function') {
      firstItem.focus({ preventScroll: true });
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      const items = getMenuItems(menuEl);
      if (items.length === 0) return;
      e.preventDefault();
      e.stopPropagation();

      const activeEl =
        (root && 'activeElement' in root ? root.activeElement : document.activeElement) as
          | HTMLElement
          | null;
      const currentIdx = activeEl ? items.indexOf(activeEl) : -1;

      if (e.key === 'Home') {
        items[0].focus({ preventScroll: true });
      } else if (e.key === 'End') {
        items[items.length - 1].focus({ preventScroll: true });
      } else if (e.key === 'ArrowDown') {
        const nextIdx = currentIdx >= 0 ? (currentIdx + 1) % items.length : 0;
        items[nextIdx].focus({ preventScroll: true });
      } else if (e.key === 'ArrowUp') {
        const prevIdx =
          currentIdx >= 0 ? (currentIdx - 1 + items.length) % items.length : items.length - 1;
        items[prevIdx].focus({ preventScroll: true });
      }
    };

    const eventRoot =
      root && typeof root.addEventListener === 'function' ? (root as EventTarget) : menuEl;
    eventRoot.addEventListener('keydown', handleKeyDown as EventListener, true);
    return () => {
      eventRoot.removeEventListener('keydown', handleKeyDown as EventListener, true);
      if (previouslyFocused && previouslyFocused.isConnected !== false) {
        previouslyFocused.focus?.({ preventScroll: true });
      }
    };
  }, []);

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
        ref={menuRef}
        role="menu"
        aria-label="Element actions"
        style={{
          left: clampedMenu.left,
          top: clampedMenu.top,
          width: menuW,
        }}
        className="morph-surface morph-popover-enter pointer-events-auto fixed rounded-[16px] p-1.5 text-ink"
      >
        {/* Compact Tonal Header */}
        <div className="mb-1 flex items-center justify-between gap-2 rounded-[12px] bg-surface-sc-low px-2.5 py-1.5">
          <div className="flex min-w-0 items-center gap-1.5">
            <Diamond
              className="h-3.5 w-3.5 shrink-0 fill-primary text-[var(--morph-primary-fg)]"
              strokeWidth={1.75}
            />
            <span className="truncate font-mono text-[11px] font-semibold text-[var(--morph-primary-fg)]">
              &lt;{node.componentName} /&gt;
            </span>
          </div>
          <span className="shrink-0 rounded-[8px] bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted tabular-nums">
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
          <button
            type="button"
            role="menuitem"
            onClick={() => run(onAskMorph)}
            className="flex w-full items-center justify-between gap-2 rounded-[12px] px-2.5 py-1.5 text-left text-[12px] font-medium leading-tight text-ink transition-colors hover:bg-surface-sc-high focus-visible:bg-surface-sc-high"
          >
            <span className="flex min-w-0 items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.75} />
              <span className="truncate">Ask Morph</span>
            </span>
            <kbd className="shrink-0 font-mono text-[11px] font-normal text-ink-subtle tabular-nums">
              /
            </kbd>
          </button>
        )}
        <MenuRow
          icon={MessageSquarePlus}
          label="Add Note"
          shortcut="C"
          onClick={() => run(onFocusComment)}
        />

        <div className="my-1 h-px bg-outline-variant/40" />

        {/* Group 2: Copy Spec / Open in IDE */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            role="menuitem"
            onClick={() => run(onCopyComponentInfo)}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-[12px] px-2.5 py-1.5 text-left text-[12px] font-medium text-ink transition-colors hover:bg-surface-sc-high focus-visible:bg-surface-sc-high"
          >
            <Copy className="h-3.5 w-3.5 shrink-0 opacity-80" strokeWidth={1.75} />
            <span className="truncate">Copy Spec</span>
          </button>
          {ideUrl && (
            <a
              href={ideUrl}
              role="menuitem"
              onClick={onClose}
              title={`Open in ${ideLabel}`}
              aria-label={`Open in ${ideLabel}`}
              className="flex h-7 shrink-0 items-center gap-1 rounded-[8px] bg-surface-sc-low px-2 text-[11px] font-medium text-[var(--morph-primary-fg)] transition-colors hover:bg-surface-sc-high focus-visible:bg-surface-sc-high"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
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
