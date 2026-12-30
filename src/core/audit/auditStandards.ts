/**
 * Single source of truth for accessibility & ergonomics audit thresholds
 * shared across domScanner, responsiveAudit, uxTaxonomy, aiAutoHeal, and siteIntelligence.
 */

export const MIN_TAP_TARGET_PX = 44;
export const WCAG_AA_BODY_RATIO = 4.5;
export const WCAG_AA_LARGE_RATIO = 3.0;

/**
 * WCAG 2.1 AA large-text threshold:
 * - >= 18pt (24px) at any font weight, OR
 * - >= 14pt (18.67px) when bold (numeric weight >= 700).
 */
export function isLargeTextWcagAA(fontSizePx: number, fontWeight: number | string): boolean {
  if (!Number.isFinite(fontSizePx) || fontSizePx <= 0) return false;
  let numericWeight = 400;
  if (typeof fontWeight === 'number') {
    numericWeight = Number.isFinite(fontWeight) ? fontWeight : 400;
  } else if (typeof fontWeight === 'string') {
    const normalized = fontWeight.trim().toLowerCase();
    if (normalized === 'bold' || normalized === 'bolder') {
      numericWeight = 700;
    } else if (normalized === 'normal' || normalized === 'lighter') {
      numericWeight = 400;
    } else if (/^\d+(?:\.\d+)?$/.test(normalized)) {
      const parsed = parseFloat(normalized);
      numericWeight = Number.isFinite(parsed) ? parsed : 400;
    } else {
      numericWeight = 400;
    }
  }
  return fontSizePx >= 24 || (fontSizePx >= 18.67 && numericWeight >= 700);
}

