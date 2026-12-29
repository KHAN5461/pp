export interface RectLike {
  top: number;
  left: number;
  width: number;
  height: number;
  right: number;
  bottom: number;
}

export type DistanceDirection = 'top' | 'right' | 'bottom' | 'left';

export interface DistanceGuideSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  distance: number;
  direction: DistanceDirection;
  label: string;
  isInset?: boolean;
  /** Optional orthogonal dashed helper line when two rects do not overlap on the perpendicular axis. */
  helper?: {
    x1: number;
    y1: number;
    x2: number;
    y2: number;
  };
}

export interface AlignmentSnapLine {
  orientation: 'horizontal' | 'vertical';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  kind: 'edge' | 'center';
}

export interface LiveAlignmentGuideResult {
  spacingGuides: DistanceGuideSegment[];
  alignmentLines: AlignmentSnapLine[];
}

function normalizeRect(r: RectLike): RectLike {
  const width = Math.max(0, r.width);
  const height = Math.max(0, r.height);
  const left = r.left;
  const top = r.top;
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  };
}

function containsRect(outer: RectLike, inner: RectLike): boolean {
  return (
    inner.left >= outer.left - 0.5 &&
    inner.right <= outer.right + 0.5 &&
    inner.top >= outer.top - 0.5 &&
    inner.bottom <= outer.bottom + 0.5 &&
    (outer.width > inner.width + 0.5 || outer.height > inner.height + 0.5)
  );
}

function overlapSpan(aStart: number, aEnd: number, bStart: number, bEnd: number): [number, number] | null {
  const start = Math.max(aStart, bStart);
  const end = Math.min(aEnd, bEnd);
  return end > start ? [start, end] : null;
}

function buildSegment(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  rawDistance: number,
  direction: DistanceDirection,
  isInset = false,
  helper?: { x1: number; y1: number; x2: number; y2: number },
): DistanceGuideSegment | null {
  const distance = Math.round(Math.abs(rawDistance));
  if (distance < 1) return null;
  return {
    x1,
    y1,
    x2,
    y2,
    distance,
    direction,
    label: `${distance}px`,
    ...(isInset ? { isInset: true } : {}),
    ...(helper ? { helper } : {}),
  };
}

function computeInsetGuides(inner: RectLike, outer: RectLike): DistanceGuideSegment[] {
  const midX = inner.left + inner.width / 2;
  const midY = inner.top + inner.height / 2;
  const candidates = [
    buildSegment(midX, outer.top, midX, inner.top, inner.top - outer.top, 'top', true),
    buildSegment(inner.right, midY, outer.right, midY, outer.right - inner.right, 'right', true),
    buildSegment(midX, inner.bottom, midX, outer.bottom, outer.bottom - inner.bottom, 'bottom', true),
    buildSegment(outer.left, midY, inner.left, midY, inner.left - outer.left, 'left', true),
  ];
  return candidates.filter((g): g is DistanceGuideSegment => g !== null);
}

/**
 * Computes exact Figma-style distance guide segments between two arbitrary rects.
 * Handles both nested parent/child inset padding and separated/overlapping siblings.
 */
export function computeRectDistanceGuides(
  sourceInput: RectLike,
  targetInput: RectLike,
): DistanceGuideSegment[] {
  const source = normalizeRect(sourceInput);
  const target = normalizeRect(targetInput);

  // Nested containment: measure all 4 inset distances from inner box to outer box.
  if (containsRect(target, source)) {
    return computeInsetGuides(source, target);
  }
  if (containsRect(source, target)) {
    return computeInsetGuides(target, source);
  }

  const guides: DistanceGuideSegment[] = [];
  const srcMidX = source.left + source.width / 2;
  const srcMidY = source.top + source.height / 2;
  const tgtMidX = target.left + target.width / 2;
  const tgtMidY = target.top + target.height / 2;

  const yOverlap = overlapSpan(source.top, source.bottom, target.top, target.bottom);
  const xOverlap = overlapSpan(source.left, source.right, target.left, target.right);

  const horizGapRight = target.left - source.right;
  const horizGapLeft = source.left - target.right;
  const vertGapBottom = target.top - source.bottom;
  const vertGapTop = source.top - target.bottom;

  const hasHorizGap = horizGapRight >= 0.5 || horizGapLeft >= 0.5;
  const hasVertGap = vertGapBottom >= 0.5 || vertGapTop >= 0.5;

  if (hasHorizGap) {
    const lineY = yOverlap ? (yOverlap[0] + yOverlap[1]) / 2 : srcMidY;
    if (horizGapRight >= 0.5) {
      const helper = yOverlap
        ? undefined
        : {
            x1: target.left,
            y1: lineY,
            x2: target.left,
            y2: lineY < target.top ? target.top : target.bottom,
          };
      const seg = buildSegment(source.right, lineY, target.left, lineY, horizGapRight, 'right', false, helper);
      if (seg) guides.push(seg);
    } else {
      const helper = yOverlap
        ? undefined
        : {
            x1: target.right,
            y1: lineY,
            x2: target.right,
            y2: lineY < target.top ? target.top : target.bottom,
          };
      const seg = buildSegment(target.right, lineY, source.left, lineY, horizGapLeft, 'left', false, helper);
      if (seg) guides.push(seg);
    }
  }

  if (hasVertGap) {
    const lineX = xOverlap ? (xOverlap[0] + xOverlap[1]) / 2 : srcMidX;
    if (vertGapBottom >= 0.5) {
      const helper = xOverlap
        ? undefined
        : {
            x1: lineX,
            y1: target.top,
            x2: lineX < target.left ? target.left : target.right,
            y2: target.top,
          };
      const seg = buildSegment(lineX, source.bottom, lineX, target.top, vertGapBottom, 'bottom', false, helper);
      if (seg) guides.push(seg);
    } else {
      const helper = xOverlap
        ? undefined
        : {
            x1: lineX,
            y1: target.bottom,
            x2: lineX < target.left ? target.left : target.right,
            y2: target.bottom,
          };
      const seg = buildSegment(lineX, target.bottom, lineX, source.top, vertGapTop, 'top', false, helper);
      if (seg) guides.push(seg);
    }
  }

  // Partially overlapping (non-nested) rects: show edge offsets along each side.
  if (!hasHorizGap && !hasVertGap) {
    const topDiff = source.top - target.top;
    const bottomDiff = target.bottom - source.bottom;
    const leftDiff = source.left - target.left;
    const rightDiff = target.right - source.right;

    const candidates = [
      buildSegment(
        srcMidX,
        Math.min(source.top, target.top),
        srcMidX,
        Math.max(source.top, target.top),
        topDiff,
        'top',
      ),
      buildSegment(
        srcMidX,
        Math.min(source.bottom, target.bottom),
        srcMidX,
        Math.max(source.bottom, target.bottom),
        bottomDiff,
        'bottom',
      ),
      buildSegment(
        Math.min(source.left, target.left),
        srcMidY,
        Math.max(source.left, target.left),
        srcMidY,
        leftDiff,
        'left',
      ),
      buildSegment(
        Math.min(source.right, target.right),
        srcMidY,
        Math.max(source.right, target.right),
        srcMidY,
        rightDiff,
        'right',
      ),
    ];
    for (const seg of candidates) {
      if (seg) guides.push(seg);
    }
    // Keep helper center references unused-safe by ensuring non-empty edge comparison.
    void tgtMidX;
    void tgtMidY;
  }

  return guides;
}

/**
 * Pure geometry solver for live manipulation spacing guides and edge/center alignment snap lines.
 */
export function computeAlignmentGuidesFromRects(
  activeInput: RectLike,
  siblingInputs: RectLike[],
  parentInput?: RectLike | null,
  tolerance = 2,
): LiveAlignmentGuideResult {
  const active = normalizeRect(activeInput);
  const siblings = siblingInputs.map(normalizeRect);
  const parent = parentInput ? normalizeRect(parentInput) : null;

  const activeXPoints: Array<{ val: number; kind: 'edge' | 'center' }> = [
    { val: active.left, kind: 'edge' },
    { val: active.left + active.width / 2, kind: 'center' },
    { val: active.right, kind: 'edge' },
  ];
  const activeYPoints: Array<{ val: number; kind: 'edge' | 'center' }> = [
    { val: active.top, kind: 'edge' },
    { val: active.top + active.height / 2, kind: 'center' },
    { val: active.bottom, kind: 'edge' },
  ];

  // Deduplicate snap lines by rounded coordinate while merging their drawn span.
  const vLines = new Map<number, AlignmentSnapLine>();
  const hLines = new Map<number, AlignmentSnapLine>();

  const registerV = (x: number, yStart: number, yEnd: number, kind: 'edge' | 'center') => {
    const key = Math.round(x);
    const existing = vLines.get(key);
    if (existing) {
      existing.y1 = Math.min(existing.y1, yStart);
      existing.y2 = Math.max(existing.y2, yEnd);
      if (kind === 'center') existing.kind = 'center';
    } else {
      vLines.set(key, { orientation: 'vertical', x1: x, y1: yStart, x2: x, y2: yEnd, kind });
    }
  };

  const registerH = (y: number, xStart: number, xEnd: number, kind: 'edge' | 'center') => {
    const key = Math.round(y);
    const existing = hLines.get(key);
    if (existing) {
      existing.x1 = Math.min(existing.x1, xStart);
      existing.x2 = Math.max(existing.x2, xEnd);
      if (kind === 'center') existing.kind = 'center';
    } else {
      hLines.set(key, { orientation: 'horizontal', x1: xStart, y1: y, x2: xEnd, y2: y, kind });
    }
  };

  const compareTargets: Array<{ rect: RectLike; isParent: boolean }> = siblings.map((rect) => ({
    rect,
    isParent: false,
  }));
  if (parent) compareTargets.push({ rect: parent, isParent: true });

  for (const { rect: other, isParent } of compareTargets) {
    const otherX: Array<{ val: number; kind: 'edge' | 'center' }> = isParent
      ? [{ val: other.left + other.width / 2, kind: 'center' }]
      : [
          { val: other.left, kind: 'edge' },
          { val: other.left + other.width / 2, kind: 'center' },
          { val: other.right, kind: 'edge' },
        ];
    const otherY: Array<{ val: number; kind: 'edge' | 'center' }> = isParent
      ? [{ val: other.top + other.height / 2, kind: 'center' }]
      : [
          { val: other.top, kind: 'edge' },
          { val: other.top + other.height / 2, kind: 'center' },
          { val: other.bottom, kind: 'edge' },
        ];

    for (const a of activeXPoints) {
      for (const o of otherX) {
        if (Math.abs(a.val - o.val) <= tolerance) {
          const kind = a.kind === 'center' && o.kind === 'center' ? 'center' : 'edge';
          registerV(
            o.val,
            Math.min(active.top, other.top),
            Math.max(active.bottom, other.bottom),
            kind,
          );
        }
      }
    }

    for (const a of activeYPoints) {
      for (const o of otherY) {
        if (Math.abs(a.val - o.val) <= tolerance) {
          const kind = a.kind === 'center' && o.kind === 'center' ? 'center' : 'edge';
          registerH(
            o.val,
            Math.min(active.left, other.left),
            Math.max(active.right, other.right),
            kind,
          );
        }
      }
    }
  }

  // Nearest horizontal & vertical spacing guides.
  let nearestLeft: { rect: RectLike; gap: number } | null = null;
  let nearestRight: { rect: RectLike; gap: number } | null = null;
  let nearestTop: { rect: RectLike; gap: number } | null = null;
  let nearestBottom: { rect: RectLike; gap: number } | null = null;

  for (const sib of siblings) {
    const yOv = overlapSpan(active.top, active.bottom, sib.top, sib.bottom);
    const xOv = overlapSpan(active.left, active.right, sib.left, sib.right);

    if (yOv) {
      const gapL = active.left - sib.right;
      if (gapL >= 0.5 && (!nearestLeft || gapL < nearestLeft.gap)) {
        nearestLeft = { rect: sib, gap: gapL };
      }
      const gapR = sib.left - active.right;
      if (gapR >= 0.5 && (!nearestRight || gapR < nearestRight.gap)) {
        nearestRight = { rect: sib, gap: gapR };
      }
    }

    if (xOv) {
      const gapT = active.top - sib.bottom;
      if (gapT >= 0.5 && (!nearestTop || gapT < nearestTop.gap)) {
        nearestTop = { rect: sib, gap: gapT };
      }
      const gapB = sib.top - active.bottom;
      if (gapB >= 0.5 && (!nearestBottom || gapB < nearestBottom.gap)) {
        nearestBottom = { rect: sib, gap: gapB };
      }
    }
  }

  const spacingGuides: DistanceGuideSegment[] = [];
  const activeMidX = active.left + active.width / 2;
  const activeMidY = active.top + active.height / 2;

  if (nearestLeft) {
    const ov = overlapSpan(active.top, active.bottom, nearestLeft.rect.top, nearestLeft.rect.bottom)!;
    const seg = buildSegment(
      nearestLeft.rect.right,
      (ov[0] + ov[1]) / 2,
      active.left,
      (ov[0] + ov[1]) / 2,
      nearestLeft.gap,
      'left',
    );
    if (seg) spacingGuides.push(seg);
  } else if (parent && containsRect(parent, active)) {
    const seg = buildSegment(parent.left, activeMidY, active.left, activeMidY, active.left - parent.left, 'left', true);
    if (seg) spacingGuides.push(seg);
  }

  if (nearestRight) {
    const ov = overlapSpan(active.top, active.bottom, nearestRight.rect.top, nearestRight.rect.bottom)!;
    const seg = buildSegment(
      active.right,
      (ov[0] + ov[1]) / 2,
      nearestRight.rect.left,
      (ov[0] + ov[1]) / 2,
      nearestRight.gap,
      'right',
    );
    if (seg) spacingGuides.push(seg);
  } else if (parent && containsRect(parent, active)) {
    const seg = buildSegment(
      active.right,
      activeMidY,
      parent.right,
      activeMidY,
      parent.right - active.right,
      'right',
      true,
    );
    if (seg) spacingGuides.push(seg);
  }

  if (nearestTop) {
    const ov = overlapSpan(active.left, active.right, nearestTop.rect.left, nearestTop.rect.right)!;
    const seg = buildSegment(
      (ov[0] + ov[1]) / 2,
      nearestTop.rect.bottom,
      (ov[0] + ov[1]) / 2,
      active.top,
      nearestTop.gap,
      'top',
    );
    if (seg) spacingGuides.push(seg);
  } else if (parent && containsRect(parent, active)) {
    const seg = buildSegment(activeMidX, parent.top, activeMidX, active.top, active.top - parent.top, 'top', true);
    if (seg) spacingGuides.push(seg);
  }

  if (nearestBottom) {
    const ov = overlapSpan(active.left, active.right, nearestBottom.rect.left, nearestBottom.rect.right)!;
    const seg = buildSegment(
      (ov[0] + ov[1]) / 2,
      active.bottom,
      (ov[0] + ov[1]) / 2,
      nearestBottom.rect.top,
      nearestBottom.gap,
      'bottom',
    );
    if (seg) spacingGuides.push(seg);
  } else if (parent && containsRect(parent, active)) {
    const seg = buildSegment(
      activeMidX,
      active.bottom,
      activeMidX,
      parent.bottom,
      parent.bottom - active.bottom,
      'bottom',
      true,
    );
    if (seg) spacingGuides.push(seg);
  }

  return {
    spacingGuides,
    alignmentLines: [...vLines.values(), ...hLines.values()],
  };
}

function isIgnoredElement(el: HTMLElement): boolean {
  if (el.id === 'visual-react-editor-root') return true;
  if (el.hasAttribute('data-morph-ignore')) return true;
  if (el.closest('#visual-react-editor-root')) return true;
  const cs = window.getComputedStyle(el);
  if (cs.display === 'none' || cs.visibility === 'hidden') return true;
  const r = el.getBoundingClientRect();
  return r.width <= 0 || r.height <= 0;
}

/**
 * Inspects an active DOM element's visible siblings and parent container to compute
 * live spacing guides and magenta alignment snap lines.
 */
export function computeLiveAlignmentGuides(activeEl: HTMLElement): LiveAlignmentGuideResult {
  const activeRect = activeEl.getBoundingClientRect();
  const parentEl = activeEl.parentElement;

  let parentRect: RectLike | null = null;
  const siblingRects: RectLike[] = [];

  if (parentEl && !isIgnoredElement(parentEl)) {
    parentRect = parentEl.getBoundingClientRect();
    for (const child of Array.from(parentEl.children)) {
      if (!(child instanceof HTMLElement)) continue;
      if (child === activeEl) continue;
      if (isIgnoredElement(child)) continue;
      siblingRects.push(child.getBoundingClientRect());
    }
  }

  return computeAlignmentGuidesFromRects(activeRect, siblingRects, parentRect);
}
