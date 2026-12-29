/**
 * Whole-Site Intelligence Builder for Morph's AI Design Director.
 * Classifies website archetypes, extracts ordered section maps, builds compact
 * whole-site briefs, generates deterministic Track A/B offline plans, and
 * compiles copy-paste redesign prompts for coding agents.
 */

import type {
  EditSession,
  VisualAuditIssue,
  VisualRegionBox,
  VisualScanSnapshot,
} from '../../types/editor';
import { autoHealCssOverrides } from '../ai/aiAutoHeal';
import {
  MIN_TAP_TARGET_PX,
  WCAG_AA_BODY_RATIO,
  WCAG_AA_LARGE_RATIO,
} from './auditStandards';
import {
  SECTION_BLUEPRINTS,
  selectRelevantDesignRules,
  type DesignRule,
  type SectionBlueprint,
  type WebsiteArchetype,
} from '../../utils/designKnowledge';
import { runPolishAudit, type PolishFinding } from './polishAudit';

export type SiteSectionRole =
  | 'navbar'
  | 'hero'
  | 'features'
  | 'projects'
  | 'pricing'
  | 'testimonials'
  | 'faq'
  | 'footer'
  | 'content';

export interface SiteSectionItem {
  vreId?: string;
  role: SiteSectionRole;
  label: string;
  componentName?: string;
  sourceFile?: string | null;
  headingText?: string;
  rect?: { width: number; height: number };
}

export interface ArchetypeClassification {
  archetype: WebsiteArchetype;
  confidence: 'high' | 'medium' | 'low';
  reasons: string[];
}

export interface VisualSignature {
  density: 'compact' | 'balanced' | 'airy';
  aesthetic: 'editorial' | 'technical' | 'playful' | 'minimal';
  summary: string;
}

export interface WholeSiteBrief {
  url: string;
  title: string;
  archetype: WebsiteArchetype;
  archetypeConfidence: 'high' | 'medium' | 'low';
  archetypeReasons: string[];
  sections: SiteSectionItem[];
  designMdSummary: string;
  paletteHexes: string[];
  fontFamilies: string[];
  visualSignature?: VisualSignature;
  auditScore: number | null;
  auditIssueCounts: {
    contrast: number;
    overflow: number;
    typography: number;
    tapTarget: number;
    total: number;
  };
  topAuditIssues: Array<{
    id: string;
    title: string;
    severity: string;
    vreId?: string;
  }>;
}

export interface DirectorLivePatch {
  id: string;
  vreId?: string;
  category: 'contrast' | 'tap-target' | 'typography' | 'overflow' | 'spacing' | 'polish' | 'motion';
  title: string;
  law: string;
  rationale: string;
  cssOverrides: Record<string, string>;
  healedReasons: string[];
}

export interface DirectorBlueprintRecommendation {
  blueprint: SectionBlueprint;
  reason: string;
  targetSection?: SiteSectionItem;
  isMissingSection: boolean;
}

export interface OfflineDesignDirectorPlan {
  archetype: WebsiteArchetype;
  summary: string;
  livePatches: DirectorLivePatch[];
  redesignBlueprints: DirectorBlueprintRecommendation[];
  citedRules: DesignRule[];
}

export interface BuildWholeSiteBriefParams {
  snapshot: VisualScanSnapshot;
  designMd?: string;
  auditScore?: number | null;
  regions?: VisualRegionBox[];
  pageTextSample?: string;
  topIssuesLimit?: number;
}

export interface RedesignPromptOptions {
  lockDesignTokens: boolean;
  keepExistingCopy: boolean;
  includeLiveEdits: boolean;
  customNote?: string;
}

export interface BuildRedesignPromptParams {
  blueprint: SectionBlueprint;
  brief: WholeSiteBrief;
  options: RedesignPromptOptions;
  liveEdits?: EditSession[];
  targetSection?: SiteSectionItem;
}

// ---------------------------------------------------------------------------
// 1. Ordered Section Extraction
// ---------------------------------------------------------------------------

function inferSectionRole(
  region: VisualRegionBox,
  headingText: string | undefined,
  index: number,
  total: number
): SiteSectionRole {
  const splitCamel = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2');
  const hint = `${splitCamel(region.componentName || '')} ${region.tag} ${headingText ?? ''}`.toLowerCase();

  if (region.role === 'navigation' || region.tag === 'nav' || region.tag === 'header') {
    if (/(nav|header|topbar|menu|sidebar)/.test(hint) || region.rect.top < 140) {
      return 'navbar';
    }
  }
  if (region.tag === 'footer' || /\b(footer|site\s*footer|copyright)\b/.test(hint)) {
    return 'footer';
  }
  if (/\b(pricing|plans?|billing|subscription)\b/.test(hint)) return 'pricing';
  if (/\b(testimonial|review|social.?proof|customers?|trusted by|logos?)\b/.test(hint)) {
    return 'testimonials';
  }
  if (/\b(faq|frequently asked|questions?)\b/.test(hint)) return 'faq';
  if (/\b(projects?|portfolio|case.?stud|selected work|work|gallery)\b/.test(hint)) {
    return 'projects';
  }
  if (/\b(features?|capabilit|benefits?|why us|how it works|services?|bento)\b/.test(hint)) {
    return 'features';
  }
  if (region.role === 'hero' || /\bhero\b/.test(hint) || (index <= 1 && region.rect.top < 260)) {
    return 'hero';
  }
  if (region.role === 'cta' && index >= total - 2) return 'footer';
  return 'content';
}

function defaultRoleLabel(role: SiteSectionRole): string {
  switch (role) {
    case 'navbar':
      return 'Navigation';
    case 'hero':
      return 'Hero';
    case 'features':
      return 'Features';
    case 'projects':
      return 'Projects / Work';
    case 'pricing':
      return 'Pricing';
    case 'testimonials':
      return 'Testimonials & Proof';
    case 'faq':
      return 'FAQ';
    case 'footer':
      return 'Footer';
    default:
      return 'Content Section';
  }
}

function findMatchingHeading(
  snapshot: VisualScanSnapshot,
  region: VisualRegionBox
): string | undefined {
  const headings = snapshot.headingOutline;
  if (!headings || headings.length === 0) return undefined;
  const direct = headings.find((h) => h.vreId === region.vreId);
  if (direct?.text) return direct.text.trim();
  return undefined;
}

/**
 * Extracts a top-to-bottom ordered list of page sections with React component names
 * and `_debugSource` file paths when present.
 */
export function extractOrderedSections(
  snapshot: VisualScanSnapshot,
  regions?: VisualRegionBox[]
): SiteSectionItem[] {
  const sourceRegions = (regions && regions.length > 0 ? regions : snapshot.regions) ?? [];
  const seen = new Set<string>();
  const sorted = [...sourceRegions]
    .filter((r) => {
      if (!r || !r.vreId || seen.has(r.vreId)) return false;
      seen.add(r.vreId);
      return true;
    })
    .sort((a, b) => a.rect.top - b.rect.top || a.rect.left - b.rect.left);

  // If no regions were captured, derive lightweight fallback entries from headingOutline
  if (sorted.length === 0 && snapshot.headingOutline && snapshot.headingOutline.length > 0) {
    return snapshot.headingOutline.slice(0, 12).map((h, idx) => {
      const lower = h.text.toLowerCase();
      let role: SiteSectionRole = 'content';
      if (idx === 0 && h.level === 1) role = 'hero';
      else if (/\b(pricing|plans?)\b/.test(lower)) role = 'pricing';
      else if (/\b(projects?|work|portfolio|case stud)\b/.test(lower)) role = 'projects';
      else if (/\b(features?|benefits?|services?)\b/.test(lower)) role = 'features';
      else if (/\b(testimonials?|reviews?|trusted)\b/.test(lower)) role = 'testimonials';
      else if (/\b(faq|questions?)\b/.test(lower)) role = 'faq';
      return {
        vreId: h.vreId,
        role,
        label: h.text.trim() || defaultRoleLabel(role),
        headingText: h.text.trim(),
      };
    });
  }

  return sorted.slice(0, 24).map((region, idx) => {
    const headingText = findMatchingHeading(snapshot, region);
    const role = inferSectionRole(region, headingText, idx, sorted.length);
    const cleanComponent = region.componentName?.trim() || undefined;
    const label = headingText
      ? headingText.slice(0, 48)
      : cleanComponent && cleanComponent !== 'Anonymous'
        ? cleanComponent
        : defaultRoleLabel(role);

    return {
      vreId: region.vreId,
      role,
      label,
      componentName: cleanComponent,
      sourceFile: region.sourceLocation?.fileName ?? null,
      headingText,
      rect: {
        width: Math.round(region.rect.width),
        height: Math.round(region.rect.height),
      },
    };
  });
}

// ---------------------------------------------------------------------------
// 2. Deterministic Archetype Classifier
// ---------------------------------------------------------------------------

interface ArchetypeRuleSpec {
  archetype: WebsiteArchetype;
  keywords: Array<{ term: string; weight: number; label: string }>;
  sectionRoles: Array<{ role: SiteSectionRole; weight: number; label: string }>;
}

const ARCHETYPE_SPECS: readonly ArchetypeRuleSpec[] = [
  {
    archetype: 'saas',
    keywords: [
      { term: 'pricing', weight: 4, label: 'pricing' },
      { term: 'free trial', weight: 5, label: 'free trial' },
      { term: 'start free', weight: 4, label: 'start free CTA' },
      { term: 'plans', weight: 3, label: 'plans' },
      { term: 'saas', weight: 4, label: 'SaaS copy' },
      { term: 'book a demo', weight: 4, label: 'demo CTA' },
      { term: 'integrations', weight: 3, label: 'integrations' },
      { term: 'workflow', weight: 2, label: 'workflow' },
      { term: 'api key', weight: 2, label: 'API workflow' },
      { term: 'sign up', weight: 2, label: 'sign up CTA' },
      { term: 'per month', weight: 3, label: 'monthly billing' },
      { term: '/mo', weight: 3, label: 'monthly price' },
    ],
    sectionRoles: [
      { role: 'pricing', weight: 4, label: 'pricing section' },
      { role: 'features', weight: 2, label: 'features section' },
      { role: 'testimonials', weight: 2, label: 'testimonials section' },
      { role: 'faq', weight: 2, label: 'FAQ section' },
    ],
  },
  {
    archetype: 'portfolio',
    keywords: [
      { term: 'portfolio', weight: 5, label: 'portfolio' },
      { term: 'resume', weight: 5, label: 'resume' },
      { term: 'cv', weight: 3, label: 'CV' },
      { term: 'hire me', weight: 5, label: 'hire me CTA' },
      { term: 'selected work', weight: 4, label: 'selected work' },
      { term: 'projects', weight: 3, label: 'projects' },
      { term: 'case study', weight: 3, label: 'case study' },
      { term: 'product designer', weight: 4, label: 'designer bio' },
      { term: 'software engineer', weight: 4, label: 'engineer bio' },
      { term: 'frontend developer', weight: 4, label: 'developer bio' },
      { term: 'about me', weight: 4, label: 'about me' },
      { term: 'freelance', weight: 3, label: 'freelance' },
    ],
    sectionRoles: [
      { role: 'projects', weight: 4, label: 'projects/work section' },
      { role: 'hero', weight: 1, label: 'hero section' },
    ],
  },
  {
    archetype: 'ecommerce',
    keywords: [
      { term: 'add to cart', weight: 6, label: 'add to cart' },
      { term: 'add to bag', weight: 6, label: 'add to bag' },
      { term: 'checkout', weight: 5, label: 'checkout' },
      { term: 'shopping cart', weight: 5, label: 'shopping cart' },
      { term: 'cart', weight: 3, label: 'cart' },
      { term: 'shop now', weight: 4, label: 'shop now CTA' },
      { term: 'free shipping', weight: 4, label: 'shipping copy' },
      { term: 'in stock', weight: 4, label: 'inventory status' },
      { term: 'buy now', weight: 4, label: 'buy now CTA' },
      { term: 'price', weight: 2, label: 'price' },
      { term: 'size', weight: 2, label: 'variant size' },
      { term: 'store', weight: 2, label: 'storefront' },
    ],
    sectionRoles: [{ role: 'testimonials', weight: 1, label: 'buyer reviews' }],
  },
  {
    archetype: 'dashboard',
    keywords: [
      { term: 'dashboard', weight: 6, label: 'dashboard' },
      { term: 'kpi', weight: 5, label: 'KPIs' },
      { term: 'analytics', weight: 4, label: 'analytics' },
      { term: 'sidebar', weight: 4, label: 'sidebar nav' },
      { term: 'table', weight: 3, label: 'data table' },
      { term: 'metrics', weight: 3, label: 'metrics' },
      { term: 'overview', weight: 2, label: 'overview' },
      { term: 'revenue', weight: 3, label: 'revenue metric' },
      { term: 'active users', weight: 4, label: 'active users metric' },
      { term: 'filter', weight: 2, label: 'filters' },
      { term: 'date range', weight: 4, label: 'date range control' },
      { term: 'export csv', weight: 4, label: 'CSV export' },
    ],
    sectionRoles: [{ role: 'navbar', weight: 1, label: 'app shell nav' }],
  },
  {
    archetype: 'docs',
    keywords: [
      { term: 'documentation', weight: 6, label: 'documentation' },
      { term: 'docs', weight: 4, label: 'docs' },
      { term: 'api reference', weight: 6, label: 'API reference' },
      { term: 'getting started', weight: 5, label: 'getting started guide' },
      { term: 'installation', weight: 4, label: 'installation section' },
      { term: 'guide', weight: 3, label: 'guide' },
      { term: 'sdk', weight: 4, label: 'SDK reference' },
      { term: 'on this page', weight: 5, label: 'sticky TOC' },
      { term: 'quickstart', weight: 4, label: 'quickstart' },
      { term: 'endpoint', weight: 4, label: 'API endpoint' },
      { term: 'npm install', weight: 4, label: 'CLI install' },
      { term: 'changelog', weight: 3, label: 'changelog' },
    ],
    sectionRoles: [{ role: 'content', weight: 1, label: 'article content' }],
  },
  {
    archetype: 'agency',
    keywords: [
      { term: 'agency', weight: 6, label: 'agency' },
      { term: 'studio', weight: 4, label: 'studio' },
      { term: 'our clients', weight: 4, label: 'clients' },
      { term: 'services', weight: 3, label: 'services' },
      { term: 'capabilities', weight: 4, label: 'capabilities' },
      { term: 'book a call', weight: 4, label: 'book a call CTA' },
      { term: 'discovery call', weight: 5, label: 'discovery call' },
      { term: 'our work', weight: 3, label: 'our work' },
      { term: 'case studies', weight: 4, label: 'case studies' },
      { term: 'branding', weight: 3, label: 'branding service' },
      { term: 'we help', weight: 3, label: 'agency positioning' },
      { term: 'retainer', weight: 4, label: 'retainer model' },
    ],
    sectionRoles: [
      { role: 'projects', weight: 2, label: 'case study showcase' },
      { role: 'testimonials', weight: 2, label: 'client testimonials' },
    ],
  },
];

function containsTerm(haystack: string, term: string): boolean {
  if (term.includes(' ') || term.includes('/')) {
    return haystack.includes(term);
  }
  const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(haystack);
}

/**
 * Classifies a website into one of Morph's 6 archetypes deterministically
 * from URL, title, headings, component names, section landmarks, and optional body text.
 */
export function classifyWebsiteArchetype(
  snapshot: VisualScanSnapshot,
  sections: SiteSectionItem[],
  pageTextSample = ''
): ArchetypeClassification {
  const headingsText = (snapshot.headingOutline ?? []).map((h) => h.text).join(' ');
  const sectionText = sections
    .map((s) => `${s.label} ${s.componentName ?? ''} ${s.sourceFile ?? ''} ${s.headingText ?? ''}`)
    .join(' ');
  const regionNames = snapshot.regions.map((r) => `${r.componentName} ${r.role}`).join(' ');
  const haystack = `${snapshot.url} ${snapshot.title} ${headingsText} ${sectionText} ${regionNames} ${pageTextSample}`.toLowerCase();

  const roleSet = new Set(sections.map((s) => s.role));
  const metricCount = snapshot.regions.filter((r) => r.role === 'metric').length;

  const scores = ARCHETYPE_SPECS.map((spec) => {
    let score = 0;
    const reasons: string[] = [];

    for (const kw of spec.keywords) {
      if (containsTerm(haystack, kw.term)) {
        score += kw.weight;
        if (reasons.length < 4) reasons.push(`Detected ${kw.label}`);
      }
    }

    for (const sr of spec.sectionRoles) {
      if (roleSet.has(sr.role)) {
        score += sr.weight;
        if (reasons.length < 4) reasons.push(`Has ${sr.label}`);
      }
    }

    if (spec.archetype === 'dashboard' && metricCount >= 2) {
      score += 5;
      reasons.unshift(`${metricCount} metric regions`);
    }

    return { archetype: spec.archetype, score, reasons };
  }).sort((a, b) => b.score - a.score);

  const top = scores[0];
  const second = scores[1];
  const lead = top.score - (second?.score ?? 0);

  // Clean fallback when page has almost no signal
  if (top.score === 0) {
    return {
      archetype: 'saas',
      confidence: 'low',
      reasons: ['Limited page signal; defaulted to SaaS baseline'],
    };
  }

  let confidence: 'high' | 'medium' | 'low' = 'low';
  if (top.score >= 8 && lead >= 3) confidence = 'high';
  else if (top.score >= 4) confidence = 'medium';

  return {
    archetype: top.archetype,
    confidence,
    reasons: top.reasons.slice(0, 4),
  };
}

// ---------------------------------------------------------------------------
// 3. Whole-Site Brief Builder
// ---------------------------------------------------------------------------

function buildCompactDesignSummary(
  snapshot: VisualScanSnapshot,
  designMd?: string
): string {
  if (designMd && designMd.trim()) {
    // Strip verbose code fences and cap length for prompt token budgets
    const compact = designMd
      .replace(/```[\s\S]*?```/g, '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean)
      .slice(0, 14)
      .join(' | ');
    if (compact.length <= 420) return compact;
    return `${compact.slice(0, 417)}...`;
  }

  const palette = snapshot.palette
    .slice(0, 5)
    .map((p) => `${p.role}:${p.hex}`)
    .join(', ');
  const fonts = Array.from(
    new Set([
      ...snapshot.typography.map((t) => t.fontFamily.split(',')[0].replace(/['"]/g, '').trim()),
      ...(snapshot.assets?.fonts ?? []),
    ])
  )
    .filter(Boolean)
    .slice(0, 2)
    .join(', ');
  const radii = snapshot.radiiScale.slice(0, 3).join('/');

  const parts: string[] = [];
  if (palette) parts.push(`Palette: ${palette}`);
  if (fonts) parts.push(`Fonts: ${fonts}`);
  if (snapshot.h1BodyRatio > 0) parts.push(`H1/Body: ${snapshot.h1BodyRatio.toFixed(1)}x`);
  if (radii) parts.push(`Radii: ${radii}`);
  if (snapshot.spacingScale.length > 0) {
    parts.push(`Spacing: ${snapshot.spacingScale.slice(0, 5).join('/')}`);
  }
  return parts.join(' · ') || 'No extracted design tokens yet.';
}

function severityRank(severity: VisualAuditIssue['severity']): number {
  if (severity === 'high') return 0;
  if (severity === 'medium') return 1;
  return 2;
}

function hexToHslSaturation(hex: string): { hue: number; sat: number; light: number } | null {
  const clean = hex.trim().replace(/^#/, '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const r = parseInt(full.slice(0, 2), 16) / 255;
  const g = parseInt(full.slice(2, 4), 16) / 255;
  const b = parseInt(full.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const light = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { hue: 0, sat: 0, light };
  const sat = light > 0.5 ? d / (2 - max - min) : d / (max + min);
  let hue = 0;
  if (max === r) hue = ((g - b) / d + (g < b ? 6 : 0)) * 60;
  else if (max === g) hue = ((b - r) / d + 2) * 60;
  else hue = ((r - g) / d + 4) * 60;
  return { hue, sat, light };
}

/**
 * Deterministically infers the site's visual mood and spacing density from
 * extracted fonts, palette hexes, and archetype (zero DOM cost, zero AI calls).
 */
export function inferVisualSignature(
  brief: Pick<WholeSiteBrief, 'fontFamilies' | 'paletteHexes' | 'archetype'>
): VisualSignature {
  const fontsLower = brief.fontFamilies.map((f) => f.toLowerCase()).join(' ');
  const hslColors = brief.paletteHexes
    .map(hexToHslSaturation)
    .filter((c): c is { hue: number; sat: number; light: number } => c !== null);

  const vibrantColors = hslColors.filter(
    (c) => c.sat >= 0.6 && c.light >= 0.2 && c.light <= 0.85
  );
  const distinctVibrantHues = new Set(vibrantColors.map((c) => Math.round(c.hue / 30)));
  const hasWarmPaper = hslColors.some(
    (c) => c.light >= 0.88 && c.sat >= 0.08 && c.sat <= 0.45 && c.hue >= 20 && c.hue <= 60
  );
  const isDarkPalette =
    hslColors.length > 0 && hslColors[0].light < 0.22;

  // 1. Spacing density from archetype
  const density: VisualSignature['density'] =
    brief.archetype === 'dashboard' || brief.archetype === 'docs'
      ? 'compact'
      : brief.archetype === 'portfolio' || brief.archetype === 'agency'
        ? 'airy'
        : 'balanced';

  // 2. Aesthetic mood from typography, palette chroma, and archetype
  const hasSerifFont =
    /\b(serif|georgia|garamond|playfair|merriweather|lora|fraunces|newsreader|cormorant|times|baskerville|instrument serif|libre baskerville|source serif|eb garamond)\b/.test(
      fontsLower
    );
  const hasTechFont =
    /\b(mono|jetbrains|fira code|ibm plex|source code|menlo|consolas|space grotesk|geist|roboto mono|inconsolata|berkeley)\b/.test(
      fontsLower
    );
  const hasPlayfulFont =
    /\b(poppins|quicksand|nunito|fredoka|bricolage|plus jakarta|syne|outfit|rubik|comfortaa|baloo|sora)\b/.test(
      fontsLower
    );

  let aesthetic: VisualSignature['aesthetic'] = 'minimal';
  if (hasSerifFont || (hasWarmPaper && (brief.archetype === 'portfolio' || brief.archetype === 'agency'))) {
    aesthetic = 'editorial';
  } else if (hasTechFont || brief.archetype === 'dashboard' || brief.archetype === 'docs') {
    aesthetic = 'technical';
  } else if (
    hasPlayfulFont ||
    (distinctVibrantHues.size >= 2 && (brief.archetype === 'ecommerce' || brief.archetype === 'agency'))
  ) {
    aesthetic = 'playful';
  } else {
    aesthetic = 'minimal';
  }

  const fontHint = brief.fontFamilies[0] ? `${brief.fontFamilies[0]} typography` : 'system typography';
  const toneHint = isDarkPalette
    ? 'dark high-contrast surfaces'
    : hasWarmPaper
      ? 'warm paper neutrals'
      : distinctVibrantHues.size >= 2
        ? 'expressive multi-accent palette'
        : 'restrained neutral palette';

  const summary = `${aesthetic[0].toUpperCase()}${aesthetic.slice(1)} aesthetic with ${density} spacing, driven by ${fontHint} and ${toneHint}.`;

  return { density, aesthetic, summary };
}

/**
 * Combines snapshot telemetry, section map, archetype classification, DESIGN.md summary,
 * visual signature, and audit counts into a compact `WholeSiteBrief`.
 */
export function buildWholeSiteBrief(params: BuildWholeSiteBriefParams): WholeSiteBrief {
  const { snapshot, designMd, auditScore = null, regions, pageTextSample, topIssuesLimit = 6 } = params;
  const sections = extractOrderedSections(snapshot, regions);
  const classification = classifyWebsiteArchetype(snapshot, sections, pageTextSample);

  const paletteHexes = Array.from(
    new Set(snapshot.palette.map((p) => p.hex.toUpperCase()).filter(Boolean))
  ).slice(0, 8);

  const fontFamilies = Array.from(
    new Set([
      ...snapshot.typography.map((t) => t.fontFamily.split(',')[0].replace(/['"]/g, '').trim()),
      ...(snapshot.assets?.fonts ?? []),
    ])
  )
    .filter(Boolean)
    .slice(0, 4);

  const counts = {
    contrast: 0,
    overflow: 0,
    typography: 0,
    tapTarget: 0,
    total: snapshot.auditIssues.length,
  };

  for (const issue of snapshot.auditIssues) {
    if (issue.category === 'contrast') counts.contrast++;
    else if (issue.category === 'overflow') counts.overflow++;
    else if (issue.category === 'typography') counts.typography++;
    else if (issue.category === 'tap-target') counts.tapTarget++;
  }

  const topAuditIssues = [...snapshot.auditIssues]
    .sort((a, b) => severityRank(a.severity) - severityRank(b.severity))
    .slice(0, topIssuesLimit)
    .map((issue) => ({
      id: issue.id,
      title: issue.title,
      severity: issue.severity,
      vreId: issue.vreId,
    }));

  const visualSignature = inferVisualSignature({
    archetype: classification.archetype,
    paletteHexes,
    fontFamilies,
  });

  return {
    url: snapshot.url,
    title: snapshot.title,
    archetype: classification.archetype,
    archetypeConfidence: classification.confidence,
    archetypeReasons: classification.reasons,
    sections,
    designMdSummary: buildCompactDesignSummary(snapshot, designMd),
    paletteHexes,
    fontFamilies,
    visualSignature,
    auditScore,
    auditIssueCounts: counts,
    topAuditIssues,
  };
}

// ---------------------------------------------------------------------------
// 4. Deterministic Offline Design Director Plan (Track A + Track B)
// ---------------------------------------------------------------------------

const ARCHETYPE_EXPECTED_SECTIONS: Record<WebsiteArchetype, SiteSectionRole[]> = {
  portfolio: ['hero', 'projects', 'footer'],
  saas: ['hero', 'testimonials', 'features', 'pricing', 'footer'],
  ecommerce: ['navbar', 'hero', 'testimonials', 'footer'],
  dashboard: ['navbar', 'hero', 'content'],
  docs: ['navbar', 'content', 'footer'],
  agency: ['hero', 'projects', 'testimonials', 'footer'],
};

function findPrimaryHexContrastFix(paletteHexes: string[]): string {
  // Choose dark crisp ink when the dominant canvas looks bright, else light ink
  const first = paletteHexes[0]?.replace('#', '') ?? '';
  if (first.length === 6) {
    const r = parseInt(first.slice(0, 2), 16);
    const g = parseInt(first.slice(2, 4), 16);
    const b = parseInt(first.slice(4, 6), 16);
    const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    return lum >= 0.5 ? '#0F172A' : '#F8FAFC';
  }
  return '#0F172A';
}

function buildTrackAPatches(
  brief: WholeSiteBrief,
  editedVreIds: Set<string>,
  polishFindings: PolishFinding[] = []
): DirectorLivePatch[] {
  const patches: DirectorLivePatch[] = [];
  const heroSection = brief.sections.find((s) => s.role === 'hero');
  const contrastInk = findPrimaryHexContrastFix(brief.paletteHexes);

  // 1. Contrast fixes (WCAG AA Contrast)
  if (brief.auditIssueCounts.contrast > 0) {
    const targetIssue = brief.topAuditIssues.find(
      (i) => /contrast/i.test(i.title) && (!i.vreId || !editedVreIds.has(i.vreId))
    );
    const raw: Record<string, string> = {
      color: contrastInk,
    };
    const healed = autoHealCssOverrides(raw);
    patches.push({
      id: 'patch-contrast-aa',
      vreId: targetIssue?.vreId,
      category: 'contrast',
      title: `Strengthen low-contrast copy (${brief.auditIssueCounts.contrast} found)`,
      law: 'WCAG AA Contrast',
      rationale:
        `Raises foreground luminance contrast to meet >=${WCAG_AA_BODY_RATIO}:1 body / >=${WCAG_AA_LARGE_RATIO}:1 large text legibility thresholds.`,
      cssOverrides: healed.cssOverrides,
      healedReasons: healed.healedReasons,
    });
  }

  // 2. Tap target fixes (Fitts's Law)
  if (brief.auditIssueCounts.tapTarget > 0) {
    const targetIssue = brief.topAuditIssues.find(
      (i) => /tap|touch|target|small button/i.test(i.title) && (!i.vreId || !editedVreIds.has(i.vreId))
    );
    const raw: Record<string, string> = {
      display: 'inline-flex',
      alignItems: 'center',
      minHeight: `${MIN_TAP_TARGET_PX}px`,
      height: 'auto',
      paddingTop: '10px',
      paddingBottom: '10px',
      paddingLeft: '20px',
      paddingRight: '20px',
    };
    let targetEl: HTMLElement | null = null;
    if (
      targetIssue?.vreId &&
      typeof document !== 'undefined' &&
      typeof window !== 'undefined'
    ) {
      const escaped =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(targetIssue.vreId)
          : targetIssue.vreId.replace(/["\\]/g, '\\$&');
      targetEl = document.querySelector<HTMLElement>(`[data-vre-id="${escaped}"]`);
      if (targetEl) {
        const cs = window.getComputedStyle(targetEl);
        const maxH = parseFloat(cs.maxHeight);
        if (cs.maxHeight && cs.maxHeight !== 'none' && Number.isFinite(maxH) && maxH < MIN_TAP_TARGET_PX) {
          raw.maxHeight = 'none';
        }
      }
    }
    const healed = autoHealCssOverrides(raw, targetEl);
    patches.push({
      id: 'patch-tap-target',
      vreId: targetIssue?.vreId,
      category: 'tap-target',
      title: `Expand compact hit targets to ≥${MIN_TAP_TARGET_PX}px (${brief.auditIssueCounts.tapTarget} found)`,
      law: "Fitts's Law",
      rationale:
        `Brings interactive buttons and links up to comfortable ${MIN_TAP_TARGET_PX}px touch height with balanced optical padding.`,
      cssOverrides: healed.cssOverrides,
      healedReasons: healed.healedReasons,
    });
  }

  // 3. Typography scale fixes (Modular Type Scale)
  if (brief.auditIssueCounts.typography > 0) {
    const targetIssue = brief.topAuditIssues.find(
      (i) =>
        /type|font|heading|h1|scale|measure/i.test(i.title) &&
        (!i.vreId || !editedVreIds.has(i.vreId))
    );
    const raw: Record<string, string> = {
      fontSize: '40px',
      lineHeight: '1.1',
      letterSpacing: '-0.025em',
      fontWeight: '600',
    };
    const healed = autoHealCssOverrides(raw);
    patches.push({
      id: 'patch-type-scale',
      vreId: targetIssue?.vreId ?? heroSection?.vreId,
      category: 'typography',
      title: `Restore H1-to-body modular hierarchy (${brief.auditIssueCounts.typography} found)`,
      law: 'Modular Type Scale',
      rationale:
        'Tightens display tracking and establishes clear >=2x headline-to-body separation for instant scannability.',
      cssOverrides: healed.cssOverrides,
      healedReasons: healed.healedReasons,
    });
  }

  // 4. Mobile overflow fixes (Zero Mobile Overflow)
  if (brief.auditIssueCounts.overflow > 0) {
    const targetIssue = brief.topAuditIssues.find(
      (i) => /overflow|scroll|clip/i.test(i.title) && (!i.vreId || !editedVreIds.has(i.vreId))
    );
    const raw: Record<string, string> = {
      maxWidth: '100%',
      minWidth: '0px',
      boxSizing: 'border-box',
    };
    const healed = autoHealCssOverrides(raw);
    patches.push({
      id: 'patch-mobile-overflow',
      vreId: targetIssue?.vreId,
      category: 'overflow',
      title: `Clamp horizontal overflow on mobile (${brief.auditIssueCounts.overflow} found)`,
      law: 'Zero Mobile Overflow',
      rationale:
        'Prevents fixed-width children from pushing past the viewport edge on 375-390px screens.',
      cssOverrides: healed.cssOverrides,
      healedReasons: healed.healedReasons,
    });
  }

  // 5. Micro-craft polish findings (live Track A only, e.g., when auditScore >= 85)
  const livePolishFindings = polishFindings.filter(
    (f) => f.track === 'live' && f.cssOverrides && Object.keys(f.cssOverrides).length > 0
  );
  for (const finding of livePolishFindings.slice(0, 4)) {
    if (finding.vreId && editedVreIds.has(finding.vreId)) continue;
    const healed = autoHealCssOverrides(finding.cssOverrides!);
    patches.push({
      id: finding.id,
      vreId: finding.vreId,
      category: finding.category === 'motion' ? 'motion' : 'polish',
      title: finding.title,
      law: finding.lawBadge,
      rationale:
        finding.detail ||
        `Pre-publish craft polish guided by ${finding.lawBadge}.`,
      cssOverrides: healed.cssOverrides,
      healedReasons: healed.healedReasons,
    });
  }

  // Quiet craft fallback if site passed all automated checks and no live polish fixes triggered
  if (patches.length === 0) {
    const healed = autoHealCssOverrides({
      paddingTop: '12px',
      paddingBottom: '12px',
      paddingLeft: '24px',
      paddingRight: '24px',
      borderRadius: '12px',
    });
    patches.push({
      id: 'patch-optical-rhythm',
      vreId: undefined,
      category: 'spacing',
      title: 'Optical 2:1 CTA padding & 4px rhythm polish',
      law: 'Optical Button Padding (2:1)',
      rationale:
        'Audit passed with zero critical defects; apply crisp 2:1 horizontal-to-vertical padding on the primary CTA for extra poise.',
      cssOverrides: healed.cssOverrides,
      healedReasons: healed.healedReasons,
    });
  }

  return patches;
}

function selectTrackBBlueprints(brief: WholeSiteBrief): DirectorBlueprintRecommendation[] {
  const presentRoles = new Set(brief.sections.map((s) => s.role));
  const expected = ARCHETYPE_EXPECTED_SECTIONS[brief.archetype] ?? ['hero', 'footer'];
  const recommendations: DirectorBlueprintRecommendation[] = [];
  const usedIds = new Set<string>();

  // First prioritize missing high-value sections for the detected archetype
  for (const role of expected) {
    if (recommendations.length >= 2) break;
    if (presentRoles.has(role)) continue;

    const match = SECTION_BLUEPRINTS.find(
      (bp) =>
        !usedIds.has(bp.id) &&
        bp.targetSection === role &&
        bp.archetypes.includes(brief.archetype)
    );
    if (match) {
      usedIds.add(match.id);
      recommendations.push({
        blueprint: match,
        reason: `Your ${brief.archetype} page is missing a dedicated ${role} section; adding ${match.name} closes a key conversion or scan gap.`,
        isMissingSection: true,
      });
    }
  }

  // Fill remaining slots (up to 2 total) with highest-leverage structural upgrades for existing sections
  if (recommendations.length < 2) {
    const candidates = SECTION_BLUEPRINTS.filter(
      (bp) => !usedIds.has(bp.id) && bp.archetypes.includes(brief.archetype)
    );
    for (const bp of candidates) {
      if (recommendations.length >= 2) break;
      const targetSection = brief.sections.find((s) => s.role === bp.targetSection);
      usedIds.add(bp.id);
      recommendations.push({
        blueprint: bp,
        reason: targetSection
          ? `Upgrade "${targetSection.label}" using ${bp.name} for stronger ${brief.archetype} hierarchy.`
          : `Apply ${bp.name} to sharpen your ${brief.archetype} layout structure.`,
        targetSection,
        isMissingSection: !targetSection,
      });
    }
  }

  return recommendations;
}

/**
 * Deterministic zero-API-key Design Director fallback producing:
 * - Track A (`livePatches`): safe auto-healed CSS fixes tagged with exact law names
 * - Track B (`redesignBlueprints`): 1-2 structural section redesign recommendations
 */
export function buildOfflineDesignDirectorPlan(
  brief: WholeSiteBrief,
  liveEdits: EditSession[] = [],
  polishFindings?: PolishFinding[]
): OfflineDesignDirectorPlan {
  const auditTags: string[] = [];
  if (brief.auditIssueCounts.contrast > 0) auditTags.push('contrast');
  if (brief.auditIssueCounts.overflow > 0) auditTags.push('overflow');
  if (brief.auditIssueCounts.typography > 0) auditTags.push('typography');
  if (brief.auditIssueCounts.tapTarget > 0) auditTags.push('tap-target');

  const editedVreIds = new Set(liveEdits.filter((e) => e.enabled).map((e) => e.vreId));
  const knowledge = selectRelevantDesignRules({
    archetype: brief.archetype,
    auditTags,
    auditScore: brief.auditScore,
    maxRules: 6,
    maxBlueprints: 2,
  });

  const resolvedPolishFindings =
    polishFindings ??
    (brief.auditScore !== null && brief.auditScore >= 85 && typeof document !== 'undefined'
      ? runPolishAudit(document)
      : []);

  const livePatches = buildTrackAPatches(brief, editedVreIds, resolvedPolishFindings);
  const redesignBlueprints = selectTrackBBlueprints(brief);

  const issueNote =
    brief.auditIssueCounts.total > 0
      ? `${brief.auditIssueCounts.total} audit issue${brief.auditIssueCounts.total === 1 ? '' : 's'} detected`
      : 'no critical audit issues detected';

  const summary = `Classified as ${brief.archetype} (${brief.archetypeConfidence} confidence) with ${brief.sections.length} section${brief.sections.length === 1 ? '' : 's'} and ${issueNote}. Generated ${livePatches.length} safe live CSS fix${livePatches.length === 1 ? '' : 'es'} and ${redesignBlueprints.length} structural blueprint${redesignBlueprints.length === 1 ? '' : 's'}.`;

  return {
    archetype: brief.archetype,
    summary,
    livePatches,
    redesignBlueprints,
    citedRules: knowledge.rules,
  };
}

// ---------------------------------------------------------------------------
// 5. Redesign Prompt Markdown Generator (Cursor / Claude Code / Lovable)
// ---------------------------------------------------------------------------

function formatLiveEditBullet(edit: EditSession): string {
  const target = edit.target.component_name || edit.vreId;
  const file = edit.target.source_file
    ? ` (${edit.target.source_file}${edit.target.source_line ? `:${edit.target.source_line}` : ''})`
    : '';
  const changes: string[] = [];

  if (edit.textDelta) {
    changes.push(`text: "${edit.textDelta.before}" → "${edit.textDelta.after}"`);
  }
  const stylePairs = Object.entries(edit.overrides).slice(0, 8);
  if (stylePairs.length > 0) {
    changes.push(`css: ${stylePairs.map(([k, v]) => `${k}: ${v}`).join('; ')}`);
  }
  if (edit.userIntentNote?.trim()) {
    changes.push(`note: "${edit.userIntentNote.trim()}"`);
  }

  return `- **${target}**${file}: ${changes.join(' | ') || 'updated in live Studio'}`;
}

/**
 * Generates a clean, ready-to-paste Markdown prompt for Cursor, Claude Code,
 * or Lovable combining DESIGN.md tokens, exact React source file(s), cited UX laws,
 * optional live Studio edits, and step-by-step JSX/Tailwind restructure instructions.
 */
export function buildRedesignPromptMarkdown(params: BuildRedesignPromptParams): string {
  const { blueprint, brief, options, liveEdits = [], targetSection } = params;
  const resolvedTarget =
    targetSection ?? brief.sections.find((s) => s.role === blueprint.targetSection);

  const vs = brief.visualSignature ?? inferVisualSignature(brief);
  const lines: string[] = [
    `# Redesign Brief: ${blueprint.name}`,
    '',
    `- **Site**: ${brief.title || brief.url} (\`${brief.url}\`)`,
    `- **Archetype**: \`${brief.archetype}\` (${brief.archetypeConfidence} confidence)`,
    `- **Visual Signature**: \`${vs.aesthetic}\` aesthetic · \`${vs.density}\` density — ${vs.summary}`,
    `- **Target Section**: ${resolvedTarget ? `${resolvedTarget.label} (\`${resolvedTarget.role}\`)` : `New \`${blueprint.targetSection}\` section`}`,
  ];

  // Exact React source file(s)
  const sourceFiles = new Set<string>();
  if (resolvedTarget?.sourceFile) {
    sourceFiles.add(
      resolvedTarget.componentName
        ? `${resolvedTarget.sourceFile} (<${resolvedTarget.componentName} />)`
        : resolvedTarget.sourceFile
    );
  }
  if (options.includeLiveEdits) {
    for (const edit of liveEdits) {
      if (edit.enabled && edit.target.source_file) {
        const line = edit.target.source_line ? `:${edit.target.source_line}` : '';
        sourceFiles.add(`${edit.target.source_file}${line} (<${edit.target.component_name} />)`);
      }
    }
  }

  if (sourceFiles.size > 0) {
    lines.push('- **Source File(s)**:');
    for (const f of sourceFiles) {
      lines.push(`  - \`${f}\``);
    }
  }

  // Design tokens lock
  if (options.lockDesignTokens) {
    lines.push('', '## Locked Design Tokens (DESIGN.md)');
    lines.push(`- ${brief.designMdSummary}`);
    if (brief.paletteHexes.length > 0) {
      lines.push(`- Palette: ${brief.paletteHexes.map((h) => `\`${h}\``).join(', ')}`);
    }
    if (brief.fontFamilies.length > 0) {
      lines.push(`- Typography: ${brief.fontFamilies.map((f) => `\`${f}\``).join(', ')}`);
    }
    lines.push('- Preserve these existing color, font, and radius tokens; do not invent unrelated themes.');
  }

  // Copy guardrail
  if (options.keepExistingCopy) {
    lines.push('', '## Content Constraint');
    lines.push('- Keep all existing headings, body copy, and CTA wording verbatim unless reordering improves clarity.');
  }

  // Live Studio hand-tweaked edits
  const activeEdits = liveEdits.filter((e) => e.enabled);
  if (options.includeLiveEdits && activeEdits.length > 0) {
    lines.push('', '## Live Studio Edits to Preserve & Merge');
    lines.push('Apply these hand-tuned visual adjustments alongside the structural refactor:');
    for (const edit of activeEdits.slice(0, 12)) {
      lines.push(formatLiveEditBullet(edit));
    }
  }

  // Custom note
  if (options.customNote && options.customNote.trim()) {
    lines.push('', '## Additional Direction');
    lines.push(options.customNote.trim());
  }

  // Cited UX laws
  lines.push('', '## Cited UX Laws & Principles');
  for (const law of blueprint.citedLaws) {
    lines.push(`- **${law}**`);
  }

  // Step-by-step JSX/Tailwind instructions
  lines.push(
    '',
    '## Before → After Architecture',
    `- **Before**: ${blueprint.beforePattern}`,
    `- **After**: ${blueprint.afterStructure}`,
    `- **Layout Spec**: ${blueprint.layoutSpec}`,
    '',
    '## Step-by-Step JSX & Tailwind Restructure',
    `1. Open ${resolvedTarget?.sourceFile ? `\`${resolvedTarget.sourceFile}\`` : `the target \`${blueprint.targetSection}\` component`} and inspect its current wrapper and child slots.`,
    `2. Replace the legacy structure with: ${blueprint.afterStructure}`,
    `3. Apply the responsive layout spec (\`${blueprint.layoutSpec}\`) and verify zero horizontal overflow at 375px mobile width.`,
    '4. Ensure interactive controls meet >=44px hit height, visible focus-visible rings, and WCAG AA contrast.',
    '5. Reuse these Tailwind utility hints where compatible with the project design tokens:'
  );

  for (const hint of blueprint.tailwindHints) {
    lines.push(`   - \`${hint}\``);
  }

  return lines.join('\n');
}
