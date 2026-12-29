import { describe, expect, it } from 'vitest';
import { clampFloatingToolbarRect, type SafeViewportBounds } from '../../core/dom/geometry';
import { resetSessionProperty, upsertSessionStyle } from '../../core/export/studioBridge';
import type { EditSession, FiberNodeInfo } from '../../types/editor';

function makeNode(vreId: string): FiberNodeInfo {
  return {
    vreId,
    componentName: 'HeroCard',
    sourceLocation: { fileName: 'src/HeroCard.tsx', lineNumber: 42 },
    fallbackSelector: 'div.hero-card',
    propsSnapshot: {},
    textContent: 'Hello',
    computedBox: {
      rect: { top: 200, left: 200, width: 240, height: 80, right: 440, bottom: 280 },
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      padding: { top: '16px', right: '16px', bottom: '16px', left: '16px' },
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-start',
      alignItems: 'stretch',
      gap: '8px',
      backgroundColor: '#18181b',
      color: '#ffffff',
      borderRadius: '8px',
      borderWidth: '1px',
      borderColor: '#27272a',
      boxShadow: 'none',
      opacity: '1',
      fontSize: '16px',
      fontWeight: '400',
      lineHeight: '24px',
      letterSpacing: '0px',
      width: '240px',
      height: '80px',
      parentDisplay: 'block',
      parentFlexDirection: 'column',
      siblingIndex: 0,
      siblingCount: 1,
    },
    hierarchy: [],
    siblingGuides: [],
  };
}

describe('clampFloatingToolbarRect', () => {
  const safeBounds: SafeViewportBounds = {
    left: 288,
    top: 12,
    right: 880,
    bottom: 728,
  };

  it('centers toolbar above anchor when inside safe bounds', () => {
    const res = clampFloatingToolbarRect(
      { top: 300, left: 500, width: 120, height: 48 },
      { width: 320, height: 74 },
      safeBounds,
      { gap: 10 }
    );
    expect(res.placement).toBe('above');
    expect(res.top).toBe(216);
    expect(res.left).toBe(400);
  });

  it('auto-flips below anchor when top edge would clip safeBounds.top', () => {
    const res = clampFloatingToolbarRect(
      { top: 40, left: 480, width: 120, height: 40 },
      { width: 320, height: 74 },
      safeBounds,
      { gap: 10 }
    );
    expect(res.placement).toBe('below');
    expect(res.top).toBe(90);
  });

  it('avoids right-docked drawer boundary', () => {
    const res = clampFloatingToolbarRect(
      { top: 300, left: 820, width: 120, height: 48 },
      { width: 320, height: 74 },
      safeBounds
    );
    expect(res.left).toBe(safeBounds.right - 320);
  });

  it('avoids left-docked drawer boundary', () => {
    const res = clampFloatingToolbarRect(
      { top: 300, left: 80, width: 100, height: 48 },
      { width: 320, height: 74 },
      safeBounds
    );
    expect(res.left).toBe(safeBounds.left);
  });

  it('flips above anchor when below would clip bottom StitchToolRail clearance', () => {
    const res = clampFloatingToolbarRect(
      { top: 700, left: 500, width: 100, height: 40 },
      { width: 232, height: 380 },
      safeBounds,
      { align: 'start', preferPlacement: 'below', gap: 0 }
    );
    expect(res.placement).toBe('above');
    expect(res.top).toBe(320);
    expect(res.top + 380).toBeLessThanOrEqual(safeBounds.bottom);
  });

  it('clamps strictly to bottom StitchToolRail clearance when neither side fits', () => {
    const res = clampFloatingToolbarRect(
      { top: 370, left: 500, width: 100, height: 40 },
      { width: 232, height: 380 },
      safeBounds,
      { align: 'start', preferPlacement: 'below', gap: 0 }
    );
    expect(res.top).toBe(safeBounds.bottom - 380);
  });

  it('aligns context menus to pointer start coordinates inside bounds', () => {
    const res = clampFloatingToolbarRect(
      { top: 120, left: 400, width: 0, height: 0 },
      { width: 232, height: 380 },
      safeBounds,
      { align: 'start', preferPlacement: 'below', gap: 0 }
    );
    expect(res.left).toBe(400);
    expect(res.top).toBe(120);
    expect(res.placement).toBe('below');
  });
});

describe('resetSessionProperty', () => {
  it('removes a single property while preserving other overrides', () => {
    const node = makeNode('n1');
    let edits: EditSession[] = [];
    edits = upsertSessionStyle(edits, node, 'backgroundColor', '#2563EB', 'full', true);
    edits = upsertSessionStyle(edits, node, 'paddingTop', '32px', 'full', true);

    const next = resetSessionProperty(edits, 'n1', 'backgroundColor', true);
    expect(next).toHaveLength(1);
    expect(next[0].overrides.backgroundColor).toBeUndefined();
    expect(next[0].overrides.paddingTop).toBe('32px');
    expect(next[0].styleDeltas.some((d) => d.property === 'backgroundColor')).toBe(false);
    expect(next[0].styleDeltas.some((d) => d.property === 'paddingTop')).toBe(true);
  });

  it('drops the session completely when the last override is removed and no metadata remains', () => {
    const node = makeNode('n2');
    const edits = upsertSessionStyle([], node, 'borderRadius', '20px', 'full', true);

    const next = resetSessionProperty(edits, 'n2', 'borderRadius', true);
    expect(next).toHaveLength(0);
  });

  it('keeps the session when comments remain after resetting the last style property', () => {
    const node = makeNode('n3');
    const base = upsertSessionStyle([], node, 'gap', '24px', 'full', true);
    base[0] = {
      ...base[0],
      comments: [{ id: 'c1', text: 'Tighten spacing', category: 'Polish', pinNumber: 1, createdAt: 1 }],
    };

    const next = resetSessionProperty(base, 'n3', 'gap', true);
    expect(next).toHaveLength(1);
    expect(next[0].overrides).toEqual({});
    expect(next[0].comments).toHaveLength(1);
  });

  it('clears transform layoutReorder when resetting transform', () => {
    const node = makeNode('n4');
    const base = upsertSessionStyle([], node, 'transform', 'translate(10px, 20px)', 'full', true);
    base[0] = {
      ...base[0],
      layoutReorder: { mode: 'transform', translateX: 10, translateY: 20 },
    };

    const next = resetSessionProperty(base, 'n4', 'transform', true);
    expect(next).toHaveLength(0);
  });

  it('clears deleted flag when resetting display', () => {
    const node = makeNode('n5');
    const base = upsertSessionStyle([], node, 'display', 'none', 'full', true);
    base[0] = { ...base[0], deleted: true };

    const next = resetSessionProperty(base, 'n5', 'display', true);
    expect(next).toHaveLength(0);
  });

  it('returns the original array when element or property is absent', () => {
    const node = makeNode('n6');
    const base = upsertSessionStyle([], node, 'opacity', '0.5', 'full', true);

    expect(resetSessionProperty(base, 'missing', 'opacity', true)).toBe(base);
    expect(resetSessionProperty(base, 'n6', 'color', true)).toBe(base);
  });
});
