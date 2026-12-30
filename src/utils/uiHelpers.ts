import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

/** Shared CSS cubic-bezier easing token for UI transitions and scan sweeps. */
export const EASE_OUT_CSS = 'cubic-bezier(0.16, 1, 0.3, 1)';

const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not(:disabled)',
  "input:not(:disabled):not([type='hidden'])",
  'select:not(:disabled)',
  'textarea:not(:disabled)',
  "[tabindex]:not([tabindex='-1'])",
].join(',');

function focusablesIn(container: Element | null | undefined) {
  return Array.from(container?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR) ?? []).filter(
    (element) => element.tabIndex >= 0 && !element.closest('[inert]')
  );
}

/** Focuses the first tabbable element in `panel`, or the panel itself. */
export function focusFirstIn(panel: HTMLElement | null | undefined) {
  (focusablesIn(panel)[0] ?? panel)?.focus({ preventScroll: true });
}

/** Merges conditional Tailwind class names safely. */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
