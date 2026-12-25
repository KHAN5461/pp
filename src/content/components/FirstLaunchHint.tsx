import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';

const STORAGE_KEY = 'morph_hint_dismissed_v1';
const AUTO_HIDE_MS = 10_000;

/**
 * Calm 1-time 10-second discoverability hint strip above the bottom dock.
 * Auto-hides after 10s or on dismiss, persisted in localStorage.
 */
export const FirstLaunchHint: React.FC = () => {
  const [visible, setVisible] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_KEY) !== '1';
    } catch {
      return false;
    }
  });

  const dismiss = () => {
    setVisible(false);
    try {
      localStorage.setItem(STORAGE_KEY, '1');
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  };

  useEffect(() => {
    if (!visible) return;
    const timer = window.setTimeout(dismiss, AUTO_HIDE_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);

  if (!visible) return null;

  return (
    <div
      data-morph-ignore="true"
      role="status"
      aria-live="polite"
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
      className="morph-enter morph-pill-surface pointer-events-auto fixed bottom-[62px] left-1/2 flex w-fit max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-2 rounded-full px-3 py-1 text-[10.5px] text-ink-muted"
    >
      <span className="truncate whitespace-nowrap">
        <kbd className="rounded bg-surface-sc-high px-1 py-0.5 font-mono text-[9.5px] font-medium text-ink">
          Alt+Hover
        </kbd>{' '}
        measure ·{' '}
        <kbd className="rounded bg-surface-sc-high px-1 py-0.5 font-mono text-[9.5px] font-medium text-ink">
          /
        </kbd>{' '}
        Ask AI ·{' '}
        <kbd className="rounded bg-surface-sc-high px-1 py-0.5 font-mono text-[9.5px] font-medium text-ink">
          ⌘V
        </kbd>{' '}
        Design Diff ·{' '}
        <kbd className="rounded bg-surface-sc-high px-1 py-0.5 font-mono text-[9.5px] font-medium text-ink">
          Dbl-click
        </kbd>{' '}
        edit
      </span>
      <button
        type="button"
        onClick={dismiss}
        aria-label="Dismiss shortcut hint"
        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-ink-subtle transition-colors hover:bg-surface-sc-high hover:text-ink"
      >
        <X className="h-3 w-3" />
      </button>
    </div>
  );
};
