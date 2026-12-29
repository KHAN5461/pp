import type { LiveDesignPatch } from '../../types/editor';
import { getContrastRatio } from '../tokens/contrast';
import { resolveEffectiveBackground, rgbTupleToHex } from '../dom/domScanner';

export interface DirectorPatchBaseline {
  contrastRatio: number | null;
  scrollOverflowPx: number;
  parentOverflowPx: number;
  heightPx: number;
}

export interface DirectorPatchVerification {
  ok: boolean;
  note?: string;
  reason?: string;
}

function getComputed(el: HTMLElement): CSSStyleDeclaration | null {
  try {
    const view = el.ownerDocument?.defaultView ?? (typeof window !== 'undefined' ? window : null);
    if (view && typeof view.getComputedStyle === 'function') {
      return view.getComputedStyle(el);
    }
    if (typeof getComputedStyle === 'function') {
      return getComputedStyle(el);
    }
  } catch {
    return null;
  }
  return null;
}

function getViewportWidth(el: HTMLElement): number {
  const w = el.ownerDocument?.defaultView?.innerWidth ?? (typeof window !== 'undefined' ? window.innerWidth : 0);
  return Number.isFinite(w) && w > 0 ? w : 0;
}

function readContrastRatio(el: HTMLElement): number | null {
  const cs = getComputed(el);
  if (!cs) return null;
  const fg = cs.color || '';
  if (!fg) return null;

  let bg = '';
  try {
    if (typeof document !== 'undefined' && typeof getComputedStyle === 'function') {
      bg = rgbTupleToHex(resolveEffectiveBackground(el));
    }
  } catch {
    bg = '';
  }

  if (!bg) {
    bg = cs.backgroundColor || '';
  }
  if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') {
    // Walk up parent chain in case running under a minimal DOM mock without global document
    let cur: HTMLElement | null = el.parentElement ?? null;
    while (cur) {
      const pcs = getComputed(cur);
      const pbg = pcs?.backgroundColor || '';
      if (pbg && pbg !== 'transparent' && pbg !== 'rgba(0, 0, 0, 0)') {
        bg = pbg;
        break;
      }
      cur = cur.parentElement ?? null;
    }
  }

  if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') {
    bg = '#FFFFFF';
  }

  return getContrastRatio(fg, bg)?.ratio ?? null;
}

function readOverflowMetrics(el: HTMLElement): { scrollOverflowPx: number; parentOverflowPx: number } {
  const viewportW = getViewportWidth(el);
  const elScrollW = Number.isFinite(el.scrollWidth) ? el.scrollWidth : 0;
  const scrollOverflowPx = viewportW > 0 ? Math.max(0, elScrollW - viewportW) : 0;

  const parent = el.parentElement;
  const parentScrollW = parent && Number.isFinite(parent.scrollWidth) ? parent.scrollWidth : 0;
  const parentClientW = parent && Number.isFinite(parent.clientWidth) ? parent.clientWidth : 0;
  const parentOverflowPx =
    parent && parentClientW > 0 ? Math.max(0, parentScrollW - parentClientW) : 0;

  return { scrollOverflowPx, parentOverflowPx };
}

function readHeight(el: HTMLElement): number {
  const h = el.getBoundingClientRect?.().height ?? 0;
  return Number.isFinite(h) ? h : 0;
}

/**
 * Captures lightweight (< 1ms) pre-apply metrics on the target element before
 * committing a Design Director live patch so post-apply checks can catch regressions.
 */
export function measureDirectorPatchBaseline(el: HTMLElement): DirectorPatchBaseline {
  const { scrollOverflowPx, parentOverflowPx } = readOverflowMetrics(el);
  return {
    contrastRatio: readContrastRatio(el),
    scrollOverflowPx,
    parentOverflowPx,
    heightPx: readHeight(el),
  };
}

/**
 * Verifies a single applied Design Director Track A patch on the touched DOM node (< 3ms).
 * Returns `{ ok: false, reason }` when contrast drops, horizontal overflow worsens,
 * or a tap-target fix stays under 44px height.
 */
export function verifyAppliedLivePatch(
  el: HTMLElement,
  patch: LiveDesignPatch,
  baseline?: DirectorPatchBaseline
): DirectorPatchVerification {
  const metaText = `${patch.id} ${patch.lawBadge} ${patch.title}`.toLowerCase();
  const cssKeys = Object.keys(patch.cssOverrides || {}).map((k) => k.toLowerCase());

  const checksContrast =
    cssKeys.includes('color') ||
    cssKeys.includes('backgroundcolor') ||
    cssKeys.includes('background-color') ||
    /contrast|wcag/.test(metaText);

  const checksOverflow =
    cssKeys.includes('whitespace') ||
    cssKeys.includes('white-space') ||
    /overflow|one line|nowrap/.test(metaText);

  const checksTapTarget =
    /tap-target|tap target|fitts|hit target/.test(metaText) ||
    ((cssKeys.includes('minheight') || cssKeys.includes('min-height')) &&
      /button|cta|tap|target/.test(metaText));

  let note: string | undefined;

  // 1. Contrast / color regression check
  if (checksContrast) {
    const afterRatio = readContrastRatio(el);
    if (
      baseline?.contrastRatio !== null &&
      baseline?.contrastRatio !== undefined &&
      afterRatio !== null &&
      afterRatio < baseline.contrastRatio - 0.05
    ) {
      return {
        ok: false,
        reason: `contrast dropped (${baseline.contrastRatio.toFixed(1)} → ${afterRatio.toFixed(1)}:1) on this surface`,
      };
    }
    if (afterRatio !== null) {
      if (
        baseline?.contrastRatio !== null &&
        baseline?.contrastRatio !== undefined &&
        Math.abs(afterRatio - baseline.contrastRatio) >= 0.05
      ) {
        note = `Verified · ${baseline.contrastRatio.toFixed(1)} → ${afterRatio.toFixed(1)}:1`;
      } else {
        note = `Verified · ${afterRatio.toFixed(1)}:1`;
      }
    }
  }

  // 2. Overflow / Buttons on One Line check
  if (checksOverflow) {
    const viewportW = getViewportWidth(el);
    const { scrollOverflowPx, parentOverflowPx } = readOverflowMetrics(el);

    if (baseline) {
      if (viewportW > 0 && el.scrollWidth > viewportW + 2 && scrollOverflowPx > baseline.scrollOverflowPx + 2) {
        return {
          ok: false,
          reason: 'caused horizontal overflow beyond viewport width',
        };
      }
      if (parentOverflowPx > baseline.parentOverflowPx + 2) {
        return {
          ok: false,
          reason: 'worsened parent horizontal overflow',
        };
      }
    } else if (viewportW > 0 && el.scrollWidth > viewportW + 2) {
      return {
        ok: false,
        reason: 'element exceeds viewport width',
      };
    }

    if (!note) {
      note = 'Verified · No overflow';
    }
  }

  // 3. Tap-target hit height check (>= 44px)
  if (checksTapTarget) {
    const afterHeight = readHeight(el);
    if (afterHeight > 0 && afterHeight < 44) {
      return {
        ok: false,
        reason: `tap target stayed ${Math.round(afterHeight)}px tall (<44px)`,
      };
    }
    if (afterHeight >= 44 && !note) {
      note = `Verified · ${Math.round(afterHeight)}px hit`;
    }
  }

  return {
    ok: true,
    note: note ?? 'Verified · Applied',
  };
}
