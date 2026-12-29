import { describe, expect, it } from 'vitest';
import type { VisualRegionBox, VisualScanSnapshot } from '../../types/editor';
import { normalizeSiteReviewResponse } from '../../core/ai/aiClient';
import { selectRelevantDesignRules, type WebsiteArchetype } from '../designKnowledge';
import {
  buildOfflineDesignDirectorPlan,
  buildRedesignPromptMarkdown,
  buildWholeSiteBrief,
  classifyWebsiteArchetype,
  inferVisualSignature,
} from '../../core/audit/siteIntelligence';

interface EvalFixture {
  expectedArchetype: WebsiteArchetype;
  expectedDensity: 'compact' | 'balanced' | 'airy';
  url: string;
  title: string;
  fonts: string[];
  palette: Array<{ hex: string; role: 'canvas' | 'ink' | 'accent' | 'surface' }>;
  regions: VisualRegionBox[];
  pageTextSample: string;
}

function makeRegion(
  vreId: string,
  componentName: string,
  tag: string,
  role: VisualRegionBox['role'],
  top: number,
  sourceFile: string
): VisualRegionBox {
  return {
    vreId,
    componentName,
    tag,
    role,
    sourceLocation: { fileName: sourceFile, lineNumber: 12 },
    rect: { top, left: 0, right: 1280, bottom: top + 360, width: 1280, height: 360 },
  };
}

const GOLDEN_FIXTURES: readonly EvalFixture[] = [
  {
    expectedArchetype: 'portfolio',
    expectedDensity: 'airy',
    url: 'https://maya-lin.design',
    title: 'Maya Lin — Product Designer Portfolio',
    fonts: ['Instrument Serif', 'Inter'],
    palette: [
      { hex: '#FAF6F0', role: 'canvas' },
      { hex: '#1C1917', role: 'ink' },
      { hex: '#2563EB', role: 'accent' },
    ],
    regions: [
      makeRegion('vre-pf-nav', 'Navbar', 'header', 'navigation', 0, 'src/Navbar.tsx'),
      makeRegion('vre-pf-hero', 'HeroSection', 'section', 'hero', 72, 'src/Hero.tsx'),
      makeRegion('vre-pf-work', 'ProjectsGrid', 'section', 'section', 500, 'src/Projects.tsx'),
      makeRegion('vre-pf-foot', 'Footer', 'footer', 'section', 1000, 'src/Footer.tsx'),
    ],
    pageTextSample: 'Selected work, case studies, resume, about me, hire me for product design.',
  },
  {
    expectedArchetype: 'saas',
    expectedDensity: 'balanced',
    url: 'https://pulseflow.app',
    title: 'PulseFlow — Workflow Automation SaaS',
    fonts: ['Inter'],
    palette: [
      { hex: '#FFFFFF', role: 'canvas' },
      { hex: '#0F172A', role: 'ink' },
      { hex: '#2563EB', role: 'accent' },
    ],
    regions: [
      makeRegion('vre-saas-nav', 'TopNav', 'header', 'navigation', 0, 'src/TopNav.tsx'),
      makeRegion('vre-saas-hero', 'Hero', 'section', 'hero', 64, 'src/Hero.tsx'),
      makeRegion('vre-saas-pricing', 'PricingPlans', 'section', 'section', 520, 'src/Pricing.tsx'),
      makeRegion('vre-saas-faq', 'FaqSection', 'section', 'section', 960, 'src/Faq.tsx'),
    ],
    pageTextSample: 'Start free trial. Automate your team workflow with transparent monthly pricing plans and integrations.',
  },
  {
    expectedArchetype: 'ecommerce',
    expectedDensity: 'balanced',
    url: 'https://northloom.shop',
    title: 'NorthLoom Goods — Online Store',
    fonts: ['Plus Jakarta Sans'],
    palette: [
      { hex: '#FFFBEB', role: 'canvas' },
      { hex: '#1F2937', role: 'ink' },
      { hex: '#F97316', role: 'accent' },
      { hex: '#10B981', role: 'surface' },
    ],
    regions: [
      makeRegion('vre-ec-nav', 'StoreHeader', 'header', 'navigation', 0, 'src/StoreHeader.tsx'),
      makeRegion('vre-ec-hero', 'CollectionHero', 'section', 'hero', 64, 'src/CollectionHero.tsx'),
      makeRegion('vre-ec-grid', 'ProductCatalog', 'section', 'section', 500, 'src/ProductCatalog.tsx'),
      makeRegion('vre-ec-foot', 'StoreFooter', 'footer', 'section', 1040, 'src/StoreFooter.tsx'),
    ],
    pageTextSample: 'Add to cart, checkout, free shipping, shop bestsellers, product reviews, $49.00.',
  },
  {
    expectedArchetype: 'dashboard',
    expectedDensity: 'compact',
    url: 'https://ops.acmeanalytics.io',
    title: 'Acme Revenue Analytics Dashboard',
    fonts: ['JetBrains Mono', 'Inter'],
    palette: [
      { hex: '#0B1120', role: 'canvas' },
      { hex: '#F8FAFC', role: 'ink' },
      { hex: '#3B82F6', role: 'accent' },
    ],
    regions: [
      makeRegion('vre-dash-nav', 'SidebarNav', 'aside', 'navigation', 0, 'src/Sidebar.tsx'),
      makeRegion('vre-dash-head', 'WorkspaceHeader', 'header', 'navigation', 0, 'src/Header.tsx'),
      makeRegion('vre-dash-kpi', 'AnalyticsOverview', 'main', 'metric', 64, 'src/Overview.tsx'),
    ],
    pageTextSample: 'Analytics dashboard, MRR revenue chart, active users KPI table, export CSV, workspace settings.',
  },
  {
    expectedArchetype: 'docs',
    expectedDensity: 'compact',
    url: 'https://docs.vectorbase.dev',
    title: 'VectorBase API Documentation',
    fonts: ['IBM Plex Mono', 'Inter'],
    palette: [
      { hex: '#F8FAFC', role: 'canvas' },
      { hex: '#0F172A', role: 'ink' },
      { hex: '#0EA5E9', role: 'accent' },
    ],
    regions: [
      makeRegion('vre-docs-nav', 'DocsSidebar', 'aside', 'navigation', 0, 'src/DocsSidebar.tsx'),
      makeRegion('vre-docs-main', 'ApiReferenceArticle', 'article', 'section', 64, 'src/ApiRef.tsx'),
      makeRegion('vre-docs-foot', 'DocsFooter', 'footer', 'section', 800, 'src/DocsFooter.tsx'),
    ],
    pageTextSample: 'Documentation quickstart guide, API reference, SDK install npm, endpoint authentication changelog.',
  },
  {
    expectedArchetype: 'agency',
    expectedDensity: 'airy',
    url: 'https://foundrycreative.studio',
    title: 'Foundry Creative — Brand & Digital Agency',
    fonts: ['Playfair Display', 'Inter'],
    palette: [
      { hex: '#F7F3ED', role: 'canvas' },
      { hex: '#141414', role: 'ink' },
      { hex: '#D97706', role: 'accent' },
    ],
    regions: [
      makeRegion('vre-ag-nav', 'AgencyNav', 'header', 'navigation', 0, 'src/AgencyNav.tsx'),
      makeRegion('vre-ag-hero', 'StudioHero', 'section', 'hero', 72, 'src/StudioHero.tsx'),
      makeRegion('vre-ag-work', 'ClientLogos', 'section', 'section', 520, 'src/ClientLogos.tsx'),
      makeRegion('vre-ag-cta', 'BookCallBand', 'section', 'cta', 920, 'src/BookCall.tsx'),
    ],
    pageTextSample: 'Creative agency, branding services, our clients, book a call, start a project, case studies.',
  },
];

function makeSnapshot(fx: EvalFixture): VisualScanSnapshot {
  return {
    url: fx.url,
    title: fx.title,
    viewport: { width: 1280, height: 800 },
    h1BodyRatio: 2.5,
    overflowCount: 0,
    componentsCount: fx.regions.length,
    contrastPassCount: 12,
    contrastTotalCount: 12,
    palette: fx.palette.map((p, idx) => ({
      hex: p.hex,
      rgb: p.hex,
      role: p.role,
      usageCount: 12 - idx,
    })),
    typography: [
      { role: 'H1', fontFamily: fx.fonts[0], fontSize: '42px', fontWeight: '600', lineHeight: '1.1' },
      {
        role: 'Body',
        fontFamily: fx.fonts[1] ?? fx.fonts[0],
        fontSize: '16px',
        fontWeight: '400',
        lineHeight: '1.5',
      },
    ],
    spacingScale: ['4px', '8px', '16px', '24px', '32px'],
    radiiScale: ['8px', '12px'],
    regions: fx.regions,
    auditIssues: [],
    scannedAt: Date.now(),
  };
}

const VALID_DENSITIES = new Set(['compact', 'balanced', 'airy']);
const VALID_AESTHETICS = new Set(['editorial', 'technical', 'playful', 'minimal']);

const BLOCKED_CSS_PROPS = [
  'display',
  'position',
  'gridTemplateColumns',
  'gridTemplateRows',
  'flexDirection',
  'float',
  'top',
  'left',
  'right',
  'bottom',
  'zIndex',
  'transform',
];

describe('Golden 6-Archetype Design Director Eval Suite', () => {
  for (const fx of GOLDEN_FIXTURES) {
    it(`passes full classification, isolation, polish pivot, visual signature, and gatekeeper eval for "${fx.expectedArchetype}"`, () => {
      const snapshot = makeSnapshot(fx);
      const brief = buildWholeSiteBrief({
        snapshot,
        auditScore: 92,
        pageTextSample: fx.pageTextSample,
      });

      // 1. Archetype classification accuracy
      const classification = classifyWebsiteArchetype(snapshot, brief.sections, fx.pageTextSample);
      expect(classification.archetype).toBe(fx.expectedArchetype);
      expect(brief.archetype).toBe(fx.expectedArchetype);

      // 2. Zero archetype rule leakage across site types
      const selection = selectRelevantDesignRules({
        archetype: brief.archetype,
        auditTags: [],
        auditScore: brief.auditScore,
        maxRules: 8,
        maxBlueprints: 2,
      });
      for (const rule of selection.rules) {
        if (rule.category === 'archetype') {
          expect(rule.archetypes).toContain(fx.expectedArchetype);
        }
      }
      for (const bp of selection.blueprints) {
        expect(bp.archetypes).toContain(fx.expectedArchetype);
      }

      // 3. Clean high-scoring pages (auditScore >= 85, zero critical tags) pivot to polish/motion
      expect(selection.rules.some((r) => r.category === 'polish')).toBe(true);
      expect(selection.rules.some((r) => r.category === 'motion')).toBe(true);

      // 4. Visual signature sanity & determinism
      const vs = inferVisualSignature(brief);
      expect(VALID_DENSITIES.has(vs.density)).toBe(true);
      expect(VALID_AESTHETICS.has(vs.aesthetic)).toBe(true);
      expect(vs.density).toBe(fx.expectedDensity);
      expect(vs.summary.trim().length).toBeGreaterThan(15);
      expect(brief.visualSignature).toEqual(vs);

      // Redesign prompt includes Visual Signature grounding
      const offlinePlan = buildOfflineDesignDirectorPlan(brief);
      const md = buildRedesignPromptMarkdown({
        blueprint: offlinePlan.redesignBlueprints[0].blueprint,
        brief,
        options: {
          lockDesignTokens: true,
          keepExistingCopy: true,
          includeLiveEdits: false,
        },
      });
      expect(md).toContain(`**Visual Signature**: \`${vs.aesthetic}\` aesthetic · \`${vs.density}\` density`);

      // 5. Strict gatekeeper on adversarial BYOK JSON output
      const allowedLawNames = new Set([
        ...selection.rules.map((r) => r.law),
        ...selection.blueprints.flatMap((bp) => bp.citedLaws),
      ]);
      const validVreId = brief.sections[0].vreId!;
      const adversarialRaw = JSON.stringify({
        archetype: fx.expectedArchetype,
        archetypeSummary: 'Adversarial test payload.',
        livePatches: [
          {
            id: 'adv-patch-1',
            title: 'Sneaky layout mutation + hallucinated target + fake law',
            rationale: 'Tests strict gatekeeper defenses.',
            lawBadge: 'Quantum Aesthetic Illusion Law',
            targetVreId: 'vre-hallucinated-999',
            targetLabel: 'Ghost Node',
            cssOverrides: {
              color: '#0F172A',
              display: 'grid',
              position: 'fixed',
              gridTemplateColumns: '1fr 1fr',
              gridTemplateRows: 'auto 1fr',
              flexDirection: 'column',
              float: 'right',
              top: '0px',
              left: '0px',
              right: '0px',
              bottom: '0px',
              zIndex: '9999',
              transform: 'translateX(40px)',
            },
          },
          {
            id: 'adv-patch-2',
            title: 'Valid target safe color polish',
            rationale: 'Confirms allowed target stays intact.',
            lawBadge: selection.rules[0].law,
            targetVreId: validVreId,
            targetLabel: brief.sections[0].label,
            cssOverrides: {
              paddingTop: '12px',
              transform: 'scale(1.2)',
            },
          },
        ],
        redesignBlueprints: [
          {
            id: 'adv-bp-1',
            title: 'Structural check',
            sectionLabel: brief.sections[0].label,
            lawBadge: 'Invented Nonexistent Law',
            rationale: 'Ensures invalid blueprint law badges are replaced.',
            beforeStructure: 'Old layout',
            afterStructure: 'New balanced layout',
          },
        ],
      });

      const normalized = normalizeSiteReviewResponse(
        adversarialRaw,
        brief,
        null,
        allowedLawNames
      );
      expect(normalized).not.toBeNull();
      expect(normalized!.livePatches).toHaveLength(2);

      const p1 = normalized!.livePatches[0];
      expect(p1.targetVreId).toBeUndefined();
      expect(p1.needsTarget).toBe(true);
      expect(allowedLawNames.has(p1.lawBadge)).toBe(true);
      expect(p1.lawBadge).not.toBe('Quantum Aesthetic Illusion Law');
      expect(p1.cssOverrides.color).toBe('#0F172A');
      for (const blocked of BLOCKED_CSS_PROPS) {
        expect(p1.cssOverrides).not.toHaveProperty(blocked);
      }

      const p2 = normalized!.livePatches[1];
      expect(p2.targetVreId).toBe(validVreId);
      expect(p2.needsTarget).toBeUndefined();
      expect(p2.cssOverrides).toEqual({ paddingTop: '12px' });

      const bp1 = normalized!.redesignBlueprints[0];
      expect(allowedLawNames.has(bp1.lawBadge)).toBe(true);
      expect(bp1.lawBadge).not.toBe('Invented Nonexistent Law');
    });
  }
});
