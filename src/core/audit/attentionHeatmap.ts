import type { RectBox } from '../../types/editor';
import { getContrastRatio } from '../tokens/contrast';

let fallbackAttnCounter = 0;

function parseRgba(color: string): { r: number; g: number; b: number; a: number } | null {
  const m = (color || '').trim().match(/^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)$/i);
  if (!m) return null;
  return {
    r: Number(m[1]),
    g: Number(m[2]),
    b: Number(m[3]),
    a: m[4] === undefined ? 1 : Number(m[4]),
  };
}

function getOrAssignAttnVreId(el: HTMLElement): string {
  const existing = el.getAttribute('data-vre-id');
  if (existing) return existing;
  fallbackAttnCounter += 1;
  const id = `vre-attn-${fallbackAttnCounter}`;
  el.setAttribute('data-vre-id', id);
  return id;
}

export interface AttentionScoreBreakdown {
  sizeWeight: number;
  contrastWeight: number;
  fontWeightScore: number;
  saturationAccent: number;
  topFoldBias: number;
}

export interface AttentionHeatmapNode {
  vreId: string;
  tag: string;
  label: string;
  role: 'cta' | 'heading' | 'badge' | 'card' | 'media' | 'link' | 'text';
  isPrimaryCta: boolean;
  isSecondaryCompeting: boolean;
  rect: RectBox;
  score: number;
  breakdown: AttentionScoreBreakdown;
}

export interface AttentionFocusFix {
  vreId: string;
  label: string;
  cssOverrides: Record<string, string>;
}

export interface VonRestorffFinding {
  detected: boolean;
  primaryCta: AttentionHeatmapNode | null;
  competingElement: AttentionHeatmapNode | null;
  scoreGap: number;
  title: string;
  detail: string;
  suggestedFix: AttentionFocusFix | null;
}

export interface AttentionHeatmapResult {
  nodes: AttentionHeatmapNode[];
  topHotspots: AttentionHeatmapNode[];
  finding: VonRestorffFinding;
  viewportWidth: number;
  viewportHeight: number;
  elapsedMs: number;
}

export interface AttentionHeatmapOptions {
  viewportWidth?: number;
  viewportHeight?: number;
  maxNodes?: number;
}

const CANDIDATE_SELECTOR =
  'button, a[href], h1, h2, h3, [role="button"], [data-primary-cta], span, div, img, svg, section > *, main > *';

const PRIMARY_CTA_TEXT_RE =
  /\b(get started|start|try|sign up|signup|create account|book|buy|upgrade|download|launch|join|continue|request demo|demo|subscribe|shop now|explore|install)\b/i;

const BADGE_CLASS_OR_TEXT_RE = /\b(badge|pill|chip|tag|banner|announcement|promo|new|beta|hot|live|sale)\b/i;

function nowMs(): number {
  if (typeof performance !== 'undefined' && typeof performance.now === 'function') {
    return performance.now();
  }
  return Date.now();
}

function rgbSaturation(r: number, g: number, b: number): number {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  if (delta <= 0.001) return 0;
  const l = (max + min) / 2;
  return l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
}

function isInsideMorphChrome(el: Element): boolean {
  return Boolean(
    el.closest('#visual-react-editor-root, [data-morph-ignore="true"], script, style, noscript, meta, link')
  );
}

function isVisibleElement(rect: RectBox, vw: number, vh: number, style: CSSStyleDeclaration): boolean {
  if (style.display === 'none' || style.visibility === 'hidden') return false;
  const opacity = Number.parseFloat(style.opacity || '1');
  if (Number.isFinite(opacity) && opacity <= 0.05) return false;
  if (rect.width < 18 || rect.height < 14) return false;
  if (rect.bottom <= 0 || rect.top >= vh || rect.right <= 0 || rect.left >= vw) return false;
  // Skip giant full-viewport wrappers so they don't dominate attention scores
  const area = rect.width * rect.height;
  if (area > vw * vh * 0.52) return false;
  return true;
}

function resolveEffectiveBgRgba(el: HTMLElement): [number, number, number, number] {
  let cur: HTMLElement | null = el;
  for (let i = 0; i < 8 && cur; i += 1) {
    const bg = cur.ownerDocument.defaultView?.getComputedStyle(cur).backgroundColor || '';
    const parsed = parseRgba(bg);
    if (parsed && parsed.a > 0.12) {
      return [parsed.r, parsed.g, parsed.b, parsed.a];
    }
    cur = cur.parentElement;
  }
  return [255, 255, 255, 1];
}

function toRectBox(r: DOMRect): RectBox {
  const top = Math.round(r.top);
  const left = Math.round(r.left);
  const width = Math.round(r.width);
  const height = Math.round(r.height);
  return {
    top,
    left,
    width,
    height,
    right: left + width,
    bottom: top + height,
  };
}

function getElementLabel(el: HTMLElement): string {
  const aria = el.getAttribute('aria-label')?.trim();
  if (aria) return aria.slice(0, 36);
  const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
  if (text) return text.slice(0, 36);
  const alt = el.getAttribute('alt')?.trim();
  if (alt) return alt.slice(0, 36);
  return el.tagName.toLowerCase();
}

function classifyRole(
  el: HTMLElement,
  tag: string,
  rect: RectBox,
  style: CSSStyleDeclaration,
  text: string,
  bgSat: number
): AttentionHeatmapNode['role'] {
  if (el.hasAttribute('data-primary-cta')) return 'cta';
  if (tag === 'button' || el.getAttribute('role') === 'button') return 'cta';
  if (tag === 'a') {
    const hasButtonShape =
      bgSat >= 0.25 ||
      (parseRgba(style.backgroundColor)?.a ?? 0) >= 0.6 ||
      Number.parseFloat(style.paddingLeft || '0') >= 12;
    return hasButtonShape ? 'cta' : 'link';
  }
  if (tag === 'h1' || tag === 'h2' || tag === 'h3') return 'heading';
  if (tag === 'img' || tag === 'svg') return 'media';

  const cls = typeof el.className === 'string' ? el.className : '';
  const isCompactPill =
    rect.width <= 260 &&
    rect.height <= 42 &&
    ((parseRgba(style.backgroundColor)?.a ?? 0) >= 0.2 ||
      Number.parseFloat(style.borderTopWidth || '0') > 0);
  if (
    isCompactPill &&
    (BADGE_CLASS_OR_TEXT_RE.test(cls) ||
      BADGE_CLASS_OR_TEXT_RE.test(text) ||
      Number.parseFloat(style.borderRadius || '0') >= 12)
  ) {
    return 'badge';
  }

  const isCardBox =
    rect.width >= 110 &&
    rect.height >= 64 &&
    rect.height <= 320 &&
    rect.width <= 620 &&
    ((parseRgba(style.backgroundColor)?.a ?? 0) >= 0.35 ||
      Number.parseFloat(style.borderTopWidth || '0') > 0);
  if (isCardBox) return 'card';

  return 'text';
}

function isInteractiveAncestorOrChild(el: HTMLElement, tag: string): boolean {
  if (tag !== 'span' && tag !== 'div' && tag !== 'svg') return false;
  if (el.closest('button, a[href], [role="button"]')) return true;
  return false;
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function computePrimaryCtaBonus(node: {
  role: AttentionHeatmapNode['role'];
  tag: string;
  label: string;
  isExplicit: boolean;
  rect: RectBox;
  bgSat: number;
}): number {
  if (node.role !== 'cta') return -1000;
  let score = 0;
  if (node.isExplicit) score += 100;
  if (node.tag === 'button') score += 28;
  if (node.bgSat >= 0.35) score += 32;
  if (PRIMARY_CTA_TEXT_RE.test(node.label)) score += 35;
  // Slightly prefer larger, prominent buttons in the upper two-thirds
  score += Math.min(20, (node.rect.width * node.rect.height) / 600);
  if (node.rect.top < 720) score += 8;
  return score;
}

/**
 * Computes a deterministic, repeatable above-the-fold visual attention heatmap
 * using live DOM geometry, WCAG contrast, font weight, color saturation, and
 * vertical fold bias. Designed to execute in < 5ms with zero network calls.
 */
export function computeAttentionHeatmap(
  root?: Document | HTMLElement,
  options?: AttentionHeatmapOptions
): AttentionHeatmapResult {
  const start = nowMs();
  const doc =
    root instanceof Document
      ? root
      : root?.ownerDocument ?? (typeof document !== 'undefined' ? document : undefined);
  const win = doc?.defaultView ?? (typeof window !== 'undefined' ? window : undefined);
  const vw = Math.max(320, options?.viewportWidth ?? win?.innerWidth ?? 1280);
  const vh = Math.max(320, options?.viewportHeight ?? win?.innerHeight ?? 800);
  const maxNodes = options?.maxNodes ?? 18;

  if (!doc || !win) {
    return {
      nodes: [],
      topHotspots: [],
      finding: {
        detected: false,
        primaryCta: null,
        competingElement: null,
        scoreGap: 0,
        title: 'No document available',
        detail: 'Open a live page to compute visual attention hotspots.',
        suggestedFix: null,
      },
      viewportWidth: vw,
      viewportHeight: vh,
      elapsedMs: round1(nowMs() - start),
    };
  }

  const scopeRoot: ParentNode = root instanceof HTMLElement ? root : doc;
  const rawElements = scopeRoot.querySelectorAll(CANDIDATE_SELECTOR);
  const maxRefArea = Math.min(vw * vh * 0.16, 180000);
  const seenRectKey = new Set<string>();
  const scored: Array<{ node: AttentionHeatmapNode; isExplicitCta: boolean; ctaAffinity: number }> = [];

  for (let i = 0; i < rawElements.length && scored.length < 140; i += 1) {
    const el = rawElements[i];
    if (!(el instanceof HTMLElement)) continue;
    if (isInsideMorphChrome(el)) continue;

    const tag = el.tagName.toLowerCase();
    if (isInteractiveAncestorOrChild(el, tag)) continue;

    const domRect = el.getBoundingClientRect();
    const rect = toRectBox(domRect);
    const style = win.getComputedStyle(el);
    if (!isVisibleElement(rect, vw, vh, style)) continue;

    const label = getElementLabel(el);
    if (tag === 'div' || tag === 'span') {
      const cls = typeof el.className === 'string' ? el.className : '';
      const hasBg = (parseRgba(style.backgroundColor)?.a ?? 0) >= 0.25;
      const hasBorder = Number.parseFloat(style.borderTopWidth || '0') > 0;
      const hasSignal = hasBg || hasBorder || BADGE_CLASS_OR_TEXT_RE.test(cls) || el.hasAttribute('data-primary-cta');
      if (!hasSignal) continue;
      // Avoid duplicate parent wrapper matching identical single child bounds
      if (el.children.length > 0 && !BADGE_CLASS_OR_TEXT_RE.test(cls) && !hasBg && rect.height > 120) continue;
    }

    const rectKey = `${Math.round(rect.left / 6)}:${Math.round(rect.top / 6)}:${Math.round(rect.width / 10)}:${Math.round(rect.height / 10)}`;
    if (seenRectKey.has(rectKey)) continue;
    seenRectKey.add(rectKey);

    const fgParsed = parseRgba(style.color) ?? { r: 24, g: 25, b: 31, a: 1 };
    const selfBgParsed = parseRgba(style.backgroundColor);
    const effBg =
      selfBgParsed && selfBgParsed.a >= 0.18
        ? ([selfBgParsed.r, selfBgParsed.g, selfBgParsed.b, selfBgParsed.a] as [number, number, number, number])
        : resolveEffectiveBgRgba(el);

    const fgSat = rgbSaturation(fgParsed.r, fgParsed.g, fgParsed.b);
    const bgSat = selfBgParsed && selfBgParsed.a >= 0.18 ? rgbSaturation(selfBgParsed.r, selfBgParsed.g, selfBgParsed.b) : 0;
    const role = classifyRole(el, tag, rect, style, label, bgSat);

    // 1. Size weight (0..25)
    const area = rect.width * rect.height;
    const sizeWeight = round1(clamp(Math.sqrt(area / maxRefArea) * 25, 1.5, 25));

    // 2. Contrast weight (0..25)
    const ratio =
      getContrastRatio(
        `rgb(${Math.round(fgParsed.r)}, ${Math.round(fgParsed.g)}, ${Math.round(fgParsed.b)})`,
        `rgb(${Math.round(effBg[0])}, ${Math.round(effBg[1])}, ${Math.round(effBg[2])})`
      )?.ratio ?? 1;
    const contrastWeight = round1(clamp(((ratio - 1) / 11) * 25, 0, 25));

    // 3. Font weight score (0..15)
    const numericWeight = Number.parseInt(style.fontWeight || '400', 10) || 400;
    const fontWeightScore =
      role === 'media'
        ? 8
        : numericWeight >= 700
          ? 15
          : numericWeight >= 600
            ? 11.5
            : numericWeight >= 500
              ? 7.5
              : 3.5;

    // 4. Saturation accent score (0..20)
    const peakSat = Math.max(bgSat, fgSat * 0.72);
    const saturationAccent = round1(clamp(peakSat * 20, 0, 20));

    // 5. Top-fold bias (0..15)
    const centerY = rect.top + rect.height / 2;
    const topFoldBias = round1(clamp(15 * (1 - centerY / vh), 0, 15));

    const score = round1(
      clamp(sizeWeight + contrastWeight + fontWeightScore + saturationAccent + topFoldBias, 0, 100)
    );

    const vreId = getOrAssignAttnVreId(el);
    const isExplicitCta = el.hasAttribute('data-primary-cta');
    const node: AttentionHeatmapNode = {
      vreId,
      tag,
      label,
      role,
      isPrimaryCta: false,
      isSecondaryCompeting: false,
      rect,
      score,
      breakdown: {
        sizeWeight,
        contrastWeight,
        fontWeightScore,
        saturationAccent,
        topFoldBias,
      },
    };

    const ctaAffinity = computePrimaryCtaBonus({
      role,
      tag,
      label,
      isExplicit: isExplicitCta,
      rect,
      bgSat,
    });
    scored.push({ node, isExplicitCta, ctaAffinity });
  }

  // Pick single most-likely primary CTA above the fold
  let primaryEntry: (typeof scored)[number] | null = null;
  for (const entry of scored) {
    if (entry.node.role !== 'cta') continue;
    if (!primaryEntry || entry.ctaAffinity > primaryEntry.ctaAffinity || (entry.ctaAffinity === primaryEntry.ctaAffinity && entry.node.score > primaryEntry.node.score)) {
      primaryEntry = entry;
    }
  }
  if (primaryEntry) {
    primaryEntry.node.isPrimaryCta = true;
  }

  // Sort deterministically: score desc, then top asc, left asc, vreId asc
  const nodes = scored
    .map((s) => s.node)
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      if (a.rect.top !== b.rect.top) return a.rect.top - b.rect.top;
      if (a.rect.left !== b.rect.left) return a.rect.left - b.rect.left;
      return a.vreId.localeCompare(b.vreId);
    })
    .slice(0, maxNodes);

  const primaryCta = nodes.find((n) => n.isPrimaryCta) ?? primaryEntry?.node ?? null;
  if (primaryCta && !nodes.some((n) => n.vreId === primaryCta.vreId)) {
    nodes.push(primaryCta);
  }

  // Detect Von Restorff Effect: secondary badge, card, or secondary button outscoring primary CTA
  // (exclude containers whose bounding box encloses the primary CTA itself)
  const rectEncloses = (outer: RectBox, inner: RectBox) =>
    outer.left <= inner.left + 4 &&
    outer.top <= inner.top + 4 &&
    outer.right >= inner.right - 4 &&
    outer.bottom >= inner.bottom - 4;

  let competingElement: AttentionHeatmapNode | null = null;
  if (primaryCta) {
    competingElement =
      nodes.find(
        (n) =>
          !n.isPrimaryCta &&
          !rectEncloses(n.rect, primaryCta.rect) &&
          (n.role === 'badge' || n.role === 'card' || n.role === 'cta') &&
          n.score > primaryCta.score + 0.5
      ) ?? null;
  }

  const scoreGap =
    primaryCta && competingElement ? round1(competingElement.score - primaryCta.score) : 0;

  if (competingElement) {
    competingElement.isSecondaryCompeting = true;
  }

  const finding: VonRestorffFinding =
    primaryCta && competingElement
      ? {
          detected: true,
          primaryCta,
          competingElement,
          scoreGap,
          title: 'Von Restorff Effect',
          detail: `"${competingElement.label}" (${competingElement.role}) pulls more visual attention (${competingElement.score}) than primary CTA "${primaryCta.label}" (${primaryCta.score}).`,
          suggestedFix: {
            vreId: primaryCta.vreId,
            label: `Boost "${primaryCta.label}" focus`,
            cssOverrides: {
              backgroundColor: '#2563EB',
              color: '#FFFFFF',
              fontWeight: '700',
              boxShadow: '0 10px 26px -6px rgba(37, 99, 235, 0.55)',
            },
          },
        }
      : {
          detected: false,
          primaryCta,
          competingElement: null,
          scoreGap: 0,
          title: primaryCta ? 'Primary CTA leads focus' : 'No primary CTA detected',
          detail: primaryCta
            ? `"${primaryCta.label}" scores ${primaryCta.score}/100 and holds clear visual isolation above the fold.`
            : 'Add a clear high-contrast primary action button above the fold to anchor visual hierarchy.',
          suggestedFix: null,
        };

  return {
    nodes,
    topHotspots: nodes.slice(0, 5),
    finding,
    viewportWidth: vw,
    viewportHeight: vh,
    elapsedMs: round1(nowMs() - start),
  };
}
