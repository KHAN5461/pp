import type { QuickActionKind } from '../types/editor';

export type LensPillarId = 'inspect' | 'system' | 'audit';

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
    actions: ['design-md', 'assets', 'theme-remix'],
  },
  {
    id: 'audit',
    label: 'Audit',
    shortLabel: 'Audit',
    description: 'Score, contrast, vitals, SEO & tab order',
    defaultAction: 'page-audit',
    actions: ['page-audit'],
  },
] as const;

export function resolveLensPillar(action: QuickActionKind): LensPillarId {
  switch (action) {
    case 'grab-component':
      return 'inspect';
    case 'design-md':
    case 'assets':
    case 'theme-remix':
      return 'system';
    case 'page-audit':
      return 'audit';
  }
}

export function getDefaultActionForPillar(pillar: LensPillarId): QuickActionKind {
  return LENS_PILLARS.find((p) => p.id === pillar)?.defaultAction ?? 'design-md';
}
