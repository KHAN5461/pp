import { MIN_TAP_TARGET_PX, WCAG_AA_BODY_RATIO, WCAG_AA_LARGE_RATIO } from '../audit/auditStandards';
import { getContrastRatio } from '../tokens/contrast';

export interface AutoHealResult {
  cssOverrides: Record<string, string>;
  healedReasons: string[];
}

const GRID_SNAP_PROPS = new Set([
  'padding',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'margin',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'gap',
  'rowGap',
  'columnGap',
  'borderRadius',
]);

function snapSinglePxValue(prop: string, rawValue: string): { value: string; snapped: boolean } {
  const v = rawValue.trim();
  const m = v.match(/^(-?\d+(?:\.\d+)?)px$/i);
  if (!m) return { value: rawValue, snapped: false };
  const n = parseFloat(m[1]);
  if (!Number.isFinite(n)) return { value: rawValue, snapped: false };
  // Preserve 0px, 2px hairlines, and pill values (>= 900px like 9999px)
  if (n === 0 || (prop === 'borderRadius' && (n === 2 || n >= 900))) {
    return { value: rawValue, snapped: false };
  }
  const snapped = Math.round(n / 4) * 4;
  if (snapped === n) return { value: rawValue, snapped: false };
  return { value: `${snapped}px`, snapped: true };
}

function isLargeText(overrides: Record<string, string>, cs: CSSStyleDeclaration | null): boolean {
  const rawSize = overrides.fontSize || cs?.fontSize || '14px';
  const rawWeight = overrides.fontWeight || cs?.fontWeight || '400';
  const px = parseFloat(rawSize);
  const weight = parseInt(rawWeight, 10) || (rawWeight === 'bold' ? 700 : 400);
  if (!Number.isFinite(px)) return false;
  return px >= 24 || (px >= 18 && weight >= 600);
}

/**
 * Pure, fast (< 5ms) deterministic post-processor that validates and heals
 * AI-generated CSS overrides before Morph previews or applies them.
 */
export function autoHealCssOverrides(
  overrides: Record<string, string>,
  targetEl?: HTMLElement | null
): AutoHealResult {
  const next: Record<string, string> = { ...overrides };
  const healed = new Set<string>();
  const cs =
    targetEl && typeof window !== 'undefined' ? window.getComputedStyle(targetEl) : null;

  // 1. 4px Grid Snap on single-value px lengths
  for (const [prop, val] of Object.entries(next)) {
    if (!GRID_SNAP_PROPS.has(prop)) continue;
    const { value, snapped } = snapSinglePxValue(prop, val);
    if (snapped) {
      next[prop] = value;
      healed.add('4px-grid');
    }
  }

  // 2. WCAG AA Contrast Auto-Fix
  const fg = next.color || cs?.color || '';
  const bg = next.backgroundColor || cs?.backgroundColor || '';
  if (fg && bg && bg !== 'rgba(0, 0, 0, 0)' && bg !== 'transparent') {
    const res = getContrastRatio(fg, bg);
    const minRatio = isLargeText(next, cs) ? WCAG_AA_LARGE_RATIO : WCAG_AA_BODY_RATIO;
    if (res && res.ratio < minRatio) {
      const darkFg = '#0F172A';
      const lightFg = '#F8FAFC';
      const darkRatio = getContrastRatio(darkFg, bg)?.ratio ?? 0;
      const lightRatio = getContrastRatio(lightFg, bg)?.ratio ?? 0;
      const pick = lightRatio >= darkRatio ? lightFg : darkFg;
      if (Math.max(lightRatio, darkRatio) > res.ratio) {
        next.color = pick;
        healed.add('contrast');
      }
    }
  }

  // 3. Tap-Target & Overflow Safety
  if (targetEl) {
    const tag = targetEl.tagName.toLowerCase();
    const isInteractive =
      tag === 'button' ||
      tag === 'a' ||
      tag === 'label' ||
      tag === 'summary' ||
      targetEl.getAttribute('role') === 'button' ||
      targetEl.hasAttribute('onclick') ||
      targetEl.tabIndex >= 0;
    const minH = parseFloat(next.minHeight || '0') || 0;
    if (isInteractive || minH >= MIN_TAP_TARGET_PX) {
      const h = parseFloat(next.height || '0') || targetEl.getBoundingClientRect?.().height || 0;
      if (isInteractive && h > 0 && h < MIN_TAP_TARGET_PX && minH < MIN_TAP_TARGET_PX) {
        next.minHeight = `${MIN_TAP_TARGET_PX}px`;
        healed.add('tap-target');
      }
      const effectiveMinH = parseFloat(next.minHeight || '0') || 0;
      if (effectiveMinH >= MIN_TAP_TARGET_PX || healed.has('tap-target')) {
        if ((cs?.display === 'inline' || cs?.display === 'inline-block') && !next.display) {
          next.display = 'inline-flex';
          if (!next.alignItems) next.alignItems = 'center';
          healed.add('tap-target');
        }
        const computedH = parseFloat(cs?.height || '0') || 0;
        const inlineH = parseFloat(next.height || '0') || 0;
        if (
          ((Number.isFinite(computedH) && computedH > 0 && computedH < MIN_TAP_TARGET_PX) ||
            (Number.isFinite(inlineH) && inlineH > 0 && inlineH < MIN_TAP_TARGET_PX) ||
            (h > 0 && h < MIN_TAP_TARGET_PX)) &&
          next.height !== 'auto'
        ) {
          next.height = 'auto';
          healed.add('tap-target');
        }
        const rawMaxH = cs?.maxHeight;
        if (rawMaxH && rawMaxH !== 'none' && parseFloat(rawMaxH) < MIN_TAP_TARGET_PX && !next.maxHeight) {
          next.maxHeight = 'none';
          healed.add('tap-target');
        }
      }
    }

    if (
      targetEl.isConnected &&
      targetEl.clientWidth > 0 &&
      targetEl.scrollWidth > targetEl.clientWidth + 2
    ) {
      const padLeft = parseFloat(next.paddingLeft || next.padding || '0');
      if (Number.isFinite(padLeft) && padLeft >= 16) {
        const stepped = `${Math.max(8, Math.round((padLeft - 4) / 4) * 4)}px`;
        if (next.paddingLeft) next.paddingLeft = stepped;
        if (next.paddingRight) next.paddingRight = stepped;
        if (next.padding) next.padding = stepped;
        healed.add('overflow');
      } else if (next.fontSize) {
        const fs = parseFloat(next.fontSize);
        if (Number.isFinite(fs) && fs > 12) {
          next.fontSize = `${Math.max(12, Math.round(fs - 2))}px`;
          healed.add('overflow');
        }
      }
    }
  }

  return {
    cssOverrides: next,
    healedReasons: Array.from(healed),
  };
}
