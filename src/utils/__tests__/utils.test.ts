import { describe, expect, it } from 'vitest';
import { mapCssToTailwind, computeStyleDeltas, extractComputedTailwind } from '../tailwindMapper';
import { compileAgentJson, buildFramerMotionHint, buildCssScrollHint, generateTailwindCssPatch } from '../jsonCompiler';
import { getContrastRatio } from '../contrast';
import { computeAnyToAnyRedlines } from '../geometry';
import { sampleSpringCurve } from '../spring';
import {
  DEFAULT_ANTI_SLOP_RULES,
  buildTrainedAiInstruction,
  generateLocalProposals,
} from '../antiSlop';
import type { ComputedBox, EditSession, PageSkeleton } from '../../types/editor';

const mockBox: ComputedBox = {
  rect: { top: 0, left: 0, width: 320, height: 180, right: 320, bottom: 180 },
  margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
  padding: { top: '24px', right: '24px', bottom: '24px', left: '24px' },
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'flex-start',
  alignItems: 'stretch',
  gap: '12px',
  backgroundColor: 'rgb(255, 255, 255)',
  color: 'rgb(15, 23, 42)',
  borderRadius: '8px',
  borderWidth: '1px',
  borderColor: 'rgb(226, 232, 240)',
  boxShadow: 'none',
  opacity: '1',
  fontSize: '16px',
  fontWeight: '400',
  lineHeight: '24px',
  letterSpacing: '0px',
  width: '320px',
  height: '180px',
  parentDisplay: 'grid',
  parentFlexDirection: 'row',
  siblingIndex: 1,
  siblingCount: 3,
};

describe('tailwindMapper', () => {
  it('maps pixel values to nearest Tailwind scale when snapToScale is true', () => {
    expect(mapCssToTailwind('gap', '16px', true)).toBe('gap-4');
    expect(mapCssToTailwind('borderRadius', '12px', true)).toBe('rounded-xl');
    expect(mapCssToTailwind('paddingLeft', '24px', true)).toBe('pl-6');
    expect(mapCssToTailwind('fontSize', '18px', true)).toBe('text-lg');
  });

  it('emits exact arbitrary values when snapToScale is false', () => {
    expect(mapCssToTailwind('width', '213px', false)).toBe('w-[213px]');
    expect(mapCssToTailwind('gap', '13px', false)).toBe('gap-[13px]');
    expect(mapCssToTailwind('borderRadius', '10px', false)).toBe('rounded-[10px]');
  });

  it('computes style deltas against baseline box', () => {
    const deltas = computeStyleDeltas(mockBox, { gap: '16px', borderRadius: '16px' }, true);
    expect(deltas).toEqual([
      { property: 'gap', before: '12px', after: '16px', tailwindSuggestion: 'gap-4' },
      { property: 'borderRadius', before: '8px', after: '16px', tailwindSuggestion: 'rounded-2xl' },
    ]);
  });

  it('extracts computed Tailwind classes from ComputedBox', () => {
    const tw = extractComputedTailwind(mockBox, true);
    expect(tw).toContain('flex');
    expect(tw).toContain('flex-col');
    expect(tw).toContain('gap-3');
    expect(tw).toContain('p-6');
    expect(tw).toContain('rounded-lg');
  });

  it('maps translateX, translateY, transform, and borderColor cleanly', () => {
    expect(mapCssToTailwind('translateX', '16px', true)).toBe('translate-x-4');
    expect(mapCssToTailwind('translateY', '-8px', true)).toBe('-translate-y-2');
    expect(mapCssToTailwind('transform', 'translate(16px, -8px)', true)).toBe('translate-x-4 -translate-y-2');
    expect(mapCssToTailwind('borderColor', 'rgb(226, 232, 240)', true)).toBe('border-slate-200');
    expect(mapCssToTailwind('backgroundColor', '#6366f1', true)).toBe('bg-indigo-500');
    expect(mapCssToTailwind('backgroundColor', '#6366f1', false)).toBe('bg-[#6366f1]');
    const deltas = computeStyleDeltas(mockBox, { borderColor: 'rgb(99, 102, 241)' }, true);
    expect(deltas).toEqual([
      {
        property: 'borderColor',
        before: 'rgb(226, 232, 240)',
        after: 'rgb(99, 102, 241)',
        tailwindSuggestion: 'border-indigo-500',
      },
    ]);
  });
});

describe('jsonCompiler', () => {
  const sampleEdit: EditSession = {
    id: 'session_1',
    vreId: 'vre-1',
    enabled: true,
    target: {
      component_name: 'PricingCard',
      source_file: 'src/components/PricingCard.tsx',
      source_line: 34,
      fallback_selector: 'main > section:nth-of-type(2) > div.grid > div:nth-child(2)',
      props_context: { tier: 'Pro', highlighted: true },
    },
    userIntentNote: 'Lift the Pro card slightly on hover.',
    styleDeltas: [
      { property: 'borderRadius', before: '8px', after: '16px', tailwindSuggestion: 'rounded-2xl' },
    ],
    layoutReorder: null,
    motionSpec: {
      trigger: 'onHover',
      duration_ms: 250,
      delay_ms: 0,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      keyframes: [
        { offset: 0, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1 },
        { offset: 1, translateX: 0, translateY: -6, scale: 1, rotate: 0, opacity: 1 },
      ],
      framer_motion_hint: '',
    },
    overrides: { borderRadius: '16px' },
    baselineBox: mockBox,
    updatedAt: 1700000000000,
  };

  it('compiles react-visual-intent/v1 manifest', () => {
    const manifest = compileAgentJson([sampleEdit], 'http://localhost:3000/dashboard', {
      width: 1440,
      height: 900,
    });
    expect(manifest.protocol).toBe('react-visual-intent/v1');
    expect(manifest.page_context.breakpoint).toBe('desktop');
    expect(manifest.edits).toHaveLength(1);
    expect(manifest.edits[0].id).toBe('edit_01');
    expect(manifest.edits[0].summary).toContain('<PricingCard />');
    expect(manifest.edits[0].target.current_tailwind).toContain('flex');
    expect(manifest.edits[0].motion_spec?.framer_motion_hint).toContain('whileHover={{ y: -6 }}');
  });

  it('builds Framer Motion hint for onMount', () => {
    const hint = buildFramerMotionHint({
      trigger: 'onMount',
      duration_ms: 350,
      delay_ms: 0,
      easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
      keyframes: [
        { offset: 0, translateX: 0, translateY: 12, scale: 1, rotate: 0, opacity: 0 },
        { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1 },
      ],
      framer_motion_hint: '',
    });
    expect(hint).toContain('initial={');
    expect(hint).toContain('animate={');
  });

  it('generates human-readable Tailwind/CSS patch', () => {
    const patch = generateTailwindCssPatch([sampleEdit]);
    expect(patch).toContain('<PricingCard />');
    expect(patch).toContain('rounded-2xl');
  });

  it('generates useScroll + useTransform and CSS scroll-timeline hints for onScroll', () => {
    const scrollMotion = {
      trigger: 'onScroll' as const,
      duration_ms: 450,
      delay_ms: 0,
      easing: 'linear',
      scrollConfig: { mode: 'view' as const, startOffset: 'start end', endOffset: 'end start', scrub: true },
      keyframes: [
        { offset: 0, translateX: 0, translateY: 40, scale: 0.95, rotate: 0, opacity: 0 },
        { offset: 1, translateX: 0, translateY: -40, scale: 1, rotate: 0, opacity: 1 },
      ],
      framer_motion_hint: '',
    };
    const fmHint = buildFramerMotionHint(scrollMotion);
    const cssHint = buildCssScrollHint(scrollMotion);
    expect(fmHint).toContain('useScroll');
    expect(fmHint).toContain('useTransform');
    expect(cssHint).toContain('animation-timeline: view()');
  });

  it('computes WCAG contrast ratio and includes comments in JSON manifest', () => {
    const res = getContrastRatio('#0f172a', '#ffffff');
    expect(res?.label).toBe('AAA');
    expect(res?.ratio).toBeGreaterThan(10);

    const withComment: EditSession = {
      ...sampleEdit,
      comments: [{ id: 'c1', text: 'Make this sticky on scroll', createdAt: 1700000000000 }],
    };
    const manifest = compileAgentJson([withComment], 'http://localhost:3000', { width: 1280, height: 800 });
    expect(manifest.edits[0].comments?.[0].text).toBe('Make this sticky on scroll');
  });

  it('applies breakpoint-aware Tailwind prefixes for tablet and mobile edits', () => {
    const tabletEdit: EditSession = { ...sampleEdit, viewportContext: 'tablet' };
    const mobileEdit: EditSession = { ...sampleEdit, viewportContext: 'mobile' };
    const tabletManifest = compileAgentJson([tabletEdit], 'http://localhost:3000', { width: 768, height: 900 });
    const mobileManifest = compileAgentJson([mobileEdit], 'http://localhost:3000', { width: 390, height: 844 });
    expect(tabletManifest.edits[0].viewport_context).toBe('tablet');
    expect(tabletManifest.edits[0].style_deltas[0].tailwind_suggestion).toBe('md:rounded-2xl');
    expect(mobileManifest.edits[0].viewport_context).toBe('mobile');
    expect(mobileManifest.edits[0].style_deltas[0].tailwind_suggestion).toBe('max-sm:rounded-2xl');
  });

  it('computes disjoint and nested any-to-any redlines', () => {
    const cardA = { top: 100, left: 40, right: 240, bottom: 300, width: 200, height: 200 };
    const cardB = { top: 100, left: 264, right: 464, bottom: 300, width: 200, height: 200 };
    const disjoint = computeAnyToAnyRedlines(cardA, cardB);
    expect(disjoint.some((s) => s.kind === 'gap' && s.distance === 24 && s.tailwindToken === 'gap-6')).toBe(true);
    expect(disjoint.some((s) => s.kind === 'align' && s.tailwindToken === 'aligned-top')).toBe(true);

    const innerBtn = { top: 124, left: 64, right: 164, bottom: 164, width: 100, height: 40 };
    const nested = computeAnyToAnyRedlines(cardA, innerBtn);
    expect(nested.every((s) => s.kind === 'inset' && s.distance > 0)).toBe(true);
    expect(nested.some((s) => s.distance === 24)).toBe(true);
  });

  it('samples spring ODE dynamically and emits Framer Motion spring hint', () => {
    const stiff = sampleSpringCurve(280, 24, 1);
    const bouncy = sampleSpringCurve(180, 8, 1);
    expect(stiff.durationMs).toBeGreaterThan(150);
    expect(bouncy.durationMs).toBeGreaterThan(stiff.durationMs);
    expect(bouncy.samples[bouncy.samples.length - 1].value).toBe(1);

    const springHint = buildFramerMotionHint({
      trigger: 'onHover',
      duration_ms: stiff.durationMs,
      delay_ms: 0,
      easing: 'linear',
      spring: { enabled: true, stiffness: 280, damping: 24, mass: 1 },
      pointerEffect: 'tilt-3d',
      keyframes: [
        { offset: 0, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1 },
        { offset: 1, translateX: 0, translateY: -6, scale: 1.02, rotate: 0, opacity: 1 },
      ],
      framer_motion_hint: '',
    });
    expect(springHint).toContain('type: "spring"');
    expect(springHint).toContain('stiffness: 280');
    expect(springHint).toContain('Pointer: tilt-3d');
  });

  it('builds trained AI taste instruction and generates remove-slop & relayout proposals', () => {
    const taste = {
      preset: 'linear-craft' as const,
      antiSlopRules: DEFAULT_ANTI_SLOP_RULES.slice(0, 2),
      customPrompt: 'Use 8px spacing grid and hairline borders.',
    };
    const instruction = buildTrainedAiInstruction(taste);
    expect(instruction).toContain('linear-craft');
    expect(instruction).toContain(DEFAULT_ANTI_SLOP_RULES[0]);
    expect(instruction).toContain('Use 8px spacing grid');

    const manifest = compileAgentJson([sampleEdit], 'http://localhost:3000', { width: 1280, height: 800 }, 'react-tailwind', instruction);
    expect(manifest.global_instruction).toContain('linear-craft');

    const skeleton: PageSkeleton = {
      url: 'http://localhost:3000',
      viewport: { width: 1280, height: 800 },
      h1BodyRatio: 1.8,
      overflowCount: 0,
      nodes: [
        {
          vreId: 'vre_sec_1',
          tag: 'section',
          componentName: 'HeroSection',
          rect: { top: 0, left: 0, width: 1280, height: 600 },
          display: 'grid',
          childCount: 4,
          fontSize: '18px',
        },
        {
          vreId: 'vre_card_1',
          tag: 'div',
          componentName: 'FeatureCard',
          rect: { top: 100, left: 40, width: 280, height: 220 },
          display: 'flex',
          childCount: 3,
          fontSize: '14px',
        },
      ],
    };

    const slopProposals = generateLocalProposals(skeleton, 'remove-slop', taste);
    expect(slopProposals.length).toBeGreaterThan(0);
    expect(slopProposals[0].livePreviewPatches.length).toBeGreaterThan(0);

    const relayoutProposals = generateLocalProposals(skeleton, 'relayout', taste);
    expect(relayoutProposals.length).toBeGreaterThan(0);
    expect(relayoutProposals[0].codeIntent).toContain('Design Taste & Anti-Slop Training Profile');
  });
});
