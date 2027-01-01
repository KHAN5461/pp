import { describe, expect, it } from 'vitest';
import {
  consolidateInstancePatch,
  findComponentInstances,
  isReactComponentName,
} from '../dom/instanceSync';
import {
  buildAlignmentMatrix,
  buildMatchStylesPlan,
  computeEqualizedGap,
  computeUnionBoundingBox,
  mapAlignmentToTailwind,
  resolveSizingMode,
  sizingModeToCss,
  toggleMultiSelectId,
} from '../dom/multiSelect';
import { formatContrastBadge, isTransparentColor } from '../tokens/contrast';
import type { ComputedBox, EditSession } from '../../types/editor';

function makeBox(): ComputedBox {
  return {
    rect: { top: 0, left: 0, right: 120, bottom: 40, width: 120, height: 40 },
    margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
    padding: { top: '8px', right: '12px', bottom: '8px', left: '12px' },
    display: 'flex',
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'center',
    gap: '8px',
    backgroundColor: '#FFFFFF',
    color: '#111827',
    borderRadius: '8px',
    borderWidth: '1px',
    borderColor: '#E5E7EB',
    boxShadow: 'none',
    opacity: '1',
    fontSize: '14px',
    fontWeight: '500',
    lineHeight: '20px',
    letterSpacing: '0px',
    width: '120px',
    height: '40px',
    parentDisplay: 'block',
    parentFlexDirection: 'row',
    siblingIndex: 0,
    siblingCount: 1,
  };
}

function makeEdit(id: string, componentName: string, afterRadius: string): EditSession {
  return {
    id: `sess_${id}`,
    vreId: id,
    enabled: true,
    viewportContext: 'full',
    target: {
      component_name: componentName,
      source_file: `src/components/${componentName}.tsx`,
      source_line: 12,
      fallback_selector: `[data-vre-id="${id}"]`,
      props_context: {},
    },
    userIntentNote: '',
    textDelta: null,
    styleDeltas: [
      {
        property: 'borderRadius',
        before: '8px',
        after: afterRadius,
        tailwindSuggestion: 'rounded-2xl',
        pseudoState: 'default',
      },
    ],
    layoutReorder: null,
    motionSpec: null,
    overrides: { borderRadius: afterRadius },
    baselineBox: makeBox(),
    updatedAt: 1000,
  };
}

describe('instanceSync', () => {
  it('recognizes capitalized React components and skips raw HTML tags', () => {
    expect(isReactComponentName('FeatureCard')).toBe(true);
    expect(isReactComponentName('Button')).toBe(true);
    expect(isReactComponentName('div')).toBe(false);
    expect(isReactComponentName('button')).toBe(false);
    expect(isReactComponentName('')).toBe(false);
  });

  it('finds all rendered sibling/page instances deduplicated by vreId', () => {
    const group = findComponentInstances('FeatureCard', 'card-1', [
      { vreId: 'card-1', componentName: 'FeatureCard', rect: { top: 0, left: 0, width: 200, height: 100 } },
      { vreId: 'card-2', componentName: 'FeatureCard', rect: { top: 0, left: 220, width: 200, height: 100 } },
      { vreId: 'card-2', componentName: 'FeatureCard', rect: { top: 0, left: 220, width: 200, height: 100 } },
      { vreId: 'hero-1', componentName: 'HeroBanner', rect: { top: 0, left: 0, width: 600, height: 300 } },
      { vreId: 'card-3', componentName: 'FeatureCard', rect: { top: 120, left: 0, width: 200, height: 100 } },
    ]);
    expect(group.count).toBe(3);
    expect(group.instanceVreIds).toEqual(['card-1', 'card-2', 'card-3']);
    expect(group.rects).toHaveLength(3);
  });

  it('consolidates synced instance edits into a single clean component patch', () => {
    const edits = [
      makeEdit('card-1', 'FeatureCard', '16px'),
      makeEdit('card-2', 'FeatureCard', '16px'),
    ];
    edits[1].styleDeltas[0].before = '12px';
    edits[1].updatedAt = 2000;

    const merged = consolidateInstancePatch(edits, 'FeatureCard', ['card-1', 'card-2']);
    expect(merged).not.toBeNull();
    expect(merged?.target.component_name).toBe('FeatureCard');
    expect(merged?.styleDeltas).toHaveLength(1);
    expect(merged?.styleDeltas[0].before).toBe('8px');
    expect(merged?.styleDeltas[0].after).toBe('16px');
    expect(merged?.userIntentNote).toContain('2 synced instances');
    expect(merged?.updatedAt).toBe(2000);
  });
});

describe('multiSelect', () => {
  it('handles Figma-style Shift+Click toggling and plain-click resets', () => {
    const step1 = toggleMultiSelectId([], 'a', 'b', true);
    expect(step1).toEqual({ selectedIds: ['a', 'b'], primaryId: 'a' });

    const step2 = toggleMultiSelectId(step1.selectedIds, step1.primaryId, 'c', true);
    expect(step2).toEqual({ selectedIds: ['a', 'b', 'c'], primaryId: 'a' });

    const step3 = toggleMultiSelectId(step2.selectedIds, step2.primaryId, 'a', true);
    expect(step3).toEqual({ selectedIds: ['b', 'c'], primaryId: 'b' });

    const step4 = toggleMultiSelectId(step3.selectedIds, step3.primaryId, 'z', false);
    expect(step4).toEqual({ selectedIds: ['z'], primaryId: 'z' });
  });

  it('computes unified union bounding box enclosing all selected elements', () => {
    const union = computeUnionBoundingBox([
      { top: 100, left: 40, width: 120, height: 60 },
      { top: 80, left: 200, width: 100, height: 140 },
    ]);
    expect(union).toEqual({ top: 80, left: 40, width: 260, height: 140 });
    expect(computeUnionBoundingBox([])).toBeNull();
  });

  it('builds Match Styles plan excluding source node and non-visual geometry keys', () => {
    const plan = buildMatchStylesPlan(
      { backgroundColor: '#111827', borderRadius: '12px', width: '400px', top: '20px' },
      ['a', 'b', 'c'],
      'a'
    );
    expect(plan).toEqual([
      { vreId: 'b', styles: { backgroundColor: '#111827', borderRadius: '12px' } },
      { vreId: 'c', styles: { backgroundColor: '#111827', borderRadius: '12px' } },
    ]);
  });

  it('computes equalized gap snapped to Tailwind 4px scale', () => {
    const row = computeEqualizedGap([
      { top: 0, left: 0, width: 100, height: 40 },
      { top: 0, left: 115, width: 100, height: 40 },
      { top: 0, left: 232, width: 100, height: 40 },
    ]);
    expect(row.axis).toBe('row');
    expect(row.snappedPx).toBe(16);
    expect(row.tailwindClass).toBe('gap-4');
  });
});

describe('3x3 auto-layout matrix and sizing pills', () => {
  it('maps 3x3 alignment cells accurately for row and column directions', () => {
    const rowCells = buildAlignmentMatrix('row');
    expect(rowCells).toHaveLength(9);
    const center = rowCells.find((c) => c.row === 1 && c.col === 1);
    expect(center?.tailwindClasses).toBe('items-center justify-center');
    const bottomRight = rowCells.find((c) => c.row === 2 && c.col === 2);
    expect(bottomRight?.tailwindClasses).toBe('items-end justify-end');

    const colCells = buildAlignmentMatrix('column');
    const topRightCol = colCells.find((c) => c.row === 0 && c.col === 2);
    expect(topRightCol?.alignItems).toBe('flex-end');
    expect(topRightCol?.justifyContent).toBe('flex-start');
    expect(mapAlignmentToTailwind('center', 'between')).toBe('items-center justify-between');
  });

  it('resolves and converts Hug / Fill / Fixed sizing modes', () => {
    expect(resolveSizingMode('fit-content')).toBe('hug');
    expect(resolveSizingMode('100%')).toBe('fill');
    expect(resolveSizingMode('240px')).toBe('fixed');

    expect(sizingModeToCss('hug', 'width')).toEqual({ value: 'fit-content', tailwindClass: 'w-fit' });
    expect(sizingModeToCss('fill', 'width')).toEqual({ value: '100%', tailwindClass: 'w-full' });
    expect(sizingModeToCss('fixed', 'height', 64.4)).toEqual({ value: '64px', tailwindClass: 'h-[64px]' });
  });
});

describe('live contrast badge calculation', () => {
  it('identifies transparent backgrounds cleanly', () => {
    expect(isTransparentColor('transparent')).toBe(true);
    expect(isTransparentColor('rgba(0, 0, 0, 0)')).toBe(true);
    expect(isTransparentColor('rgba(255, 255, 255, 1)')).toBe(false);
    expect(isTransparentColor('#FFFFFF')).toBe(false);
  });

  it('formats passing and failing live contrast badges accurately', () => {
    const passAa = formatContrastBadge('#111827', '#FFFFFF');
    expect(passAa?.passes).toBe(true);
    expect(passAa?.text).toMatch(/AAA ✓$/);

    const midAa = formatContrastBadge('#6B7280', '#FFFFFF');
    expect(midAa?.passes).toBe(true);
    expect(midAa?.text).toMatch(/4\.8:1 AA ✓/);

    const fail = formatContrastBadge('#9CA3AF', '#FFFFFF');
    expect(fail?.passes).toBe(false);
    expect(fail?.text).toMatch(/Fail$/);
  });
});
