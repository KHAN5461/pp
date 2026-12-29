import { describe, expect, it } from 'vitest';
import {
  buildCopyRewrites,
  buildLocalStyleVariants,
  parseDesignIntentToCss,
} from '../../core/ai/aiIntentParser';
import type { FiberNodeInfo } from '../../types/editor';

function makeNode(overrides?: {
  padding?: string | { top: string; right: string; bottom: string; left: string };
  fontSize?: string;
  gap?: string;
  borderRadius?: string;
  fontWeight?: string;
}): FiberNodeInfo {
  const padding =
    typeof overrides?.padding === 'object' && overrides.padding !== null
      ? overrides.padding
      : (() => {
          const pad = overrides?.padding ?? '12px';
          return { top: pad, right: pad, bottom: pad, left: pad };
        })();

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
      padding,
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

describe('parseDesignIntentToCss — compound intent parsing', () => {
  it('combines spacing, shape, surface, elevation, and typography in one prompt', () => {
    const node = makeNode({ padding: '12px', fontSize: '14px' });
    const res = parseDesignIntentToCss(
      'make this a glass card with pill shape, more padding, bigger text, bolder and soft shadow',
      node
    );

    expect(res.confidence).toBe('high');
    expect(res.cssOverrides.padding).toBe('16px');
    expect(res.cssOverrides.borderRadius).toBe('9999px');
    expect(res.cssOverrides.backdropFilter).toContain('blur(');
    expect(res.cssOverrides.backgroundColor).toBe('rgba(255, 255, 255, 0.12)');
    expect(res.cssOverrides.fontSize).toBe('16px');
    expect(res.cssOverrides.fontWeight).toBe('600');
    expect(res.cssOverrides.boxShadow).toBe('0 8px 24px -6px rgba(0, 0, 0, 0.16)');
    expect(res.tailwindClasses).toContain('p-4');
    expect(res.tailwindClasses).toContain('rounded-full');
    expect(res.tailwindClasses).toContain('backdrop-blur-lg');
    expect(res.tailwindClasses).toContain('text-base');
    expect(res.tailwindClasses).toContain('font-semibold');
    expect(res.tailwindClasses).toContain('shadow-md');
    expect(res.summary.split(' · ').length).toBeGreaterThanOrEqual(6);
  });

  it('combines dark surface, grid layout, explicit gap, tracking, uppercase, and strong shadow', () => {
    const res = parseDesignIntentToCss(
      'dark card 2-column grid with gap 24px, tighter tracking, uppercase, strong shadow'
    );

    expect(res.confidence).toBe('high');
    expect(res.cssOverrides).toMatchObject({
      backgroundColor: '#14161b',
      color: '#f4f4f5',
      display: 'grid',
      gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
      gap: '24px',
      letterSpacing: '-0.025em',
      textTransform: 'uppercase',
      boxShadow: '0 20px 44px -12px rgba(0, 0, 0, 0.36)',
    });
    expect(res.tailwindClasses).toEqual(
      expect.arrayContaining([
        'bg-[#14161b]',
        'text-zinc-100',
        'grid',
        'grid-cols-2',
        'gap-6',
        'tracking-tight',
        'uppercase',
        'shadow-2xl',
      ])
    );
  });

  it('applies default gap 16px for grids only when gap is not explicitly specified', () => {
    const withDefault = parseDesignIntentToCss('3-column grid with clean white surface');
    expect(withDefault.cssOverrides.display).toBe('grid');
    expect(withDefault.cssOverrides.gridTemplateColumns).toBe('repeat(3, minmax(0, 1fr))');
    expect(withDefault.cssOverrides.gap).toBe('16px');
    expect(withDefault.tailwindClasses).toContain('gap-4');
    expect(withDefault.cssOverrides.backgroundColor).toBe('#ffffff');
    expect(withDefault.tailwindClasses).toContain('bg-white');

    const withExplicit = parseDesignIntentToCss('4 col grid gap 8');
    expect(withExplicit.cssOverrides.gridTemplateColumns).toBe('repeat(4, minmax(0, 1fr))');
    expect(withExplicit.cssOverrides.gap).toBe('8px');
    expect(withExplicit.tailwindClasses).toContain('gap-2');
    expect(withExplicit.tailwindClasses).not.toContain('gap-4');
  });

  it('handles vertical stack, horizontal row, centered layout, and center-text separation', () => {
    const stack = parseDesignIntentToCss('vertical stack with center text');
    expect(stack.cssOverrides.display).toBe('flex');
    expect(stack.cssOverrides.flexDirection).toBe('column');
    expect(stack.cssOverrides.textAlign).toBe('center');
    expect(stack.cssOverrides.justifyContent).toBeUndefined();
    expect(stack.tailwindClasses).toContain('flex-col');
    expect(stack.tailwindClasses).toContain('text-center');

    const row = parseDesignIntentToCss('horizontal row centered with sharp corners and uppercase');
    expect(row.cssOverrides.display).toBe('flex');
    expect(row.cssOverrides.flexDirection).toBe('row');
    expect(row.cssOverrides.alignItems).toBe('center');
    expect(row.cssOverrides.justifyContent).toBe('center');
    expect(row.cssOverrides.borderRadius).toBe('0px');
    expect(row.cssOverrides.textTransform).toBe('uppercase');

    const textOnly = parseDesignIntentToCss('text center');
    expect(textOnly.cssOverrides).toEqual({ textAlign: 'center' });
    expect(textOnly.tailwindClasses).toEqual(['text-center']);
  });

  it('deduplicates overlapping Tailwind tokens when combining border intents', () => {
    const res = parseDesignIntentToCss('glass surface with subtle border and frosted look');
    const borderTokens = res.tailwindClasses.filter((c) => c === 'border');
    expect(borderTokens).toHaveLength(1);
    expect(res.tailwindClasses).toContain('border-slate-400/30');
    expect(res.cssOverrides.borderColor).toBe('rgba(148, 163, 184, 0.28)');
  });

  it('respects precedence rules and clamps explicit numeric spacing values', () => {
    const pillOverRounded = parseDesignIntentToCss('pill shape and rounder corners');
    expect(pillOverRounded.cssOverrides.borderRadius).toBe('9999px');
    expect(pillOverRounded.tailwindClasses).toEqual(['rounded-full']);

    const sharpOverRounded = parseDesignIntentToCss('sharp corners, slightly rounded');
    expect(sharpOverRounded.cssOverrides.borderRadius).toBe('0px');
    expect(sharpOverRounded.tailwindClasses).toEqual(['rounded-none']);

    const strongOverSoft = parseDesignIntentToCss('strong shadow and soft shadow');
    expect(strongOverSoft.cssOverrides.boxShadow).toBe('0 20px 44px -12px rgba(0, 0, 0, 0.36)');
    expect(strongOverSoft.tailwindClasses).toEqual(['shadow-2xl']);

    const explicitPadBeatsRelative = parseDesignIntentToCss('more padding, padding: 20px', makeNode({ padding: '8px' }));
    expect(explicitPadBeatsRelative.cssOverrides.padding).toBe('20px');
    expect(explicitPadBeatsRelative.tailwindClasses).toEqual(['p-5']);

    const offScaleClamped = parseDesignIntentToCss('padding 250px gap 150px');
    expect(offScaleClamped.cssOverrides.padding).toBe('128px');
    expect(offScaleClamped.tailwindClasses).toContain('p-[128px]');
    expect(offScaleClamped.cssOverrides.gap).toBe('96px');
    expect(offScaleClamped.tailwindClasses).toContain('gap-[96px]');

    const offScaleArbitrary = parseDesignIntentToCss('p 18px gap 10px');
    expect(offScaleArbitrary.cssOverrides.padding).toBe('18px');
    expect(offScaleArbitrary.tailwindClasses).toContain('p-[18px]');
    expect(offScaleArbitrary.cssOverrides.gap).toBe('10px');
    expect(offScaleArbitrary.tailwindClasses).toContain('gap-[10px]');
  });

  it('is case-insensitive and handles extra whitespace', () => {
    const res = parseDesignIntentToCss('   MAKE   THIS   UPPERCASE   AND   BOLD   ');
    expect(res.confidence).toBe('high');
    expect(res.cssOverrides.textTransform).toBe('uppercase');
    expect(res.cssOverrides.fontWeight).toBe('600');
  });

  it('assigns medium confidence to heuristic-only matches and upgrades to high with explicit intent', () => {
    const mutedOnly = parseDesignIntentToCss('muted text');
    expect(mutedOnly.confidence).toBe('medium');
    expect(mutedOnly.cssOverrides).toEqual({ opacity: '0.7' });
    expect(mutedOnly.tailwindClasses).toEqual(['opacity-70']);

    const rowOnly = parseDesignIntentToCss('put items in a row');
    expect(rowOnly.confidence).toBe('medium');
    expect(rowOnly.cssOverrides.flexDirection).toBe('row');

    const mixed = parseDesignIntentToCss('muted text and bolder');
    expect(mixed.confidence).toBe('high');
    expect(mixed.cssOverrides.opacity).toBe('0.7');
    expect(mixed.cssOverrides.fontWeight).toBe('600');
  });

  it('parses foreground text color combined with size/spacing phrases', () => {
    const node = makeNode({ fontSize: '16px' });
    const res = parseDesignIntentToCss('make text color green and larger', node);
    expect(res.confidence).toBe('high');
    expect(res.cssOverrides.color).toBe('#10B981');
    expect(res.cssOverrides.fontSize).toBe('18px');
    expect(res.tailwindClasses).toContain('text-emerald-500');
    expect(res.tailwindClasses).toContain('text-lg');

    const red = parseDesignIntentToCss('red text and bolder', node);
    expect(red.cssOverrides.color).toBe('#EF4444');
    expect(red.tailwindClasses).toContain('text-red-500');
    expect(red.cssOverrides.fontWeight).toBe('600');

    const blue = parseDesignIntentToCss('blue text with more padding', node);
    expect(blue.cssOverrides.color).toBe('#2563EB');
    expect(blue.cssOverrides.padding).toBe('16px');
  });
});

describe('parseDesignIntentToCss — relative scaling', () => {
  it('scales padding and font size up and down from currentNode.computedBox', () => {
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

  it('averages asymmetric padding sides before stepping along the spacing scale', () => {
    // Average = (8 + 16 + 8 + 16) / 4 = 12px
    const asymmetric = makeNode({
      padding: { top: '8px', right: '16px', bottom: '8px', left: '16px' },
    });

    const up = parseDesignIntentToCss('more breathing room', asymmetric);
    expect(up.cssOverrides.padding).toBe('16px');
    expect(up.tailwindClasses).toContain('p-4');

    const down = parseDesignIntentToCss('more compact', asymmetric);
    expect(down.cssOverrides.padding).toBe('8px');
    expect(down.tailwindClasses).toContain('p-2');
  });

  it('scales gap with looser/tighter spacing and explicit gap direction phrases', () => {
    const node = makeNode({ padding: '16px', gap: '12px' });

    const looser = parseDesignIntentToCss('looser spacing', node);
    expect(looser.cssOverrides.padding).toBe('20px');
    expect(looser.cssOverrides.gap).toBe('16px');
    expect(looser.tailwindClasses).toEqual(expect.arrayContaining(['p-5', 'gap-4']));

    const tighter = parseDesignIntentToCss('tighter spacing', node);
    expect(tighter.cssOverrides.padding).toBe('12px');
    expect(tighter.cssOverrides.gap).toBe('8px');
    expect(tighter.tailwindClasses).toEqual(expect.arrayContaining(['p-3', 'gap-2']));

    const widerGap = parseDesignIntentToCss('wider gap', makeNode({ gap: '24px' }));
    expect(widerGap.cssOverrides.gap).toBe('32px');
    expect(widerGap.tailwindClasses).toEqual(['gap-8']);

    const tighterGap = parseDesignIntentToCss('tighter gap', makeNode({ gap: '24px' }));
    expect(tighterGap.cssOverrides.gap).toBe('20px');
    expect(tighterGap.tailwindClasses).toEqual(['gap-5']);
  });

  it('does not bleed spacing/shadow comparatives into fontSize and enforces padding word boundary', () => {
    const node = makeNode({ padding: '16px', gap: '24px', fontSize: '16px' });

    const smallerGap = parseDesignIntentToCss('smaller gap', node);
    expect(smallerGap.cssOverrides).toEqual({ gap: '20px' });
    expect(smallerGap.cssOverrides.fontSize).toBeUndefined();

    const gapSmaller = parseDesignIntentToCss('gap smaller', node);
    expect(gapSmaller.cssOverrides).toEqual({ gap: '20px' });
    expect(gapSmaller.cssOverrides.fontSize).toBeUndefined();

    const largerPadding = parseDesignIntentToCss('larger padding', node);
    expect(largerPadding.cssOverrides).toEqual({ padding: '20px' });
    expect(largerPadding.cssOverrides.fontSize).toBeUndefined();

    const paddingLarger = parseDesignIntentToCss('padding larger', node);
    expect(paddingLarger.cssOverrides).toEqual({ padding: '20px' });
    expect(paddingLarger.cssOverrides.fontSize).toBeUndefined();

    const largerShadow = parseDesignIntentToCss('larger shadow', node);
    expect(largerShadow.cssOverrides.fontSize).toBeUndefined();

    const compound = parseDesignIntentToCss('smaller gap and larger text', node);
    expect(compound.cssOverrides.gap).toBe('20px');
    expect(compound.cssOverrides.fontSize).toBe('18px');

    const topWord = parseDesignIntentToCss('top 18', node);
    expect(topWord.confidence).toBe('none');
    expect(topWord.cssOverrides).toEqual({});

    const stepWord = parseDesignIntentToCss('step 2', node);
    expect(stepWord.confidence).toBe('none');
    expect(stepWord.cssOverrides).toEqual({});
  });

  it('clamps relative scaling at scale floors and ceilings', () => {
    const tiny = makeNode({ padding: '0px', gap: '0px', fontSize: '12px' });
    const shrink = parseDesignIntentToCss('less padding, smaller gap, smaller text', tiny);
    expect(shrink.cssOverrides.padding).toBe('0px');
    expect(shrink.tailwindClasses).toContain('p-0');
    expect(shrink.cssOverrides.gap).toBe('0px');
    expect(shrink.tailwindClasses).toContain('gap-0');
    expect(shrink.cssOverrides.fontSize).toBe('12px');
    expect(shrink.tailwindClasses).toContain('text-xs');

    const huge = makeNode({ padding: '64px', gap: '64px', fontSize: '48px', borderRadius: '24px' });
    const grow = parseDesignIntentToCss('more padding, bigger gap, bigger text, rounder', huge);
    expect(grow.cssOverrides.padding).toBe('64px');
    expect(grow.tailwindClasses).toContain('p-16');
    expect(grow.cssOverrides.gap).toBe('64px');
    expect(grow.tailwindClasses).toContain('gap-16');
    expect(grow.cssOverrides.fontSize).toBe('48px');
    expect(grow.tailwindClasses).toContain('text-5xl');
    expect(grow.cssOverrides.borderRadius).toBe('24px');
    expect(grow.tailwindClasses).toContain('rounded-3xl');
  });

  it('snaps off-scale intermediate values to the nearest step before scaling', () => {
    // 15px ties between 14px and 16px and picks the earlier index (14px), so +1 → 16px and -1 → 12px
    const node = makeNode({ fontSize: '15px', borderRadius: '10px' });
    const up = parseDesignIntentToCss('bigger text and more rounded', node);
    expect(up.cssOverrides.fontSize).toBe('16px');
    expect(up.cssOverrides.borderRadius).toBe('12px');

    const down = parseDesignIntentToCss('smaller text', node);
    expect(down.cssOverrides.fontSize).toBe('12px');
  });

  it('distinguishes plain rounded (floor 12px) from rounder (relative step up to 24px)', () => {
    expect(parseDesignIntentToCss('rounded', makeNode({ borderRadius: '4px' })).cssOverrides.borderRadius).toBe('12px');
    expect(parseDesignIntentToCss('rounded', makeNode({ borderRadius: '20px' })).cssOverrides.borderRadius).toBe('20px');
    expect(parseDesignIntentToCss('rounder', makeNode({ borderRadius: '12px' })).cssOverrides.borderRadius).toBe('16px');
  });

  it('escalates fontWeight from light/regular/medium to 600 and semibold+ to 700', () => {
    expect(parseDesignIntentToCss('bold', makeNode({ fontWeight: '400' }))).toMatchObject({
      cssOverrides: { fontWeight: '600' },
      tailwindClasses: ['font-semibold'],
    });
    expect(parseDesignIntentToCss('bolder', makeNode({ fontWeight: '500' }))).toMatchObject({
      cssOverrides: { fontWeight: '600' },
      tailwindClasses: ['font-semibold'],
    });
    expect(parseDesignIntentToCss('heavier weight', makeNode({ fontWeight: '600' }))).toMatchObject({
      cssOverrides: { fontWeight: '700' },
      tailwindClasses: ['font-bold'],
    });
    expect(parseDesignIntentToCss('bold', makeNode({ fontWeight: '800' }))).toMatchObject({
      cssOverrides: { fontWeight: '700' },
      tailwindClasses: ['font-bold'],
    });
  });

  it('uses safe defaults when currentNode is null or computed styles are non-numeric', () => {
    const noNode = parseDesignIntentToCss('more padding, bigger gap, bigger text, rounder', null);
    expect(noNode.cssOverrides).toEqual({
      padding: '16px',
      gap: '12px',
      borderRadius: '12px',
      fontSize: '18px',
    });

    const malformed = makeNode({
      padding: 'auto',
      gap: 'normal',
      borderRadius: 'inherit',
      fontSize: 'medium',
      fontWeight: 'normal',
    });
    const res = parseDesignIntentToCss('more padding, bigger gap, bigger text, bold', malformed);
    expect(res.cssOverrides.padding).toBe('4px');
    expect(res.cssOverrides.gap).toBe('12px');
    expect(res.cssOverrides.fontSize).toBe('18px');
    expect(res.cssOverrides.fontWeight).toBe('600');
  });
});

describe('parseDesignIntentToCss — fallback behaviour', () => {
  it('returns confidence none and empty outputs for empty, whitespace, or abstract prompts', () => {
    for (const input of [
      '',
      '   \t\n  ',
      'connect this button to stripe checkout webhooks',
      'optimize database query latency',
      'refactor into a custom hook',
    ]) {
      const res = parseDesignIntentToCss(input, makeNode());
      expect(res).toEqual({
        cssOverrides: {},
        tailwindClasses: [],
        summary: '',
        confidence: 'none',
      });
    }
  });
});

describe('buildLocalStyleVariants', () => {
  it('generates Crisp, Editorial, and Compact variants merging matched intents', () => {
    const variants = buildLocalStyleVariants('more padding and subtle border', makeNode({ padding: '12px' }));
    expect(variants).toHaveLength(3);
    expect(variants.map((v) => v.label)).toEqual(['Crisp', 'Editorial', 'Compact']);
    expect(variants[0].id).toBe('style-crisp');
    expect(variants[1].id).toBe('style-editorial');
    expect(variants[2].id).toBe('style-compact');

    expect(variants[0].cssOverrides.padding).toBe('16px');
    expect(variants[0].cssOverrides.borderColor).toBe('rgba(148, 163, 184, 0.28)');
    expect(variants[1].cssOverrides.padding).toBe('20px');
    expect(variants[2].cssOverrides.padding).toBe('8px');
    // Compact drops stale p-4 from parsed tailwind classes and emits p-2
    expect(variants[2].tailwindClasses).not.toContain('p-4');
    expect(variants[2].tailwindClasses).toContain('p-2');
    expect(variants[2].tailwindClasses).toContain('rounded-lg');
  });

  it('preserves pill radius in Compact while falling back to 8px for other radii', () => {
    const pillVariants = buildLocalStyleVariants('pill shape', makeNode({ borderRadius: '8px' }));
    expect(pillVariants[2].cssOverrides.borderRadius).toBe('9999px');

    const roundedVariants = buildLocalStyleVariants('rounder', makeNode({ borderRadius: '12px' }));
    expect(roundedVariants[2].cssOverrides.borderRadius).toBe('8px');
  });

  it('falls back cleanly to 3 balanced variants when prompt intent does not match', () => {
    const fallback = buildLocalStyleVariants('make it pop somehow', makeNode());
    expect(fallback).toHaveLength(3);
    expect(fallback[0].summary).toBe('1px hairline border · balanced rhythm');
    expect(fallback[1].summary).toBe('Roomy padding · tight tracking · soft lift');
    expect(fallback[2].summary).toBe('Tighter spacing & scale for higher density');
    expect(fallback[0].cssOverrides.padding).toBe('12px');
    expect(fallback[0].cssOverrides.borderWidth).toBe('1px');
    expect(fallback[1].cssOverrides.letterSpacing).toBe('-0.02em');
    expect(fallback[2].cssOverrides.fontSize).toBeTruthy();

    const noNodeFallback = buildLocalStyleVariants('', null);
    expect(noNodeFallback).toHaveLength(3);
    expect(noNodeFallback[0].cssOverrides.padding).toBe('12px');
    expect(noNodeFallback[0].cssOverrides.borderRadius).toBe('10px');
    expect(noNodeFallback[2].cssOverrides.fontSize).toBe('14px');
  });

  it('clamps extreme node dimensions safely in fallback style variants', () => {
    const extreme = makeNode({ padding: '96px', fontSize: '10px', gap: '2px', borderRadius: '40px' });
    const variants = buildLocalStyleVariants('unrecognized vibe', extreme);

    expect(variants[0].cssOverrides.padding).toBe('28px');
    expect(variants[0].cssOverrides.borderRadius).toBe('16px');
    expect(variants[1].cssOverrides.padding).toBe('48px');
    expect(variants[2].cssOverrides.gap).toBe('6px');
    expect(variants[2].cssOverrides.fontSize).toBe('12px');
  });
});

describe('buildCopyRewrites', () => {
  it('returns default CTA trio for empty, whitespace, null, or undefined copy', () => {
    for (const input of ['', '   ', null, undefined]) {
      const rewrites = buildCopyRewrites(input);
      expect(rewrites.map((c) => c.tone)).toEqual(['Crisp', 'Action', 'Calm']);
      expect(rewrites.map((c) => c.text)).toEqual([
        'Get started',
        'Start free trial',
        'Explore features',
      ]);
    }
  });

  it('strips filler words, normalizes CTA phrases, and honors shorter prompt hint', () => {
    const verbose = buildCopyRewrites(
      'Please note that you can simply click here to learn more about our new features today!!',
      'shorter'
    );
    expect(verbose).toHaveLength(3);
    expect(verbose[0].text.toLowerCase()).not.toContain('simply');
    expect(verbose[0].text).not.toContain('!!');
    expect(verbose[2].rationale).toBe('Short scannable version');
    expect(verbose[2].text.split(' ').length).toBeLessThanOrEqual(4);
    expect(new Set(verbose.map((v) => v.text.toLowerCase())).size).toBe(3);
  });

  it('rewrites generic submit/learn more CTAs and guarantees 3 unique candidates', () => {
    const submit = buildCopyRewrites('submit');
    expect(submit[0].text).toBe('Save changes');
    expect(submit[1].text).toBe('Save changes now');
    expect(new Set(submit.map((v) => v.text.toLowerCase())).size).toBe(3);

    const actionShort = buildCopyRewrites('Launch project');
    expect(actionShort[1].text).toBe('Launch project now');

    const nonActionShort = buildCopyRewrites('Pricing plans');
    expect(nonActionShort[1].text).toBe('Try pricing plans');

    const longSentence = buildCopyRewrites(
      'This tool instantly optimizes your entire workflow with zero manual configuration!'
    );
    expect(longSentence[1].text).toContain('ready when you are');
    expect(longSentence[2].text.toLowerCase()).toContain('quickly');
    expect(new Set(longSentence.map((v) => v.text.toLowerCase())).size).toBe(3);
  });
});
