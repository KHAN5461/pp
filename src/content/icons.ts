import {
  FileText,
  Images,
  Info,
  Layers,
  ScanSearch,
  ShieldAlert,
  Target,
  type LucideIcon,
} from 'lucide-react';
import type { QuickActionKind } from '../types/editor';
import type { LensPillarId } from './lensRegistry';

export type MorphIcon = LucideIcon;

/**
 * Unified semantic icon registry across Morph Lens and Studio.
 */
export const PILLAR_ICONS: Record<LensPillarId, MorphIcon> = {
  audit: ShieldAlert,
  system: Layers,
  inspect: Target,
};

export const ACTION_ICONS: Record<QuickActionKind, MorphIcon> = {
  'grab-component': Target,
  'design-md': FileText,
  assets: Images,
  'theme-remix': Layers,
  'page-audit': ScanSearch,
};

export const STATUS_INFO_ICON: MorphIcon = Info;
