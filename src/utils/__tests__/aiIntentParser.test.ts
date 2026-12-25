import { describe, expect, it } from 'vitest';
import { buildCopyRewrites, buildLocalStyleVariants, parseDesignIntentToCss } from '../aiIntentParser';
import type { FiberNodeInfo } from '../../types/editor';

function makeNode(overrides?: {
  padding?: string;
  fontSize?: string;
  gap?: string;
  borderRadius?: string;
  fontWeight?: string;
}): FiberNodeInfo {
  const pad = overrides?.padding ?? '12px';
  return {
    vreId: 'vre-1',
    componentName: 'Card',
    sourceLocation: { fileName: 'src/Card.tsx', lineNumber: 14 },
    fallbackSelector: 'div.card',
    propsSnapshot: {},
    textContent: 'Hello',
    computedBox: {
      rect: { top: 0, left: 0, width: 240, height: 120, right: 240, bottom: 120 },
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      padding: { top: pad, right: pad, bottom: pad, left: pad },
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-start',
      alignItems: 'stretch',
      gap: overrides?.gap ?? '8px',
      backgroundColor: '#18181b',
      color: '#ffffff',
      borderRadius: overrides?.borderRadius ?? '8px',
      borderWidth: '1px',
      borderColor: '#27272a',
      boxShadow: 'none',
      opacity: '1',
      fontSize: overrides?.fontSize ?? '16px',
      fontWeight: overrides?.fontWeight ?? '400',
      lineHeight: '24px',
      letterSpacing: '0px',
      width: '240px',
      height: '120px',
      parentDisplay: 'block',
      parentFlexDirection: 'column',
      siblingIndex: 0,
      siblingCount: 1,
    },
    hierarchy: [],
    siblingGuides: [],
  };
}

describe('parseDesignIntentToCss', () => {
  it('handles compound design prompts combining spacing, shape, surface, and typography', () => {
    const node = makeNode({ padding: '12px', fontSize: '14px' });
    const res = parseDesignIntentToCss(
      'make this a glass card with pill shape, more padding, bigger text, bolder and soft shadow',
      node
    );

    expect(res.confidence).toBe('high');
    expect(res.cssOverrides.padding).toBe('16px');
    expect(res.cssOverrides.borderRadius).toBe('9999px');
    expect(res.cssOverrides.backdropFilter).toContain('blur(');
    expect(res.cssOverrides.fontSize).toBe('16px');
    expect(res.cssOverrides.fontWeight).toBe('600');
    expect(res.cssOverrides.boxShadow).toBeTruthy();
    expect(res.tailwindClasses).toContain('p-4');
    expect(res.tailwindClasses).toContain('rounded-full');
    expect(res.tailwindClasses).toContain('text-base');
    expect(res.tailwindClasses).toContain('font-semibold');
    expect(res.summary.length).toBeGreaterThan(0);
  });

  it('scales padding and font size relatively from currentNode.computedBox', () => {
    const roomyNode = makeNode({ padding: '24px', fontSize: '20px' });
    const more = parseDesignIntentToCss('more padding and bigger text', roomyNode);
    expect(more.cssOverrides.padding).toBe('32px');
    expect(more.tailwindClasses).toContain('p-8');
    expect(more.cssOverrides.fontSize).toBe('24px');
    expect(more.tailwindClasses).toContain('text-2xl');

    const less = parseDesignIntentToCss('less padding and smaller text', roomyNode);
    expect(less.cssOverrides.padding).toBe('20px');
    expect(less.tailwindClasses).toContain('p-5');
    expect(less.cssOverrides.fontSize).toBe('18px');
    expect(less.tailwindClasses).toContain('text-lg');
  });

  it('parses explicit gap, grid columns, layout direction, and dark/white surfaces', () => {
    const gridRes = parseDesignIntentToCss('3-column grid with gap 16 and clean white surface');
    expect(gridRes.cssOverrides.display).toBe('grid');
    expect(gridRes.cssOverrides.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))');
    expect(gridRes.cssOverrides.gap).toBe('16px');
    expect(gridRes.cssOverrides.backgroundColor).toBe('#ffffff');
    expect(gridRes.tailwindClasses).toContain('grid-cols-3');
    expect(gridRes.tailwindClasses).toContain('gap-4');
    expect(gridRes.tailwindClasses).toContain('bg-white');

    const rowRes = parseDesignIntentToCss('horizontal row centered with sharp corners and uppercase');
    expect(rowRes.cssOverrides.flexDirection).toBe('row');
    expect(rowRes.cssOverrides.justifyContent).toBe('center');
    expect(rowRes.cssOverrides.borderRadius).toBe('0px');
    expect(rowRes.cssOverrides.textTransform).toBe('uppercase');
  });

  it('returns confidence none for non-matching abstract prompts', () => {
    const res = parseDesignIntentToCss('connect this button to stripe checkout webhooks', makeNode());
    expect(res.confidence).toBe('none');
    expect(res.cssOverrides).toEqual({});
    expect(res.tailwindClasses).toEqual([]);
    expect(res.summary).toBe('');
  });

  it('generates 3 local style variants labeled Crisp, Editorial, and Compact', () => {
    const variants = buildLocalStyleVariants('more padding and subtle border', makeNode());
    expect(variants).toHaveLength(3);
    expect(variants.map((v) => v.label)).toEqual(['Crisp', 'Editorial', 'Compact']);
    expect(variants[0].cssOverrides.padding).toBe('16px');

    const fallback = buildLocalStyleVariants('make it pop somehow', makeNode());
    expect(fallback).toHaveLength(3);
    expect(fallback[0].cssOverrides).not.toEqual({});
  });

  it('generates deterministic copy rewrites for empty and verbose CTAs', () => {
    const empty = buildCopyRewrites('');
    expect(empty.map((c) => c.tone)).toEqual(['Crisp', 'Action', 'Calm']);
    expect(empty[0].text).toBe('Get started');

    const verbose = buildCopyRewrites('Please note that you can simply click here to learn more!!', 'shorter');
    expect(verbose).toHaveLength(3);
    expect(verbose[0].text.toLowerCase()).not.toContain('simply');
    expect(verbose[0].text).not.toContain('!!');
    expect(new Set(verbose.map((v) => v.text.toLowerCase())).size).toBe(3);
  });
});
