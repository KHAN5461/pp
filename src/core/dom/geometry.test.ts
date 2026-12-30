import { describe, expect, it } from 'vitest';
import {
  buildCleanAncestors,
  clampFloatingToolbarRect,
  computeCursorHudPosition,
  formatAncestorName,
  getAnchorViewportVisibility,
  isRectInViewport,
  type SafeViewportBounds,
} from './geometry';
import { Z_LAYERS } from '../../content/zLayers';

describe('clampFloatingToolbarRect viewport visibility & smart placement', () => {
  const safeBounds: SafeViewportBounds = {
    left: 12,
    top: 12,
    right: 1268,
    bottom: 728,
  };
  const vp = { viewportWidth: 1280, viewportHeight: 800 };

  it('selects above, below, and inside-top placements accurately', () => {
    // Plenty of room above
    const above = clampFloatingToolbarRect(
      { top: 320, left: 400, width: 160, height: 60 },
      { width: 260, height: 74 },
      safeBounds,
      { preferPlacement: 'above', ...vp }
    );
    expect(above.visibility).toBe('visible');
    expect(above.placement).toBe('above');
    expect(above.top).toBe(320 - 74 - 8);

    // Clipped near top edge → flips below
    const below = clampFloatingToolbarRect(
      { top: 24, left: 400, width: 160, height: 60 },
      { width: 260, height: 74 },
      safeBounds,
      { preferPlacement: 'above', ...vp }
    );
    expect(below.visibility).toBe('visible');
    expect(below.placement).toBe('below');
    expect(below.top).toBe(24 + 60 + 8);

    // Giant container filling most of viewport → docks inside-top
    const giant = clampFloatingToolbarRect(
      { top: -40, left: 100, width: 900, height: 920 },
      { width: 260, height: 74 },
      safeBounds,
      { preferPlacement: 'above', ...vp }
    );
    expect(giant.visibility).toBe('visible');
    expect(giant.placement).toBe('inside-top');
    expect(giant.top).toBe(safeBounds.top + 8);
  });

  it('detects all four off-screen visibility directions', () => {
    expect(getAnchorViewportVisibility({ top: -120, left: 100, width: 80, height: 100 }, 1280, 800)).toBe(
      'offscreen-top'
    );
    expect(getAnchorViewportVisibility({ top: 820, left: 100, width: 80, height: 60 }, 1280, 800)).toBe(
      'offscreen-bottom'
    );
    expect(getAnchorViewportVisibility({ top: 100, left: -120, width: 100, height: 60 }, 1280, 800)).toBe(
      'offscreen-left'
    );
    expect(getAnchorViewportVisibility({ top: 100, left: 1300, width: 100, height: 60 }, 1280, 800)).toBe(
      'offscreen-right'
    );
    expect(getAnchorViewportVisibility({ top: 100, left: 100, width: 100, height: 60 }, 1280, 800)).toBe(
      'visible'
    );

    const offTop = clampFloatingToolbarRect(
      { top: -200, left: 400, width: 120, height: 80 },
      { width: 240, height: 70 },
      safeBounds,
      vp
    );
    expect(offTop.visibility).toBe('offscreen-top');
  });

  it('expands gap to 12px for micro-elements smaller than 64x40', () => {
    const micro = clampFloatingToolbarRect(
      { top: 300, left: 400, width: 53, height: 36 },
      { width: 220, height: 68 },
      safeBounds,
      { gap: 8, ...vp }
    );
    expect(micro.effectiveGap).toBe(12);
    expect(micro.top).toBe(300 - 68 - 12);

    const normal = clampFloatingToolbarRect(
      { top: 300, left: 400, width: 120, height: 48 },
      { width: 220, height: 68 },
      safeBounds,
      { gap: 8, ...vp }
    );
    expect(normal.effectiveGap).toBe(8);
    expect(normal.top).toBe(300 - 68 - 8);
  });

  it('anchors partially clipped elements against their visible slice', () => {
    const partialTop = clampFloatingToolbarRect(
      { top: -50, left: 400, width: 160, height: 140 },
      { width: 220, height: 68 },
      safeBounds,
      { preferPlacement: 'above', ...vp }
    );
    // Visible slice is [0..90], so belowTop = 90 + 8 = 98
    expect(partialTop.visibility).toBe('visible');
    expect(partialTop.placement).toBe('below');
    expect(partialTop.top).toBe(98);
  });
});

describe('breadcrumb ancestor cleanup & deduplication', () => {
  it('strips trailing Element noise cleanly', () => {
    expect(formatAncestorName('DIVElement')).toBe('div');
    expect(formatAncestorName('SPANElement')).toBe('span');
    expect(formatAncestorName('SectionElement')).toBe('section');
    expect(formatAncestorName('HeroCard')).toBe('HeroCard');
  });

  it('filters generic wrappers, deduplicates consecutive names, and limits to maxCount', () => {
    const cleaned = buildCleanAncestors(
      [
        { vreId: 'a1', componentName: 'DIVElement', tagName: 'div' },
        { vreId: 'a2', componentName: 'DIVElement', tagName: 'div' },
        { vreId: 'a3', componentName: 'SPANElement', tagName: 'span' },
        { vreId: 'a4', componentName: 'PricingSection', tagName: 'section' },
        { vreId: 'a5', componentName: 'PricingSection', tagName: 'section' },
      ],
      'Button',
      1
    );
    expect(cleaned).toHaveLength(1);
    expect(cleaned[0].displayName).toBe('PricingSection');
  });

  it('keeps normalized div when no named React component or landmark exists', () => {
    const fallback = buildCleanAncestors(
      [
        { vreId: 'b1', componentName: 'DIVElement', tagName: 'div' },
        { vreId: 'b2', componentName: 'DIVElement', tagName: 'div' },
      ],
      'Button',
      1
    );
    expect(fallback).toHaveLength(1);
    expect(fallback[0].displayName).toBe('div');
  });

  it('drops immediate ancestor when it duplicates the selected component name', () => {
    const res = buildCleanAncestors(
      [
        { vreId: 'c1', componentName: 'Card', tagName: 'div' },
        { vreId: 'c2', componentName: 'Dashboard', tagName: 'main' },
      ],
      'Card',
      1
    );
    expect(res).toHaveLength(1);
    expect(res[0].displayName).toBe('Dashboard');
  });
});

describe('isRectInViewport', () => {
  const vw = 1280;
  const vh = 800;

  it('returns true for rects intersecting the viewport and false outside each edge', () => {
    expect(
      isRectInViewport({ left: 100, top: 100, right: 200, bottom: 160, width: 100, height: 60 }, vw, vh)
    ).toBe(true);
    // Partial overlap on top-left
    expect(
      isRectInViewport({ left: -20, top: -10, right: 40, bottom: 30, width: 60, height: 40 }, vw, vh)
    ).toBe(true);
    // Completely off-screen on each side
    expect(
      isRectInViewport({ left: 100, top: -80, right: 200, bottom: 0, width: 100, height: 80 }, vw, vh)
    ).toBe(false);
    expect(
      isRectInViewport({ left: 100, top: 800, right: 200, bottom: 860, width: 100, height: 60 }, vw, vh)
    ).toBe(false);
    expect(
      isRectInViewport({ left: -100, top: 100, right: 0, bottom: 160, width: 100, height: 60 }, vw, vh)
    ).toBe(false);
    expect(
      isRectInViewport({ left: 1280, top: 100, right: 1360, bottom: 160, width: 80, height: 60 }, vw, vh)
    ).toBe(false);
  });

  it('honors positive margin expansion', () => {
    expect(
      isRectInViewport({ left: 100, top: -20, right: 200, bottom: -5, width: 100, height: 15 }, vw, vh, 0)
    ).toBe(false);
    expect(
      isRectInViewport({ left: 100, top: -20, right: 200, bottom: -5, width: 100, height: 15 }, vw, vh, 10)
    ).toBe(true);
  });
});

describe('computeCursorHudPosition', () => {
  const vw = 1280;
  const vh = 800;
  const hudW = 132;
  const hudH = 28;

  it('places HUD at default offset when clear of viewport edges', () => {
    expect(computeCursorHudPosition(300, 200, hudW, hudH, vw, vh)).toEqual({ left: 314, top: 214 });
  });

  it('flips left near the right edge', () => {
    expect(computeCursorHudPosition(1200, 200, hudW, hudH, vw, vh)).toEqual({
      left: 1200 - hudW - 14,
      top: 214,
    });
  });

  it('flips above near the bottom edge', () => {
    expect(computeCursorHudPosition(300, 780, hudW, hudH, vw, vh)).toEqual({
      left: 314,
      top: 780 - hudH - 14,
    });
  });

  it('flips both left and above at the bottom-right corner', () => {
    expect(computeCursorHudPosition(1275, 795, hudW, hudH, vw, vh)).toEqual({
      left: 1275 - hudW - 14,
      top: 795 - hudH - 14,
    });
  });

  it('clamps strictly within [8, viewport - size - 8]', () => {
    expect(computeCursorHudPosition(-50, -50, hudW, hudH, vw, vh)).toEqual({ left: 8, top: 8 });
    expect(computeCursorHudPosition(1500, 1000, hudW, hudH, vw, vh)).toEqual({
      left: vw - hudW - 8,
      top: vh - hudH - 8,
    });
  });
});

describe('Z_LAYERS INT32_MAX safety', () => {
  it('keeps every z-index layer strictly within INT32_MAX and properly ordered', () => {
    const INT32_MAX = 2147483647;
    const values = Object.values(Z_LAYERS);
    for (const z of values) {
      expect(z).toBeLessThanOrEqual(INT32_MAX);
      expect(z).toBeGreaterThan(0);
    }
    expect(Z_LAYERS.INLINE_DIRECT).toBeGreaterThan(Z_LAYERS.OVERLAY_MENUS);
    expect(Z_LAYERS.OVERLAY_MENUS).toBeGreaterThan(Z_LAYERS.FLOATING_WINDOW_FOCUSED);
    expect(Z_LAYERS.FLOATING_WINDOW_FOCUSED).toBeGreaterThan(Z_LAYERS.FLOATING_WINDOW);
    expect(Z_LAYERS.FLOATING_WINDOW).toBeGreaterThan(Z_LAYERS.DOCKED_CHROME);
    expect(Z_LAYERS.DOCKED_CHROME).toBeGreaterThan(Z_LAYERS.MINI_TOOLBAR);
    expect(Z_LAYERS.MINI_TOOLBAR).toBeGreaterThan(Z_LAYERS.AGENT_WIDGETS);
    expect(Z_LAYERS.AGENT_WIDGETS).toBeGreaterThan(Z_LAYERS.CANVAS_OVERLAY);
  });
});

