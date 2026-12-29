import type { ComputedBox, StructuralIntent, StructuralIntentType } from '../../types/editor';

export interface SnappedToken {
  px: number;
  token: string;
}

export const TAILWIND_GAP_SCALE: readonly SnappedToken[] = [
  { px: 0, token: 'gap-0' },
  { px: 4, token: 'gap-1' },
  { px: 8, token: 'gap-2' },
  { px: 12, token: 'gap-3' },
  { px: 16, token: 'gap-4' },
  { px: 20, token: 'gap-5' },
  { px: 24, token: 'gap-6' },
  { px: 32, token: 'gap-8' },
  { px: 40, token: 'gap-10' },
  { px: 48, token: 'gap-12' },
];

export const TAILWIND_RADIUS_SCALE: readonly SnappedToken[] = [
  { px: 0, token: 'rounded-none' },
  { px: 2, token: 'rounded-sm' },
  { px: 4, token: 'rounded' },
  { px: 6, token: 'rounded-md' },
  { px: 8, token: 'rounded-lg' },
  { px: 12, token: 'rounded-xl' },
  { px: 16, token: 'rounded-2xl' },
  { px: 24, token: 'rounded-3xl' },
  { px: 9999, token: 'rounded-full' },
];

export function snapGapToTailwind(px: number): SnappedToken {
  const clamped = Math.max(0, px);
  let best = TAILWIND_GAP_SCALE[0];
  let bestDiff = Math.abs(clamped - best.px);
  for (const step of TAILWIND_GAP_SCALE) {
    const diff = Math.abs(clamped - step.px);
    if (diff < bestDiff) {
      best = step;
      bestDiff = diff;
    }
  }
  return best;
}

export function snapRadiusToTailwind(px: number): SnappedToken {
  if (px >= 40) return { px: 9999, token: 'rounded-full' };
  const clamped = Math.max(0, px);
  let best = TAILWIND_RADIUS_SCALE[0];
  let bestDiff = Math.abs(clamped - best.px);
  for (const step of TAILWIND_RADIUS_SCALE) {
    if (step.px >= 9999) continue;
    const diff = Math.abs(clamped - step.px);
    if (diff < bestDiff) {
      best = step;
      bestDiff = diff;
    }
  }
  return best;
}

/**
 * Extracts reusable visual styling tokens (Paint Roller / Copy Style) while
 * skipping layout dimensions and positioning that would break target geometry.
 */
export function extractCopyableStyles(box: ComputedBox): Record<string, string> {
  const styles: Record<string, string> = {};
  if (box.padding.top && box.padding.top !== '0px') styles.paddingTop = box.padding.top;
  if (box.padding.right && box.padding.right !== '0px') styles.paddingRight = box.padding.right;
  if (box.padding.bottom && box.padding.bottom !== '0px') styles.paddingBottom = box.padding.bottom;
  if (box.padding.left && box.padding.left !== '0px') styles.paddingLeft = box.padding.left;
  if (box.borderRadius) styles.borderRadius = box.borderRadius;
  if (box.borderWidth && box.borderWidth !== '0px') {
    styles.borderWidth = box.borderWidth;
    if (box.borderColor) styles.borderColor = box.borderColor;
  }
  if (box.boxShadow && box.boxShadow !== 'none') styles.boxShadow = box.boxShadow;
  if (box.fontSize) styles.fontSize = box.fontSize;
  if (box.fontWeight) styles.fontWeight = box.fontWeight;
  if (box.lineHeight) styles.lineHeight = box.lineHeight;
  if (box.letterSpacing && box.letterSpacing !== 'normal') styles.letterSpacing = box.letterSpacing;
  if (box.backgroundColor && box.backgroundColor !== 'rgba(0, 0, 0, 0)') {
    styles.backgroundColor = box.backgroundColor;
  }
  if (box.color) styles.color = box.color;
  return styles;
}

export function createStructuralIntent(
  type: StructuralIntentType,
  targetVreIds: string[],
  instruction: string,
  meta?: Record<string, string | number | boolean>
): StructuralIntent {
  return {
    id: `si_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type,
    targetVreIds,
    instruction,
    ...(meta ? { meta } : {}),
    createdAt: Date.now(),
  };
}

export function formatStructuralIntentLabel(intent: StructuralIntent): string {
  switch (intent.type) {
    case 'detach-instance':
      return 'Detach instance (fork/override only this occurrence)';
    case 'ungroup-wrapper':
      return 'Ungroup wrapper (promote children to parent)';
    case 'group-flex':
      return `Group ${intent.targetVreIds.length} siblings in flex container`;
    case 'duplicate-element':
      return 'Duplicate element as adjacent sibling';
    case 'tidy-up':
      return `Tidy sibling spacing${intent.meta?.gapPx ? ` to ${intent.meta.gapPx}px` : ''}`;
    case 'z-order':
      return `Adjust stacking order (${intent.meta?.direction || 'change'})`;
    case 'swap-component':
      return `Swap component${intent.meta?.targetName ? ` with <${intent.meta.targetName} />` : ''}`;
    default:
      return intent.instruction;
  }
}
