import type { ComponentType } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  Boxes,
  Bug,
  Contrast,
  CopyCheck,
  FileText,
  GitBranch,
  Image as ImageIcon,
  Info,
  LayoutTemplate,
  Lightbulb,
  Maximize2,
  Palette,
  PlayCircle,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  SwatchBook,
  Type,
} from 'lucide-react';
import type { BugBotCategory, BugBotSeverity, QuickActionKind } from '../types/editor';
import type { LensPillarId } from './lensRegistry';

export type MorphIcon = ComponentType<{ className?: string }>;

/**
 * Unified semantic icon registry across Visual Lens, Studio, and Design Bug Bot.
 * Avoids generic Sparkles/Wand clichés so every tool reads distinctly at a glance.
 */
export const PILLAR_ICONS: Record<LensPillarId, MorphIcon> = {
  inspect: ScanSearch,
  system: SwatchBook,
  audit: ShieldCheck,
  remix: LayoutTemplate,
};

export const ACTION_ICONS: Record<QuickActionKind, MorphIcon> = {
  'grab-component': ScanSearch,
  'design-md': FileText,
  assets: ImageIcon,
  'page-audit': ShieldCheck,
  'ai-layout': LayoutTemplate,
  'theme-remix': Palette,
  'motion-flow': PlayCircle,
};

export const AUDIT_SUBTAB_ICONS: Record<'issues' | 'structure', MorphIcon> = {
  issues: AlertCircle,
  structure: GitBranch,
};

export const INSPECT_SUBTAB_ICONS: Record<'selected' | 'components', MorphIcon> = {
  selected: ScanSearch,
  components: Boxes,
};

export const BUG_CATEGORY_ICONS: Record<BugBotCategory, MorphIcon> = {
  contrast: Contrast,
  'layout-overflow': Maximize2,
  'token-drift': SwatchBook,
  'anti-slop': ShieldAlert,
  typography: Type,
  'component-reuse': CopyCheck,
  'runtime-error': Bug,
};

export const BUG_SEVERITY_ICONS: Record<BugBotSeverity, MorphIcon> = {
  critical: AlertCircle,
  warning: AlertTriangle,
  suggestion: Lightbulb,
};

export const STATUS_INFO_ICON: MorphIcon = Info;
