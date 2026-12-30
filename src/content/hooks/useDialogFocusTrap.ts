import { useEffect, useRef, type RefObject } from 'react';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'area[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[contenteditable="true"]',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

function getActiveElementInRoot(container: HTMLElement): HTMLElement | null {
  const root = container.getRootNode?.() as Document | ShadowRoot | undefined;
  if (root && 'activeElement' in root && root.activeElement) {
    return root.activeElement as HTMLElement;
  }
  return (typeof document !== 'undefined' ? document.activeElement : null) as HTMLElement | null;
}

function getFocusableElements(container: HTMLElement): HTMLElement[] {
  const candidates = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR));
  return candidates.filter((el) => {
    if (el.hasAttribute('disabled')) return false;
    if (el.getAttribute('aria-hidden') === 'true') return false;
    if (el.tabIndex < 0) return false;
    if (el.closest?.('[inert], [hidden]')) return false;
    if (el.hasAttribute('hidden')) return false;
    return true;
  });
}

function safeFocus(el: HTMLElement | null | undefined): void {
  if (!el || typeof el.focus !== 'function') return;
  try {
    el.focus({ preventScroll: true });
  } catch {
    el.focus();
  }
}

/**
 * Shadow-DOM-safe modal dialog focus trap.
 * - Resolves active element via `el.getRootNode().activeElement`.
 * - Moves initial focus inside the dialog if not already contained.
 * - Traps `Tab` / `Shift+Tab` inside focusable descendants.
 * - Calls `onEscape` on `Escape` keydown via a stable ref.
 * - Restores previously focused element on close or unmount.
 */
export function useDialogFocusTrap(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  onEscape?: () => void
): void {
  const onEscapeRef = useRef(onEscape);
  onEscapeRef.current = onEscape;

  useEffect(() => {
    if (!active) return;
    const container = ref.current;
    if (!container) return;

    const previouslyFocused = getActiveElementInRoot(container);
    const addedTabIndex = !container.hasAttribute('tabindex');

    if (!container.contains(previouslyFocused)) {
      const focusables = getFocusableElements(container);
      const preferred = container.querySelector<HTMLElement>('[data-autofocus]');
      const validPreferred = preferred && focusables.includes(preferred) ? preferred : undefined;
      const initialTarget = validPreferred ?? focusables[0];
      if (initialTarget) {
        safeFocus(initialTarget);
      } else {
        if (addedTabIndex) container.setAttribute('tabindex', '-1');
        safeFocus(container);
      }
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        const cb = onEscapeRef.current;
        if (cb) {
          event.preventDefault();
          event.stopPropagation();
          cb();
        }
        return;
      }

      if (event.key !== 'Tab') return;

      const focusables = getFocusableElements(container);
      if (focusables.length === 0) {
        event.preventDefault();
        if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '-1');
        safeFocus(container);
        return;
      }

      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      const current = getActiveElementInRoot(container);
      const inside = Boolean(current && container.contains(current));

      if (event.shiftKey) {
        if (!inside || current === first || current === container) {
          event.preventDefault();
          safeFocus(last);
        }
      } else {
        if (!inside || current === last) {
          event.preventDefault();
          safeFocus(first);
        }
      }
    };

    const eventRoot = container.getRootNode?.() as EventTarget | undefined;
    const target: EventTarget =
      eventRoot && typeof eventRoot.addEventListener === 'function' ? eventRoot : container;
    target.addEventListener('keydown', handleKeyDown as EventListener, true);

    return () => {
      target.removeEventListener('keydown', handleKeyDown as EventListener, true);
      if (addedTabIndex && container.getAttribute('tabindex') === '-1') {
        container.removeAttribute('tabindex');
      }
      if (previouslyFocused && previouslyFocused.isConnected !== false) {
        safeFocus(previouslyFocused);
      }
    };
  }, [ref, active]);
}
