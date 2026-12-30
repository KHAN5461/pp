import React, { useEffect } from 'react';
import { Keyboard, X } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import {
  SHORTCUT_MAP_COLUMNS,
  type ShortcutActionKey,
  type ShortcutMapRow,
} from '../../utils/discoveryState';
import { formatShortcut } from '../../utils/shortcuts';

interface ShortcutsModalProps {
  onRunAction: (action: ShortcutActionKey) => void;
  onShowHint: (message: string) => void;
  onClose: () => void;
}

/**
 * Compact, solid matte M3 3-column Shortcut Cheat Sheet triggered by `?`
 * or the `?` button in InspectorDock's header.
 */
export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({
  onRunAction,
  onShowHint,
  onClose,
}) => {
  useEffect(() => {
    const prevFocus =
      typeof document !== 'undefined' && document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (prevFocus && prevFocus.isConnected) {
        prevFocus.focus({ preventScroll: true });
      }
    };
  }, [onClose]);

  const handleRowClick = (row: ShortcutMapRow) => {
    if (row.action) {
      onRunAction(row.action);
    } else if (row.hint) {
      onShowHint(row.hint);
    } else {
      onShowHint(`${row.label} — press ${row.keys}`);
    }
    onClose();
  };

  return (
    <div
      data-morph-ignore="true"
      style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
      className="pointer-events-auto fixed inset-0 flex items-center justify-center bg-black/60 px-4 py-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Morph Keyboard Shortcuts"
        className="morph-surface morph-enter w-full max-w-[740px] overflow-hidden rounded-[20px] bg-surface-sc text-ink shadow-2xl ring-1 ring-outline-variant/85"
      >
        <div className="flex items-center justify-between gap-3 border-b border-outline-variant/60 px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-sc-high text-primary">
              <Keyboard className="h-4 w-4" strokeWidth={1.75} />
            </span>
            <div>
              <h2 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">
                Keyboard Shortcuts
              </h2>
              <p className="text-[11px] text-ink-muted">
                Click any row to run it or see where it lives.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close shortcuts"
            className="morph-press flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-surface-sc-high hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className="grid max-h-[70vh] grid-cols-1 gap-4 overflow-y-auto p-5 md:grid-cols-3">
          {SHORTCUT_MAP_COLUMNS.map((col) => (
            <section key={col.title} className="space-y-1.5">
              <h3 className="px-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
                {col.title}
              </h3>
              <ul className="space-y-0.5">
                {col.rows.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      onClick={() => handleRowClick(row)}
                      className="flex w-full items-center justify-between gap-2 rounded-xl px-2 py-1.5 text-left text-[11px] text-ink transition-colors hover:bg-surface-sc-high"
                    >
                      <span className="truncate font-medium">{row.label}</span>
                      <kbd className="shrink-0 rounded-md bg-surface-sc-low px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted ring-1 ring-outline-variant/60">
                        {row.keys}
                      </kbd>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>

        <div className="flex items-center justify-between border-t border-outline-variant/60 bg-surface-sc-low px-5 py-2.5 text-[11px] text-ink-subtle">
          <span>Press ? anytime · Esc to close</span>
          <span>{formatShortcut('Mod+K')} opens Command Palette</span>
        </div>
      </div>
    </div>
  );
};
