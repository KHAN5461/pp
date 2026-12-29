import type { EditSession } from '../../types/editor';
import { getContrastRatio } from '../tokens/contrast';

export interface PreExportGuardrailSummary {
  contrastIssues: number;
  overflowIssues: number;
  affectedContrastVreIds: string[];
  allClear: boolean;
}

function isLargeTextForAa(
  overrides: Record<string, string>,
  baselineFontSize: string,
  baselineFontWeight: string
): boolean {
  const rawSize = overrides.fontSize || baselineFontSize || '14px';
  const rawWeight = overrides.fontWeight || baselineFontWeight || '400';
  const px = parseFloat(rawSize);
  const weight = parseInt(rawWeight, 10) || (rawWeight === 'bold' ? 700 : 400);
  if (!Number.isFinite(px)) return false;
  return px >= 24 || (px >= 18 && weight >= 600);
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
    const bg =
      ed.overrides.backgroundColor || cs?.backgroundColor || ed.baselineBox.backgroundColor || '';

    if (!fg || !bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)' || bg === 'rgba(0,0,0,0)') {
      continue;
    }

    const res = getContrastRatio(fg, bg);
    if (!res) continue;

    const large = isLargeTextForAa(
      ed.overrides,
      cs?.fontSize || ed.baselineBox.fontSize,
      cs?.fontWeight || ed.baselineBox.fontWeight
    );
    const minRatio = large ? 3.0 : 4.5;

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
