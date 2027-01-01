import { snapGapToTailwind } from './canvasMath';

export interface SimpleBox {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface MultiSelectResult {
  selectedIds: string[];
  primaryId: string;
}

/**
 * Pure Shift+Click multi-selection reducer matching Figma's selection rules.
 */
export function toggleMultiSelectId(
  currentIds: string[],
  primaryId: string | null,
  clickedId: string,
  shiftHeld: boolean
): MultiSelectResult {
  if (!shiftHeld) {
    return { selectedIds: [clickedId], primaryId: clickedId };
  }

  const base =
    currentIds.length > 0
      ? currentIds.slice()
      : primaryId
        ? [primaryId]
        : [];

  const existingIdx = base.indexOf(clickedId);
  if (existingIdx >= 0) {
    if (base.length <= 1) {
      return { selectedIds: base, primaryId: base[0] };
    }
    base.splice(existingIdx, 1);
    const nextPrimary = primaryId && base.includes(primaryId) ? primaryId : base[0];
    return { selectedIds: base, primaryId: nextPrimary };
  }

  base.push(clickedId);
  return { selectedIds: base, primaryId: primaryId ?? clickedId };
}

/**
 * Computes the single unified bounding box enclosing all provided rectangles.
 */
export function computeUnionBoundingBox(rects: SimpleBox[]): SimpleBox | null {
  const valid = rects.filter((r) => Number.isFinite(r.left) && Number.isFinite(r.top));
  if (valid.length === 0) return null;

  let minLeft = Infinity;
  let minTop = Infinity;
  let maxRight = -Infinity;
  let maxBottom = -Infinity;

  for (const r of valid) {
    minLeft = Math.min(minLeft, r.left);
    minTop = Math.min(minTop, r.top);
    maxRight = Math.max(maxRight, r.left + Math.max(0, r.width));
    maxBottom = Math.max(maxBottom, r.top + Math.max(0, r.height));
  }

  return {
    top: minTop,
    left: minLeft,
    width: Math.max(0, maxRight - minLeft),
    height: Math.max(0, maxBottom - minTop),
  };
}

const MATCHABLE_STYLE_KEYS = new Set([
  'backgroundColor',
  'color',
  'borderRadius',
  'borderWidth',
  'borderColor',
  'borderStyle',
  'boxShadow',
  'padding',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'letterSpacing',
  'opacity',
]);

/**
 * Builds a deterministic Match Styles bulk-edit plan targeting every selected
 * node except the source element, copying only visual/surface properties.
 */
export function buildMatchStylesPlan(
  sourceStyles: Record<string, string>,
  targetIds: string[],
  sourceId: string
): Array<{ vreId: string; styles: Record<string, string> }> {
  const cleanStyles: Record<string, string> = {};
  for (const [k, v] of Object.entries(sourceStyles)) {
    if (!MATCHABLE_STYLE_KEYS.has(k)) continue;
    if (!v || v.trim() === '') continue;
    cleanStyles[k] = v;
  }
  if (Object.keys(cleanStyles).length === 0) return [];

  return targetIds
    .filter((id) => Boolean(id) && id !== sourceId)
    .map((vreId) => ({ vreId, styles: { ...cleanStyles } }));
}

export interface EqualizedGapResult {
  axis: 'row' | 'column';
  gapPx: number;
  snappedPx: number;
  tailwindClass: string;
}

/**
 * Computes the average edge-to-edge gap across 2+ rects along their dominant axis
 * and snaps it to the nearest Tailwind 4px spacing token.
 */
export function computeEqualizedGap(
  rects: SimpleBox[],
  axis: 'auto' | 'row' | 'column' = 'auto'
): EqualizedGapResult {
  if (rects.length < 2) {
    return { axis: axis === 'column' ? 'column' : 'row', gapPx: 12, snappedPx: 12, tailwindClass: 'gap-3' };
  }

  let resolvedAxis: 'row' | 'column';
  if (axis === 'auto') {
    const xs = rects.map((r) => r.left + r.width / 2);
    const ys = rects.map((r) => r.top + r.height / 2);
    const spreadX = Math.max(...xs) - Math.min(...xs);
    const spreadY = Math.max(...ys) - Math.min(...ys);
    resolvedAxis = spreadX >= spreadY ? 'row' : 'column';
  } else {
    resolvedAxis = axis;
  }

  const sorted = rects.slice().sort((a, b) =>
    resolvedAxis === 'row' ? a.left - b.left : a.top - b.top
  );

  const gaps: number[] = [];
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const diff =
      resolvedAxis === 'row'
        ? curr.left - (prev.left + prev.width)
        : curr.top - (prev.top + prev.height);
    if (diff >= 0) gaps.push(diff);
  }

  const avg = gaps.length > 0 ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 12;
  const snapped = snapGapToTailwind(avg);
  return {
    axis: resolvedAxis,
    gapPx: Math.round(avg),
    snappedPx: snapped.px,
    tailwindClass: snapped.token,
  };
}

// ---------------------------------------------------------------------------
// 3×3 Figma Auto-Layout Alignment Matrix & Hug / Fill / Fixed Sizing helpers
// ---------------------------------------------------------------------------

export type AlignCrossToken = 'flex-start' | 'center' | 'flex-end';
export type AlignMainToken = 'flex-start' | 'center' | 'flex-end' | 'space-between';

export interface AlignmentMatrixCell {
  id: string;
  row: 0 | 1 | 2;
  col: 0 | 1 | 2;
  label: string;
  justifyContent: AlignMainToken;
  alignItems: AlignCrossToken;
  tailwindClasses: string;
}

const MAIN_BY_INDEX: readonly AlignMainToken[] = ['flex-start', 'center', 'flex-end'];
const CROSS_BY_INDEX: readonly AlignCrossToken[] = ['flex-start', 'center', 'flex-end'];
const TW_JUSTIFY: Record<AlignMainToken, string> = {
  'flex-start': 'justify-start',
  center: 'justify-center',
  'flex-end': 'justify-end',
  'space-between': 'justify-between',
};
const TW_ITEMS: Record<AlignCrossToken, string> = {
  'flex-start': 'items-start',
  center: 'items-center',
  'flex-end': 'items-end',
};
const ROW_LABELS = ['Top', 'Middle', 'Bottom'] as const;
const COL_LABELS = ['Left', 'Center', 'Right'] as const;

export function mapAlignmentToTailwind(
  alignItems: string,
  justifyContent: string
): string {
  const normItems = (alignItems === 'start' ? 'flex-start' : alignItems === 'end' ? 'flex-end' : alignItems) as AlignCrossToken;
  const normJustify = (justifyContent === 'start' ? 'flex-start' : justifyContent === 'end' ? 'flex-end' : justifyContent === 'between' ? 'space-between' : justifyContent) as AlignMainToken;
  const itemsTw = TW_ITEMS[normItems] ?? 'items-start';
  const justifyTw = TW_JUSTIFY[normJustify] ?? 'justify-start';
  return `${itemsTw} ${justifyTw}`;
}

export function buildAlignmentMatrix(flexDirection: string): AlignmentMatrixCell[] {
  const isColumn = flexDirection.startsWith('column');
  const cells: AlignmentMatrixCell[] = [];
  for (let row = 0; row < 3; row += 1) {
    for (let col = 0; col < 3; col += 1) {
      const justifyContent = isColumn ? MAIN_BY_INDEX[row] : MAIN_BY_INDEX[col];
      const alignItems = isColumn ? CROSS_BY_INDEX[col] : CROSS_BY_INDEX[row];
      cells.push({
        id: `${row}-${col}`,
        row: row as 0 | 1 | 2,
        col: col as 0 | 1 | 2,
        label: `${ROW_LABELS[row]} ${COL_LABELS[col]}`,
        justifyContent,
        alignItems,
        tailwindClasses: mapAlignmentToTailwind(alignItems, justifyContent),
      });
    }
  }
  return cells;
}

export type SizingMode = 'hug' | 'fill' | 'fixed';

export function resolveSizingMode(rawValue: string): SizingMode {
  const v = (rawValue || '').trim().toLowerCase();
  if (v === 'fit-content' || v === 'max-content' || v === 'min-content' || v === 'auto') {
    return 'hug';
  }
  if (v === '100%' || v === 'stretch' || v === '1fr') {
    return 'fill';
  }
  return 'fixed';
}

export function sizingModeToCss(
  mode: SizingMode,
  axis: 'width' | 'height',
  currentPx = 120
): { value: string; tailwindClass: string } {
  if (mode === 'hug') {
    return {
      value: 'fit-content',
      tailwindClass: axis === 'width' ? 'w-fit' : 'h-fit',
    };
  }
  if (mode === 'fill') {
    return {
      value: '100%',
      tailwindClass: axis === 'width' ? 'w-full' : 'h-full',
    };
  }
  const safePx = Math.max(0, Math.round(currentPx));
  return {
    value: `${safePx}px`,
    tailwindClass: axis === 'width' ? `w-[${safePx}px]` : `h-[${safePx}px]`,
  };
}
