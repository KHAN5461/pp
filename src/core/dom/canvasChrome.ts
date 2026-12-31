import type { FiberNodeInfo } from '../../types/editor';
import type { StructuralGhostVariant } from '../ai/structuralMorph';

export type SelectionSemanticKind = 'agent' | 'component' | 'dom';

export interface SelectionSemanticStyle {
  kind: SelectionSemanticKind;
  strokeColor: string;
  borderStyle: 'solid' | 'dashed';
  borderWidthPx: number;
  badgeLabel: string;
  showJumpBadge: boolean;
  pulse: boolean;
}

export const CANVAS_COLORS = {
  cobalt: '#2563EB',
  violet: '#8B5CF6',
  emerald: '#10B981',
  amber: '#F59E0B',
} as const;

const GENERIC_DOM_NAMES = new Set([
  'div',
  'span',
  'p',
  'a',
  'button',
  'section',
  'header',
  'footer',
  'main',
  'nav',
  'article',
  'aside',
  'ul',
  'ol',
  'li',
  'img',
  'svg',
  'input',
  'textarea',
  'select',
  'label',
  'form',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'element',
  'unknown',
]);

/**
 * Determines whether a selected node is a React Fiber component (PascalCase / sourceLocation)
 * vs. a plain DOM wrapper vs. currently being manipulated by an active AI agent.
 */
export function isReactComponentNode(node: Pick<FiberNodeInfo, 'componentName' | 'sourceLocation'> | null | undefined): boolean {
  if (!node) return false;
  if (node.sourceLocation?.fileName) return true;
  const name = (node.componentName || '').trim();
  if (!name || GENERIC_DOM_NAMES.has(name.toLowerCase())) return false;
  return /^[A-Z][a-zA-Z0-9_]*$/.test(name);
}

/**
 * Semantic dual-color selection frame styling:
 * - Agent-active: Emerald `#10B981` solid pulsing stroke
 * - React Fiber component: Violet `#8B5CF6` dashed `1.5px` stroke + `❖ ComponentName` + `</>` badge
 * - Plain DOM node: Cobalt `#2563EB` solid `1.5px` stroke
 */
export function classifySelectionSemantic(
  node: Pick<FiberNodeInfo, 'componentName' | 'sourceLocation'> | null | undefined,
  isAgentActive = false
): SelectionSemanticStyle {
  if (isAgentActive) {
    return {
      kind: 'agent',
      strokeColor: CANVAS_COLORS.emerald,
      borderStyle: 'solid',
      borderWidthPx: 1.5,
      badgeLabel: node?.componentName || 'Agent',
      showJumpBadge: isReactComponentNode(node),
      pulse: true,
    };
  }
  if (isReactComponentNode(node)) {
    return {
      kind: 'component',
      strokeColor: CANVAS_COLORS.violet,
      borderStyle: 'dashed',
      borderWidthPx: 1.5,
      badgeLabel: `❖ ${node!.componentName}`,
      showJumpBadge: true,
      pulse: false,
    };
  }
  return {
    kind: 'dom',
    strokeColor: CANVAS_COLORS.cobalt,
    borderStyle: 'solid',
    borderWidthPx: 1.5,
    badgeLabel: (node?.componentName || 'div').toLowerCase(),
    showJumpBadge: false,
    pulse: false,
  };
}

export const TAILWIND_SPACING_SCALE_PX = [
  0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 48, 56, 64, 80, 96,
] as const;

const PX_TO_TW_STEP: Readonly<Record<number, string>> = {
  0: '0',
  4: '1',
  8: '2',
  12: '3',
  16: '4',
  20: '5',
  24: '6',
  28: '7',
  32: '8',
  36: '9',
  40: '10',
  48: '12',
  56: '14',
  64: '16',
  80: '20',
  96: '24',
};

export interface GapSnapSuggestion {
  px: number;
  nearestPx: number;
  step: string;
  token: string;
  isOnScale: boolean;
  label: string;
}

/**
 * Computes the nearest standard 4px Tailwind spacing token for an `Alt`-measure gap.
 * Off-scale values (e.g., `17px`) return `"17px → gap-4 (16px)"`.
 */
export function computeSnapGapSuggestion(rawPx: number, prefix: 'gap' | 'p' | 'm' = 'gap'): GapSnapSuggestion {
  const px = Math.max(0, Math.round(rawPx));
  let nearestPx: number = TAILWIND_SPACING_SCALE_PX[0];
  let bestDiff = Math.abs(px - nearestPx);
  for (const candidate of TAILWIND_SPACING_SCALE_PX) {
    const diff = Math.abs(px - candidate);
    if (diff < bestDiff) {
      bestDiff = diff;
      nearestPx = candidate;
    }
  }
  const step = PX_TO_TW_STEP[nearestPx] ?? String(Math.round(nearestPx / 4));
  const token = `${prefix}-${step}`;
  const isOnScale = px === nearestPx;
  return {
    px,
    nearestPx,
    step,
    token,
    isOnScale,
    label: isOnScale ? `${token} · ${px}px` : `${px}px → ${token} (${nearestPx}px)`,
  };
}

/**
 * Formats a snapping readout pill for live on-canvas padding edge dragging.
 */
export function computePaddingSnapReadout(rawPx: number, axis: 'x' | 'y' | 'all' = 'all'): string {
  const prefix = axis === 'x' ? 'px' : axis === 'y' ? 'py' : 'p';
  const clamped = Math.max(0, Math.min(128, Math.round(rawPx)));
  const snap = computeSnapGapSuggestion(clamped, 'p');
  return `${prefix}-${snap.step} · ${snap.nearestPx}px`;
}

/**
 * Detects whether a selected node is a top-level page landmark (`header`, `footer`,
 * `main > section`, or semantic section component name).
 */
export function isTopLevelLandmark(
  node: Pick<FiberNodeInfo, 'componentName' | 'fallbackSelector'> | null | undefined
): boolean {
  if (!node) return false;
  const sel = (node.fallbackSelector || '').toLowerCase();
  if (/(^|\s|>)(header|footer|section|main|nav|article)(\b|[.#:\[])/.test(sel)) {
    return true;
  }
  const name = node.componentName || '';
  return /(Hero|Header|Footer|Nav|Navbar|Section|Pricing|Features|Testimonials|Timeline|Bento|CTA|Faq|FAQ|Showcase|Band)/i.test(
    name
  );
}

/**
 * Detects interactive controls suitable for the Live State Scrubber (`States` pill).
 */
export function isInteractiveElement(
  node: Pick<FiberNodeInfo, 'componentName' | 'fallbackSelector'> | null | undefined
): boolean {
  if (!node) return false;
  const sel = (node.fallbackSelector || '').toLowerCase();
  if (/(^|\s|>)(button|a|input|select|textarea)(\b|[.#:\[])/.test(sel)) return true;
  if (/role=["']?button/.test(sel)) return true;
  const name = (node.componentName || '').toLowerCase();
  return name.includes('button') || name.includes('link') || name.includes('input') || name.includes('cta');
}

/**
 * Safely steps up (parent) or down (first visible non-Morph child) for `Shift + Scroll`
 * layer peeling.
 */
export function stepLayerInTree(
  el: HTMLElement | null,
  direction: 'parent' | 'child'
): HTMLElement | null {
  if (!el) return null;
  if (direction === 'parent') {
    const parent = el.parentElement;
    if (!parent || parent.tagName === 'HTML' || parent.tagName === 'BODY') return null;
    if (parent.id === 'visual-react-editor-root' || parent.hasAttribute('data-morph-ignore')) {
      return null;
    }
    return parent;
  }
  const children = Array.from(el.children);
  for (const child of children) {
    if (!(child instanceof HTMLElement)) continue;
    if (child.id === 'visual-react-editor-root' || child.hasAttribute('data-morph-ignore')) {
      continue;
    }
    if (child.hidden) continue;
    return child;
  }
  return null;
}

export interface GhostQuickInsertPreset {
  id: string;
  label: string;
  sectionLabel: string;
  title: string;
  variant: StructuralGhostVariant;
}

export const GHOST_QUICK_INSERT_PRESETS: readonly GhostQuickInsertPreset[] = [
  {
    id: 'bento-grid',
    label: 'Bento Grid',
    sectionLabel: 'Bento Grid',
    title: 'Featured Showcase Bento',
    variant: 'bento-grid',
  },
  {
    id: 'testimonials',
    label: 'Testimonials',
    sectionLabel: 'Testimonials',
    title: 'Customer Stories',
    variant: 'social-proof',
  },
  {
    id: 'timeline',
    label: 'Timeline',
    sectionLabel: 'Timeline',
    title: 'Experience & Milestones',
    variant: 'section',
  },
  {
    id: 'cta-band',
    label: 'CTA Band',
    sectionLabel: 'CTA Band',
    title: 'Ready to get started?',
    variant: 'split-hero',
  },
  {
    id: 'custom-ai',
    label: 'Custom AI Section',
    sectionLabel: 'Custom Section',
    title: 'Describe section for AI',
    variant: 'section',
  },
];

export type InteractiveStatePreview = 'default' | 'hover' | 'focus-visible' | 'active' | 'disabled';

export const INTERACTIVE_STATE_OPTIONS: readonly {
  id: InteractiveStatePreview;
  label: string;
  tailwindPrefix: string;
}[] = [
  { id: 'default', label: 'Default', tailwindPrefix: '' },
  { id: 'hover', label: 'Hover', tailwindPrefix: 'hover:' },
  { id: 'focus-visible', label: 'Focus', tailwindPrefix: 'focus-visible:' },
  { id: 'active', label: 'Active', tailwindPrefix: 'active:' },
  { id: 'disabled', label: 'Disabled', tailwindPrefix: 'disabled:' },
];

/**
 * Computes scroll target placing the selected element at 35% from top of the viewport
 * so the floating mini-toolbar above the selection is never clipped under the top edge.
 */
export function computeSelectionScrollTop(
  rectTop: number,
  scrollY: number,
  viewportHeight: number
): number {
  return Math.max(0, Math.round(rectTop + scrollY - viewportHeight * 0.35));
}

export type PaddingEdge = 'top' | 'right' | 'bottom' | 'left';

export interface PaddingEdgeDragResult {
  property: 'paddingTop' | 'paddingRight' | 'paddingBottom' | 'paddingLeft';
  rawPx: number;
  snappedPx: number;
  token: string;
  label: string;
}

/**
 * Computes snapped padding edge drag values for the 4 on-canvas edge drag pills.
 */
export function computeEdgePaddingDrag(
  edge: PaddingEdge,
  startPx: number,
  deltaX: number,
  deltaY: number
): PaddingEdgeDragResult {
  const delta =
    edge === 'top'
      ? deltaY
      : edge === 'bottom'
        ? -deltaY
        : edge === 'left'
          ? deltaX
          : -deltaX;
  const rawPx = Math.max(0, Math.min(128, Math.round(startPx + delta)));
  const snap = computeSnapGapSuggestion(rawPx, 'p');
  const propertyMap: Record<PaddingEdge, PaddingEdgeDragResult['property']> = {
    top: 'paddingTop',
    right: 'paddingRight',
    bottom: 'paddingBottom',
    left: 'paddingLeft',
  };
  return {
    property: propertyMap[edge],
    rawPx,
    snappedPx: snap.nearestPx,
    token: snap.token,
    label: `${snap.token} · ${snap.nearestPx}px`,
  };
}
