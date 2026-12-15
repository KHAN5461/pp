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
