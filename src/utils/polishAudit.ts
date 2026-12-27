/**
 * Deterministic, zero-dependency Pre-Publish Polish audit (< 5ms, zero AI calls).
 * Surfaces senior-designer micro-craft fixes for pages that already pass core audits.
 */

export interface PolishFinding {
  id: string;
  title: string;
  lawBadge: string;
  track: 'live' | 'blueprint';
  vreId?: string;
  cssOverrides?: Record<string, string>;
  detail?: string;
  category?: 'polish' | 'motion';
}

const IGNORED_SELECTOR = '#visual-react-editor-root, [data-morph-ignore="true"]';
const NON_GPU_TRANSITION_PROPS = new Set([
  'all',
  'width',
  'height',
  'top',
  'left',
  'right',
  'bottom',
  'margin',
  'padding',
]);

const TEXT_CANDIDATE_SELECTOR =
  'p, span, a, li, button, label, small, h1, h2, h3, h4, h5, h6, figcaption, td, th';
const SHELL_CANDIDATE_SELECTOR = 'section, main, header, div, article';
const INTERACTIVE_SELECTOR = 'button, a, [role="button"], input, select, textarea';
const BUTTON_SELECTOR = 'button, a[role="button"]';

function isDocumentNode(node: Document | HTMLElement): node is Document {
  return typeof (node as Document).querySelectorAll === 'function' && 'documentElement' in node;
}

function isIgnoredElement(el: Element): boolean {
  try {
    if (typeof el.closest === 'function' && el.closest(IGNORED_SELECTOR)) {
      return true;
    }
  } catch {
    // Ignore selector errors on minimal mock nodes
  }
  return false;
}

function readVreId(el: Element): string | undefined {
  if (typeof el.getAttribute !== 'function') return undefined;
  return el.getAttribute('data-vre-id') || el.getAttribute('data-morph-id') || undefined;
}

function readComputedStyle(el: Element, win?: Window | null): CSSStyleDeclaration | null {
  try {
    if (win && typeof win.getComputedStyle === 'function') {
      return win.getComputedStyle(el);
    }
    if (typeof window !== 'undefined' && typeof window.getComputedStyle === 'function') {
      return window.getComputedStyle(el);
    }
    if (typeof globalThis.getComputedStyle === 'function') {
      return globalThis.getComputedStyle(el);
    }
  } catch {
    return null;
  }
  return null;
}

function isElementHidden(cs: CSSStyleDeclaration | null): boolean {
  if (!cs) return false;
  if (cs.display === 'none' || cs.visibility === 'hidden') return true;
  const opacity = parseFloat(cs.opacity);
  if (Number.isFinite(opacity) && opacity <= 0.01) return true;
  return false;
}

function safeLabel(el: Element, fallback: string): string {
  const txt = (el.textContent || '').replace(/\s+/g, ' ').trim();
  if (txt) return txt.length > 36 ? `${txt.slice(0, 35)}…` : txt;
  return fallback;
}

function countRenderedTextLines(el: Element, doc: Document | null): number {
  if (!doc || typeof doc.createRange !== 'function') return 0;
  try {
    const range = doc.createRange();
    range.selectNodeContents(el);
    const rects = range.getClientRects?.();
    if (!rects || rects.length <= 1) return rects?.length ?? 0;

    const rowTops: number[] = [];
    for (let i = 0; i < rects.length; i++) {
      const r = rects[i];
      if (!r || (r.width === 0 && r.height === 0)) continue;
      const top = Math.round(r.top);
      const sameRow = rowTops.some((existing) => Math.abs(existing - top) <= 3);
      if (!sameRow) rowTops.push(top);
    }
    return rowTops.length;
  } catch {
    return 0;
  }
}

function safeQueryAll(root: Document | HTMLElement, selector: string): Element[] {
  try {
    return Array.from(root.querySelectorAll(selector));
  } catch {
    return [];
  }
}

function checkWrappedButtons(
  root: Document | HTMLElement,
  doc: Document | null,
  win: Window | null
): PolishFinding[] {
  const findings: PolishFinding[] = [];
  const buttons = safeQueryAll(root, BUTTON_SELECTOR);
  let idx = 0;

  for (const el of buttons) {
    if (isIgnoredElement(el)) continue;
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;

    const cs = readComputedStyle(el, win);
    if (isElementHidden(cs)) continue;
    if (cs?.whiteSpace === 'nowrap' || cs?.whiteSpace === 'pre') continue;

    const lineCount = countRenderedTextLines(el, doc);
    if (lineCount >= 2) {
      findings.push({
        id: `polish-wrapped-button-${idx++}`,
        title: `Keep button label on one line ("${safeLabel(el, 'Button')}")`,
        lawBadge: 'Buttons on One Line',
        track: 'live',
        vreId: readVreId(el),
        cssOverrides: { whiteSpace: 'nowrap' },
        detail: `Text wraps onto ${lineCount} lines; set white-space: nowrap or shorten copy.`,
        category: 'polish',
      });
      if (findings.length >= 2) break;
    }
  }

  return findings;
}

function hasRaw100Vh(el: Element): boolean {
  const inlineHeight = (el as HTMLElement).style?.height || '';
  const inlineMinHeight = (el as HTMLElement).style?.minHeight || '';
  const styleAttr = typeof el.getAttribute === 'function' ? el.getAttribute('style') || '' : '';
  const className = typeof el.className === 'string' ? el.className : '';

  const combined = `${inlineHeight} ${inlineMinHeight} ${styleAttr}`.toLowerCase();
  if (/\b100svh\b|\b100dvh\b/.test(combined)) return false;
  if (/\b100vh\b/.test(combined)) return true;

  if (/\b(?:min-h-svh|h-svh|min-h-dvh|h-dvh)\b/.test(className)) return false;
  if (/\b(?:min-h-screen|h-screen|min-h-\[100vh\]|h-\[100vh\])\b/.test(className)) return true;

  return false;
}

function checkViewportHeightUnits(
  root: Document | HTMLElement,
  win: Window | null
): PolishFinding[] {
  const findings: PolishFinding[] = [];
  const containers = safeQueryAll(root, SHELL_CANDIDATE_SELECTOR);
  let idx = 0;

  for (const el of containers) {
    if (isIgnoredElement(el)) continue;
    if (!hasRaw100Vh(el)) continue;

    const cs = readComputedStyle(el, win);
    if (isElementHidden(cs)) continue;

    const tag = (el.tagName || 'section').toLowerCase();
    findings.push({
      id: `polish-svh-shell-${idx++}`,
      title: `Switch full-screen <${tag}> from 100vh to 100svh`,
      lawBadge: 'Full Screens in svh',
      track: 'live',
      vreId: readVreId(el),
      cssOverrides: { minHeight: '100svh' },
      detail: 'Classic 100vh clips behind mobile URL bars; 100svh fits safely on mobile viewports.',
      category: 'polish',
    });
    if (findings.length >= 2) break;
  }

  return findings;
}

function parseFontWeight(raw: string | undefined): number {
  if (!raw) return 400;
  const v = raw.trim().toLowerCase();
  if (v === 'normal') return 400;
  if (v === 'bold') return 700;
  if (v === 'lighter') return 300;
  if (v === 'bolder') return 700;
  const num = parseInt(v, 10);
  return Number.isFinite(num) ? num : 400;
}

function checkThinSmallText(
  root: Document | HTMLElement,
  win: Window | null
): PolishFinding[] {
  const findings: PolishFinding[] = [];
  const nodes = safeQueryAll(root, TEXT_CANDIDATE_SELECTOR);
  let idx = 0;

  for (const el of nodes) {
    if (isIgnoredElement(el)) continue;
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (!text) continue;

    const cs = readComputedStyle(el, win);
    if (!cs || isElementHidden(cs)) continue;

    const fontSize = parseFloat(cs.fontSize || '');
    const fontWeight = parseFontWeight(cs.fontWeight);
    if (Number.isFinite(fontSize) && fontSize > 0 && fontSize < 16 && fontWeight < 400) {
      findings.push({
        id: `polish-thin-small-text-${idx++}`,
        title: `Raise thin small text to weight 400 ("${safeLabel(el, 'Text')}")`,
        lawBadge: 'No Thin Small Text',
        track: 'live',
        vreId: readVreId(el),
        cssOverrides: { fontWeight: '400' },
        detail: `Detected ${fontSize}px text at weight ${fontWeight}; bump to 400 for crisp legibility.`,
        category: 'polish',
      });
      if (findings.length >= 2) break;
    }
  }

  return findings;
}

function hasNonEmptyMetaContent(doc: Document, selector: string): boolean {
  try {
    const el = doc.querySelector(selector);
    if (!el || typeof el.getAttribute !== 'function') return false;
    const content = el.getAttribute('content');
    return Boolean(content && content.trim().length > 0);
  } catch {
    return false;
  }
}

function checkMetaAndOgTags(doc: Document | null): PolishFinding[] {
  if (!doc || typeof doc.querySelector !== 'function') return [];

  const missing: string[] = [];
  if (!hasNonEmptyMetaContent(doc, 'meta[name="description"]')) {
    missing.push('meta[name="description"]');
  }
  if (!hasNonEmptyMetaContent(doc, 'meta[property="og:title"]')) {
    missing.push('meta[property="og:title"]');
  }
  if (!hasNonEmptyMetaContent(doc, 'meta[property="og:image"]')) {
    missing.push('meta[property="og:image"]');
  }

  if (missing.length === 0) return [];

  return [
    {
      id: 'polish-missing-meta-og',
      title: `Add missing SEO / OpenGraph tags (${missing.length})`,
      lawBadge: 'Meta Tags + OG Preview',
      track: 'blueprint',
      detail: `Missing in <head>: ${missing.join(', ')}. Add them in index.html or your root layout for rich link previews.`,
      category: 'polish',
    },
  ];
}

function hasActiveNonZeroDuration(rawDuration: string | undefined): boolean {
  if (!rawDuration) return false;
  return rawDuration
    .split(',')
    .map((part) => part.trim())
    .some((part) => {
      const n = parseFloat(part);
      return Number.isFinite(n) && n > 0;
    });
}

function detectNonGpuTransitionProps(el: Element, cs: CSSStyleDeclaration | null): string[] {
  const propListRaw = cs?.transitionProperty || (el as HTMLElement).style?.transitionProperty || '';
  const durationRaw = cs?.transitionDuration || '';
  const inlineTransition = (el as HTMLElement).style?.transition || '';

  const found = new Set<string>();

  if (propListRaw) {
    const active = durationRaw ? hasActiveNonZeroDuration(durationRaw) : true;
    if (active) {
      for (const token of propListRaw.split(',')) {
        const clean = token.trim().toLowerCase();
        if (NON_GPU_TRANSITION_PROPS.has(clean)) found.add(clean);
      }
    }
  }

  if (inlineTransition) {
    const lower = inlineTransition.toLowerCase();
    for (const part of lower.split(',')) {
      const trimmed = part.trim();
      const firstToken = trimmed.split(/\s+/)[0];
      const hasDuration = /\d*\.?\d+(?:ms|s)\b/.test(trimmed) && !/\b0(?:\.0+)?(?:ms|s)\b/.test(trimmed);
      if (firstToken && NON_GPU_TRANSITION_PROPS.has(firstToken) && (hasDuration || !trimmed.includes('0s'))) {
        found.add(firstToken);
      }
    }
  }

  return Array.from(found);
}

function checkNonGpuTransitions(
  root: Document | HTMLElement,
  win: Window | null
): PolishFinding[] {
  const findings: PolishFinding[] = [];
  const controls = safeQueryAll(root, INTERACTIVE_SELECTOR);
  let idx = 0;

  for (const el of controls) {
    if (isIgnoredElement(el)) continue;
    const cs = readComputedStyle(el, win);
    if (isElementHidden(cs)) continue;

    const badProps = detectNonGpuTransitionProps(el, cs);
    if (badProps.length > 0) {
      findings.push({
        id: `polish-non-gpu-transition-${idx++}`,
        title: `Replace transition: ${badProps.join(', ')} with GPU properties ("${safeLabel(el, el.tagName?.toLowerCase() || 'control')}")`,
        lawBadge: '24–60fps GPU-Only Properties',
        track: 'live',
        vreId: readVreId(el),
        cssOverrides: {
          transitionProperty: 'transform, opacity, background-color, border-color, color',
        },
        detail: `Animating ${badProps.join(', ')} can trigger layout reflows; prefer transform and opacity for smooth 60fps transitions.`,
        category: 'motion',
      });
      if (findings.length >= 2) break;
    }
  }

  return findings;
}

/**
 * Runs 5 deterministic Pre-Publish Polish checks against the live DOM (or a scoped root).
 * Safe to call in SSR/Node where `document` may be undefined (returns `[]`).
 */
export function runPolishAudit(root?: Document | HTMLElement): PolishFinding[] {
  const target = root ?? (typeof document !== 'undefined' ? document : undefined);
  if (!target) return [];

  const doc: Document | null = isDocumentNode(target)
    ? target
    : target.ownerDocument ?? (typeof document !== 'undefined' ? document : null);
  const win: Window | null = doc?.defaultView ?? (typeof window !== 'undefined' ? window : null);

  return [
    ...checkWrappedButtons(target, doc, win),
    ...checkViewportHeightUnits(target, win),
    ...checkThinSmallText(target, win),
    ...checkMetaAndOgTags(doc),
    ...checkNonGpuTransitions(target, win),
  ];
}
