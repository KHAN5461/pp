import { mapCssToTailwind } from '../tokens/tailwindMapper';

export interface SimpleRect {
  top: number;
  left: number;
  right: number;
  bottom: number;
  width: number;
  height: number;
}

export interface RedlineSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  distance: number;
  tailwindToken: string;
  kind: 'gap' | 'inset' | 'align';
}

function containsRect(outer: SimpleRect, inner: SimpleRect): boolean {
  return (
    inner.left >= outer.left - 1 &&
    inner.right <= outer.right + 1 &&
    inner.top >= outer.top - 1 &&
    inner.bottom <= outer.bottom + 1
  );
}

/**
 * Compute Figma Dev Mode any-to-any redline guides between selected rect `a` and hovered rect `b`.
 * Handles both disjoint elements (outer gap lines) and nested elements (inner inset distances)
 * plus edge alignment guides (top/center/bottom/left/right).
 */
export function computeAnyToAnyRedlines(a: SimpleRect, b: SimpleRect): RedlineSegment[] {
  const segments: RedlineSegment[] = [];

  const aInsideB = containsRect(b, a);
  const bInsideA = containsRect(a, b);

  if (aInsideB || bInsideA) {
    const outer = aInsideB ? b : a;
    const inner = aInsideB ? a : b;
    const midY = inner.top + inner.height / 2;
    const midX = inner.left + inner.width / 2;

    const topInset = Math.round(inner.top - outer.top);
    const bottomInset = Math.round(outer.bottom - inner.bottom);
    const leftInset = Math.round(inner.left - outer.left);
    const rightInset = Math.round(outer.right - inner.right);

    if (topInset > 0) {
      segments.push({
        x1: midX,
        y1: outer.top,
        x2: midX,
        y2: inner.top,
        distance: topInset,
        tailwindToken: mapCssToTailwind('gap', `${topInset}px`, true).replace(/^gap-/, ''),
        kind: 'inset',
      });
    }
    if (bottomInset > 0) {
      segments.push({
        x1: midX,
        y1: inner.bottom,
        x2: midX,
        y2: outer.bottom,
        distance: bottomInset,
        tailwindToken: mapCssToTailwind('gap', `${bottomInset}px`, true).replace(/^gap-/, ''),
        kind: 'inset',
      });
    }
    if (leftInset > 0) {
      segments.push({
        x1: outer.left,
        y1: midY,
        x2: inner.left,
        y2: midY,
        distance: leftInset,
        tailwindToken: mapCssToTailwind('gap', `${leftInset}px`, true).replace(/^gap-/, ''),
        kind: 'inset',
      });
    }
    if (rightInset > 0) {
      segments.push({
        x1: inner.right,
        y1: midY,
        x2: outer.right,
        y2: midY,
        distance: rightInset,
        tailwindToken: mapCssToTailwind('gap', `${rightInset}px`, true).replace(/^gap-/, ''),
        kind: 'inset',
      });
    }
    return segments;
  }

  // Disjoint or partially overlapping: horizontal outer gap
  const midAY = a.top + a.height / 2;
  const midAX = a.left + a.width / 2;

  if (b.left > a.right) {
    const dist = Math.round(b.left - a.right);
    if (dist > 0) {
      segments.push({
        x1: a.right,
        y1: midAY,
        x2: b.left,
        y2: midAY,
        distance: dist,
        tailwindToken: mapCssToTailwind('gap', `${dist}px`, true),
        kind: 'gap',
      });
    }
  } else if (a.left > b.right) {
    const dist = Math.round(a.left - b.right);
    if (dist > 0) {
      segments.push({
        x1: b.right,
        y1: midAY,
        x2: a.left,
        y2: midAY,
        distance: dist,
        tailwindToken: mapCssToTailwind('gap', `${dist}px`, true),
        kind: 'gap',
      });
    }
  }

  // Vertical outer gap
  if (b.top > a.bottom) {
    const dist = Math.round(b.top - a.bottom);
    if (dist > 0) {
      segments.push({
        x1: midAX,
        y1: a.bottom,
        x2: midAX,
        y2: b.top,
        distance: dist,
        tailwindToken: mapCssToTailwind('gap', `${dist}px`, true),
        kind: 'gap',
      });
    }
  } else if (a.top > b.bottom) {
    const dist = Math.round(a.top - b.bottom);
    if (dist > 0) {
      segments.push({
        x1: midAX,
        y1: b.bottom,
        x2: midAX,
        y2: a.top,
        distance: dist,
        tailwindToken: mapCssToTailwind('gap', `${dist}px`, true),
        kind: 'gap',
      });
    }
  }

  // Edge alignment guides (within 1px)
  if (Math.abs(a.top - b.top) <= 1) {
    segments.push({
      x1: Math.min(a.left, b.left),
      y1: a.top,
      x2: Math.max(a.right, b.right),
      y2: a.top,
      distance: 0,
      tailwindToken: 'aligned-top',
      kind: 'align',
    });
  }
  if (Math.abs(a.bottom - b.bottom) <= 1) {
    segments.push({
      x1: Math.min(a.left, b.left),
      y1: a.bottom,
      x2: Math.max(a.right, b.right),
      y2: a.bottom,
      distance: 0,
      tailwindToken: 'aligned-bottom',
      kind: 'align',
    });
  }

  return segments;
}

export interface MarqueeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface MarqueeCandidate {
  rect: SimpleRect;
  /** Depth in DOM tree (0 = root). Used to prefer the tightest enclosing container. */
  depth: number;
  /** Area in px² used as a secondary tie-breaker when depth matches. */
  area?: number;
}

export function normalizeMarqueeRect(startX: number, startY: number, endX: number, endY: number): MarqueeRect {
  const x = Math.min(startX, endX);
  const y = Math.min(startY, endY);
  const width = Math.abs(endX - startX);
  const height = Math.abs(endY - startY);
  return { x, y, width, height };
}

export function rectIntersects(a: SimpleRect, b: SimpleRect): boolean {
  return !(a.right < b.left || a.left > b.right || a.bottom < b.top || a.top > b.bottom);
}

/**
 * Given a dragged marquee rectangle and a list of DOM element rects + parent indices,
 * returns the index of the Lowest Common Ancestor (LCA) enclosing all leaf elements whose
 * centers (or substantial area) fall inside the marquee. Returns -1 when nothing matches.
 */
export function findMarqueeLcaIndex(
  marquee: MarqueeRect,
  candidates: Array<{ rect: SimpleRect; parentIndex: number; depth: number }>
): number {
  if (marquee.width < 4 || marquee.height < 4 || candidates.length === 0) return -1;

  const box: SimpleRect = {
    left: marquee.x,
    top: marquee.y,
    right: marquee.x + marquee.width,
    bottom: marquee.y + marquee.height,
    width: marquee.width,
    height: marquee.height,
  };

  // Match elements contained inside the box or whose center lies inside the box
  const matched: number[] = [];
  for (let i = 0; i < candidates.length; i++) {
    const r = candidates[i].rect;
    if (r.width <= 0 || r.height <= 0) continue;
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const centerInside = cx >= box.left && cx <= box.right && cy >= box.top && cy <= box.bottom;
    const fullyInside = containsRect(box, r);
    if (centerInside || fullyInside) {
      matched.push(i);
    }
  }

  // Fallback: if marquee is small and inside a larger element, pick deepest element containing center
  if (matched.length === 0) {
    const mcx = box.left + box.width / 2;
    const mcy = box.top + box.height / 2;
    let bestIdx = -1;
    let bestArea = Infinity;
    for (let i = 0; i < candidates.length; i++) {
      const r = candidates[i].rect;
      if (mcx >= r.left && mcx <= r.right && mcy >= r.top && mcy <= r.bottom) {
        const area = r.width * r.height;
        if (area > 0 && area < bestArea) {
          bestArea = area;
          bestIdx = i;
        }
      }
    }
    return bestIdx;
  }

  if (matched.length === 1) return matched[0];

  // Build ancestor path for each matched element
  const pathToRoot = (idx: number): number[] => {
    const path: number[] = [];
    const seen = new Set<number>();
    let cur = idx;
    while (cur >= 0 && cur < candidates.length && !seen.has(cur)) {
      seen.add(cur);
      path.push(cur);
      cur = candidates[cur].parentIndex;
    }
    return path.reverse();
  };

  let common = pathToRoot(matched[0]);
  for (let i = 1; i < matched.length; i++) {
    const next = pathToRoot(matched[i]);
    let k = 0;
    while (k < common.length && k < next.length && common[k] === next[k]) {
      k++;
    }
    common = common.slice(0, k);
    if (common.length === 0) return matched[0];
  }

  return common[common.length - 1];
}

export interface SafeViewportBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export interface FloatingToolbarAnchor {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface FloatingToolbarSize {
  width: number;
  height: number;
}

export interface FloatingToolbarRect {
  left: number;
  top: number;
  placement: 'above' | 'below';
}

/**
 * Computes a collision-free position for a floating toolbar or popover inside `safeBounds`.
 * Prefers placing above `anchorRect` (when `align === 'center'`), auto-flips below if the top
 * edge would clip, and strictly clamps both axes inside `safeBounds`.
 */
export function clampFloatingToolbarRect(
  anchorRect: FloatingToolbarAnchor,
  toolbarSize: FloatingToolbarSize,
  safeBounds: SafeViewportBounds,
  options?: { gap?: number; align?: 'center' | 'start'; preferPlacement?: 'above' | 'below' }
): FloatingToolbarRect {
  const gap = options?.gap ?? 8;
  const align = options?.align ?? 'center';
  const preferPlacement = options?.preferPlacement ?? 'above';

  const maxLeft = Math.max(safeBounds.left, safeBounds.right - toolbarSize.width);
  const rawLeft =
    align === 'start'
      ? anchorRect.left
      : anchorRect.left + anchorRect.width / 2 - toolbarSize.width / 2;
  const left = Math.max(safeBounds.left, Math.min(rawLeft, maxLeft));

  const maxTop = Math.max(safeBounds.top, safeBounds.bottom - toolbarSize.height);
  const aboveTop = anchorRect.top - toolbarSize.height - gap;
  const belowTop = anchorRect.top + anchorRect.height + gap;

  let placement: 'above' | 'below' = preferPlacement;
  let rawTop = preferPlacement === 'above' ? aboveTop : belowTop;

  if (preferPlacement === 'above' && aboveTop < safeBounds.top) {
    placement = 'below';
    rawTop = belowTop;
  } else if (preferPlacement === 'below' && belowTop > maxTop && aboveTop >= safeBounds.top) {
    placement = 'above';
    rawTop = aboveTop;
  }

  const top = Math.max(safeBounds.top, Math.min(rawTop, maxTop));

  return { left, top, placement };
}
