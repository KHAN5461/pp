import { mapCssToTailwind } from './tailwindMapper';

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
