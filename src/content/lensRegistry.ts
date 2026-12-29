import type { QuickActionKind } from '../types/editor';

export type LensPillarId = 'audit' | 'system' | 'inspect';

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
    id: 'audit',
    label: 'Audit',
    shortLabel: 'Audit',
    description: 'Accessibility, spacing, polish & attention check',
    defaultAction: 'page-audit',
    actions: ['page-audit'],
  },
  {
    id: 'system',
    label: 'System',
    shortLabel: 'System',
    description: 'DESIGN.md, tokens, drift, fonts & SVGs',
    defaultAction: 'design-md',
    actions: ['design-md'],
  },
  {
    id: 'inspect',
    label: 'Grab',
    shortLabel: 'Grab',
    description: 'Click any element to copy spec or open in IDE',
    defaultAction: 'grab-component',
    actions: ['grab-component'],
  },
] as const;

export function resolveLensPillar(action: QuickActionKind): LensPillarId {
  switch (action) {
    case 'page-audit':
      return 'audit';
    case 'grab-component':
      return 'inspect';
    case 'design-md':
    case 'assets':
    case 'theme-remix':
    default:
      return 'system';
  }
}

export function getDefaultActionForPillar(pillar: LensPillarId): QuickActionKind {
  return LENS_PILLARS.find((p) => p.id === pillar)?.defaultAction ?? 'page-audit';
}
