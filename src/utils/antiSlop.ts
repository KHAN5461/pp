import type { LayoutProposal, PageSkeleton, VisualScanSnapshot } from '../types/editor';

export type TastePresetId =
  | 'linear-craft'
  | 'vercel-mono'
  | 'editorial-swiss'
  | 'stripe-crisp'
  | 'bento-minimal'
  | 'custom';

export interface AiTasteProfile {
  preset: TastePresetId;
  antiSlopRules: string[];
  customPrompt: string;
}

export interface TastePreset {
  id: TastePresetId;
  label: string;
  tagline: string;
  prompt: string;
  styleTargets: {
    cardRadius: string;
    cardPadding: string;
    borderWidth: string;
    headingTracking: string;
    sectionGap: string;
  };
  suggestedRules: string[];
}

export const DEFAULT_ANTI_SLOP_RULES: string[] = [
  'Remove generic purple/pink gradients and heavy neon glow shadows',
  'Prefer 1px hairline borders and restrained neutral surface elevation',
  'Enforce consistent 4px/8px spacing cadence and balanced card padding',
  'Ensure WCAG AA (>= 4.5:1) text contrast and crisp heading tracking',
  'Tighten above-the-fold hero height so primary CTA sits cleanly in view',
  'Avoid excessive pill badges and oversized rounded-3xl card containers',
  'Cut generic AI buzzword copy (unleash, revolutionize, supercharge, seamlessly)',
  'Limit typeface families to 2 plus monospace with strong H1/body hierarchy',
];

export const TASTE_PRESETS: TastePreset[] = [
  {
    id: 'linear-craft',
    label: 'Linear Craft',
    tagline: 'Calm dark surfaces · 1px hairlines',
    prompt:
      'High-craft neutral surfaces, 1px hairline borders, tight heading tracking (-0.025em), tabular numbers, single crisp indigo accent.',
    styleTargets: {
      cardRadius: '12px',
      cardPadding: '24px',
      borderWidth: '1px',
      headingTracking: '-0.025em',
      sectionGap: '16px',
    },
    suggestedRules: DEFAULT_ANTI_SLOP_RULES.slice(0, 6),
  },
  {
    id: 'vercel-mono',
    label: 'Vercel Mono',
    tagline: 'Stark monochrome · zero shadow clutter',
    prompt:
      'Stark monochrome contrast, Geist/Inter typography, subtle 1px borders, zero drop-shadow clutter, generous negative space.',
    styleTargets: {
      cardRadius: '8px',
      cardPadding: '24px',
      borderWidth: '1px',
      headingTracking: '-0.03em',
      sectionGap: '20px',
    },
    suggestedRules: [
      DEFAULT_ANTI_SLOP_RULES[0],
      DEFAULT_ANTI_SLOP_RULES[1],
      DEFAULT_ANTI_SLOP_RULES[3],
      DEFAULT_ANTI_SLOP_RULES[5],
    ],
  },
  {
    id: 'editorial-swiss',
    label: 'Swiss Editorial',
    tagline: 'Strong type scale · sharp 8px grid',
    prompt:
      'Strong typographic hierarchy (H1 >= 2.5x body), asymmetric 12-column grid rhythm, restrained 8px radii, high-contrast ink.',
    styleTargets: {
      cardRadius: '8px',
      cardPadding: '20px',
      borderWidth: '1px',
      headingTracking: '-0.02em',
      sectionGap: '24px',
    },
    suggestedRules: [
      DEFAULT_ANTI_SLOP_RULES[2],
      DEFAULT_ANTI_SLOP_RULES[3],
      DEFAULT_ANTI_SLOP_RULES[6],
      DEFAULT_ANTI_SLOP_RULES[7],
    ],
  },
  {
    id: 'stripe-crisp',
    label: 'Stripe Crisp',
    tagline: 'Clean elevation · refined color discipline',
    prompt:
      'Balanced light/dark surfaces, crisp 10px radii, restrained micro-elevation, structured feature columns, clear primary CTA contrast.',
    styleTargets: {
      cardRadius: '10px',
      cardPadding: '24px',
      borderWidth: '1px',
      headingTracking: '-0.02em',
      sectionGap: '20px',
    },
    suggestedRules: [
      DEFAULT_ANTI_SLOP_RULES[0],
      DEFAULT_ANTI_SLOP_RULES[2],
      DEFAULT_ANTI_SLOP_RULES[3],
      DEFAULT_ANTI_SLOP_RULES[4],
    ],
  },
  {
    id: 'bento-minimal',
    label: 'Bento Minimal',
    tagline: 'Modular asymmetric cards · quiet density',
    prompt:
      'Modular bento grid with one clear hero focal tile, quiet surface contrast, uniform 14px corners, consistent 16px inner gutters.',
    styleTargets: {
      cardRadius: '14px',
      cardPadding: '20px',
      borderWidth: '1px',
      headingTracking: '-0.02em',
      sectionGap: '16px',
    },
    suggestedRules: [
      DEFAULT_ANTI_SLOP_RULES[0],
      DEFAULT_ANTI_SLOP_RULES[1],
      DEFAULT_ANTI_SLOP_RULES[2],
      DEFAULT_ANTI_SLOP_RULES[5],
    ],
  },
  {
    id: 'custom',
    label: 'Custom',
    tagline: 'Your own house rules',
    prompt: '',
    styleTargets: {
      cardRadius: '12px',
      cardPadding: '24px',
      borderWidth: '1px',
      headingTracking: '-0.02em',
      sectionGap: '16px',
    },
    suggestedRules: DEFAULT_ANTI_SLOP_RULES.slice(0, 4),
  },
];

export type SlopCategory =
  | 'heavy-glow'
  | 'gradient-overuse'
  | 'pill-overload'
  | 'radius-drift'
  | 'tight-padding'
  | 'weak-hierarchy'
  | 'buzzword-copy'
  | 'overflow';

export interface SlopIssue {
  id: string;
  category: SlopCategory;
  severity: 'high' | 'medium' | 'low';
  label: string;
  detail: string;
  vreId?: string;
  componentName?: string;
  snippet?: string;
  quickFix?: Record<string, string>;
}

const AI_BUZZWORD_RE =
  /\b(unleash|revolutionize|supercharge|game-?changing|cutting-?edge|next-?gen(?:eration)?|seamlessly|elevate your|empower your|transform the way|unlock the power|reimagine)\b/i;

const SLOP_GRADIENT_RE =
  /linear-gradient|radial-gradient/i;

const SLOP_GRADIENT_HUE_RE =
  /(purple|violet|fuchsia|pink|magenta|indigo|rgb\(\s*(?:1[2-9]\d|2\d\d)\s*,\s*(?:[0-9]{1,2}|1[0-2]\d)\s*,\s*(?:1[7-9]\d|2\d\d)|#(a855f7|9333ea|8b5cf6|7c3aed|ec4899|d946ef|c084fc|f472b6|6366f1))/i;

function parsePxNumber(val: string | undefined): number {
  if (!val) return 0;
  const m = val.match(/-?\d+(?:\.\d+)?/);
  return m ? parseFloat(m[0]) : 0;
}

function getPresetTargets(taste: AiTasteProfile): TastePreset['styleTargets'] {
  return (
    TASTE_PRESETS.find((p) => p.id === taste.preset)?.styleTargets ??
    TASTE_PRESETS[0].styleTargets
  );
}

/**
 * Checks a live document for concrete visual & copy AI-slop tells.
 * Returns actionable issues with one-click live CSS quickFixes where safe.
 */
export function scanLiveDomSlop(
  doc: Document,
  taste: AiTasteProfile
): SlopIssue[] {
  const issues: SlopIssue[] = [];
  const targets = getPresetTargets(taste);
  const seenKey = new Set<string>();
  const pushUnique = (issue: SlopIssue) => {
    const key = `${issue.category}:${issue.vreId || issue.snippet || issue.label}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    issues.push(issue);
  };

  let idCounter = 0;
  const ensureVreId = (el: HTMLElement): string => {
    const existing = el.getAttribute('data-vre-id');
    if (existing) return existing;
    idCounter += 1;
    const id = `vre-slop-${idCounter}`;
    el.setAttribute('data-vre-id', id);
    return id;
  };

  const candidates = Array.from(
    doc.querySelectorAll<HTMLElement>(
      'section, article, div, header, h1, h2, p, span, a'
    )
  )
    .filter((el) => {
      if (el.closest('#visual-react-editor-root') || el.closest('[data-morph-ignore="true"]')) {
        return false;
      }
      const r = el.getBoundingClientRect();
      return r.width > 16 && r.height > 12;
    })
    .slice(0, 140);

  let pillContainers = 0;
  const pillEls: HTMLElement[] = [];

  for (const el of candidates) {
    const tag = el.tagName.toLowerCase();
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const isCardLike =
      tag === 'article' ||
      (tag === 'div' &&
        rect.width >= 180 &&
        rect.height >= 90 &&
        (cs.borderWidth !== '0px' || cs.backgroundColor !== 'rgba(0, 0, 0, 0)'));

    // 1. Heavy glow shadows
    if (cs.boxShadow && cs.boxShadow !== 'none') {
      const blurMatch = cs.boxShadow.match(/(\d+(?:\.\d+)?)px\s+(?:(?:-?\d+(?:\.\d+)?)px\s+)?/);
      const allPx = Array.from(cs.boxShadow.matchAll(/(\d+(?:\.\d+)?)px/g)).map((m) => parseFloat(m[1]));
      const maxBlur = allPx.length >= 3 ? Math.max(...allPx.slice(2, 4)) : blurMatch ? parseFloat(blurMatch[1]) : 0;
      const hasColoredGlow =
        SLOP_GRADIENT_HUE_RE.test(cs.boxShadow) ||
        /rgba?\(\s*(?!0,\s*0,\s*0)\d+,\s*\d+,\s*\d+,\s*0?\.[2-9]/.test(cs.boxShadow);
      if (maxBlur >= 22 && hasColoredGlow) {
        const vreId = ensureVreId(el);
        pushUnique({
          id: `slop-glow-${vreId}`,
          category: 'heavy-glow',
          severity: 'high',
          label: 'Neon / heavy glow shadow',
          detail: `Strong blurred glow (${Math.round(maxBlur)}px) feels synthetic. Replace with a crisp ${targets.borderWidth} hairline border.`,
          vreId,
          componentName: el.getAttribute('data-component') || tag,
          quickFix: {
            boxShadow: 'none',
            borderWidth: targets.borderWidth,
            borderStyle: 'solid',
          },
        });
      }
    }

    // 2. Generic purple/pink/indigo gradients
    if (
      cs.backgroundImage &&
      SLOP_GRADIENT_RE.test(cs.backgroundImage) &&
      SLOP_GRADIENT_HUE_RE.test(cs.backgroundImage) &&
      (tag === 'section' || tag === 'header' || tag === 'h1' || isCardLike)
    ) {
      const vreId = ensureVreId(el);
      pushUnique({
        id: `slop-grad-${vreId}`,
        category: 'gradient-overuse',
        severity: 'high',
        label: 'Generic purple/indigo gradient',
        detail: 'Overused AI-default gradient surface. Calm it to a clean neutral surface for higher product craft.',
        vreId,
        componentName: el.getAttribute('data-component') || tag,
        quickFix:
          tag === 'h1'
            ? { backgroundImage: 'none', WebkitTextFillColor: 'currentColor' }
            : { backgroundImage: 'none' },
      });
    }

    // 3. Oversized card radii (>= 22px)
    const radiusPx = parsePxNumber(cs.borderRadius);
    if (isCardLike && radiusPx >= 22 && radiusPx < 99) {
      const vreId = ensureVreId(el);
      pushUnique({
        id: `slop-rad-${vreId}`,
        category: 'radius-drift',
        severity: 'medium',
        label: `Oversized card radius (${Math.round(radiusPx)}px)`,
        detail: `Normalize card corners to ${targets.cardRadius} to match the ${taste.preset} preset.`,
        vreId,
        componentName: el.getAttribute('data-component') || tag,
        quickFix: { borderRadius: targets.cardRadius },
      });
    }

    // 4. Pill overload on non-button containers
    if (radiusPx >= 99 && tag !== 'button' && tag !== 'a' && rect.width >= 60 && rect.height <= 42) {
      pillContainers += 1;
      pillEls.push(el);
    }

    // 5. Tight card padding (< 14px)
    if (isCardLike && rect.width >= 200 && rect.height >= 100 && el.children.length >= 2) {
      const padT = parsePxNumber(cs.paddingTop);
      const padL = parsePxNumber(cs.paddingLeft);
      if (padT > 0 && padL > 0 && (padT < 14 || padL < 14)) {
        const vreId = ensureVreId(el);
        pushUnique({
          id: `slop-pad-${vreId}`,
          category: 'tight-padding',
          severity: 'medium',
          label: `Cramped card padding (${Math.round(Math.min(padT, padL))}px)`,
          detail: `Increase inner padding to ${targets.cardPadding} for calmer breathing room.`,
          vreId,
          componentName: el.getAttribute('data-component') || tag,
          quickFix: { padding: targets.cardPadding },
        });
      }
    }

    // 6. Generic AI buzzword copy
    if ((tag === 'h1' || tag === 'h2' || tag === 'p') && el.children.length === 0) {
      const txt = (el.textContent || '').trim();
      const match = txt.match(AI_BUZZWORD_RE);
      if (match && txt.length <= 220) {
        const vreId = ensureVreId(el);
        pushUnique({
          id: `slop-copy-${vreId}`,
          category: 'buzzword-copy',
          severity: 'low',
          label: `AI cliché copy: "${match[1]}"`,
          detail: 'Rewrite with a concrete, specific outcome instead of generic launch hype.',
          vreId,
          componentName: tag,
          snippet: txt.slice(0, 72),
        });
      }
    }
  }

  // Only flag pill overload when 4+ non-interactive pills appear
  if (pillContainers >= 4) {
    for (const el of pillEls.slice(0, 4)) {
      const vreId = ensureVreId(el);
      pushUnique({
        id: `slop-pill-${vreId}`,
        category: 'pill-overload',
        severity: 'low',
        label: 'Repeated pill badge chrome',
        detail: `${pillContainers} rounded-full labels detected. Convert decorative pills to subtle 6px tags or plain text.`,
        vreId,
        componentName: el.tagName.toLowerCase(),
        quickFix: { borderRadius: '6px' },
      });
    }
  }

  // 7. Weak H1/Body type ratio
  const h1 = doc.querySelector<HTMLElement>('h1');
  const body = doc.body;
  if (h1 && body && !h1.closest('#visual-react-editor-root')) {
    const h1Size = parsePxNumber(getComputedStyle(h1).fontSize);
    const bodySize = Math.max(12, parsePxNumber(getComputedStyle(body).fontSize));
    if (h1Size > 0 && h1Size / bodySize < 1.8) {
      const vreId = ensureVreId(h1);
      pushUnique({
        id: `slop-hier-${vreId}`,
        category: 'weak-hierarchy',
        severity: 'medium',
        label: `Weak heading hierarchy (${(h1Size / bodySize).toFixed(2)}×)`,
        detail: `Tighten H1 tracking (${targets.headingTracking}) and raise scale for unmistakable visual hierarchy.`,
        vreId,
        componentName: 'h1',
        quickFix: {
          fontSize: `${Math.round(bodySize * 2.4)}px`,
          letterSpacing: targets.headingTracking,
          lineHeight: '1.12',
        },
      });
    }
  }

  return issues.slice(0, 14);
}

/**
 * Pure snapshot/skeleton fallback slop detector for non-DOM tests & Lens summary views.
 */
export function detectSlopFromSnapshot(
  snapshot: Pick<VisualScanSnapshot, 'h1BodyRatio' | 'overflowCount' | 'radiiScale' | 'palette' | 'regions' | 'assets'>,
  taste: AiTasteProfile
): SlopIssue[] {
  const issues: SlopIssue[] = [];
  const targets = getPresetTargets(taste);

  if (snapshot.h1BodyRatio > 0 && snapshot.h1BodyRatio < 1.8) {
    const hero = snapshot.regions.find((r) => r.role === 'hero' || r.tag === 'h1');
    issues.push({
      id: 'snap-weak-hierarchy',
      category: 'weak-hierarchy',
      severity: 'medium',
      label: `Weak type scale (${snapshot.h1BodyRatio.toFixed(2)}×)`,
      detail: `Aim for >= 2.0× H1/Body contrast with ${targets.headingTracking} tracking.`,
      vreId: hero?.vreId,
      componentName: hero?.componentName || 'h1',
      quickFix: hero ? { letterSpacing: targets.headingTracking, lineHeight: '1.12' } : undefined,
    });
  }

  if (snapshot.overflowCount > 0) {
    issues.push({
      id: 'snap-overflow',
      category: 'overflow',
      severity: 'high',
      label: `${snapshot.overflowCount} horizontal overflow(s)`,
      detail: 'Clipped or overflowing elements break responsive trust on laptop & mobile viewports.',
    });
  }

  const bigRadii = snapshot.radiiScale.filter((r) => {
    const px = parsePxNumber(r);
    return px >= 22 && px < 99;
  });
  if (bigRadii.length > 0) {
    const card = snapshot.regions.find((r) => r.role === 'card' || r.tag === 'article');
    issues.push({
      id: 'snap-radius-drift',
      category: 'radius-drift',
      severity: 'medium',
      label: `Oversized corner radii (${bigRadii.slice(0, 2).join(', ')})`,
      detail: `Standardize containers to ${targets.cardRadius} for ${taste.preset}.`,
      vreId: card?.vreId,
      componentName: card?.componentName || 'Card',
      quickFix: card ? { borderRadius: targets.cardRadius } : undefined,
    });
  }

  const hasSlopHue = snapshot.palette.some((p) => SLOP_GRADIENT_HUE_RE.test(p.hex));
  if (snapshot.palette.length >= 6 && hasSlopHue) {
    issues.push({
      id: 'snap-palette-noise',
      category: 'gradient-overuse',
      severity: 'low',
      label: 'Busy accent palette',
      detail: `${snapshot.palette.length} active colors with neon purple/pink tones. Trim to neutrals + 1 accent.`,
    });
  }

  const fontCount = snapshot.assets?.fonts.length ?? 0;
  if (fontCount >= 4) {
    issues.push({
      id: 'snap-font-sprawl',
      category: 'weak-hierarchy',
      severity: 'low',
      label: `Font sprawl (${fontCount} families)`,
      detail: 'Consolidate to 1–2 core typefaces plus monospace for sharper cohesion.',
    });
  }

  return issues;
}

/**
 * Merges fixable SlopIssue quickFixes into a single override patch list.
 */
export function buildSlopRemediationPatch(
  issues: SlopIssue[]
): Array<{ vreId: string; styles: Record<string, string> }> {
  const byId = new Map<string, Record<string, string>>();
  for (const issue of issues) {
    if (!issue.vreId || !issue.quickFix) continue;
    const prev = byId.get(issue.vreId) ?? {};
    byId.set(issue.vreId, { ...prev, ...issue.quickFix });
  }
  return Array.from(byId.entries()).map(([vreId, styles]) => ({ vreId, styles }));
}

export function buildTrainedAiInstruction(
  taste: AiTasteProfile,
  slopIssues: SlopIssue[] = []
): string {
  const preset = TASTE_PRESETS.find((p) => p.id === taste.preset);
  const presetPrompt = preset?.prompt || '';
  const rules = taste.antiSlopRules.map((r) => `- ${r}`).join('\n');
  const custom = taste.customPrompt.trim() ? `\nCustom Taste Rule: ${taste.customPrompt.trim()}` : '';
  const detected =
    slopIssues.length > 0
      ? `\nDetected Anti-Slop Fixes Required:\n${slopIssues
          .map((s) => `- [${s.severity.toUpperCase()}] ${s.label}: ${s.detail}${s.snippet ? ` ("${s.snippet}")` : ''}`)
          .join('\n')}`
      : '';
  return [
    'Design Taste & Anti-Slop Training Profile:',
    presetPrompt ? `Style Direction (${taste.preset}): ${presetPrompt}` : '',
    preset
      ? `Target Tokens: radius=${preset.styleTargets.cardRadius}, padding=${preset.styleTargets.cardPadding}, border=${preset.styleTargets.borderWidth}, tracking=${preset.styleTargets.headingTracking}, gap=${preset.styleTargets.sectionGap}`
      : '',
    rules ? `Mandatory Anti-Slop Rules:\n${rules}` : '',
    custom,
    detected,
  ]
    .filter(Boolean)
    .join('\n');
}

export function generateLocalProposals(
  skeleton: PageSkeleton,
  intent: 'remove-slop' | 'relayout',
  taste: AiTasteProfile,
  slopIssues: SlopIssue[] = []
): LayoutProposal[] {
  const targets = getPresetTargets(taste);
  const cards = skeleton.nodes.filter(
    (n) => n.tag === 'article' || n.componentName.toLowerCase().includes('card') || n.display === 'block'
  );
  const grids = skeleton.nodes.filter((n) => n.display === 'grid' || n.display === 'flex');
  const heroes = skeleton.nodes.filter((n) => n.tag === 'h1' || n.tag === 'section');
  const trained = buildTrainedAiInstruction(taste, slopIssues);

  if (intent === 'remove-slop') {
    const issuePatches = buildSlopRemediationPatch(slopIssues);
    const surfacePatches = cards.slice(0, 8).map((c) => ({
      vreId: c.vreId,
      styles: {
        borderRadius: targets.cardRadius,
        boxShadow: 'none',
        borderWidth: targets.borderWidth,
        padding: targets.cardPadding,
      },
    }));

    const heroPatches = heroes.slice(0, 2).map((h) => ({
      vreId: h.vreId,
      styles: {
        letterSpacing: targets.headingTracking,
        lineHeight: '1.15',
      },
    }));

    const mergedMap = new Map<string, Record<string, string>>();
    for (const p of [...surfacePatches, ...heroPatches, ...issuePatches]) {
      mergedMap.set(p.vreId, { ...(mergedMap.get(p.vreId) ?? {}), ...p.styles });
    }
    const mergedPatches = Array.from(mergedMap.entries()).map(([vreId, styles]) => ({ vreId, styles }));

    const presetLabel = TASTE_PRESETS.find((p) => p.id === taste.preset)?.label || 'Custom';
    return [
      {
        id: `slop_clean_${Date.now()}`,
        title: `Remove AI Slop · ${presetLabel}`,
        rationale:
          slopIssues.length > 0
            ? `Targets ${slopIssues.length} detected slop signal(s), strips glow shadows, normalizes radii to ${targets.cardRadius} with ${targets.borderWidth} borders, and enforces ${targets.cardPadding} padding.`
            : `Strips heavy glow shadows, normalizes card radii to ${targets.cardRadius} with ${targets.borderWidth} hairline borders, enforces ${targets.cardPadding} padding rhythm, and tightens heading tracking.`,
        impactTags: ['Anti-Slop', presetLabel, `${mergedPatches.length} targets`],
        livePreviewPatches: mergedPatches,
        codeIntent: `Refactor targeted components to remove AI slop using ${presetLabel} taste.\n${trained}`,
      },
      {
        id: `slop_above_fold_${Date.now()}`,
        title: 'Above-the-Fold Tightener',
        rationale:
          `Compresses vertical section gaps to ${targets.sectionGap} so primary actions sit cleanly above the fold on 1440px & 768px.`,
        impactTags: ['Above-the-Fold', 'Spacing Cadence'],
        livePreviewPatches: grids.slice(0, 4).map((g) => ({
          vreId: g.vreId,
          styles: { gap: targets.sectionGap, marginBottom: '24px' },
        })),
        codeIntent: `Tighten vertical section cadence to ${targets.sectionGap}/24px scale.\n${trained}`,
      },
    ];
  }

  // Redesign / Relayout proposals
  const bentoPatches: Array<{ vreId: string; styles: Record<string, string> }> = [];
  if (grids[0]) {
    bentoPatches.push({
      vreId: grids[0].vreId,
      styles: { display: 'grid', gap: '20px' },
    });
  }
  if (cards[0]) {
    bentoPatches.push({
      vreId: cards[0].vreId,
      styles: { borderRadius: targets.cardRadius, padding: '28px', borderColor: '#6366f1', borderWidth: '1px' },
    });
  }

  return [
    {
      id: `relayout_bento_${Date.now()}`,
      title: 'Spotlight Bento Relayout',
      rationale:
        'Elevates the primary card with spotlight framing and a balanced 20px grid gap for stronger visual hierarchy.',
      impactTags: ['Bento Grid', 'Visual Hierarchy'],
      livePreviewPatches: bentoPatches,
      codeIntent: `Relayout the primary grid into a spotlight Bento hierarchy (e.g. col-span-2 primary card).\n${trained}`,
    },
    {
      id: `relayout_editorial_${Date.now()}`,
      title: 'Editorial Clean Relayout',
      rationale:
        'Applies crisp left-aligned hierarchy, restrained 8px corners, and high-contrast spacing across cards and sections.',
      impactTags: ['Editorial', 'Typography', 'Minimal'],
      livePreviewPatches: cards.slice(0, 6).map((c) => ({
        vreId: c.vreId,
        styles: { borderRadius: '8px', padding: '20px', textAlign: 'left' },
      })),
      codeIntent: `Relayout section into an Editorial Swiss aesthetic with crisp 8px radii and left-aligned typography.\n${trained}`,
    },
  ];
}

export const TASTE_STORAGE_PREFIX = 'morph_ai_taste_profile:';

export function getTasteStorageKey(origin?: string): string {
  const safeOrigin = (origin || (typeof window !== 'undefined' ? window.location.origin : 'global')).replace(/\/+$/, '');
  return `${TASTE_STORAGE_PREFIX}${safeOrigin}`;
}

export function loadTasteProfile(origin?: string): AiTasteProfile {
  const fallback: AiTasteProfile = {
    preset: 'linear-craft',
    antiSlopRules: DEFAULT_ANTI_SLOP_RULES.slice(0, 5),
    customPrompt: '',
  };
  if (typeof localStorage === 'undefined') return fallback;
  try {
    const raw =
      localStorage.getItem(getTasteStorageKey(origin)) ||
      localStorage.getItem('morph_ai_taste_profile');
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as Partial<AiTasteProfile>;
    return {
      preset: parsed.preset || 'linear-craft',
      antiSlopRules: Array.isArray(parsed.antiSlopRules) ? parsed.antiSlopRules : fallback.antiSlopRules,
      customPrompt: typeof parsed.customPrompt === 'string' ? parsed.customPrompt : '',
    };
  } catch {
    return fallback;
  }
}

export function saveTasteProfile(profile: AiTasteProfile, origin?: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    const serialized = JSON.stringify(profile);
    localStorage.setItem(getTasteStorageKey(origin), serialized);
    localStorage.setItem('morph_ai_taste_profile', serialized);
  } catch {
    // ignore storage quota errors
  }
}

export function parseTasteJson(raw: string): AiTasteProfile | null {
  try {
    const parsed = JSON.parse(raw) as Partial<AiTasteProfile>;
    if (!parsed || typeof parsed !== 'object') return null;
    const validPresets: TastePresetId[] = TASTE_PRESETS.map((p) => p.id);
    return {
      preset: validPresets.includes(parsed.preset as TastePresetId)
        ? (parsed.preset as TastePresetId)
        : 'custom',
      antiSlopRules: Array.isArray(parsed.antiSlopRules)
        ? parsed.antiSlopRules.filter((r): r is string => typeof r === 'string')
        : DEFAULT_ANTI_SLOP_RULES.slice(0, 4),
      customPrompt: typeof parsed.customPrompt === 'string' ? parsed.customPrompt : '',
    };
  } catch {
    return null;
  }
}

export interface CraftScoreReport {
  score: number;
  grade: 'A' | 'B' | 'C' | 'D';
  checks: Array<{ label: string; ok: boolean; detail: string }>;
}

export function computeCraftScore(
  skeleton: PageSkeleton | null,
  taste: AiTasteProfile,
  slopIssues: SlopIssue[] = []
): CraftScoreReport {
  const highSlop = slopIssues.filter((s) => s.severity === 'high').length;
  const medSlop = slopIssues.filter((s) => s.severity === 'medium').length;
  const slopPenalty = Math.min(35, highSlop * 10 + medSlop * 5 + Math.max(0, slopIssues.length - highSlop - medSlop) * 2);

  if (!skeleton) {
    const base = Math.min(100, 65 + taste.antiSlopRules.length * 4 + (taste.customPrompt.trim() ? 10 : 0)) - slopPenalty;
    const clamped = Math.max(0, Math.min(100, base));
    const grade: CraftScoreReport['grade'] =
      clamped >= 90 ? 'A' : clamped >= 75 ? 'B' : clamped >= 60 ? 'C' : 'D';
    return {
      score: clamped,
      grade,
      checks: [
        { label: 'Rules Trained', ok: taste.antiSlopRules.length > 0, detail: `${taste.antiSlopRules.length} active` },
        { label: 'Slop Signals', ok: slopIssues.length === 0, detail: slopIssues.length === 0 ? 'Clean' : `${slopIssues.length} found` },
        { label: 'Custom Taste', ok: Boolean(taste.customPrompt.trim()), detail: taste.customPrompt.trim() ? 'Set' : 'Optional' },
      ],
    };
  }
  const hasHierarchy = skeleton.h1BodyRatio >= 1.75;
  const zeroOverflow = skeleton.overflowCount === 0;
  const balancedNodes = skeleton.nodes.length >= 2 && skeleton.nodes.length <= 60;
  const rulesReady = taste.antiSlopRules.length >= 2;
  let score = 40;
  if (hasHierarchy) score += 20;
  if (zeroOverflow) score += 20;
  if (balancedNodes) score += 10;
  if (rulesReady) score += 10;
  score -= slopPenalty;
  const clamped = Math.max(0, Math.min(100, score));
  const grade: CraftScoreReport['grade'] =
    clamped >= 90 ? 'A' : clamped >= 75 ? 'B' : clamped >= 60 ? 'C' : 'D';
  return {
    score: clamped,
    grade,
    checks: [
      { label: 'Type Ratio', ok: hasHierarchy, detail: `${skeleton.h1BodyRatio.toFixed(2)}x` },
      { label: 'Overflow', ok: zeroOverflow, detail: zeroOverflow ? 'Clean' : `${skeleton.overflowCount} issue(s)` },
      { label: 'Slop Signals', ok: slopIssues.length === 0, detail: slopIssues.length === 0 ? 'Clean' : `${slopIssues.length} found` },
      { label: 'Taste Rules', ok: rulesReady, detail: `${taste.antiSlopRules.length} rules` },
    ],
  };
}

export interface FontPairingPreset {
  id: string;
  label: string;
  heading: string;
  body: string;
  mono: string;
  googleHref: string;
}

export const FONT_PAIRINGS: FontPairingPreset[] = [
  {
    id: 'geist-mono',
    label: 'Geist + JetBrains',
    heading: '"Geist", "Inter", system-ui, sans-serif',
    body: '"Geist", "Inter", system-ui, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, monospace',
    googleHref: 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap',
  },
  {
    id: 'instrument-inter',
    label: 'Instrument Serif + Inter',
    heading: '"Instrument Serif", Georgia, serif',
    body: '"Inter", system-ui, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, monospace',
    googleHref: 'https://fonts.googleapis.com/css2?family=Instrument+Serif:ital@0;1&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&display=swap',
  },
  {
    id: 'space-dm',
    label: 'Space Grotesk + DM Sans',
    heading: '"Space Grotesk", system-ui, sans-serif',
    body: '"DM Sans", system-ui, sans-serif',
    mono: '"JetBrains Mono", ui-monospace, monospace',
    googleHref: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&family=JetBrains+Mono:wght@400;500&family=Space+Grotesk:wght@500;700&display=swap',
  },
];

export function exportTasteAsAgentsMd(
  taste: AiTasteProfile,
  origin?: string,
  slopIssues: SlopIssue[] = []
): string {
  const host = origin || (typeof window !== 'undefined' ? window.location.origin : 'this project');
  const instruction = buildTrainedAiInstruction(taste, slopIssues);
  return [
    `# UI Design Taste & Anti-Slop Rules (${host})`,
    '',
    'Follow these rules whenever creating or modifying React/Tailwind UI components:',
    '',
    instruction,
    '',
    '## Enforcement Checklist',
    '- Reuse existing CSS custom properties and Tailwind spacing scale (`4px/8px`).',
    '- Maintain WCAG AA (>= 4.5:1) text contrast and visible `:focus-visible` states.',
    '- Avoid introducing unrequested gradients, heavy drop shadows, or arbitrary pixel radii.',
    '',
  ].join('\n');
}

export function exportTasteAsCursorRules(
  taste: AiTasteProfile,
  slopIssues: SlopIssue[] = []
): string {
  const preset = TASTE_PRESETS.find((p) => p.id === taste.preset);
  return [
    '# Morph Design Taste Rules (.cursorrules)',
    `preset: ${taste.preset}`,
    preset ? `direction: ${preset.prompt}` : '',
    preset
      ? `tokens: radius=${preset.styleTargets.cardRadius}, padding=${preset.styleTargets.cardPadding}, border=${preset.styleTargets.borderWidth}, tracking=${preset.styleTargets.headingTracking}`
      : '',
    '',
    'rules:',
    ...taste.antiSlopRules.map((r) => `- ${r}`),
    taste.customPrompt.trim() ? `- ${taste.customPrompt.trim()}` : '',
    ...(slopIssues.length > 0
      ? ['', 'open_slop_fixes:', ...slopIssues.map((s) => `- [${s.severity}] ${s.label}: ${s.detail}`)]
      : []),
    '',
  ]
    .filter((l) => l !== undefined)
    .join('\n');
}
