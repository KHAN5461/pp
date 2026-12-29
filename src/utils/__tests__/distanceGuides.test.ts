import { describe, expect, it } from 'vitest';
import {
  computeAlignmentGuidesFromRects,
  computeRectDistanceGuides,
  type RectLike,
} from '../../core/dom/distanceGuides';

function rect(left: number, top: number, width: number, height: number): RectLike {
  return {
    left,
    top,
    width,
    height,
    right: left + width,
    bottom: top + height,
  };
}

describe('computeRectDistanceGuides', () => {
  it('computes horizontal gap between separated side-by-side rects', () => {
    const a = rect(100, 100, 80, 40);
    const b = rect(204, 100, 80, 40);

    const guides = computeRectDistanceGuides(a, b);
    expect(guides).toHaveLength(1);
    expect(guides[0]).toMatchObject({
      direction: 'right',
      distance: 24,
      label: '24px',
      x1: 180,
      x2: 204,
      y1: 120,
      y2: 120,
    });
  });

  it('computes both horizontal and vertical gaps with helper ticks for diagonal rects', () => {
    const a = rect(0, 0, 100, 50);
    const b = rect(140, 80, 100, 50);

    const guides = computeRectDistanceGuides(a, b);
    expect(guides).toHaveLength(2);
    const right = guides.find((g) => g.direction === 'right');
    const bottom = guides.find((g) => g.direction === 'bottom');
    expect(right).toMatchObject({ distance: 40, label: '40px' });
    expect(right?.helper).toBeDefined();
    expect(bottom).toMatchObject({ distance: 30, label: '30px' });
    expect(bottom?.helper).toBeDefined();
  });

  it('computes all 4 inset padding distances for nested child inside parent', () => {
    const parent = rect(0, 0, 300, 200);
    const child = rect(24, 16, 240, 164);

    const guides = computeRectDistanceGuides(child, parent);
    const byDir = Object.fromEntries(guides.map((g) => [g.direction, g.distance]));
    expect(byDir).toEqual({
      top: 16,
      left: 24,
      right: 36,
      bottom: 20,
    });
    expect(guides.every((g) => g.isInset)).toBe(true);
  });

  it('computes inset padding distances when source is parent and target is child', () => {
    const parent = rect(0, 0, 200, 120);
    const child = rect(12, 10, 100, 60);

    const guides = computeRectDistanceGuides(parent, child);
    const byDir = Object.fromEntries(guides.map((g) => [g.direction, g.distance]));
    expect(byDir).toEqual({
      top: 10,
      left: 12,
      right: 88,
      bottom: 50,
    });
  });

  it('handles left and top separated rects', () => {
    const source = rect(200, 200, 50, 50);
    const target = rect(100, 120, 40, 60);

    const guides = computeRectDistanceGuides(source, target);
    const left = guides.find((g) => g.direction === 'left');
    const top = guides.find((g) => g.direction === 'top');
    expect(left?.distance).toBe(60);
    expect(top?.distance).toBe(20);
  });

  it('handles partially overlapping non-nested rects', () => {
    const a = rect(50, 50, 100, 100);
    const b = rect(100, 80, 100, 100);

    const guides = computeRectDistanceGuides(a, b);
    expect(guides.length).toBeGreaterThan(0);
    expect(guides.every((g) => g.distance >= 1)).toBe(true);
  });
});

describe('computeAlignmentGuidesFromRects', () => {
  it('returns nearest horizontal and vertical spacing guides plus parent inset fallback', () => {
    const parent = rect(0, 0, 400, 200);
    const active = rect(120, 40, 80, 40);
    const leftSibling = rect(24, 40, 80, 40); // 16px gap
    const farLeftSibling = rect(0, 40, 10, 40);
    const bottomSibling = rect(120, 104, 80, 40); // 24px gap

    const result = computeAlignmentGuidesFromRects(active, [leftSibling, farLeftSibling, bottomSibling], parent);
    const byDir = Object.fromEntries(result.spacingGuides.map((g) => [g.direction, g.distance]));

    expect(byDir.left).toBe(16);
    expect(byDir.bottom).toBe(24);
    // Parent fallback on right (400 - 200 = 200) and top (40)
    expect(byDir.right).toBe(200);
    expect(byDir.top).toBe(40);
  });

  it('snaps horizontal and vertical alignment lines within ±2px tolerance', () => {
    const parent = rect(0, 0, 400, 300);
    const active = rect(161, 41, 80, 40); // centerX = 201 (within 1px of parent centerX 200)
    const sibling = rect(20, 40, 80, 40); // top = 40 (within 1px of active.top 41)

    const result = computeAlignmentGuidesFromRects(active, [sibling], parent, 2);
    const vCenter = result.alignmentLines.find((l) => l.orientation === 'vertical' && l.kind === 'center');
    const hEdge = result.alignmentLines.find((l) => l.orientation === 'horizontal');

    expect(vCenter).toBeDefined();
    expect(vCenter?.x1).toBe(200);
    expect(hEdge).toBeDefined();
    expect(hEdge?.y1).toBe(40);
  });

  it('does not emit alignment snap lines when delta exceeds ±2px tolerance', () => {
    const parent = rect(0, 0, 400, 300);
    const active = rect(170, 50, 80, 40); // centerX = 210 (>2px from 200)
    const sibling = rect(20, 40, 80, 40); // top = 40 (>2px from 50)

    const result = computeAlignmentGuidesFromRects(active, [sibling], parent, 2);
    expect(result.alignmentLines).toHaveLength(0);
  });
});
