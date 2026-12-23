import type { QuickActionKind } from '../types/editor';

export type LensPillarId = 'inspect' | 'system' | 'audit' | 'remix';

export interface LensPillarMeta {
  id: LensPillarId;
  label: string;
  shortLabel: string;
  description: string;
  defaultAction: QuickActionKind;
  actions: QuickActionKind[];
}

export const LENS_PILLARS: readonly LensPillarMeta[] = [
  {
    id: 'inspect',
    label: 'Inspect',
    shortLabel: 'Inspect',
    description: 'Grab component, live tweaks, props & TSX',
    defaultAction: 'grab-component',
    actions: ['grab-component'],
  },
  {
    id: 'system',
    label: 'System',
    shortLabel: 'System',
    description: 'design.md, tokens, fonts, assets & drift',
    defaultAction: 'design-md',
    actions: ['design-md', 'assets'],
  },
  {
    id: 'audit',
    label: 'Audit',
    shortLabel: 'Audit',
    description: 'Score, contrast, vitals, SEO & tab order',
    defaultAction: 'page-audit',
    actions: ['page-audit'],
  },
  {
    id: 'remix',
    label: 'Remix',
    shortLabel: 'Remix',
    description: 'AI layouts, theme remixes & motion flow',
    defaultAction: 'ai-layout',
    actions: ['ai-layout', 'theme-remix', 'motion-flow'],
  },
] as const;

export function resolveLensPillar(action: QuickActionKind): LensPillarId {
  switch (action) {
    case 'grab-component':
      return 'inspect';
    case 'design-md':
    case 'assets':
      return 'system';
    case 'page-audit':
      return 'audit';
    case 'ai-layout':
    case 'theme-remix':
    case 'motion-flow':
      return 'remix';
  }
}

export function getDefaultActionForPillar(pillar: LensPillarId): QuickActionKind {
  return LENS_PILLARS.find((p) => p.id === pillar)?.defaultAction ?? 'design-md';
}
