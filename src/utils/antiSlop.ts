import type { LayoutProposal, PageSkeleton } from '../types/editor';

export interface AiTasteProfile {
  preset: 'linear-craft' | 'vercel-mono' | 'editorial-swiss' | 'custom';
  antiSlopRules: string[];
  customPrompt: string;
}

export const DEFAULT_ANTI_SLOP_RULES: string[] = [
  'Remove generic purple/pink gradients and heavy neon glow shadows',
  'Prefer 1px hairline borders and restrained neutral surface elevation',
  'Enforce consistent 4px/8px spacing cadence and balanced card padding',
  'Ensure WCAG AA (>= 4.5:1) text contrast and crisp heading tracking',
  'Tighten above-the-fold hero height so primary CTA sits cleanly in view',
];

export const TASTE_PRESETS: Array<{ id: AiTasteProfile['preset']; label: string; prompt: string }> = [
  {
    id: 'linear-craft',
    label: 'Linear Craft',
    prompt: 'High-craft dark/neutral surfaces, 1px hairline borders, tight heading tracking (-0.02em), tabular numbers, single crisp accent.',
  },
  {
    id: 'vercel-mono',
    label: 'Vercel Mono',
    prompt: 'Stark monochrome contrast, Geist/Inter typography, subtle 1px borders, zero drop-shadow clutter, generous whitespace.',
  },
  {
    id: 'editorial-swiss',
    label: 'Swiss Editorial',
    prompt: 'Strong typographic hierarchy (H1 >= 2.5x body), asymmetric 12-column grid rhythm, restrained 8px radii, high-contrast ink.',
  },
  {
    id: 'custom',
    label: 'Custom',
    prompt: '',
  },
];

export function buildTrainedAiInstruction(taste: AiTasteProfile): string {
  const presetPrompt = TASTE_PRESETS.find((p) => p.id === taste.preset)?.prompt || '';
  const rules = taste.antiSlopRules.map((r) => `- ${r}`).join('\n');
  const custom = taste.customPrompt.trim() ? `\nCustom Taste Rule: ${taste.customPrompt.trim()}` : '';
  return [
    'Design Taste & Anti-Slop Training Profile:',
    presetPrompt ? `Style Direction (${taste.preset}): ${presetPrompt}` : '',
    rules ? `Mandatory Anti-Slop Rules:\n${rules}` : '',
    custom,
  ]
    .filter(Boolean)
    .join('\n');
}

export function generateLocalProposals(
  skeleton: PageSkeleton,
  intent: 'remove-slop' | 'relayout',
  taste: AiTasteProfile
): LayoutProposal[] {
  const cards = skeleton.nodes.filter((n) => n.tag === 'article' || n.componentName.toLowerCase().includes('card') || n.display === 'block');
  const grids = skeleton.nodes.filter((n) => n.display === 'grid' || n.display === 'flex');
  const heroes = skeleton.nodes.filter((n) => n.tag === 'h1' || n.tag === 'section');
  const trained = buildTrainedAiInstruction(taste);

  if (intent === 'remove-slop') {
    const surfacePatches = cards.slice(0, 8).map((c) => ({
      vreId: c.vreId,
      styles: {
        borderRadius: '12px',
        boxShadow: 'none',
        borderWidth: '1px',
        padding: '24px',
      },
    }));

    const heroPatches = heroes.slice(0, 2).map((h) => ({
      vreId: h.vreId,
      styles: {
        letterSpacing: '-0.025em',
        lineHeight: '1.15',
      },
    }));

    return [
      {
        id: `slop_clean_${Date.now()}`,
        title: 'Remove AI Slop · Restrained Craft',
        rationale:
          'Strips heavy glow shadows, normalizes card radii to 12px with 1px hairline borders, enforces 24px padding rhythm, and tightens heading tracking.',
        impactTags: ['Anti-Slop', 'Hairline Borders', 'Contrast & Rhythm'],
        livePreviewPatches: [...surfacePatches, ...heroPatches],
        codeIntent: `Refactor targeted components to remove AI slop.\n${trained}`,
      },
      {
        id: `slop_above_fold_${Date.now()}`,
        title: 'Above-the-Fold Tightener',
        rationale:
          'Compresses vertical section gaps and oversized hero spacing so primary actions sit cleanly above the fold on 1440px & 768px.',
        impactTags: ['Above-the-Fold', 'Spacing Cadence'],
        livePreviewPatches: grids.slice(0, 4).map((g) => ({
          vreId: g.vreId,
          styles: { gap: '16px', marginBottom: '24px' },
        })),
        codeIntent: `Tighten vertical section cadence to 16px/24px scale.\n${trained}`,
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
      styles: { borderRadius: '16px', padding: '28px', borderColor: '#6366f1' },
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
    antiSlopRules: DEFAULT_ANTI_SLOP_RULES.slice(0, 4),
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
    const validPresets: AiTasteProfile['preset'][] = [
      'linear-craft',
      'vercel-mono',
      'editorial-swiss',
      'custom',
    ];
    return {
      preset: validPresets.includes(parsed.preset as AiTasteProfile['preset'])
        ? (parsed.preset as AiTasteProfile['preset'])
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
  taste: AiTasteProfile
): CraftScoreReport {
  if (!skeleton) {
    return {
      score: Math.min(100, 65 + taste.antiSlopRules.length * 5 + (taste.customPrompt.trim() ? 10 : 0)),
      grade: 'B',
      checks: [
        { label: 'Rules Trained', ok: taste.antiSlopRules.length > 0, detail: `${taste.antiSlopRules.length} active` },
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
  const clamped = Math.max(0, Math.min(100, score));
  const grade: CraftScoreReport['grade'] =
    clamped >= 90 ? 'A' : clamped >= 75 ? 'B' : clamped >= 60 ? 'C' : 'D';
  return {
    score: clamped,
    grade,
    checks: [
      { label: 'Type Ratio', ok: hasHierarchy, detail: `${skeleton.h1BodyRatio.toFixed(2)}x` },
      { label: 'Overflow', ok: zeroOverflow, detail: zeroOverflow ? 'Clean' : `${skeleton.overflowCount} issue(s)` },
      { label: 'Structure', ok: balancedNodes, detail: `${skeleton.nodes.length} landmarks` },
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

export function exportTasteAsAgentsMd(taste: AiTasteProfile, origin?: string): string {
  const host = origin || (typeof window !== 'undefined' ? window.location.origin : 'this project');
  const instruction = buildTrainedAiInstruction(taste);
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
