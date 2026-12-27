export interface OverrideRuleLike {
  vreId: string;
  styles: Record<string, string>;
}

/**
 * Fast structural equality check for live CSS override rule lists,
 * avoiding repeated JSON.stringify allocations on undo/sync cycles.
 */
export function areOverrideRulesEqual(a: OverrideRuleLike[], b: OverrideRuleLike[]): boolean {
  if (a === b) return true;
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const ra = a[i];
    const rb = b[i];
    if (ra.vreId !== rb.vreId) return false;
    const keysA = Object.keys(ra.styles);
    const keysB = Object.keys(rb.styles);
    if (keysA.length !== keysB.length) return false;
    for (let j = 0; j < keysA.length; j++) {
      const k = keysA[j];
      if (!Object.prototype.hasOwnProperty.call(rb.styles, k)) return false;
      if (ra.styles[k] !== rb.styles[k]) return false;
    }
  }
  return true;
}

export interface TextDeltaLike {
  before: string;
  after: string;
}

/**
 * Formats a human-readable before → after text delta summary.
 */
export function formatTextDeltaDiff(delta: TextDeltaLike | null | undefined): string | null {
  if (!delta) return null;
  const before = delta.before ?? '';
  const after = delta.after ?? '';
  if (before === after) return null;
  return `"${before}" → "${after}"`;
}

