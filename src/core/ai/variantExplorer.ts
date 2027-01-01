/**
 * Pure 3-Up Variant Exploration engine for Morph Studio ("Try 3 Directions").
 * Produces three reversible CSS/structural style directions (Minimal, High-Contrast, Bento)
 * for any selected section without mutating host classes permanently until the user
 * clicks "Keep Winner". Zero DOM side effects inside state transition helpers.
 */

export type VariantDirectionId = 'minimal' | 'high-contrast' | 'bento';

export type VariantIndex = 1 | 2 | 3;

export interface VariantDirection {
  id: VariantDirectionId;
  index: VariantIndex;
  label: string;
  summary: string;
  cssOverrides: Record<string, string>;
}

export interface VariantTargetInfo {
  vreId: string;
  componentName: string;
}

export interface VariantExplorationState {
  targetVreId: string;
  componentName: string;
  activeIndex: VariantIndex;
  variants: [VariantDirection, VariantDirection, VariantDirection];
  baselineStyles: Record<string, string>;
}

export interface VariantWinnerResult {
  targetVreId: string;
  componentName: string;
  directionId: VariantDirectionId;
  label: string;
  cssOverrides: Record<string, string>;
}

export interface VariantDiscardResult {
  targetVreId: string;
  restoreStyles: Record<string, string>;
}

/**
 * All CSS properties touched by the 3-up exploration directions.
 * Used to capture an exact baseline snapshot before applying any preview.
 */
export const VARIANT_TRACKED_PROPS: readonly string[] = [
  'background-color',
  'background-image',
  'color',
  'border-color',
  'border-width',
  'border-style',
  'border-radius',
  'box-shadow',
  'padding',
  'letter-spacing',
  'gap',
] as const;

export function buildThreeDirections(node: {
  componentName: string;
  isDarkTheme?: boolean;
}): [VariantDirection, VariantDirection, VariantDirection] {
  const isDark = node.isDarkTheme ?? true;

  const minimal: VariantDirection = {
    id: 'minimal',
    index: 1,
    label: 'Minimal',
    summary: 'Open whitespace, crisp hairline border, zero drop shadow.',
    cssOverrides: isDark
      ? {
          'background-color': '#111214',
          'background-image': 'none',
          color: '#F4F4F5',
          'border-color': 'rgba(255,255,255,0.10)',
          'border-width': '1px',
          'border-style': 'solid',
          'border-radius': '8px',
          'box-shadow': 'none',
          padding: '40px 32px',
          'letter-spacing': '-0.015em',
          gap: '24px',
        }
      : {
          'background-color': '#FAF9F6',
          'background-image': 'none',
          color: '#18181B',
          'border-color': 'rgba(24,24,27,0.10)',
          'border-width': '1px',
          'border-style': 'solid',
          'border-radius': '8px',
          'box-shadow': 'none',
          padding: '40px 32px',
          'letter-spacing': '-0.015em',
          gap: '24px',
        },
  };

  const highContrast: VariantDirection = {
    id: 'high-contrast',
    index: 2,
    label: 'High-Contrast',
    summary: 'Bold inverted surface, sharp edges, strong ink hierarchy.',
    cssOverrides: isDark
      ? {
          'background-color': '#09090B',
          'background-image': 'none',
          color: '#FFFFFF',
          'border-color': '#F4F4F5',
          'border-width': '2px',
          'border-style': 'solid',
          'border-radius': '0px',
          'box-shadow': '0 10px 0 0 rgba(37,99,235,0.9)',
          padding: '36px 28px',
          'letter-spacing': '-0.025em',
          gap: '16px',
        }
      : {
          'background-color': '#0F172A',
          'background-image': 'none',
          color: '#FFFFFF',
          'border-color': '#2563EB',
          'border-width': '2px',
          'border-style': 'solid',
          'border-radius': '0px',
          'box-shadow': '0 10px 0 0 rgba(37,99,235,0.85)',
          padding: '36px 28px',
          'letter-spacing': '-0.025em',
          gap: '16px',
        },
  };

  const bento: VariantDirection = {
    id: 'bento',
    index: 3,
    label: 'Bento',
    summary: 'Plush modular frame, soft tonal depth, airy inner rhythm.',
    cssOverrides: isDark
      ? {
          'background-color': '#181A20',
          'background-image':
            'linear-gradient(180deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0) 100%)',
          color: '#F8FAFC',
          'border-color': 'rgba(148,163,184,0.22)',
          'border-width': '1px',
          'border-style': 'solid',
          'border-radius': '20px',
          'box-shadow': '0 18px 40px -18px rgba(0,0,0,0.55)',
          padding: '32px',
          'letter-spacing': '-0.01em',
          gap: '20px',
        }
      : {
          'background-color': '#FFFFFF',
          'background-image':
            'linear-gradient(180deg, rgba(37,99,235,0.03) 0%, rgba(255,255,255,0) 100%)',
          color: '#0F172A',
          'border-color': 'rgba(15,23,42,0.12)',
          'border-width': '1px',
          'border-style': 'solid',
          'border-radius': '20px',
          'box-shadow': '0 18px 40px -18px rgba(15,23,42,0.16)',
          padding: '32px',
          'letter-spacing': '-0.01em',
          gap: '20px',
        },
  };

  return [minimal, highContrast, bento];
}

export function startVariantExploration(
  target: VariantTargetInfo,
  baselineStyles: Record<string, string>,
  options?: { isDarkTheme?: boolean; initialIndex?: VariantIndex },
): VariantExplorationState {
  const variants = buildThreeDirections({
    componentName: target.componentName,
    isDarkTheme: options?.isDarkTheme,
  });

  return {
    targetVreId: target.vreId,
    componentName: target.componentName,
    activeIndex: options?.initialIndex ?? 1,
    variants,
    baselineStyles: { ...baselineStyles },
  };
}

export function getActiveVariant(
  state: VariantExplorationState,
): VariantDirection {
  const found = state.variants.find((v) => v.index === state.activeIndex);
  return found ?? state.variants[0];
}

export function switchVariantDirection(
  state: VariantExplorationState,
  index: VariantIndex,
): VariantExplorationState {
  if (state.activeIndex === index) return state;
  return {
    ...state,
    activeIndex: index,
  };
}

export function keepWinningVariant(
  state: VariantExplorationState,
): VariantWinnerResult {
  const winner = getActiveVariant(state);
  return {
    targetVreId: state.targetVreId,
    componentName: state.componentName,
    directionId: winner.id,
    label: winner.label,
    cssOverrides: { ...winner.cssOverrides },
  };
}

export function discardVariantExploration(
  state: VariantExplorationState,
): VariantDiscardResult {
  return {
    targetVreId: state.targetVreId,
    restoreStyles: { ...state.baselineStyles },
  };
}

/**
 * Snapshot inline style values for every tracked property so Discard / Undo
 * restores exact prior inline state (empty string removes inline override).
 */
export function captureBaselineStyles(
  el: HTMLElement,
  variants?: readonly VariantDirection[],
): Record<string, string> {
  const keys = new Set<string>(VARIANT_TRACKED_PROPS);
  if (variants) {
    for (const v of variants) {
      for (const k of Object.keys(v.cssOverrides)) keys.add(k);
    }
  }
  const snapshot: Record<string, string> = {};
  for (const prop of keys) {
    snapshot[prop] = el.style.getPropertyValue(prop);
  }
  return snapshot;
}

/**
 * Apply a style override map onto a live HTMLElement. Empty string values clear
 * the corresponding inline property so the stylesheet rule shows through again.
 */
export function applyVariantStylesToElement(
  el: HTMLElement,
  styles: Record<string, string>,
): void {
  for (const [prop, value] of Object.entries(styles)) {
    if (value) {
      el.style.setProperty(prop, value);
    } else {
      el.style.removeProperty(prop);
    }
  }
}
