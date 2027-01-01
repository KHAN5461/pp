import { describe, expect, it, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  clampMenuWithSubmenu,
  computeMiniMapPlacement,
  computeOverlapArea,
  computeViewportSafeArea,
  placeFloatingSurface,
} from '../dom/floatingLayout';
import {
  clearGlobalActivePopover,
  getCanvasUiStateSnapshot,
  isQuietGestureMode,
  resetCanvasUiStateForTest,
  setGlobalActivePopover,
  setGlobalInteractionMode,
  setGlobalSafeArea,
  shouldSuppressTooltips,
} from '../../content/hooks/useCanvasUiState';
import { moveActiveMenuIndex } from '../../content/components/CanvasContextMenu';
import { getTooltipDelayMs } from '../../content/components/ui/KeycapTooltip';

const makeRect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
});

describe('floatingLayout safe area & zero-overlap solver', () => {
  it('computes safe area subtracting sticky header, drawers, and bottom rail', () => {
    const area = computeViewportSafeArea({
      vw: 1440,
      vh: 900,
      stickyHeaderBottom: 72,
      leftReserve: 344,
      rightReserve: 408,
      bottomReserve: 72,
    });
    expect(area.top).toBe(72);
    expect(area.left).toBe(356);
    expect(area.right).toBe(1020);
    expect(area.bottom).toBe(828);
    expect(area.width).toBe(664);
    expect(area.height).toBe(756);
  });

  it('selects opposite-edge zero-overlap placement when toolbar occupies top', () => {
    const safeArea = computeViewportSafeArea({ vw: 1280, vh: 800 });
    const anchor = makeRect(240, 200, 420, 180);
    const toolbar = makeRect(300, 144, 280, 48);

    const res = placeFloatingSurface({
      anchorRect: anchor,
      surfaceSize: { width: 250, height: 34 },
      safeArea,
      preferredPlacements: ['top-center', 'bottom-start', 'top-start'],
      avoidRects: [toolbar],
      gap: 8,
    });

    expect(res.overlapArea).toBe(0);
    expect(computeOverlapArea(res.rect, toolbar)).toBe(0);
    expect(res.placement).toBe('bottom-start');
    expect(res.rect.top).toBeGreaterThanOrEqual(anchor.bottom + 8);
  });

  it('clamps strictly inside all 4 safeArea edges', () => {
    const safeArea = computeViewportSafeArea({
      vw: 1280,
      vh: 800,
      stickyHeaderBottom: 60,
      leftReserve: 200,
      rightReserve: 300,
      bottomReserve: 80,
    });

    const nearCorner = placeFloatingSurface({
      anchorRect: makeRect(0, 0, 40, 40),
      surfaceSize: { width: 220, height: 48 },
      safeArea,
      preferredPlacements: ['top-center'],
      gap: 8,
    });
    expect(nearCorner.rect.left).toBeGreaterThanOrEqual(safeArea.left);
    expect(nearCorner.rect.top).toBeGreaterThanOrEqual(safeArea.top);

    const nearBottomRight = placeFloatingSurface({
      anchorRect: makeRect(1260, 780, 40, 40),
      surfaceSize: { width: 220, height: 48 },
      safeArea,
      preferredPlacements: ['bottom-start'],
      gap: 8,
    });
    expect(nearBottomRight.rect.right).toBeLessThanOrEqual(safeArea.right);
    expect(nearBottomRight.rect.bottom).toBeLessThanOrEqual(safeArea.bottom);
  });

  it('hides SectionMiniMapRail when right safeArea reserve exceeds 48px', () => {
    const open = computeViewportSafeArea({ vw: 1280, vh: 800, rightReserve: 0 });
    expect(computeMiniMapPlacement(1280, open).visible).toBe(true);

    const docked = computeViewportSafeArea({ vw: 1280, vh: 800, rightReserve: 408 });
    expect(computeMiniMapPlacement(1280, docked).visible).toBe(false);
  });

  it('clamps context menu and flips submenu on both X and Y axes near edges', () => {
    const safeArea = computeViewportSafeArea({ vw: 1280, vh: 800 });
    const clamped = clampMenuWithSubmenu({
      x: 1260,
      y: 780,
      menuSize: { width: 236, height: 296 },
      submenuSize: { width: 196, height: 232 },
      safeArea,
    });

    expect(clamped.left + 236).toBeLessThanOrEqual(safeArea.right);
    expect(clamped.top + 296).toBeLessThanOrEqual(safeArea.bottom);
    expect(clamped.flipSubmenuX).toBe(true);
    expect(clamped.flipSubmenuY).toBe(true);

    const safeOrigin = clampMenuWithSubmenu({
      x: 120,
      y: 120,
      menuSize: { width: 236, height: 296 },
      submenuSize: { width: 196, height: 232 },
      safeArea,
    });
    expect(safeOrigin.flipSubmenuX).toBe(false);
    expect(safeOrigin.flipSubmenuY).toBe(false);
  });
});

describe('useCanvasUiState unified popover & interaction bus', () => {
  beforeEach(() => {
    resetCanvasUiStateForTest();
  });

  it('enforces mutual exclusion across popovers and suppresses tooltips', () => {
    expect(getCanvasUiStateSnapshot().tooltipsSuppressed).toBe(false);

    setGlobalActivePopover('mini-style');
    expect(getCanvasUiStateSnapshot().activePopover).toBe('mini-style');
    expect(getCanvasUiStateSnapshot().tooltipsSuppressed).toBe(true);

    setGlobalActivePopover('landmark-layout');
    expect(getCanvasUiStateSnapshot().activePopover).toBe('landmark-layout');

    // Clearing a non-matching popover must not close the active one
    clearGlobalActivePopover('mini-style');
    expect(getCanvasUiStateSnapshot().activePopover).toBe('landmark-layout');

    clearGlobalActivePopover('landmark-layout');
    expect(getCanvasUiStateSnapshot().activePopover).toBe('none');
    expect(getCanvasUiStateSnapshot().tooltipsSuppressed).toBe(false);
  });

  it('clears active popovers and suppresses tooltips during quiet gestures, editing-text, and play mode', () => {
    expect(isQuietGestureMode('dragging-padding')).toBe(true);
    expect(isQuietGestureMode('resizing')).toBe(true);
    expect(isQuietGestureMode('scrubbing')).toBe(true);
    expect(isQuietGestureMode('selected')).toBe(false);

    setGlobalActivePopover('context-menu');
    setGlobalInteractionMode('dragging-padding');
    expect(getCanvasUiStateSnapshot().activePopover).toBe('none');
    expect(getCanvasUiStateSnapshot().tooltipsSuppressed).toBe(true);

    setGlobalInteractionMode('editing-text');
    expect(shouldSuppressTooltips('none', 'editing-text')).toBe(true);

    setGlobalInteractionMode('play');
    expect(shouldSuppressTooltips('none', 'play')).toBe(true);

    setGlobalInteractionMode('selected');
    expect(getCanvasUiStateSnapshot().tooltipsSuppressed).toBe(false);
  });

  it('stores updated safeArea snapshots cleanly', () => {
    const next = computeViewportSafeArea({ vw: 1600, vh: 900, leftReserve: 300 });
    setGlobalSafeArea(next);
    expect(getCanvasUiStateSnapshot().safeArea).toEqual(next);
  });
});

describe('KeycapTooltip v2 & CanvasContextMenu v2 helpers', () => {
  it('uses 300ms cold tooltip delay and 0ms warm delay within 400ms window', () => {
    expect(getTooltipDelayMs(1000, 0)).toBe(300);
    expect(getTooltipDelayMs(1250, 1000)).toBe(0);
    expect(getTooltipDelayMs(1500, 1000)).toBe(300);
  });

  it('skips disabled entries during arrow-key menu navigation', () => {
    const items = [
      { disabled: false },
      { disabled: true },
      { disabled: false },
      { disabled: true },
    ];
    expect(moveActiveMenuIndex(items, 0, 1)).toBe(2);
    expect(moveActiveMenuIndex(items, 2, 1)).toBe(0);
    expect(moveActiveMenuIndex(items, 0, -1)).toBe(2);
    expect(moveActiveMenuIndex([{ disabled: true }], 0, 1)).toBe(-1);
  });

  it('preserves v2 architectural contracts and keeps ghost trigger deleted', () => {
    const root = resolve(process.cwd());
    const overlaySrc = readFileSync(resolve(root, 'src/content/components/CanvasOverlay.tsx'), 'utf8');
    const menuSrc = readFileSync(resolve(root, 'src/content/components/CanvasContextMenu.tsx'), 'utf8');
    const tooltipSrc = readFileSync(resolve(root, 'src/content/components/ui/KeycapTooltip.tsx'), 'utf8');

    // Single Top-Left Badge Rule + no ghost trigger regression
    expect(overlaySrc).toContain('Single Top-Left Badge Rule');
    expect(overlaySrc).toContain("setGlobalInteractionMode('dragging-padding')");
    expect(overlaySrc).toContain("setGlobalInteractionMode('resizing')");
    expect(overlaySrc).not.toContain('GHOST_QUICK_INSERT_PRESETS');
    expect(overlaySrc).not.toContain('data-morph-ghost-slot');

    // CanvasContextMenu v2 keyboard nav + 2-axis clamp
    expect(menuSrc).toContain('clampMenuWithSubmenu');
    expect(menuSrc).toContain('moveActiveMenuIndex');
    expect(menuSrc).toContain('ArrowDown');
    expect(menuSrc).toContain('ArrowUp');
    expect(menuSrc).toContain('Edit Text');

    // KeycapTooltip v2 global suppression & warmup
    expect(tooltipSrc).toContain('tooltipsSuppressed');
    expect(tooltipSrc).toContain('getTooltipDelayMs');
  });
});
