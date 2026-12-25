import type { DesignToken } from '../types/editor';

export type CritiqueLens = 'usability' | 'copy' | 'a11y' | 'brand';
export type FixStatus = 'open' | 'applied' | 'pending-hmr' | 'verified' | 'dismissed';

export interface CompanionFixItem {
  id: string;
  lens: CritiqueLens;
  severity: 'high' | 'medium' | 'low';
  title: string;
  rationale: string;
  vreId?: string;
  componentName?: string;
  cssOverrides?: Record<string, string>;
  tailwindClasses?: string[];
  textOverride?: string;
  ariaLabel?: string;
  tokenName?: string;
  status: FixStatus;
}

export interface ElementAuditSample {
  vreId?: string;
  componentName?: string;
  tagName: string;
  textContent: string;
  ariaLabel: string;
  role: string;
  hasSvgChild: boolean;
  isInteractive: boolean;
  width: number;
  height: number;
  fontSizePx: number;
  color: string;
  backgroundColor: string;
  borderRadiusPx: number;
  paddingTopPx: number;
  paddingRightPx: number;
  paddingBottomPx: number;
  paddingLeftPx: number;
  scrollWidth: number;
  clientWidth: number;
  headingLevel?: number;
  previousHeadingLevel?: number;
}

interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

export function parseCssColor(raw: string | undefined): Rgba | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase();
  if (!s || s === 'transparent') return { r: 0, g: 0, b: 0, a: 0 };

  const hex = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  if (hex) {
    const h = hex[1];
    if (h.length === 3) {
      return {
        r: parseInt(h[0] + h[0], 16),
        g: parseInt(h[1] + h[1], 16),
        b: parseInt(h[2] + h[2], 16),
        a: 1,
      };
    }
    if (h.length === 6 || h.length === 8) {
      return {
        r: parseInt(h.slice(0, 2), 16),
        g: parseInt(h.slice(2, 4), 16),
        b: parseInt(h.slice(4, 6), 16),
        a: h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1,
      };
    }
  }

  const rgb = s.match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/);
  if (rgb) {
    return {
      r: Math.max(0, Math.min(255, Number(rgb[1]))),
      g: Math.max(0, Math.min(255, Number(rgb[2]))),
      b: Math.max(0, Math.min(255, Number(rgb[3]))),
      a: rgb[4] !== undefined ? Math.max(0, Math.min(1, Number(rgb[4]))) : 1,
    };
  }
  return null;
}

function relativeLuminance({ r, g, b }: Rgba): number {
  const linearize = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function computeContrastRatio(fgRaw: string, bgRaw: string): number | null {
  const fg = parseCssColor(fgRaw);
  const bg = parseCssColor(bgRaw);
  if (!fg || !bg || bg.a === 0 || fg.a === 0) return null;
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function colorDistance(a: Rgba, b: Rgba): number {
  return Math.sqrt(
    Math.pow(a.r - b.r, 2) + Math.pow(a.g - b.g, 2) + Math.pow(a.b - b.b, 2)
  );
}

function parsePxNum(raw: string | undefined): number | null {
  if (!raw) return null;
  const m = raw.match(/-?\d+(?:\.\d+)?/);
  if (!m) return null;
  const v = Number(m[0]);
  return Number.isFinite(v) ? v : null;
}

function suggestHighContrastText(bgRaw: string): { css: string; tw: string } {
  const bg = parseCssColor(bgRaw);
  if (!bg) return { css: '#f8fafc', tw: 'text-slate-50' };
  const lum = relativeLuminance(bg);
  return lum > 0.45
    ? { css: '#0f172a', tw: 'text-slate-900' }
    : { css: '#f8fafc', tw: 'text-slate-50' };
}

function buildFixId(prefix: string, idx: number): string {
  return `${prefix}_${idx + 1}`;
}

/**
 * Pure deterministic evaluator producing actionable Fix List items across
 * `@critic` (usability + copy + a11y), `@a11y`, and `@brand` (token drift).
 */
export function evaluateElementCritique(
  samples: ElementAuditSample[],
  options: {
    mode: 'review' | 'critic' | 'a11y' | 'brand';
    tokens?: DesignToken[];
    pushBackNote?: string;
  }
): CompanionFixItem[] {
  const { mode, tokens = [], pushBackNote } = options;
  const items: CompanionFixItem[] = [];
  const noteLower = (pushBackNote || '').toLowerCase();

  const colorTokens = tokens
    .filter((t) => t.category === 'color')
    .map((t) => ({ token: t, rgba: parseCssColor(t.value) }))
    .filter((entry): entry is { token: DesignToken; rgba: Rgba } => Boolean(entry.rgba && entry.rgba.a > 0));

  const radiusTokens = tokens
    .filter((t) => t.category === 'radius')
    .map((t) => ({ token: t, px: parsePxNum(t.value) }))
    .filter((entry): entry is { token: DesignToken; px: number } => entry.px !== null);

  for (const s of samples) {
    if (items.length >= 10) break;
    const targetName = s.componentName || s.tagName.toLowerCase();

    // --- A11Y CHECKS (@review, @a11y & @critic) ---
    if (mode === 'review' || mode === 'a11y' || mode === 'critic') {
      // 1. Contrast check
      const ratio = computeContrastRatio(s.color, s.backgroundColor);
      const minRatio = s.fontSizePx >= 18 ? 3.0 : 4.5;
      if (ratio !== null && s.textContent.trim().length > 0 && ratio < minRatio) {
        const rec = suggestHighContrastText(s.backgroundColor);
        items.push({
          id: buildFixId('a11y_contrast', items.length),
          lens: 'a11y',
          severity: ratio < 3 ? 'high' : 'medium',
          title: `Boost contrast (${ratio.toFixed(1)}:1 → ≥${minRatio}:1)`,
          rationale: `<${targetName} /> text falls below WCAG AA contrast on its background.`,
          vreId: s.vreId,
          componentName: targetName,
          cssOverrides: { color: rec.css },
          tailwindClasses: [rec.tw],
          status: 'open',
        });
      }

      // 2. Tap target < 44px
      if (s.isInteractive && s.width > 0 && s.height > 0 && (s.height < 44 || s.width < 44)) {
        const targetMinH = Math.max(44, Math.ceil(s.height));
        const targetMinW = Math.max(44, Math.ceil(s.width));
        items.push({
          id: buildFixId('a11y_tap', items.length),
          lens: 'a11y',
          severity: 'medium',
          title: `Raise tap target (${Math.round(s.width)}×${Math.round(s.height)}px → 44px min)`,
          rationale: `Interactive control in <${targetName} /> is under 44×44px for touch ergonomics.`,
          vreId: s.vreId,
          componentName: targetName,
          cssOverrides: { minHeight: `${targetMinH}px`, minWidth: `${targetMinW}px` },
          tailwindClasses: ['min-h-[44px]', 'min-w-[44px]'],
          status: 'open',
        });
      }

      // 3. Icon button missing aria-label
      if (
        s.isInteractive &&
        s.hasSvgChild &&
        s.textContent.trim().length === 0 &&
        s.ariaLabel.trim().length === 0
      ) {
        items.push({
          id: buildFixId('a11y_aria', items.length),
          lens: 'a11y',
          severity: 'high',
          title: 'Add aria-label to icon button',
          rationale: `<${targetName} /> has no visible text or accessible name for screen readers.`,
          vreId: s.vreId,
          componentName: targetName,
          ariaLabel: `${targetName} action`,
          status: 'open',
        });
      }

      // 4. Clipped text overflow
      if (s.clientWidth > 0 && s.scrollWidth > s.clientWidth + 2 && s.textContent.trim().length > 0) {
        items.push({
          id: buildFixId('a11y_clip', items.length),
          lens: 'a11y',
          severity: 'medium',
          title: `Fix clipped text (${Math.round(s.scrollWidth - s.clientWidth)}px overflow)`,
          rationale: `Label inside <${targetName} /> exceeds container width and may truncate.`,
          vreId: s.vreId,
          componentName: targetName,
          cssOverrides: { whiteSpace: 'normal', overflow: 'visible', textOverflow: 'clip' },
          tailwindClasses: ['whitespace-normal', 'overflow-visible'],
          status: 'open',
        });
      }

      // 5. Heading hierarchy skip
      if (
        s.headingLevel &&
        s.previousHeadingLevel &&
        s.headingLevel > s.previousHeadingLevel + 1
      ) {
        items.push({
          id: buildFixId('a11y_heading', items.length),
          lens: 'a11y',
          severity: 'low',
          title: `Heading jump (h${s.previousHeadingLevel} → h${s.headingLevel})`,
          rationale: `Skipped heading level hurts document outline navigation.`,
          vreId: s.vreId,
          componentName: targetName,
          status: 'open',
        });
      }
    }

    // --- USABILITY & COPY LENSES (@review & @critic) ---
    if (mode === 'review' || mode === 'critic') {
      const avgPad = (s.paddingTopPx + s.paddingRightPx + s.paddingBottomPx + s.paddingLeftPx) / 4;
      if (s.isInteractive && avgPad < 8 && s.textContent.trim().length > 0) {
        items.push({
          id: buildFixId('ux_pad', items.length),
          lens: 'usability',
          severity: 'medium',
          title: 'Add breathing room inside control',
          rationale: `<${targetName} /> has tight padding (${Math.round(avgPad)}px avg); aim for 10–16px.`,
          vreId: s.vreId,
          componentName: targetName,
          cssOverrides: { padding: '10px 16px' },
          tailwindClasses: ['px-4', 'py-2.5'],
          status: 'open',
        });
      }

      const txt = s.textContent.trim();
      if (txt && s.isInteractive && /\b(?:click here|submit|learn more)\b/i.test(txt)) {
        const replacement = /\blearn more\b/i.test(txt)
          ? 'See details'
          : /\bsubmit\b/i.test(txt)
            ? 'Save changes'
            : 'Continue';
        items.push({
          id: buildFixId('copy_cta', items.length),
          lens: 'copy',
          severity: 'low',
          title: `Sharpen CTA copy (“${txt}” → “${replacement}”)`,
          rationale: 'Specific verbs improve scanability and click confidence.',
          vreId: s.vreId,
          componentName: targetName,
          textOverride: replacement,
          status: 'open',
        });
      } else if (txt && txt.split(/\s+/).length > 26 && s.tagName === 'P') {
        const shorter = txt.split(/\s+/).slice(0, 16).join(' ').replace(/[,:;]$/, '') + '.';
        items.push({
          id: buildFixId('copy_len', items.length),
          lens: 'copy',
          severity: 'low',
          title: 'Tighten paragraph for fast scanning',
          rationale: `Paragraph runs ${txt.split(/\s+/).length} words; concise phrasing improves clarity.`,
          vreId: s.vreId,
          componentName: targetName,
          textOverride: shorter,
          status: 'open',
        });
      }
    }

    // --- BRAND TOKEN GUARDRAIL (@review & @brand) ---
    if (mode === 'review' || mode === 'brand') {
      const bgRgba = parseCssColor(s.backgroundColor);
      if (bgRgba && bgRgba.a > 0.2 && colorTokens.length > 0) {
        let best = colorTokens[0];
        let bestDist = colorDistance(bgRgba, best.rgba);
        for (const entry of colorTokens) {
          const d = colorDistance(bgRgba, entry.rgba);
          if (d < bestDist) {
            bestDist = d;
            best = entry;
          }
        }
        if (bestDist > 12 && bestDist < 120) {
          items.push({
            id: buildFixId('brand_bg', items.length),
            lens: 'brand',
            severity: 'medium',
            title: `Snap background to ${best.token.name}`,
            rationale: `Current fill drifts from nearest page token (${best.token.value}).`,
            vreId: s.vreId,
            componentName: targetName,
            tokenName: best.token.name,
            cssOverrides: { backgroundColor: `var(${best.token.name}, ${best.token.value})` },
            tailwindClasses: [`bg-[${best.token.value}]`],
            status: 'open',
          });
        }
      }

      if (s.borderRadiusPx > 0 && s.borderRadiusPx < 999 && radiusTokens.length > 0) {
        let best = radiusTokens[0];
        let bestDiff = Math.abs(s.borderRadiusPx - best.px);
        for (const entry of radiusTokens) {
          const diff = Math.abs(s.borderRadiusPx - entry.px);
          if (diff < bestDiff) {
            bestDiff = diff;
            best = entry;
          }
        }
        if (bestDiff >= 2) {
          items.push({
            id: buildFixId('brand_radius', items.length),
            lens: 'brand',
            severity: 'low',
            title: `Snap radius (${Math.round(s.borderRadiusPx)}px → ${best.px}px)`,
            rationale: `Align corners with token ${best.token.name}.`,
            vreId: s.vreId,
            componentName: targetName,
            tokenName: best.token.name,
            cssOverrides: { borderRadius: `${best.px}px` },
            tailwindClasses: [`rounded-[${best.px}px]`],
            status: 'open',
          });
        }
      }
    }
  }

  const severityRank: Record<CompanionFixItem['severity'], number> = {
    high: 0,
    medium: 1,
    low: 2,
  };
  let ordered = mode === 'review'
    ? [...items].sort((a, b) => severityRank[a.severity] - severityRank[b.severity])
    : items;

  // Respect inline push-back note ("skip contrast", "focus on copy", etc.)
  if (noteLower) {
    if (/\b(?:skip|ignore|no)\s+contrast\b/.test(noteLower)) {
      ordered = ordered.filter((it) => !it.id.startsWith('a11y_contrast'));
    } else if (/\b(?:only|focus\s+on)\s+copy\b/.test(noteLower)) {
      ordered = ordered.filter((it) => it.lens === 'copy');
    } else if (/\b(?:only|focus\s+on)\s+a11y\b/.test(noteLower)) {
      ordered = ordered.filter((it) => it.lens === 'a11y');
    } else if (/\b(?:more\s+subtle|lighter|keep\s+compact)\b/.test(noteLower)) {
      ordered = ordered.map((it) =>
        it.cssOverrides?.padding
          ? { ...it, cssOverrides: { ...it.cssOverrides, padding: '8px 12px' }, tailwindClasses: ['px-3', 'py-2'] }
          : it
      );
    }
  }

  return ordered;
}

function getEffectiveBackgroundColor(el: HTMLElement): string {
  let cur: HTMLElement | null = el;
  while (cur) {
    const bg = getComputedStyle(cur).backgroundColor;
    const parsed = parseCssColor(bg);
    if (parsed && parsed.a > 0.1) return bg;
    cur = cur.parentElement;
  }
  return 'rgb(15, 23, 42)';
}

function parseComputedPx(raw: string): number {
  const n = parseFloat(raw);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Collects live DOM samples for the selected element (or parent/page scope) and
 * returns deterministic Fix List items for `@critic`, `@a11y`, or `@brand`.
 */
export function runCompanionCritiqueOnDom(params: {
  rootEl: HTMLElement | null;
  scope: 'selected' | 'parent' | 'page';
  mode: 'review' | 'critic' | 'a11y' | 'brand';
  tokens?: DesignToken[];
  componentName?: string;
  pushBackNote?: string;
}): CompanionFixItem[] {
  if (typeof document === 'undefined' || typeof getComputedStyle !== 'function') return [];
  const { rootEl, scope, mode, tokens = [], componentName, pushBackNote } = params;

  const scopeRoot: HTMLElement =
    scope === 'page'
      ? document.body
      : scope === 'parent'
        ? rootEl?.parentElement ?? document.body
        : rootEl ?? document.body;

  const targets: HTMLElement[] = [];
  if (scope === 'selected' && rootEl) {
    targets.push(rootEl);
    rootEl
      .querySelectorAll<HTMLElement>('button, a, h1, h2, h3, p, [role="button"]')
      .forEach((child) => {
        if (targets.length < 10 && !child.closest('[data-morph-ignore="true"]')) {
          targets.push(child);
        }
      });
  } else {
    const candidates = scopeRoot.querySelectorAll<HTMLElement>(
      'button, a, h1, h2, h3, h4, p, [role="button"], article, section > div'
    );
    candidates.forEach((el) => {
      if (targets.length >= 24) return;
      if (el.closest('[data-morph-ignore="true"]')) return;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      targets.push(el);
    });
  }

  let prevHeading: number | undefined;
  const samples: ElementAuditSample[] = targets.map((el) => {
    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    const tag = el.tagName.toUpperCase();
    const hMatch = tag.match(/^H([1-6])$/);
    const headingLevel = hMatch ? Number(hMatch[1]) : undefined;
    const sample: ElementAuditSample = {
      vreId: el.getAttribute('data-vre-id') || undefined,
      componentName: componentName || el.getAttribute('data-morph-component') || tag.toLowerCase(),
      tagName: tag,
      textContent: (el.textContent || '').trim().slice(0, 180),
      ariaLabel: el.getAttribute('aria-label') || '',
      role: el.getAttribute('role') || '',
      hasSvgChild: Boolean(el.querySelector('svg')),
      isInteractive: tag === 'BUTTON' || tag === 'A' || el.getAttribute('role') === 'button',
      width: rect.width,
      height: rect.height,
      fontSizePx: parseComputedPx(cs.fontSize),
      color: cs.color,
      backgroundColor: getEffectiveBackgroundColor(el),
      borderRadiusPx: parseComputedPx(cs.borderRadius),
      paddingTopPx: parseComputedPx(cs.paddingTop),
      paddingRightPx: parseComputedPx(cs.paddingRight),
      paddingBottomPx: parseComputedPx(cs.paddingBottom),
      paddingLeftPx: parseComputedPx(cs.paddingLeft),
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      headingLevel,
      previousHeadingLevel: prevHeading,
    };
    if (headingLevel) prevHeading = headingLevel;
    return sample;
  });

  return evaluateElementCritique(samples, { mode, tokens, pushBackNote });
}
