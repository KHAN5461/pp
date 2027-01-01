import type { SimpleRect } from './geometry';

export interface ViewportSafeArea {
  top: number;
  right: number;
  bottom: number;
  left: number;
  width: number;
  height: number;
}

export type FloatingPlacement =
  | 'top-center'
  | 'bottom-center'
  | 'top-start'
  | 'bottom-start'
  | 'right-start'
  | 'left-start';

export interface SafeAreaInput {
  vw: number;
  vh: number;
  stickyHeaderBottom?: number;
  leftReserve?: number;
  rightReserve?: number;
  bottomReserve?: number;
}

export interface PlaceFloatingSurfaceInput {
  anchorRect: SimpleRect;
  surfaceSize: { width: number; height: number };
  safeArea: ViewportSafeArea;
  preferredPlacements?: readonly FloatingPlacement[];
  avoidRects?: readonly SimpleRect[];
  gap?: number;
}

export interface PlaceFloatingSurfaceResult {
  rect: SimpleRect;
  placement: FloatingPlacement;
  overlapArea: number;
}

const DEFAULT_PLACEMENTS: readonly FloatingPlacement[] = [
  'top-center',
  'bottom-center',
  'top-start',
  'bottom-start',
  'right-start',
  'left-start',
];

function makeRect(left: number, top: number, width: number, height: number): SimpleRect {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  return {
    left,
    top,
    right: left + w,
    bottom: top + h,
    width: w,
    height: h,
  };
}

/**
 * Pure helper computing the usable canvas safe area after subtracting docked UI chrome.
 */
export function computeViewportSafeArea(input: SafeAreaInput): ViewportSafeArea {
  const vw = Math.max(320, Math.round(input.vw));
  const vh = Math.max(240, Math.round(input.vh));
  const top = Math.max(12, Math.min(Math.round(vh * 0.3), Math.round(input.stickyHeaderBottom ?? 12)));
  const left = Math.max(12, Math.min(Math.round(vw - 180), Math.round(12 + (input.leftReserve ?? 0))));
  const rightInset = Math.max(12, Math.min(Math.round(vw - left - 160), Math.round(12 + (input.rightReserve ?? 0))));
  const right = Math.max(left + 160, vw - rightInset);
  const bottomInset = Math.max(16, Math.min(Math.round(vh - top - 120), Math.round(input.bottomReserve ?? 72)));
  const bottom = Math.max(top + 120, vh - bottomInset);
  return {
    top,
    right,
    bottom,
    left,
    width: Math.max(0, right - left),
    height: Math.max(0, bottom - top),
  };
}

/**
 * Detects sticky/fixed site header bottom clearance without mutating DOM.
 */
export function getStickyHeaderBottom(vh: number, minTop = 12): number {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    return minTop;
  }
  let maxBottom = minTop;
  const headers = document.querySelectorAll<HTMLElement>('header, nav');
  for (const el of headers) {
    if (el.closest('#visual-react-editor-root, [data-morph-ignore="true"]')) continue;
    const cs = window.getComputedStyle(el);
    if (cs.position !== 'sticky' && cs.position !== 'fixed') continue;
    const r = el.getBoundingClientRect();
    if (r.top <= 4 && r.bottom > maxBottom && r.bottom < vh * 0.25) {
      maxBottom = Math.ceil(r.bottom) + 8;
    }
  }
  return maxBottom;
}

/**
 * Computes axis-aligned bounding box intersection area between two rectangles.
 */
export function computeOverlapArea(a: SimpleRect, b: SimpleRect): number {
  const xOverlap = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const yOverlap = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return xOverlap * yOverlap;
}

function clampInsideSafeArea(
  left: number,
  top: number,
  width: number,
  height: number,
  safeArea: ViewportSafeArea
): SimpleRect {
  const maxLeft = Math.max(safeArea.left, safeArea.right - width);
  const maxTop = Math.max(safeArea.top, safeArea.bottom - height);
  const clampedLeft = Math.round(Math.max(safeArea.left, Math.min(maxLeft, left)));
  const clampedTop = Math.round(Math.max(safeArea.top, Math.min(maxTop, top)));
  return makeRect(clampedLeft, clampedTop, width, height);
}

function candidateForPlacement(
  placement: FloatingPlacement,
  anchor: SimpleRect,
  size: { width: number; height: number },
  gap: number
): { left: number; top: number } {
  const anchorCenterX = anchor.left + anchor.width / 2;
  switch (placement) {
    case 'top-center':
      return { left: anchorCenterX - size.width / 2, top: anchor.top - size.height - gap };
    case 'bottom-center':
      return { left: anchorCenterX - size.width / 2, top: anchor.bottom + gap };
    case 'top-start':
      return { left: anchor.left, top: anchor.top - size.height - gap };
    case 'bottom-start':
      return { left: anchor.left, top: anchor.bottom + gap };
    case 'right-start':
      return { left: anchor.right + gap, top: anchor.top };
    case 'left-start':
      return { left: anchor.left - size.width - gap, top: anchor.top };
  }
}

/**
 * Pure zero-overlap floating surface solver.
 * Evaluates candidate placements in priority order, clamps strictly inside `safeArea`,
 * and returns the first zero-overlap slot against `avoidRects` (or minimum-overlap fallback).
 */
export function placeFloatingSurface(
  input: PlaceFloatingSurfaceInput
): PlaceFloatingSurfaceResult {
  const {
    anchorRect,
    surfaceSize,
    safeArea,
    preferredPlacements = DEFAULT_PLACEMENTS,
    avoidRects = [],
    gap = 8,
  } = input;

  const order = preferredPlacements.length > 0 ? preferredPlacements : DEFAULT_PLACEMENTS;
  let best: PlaceFloatingSurfaceResult | null = null;

  for (const placement of order) {
    const raw = candidateForPlacement(placement, anchorRect, surfaceSize, gap);
    const rect = clampInsideSafeArea(
      raw.left,
      raw.top,
      surfaceSize.width,
      surfaceSize.height,
      safeArea
    );
    let overlapArea = 0;
    for (const avoid of avoidRects) {
      overlapArea += computeOverlapArea(rect, avoid);
    }
    if (overlapArea === 0) {
      return { rect, placement, overlapArea: 0 };
    }
    if (!best || overlapArea < best.overlapArea) {
      best = { rect, placement, overlapArea };
    }
  }

  return (
    best ?? {
      rect: clampInsideSafeArea(
        anchorRect.left,
        anchorRect.top,
        surfaceSize.width,
        surfaceSize.height,
        safeArea
      ),
      placement: 'top-start',
      overlapArea: 0,
    }
  );
}

/**
 * Pure 2-axis viewport clamp for context menu + nested submenu.
 */
export function clampMenuWithSubmenu(input: {
  x: number;
  y: number;
  menuSize: { width: number; height: number };
  submenuSize: { width: number; height: number };
  safeArea: ViewportSafeArea;
  gap?: number;
  submenuAnchorOffsetY?: number;
}): { left: number; top: number; flipSubmenuX: boolean; flipSubmenuY: boolean } {
  const { x, y, menuSize, submenuSize, safeArea, gap = 6 } = input;
  const maxLeft = Math.max(safeArea.left, safeArea.right - menuSize.width);
  const maxTop = Math.max(safeArea.top, safeArea.bottom - menuSize.height);
  const left = Math.round(Math.max(safeArea.left, Math.min(maxLeft, x)));
  const top = Math.round(Math.max(safeArea.top, Math.min(maxTop, y)));
  const anchorOffsetY = Math.max(0, input.submenuAnchorOffsetY ?? Math.round(menuSize.height * 0.5));
  const flipSubmenuX = left + menuSize.width + gap + submenuSize.width > safeArea.right;
  const flipSubmenuY = top + anchorOffsetY + submenuSize.height > safeArea.bottom;
  return { left, top, flipSubmenuX, flipSubmenuY };
}

/**
 * Computes SectionMiniMapRail visibility & right-edge clearance from safeArea.
 */
export function computeMiniMapPlacement(
  vw: number,
  safeArea?: ViewportSafeArea
): { visible: boolean; rightPx: number; topPx: number; bottomPx: number } {
  if (!safeArea) {
    return { visible: true, rightPx: 6, topPx: 64, bottomPx: 64 };
  }
  const rightChromeWidth = Math.max(0, vw - safeArea.right);
  // Hide mini-map rail when a docked right surface (InspectorDock / Morph Lens) occupies the right edge
  if (rightChromeWidth > 48) {
    return { visible: false, rightPx: 0, topPx: 64, bottomPx: 64 };
  }
  return {
    visible: true,
    rightPx: Math.max(6, rightChromeWidth + 6),
    topPx: Math.max(64, safeArea.top + 8),
    bottomPx: 64,
  };
}
