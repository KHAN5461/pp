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

export type FloatingToolbarVisibility =
  | 'visible'
  | 'offscreen-top'
  | 'offscreen-bottom'
  | 'offscreen-left'
  | 'offscreen-right';

export type FloatingToolbarPlacement = 'above' | 'below' | 'inside-top';

export interface FloatingToolbarRect {
  left: number;
  top: number;
  placement: FloatingToolbarPlacement;
  visibility: FloatingToolbarVisibility;
  /** Effective gap applied between anchor and floating surface (px). */
  effectiveGap: number;
}

export interface ClampFloatingToolbarOptions {
  gap?: number;
  align?: 'center' | 'start';
  preferPlacement?: 'above' | 'below';
  viewportWidth?: number;
  viewportHeight?: number;
}

const MICRO_ELEMENT_WIDTH = 64;
const MICRO_ELEMENT_HEIGHT = 40;
const MICRO_ELEMENT_MIN_GAP = 12;

/**
 * Detects whether an anchor rectangle has zero intersection with the viewport.
 */
export function getAnchorViewportVisibility(
  anchorRect: FloatingToolbarAnchor,
  viewportWidth: number,
  viewportHeight: number
): FloatingToolbarVisibility {
  const right = anchorRect.left + anchorRect.width;
  const bottom = anchorRect.top + anchorRect.height;

  if (bottom <= 0) return 'offscreen-top';
  if (anchorRect.top >= viewportHeight) return 'offscreen-bottom';
  if (right <= 0) return 'offscreen-left';
  if (anchorRect.left >= viewportWidth) return 'offscreen-right';
  return 'visible';
}

/**
 * Computes a collision-free position for a floating toolbar or popover inside `safeBounds`.
 * Detects off-screen anchors, anchors to the visible slice when partially clipped,
 * places tall containers at `'inside-top'`, expands gap on micro-elements (`< 64×40`),
 * and strictly clamps both axes inside `safeBounds`.
 */
export function clampFloatingToolbarRect(
  anchorRect: FloatingToolbarAnchor,
  toolbarSize: FloatingToolbarSize,
  safeBounds: SafeViewportBounds,
  options?: ClampFloatingToolbarOptions
): FloatingToolbarRect {
  const align = options?.align ?? 'center';
  const preferPlacement = options?.preferPlacement ?? 'above';
  const viewportWidth =
    options?.viewportWidth ??
    (typeof window !== 'undefined' && window.innerWidth > 0
      ? window.innerWidth
      : Math.max(safeBounds.right, anchorRect.left + anchorRect.width));
  const viewportHeight =
    options?.viewportHeight ??
    (typeof window !== 'undefined' && window.innerHeight > 0
      ? window.innerHeight
      : Math.max(safeBounds.bottom, anchorRect.top + anchorRect.height));

  const isMicro =
    align === 'center' &&
    anchorRect.width > 0 &&
    anchorRect.height > 0 &&
    (anchorRect.width < MICRO_ELEMENT_WIDTH || anchorRect.height < MICRO_ELEMENT_HEIGHT);
  const rawGap = options?.gap ?? (align === 'start' ? 0 : 8);
  const gap = isMicro
    ? Math.max(rawGap, MICRO_ELEMENT_MIN_GAP)
    : align === 'center'
      ? Math.max(rawGap, 8)
      : rawGap;

  const visibility =
    align === 'start'
      ? 'visible'
      : getAnchorViewportVisibility(anchorRect, viewportWidth, viewportHeight);

  // Anchor vertically to the visible clipped slice when partially scrolled
  const visibleTop = align === 'start' ? anchorRect.top : Math.max(0, anchorRect.top);
  const visibleBottom =
    align === 'start'
      ? anchorRect.top + anchorRect.height
      : Math.min(viewportHeight, anchorRect.top + anchorRect.height);
  const effectiveAnchorLeft =
    align === 'start' ? anchorRect.left : Math.max(0, anchorRect.left);
  const effectiveAnchorRight =
    align === 'start'
      ? anchorRect.left + anchorRect.width
      : Math.min(viewportWidth, anchorRect.left + anchorRect.width);
  const effectiveAnchorWidth = Math.max(0, effectiveAnchorRight - effectiveAnchorLeft);

  const maxLeft = Math.max(safeBounds.left, safeBounds.right - toolbarSize.width);
  const rawLeft =
    align === 'start'
      ? anchorRect.left
      : effectiveAnchorLeft + effectiveAnchorWidth / 2 - toolbarSize.width / 2;
  const left = Math.max(safeBounds.left, Math.min(rawLeft, maxLeft));

  const maxTop = Math.max(safeBounds.top, safeBounds.bottom - toolbarSize.height);
  const aboveTop = visibleTop - toolbarSize.height - gap;
  const belowTop = visibleBottom + gap;

  let placement: FloatingToolbarPlacement = preferPlacement;
  let rawTop = preferPlacement === 'above' ? aboveTop : belowTop;

  if (preferPlacement === 'above') {
    if (aboveTop < safeBounds.top) {
      if (belowTop > maxTop) {
        // Giant container filling most of viewport: dock cleanly inside top-center
        placement = 'inside-top';
        rawTop = Math.max(safeBounds.top + 8, visibleTop + 12);
      } else {
        placement = 'below';
        rawTop = belowTop;
      }
    }
  } else if (belowTop > maxTop && aboveTop >= safeBounds.top) {
    placement = 'above';
    rawTop = aboveTop;
  }

  const top = Math.max(safeBounds.top, Math.min(rawTop, maxTop));

  return { left, top, placement, visibility, effectiveGap: gap };
}

const SEMANTIC_LANDMARK_TAGS = new Set([
  'section',
  'header',
  'nav',
  'main',
  'article',
  'aside',
  'form',
  'footer',
]);

const GENERIC_WRAPPER_NAMES = new Set(['div', 'span']);

/**
 * Normalizes DOM wrapper names such as `DIVElement` → `div` and `SPANElement` → `span`.
 */
export function formatAncestorName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (/^[A-Z]+Element$/.test(trimmed)) {
    return trimmed.slice(0, -'Element'.length).toLowerCase();
  }
  if (/^[A-Za-z0-9]+Element$/.test(trimmed)) {
    const base = trimmed.slice(0, -'Element'.length);
    if (base.toLowerCase() === 'div' || base.toLowerCase() === 'span' || SEMANTIC_LANDMARK_TAGS.has(base.toLowerCase())) {
      return base.toLowerCase();
    }
    return base;
  }
  return trimmed;
}

export interface RawAncestorCrumb {
  vreId: string;
  componentName: string;
  tagName?: string;
}

export interface FormattedAncestorCrumb {
  vreId: string;
  displayName: string;
  rawName: string;
  tagName: string;
}

/**
 * Filters generic `div`/`span` wrappers when named React components or semantic landmarks
 * exist, deduplicates consecutive identical names, and returns at most `maxCount` parent crumbs.
 */
export function buildCleanAncestors(
  ancestors: RawAncestorCrumb[],
  currentComponentName: string,
  maxCount = 1
): FormattedAncestorCrumb[] {
  if (!ancestors.length || maxCount <= 0) return [];
  const currentNorm = formatAncestorName(currentComponentName).toLowerCase();

  const normalized: FormattedAncestorCrumb[] = ancestors
    .map((anc) => ({
      vreId: anc.vreId,
      rawName: anc.componentName,
      tagName: (anc.tagName ?? '').toLowerCase(),
      displayName: formatAncestorName(anc.componentName),
    }))
    .filter((anc) => Boolean(anc.displayName));

  const isMeaningful = (anc: FormattedAncestorCrumb): boolean => {
    const lower = anc.displayName.toLowerCase();
    if (SEMANTIC_LANDMARK_TAGS.has(lower) || SEMANTIC_LANDMARK_TAGS.has(anc.tagName)) return true;
    return !GENERIC_WRAPPER_NAMES.has(lower);
  };

  const hasMeaningful = normalized.some(isMeaningful);
  const filtered = hasMeaningful ? normalized.filter(isMeaningful) : normalized;

  const deduped: FormattedAncestorCrumb[] = [];
  for (const crumb of filtered) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.displayName.toLowerCase() === crumb.displayName.toLowerCase()) continue;
    deduped.push(crumb);
  }

  // Drop immediate parent if it duplicates the selected component name
  while (
    deduped.length > 0 &&
    deduped[0].displayName.toLowerCase() === currentNorm
  ) {
    deduped.shift();
  }

  return deduped.slice(0, maxCount).reverse();
}

/**
 * Returns true when `rect` intersects the `[0..vw, 0..vh]` viewport expanded by `margin` px.
 */
export function isRectInViewport(
  rect: SimpleRect | DOMRect,
  vw: number,
  vh: number,
  margin = 0
): boolean {
  return (
    rect.bottom > -margin &&
    rect.top < vh + margin &&
    rect.right > -margin &&
    rect.left < vw + margin
  );
}

/**
 * Positions a floating cursor HUD beside `(cursorX, cursorY)`, flipping left or above
 * when it would overflow the viewport edge, and clamping strictly inside `[8, viewport - size - 8]`.
 */
export function computeCursorHudPosition(
  cursorX: number,
  cursorY: number,
  hudW: number,
  hudH: number,
  vw: number,
  vh: number,
  offset = 14
): { left: number; top: number } {
  const margin = 8;
  let left = cursorX + offset;
  if (left + hudW > vw - margin) {
    left = cursorX - hudW - offset;
  }
  let top = cursorY + offset;
  if (top + hudH > vh - margin) {
    top = cursorY - hudH - offset;
  }
  const maxLeft = Math.max(margin, vw - hudW - margin);
  const maxTop = Math.max(margin, vh - hudH - margin);
  return {
    left: Math.min(maxLeft, Math.max(margin, left)),
    top: Math.min(maxTop, Math.max(margin, top)),
  };
}

