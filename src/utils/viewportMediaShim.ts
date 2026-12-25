const savedMediaText = new Map<CSSMediaRule, string>();
let activeShimWidth: number | null = null;

function toPx(numStr: string, unit: string, rootFontPx: number): number {
  const n = parseFloat(numStr);
  if (!Number.isFinite(n)) return NaN;
  const u = unit.toLowerCase();
  if (u === 'rem' || u === 'em') return n * rootFontPx;
  return n;
}

/**
 * Evaluates simple width-based CSS media query clauses (min-width, max-width,
 * and Tailwind v4 range syntax like `width >= 48rem` / `width < 40rem`).
 * Returns `true`/`false` when at least one width constraint is found, or `null`
 * when the query contains no width constraint (e.g. `prefers-color-scheme`).
 */
export function evaluateWidthMediaQuery(
  mediaText: string,
  targetWidth: number,
  rootFontPx = 16
): boolean | null {
  const query = mediaText.trim();
  if (!query || query === 'all' || query === 'not all' || query === 'screen') return null;

  let matchedAnyConstraint = false;
  let allSatisfied = true;

  const check = (pass: boolean) => {
    matchedAnyConstraint = true;
    if (!pass) allSatisfied = false;
  };

  // Classic min-width: 768px / 48rem
  for (const m of query.matchAll(/min-width\s*:\s*([\d.]+)(px|rem|em)/gi)) {
    const px = toPx(m[1], m[2], rootFontPx);
    if (Number.isFinite(px)) check(targetWidth >= px);
  }

  // Classic max-width: 639px / 40rem
  for (const m of query.matchAll(/max-width\s*:\s*([\d.]+)(px|rem|em)/gi)) {
    const px = toPx(m[1], m[2], rootFontPx);
    if (Number.isFinite(px)) check(targetWidth <= px);
  }

  // Range syntax: width >= 48rem, width > 640px, width <= 768px, width < 40rem
  for (const m of query.matchAll(/\bwidth\s*(>=|<=|>|<)\s*([\d.]+)(px|rem|em)/gi)) {
    const op = m[1];
    const px = toPx(m[2], m[3], rootFontPx);
    if (!Number.isFinite(px)) continue;
    if (op === '>=') check(targetWidth >= px);
    else if (op === '>') check(targetWidth > px);
    else if (op === '<=') check(targetWidth <= px);
    else if (op === '<') check(targetWidth < px);
  }

  // Reversed range syntax: 48rem <= width
  for (const m of query.matchAll(/([\d.]+)(px|rem|em)\s*(>=|<=|>|<)\s*width\b/gi)) {
    const px = toPx(m[1], m[2], rootFontPx);
    const op = m[3];
    if (!Number.isFinite(px)) continue;
    if (op === '<=') check(px <= targetWidth);
    else if (op === '<') check(px < targetWidth);
    else if (op === '>=') check(px >= targetWidth);
    else if (op === '>') check(px > targetWidth);
  }

  return matchedAnyConstraint ? allSatisfied : null;
}

function isMorphStyleSheet(sheet: CSSStyleSheet): boolean {
  const owner = sheet.ownerNode as HTMLElement | null;
  if (!owner) return false;
  if (owner.id && (owner.id.startsWith('vre-') || owner.id.startsWith('morph-'))) return true;
  if (owner.closest?.('#visual-react-editor-root')) return true;
  return false;
}

function walkRules(rules: CSSRuleList, targetWidth: number, rootFontPx: number): void {
  for (let i = 0; i < rules.length; i++) {
    const rule = rules[i];
    if (rule instanceof CSSMediaRule) {
      const original = savedMediaText.get(rule) ?? rule.media.mediaText;
      const result = evaluateWidthMediaQuery(original, targetWidth, rootFontPx);
      if (result !== null) {
        if (!savedMediaText.has(rule)) {
          savedMediaText.set(rule, original);
        }
        rule.media.mediaText = result ? 'all' : 'not all';
      }
      if (rule.cssRules && rule.cssRules.length > 0) {
        walkRules(rule.cssRules, targetWidth, rootFontPx);
      }
    } else if ('cssRules' in rule) {
      const grouping = rule as CSSGroupingRule;
      if (grouping.cssRules && grouping.cssRules.length > 0) {
        walkRules(grouping.cssRules, targetWidth, rootFontPx);
      }
    }
  }
}

export function restoreViewportMediaShim(): void {
  for (const [rule, original] of savedMediaText.entries()) {
    try {
      rule.media.mediaText = original;
    } catch {
      // Ignore detached stylesheets
    }
  }
  savedMediaText.clear();
  activeShimWidth = null;
}

export function applyViewportMediaShim(targetWidth: number | null): void {
  if (typeof document === 'undefined' || typeof CSSMediaRule === 'undefined') return;
  if (!targetWidth) {
    restoreViewportMediaShim();
    return;
  }
  if (activeShimWidth === targetWidth && savedMediaText.size > 0) return;

  // Always evaluate against original media queries when switching 768 <-> 390
  restoreViewportMediaShim();

  const rootFontPx =
    (typeof window !== 'undefined' &&
      parseFloat(window.getComputedStyle(document.documentElement).fontSize)) ||
    16;

  for (let i = 0; i < document.styleSheets.length; i++) {
    const sheet = document.styleSheets[i];
    if (isMorphStyleSheet(sheet)) continue;
    let rules: CSSRuleList;
    try {
      rules = sheet.cssRules;
    } catch {
      // Cross-origin stylesheet — skip safely
      continue;
    }
    walkRules(rules, targetWidth, rootFontPx);
  }
  activeShimWidth = targetWidth;
}
