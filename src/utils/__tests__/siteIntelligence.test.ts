import { describe, expect, it } from 'vitest';
import type { EditSession, VisualRegionBox, VisualScanSnapshot } from '../../types/editor';
import {
  buildOfflineDesignDirectorPlan,
  buildRedesignPromptMarkdown,
  buildWholeSiteBrief,
  classifyWebsiteArchetype,
  extractOrderedSections,
} from '../../core/audit/siteIntelligence';

function makeSnapshot(overrides: Partial<VisualScanSnapshot> = {}): VisualScanSnapshot {
  return {
    url: 'https://example.com',
    title: 'Example Site',
    viewport: { width: 1280, height: 800 },
    h1BodyRatio: 2.4,
    overflowCount: 0,
    componentsCount: 8,
    contrastPassCount: 10,
    contrastTotalCount: 10,
    palette: [
      { hex: '#F8FAFC', rgb: 'rgb(248, 250, 252)', role: 'canvas', usageCount: 12 },
      { hex: '#0F172A', rgb: 'rgb(15, 23, 42)', role: 'ink', usageCount: 10 },
      { hex: '#2563EB', rgb: 'rgb(37, 99, 235)', role: 'accent', usageCount: 4 },
    ],
    typography: [
      { role: 'H1', fontFamily: 'Inter, sans-serif', fontSize: '42px', fontWeight: '700', lineHeight: '1.1' },
      { role: 'Body', fontFamily: 'Inter, sans-serif', fontSize: '16px', fontWeight: '400', lineHeight: '1.5' },
    ],
    spacingScale: ['4px', '8px', '16px', '24px', '48px'],
    radiiScale: ['8px', '12px', '16px'],
    regions: [],
    auditIssues: [],
    scannedAt: Date.now(),
    ...overrides,
  };
}

function makeRegion(
  vreId: string,
  componentName: string,
  tag: string,
  role: VisualRegionBox['role'],
  top: number,
  fileName?: string
): VisualRegionBox {
  return {
    vreId,
    componentName,
    tag,
    role,
    sourceLocation: fileName ? { fileName, lineNumber: 12 } : null,
    rect: { top, left: 0, right: 1200, bottom: top + 420, width: 1200, height: 420 },
  };
}

function makeEdit(overrides: Partial<EditSession> = {}): EditSession {
  return {
    id: 'edit-1',
    vreId: 'vre-hero',
    enabled: true,
    target: {
      component_name: 'HeroSection',
      source_file: 'src/components/HeroSection.tsx',
      source_line: 24,
      fallback_selector: 'section.hero',
      props_context: {},
    },
    userIntentNote: 'Tighten hero headline spacing',
    textDelta: { before: 'Welcome', after: 'Ship UI faster' },
    styleDeltas: [],
    layoutReorder: null,
    motionSpec: null,
    overrides: { paddingTop: '64px', borderRadius: '16px' },
    baselineBox: {
      rect: { top: 0, left: 0, right: 1200, bottom: 500, width: 1200, height: 500 },
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      padding: { top: '48px', right: '24px', bottom: '48px', left: '24px' },
      display: 'block',
      flexDirection: 'row',
      justifyContent: 'flex-start',
      alignItems: 'stretch',
      gap: '16px',
      backgroundColor: 'rgb(248, 250, 252)',
      color: 'rgb(15, 23, 42)',
      borderRadius: '12px',
      borderWidth: '0px',
      borderColor: 'transparent',
      boxShadow: 'none',
      opacity: '1',
      fontSize: '16px',
      fontWeight: '400',
      lineHeight: '24px',
      letterSpacing: '0px',
      width: '1200px',
      height: '500px',
      parentDisplay: 'block',
      parentFlexDirection: 'row',
      siblingIndex: 0,
      siblingCount: 1,
    },
    updatedAt: Date.now(),
    ...overrides,
  };
}

describe('siteIntelligence', () => {
  it('extracts ordered sections top-to-bottom with React component names and source files', () => {
    const regions = [
      makeRegion('vre-footer', 'SiteFooter', 'footer', 'section', 1800, 'src/Footer.tsx'),
      makeRegion('vre-hero', 'HeroBanner', 'section', 'hero', 80, 'src/Hero.tsx'),
      makeRegion('vre-nav', 'TopNav', 'nav', 'navigation', 0, 'src/Nav.tsx'),
      makeRegion('vre-pricing', 'PricingGrid', 'section', 'section', 900, 'src/Pricing.tsx'),
    ];
    const snapshot = makeSnapshot({
      regions,
      headingOutline: [
        { vreId: 'vre-hero', level: 1, text: 'Build faster with Morph', fontSize: '48px' },
      ],
    });

    const sections = extractOrderedSections(snapshot);
    expect(sections.map((s) => s.role)).toEqual(['navbar', 'hero', 'pricing', 'footer']);
    expect(sections[1].componentName).toBe('HeroBanner');
    expect(sections[1].sourceFile).toBe('src/Hero.tsx');
    expect(sections[1].headingText).toBe('Build faster with Morph');
  });

  it('classifies all 6 website archetypes deterministically', () => {
    const cases: Array<{
      expected: ReturnType<typeof classifyWebsiteArchetype>['archetype'];
      title: string;
      text: string;
      regions?: VisualRegionBox[];
    }> = [
      {
        expected: 'portfolio',
        title: 'Maya Lin — Product Designer Portfolio',
        text: 'Selected work, case study outcomes, resume, hire me for freelance projects.',
        regions: [makeRegion('r1', 'ProjectsGrid', 'section', 'section', 500)],
      },
      {
        expected: 'saas',
        title: 'AcmeFlow — Workflow Automation SaaS',
        text: 'Start free trial today. Simple pricing plans per month. Book a demo.',
        regions: [makeRegion('r1', 'PricingSection', 'section', 'section', 800)],
      },
      {
        expected: 'ecommerce',
        title: 'Nordic Home Store',
        text: 'In stock. Free shipping over $50. Add to cart and checkout now.',
      },
      {
        expected: 'dashboard',
        title: 'Revenue Analytics Dashboard',
        text: 'KPI overview, active users, date range filter, export csv data table.',
        regions: [
          makeRegion('m1', 'KpiCard', 'div', 'metric', 120),
          makeRegion('m2', 'KpiCard', 'div', 'metric', 120),
        ],
      },
      {
        expected: 'docs',
        title: 'SDK Documentation & API Reference',
        text: 'Getting started installation guide. npm install sdk. On this page endpoint changelog.',
      },
      {
        expected: 'agency',
        title: 'Northstar Creative Agency & Studio',
        text: 'We help brands scale. Book a discovery call. Our clients, capabilities, and retainer case studies.',
      },
    ];

    for (const c of cases) {
      const snap = makeSnapshot({ title: c.title, regions: c.regions ?? [] });
      const sections = extractOrderedSections(snap);
      const res = classifyWebsiteArchetype(snap, sections, c.text);
      expect(res.archetype).toBe(c.expected);
      expect(res.reasons.length).toBeGreaterThan(0);
    }
  });

  it('builds a WholeSiteBrief and generates deterministic Track A/B offline plans', () => {
    const snapshot = makeSnapshot({
      title: 'PulseFlow SaaS — Free Trial & Pricing',
      regions: [
        makeRegion('vre-nav', 'Navbar', 'nav', 'navigation', 0, 'src/Navbar.tsx'),
        makeRegion('vre-hero', 'HeroSection', 'section', 'hero', 80, 'src/HeroSection.tsx'),
        makeRegion('vre-footer', 'Footer', 'footer', 'section', 1400, 'src/Footer.tsx'),
      ],
      auditIssues: [
        {
          id: 'i-contrast',
          severity: 'high',
          category: 'contrast',
          title: 'Low contrast body copy',
          detail: 'Ratio 2.8:1',
          vreId: 'vre-sub',
        },
        {
          id: 'i-tap',
          severity: 'high',
          category: 'tap-target',
          title: 'Small button tap target',
          detail: 'Height 30px',
          vreId: 'vre-btn',
        },
        {
          id: 'i-type',
          severity: 'medium',
          category: 'typography',
          title: 'Weak H1 scale ratio',
          detail: '1.4x body',
          vreId: 'vre-h1',
        },
        {
          id: 'i-overflow',
          severity: 'high',
          category: 'overflow',
          title: 'Horizontal overflow on mobile',
          detail: 'Exceeds 375px',
          vreId: 'vre-card',
        },
      ],
    });

    const brief = buildWholeSiteBrief({
      snapshot,
      auditScore: 68,
      pageTextSample: 'Start free trial. Automate your workflow with simple plans.',
    });

    expect(brief.archetype).toBe('saas');
    expect(brief.auditScore).toBe(68);
    expect(brief.auditIssueCounts).toEqual({
      contrast: 1,
      overflow: 1,
      typography: 1,
      tapTarget: 1,
      total: 4,
    });

    const plan = buildOfflineDesignDirectorPlan(brief);
    expect(plan.livePatches).toHaveLength(4);
    expect(plan.livePatches.map((p) => p.law)).toEqual([
      'WCAG AA Contrast',
      "Fitts's Law",
      'Modular Type Scale',
      'Zero Mobile Overflow',
    ]);
    expect(plan.livePatches.find((p) => p.category === 'tap-target')?.cssOverrides.minHeight).toBe('44px');
    expect(plan.redesignBlueprints.length).toBeGreaterThanOrEqual(1);
    expect(plan.redesignBlueprints.length).toBeLessThanOrEqual(2);
    expect(plan.redesignBlueprints[0].isMissingSection).toBe(true);
  });

  it('merges design tokens, source files, cited laws, and live Studio edits into redesign prompt markdown', () => {
    const snapshot = makeSnapshot({
      title: 'Acme Studio Portfolio',
      regions: [makeRegion('vre-hero', 'HeroSection', 'section', 'hero', 60, 'src/components/HeroSection.tsx')],
    });
    const brief = buildWholeSiteBrief({
      snapshot,
      pageTextSample: 'Selected work, portfolio, resume, hire me.',
    });
    const plan = buildOfflineDesignDirectorPlan(brief);
    const liveEdits = [makeEdit()];

    const md = buildRedesignPromptMarkdown({
      blueprint: plan.redesignBlueprints[0].blueprint,
      brief,
      liveEdits,
      options: {
        lockDesignTokens: true,
        keepExistingCopy: true,
        includeLiveEdits: true,
        customNote: 'Keep the overall tone crisp and editorial.',
      },
    });

    expect(md).toContain('# Redesign Brief:');
    expect(md).toContain('## Locked Design Tokens (DESIGN.md)');
    expect(md).toContain('#2563EB');
    expect(md).toContain('## Content Constraint');
    expect(md).toContain('## Live Studio Edits to Preserve & Merge');
    expect(md).toContain('src/components/HeroSection.tsx:24');
    expect(md).toContain('Ship UI faster');
    expect(md).toContain('paddingTop: 64px');
    expect(md).toContain('Keep the overall tone crisp and editorial.');
    expect(md).toContain('## Cited UX Laws & Principles');
    expect(md).toContain('## Step-by-Step JSX & Tailwind Restructure');
  });

  it('pivots high-scoring clean pages to polish/motion rules and emits live polish patches', () => {
    const snapshot = makeSnapshot({
      title: 'Clean SaaS Landing',
      auditIssues: [],
    });
    const brief = buildWholeSiteBrief({
      snapshot,
      auditScore: 92,
      pageTextSample: 'Automate your workflow with simple plans and free trial.',
    });

    const plan = buildOfflineDesignDirectorPlan(brief, [], [
      {
        id: 'polish-wrapped-button-0',
        title: 'Keep button label on one line ("Start free trial")',
        lawBadge: 'Buttons on One Line',
        track: 'live',
        vreId: 'vre-cta',
        cssOverrides: { whiteSpace: 'nowrap' },
        category: 'polish',
      },
      {
        id: 'polish-missing-meta-og',
        title: 'Add missing SEO / OpenGraph tags (2)',
        lawBadge: 'Meta Tags + OG Preview',
        track: 'blueprint',
        detail: 'Missing meta[name="description"], meta[property="og:image"].',
        category: 'polish',
      },
    ]);

    expect(plan.livePatches).toHaveLength(1);
    expect(plan.livePatches[0]).toMatchObject({
      vreId: 'vre-cta',
      law: 'Buttons on One Line',
      category: 'polish',
      cssOverrides: { whiteSpace: 'nowrap' },
    });
    expect(plan.citedRules.some((r) => r.category === 'polish')).toBe(true);
    expect(plan.citedRules.some((r) => r.category === 'motion')).toBe(true);
  });
});
