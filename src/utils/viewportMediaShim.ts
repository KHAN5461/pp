const savedMediaText = new Map<CSSMediaRule, string>();
let activeShimWidth: number | null = null;

function toPx(numStr: string, unit: string, rootFontPx: number): number {
  const n = parseFloat(numStr);
  if (!Number.isFinite(n)) return NaN;
  const u = unit.toLowerCase();
  if (u === 'rem' || u === 'em') return n * rootFontPx;
  return n;
}

function splitTopLevelCommas(query: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < query.length; i++) {
    const ch = query[i];
    if (ch === '(') depth += 1;
    else if (ch === ')' && depth > 0) depth -= 1;
    else if (ch === ',' && depth === 0) {
      parts.push(query.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(query.slice(start));
  return parts;
}

function evaluateSingleWidthBranch(
  branch: string,
  targetWidth: number,
  rootFontPx: number
): boolean | null {
  let query = branch.trim();
  if (!query || query === 'all' || query === 'not all' || query === 'screen') return null;

  let negated = false;
  if (/^not\s+/i.test(query)) {
    negated = true;
    query = query.replace(/^not\s+/i, '').trim();
  }

  // Conservative fallback for MQ4 `or` or nested `(not ...)` expressions.
  if (/\bor\b/i.test(query) || /\(\s*not\b/i.test(query)) {
    return null;
  }

  let matchedAnyConstraint = false;
  let allSatisfied = true;

  const check = (pass: boolean) => {
    matchedAnyConstraint = true;
    if (!pass) allSatisfied = false;
  };

  let remainder = query;

  // Classic min-width: 768px / 48rem
  remainder = remainder.replace(
    /min-width\s*:\s*([\d.]+)(px|rem|em)/gi,
    (_match, numStr: string, unit: string) => {
      const px = toPx(numStr, unit, rootFontPx);
      if (!Number.isFinite(px)) return _match;
      check(targetWidth >= px);
      return ' ';
    }
  );

  // Classic max-width: 639px / 40rem
  remainder = remainder.replace(
    /max-width\s*:\s*([\d.]+)(px|rem|em)/gi,
    (_match, numStr: string, unit: string) => {
      const px = toPx(numStr, unit, rootFontPx);
      if (!Number.isFinite(px)) return _match;
      check(targetWidth <= px);
      return ' ';
    }
  );

  // Chained range syntax: 600px <= width <= 1200px
  remainder = remainder.replace(
    /([\d.]+)(px|rem|em)\s*(>=|<=|>|<)\s*width\s*(>=|<=|>|<)\s*([\d.]+)(px|rem|em)/gi,
    (_match, n1: string, u1: string, op1: string, op2: string, n2: string, u2: string) => {
      const px1 = toPx(n1, u1, rootFontPx);
      const px2 = toPx(n2, u2, rootFontPx);
      if (!Number.isFinite(px1) || !Number.isFinite(px2)) return _match;
      if (op1 === '<=') check(px1 <= targetWidth);
      else if (op1 === '<') check(px1 < targetWidth);
      else if (op1 === '>=') check(px1 >= targetWidth);
      else if (op1 === '>') check(px1 > targetWidth);
      if (op2 === '<=') check(targetWidth <= px2);
      else if (op2 === '<') check(targetWidth < px2);
      else if (op2 === '>=') check(targetWidth >= px2);
      else if (op2 === '>') check(targetWidth > px2);
      return ' ';
    }
  );

  // Range syntax: width >= 48rem, width > 640px, width <= 768px, width < 40rem
  remainder = remainder.replace(
    /\bwidth\s*(>=|<=|>|<)\s*([\d.]+)(px|rem|em)/gi,
    (_match, op: string, numStr: string, unit: string) => {
      const px = toPx(numStr, unit, rootFontPx);
      if (!Number.isFinite(px)) return _match;
      if (op === '>=') check(targetWidth >= px);
      else if (op === '>') check(targetWidth > px);
      else if (op === '<=') check(targetWidth <= px);
      else if (op === '<') check(targetWidth < px);
      return ' ';
    }
  );

  // Reversed range syntax: 48rem <= width
  remainder = remainder.replace(
    /([\d.]+)(px|rem|em)\s*(>=|<=|>|<)\s*width\b/gi,
    (_match, numStr: string, unit: string, op: string) => {
      const px = toPx(numStr, unit, rootFontPx);
      if (!Number.isFinite(px)) return _match;
      if (op === '<=') check(px <= targetWidth);
      else if (op === '<') check(px < targetWidth);
      else if (op === '>=') check(px >= targetWidth);
      else if (op === '>') check(px > targetWidth);
      return ' ';
    }
  );

  // Strip allowed structural tokens; if any non-width feature or media type remains
  // (e.g. prefers-color-scheme, prefers-reduced-motion, orientation, print, hover, pointer, exact width),
  // bail out conservatively with null.
  const leftover = remainder
    .replace(/\b(?:only|screen|all|and)\b/gi, ' ')
    .replace(/[()\s]+/g, '');
  if (leftover.length > 0) return null;

  if (!matchedAnyConstraint) return null;
  return negated ? !allSatisfied : allSatisfied;
}

/**
 * Evaluates simple width-based CSS media query clauses (min-width, max-width,
 * comma-separated OR lists, leading `not`, and Tailwind v4 range syntax like
 * `width >= 48rem` / `width < 40rem`).
 * Returns `true`/`false` when every branch carries width constraints, or `null`
 * when any branch contains no width constraint (e.g. `prefers-color-scheme`).
 */
export function evaluateWidthMediaQuery(
  mediaText: string,
  targetWidth: number,
  rootFontPx = 16
): boolean | null {
  const query = mediaText.trim();
  if (!query || query === 'all' || query === 'not all' || query === 'screen') return null;

  const branches = splitTopLevelCommas(query)
    .map((b) => b.trim())
    .filter(Boolean);
  if (branches.length === 0) return null;

  let anyMatched = false;
  for (const branch of branches) {
    const result = evaluateSingleWidthBranch(branch, targetWidth, rootFontPx);
    if (result === null) {
      // Conservative: if any OR branch is non-width-based (e.g. prefers-color-scheme),
      // avoid overriding the combined media query rule.
      return null;
    }
    if (result) anyMatched = true;
  }

  return anyMatched;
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

  const sheets: CSSStyleSheet[] = Array.from(document.styleSheets);
  try {
    const adopted = (document as Document & { adoptedStyleSheets?: CSSStyleSheet[] }).adoptedStyleSheets;
    if (Array.isArray(adopted)) {
      sheets.push(...adopted);
    }
  } catch {
    // Ignore adoptedStyleSheets access errors
  }

  for (let i = 0; i < sheets.length; i++) {
    const sheet = sheets[i];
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
