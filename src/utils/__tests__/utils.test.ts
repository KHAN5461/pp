import { describe, expect, it } from 'vitest';
import { mapCssToTailwind, computeStyleDeltas, extractComputedTailwind } from '../tailwindMapper';
import { compileAgentJson, buildFramerMotionHint, buildCssScrollHint, generateTailwindCssPatch } from '../jsonCompiler';
import { getContrastRatio } from '../contrast';
import { computeAnyToAnyRedlines } from '../geometry';
import { sampleSpringCurve } from '../spring';
import {
  DEFAULT_ANTI_SLOP_RULES,
  TASTE_PRESETS,
  buildSlopRemediationPatch,
  buildTrainedAiInstruction,
  computeCraftScore,
  detectSlopFromSnapshot,
  exportTasteAsCursorRules,
  generateLocalProposals,
} from '../antiSlop';
import {
  buildIdeOpenUrl,
  buildPrSummaryMarkdown,
} from '../ideLinks';
import {
  LENS_PILLARS,
  getDefaultActionForPillar,
  resolveLensPillar,
} from '../../content/lensRegistry';
import {
  buildBrandBaseline,
  diffSnapshotAgainstBaseline,
  extractHostname,
  getBrandBaselineStorageKey,
} from '../tokenMemory';
import {
  analyzeHeadingOutline,
  attachFlowStagesToTree,
  buildAiUxJsonPrompt,
  buildUxChecklistMarkdown,
  inferUserFlowSteps,
  summarizeInventoryConsistency,
} from '../uxTaxonomy';
import {
  INSPECTOR_MAX_WIDTH,
  INSPECTOR_MIN_WIDTH,
  clampInspectorWidth,
  computeTagPlacement,
} from '../hoverHighlight';
import {
  classifyPageUrl,
  classifyRuntimeError,
  formatRelativeAge,
  getPrimaryActionMeta,
  isScanForCurrentPage,
  resolvePopupStatus,
} from '../../popup/popupState';
import { computeScanDiff } from '../scanDiff';
import {
  buildBugFixAgentPrompt,
  computeDesignBugScore,
  detectComponentReuseInCode,
  promoteFindingToTasteRule,
  runDesignBugBot,
} from '../designBugBot';
import type { ComputedBox, DesignBugFinding, EditSession, PageSkeleton } from '../../types/editor';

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

import {
  CVD_SVG_MATRICES,
  THEME_REMIX_OPTIONS,
  VISION_FILTERS,
  buildAuditMarkdown,
  buildGrabbedComponentSpec,
  buildLayoutCssPatch,
  compileLiveOverridesCss,
  generateIdeatedLayouts,
  generateMotionChoreography,
  hexToHslString,
  isLightColorHex,
  synthesizeCssVariables,
  synthesizeDesignMd,
} from '../visualAnalyzer';
import {
  buildLayoutBadgeText,
  computeSiblingGuidesFromRects,
  createUndoStack,
  pushUndoState,
  stepRedo,
  stepUndo,
} from '../domHelpers';
import type { FiberNodeInfo, VisualScanSnapshot } from '../../types/editor';

describe('visualAnalyzer', () => {
  const sampleSnapshot: VisualScanSnapshot = {
    url: 'http://localhost:3000/',
    title: 'Acme Studio Target',
    frameworkHint: 'React',
    viewport: { width: 1440, height: 900 },
    h1BodyRatio: 2.57,
    overflowCount: 0,
    componentsCount: 6,
    contrastPassCount: 14,
    contrastTotalCount: 15,
    palette: [
      { hex: '#0e0f12', rgb: 'rgb(14, 15, 18)', role: 'Canvas', usageCount: 22 },
      { hex: '#2563eb', rgb: 'rgb(37, 99, 235)', role: 'Primary Accent', usageCount: 4 },
    ],
    typography: [
      { role: 'Display H1', fontFamily: 'Plus Jakarta Sans', fontSize: '36px', fontWeight: '700', lineHeight: '40px' },
      { role: 'Body Copy', fontFamily: 'Plus Jakarta Sans', fontSize: '14px', fontWeight: '400', lineHeight: '22px' },
    ],
    spacingScale: ['8px', '16px', '24px'],
    radiiScale: ['8px', '12px'],
    assets: { svgCount: 5, imgCount: 1, fonts: ['Plus Jakarta Sans'] },
    extractedAssets: [
      {
        id: 'svg-1',
        vreId: 'vre-1',
        kind: 'svg',
        label: 'Grid Diagram',
        width: 240,
        height: 120,
        content: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"></svg>',
      },
    ],
    headingOutline: [
      { level: 1, text: 'Acme Studio Target', fontSize: '36px', vreId: 'vre-1' },
      { level: 2, text: 'Telemetry', fontSize: '20px', vreId: 'vre-2' },
    ],
    regions: [
      {
        vreId: 'vre-1',
        componentName: 'HeroBanner',
        tag: 'section',
        role: 'hero',
        rect: { top: 80, left: 40, width: 1100, height: 260, right: 1140, bottom: 340 },
      },
      {
        vreId: 'vre-2',
        componentName: 'MetricCard',
        tag: 'div',
        role: 'metric',
        rect: { top: 380, left: 40, width: 340, height: 110, right: 380, bottom: 490 },
      },
      {
        vreId: 'vre-3',
        componentName: 'PlanCard',
        tag: 'article',
        role: 'card',
        rect: { top: 540, left: 40, width: 520, height: 320, right: 560, bottom: 860 },
      },
      {
        vreId: 'vre-4',
        componentName: 'PrimaryButton',
        tag: 'button',
        role: 'cta',
        rect: { top: 260, left: 72, width: 180, height: 42, right: 252, bottom: 302 },
      },
    ],
    auditIssues: [
      {
        id: 'audit-contrast-1',
        severity: 'high',
        category: 'contrast',
        title: 'Low text contrast (3.2:1 vs 4.5:1 AA)',
        detail: 'Muted caption text falls below AA.',
        vreId: 'vre-2',
        componentName: 'MetricCard',
        quickFix: { color: '#f4f4f5' },
      },
    ],
    scannedAt: 1700000000000,
  };

  it('synthesizes grounded DESIGN.md and :root CSS variables', () => {
    const md = synthesizeDesignMd(sampleSnapshot, [{ name: '--accent', value: '#2563eb', category: 'color' }]);
    expect(md).toContain('# DESIGN.md — Acme Studio Target');
    expect(md).toContain('#0e0f12');
    expect(md).toContain('2.57×');
    expect(md).toContain('<HeroBanner />');
    expect(md).toContain('--accent');
    expect(md).toContain('Stack Detected');

    const vars = synthesizeCssVariables(sampleSnapshot, [{ name: '--accent', value: '#2563eb', category: 'color' }]);
    expect(vars).toContain(':root {');
    expect(vars).toContain('--color-canvas: #0e0f12;');
    expect(vars).toContain('--font-display: "Plus Jakarta Sans"');
    expect(hexToHslString('#2563eb')).toMatch(/^hsl\(\d+ \d+% \d+%\)$/);
  });

  it('builds TSX, Clean HTML, CSS styles, and AI prompt when grabbing a component', () => {
    const node: FiberNodeInfo = {
      vreId: 'vre-3',
      componentName: 'PlanCard',
      sourceLocation: { fileName: '/app/src/web/DemoSandbox.tsx', lineNumber: 45 },
      fallbackSelector: 'article.plan',
      propsSnapshot: {
        name: 'Studio Pro',
        highlighted: true,
        __cleanHtml: '<article class="plan">Studio Pro</article>',
        __effectiveBg: '#18181b',
      },
      textContent: 'Studio Pro',
      computedBox: mockBox,
      hierarchy: [],
      siblingGuides: [],
    };
    const spec = buildGrabbedComponentSpec(node);
    expect(spec.componentName).toBe('PlanCard');
    expect(spec.sourceLabel).toBe('web/DemoSandbox.tsx:45');
    expect(spec.jsxSnippet).toContain('<PlanCard name={"Studio Pro"} highlighted={true}');
    expect(spec.htmlSnippet).toBe('<article class="plan">Studio Pro</article>');
    expect(spec.cssSnippet).toContain('.plancard {');
    expect(spec.aiPrompt).toContain('<PlanCard />');
  });

  it('generates grounded AI Layout concepts, Motion Flow sequence with CSS hints, global Theme Remix, Vision filters, and Audit Markdown', () => {
    const layouts = generateIdeatedLayouts(sampleSnapshot);
    expect(layouts).toHaveLength(3);
    expect(layouts[0].livePreviewPatches.length).toBeGreaterThan(0);

    const motions = generateMotionChoreography(sampleSnapshot);
    expect(motions.map((m) => m.roleLabel)).toEqual([
      'Hero Entrance',
      'Telemetry Pulse',
      'Card Tactile Lift',
      'Primary CTA Feedback',
    ]);
    expect(motions[0].cssHint).toContain('@keyframes heroEnter');

    const paperPatches = THEME_REMIX_OPTIONS[1].buildPatches(sampleSnapshot);
    expect(paperPatches.length).toBeGreaterThanOrEqual(4);
    expect(THEME_REMIX_OPTIONS[1].globalCss).toContain('#faf9f6');
    expect(VISION_FILTERS.some((v) => v.id === 'grayscale' && v.bodyFilterCss.includes('grayscale(100%)'))).toBe(true);

    const report = buildAuditMarkdown(sampleSnapshot);
    expect(report).toContain('# Morph Visual Page Audit');
    expect(report).toContain('<MetricCard />');
  });

  it('adapts layout patches to light vs dark canvas luminance and compiles CSS diffs cleanly', () => {
    expect(isLightColorHex('#faf9f6')).toBe(true);
    expect(isLightColorHex('#0e0f12')).toBe(false);

    const lightSnapshot: VisualScanSnapshot = {
      ...sampleSnapshot,
      palette: [{ hex: '#faf9f6', rgb: 'rgb(250, 249, 246)', role: 'Canvas', usageCount: 20 }],
    };
    const lightLayouts = generateIdeatedLayouts(lightSnapshot);
    expect(lightLayouts[0].livePreviewPatches[0].styles.backgroundColor).toContain('239, 246, 255');

    const layoutCss = buildLayoutCssPatch(lightLayouts[0]);
    expect(layoutCss).toContain('Spotlight Bento Elevation');
    expect(layoutCss).toContain('border-radius: 14px;');

    const mergedDiff = compileLiveOverridesCss(
      [
        { vreId: 'vre-2', styles: { borderRadius: '8px', padding: '12px' } },
        { vreId: 'vre-2', styles: { borderRadius: '14px' } },
      ],
      'body { color: #18181b; }'
    );
    expect(mergedDiff).toContain('border-radius: 14px;');
    expect(mergedDiff).toContain('padding: 12px;');
    expect(mergedDiff).not.toContain('border-radius: 8px;');
    expect(mergedDiff).toContain('/* Global Remix Rules */');
  });

  it('provides clinical SVG feColorMatrix CVD filters, sibling redlines, layout badges, and undo/redo', () => {
    expect(VISION_FILTERS.map((v) => v.id)).toEqual([
      'none',
      'grayscale',
      'deuteranopia',
      'protanopia',
      'tritanopia',
    ]);
    expect(VISION_FILTERS.find((v) => v.id === 'tritanopia')?.bodyFilterCss).toContain('url(#morph-cvd-tritanopia)');
    expect(CVD_SVG_MATRICES.protanopia.split(/\s+/)).toHaveLength(20);
    expect(CVD_SVG_MATRICES.deuteranopia.split(/\s+/)).toHaveLength(20);
    expect(CVD_SVG_MATRICES.tritanopia.split(/\s+/)).toHaveLength(20);

    const guides = computeSiblingGuidesFromRects(
      { top: 100, left: 200, right: 320, bottom: 180, width: 120, height: 80 },
      [
        { top: 100, left: 40, right: 176, bottom: 180, width: 136, height: 80 },
        { top: 204, left: 200, right: 320, bottom: 284, width: 120, height: 80 },
      ]
    );
    expect(guides).toHaveLength(2);
    expect(guides.some((g) => g.direction === 'left' && g.distance === 24)).toBe(true);
    expect(guides.some((g) => g.direction === 'bottom' && g.distance === 24)).toBe(true);

    expect(buildLayoutBadgeText(mockBox)).toBe('flex col · gap 12px');
    expect(buildLayoutBadgeText({ ...mockBox, display: 'grid', gap: '24px' })).toBe('grid · gap 24px');
    expect(buildLayoutBadgeText({ ...mockBox, display: 'block' })).toBeNull();

    const s0 = createUndoStack<string[]>(['a']);
    const s1 = pushUndoState(s0, ['a', 'b']);
    const s2 = pushUndoState(s1, ['a', 'b', 'c']);
    expect(s2.present).toEqual(['a', 'b', 'c']);
    const u1 = stepUndo(s2);
    expect(u1.present).toEqual(['a', 'b']);
    const r1 = stepRedo(u1);
    expect(r1.present).toEqual(['a', 'b', 'c']);
  });
});

import { DEFAULT_BRAND_BASELINE, analyzeTokenDrift, parseBrandTokensInput } from '../tokenDrift';
import { buildZipBytes, crc32 } from '../zipPackager';

describe('tokenDrift & zipPackager', () => {
  it('parses CSS/Markdown brand token baselines and flags off-token colors and radii', () => {
    const baseline = parseBrandTokensInput(DEFAULT_BRAND_BASELINE);
    expect(baseline.colors).toContain('#2563eb');
    expect(baseline.radii).toEqual([6, 12, 16]);

    const driftedSnapshot: VisualScanSnapshot = {
      url: 'http://localhost:3000/',
      title: 'Drift Check',
      frameworkHint: 'React',
      viewport: { width: 1440, height: 900 },
      h1BodyRatio: 2.2,
      overflowCount: 0,
      componentsCount: 3,
      contrastPassCount: 5,
      contrastTotalCount: 5,
      palette: [
        { hex: '#0e0f12', rgb: 'rgb(14, 15, 18)', role: 'Canvas', usageCount: 10 },
        { hex: '#f97316', rgb: 'rgb(249, 115, 22)', role: 'Primary Accent', usageCount: 3 },
      ],
      typography: [],
      spacingScale: ['8px'],
      radiiScale: ['10px', '12px'],
      assets: { svgCount: 0, imgCount: 0, fonts: [] },
      extractedAssets: [],
      headingOutline: [],
      regions: [
        {
          vreId: 'vre-card-1',
          componentName: 'FeatureCard',
          tag: 'article',
          role: 'card',
          borderRadius: '10px',
          rect: { top: 0, left: 0, width: 320, height: 180, right: 320, bottom: 180 },
        },
      ],
      auditIssues: [],
      scannedAt: 1700000000000,
    };

    const findings = analyzeTokenDrift(driftedSnapshot, baseline);
    expect(findings.some((f) => f.kind === 'color' && f.foundValue === '#f97316')).toBe(true);
    const radiusFinding = findings.find((f) => f.kind === 'radius' && f.foundValue === '10px');
    expect(radiusFinding).toBeDefined();
    expect(radiusFinding?.nearestToken).toBe('12px');
    expect(radiusFinding?.quickFix).toEqual({ borderRadius: '12px' });
  });

  it('builds valid ZIP archive bytes with CRC32, local file headers, and EOCD signature', () => {
    const helloCrc = crc32(new TextEncoder().encode('hello'));
    expect(helloCrc).toBe(0x3610a686);

    const zipBytes = buildZipBytes([
      { name: 'DESIGN.md', content: '# DESIGN.md\nTokens' },
      { name: 'assets/icon.svg', content: '<svg></svg>' },
    ]);

    const view = new DataView(zipBytes.buffer, zipBytes.byteOffset, zipBytes.byteLength);
    // Local file header signature PK\x03\x04
    expect(view.getUint32(0, true)).toBe(0x04034b50);
    // EOCD signature PK\x05\x06 at tail (22 bytes)
    expect(view.getUint32(zipBytes.length - 22, true)).toBe(0x06054b50);
    expect(view.getUint16(zipBytes.length - 12, true)).toBe(2);

    const ascii = new TextDecoder().decode(zipBytes);
    expect(ascii).toContain('DESIGN.md');
    expect(ascii).toContain('assets/icon.svg');
    expect(ascii).toContain('<svg></svg>');
  });
});

import {
  buildOverrideRulesFromSessions,
  buildStudioCommentsMarkdown,
  compileResponsiveSummary,
  convertOverridesToEditSessions,
  upsertSessionStyle,
} from '../studioBridge';

describe('studioBridge', () => {
  const sampleNode: FiberNodeInfo = {
    vreId: 'vre-hero-1',
    componentName: 'HeroCard',
    sourceLocation: { fileName: 'src/HeroCard.tsx', lineNumber: 12 },
    fallbackSelector: 'section > div.hero',
    propsSnapshot: { variant: 'elevated' },
    textContent: 'Ship faster',
    computedBox: mockBox,
    hierarchy: [],
    siblingGuides: [],
  };

  it('converts Lens live override rules into full EditSessions and preserves deltas across Studio switches', () => {
    const sessions = convertOverridesToEditSessions(
      [{ vreId: 'vre-hero-1', styles: { borderRadius: '16px', gap: '24px' } }],
      (id) => (id === 'vre-hero-1' ? sampleNode : null),
      [],
      'tablet',
      true
    );
    expect(sessions).toHaveLength(1);
    expect(sessions[0].target.component_name).toBe('HeroCard');
    expect(sessions[0].viewportContext).toBe('tablet');
    expect(sessions[0].styleDeltas.some((d) => d.tailwindSuggestion === 'rounded-2xl')).toBe(true);

    const updated = upsertSessionStyle(sessions, sampleNode, 'paddingTop', '32px', 'mobile', true);
    expect(updated[0].overrides.paddingTop).toBe('32px');

    const rules = buildOverrideRulesFromSessions(updated);
    expect(rules[0].styles.borderRadius).toBe('16px');
    expect(rules[0].styles.paddingTop).toBe('32px');

    const summary = compileResponsiveSummary(updated);
    expect(summary.mobile).toBe(1);
    expect(summary.tailwindClasses.some((c) => c.startsWith('max-sm:'))).toBe(true);
  });

  it('formats pinned Studio comments and intent notes cleanly into Markdown', () => {
    const sessions = convertOverridesToEditSessions(
      [{ vreId: 'vre-hero-1', styles: { borderRadius: '16px' } }],
      () => sampleNode,
      [],
      'full',
      true
    );
    sessions[0].userIntentNote = 'Keep subtle hairline border';
    sessions[0].comments = [{ id: 'c1', text: 'Increase contrast on subtitle', category: 'Polish', pinNumber: 1, createdAt: 1700000000000 }];

    const md = buildStudioCommentsMarkdown(sessions, 'http://localhost:3000/');
    expect(md).toContain('# Morph Review & Annotation Bundle');
    expect(md).toContain('<HeroCard />');
    expect(md).toContain('#1 [Polish]');
    expect(md).toContain('Keep subtle hairline border');
  });
});

import {
  SCAN_DURATION_MS,
  SCAN_STAGES,
  getRevealedRegionCount,
  getScanProgress,
  getScanStageIndex,
} from '../scanTiming';

import { buildPlaywrightSpec } from '../playwrightExporter';
import { areOverrideRulesEqual } from '../overrideDiff';
import { buildAgentPrompt, frameworkLabel } from '../promptBuilder';
import { computeScanScore, type DeepScanReport } from '../deepScan';

describe('deepScan scoring', () => {
  const cleanDeep: DeepScanReport = {
    domNodeCount: 120,
    fonts: { loaded: ['Inter'], loading: 0, failed: 0 },
    images: { total: 4, broken: 0, missingAlt: 0, unsized: 0 },
    links: { total: 8, deadHash: 0 },
    duplicateIds: [],
    seo: {
      lang: 'en',
      title: 'Morph Test',
      titleLength: 10,
      hasDescription: true,
      hasCanonical: true,
      hasOgTitle: true,
      hasOgImage: true,
    },
    vitals: { ttfbMs: 40, fcpMs: 180, lcpMs: 320, resourceCount: 12, jsKb: 140, cssKb: 22 },
  };

  it('scores a clean page at 100 and penalizes real contrast, overflow, and media issues', () => {
    const perfect = computeScanScore(
      { contrastPassCount: 10, contrastTotalCount: 10, overflowCount: 0, auditIssues: [] },
      cleanDeep
    );
    expect(perfect).toBe(100);

    const degraded = computeScanScore(
      { contrastPassCount: 5, contrastTotalCount: 10, overflowCount: 2, auditIssues: [] },
      {
        ...cleanDeep,
        images: { total: 4, broken: 1, missingAlt: 2, unsized: 1 },
        links: { total: 8, deadHash: 2 },
        duplicateIds: ['dup-id'],
        seo: { ...cleanDeep.seo, lang: null, hasDescription: false },
      }
    );
    expect(degraded).toBeLessThan(70);
    expect(degraded).toBeGreaterThanOrEqual(0);
  });
});

describe('overrideDiff & promptBuilder', () => {
  it('compares override rule lists structurally without JSON.stringify', () => {
    const a = [{ vreId: 'vre-1', styles: { color: '#fff', padding: '16px' } }];
    const b = [{ vreId: 'vre-1', styles: { padding: '16px', color: '#fff' } }];
    const c = [{ vreId: 'vre-1', styles: { color: '#000', padding: '16px' } }];
    expect(areOverrideRulesEqual(a, b)).toBe(true);
    expect(areOverrideRulesEqual(a, c)).toBe(false);
    expect(areOverrideRulesEqual(a, [])).toBe(false);
  });

  it('builds a direct-paste markdown prompt with framework context and fenced JSON', () => {
    const manifest = compileAgentJson([], 'http://localhost:3000/', { width: 1280, height: 800 });
    const prompt = buildAgentPrompt(manifest, 'nextjs');
    expect(frameworkLabel('nextjs')).toBe('Next.js');
    expect(prompt).toContain('**Next.js**');
    expect(prompt).toContain('```json');
    expect(prompt).toContain('react-visual-intent/v1');
  });
});

describe('playwrightExporter', () => {
  const localEdit: EditSession = {
    id: 'pw_1',
    vreId: 'vre-1',
    enabled: true,
    target: {
      component_name: 'PricingCard',
      source_file: 'src/components/PricingCard.tsx',
      source_line: 34,
      fallback_selector: 'main > section:nth-of-type(2) > div',
      props_context: { tier: 'Pro' },
    },
    userIntentNote: '',
    styleDeltas: [],
    layoutReorder: null,
    motionSpec: null,
    overrides: {},
    baselineBox: {
      rect: { top: 0, left: 0, width: 320, height: 240, right: 320, bottom: 240 },
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      padding: { top: '24px', right: '24px', bottom: '24px', left: '24px' },
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-start',
      alignItems: 'stretch',
      gap: '16px',
      backgroundColor: 'rgb(255, 255, 255)',
      color: 'rgb(15, 23, 42)',
      borderRadius: '16px',
      borderWidth: '1px',
      borderColor: 'rgb(226, 232, 240)',
      boxShadow: 'none',
      opacity: '1',
      fontSize: '16px',
      fontWeight: '400',
      lineHeight: '24px',
      letterSpacing: '0px',
      width: '320px',
      height: '240px',
      parentDisplay: 'grid',
      parentFlexDirection: 'row',
      siblingIndex: 0,
      siblingCount: 3,
    },
    updatedAt: 1700000000000,
  };

  it('generates runnable responsive overflow and selector assertions', () => {
    const spec = buildPlaywrightSpec('http://localhost:3000/pricing', [localEdit]);
    expect(spec).toContain("import { test, expect } from '@playwright/test'");
    expect(spec).toContain('width: 390, height: 844');
    expect(spec).toContain('width: 1280, height: 800');
    expect(spec).toContain('zero horizontal overflow');
    expect(spec).toContain('<PricingCard /> should remain rendered');
    expect(spec).toContain(localEdit.target.fallback_selector);
  });

  it('omits edited selector test block when there are no active edits', () => {
    const spec = buildPlaywrightSpec('http://localhost:3000/', []);
    expect(spec).toContain('primary heading is visible above the fold');
    expect(spec).not.toContain('edited component targets stay visible');
  });
});

describe('scanTiming', () => {
  it('syncs progress percentage monotonically across the 2.0s scan sweep cycle', () => {
    expect(SCAN_DURATION_MS).toBe(2000);
    expect(SCAN_STAGES).toHaveLength(3);
    expect(getScanProgress(-100)).toBe(0);
    expect(getScanProgress(0)).toBe(0);
    expect(getScanProgress(1000)).toBe(50);
    expect(getScanProgress(2500)).toBe(100);
  });

  it('transitions scan stages and reveals landmarks smoothly before completion', () => {
    expect(getScanStageIndex(0)).toBe(0);
    expect(getScanStageIndex(700)).toBe(1);
    expect(getScanStageIndex(1400)).toBe(2);

    expect(getRevealedRegionCount(0, 12)).toBe(0);
    expect(getRevealedRegionCount(400, 12)).toBeGreaterThan(0);
    expect(getRevealedRegionCount(400, 12)).toBeLessThan(12);
    expect(getRevealedRegionCount(1900, 12)).toBe(12);
    expect(getRevealedRegionCount(1000, 0)).toBe(0);
  });
});

describe('ideLinks and PR summary', () => {
  it('builds vscode:// and cursor:// deep links from source files', () => {
    expect(buildIdeOpenUrl('/Users/dev/app/src/Hero.tsx', 42, 'vscode')).toBe(
      'vscode://file/Users/dev/app/src/Hero.tsx:42'
    );
    expect(buildIdeOpenUrl('src/components/Card.tsx', 18, 'cursor', '/repo/web/')).toBe(
      'cursor://file/repo/web/src/components/Card.tsx:18'
    );
    expect(buildIdeOpenUrl('C:\\work\\app\\Hero.tsx', 7, 'vscode')).toBe(
      'vscode://file/C:/work/app/Hero.tsx:7'
    );
    expect(buildIdeOpenUrl('   ', 12, 'vscode')).toBeNull();
  });

  it('normalizes per-domain brand baseline storage keys', () => {
    expect(getBrandBaselineStorageKey('Example.COM')).toBe(
      'morph_brand_baseline:example.com'
    );
    expect(getBrandBaselineStorageKey('')).toBe('morph_brand_baseline:default');
  });

  it('formats a compact PR summary markdown card with components and deltas', () => {
    const sampleEdit: EditSession = {
      id: 'ed_pr',
      vreId: 'vre-1',
      target: {
        component_name: 'HeroBanner',
        source_file: 'src/HeroBanner.tsx',
        source_line: 24,
        fallback_selector: 'section.hero',
        props_context: {},
      },
      baselineBox: mockBox,
      overrides: { gap: '24px' },
      styleDeltas: [{ property: 'gap', before: '12px', after: '24px', tailwindSuggestion: 'gap-6' }],
      textDelta: null,
      layoutReorder: null,
      comments: [],
      motionSpec: null,
      userIntentNote: 'Give the hero more breathing room',
      applyScope: 'single',
      enabled: true,
      updatedAt: Date.now(),
    };
    const md = buildPrSummaryMarkdown({
      pageUrl: 'http://localhost:3000/',
      edits: [sampleEdit],
      scoreBefore: 78,
      scoreAfter: 92,
    });
    expect(md).toContain('## Visual Update Summary (Morph)');
    expect(md).toContain('78/100 → **92/100** (+14)');
    expect(md).toContain('<HeroBanner />');
    expect(md).toContain('gap-6');
    expect(md).toContain('Give the hero more breathing room');

    const emptyMd = buildPrSummaryMarkdown({ pageUrl: 'http://localhost:3000/', edits: [] });
    expect(emptyMd).toContain('No live style edits recorded in this session.');
  });
});

describe('lensRegistry', () => {
  it('collapses all 7 quick actions into 4 clear intent pillars', () => {
    expect(LENS_PILLARS.map((p) => p.id)).toEqual(['inspect', 'system', 'audit', 'remix']);
    expect(resolveLensPillar('grab-component')).toBe('inspect');
    expect(resolveLensPillar('design-md')).toBe('system');
    expect(resolveLensPillar('assets')).toBe('system');
    expect(resolveLensPillar('page-audit')).toBe('audit');
    expect(resolveLensPillar('ai-layout')).toBe('remix');
    expect(resolveLensPillar('theme-remix')).toBe('remix');
    expect(resolveLensPillar('motion-flow')).toBe('remix');
    expect(getDefaultActionForPillar('inspect')).toBe('grab-component');
    expect(getDefaultActionForPillar('system')).toBe('design-md');
    expect(getDefaultActionForPillar('audit')).toBe('page-audit');
    expect(getDefaultActionForPillar('remix')).toBe('ai-layout');
  });
});

describe('tokenMemory', () => {
  const baseSnapshot: VisualScanSnapshot = {
    url: 'https://app.example.com/pricing',
    title: 'Pricing',
    viewport: { width: 1440, height: 900 },
    h1BodyRatio: 2.5,
    overflowCount: 0,
    componentsCount: 8,
    contrastPassCount: 8,
    contrastTotalCount: 8,
    palette: [
      { hex: '#6366F1', rgb: 'rgb(99, 102, 241)', role: 'accent', usageCount: 4 },
      { hex: '#0F172A', rgb: 'rgb(15, 23, 42)', role: 'surface', usageCount: 6 },
    ],
    typography: [
      { role: 'h1', fontFamily: '"Plus Jakarta Sans", sans-serif', fontSize: '40px', fontWeight: '700', lineHeight: '1.1' },
    ],
    spacingScale: ['8px', '16px', '24px'],
    radiiScale: ['8px', '12px'],
    assets: { svgCount: 1, imgCount: 0, fonts: ['Plus Jakarta Sans'] },
    regions: [],
    auditIssues: [],
    scannedAt: 1000,
  };

  it('extracts hostnames and builds normalized brand baselines', () => {
    expect(extractHostname('https://app.example.com/pricing')).toBe('app.example.com');
    const baseline = buildBrandBaseline(baseSnapshot);
    expect(baseline.hostname).toBe('app.example.com');
    expect(baseline.colors).toEqual(['#0f172a', '#6366f1']);
    expect(baseline.fonts).toEqual(['Plus Jakarta Sans']);
    expect(baseline.radii).toEqual(['12px', '8px']);
  });

  it('detects zero drift for matching snapshots and flags new colors, fonts, and radii', () => {
    const baseline = buildBrandBaseline(baseSnapshot);
    const clean = diffSnapshotAgainstBaseline(baseSnapshot, baseline);
    expect(clean.hasDrift).toBe(false);
    expect(clean.driftCount).toBe(0);
    expect(clean.summary).toBe('Matches saved brand baseline');

    const driftedSnap: VisualScanSnapshot = {
      ...baseSnapshot,
      palette: [
        ...baseSnapshot.palette,
        { hex: '#F43F5E', rgb: 'rgb(244, 63, 94)', role: 'accent', usageCount: 1 },
      ],
      radiiScale: ['8px', '12px', '999px'],
      assets: { svgCount: 1, imgCount: 0, fonts: ['Plus Jakarta Sans', 'Comic Neue'] },
    };
    const drift = diffSnapshotAgainstBaseline(driftedSnap, baseline);
    expect(drift.hasDrift).toBe(true);
    expect(drift.newColors).toEqual(['#f43f5e']);
    expect(drift.newFonts).toEqual(['Comic Neue']);
    expect(drift.newRadii).toEqual(['999px']);
    expect(drift.driftCount).toBe(3);
    expect(drift.summary).toBe('1 new color · 1 new font · 1 new radius');
  });
});

describe('antiSlop taste & remediation', () => {
  const taste = {
    preset: 'stripe-crisp' as const,
    antiSlopRules: DEFAULT_ANTI_SLOP_RULES.slice(0, 4),
    customPrompt: 'Prefer crisp neutral cards with subtle hairlines.',
  };

  it('exposes 6 curated taste presets including stripe-crisp and bento-minimal', () => {
    const ids = TASTE_PRESETS.map((p) => p.id);
    expect(ids).toContain('linear-craft');
    expect(ids).toContain('vercel-mono');
    expect(ids).toContain('editorial-swiss');
    expect(ids).toContain('stripe-crisp');
    expect(ids).toContain('bento-minimal');
    expect(ids).toContain('custom');
    expect(ids).toHaveLength(6);
  });

  it('detects weak hierarchy, overflow, oversized radii, noisy palette, and font sprawl', () => {
    const slopSnap = {
      h1BodyRatio: 1.4,
      overflowCount: 2,
      radiiScale: ['8px', '28px', '32px'],
      palette: [
        { hex: '#a855f7', rgb: 'rgb(168, 85, 247)', role: 'accent' as const, usageCount: 3 },
        { hex: '#ec4899', rgb: 'rgb(236, 72, 153)', role: 'accent' as const, usageCount: 2 },
        { hex: '#6366f1', rgb: 'rgb(99, 102, 241)', role: 'accent' as const, usageCount: 2 },
        { hex: '#0ea5e9', rgb: 'rgb(14, 165, 233)', role: 'accent' as const, usageCount: 2 },
        { hex: '#10b981', rgb: 'rgb(16, 185, 129)', role: 'accent' as const, usageCount: 1 },
        { hex: '#0f172a', rgb: 'rgb(15, 23, 42)', role: 'surface' as const, usageCount: 6 },
      ],
      regions: [
        {
          vreId: 'vre-hero',
          componentName: 'HeroTitle',
          tag: 'h1',
          role: 'hero' as const,
          rect: { top: 0, left: 0, width: 600, height: 60, right: 600, bottom: 60 },
        },
        {
          vreId: 'vre-card',
          componentName: 'FeatureCard',
          tag: 'article',
          role: 'card' as const,
          rect: { top: 100, left: 0, width: 320, height: 220, right: 320, bottom: 320 },
        },
      ],
      assets: {
        svgCount: 2,
        imgCount: 1,
        fonts: ['Inter', 'Poppins', 'Space Grotesk', 'Playfair Display'],
      },
    };

    const issues = detectSlopFromSnapshot(slopSnap, taste);
    const ids = issues.map((i) => i.id);
    expect(ids).toContain('snap-weak-hierarchy');
    expect(ids).toContain('snap-overflow');
    expect(ids).toContain('snap-radius-drift');
    expect(ids).toContain('snap-palette-noise');
    expect(ids).toContain('snap-font-sprawl');

    const patches = buildSlopRemediationPatch(issues);
    expect(patches).toEqual([
      { vreId: 'vre-hero', styles: { letterSpacing: '-0.02em', lineHeight: '1.12' } },
      { vreId: 'vre-card', styles: { borderRadius: '10px' } },
    ]);
  });

  it('merges multiple slop quickFixes targeting the same vreId', () => {
    const merged = buildSlopRemediationPatch([
      {
        id: 'a',
        category: 'heavy-glow',
        severity: 'high',
        label: 'Neon glow',
        detail: 'Remove glow',
        vreId: 'vre-1',
        quickFix: { boxShadow: 'none' },
      },
      {
        id: 'b',
        category: 'radius-drift',
        severity: 'medium',
        label: 'Huge radius',
        detail: 'Tighten radius',
        vreId: 'vre-1',
        quickFix: { borderRadius: '10px' },
      },
    ]);
    expect(merged).toEqual([{ vreId: 'vre-1', styles: { boxShadow: 'none', borderRadius: '10px' } }]);
  });

  it('penalizes craft score for detected slop issues and exports .cursorrules', () => {
    const skel: PageSkeleton = {
      url: 'https://example.com',
      viewport: { width: 1280, height: 800 },
      h1BodyRatio: 2.4,
      overflowCount: 0,
      nodes: [],
    };
    const cleanScore = computeCraftScore(skel, taste, []);
    const slopIssues = [
      {
        id: 's1',
        category: 'heavy-glow' as const,
        severity: 'high' as const,
        label: 'Heavy neon glow',
        detail: 'Too glowing',
      },
      {
        id: 's2',
        category: 'radius-drift' as const,
        severity: 'medium' as const,
        label: 'Huge card radius',
        detail: 'Too round',
      },
    ];
    const slopScore = computeCraftScore(skel, taste, slopIssues);
    expect(slopScore.score).toBeLessThan(cleanScore.score);

    const rules = exportTasteAsCursorRules(taste, slopIssues);
    expect(rules).toContain('# Morph Design Taste Rules (.cursorrules)');
    expect(rules).toContain('stripe-crisp');
    expect(rules).toContain('Heavy neon glow');
  });
});

describe('uxTaxonomy', () => {
  it('flags compact button targets and radius drift with quickFix patches', () => {
    const result = summarizeInventoryConsistency('buttons', [
      {
        vreId: 'b1',
        category: 'buttons',
        subtype: 'button',
        label: 'Primary',
        tag: 'button',
        width: 120,
        height: 40,
        borderRadius: '8px',
        hasAccessibleName: true,
      },
      {
        vreId: 'b2',
        category: 'buttons',
        subtype: 'button',
        label: 'Secondary',
        tag: 'button',
        width: 110,
        height: 40,
        borderRadius: '8px',
        hasAccessibleName: true,
      },
      {
        vreId: 'b3',
        category: 'buttons',
        subtype: 'button',
        label: 'Tiny Icon',
        tag: 'button',
        width: 24,
        height: 24,
        borderRadius: '4px',
        hasAccessibleName: true,
      },
      {
        vreId: 'b4',
        category: 'buttons',
        subtype: 'button',
        label: 'Pill CTA',
        tag: 'button',
        width: 130,
        height: 42,
        borderRadius: '999px',
        hasAccessibleName: true,
      },
    ]);

    expect(result.consistencyNote).toContain('compact target');
    expect(result.items[2].quickFix).toEqual({ minHeight: '36px' });
    expect(result.items[3].quickFix).toEqual({ borderRadius: '8px' });
  });

  it('flags unlabeled form inputs cleanly', () => {
    const result = summarizeInventoryConsistency('forms', [
      {
        vreId: 'f1',
        category: 'forms',
        subtype: 'email',
        label: 'email',
        tag: 'input',
        width: 240,
        height: 40,
        borderRadius: '8px',
        hasAccessibleName: false,
      },
    ]);
    expect(result.consistencyNote).toBe('1 field missing label');
    expect(result.items[0].issue).toBe('Missing <label> or aria-label');
  });

  it('detects missing H1 and skipped heading levels', () => {
    const res = analyzeHeadingOutline([
      { level: 2, text: 'Overview' },
      { level: 4, text: 'Deep Note' },
    ]);
    expect(res.warnings).toContain('Missing top-level H1 heading');
    expect(res.warnings.some((w) => w.includes('H2 to H4'))).toBe(true);
    expect(res.headings[1].skippedFrom).toBe(2);
  });

  it('infers primary user flow steps and builds AI-ready Markdown checklist', () => {
    const steps = inferUserFlowSteps({
      hasHeroHeading: true,
      heroText: 'Ship Faster with Morph',
      navLinkCount: 5,
      primaryCtaLabel: 'Get Started',
      formFieldCount: 3,
      feedbackCount: 0,
    });
    expect(steps.map((s) => s.stage)).toEqual(['Entry', 'Navigate', 'Action', 'Input', 'Confirm']);
    expect(steps[4].status).toBe('warn');

    const md = buildUxChecklistMarkdown(
      [
        {
          category: 'buttons',
          label: 'Buttons & Links',
          description: 'CTAs & actions',
          count: 1,
          issuesCount: 1,
          fixableCount: 1,
          consistencyNote: '1 compact target (< 32px)',
          items: [
            {
              vreId: 'b1',
              category: 'buttons',
              subtype: 'button',
              label: 'Save',
              tag: 'button',
              width: 24,
              height: 24,
              borderRadius: '6px',
              hasAccessibleName: true,
              issue: 'Compact tap target (24px < 32px)',
              quickFix: { minHeight: '36px' },
            },
          ],
        },
      ],
      {
        iaNodes: [],
        headings: [{ level: 1, text: 'Ship Faster with Morph' }],
        headingWarnings: [],
        flowSteps: steps,
        landmarkCount: 2,
        navLinkCount: 5,
      },
      'https://example.com'
    );
    expect(md).toContain('# Morph UI/UX Architecture & Component Checklist');
    expect(md).toContain('Compact tap target (24px < 32px)');
    expect(md).toContain('## Primary User Flow');
    expect(md).toContain('**Entry**');
  });
});

describe('hoverHighlight & resize bounds', () => {
  it('clamps floating Lens Inspector width to safe viewport bounds', () => {
    expect(clampInspectorWidth(200, 1440)).toBe(INSPECTOR_MIN_WIDTH);
    expect(clampInspectorWidth(480, 1440)).toBe(480);
    expect(clampInspectorWidth(1200, 1440)).toBe(INSPECTOR_MAX_WIDTH);
    expect(clampInspectorWidth(700, 500)).toBe(472);
  });

  it('flips hover highlight tag below element when near viewport top', () => {
    expect(computeTagPlacement({ top: 100, bottom: 160 }, 900)).toBe('above');
    expect(computeTagPlacement({ top: 12, bottom: 60 }, 900)).toBe('below');
    expect(computeTagPlacement({ top: 10, bottom: 890 }, 900)).toBe('above');
  });
});

describe('IA tree & AI-ready JSON prompt export', () => {
  it('propagates child flowStages upward to parent landmark nodes without duplicates', () => {
    const result = attachFlowStagesToTree(
      [
        {
          id: 'node-main',
          vreId: 'vre-main',
          kind: 'landmark',
          tag: 'main',
          label: 'Main Content',
          depth: 0,
          linksCount: 2,
          buttonsCount: 1,
          inputsCount: 1,
          weight: 5,
          flowStages: [],
          status: 'ok',
          children: [
            {
              id: 'node-hero',
              vreId: 'vre-h1',
              kind: 'heading',
              tag: 'h1',
              label: 'Hero',
              depth: 1,
              headingLevel: 1,
              linksCount: 0,
              buttonsCount: 0,
              inputsCount: 0,
              weight: 1,
              flowStages: [],
              status: 'ok',
              children: [],
            },
            {
              id: 'node-sec',
              vreId: 'vre-cta',
              kind: 'section',
              tag: 'section',
              label: 'Actions',
              depth: 1,
              linksCount: 0,
              buttonsCount: 1,
              inputsCount: 0,
              weight: 2,
              flowStages: [],
              status: 'ok',
              children: [],
            },
          ],
        },
      ],
      [
        { order: 1, stage: 'Entry', title: 'Hero', detail: 'Clear H1', vreId: 'vre-h1', status: 'ok' },
        { order: 2, stage: 'Action', title: 'Start', detail: 'Primary CTA', vreId: 'vre-cta', status: 'ok' },
        { order: 3, stage: 'Action', title: 'Duplicate CTA', detail: 'Same target', vreId: 'vre-cta', status: 'ok' },
      ]
    );

    expect(result[0].flowStages).toEqual(['Entry', 'Action']);
    expect(result[0].children[0].flowStages).toEqual(['Entry']);
    expect(result[0].children[1].flowStages).toEqual(['Action']);
  });

  it('builds a valid morph.ux-analysis.v1 JSON prompt with prioritized checklist items', () => {
    const payload = buildAiUxJsonPrompt({
      url: 'https://example.com/pricing',
      title: 'Pricing',
      viewport: { width: 1440, height: 900 },
      healthScore: 82,
      contrastPass: 9,
      contrastTotal: 10,
      overflowCount: 0,
      h1BodyRatio: 2.5,
      auditIssues: [
        {
          id: 'contrast-1',
          severity: 'high',
          category: 'contrast',
          title: 'Low contrast label',
          detail: '2.8:1 < 4.5:1',
          vreId: 'vre-c1',
          componentName: 'MutedTag',
          quickFix: { color: '#111827' },
        },
      ],
      deepScan: {
        domNodeCount: 240,
        fontsLoaded: ['Plus Jakarta Sans'],
        images: { total: 4, broken: 1, missingAlt: 2, unsized: 0 },
        links: { total: 12, deadHash: 1 },
        duplicateIds: [],
        seo: {
          lang: null,
          hasDescription: false,
          hasCanonical: true,
          hasOgTitle: true,
          hasOgImage: false,
        },
        vitals: { ttfbMs: 120, fcpMs: 420, lcpMs: 910, jsKb: 140, cssKb: 28 },
      },
      inventory: [
        {
          category: 'buttons',
          label: 'Buttons & Links',
          description: 'CTAs',
          count: 2,
          issuesCount: 1,
          fixableCount: 1,
          consistencyNote: '1 missing label',
          items: [
            {
              vreId: 'vre-btn-1',
              category: 'buttons',
              subtype: 'button',
              label: '(icon button)',
              tag: 'button',
              width: 28,
              height: 28,
              borderRadius: '6px',
              hasAccessibleName: false,
              issue: 'Missing accessible text / aria-label',
            },
          ],
        },
      ],
      structure: {
        iaNodes: [],
        headings: [{ level: 1, text: 'Pricing', vreId: 'vre-h1' }],
        headingWarnings: ['Heading skipped from H2 to H4'],
        flowSteps: [
          { order: 1, stage: 'Entry', title: 'Missing H1', detail: 'Add clear H1', status: 'warn' },
        ],
        landmarkCount: 2,
        navLinkCount: 4,
        tree: [],
      },
    });

    expect(payload.schema).toBe('morph.ux-analysis.v1');
    expect(payload.aiPrompt.length).toBeGreaterThan(40);
    expect(payload.aiPrompt).toContain('high priority');
    const areas = new Set(payload.checklist.map((c) => c.area));
    expect(areas).toContain('audit');
    expect(areas).toContain('component');
    expect(areas).toContain('ia');
    expect(areas).toContain('flow');
    expect(areas).toContain('images');
    expect(areas).toContain('seo');
    expect(payload.checklist.find((c) => c.id === 'comp-vre-btn-1')?.severity).toBe('high');
    expect(payload.checklist.find((c) => c.id === 'img-broken')?.severity).toBe('high');
    expect(payload.checklist.find((c) => c.id === 'seo-lang')?.severity).toBe('medium');
    expect(payload.checklist.find((c) => c.id === 'seo-desc')?.severity).toBe('low');

    const roundTripped = JSON.parse(JSON.stringify(payload));
    expect(roundTripped.schema).toBe('morph.ux-analysis.v1');
    expect(roundTripped.checklist.length).toBe(payload.checklist.length);
  });
});

describe('popupState state machine & classifiers', () => {
  it('classifies restricted schemes, extension stores, local files, preview, and normal URLs', () => {
    expect(classifyPageUrl('', false).kind).toBe('preview');
    expect(classifyPageUrl('chrome://settings', true).kind).toBe('restricted');
    expect(classifyPageUrl('edge://extensions', true).kind).toBe('restricted');
    expect(classifyPageUrl('about:blank', true).kind).toBe('restricted');
    expect(classifyPageUrl('https://chromewebstore.google.com/detail/xyz', true).kind).toBe('restricted');
    expect(classifyPageUrl('file:///Users/dev/index.html', true).kind).toBe('file');
    const ok = classifyPageUrl('https://app.example.com/dashboard#hero', true);
    expect(ok.kind).toBe('ok');
    expect(ok.hostLabel).toBe('app.example.com');
    expect(ok.pathLabel).toBe('/dashboard#hero');
  });

  it('classifies Chrome runtime failures into actionable stale, restricted, timeout, or error states', () => {
    const stale = classifyRuntimeError('Could not establish connection. Receiving end does not exist.');
    expect(stale.status).toBe('stale');
    expect(stale.canReloadTab).toBe(true);

    const restricted = classifyRuntimeError('Cannot access contents of url "chrome://extensions/"');
    expect(restricted.status).toBe('restricted');
    expect(restricted.canReloadTab).toBe(false);

    const timeout = classifyRuntimeError('Request timed out — worker did not respond');
    expect(timeout.status).toBe('timeout');
    expect(timeout.canRetry).toBe(true);

    const generic = classifyRuntimeError('Unexpected bridge crash');
    expect(generic.status).toBe('error');
    expect(generic.canRetry).toBe(true);
  });

  it('resolves popup status precedence and primary CTA metadata accurately', () => {
    expect(
      resolvePopupStatus({
        loading: true,
        pageKind: 'ok',
        tabLoading: false,
        tabDiscarded: false,
        pendingAction: null,
        active: false,
        errorStatus: null,
      })
    ).toBe('checking');

    expect(
      resolvePopupStatus({
        loading: false,
        pageKind: 'ok',
        tabLoading: false,
        tabDiscarded: true,
        pendingAction: null,
        active: true,
        errorStatus: null,
      })
    ).toBe('stale');

    expect(
      resolvePopupStatus({
        loading: false,
        pageKind: 'ok',
        tabLoading: false,
        tabDiscarded: false,
        pendingAction: 'scan',
        active: false,
        errorStatus: null,
      })
    ).toBe('launching');

    const staleAction = getPrimaryActionMeta('stale', null, false);
    expect(staleAction.label).toBe('Reload Tab to Attach');
    expect(staleAction.disabled).toBe(false);

    const readyAction = getPrimaryActionMeta('ready', null, false);
    expect(readyAction.label).toBe('Open Canvas');
    expect(readyAction.disabled).toBe(false);

    const activeAction = getPrimaryActionMeta('active', null, true);
    expect(activeAction.label).toBe('Hide Morph');
    expect(activeAction.disabled).toBe(false);

    const blockedAction = getPrimaryActionMeta('restricted', null, false);
    expect(blockedAction.disabled).toBe(true);
  });

  it('matches scans to the current tab URL and formats relative scan age', () => {
    const baseScan = {
      url: 'https://example.com/pricing/?ref=nav#top',
      title: 'Pricing',
      componentsCount: 8,
      colorCount: 6,
      contrastPassCount: 9,
      contrastTotalCount: 10,
      h1BodyRatio: 2.5,
      auditCount: 2,
      paletteHexes: ['#2563EB'],
      score: 91,
      scannedAt: 1000,
    };
    expect(isScanForCurrentPage(baseScan, 'https://example.com/pricing')).toBe(true);
    expect(isScanForCurrentPage(baseScan, 'https://other.example.com/pricing')).toBe(false);
    expect(formatRelativeAge(100_000, 105_000)).toBe('just now');
    expect(formatRelativeAge(100_000, 145_000)).toBe('45s ago');
    expect(formatRelativeAge(100_000, 280_000)).toBe('3m ago');
    expect(formatRelativeAge(100_000, 7_300_000)).toBe('2h ago');
  });

  it('flags active tab as stale when live content-script ping reports connected=false', () => {
    expect(
      resolvePopupStatus({
        loading: false,
        pageKind: 'ok',
        tabLoading: false,
        tabDiscarded: false,
        connected: false,
        pendingAction: null,
        active: true,
        errorStatus: null,
      })
    ).toBe('stale');
  });
});

describe('computeScanDiff', () => {
  it('returns null without prior baseline or when route changes', () => {
    const next = {
      url: 'https://example.com/app',
      score: 88,
      issuesCount: 2,
      contrastPassCount: 9,
      overflowCount: 0,
      scannedAt: 2000,
    };
    expect(computeScanDiff(null, next)).toBeNull();
    expect(computeScanDiff({ ...next, url: 'https://example.com/other' }, next)).toBeNull();
  });

  it('builds semantic delta chips for improvements, regressions, and unchanged rescans', () => {
    const prev = {
      url: 'https://example.com/pricing/',
      score: 80,
      issuesCount: 5,
      contrastPassCount: 7,
      overflowCount: 2,
      scannedAt: 1000,
    };
    const improved = computeScanDiff(prev, {
      url: 'https://example.com/pricing?tab=annual',
      score: 88,
      issuesCount: 2,
      contrastPassCount: 9,
      overflowCount: 0,
      scannedAt: 2000,
    });
    expect(improved?.scoreDelta).toBe(8);
    expect(improved?.issuesDelta).toBe(-3);
    expect(improved?.contrastDelta).toBe(2);
    expect(improved?.overflowDelta).toBe(-2);
    expect(improved?.chips.length).toBe(3);
    expect(improved?.chips[0]).toMatchObject({ id: 'score', label: '+8 health', tone: 'good' });
    expect(improved?.chips[1]).toMatchObject({ id: 'issues', label: '-3 issues', tone: 'good' });
    expect(improved?.chips[2]).toMatchObject({ id: 'contrast', label: '+2 AA', tone: 'good' });

    const regressed = computeScanDiff(prev, {
      ...prev,
      score: 76,
      issuesCount: 6,
      scannedAt: 3000,
    });
    expect(regressed?.chips[0]).toMatchObject({ label: '-4 health', tone: 'bad' });
    expect(regressed?.chips[1]).toMatchObject({ label: '+1 issue', tone: 'bad' });

    const unchanged = computeScanDiff(prev, { ...prev, scannedAt: 4000 });
    expect(unchanged?.chips).toEqual([
      expect.objectContaining({ id: 'unchanged', label: 'No score change', tone: 'neutral' }),
    ]);
  });
});

describe('designBugBot', () => {
  const sampleSnapshot: VisualScanSnapshot = {
    url: 'http://localhost:3000/dashboard',
    title: 'Dashboard',
    viewport: { width: 1440, height: 900 },
    h1BodyRatio: 2.2,
    overflowCount: 1,
    componentsCount: 6,
    contrastPassCount: 4,
    contrastTotalCount: 5,
    palette: [
      { hex: '#ff00aa', rgb: 'rgb(255, 0, 170)', role: 'accent', usageCount: 2 },
      { hex: '#0f172a', rgb: 'rgb(15, 23, 42)', role: 'surface', usageCount: 5 },
    ],
    typography: [
      { role: 'h1', fontFamily: '"Inter", sans-serif', fontSize: '36px', fontWeight: '700', lineHeight: '1.15' },
      { role: 'small', fontFamily: '"Inter", sans-serif', fontSize: '10px', fontWeight: '400', lineHeight: '1.2' },
    ],
    spacingScale: ['8px', '16px'],
    radiiScale: ['8px'],
    assets: { svgCount: 1, imgCount: 0, fonts: ['Inter', 'Roboto', 'Lato', 'Georgia'] },
    regions: [],
    auditIssues: [
      {
        id: 'aud-1',
        vreId: 'vre-10',
        category: 'contrast',
        severity: 'high',
        title: 'Low contrast CTA text',
        detail: '2.4:1 contrast ratio on primary button',
        componentName: 'HeroButton',
        sourceLocation: { fileName: 'src/HeroButton.tsx', lineNumber: 19 },
        quickFix: { color: '#f8fafc' },
      },
    ],
    scannedAt: 1000,
  };

  it('computes deterministic weighted scores excluding dismissed and fixed findings', () => {
    const mk = (id: string, severity: DesignBugFinding['severity'], status: DesignBugFinding['status']): DesignBugFinding => ({
      id,
      category: 'contrast',
      severity,
      title: id,
      detail: id,
      status,
    });
    expect(computeDesignBugScore([])).toBe(100);
    expect(computeDesignBugScore([mk('a', 'critical', 'open'), mk('b', 'warning', 'open'), mk('c', 'suggestion', 'open')])).toBe(
      100 - 12 - 5 - 2
    );
    expect(computeDesignBugScore([mk('a', 'critical', 'dismissed'), mk('b', 'warning', 'fixed')])).toBe(100);
    expect(computeDesignBugScore([mk('a', 'critical', 'previewing')])).toBe(88);
    expect(computeDesignBugScore(Array.from({ length: 12 }, (_, i) => mk(`c-${i}`, 'critical', 'open')))).toBe(0);
  });

  it('aggregates issues, computes previousScore/delta, respects dismissedIds, and attaches Tailwind patches', () => {
    const first = runDesignBugBot({
      pageKey: 'http://localhost:3000/dashboard',
      snapshot: sampleSnapshot,
      overflows: [
        { vreId: 'vre-22', componentName: 'GridWrap', overflowX: 18, rect: { top: 0, left: 0, width: 320, height: 100 } },
      ],
      runtimeErrors: [
        { message: 'Hydration failed because the initial UI does not match', source: 'console.error', timestamp: 123 },
      ],
    });
    expect(first.findings.some((f) => f.category === 'contrast')).toBe(true);
    expect(first.findings.some((f) => f.category === 'layout-overflow')).toBe(true);
    expect(first.findings.some((f) => f.category === 'typography')).toBe(true);
    expect(first.findings.some((f) => f.category === 'runtime-error')).toBe(true);
    const contrast = first.findings.find((f) => f.category === 'contrast');
    expect(contrast?.sourceLocation).toEqual({ fileName: 'src/HeroButton.tsx', lineNumber: 19 });
    expect(contrast?.suggestedTailwind?.add.length).toBeGreaterThan(0);

    const dismissedId = contrast!.id;
    const second = runDesignBugBot({
      pageKey: 'http://localhost:3000/dashboard',
      snapshot: sampleSnapshot,
      overflows: [
        { vreId: 'vre-22', componentName: 'GridWrap', overflowX: 18, rect: { top: 0, left: 0, width: 320, height: 100 } },
      ],
      runtimeErrors: [
        { message: 'Hydration failed because the initial UI does not match', source: 'console.error', timestamp: 123 },
      ],
      previousReport: first,
      dismissedIds: [dismissedId],
    });
    expect(second.previousScore).toBe(first.score);
    expect(second.score).toBeGreaterThan(first.score);
    expect(second.delta).toBe(second.score - first.score);
    expect(second.findings.find((f) => f.id === dismissedId)?.status).toBe('dismissed');

    const prompt = buildBugFixAgentPrompt(contrast!, 'http://localhost:3000/dashboard');
    expect(prompt).toContain('src/HeroButton.tsx:19');
    expect(prompt).toContain('Low contrast CTA text');
  });

  it('promotes a finding into Taste rules without duplicates and exports AGENTS.md / .cursorrules', () => {
    const finding: DesignBugFinding = {
      id: 'f-taste',
      category: 'typography',
      severity: 'warning',
      title: 'Button text is 11px (minimum is 12px)',
      detail: 'Measured 11px on <SaveBtn />',
      suggestedTasteRule: 'Never use font sizes below 12px on buttons or inputs',
      status: 'open',
    };
    const initialTaste = {
      preset: TASTE_PRESETS[0].id,
      antiSlopRules: [...DEFAULT_ANTI_SLOP_RULES],
      customPrompt: '',
    };
    const res1 = promoteFindingToTasteRule(finding, initialTaste, { persist: false });
    expect(res1.rule).toBe('Never use font sizes below 12px on buttons or inputs');
    expect(res1.profile.antiSlopRules).toContain(res1.rule);
    expect(res1.agentsMd).toContain(res1.rule);
    expect(res1.cursorRules).toContain(res1.rule);

    const res2 = promoteFindingToTasteRule(finding, res1.profile, { persist: false });
    const occurrences = res2.profile.antiSlopRules.filter((r) => r === res1.rule).length;
    expect(occurrences).toBe(1);
  });

  it('detects raw HTML primitives duplicating shared components pinned to exact line numbers', () => {
    const snippet = [
      'import React from "react";',
      'export const Toolbar = () => (',
      '  <div>',
      '    <button className="px-3 py-1 bg-indigo-600 text-white">Save</button>',
      '    <input className="border px-2" placeholder="Name" />',
      '  </div>',
      ');',
    ].join('\n');
    const hits = detectComponentReuseInCode(snippet, 'src/pages/Toolbar.tsx', ['Button', 'Input']);
    expect(hits).toHaveLength(2);
    expect(hits[0].category).toBe('component-reuse');
    expect(hits[0].sourceLocation?.lineNumber).toBe(4);
    expect(hits[1].sourceLocation?.lineNumber).toBe(5);

    const selfHits = detectComponentReuseInCode(snippet, 'src/components/Button.tsx', ['Button']);
    expect(selfHits.some((h) => h.title.includes('<button>'))).toBe(false);
  });
});



