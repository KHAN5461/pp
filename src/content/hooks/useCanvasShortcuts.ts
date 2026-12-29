import { useEffect } from 'react';
import { useShortcuts } from './useShortcuts';

interface UseCanvasShortcutsOptions {
  active: boolean;
  showCloseConfirm: boolean;
  onDismissCloseConfirm: () => void;
  hmrPrompt: boolean;
  onDismissHmrPrompt: () => void;
  onSwitchToLens: () => void;
  shortcuts: Parameters<typeof useShortcuts>[0];
}

function isShadowEditableTarget(e: KeyboardEvent): boolean {
  const target = (typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target) as HTMLElement | null;
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || Boolean(target.isContentEditable);
}

/**
 * Unified canvas shortcut orchestrator wrapping `useShortcuts` (`Space` Clean Peek,
 * `\` Before/After compare, `⌘E`, `⌘K`, `V/M/C`, `Escape` layer stack) plus
 * Shadow-DOM-safe `Shift+E` Lens switch and top-layer `Escape` guards for
 * `showCloseConfirm` and `hmrPrompt`.
 */
export function useCanvasShortcuts({
  active,
  showCloseConfirm,
  onDismissCloseConfirm,
  hmrPrompt,
  onDismissHmrPrompt,
  onSwitchToLens,
  shortcuts,
}: UseCanvasShortcutsOptions) {
  useShortcuts(shortcuts);

  useEffect(() => {
    if (!showCloseConfirm) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onDismissCloseConfirm();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [onDismissCloseConfirm, showCloseConfirm]);

  useEffect(() => {
    if (!hmrPrompt) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onDismissHmrPrompt();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [hmrPrompt, onDismissHmrPrompt]);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (isShadowEditableTarget(e)) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.shiftKey && (e.key === 'E' || e.key === 'e')) {
        e.preventDefault();
        onSwitchToLens();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, onSwitchToLens]);
}
