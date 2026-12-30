import type { EditSession } from '../../types/editor';
import {
  WCAG_AA_BODY_RATIO,
  WCAG_AA_LARGE_RATIO,
  isLargeTextWcagAA,
} from '../audit/auditStandards';
import { resolveEffectiveBackground, rgbTupleToHex } from '../dom/domScanner';
import { getContrastRatio } from '../tokens/contrast';

export interface PreExportGuardrailSummary {
  contrastIssues: number;
  overflowIssues: number;
  affectedContrastVreIds: string[];
  allClear: boolean;
}

function isTransparentCssBg(raw: string): boolean {
  const norm = raw.trim().toLowerCase().replace(/\s+/g, '');
  return !norm || norm === 'transparent' || norm === 'rgba(0,0,0,0)';
}

function resolveGuardrailBackground(
  rawBg: string,
  el: HTMLElement | null
): string {
  if (rawBg && !isTransparentCssBg(rawBg)) return rawBg;
  if (!el) return '';
  try {
    if (typeof document !== 'undefined' && typeof getComputedStyle === 'function') {
      const tuple = resolveEffectiveBackground(el);
      if (tuple[3] > 0) return rgbTupleToHex(tuple);
    }
  } catch {
    // Fall through to parent walk
  }
  let cur: HTMLElement | null = el.parentElement ?? null;
  while (cur) {
    const pcs =
      typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
        ? window.getComputedStyle(cur)
        : null;
    const pbg = pcs?.backgroundColor || '';
    if (pbg && !isTransparentCssBg(pbg)) return pbg;
    cur = cur.parentElement ?? null;
  }
  return '#FFFFFF';
}

/**
 * Computes a lightweight pre-export audit summary over enabled edits checking
 * WCAG AA contrast (4.5:1 normal / 3:1 large) and mobile/tablet overflow count.
 */
export function computePreExportGuardrails(
  edits: EditSession[],
  overflowCount = 0,
  resolveElement?: (vreId: string) => HTMLElement | null
): PreExportGuardrailSummary {
  const affectedContrastVreIds: string[] = [];

  for (const ed of edits) {
    if (!ed.enabled || ed.deleted) continue;

    const el = resolveElement?.(ed.vreId) ?? null;
    const cs =
      el && typeof window !== 'undefined' && typeof window.getComputedStyle === 'function'
        ? window.getComputedStyle(el)
        : null;

    const fg = ed.overrides.color || cs?.color || ed.baselineBox.color || '';
    const rawBg =
      ed.overrides.backgroundColor || cs?.backgroundColor || ed.baselineBox.backgroundColor || '';
    const bg = resolveGuardrailBackground(rawBg, el);

    if (!fg || !bg || isTransparentCssBg(bg)) {
      continue;
    }

    const res = getContrastRatio(fg, bg);
    if (!res) continue;

    const fontSizePx = parseFloat(ed.overrides.fontSize || cs?.fontSize || ed.baselineBox.fontSize || '14px');
    const fontWeight = ed.overrides.fontWeight || cs?.fontWeight || ed.baselineBox.fontWeight || '400';
    const minRatio = isLargeTextWcagAA(fontSizePx, fontWeight)
      ? WCAG_AA_LARGE_RATIO
      : WCAG_AA_BODY_RATIO;

    if (res.ratio < minRatio) {
      affectedContrastVreIds.push(ed.vreId);
    }
  }

  const contrastIssues = affectedContrastVreIds.length;
  const overflowIssues = Math.max(0, overflowCount);

  return {
    contrastIssues,
    overflowIssues,
    affectedContrastVreIds,
    allClear: contrastIssues === 0 && overflowIssues === 0,
  };
}
