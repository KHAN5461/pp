import type { RectBox } from '../types/editor';

export interface HoverHighlightTarget {
  vreId: string;
  label: string;
  meta?: string;
}

export const INSPECTOR_MIN_WIDTH = 320;
export const INSPECTOR_MAX_WIDTH = 820;

/**
 * Clamps floating Lens Inspector width within viewport-safe bounds.
 */
export function clampInspectorWidth(desired: number, viewportWidth: number): number {
  const maxAllowed = Math.max(INSPECTOR_MIN_WIDTH, Math.min(INSPECTOR_MAX_WIDTH, viewportWidth - 28));
  return Math.round(Math.max(INSPECTOR_MIN_WIDTH, Math.min(maxAllowed, desired)));
}

/**
 * Picks whether the compact floating tag sits above or below the dashed outline
 * so it never clips off the top edge of the viewport.
 */
export function computeTagPlacement(rect: Pick<RectBox, 'top' | 'bottom'>, viewportHeight: number): 'above' | 'below' {
  if (rect.top >= 28) return 'above';
  if (viewportHeight - rect.bottom >= 28) return 'below';
  return 'above';
}
