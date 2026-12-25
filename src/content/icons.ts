import type { ComponentType } from 'react';
import {
  AlertCircle,
  Boxes,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Info,
  Palette,
  ScanSearch,
  ShieldCheck,
  SwatchBook,
} from 'lucide-react';
import type { QuickActionKind } from '../types/editor';
import type { LensPillarId } from './lensRegistry';

export type MorphIcon = ComponentType<{ className?: string }>;

/**
 * Unified semantic icon registry across Morph Lens and Studio.
 */
export const PILLAR_ICONS: Record<LensPillarId, MorphIcon> = {
  inspect: ScanSearch,
  system: SwatchBook,
  audit: ShieldCheck,
};

export const ACTION_ICONS: Record<QuickActionKind, MorphIcon> = {
  'grab-component': ScanSearch,
  'design-md': FileText,
  assets: ImageIcon,
  'theme-remix': Palette,
  'page-audit': ShieldCheck,
};

export const AUDIT_SUBTAB_ICONS: Record<'issues' | 'structure', MorphIcon> = {
  issues: AlertCircle,
  structure: GitBranch,
};

export const INSPECT_SUBTAB_ICONS: Record<'selected' | 'components', MorphIcon> = {
  selected: ScanSearch,
  components: Boxes,
};

export const STATUS_INFO_ICON: MorphIcon = Info;
