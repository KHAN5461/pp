import type {
  ExtractedAssetItem,
  FocusableOrderItem,
  HeadingOutlineItem,
  LoadedFontItem,
  VisualAuditIssue,
  VisualColorSwatch,
  VisualRegionBox,
  VisualScanSnapshot,
  VisualTypeSpecimen,
} from '../../types/editor';
import {
  isLargeTextWcagAA,
  MIN_TAP_TARGET_PX,
  WCAG_AA_BODY_RATIO,
  WCAG_AA_LARGE_RATIO,
} from '../audit/auditStandards';
import { walkVisibleElements } from './domHelpers';

export const HOST_ELEMENT_ID = 'visual-react-editor-root';

let canvasCtx: CanvasRenderingContext2D | null = null;

function getColorCanvasContext(): CanvasRenderingContext2D | null {
  if (canvasCtx) return canvasCtx;
  if (typeof document === 'undefined') return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    canvasCtx = canvas.getContext('2d', { willReadFrequently: true });
    return canvasCtx;
  } catch {
    return null;
  }
}

function resolveCssColorToRgba(color: string): [number, number, number, number] | null {
  const s = color.trim().toLowerCase();
  if (!s || s === 'transparent' || s === 'none') return [0, 0, 0, 0];

  const rgbMatch = s.match(
    /^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/
  );
  if (rgbMatch) {
    let alpha = 1;
    if (rgbMatch[4] !== undefined) {
      alpha = rgbMatch[4].endsWith('%') ? parseFloat(rgbMatch[4]) / 100 : Number(rgbMatch[4]);
    }
    return [
      Math.round(Number(rgbMatch[1])),
      Math.round(Number(rgbMatch[2])),
      Math.round(Number(rgbMatch[3])),
      Math.max(0, Math.min(1, alpha)),
    ];
  }

  const hex6 = s.match(/^#([0-9a-f]{6})$/);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255, 1];
  }

  const hex3 = s.match(/^#([0-9a-f]{3})$/);
  if (hex3) {
    const h = hex3[1];
    return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16), 1];
  }

  // Browser canvas handles oklch(), oklab(), hsl(), hwb(), color(display-p3 ...), and named colors natively
  const ctx = getColorCanvasContext();
  if (ctx) {
    try {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = '#010203';
      ctx.fillStyle = color;
      if (ctx.fillStyle !== '#010203' || s === '#010203' || s === 'rgb(1, 2, 3)') {
        ctx.fillRect(0, 0, 1, 1);
        const data = ctx.getImageData(0, 0, 1, 1).data;
        return [data[0], data[1], data[2], Number((data[3] / 255).toFixed(2))];
      }
    } catch {
      return null;
    }
  }

  return null;
}

export function rgbTupleToHex([r, g, b]: [number, number, number, number]): string {
  const toHex = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function relativeLuminance([r, g, b]: [number, number, number, number]): number {
  const norm = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * norm(r) + 0.7152 * norm(g) + 0.0722 * norm(b);
}

function wcagContrastRatio(fg: [number, number, number, number], bg: [number, number, number, number]): number {
  const l1 = relativeLuminance(fg);
  const l2 = relativeLuminance(bg);
  return Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
}

function compositeOver(
  fg: [number, number, number, number],
  bg: [number, number, number, number]
): [number, number, number, number] {
  const a = fg[3];
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
    1,
  ];
}

export function resolveEffectiveBackground(el: HTMLElement): [number, number, number, number] {
  const layers: Array<[number, number, number, number]> = [];
  let cur: HTMLElement | null = el;
  while (cur) {
    const bg = resolveCssColorToRgba(getComputedStyle(cur).backgroundColor);
    if (bg && bg[3] > 0.02) {
      layers.unshift(bg);
      if (bg[3] >= 0.98) break;
    }
    cur = cur.parentElement;
  }

  // Check <html> explicitly if body was transparent
  const docBg = resolveCssColorToRgba(getComputedStyle(document.documentElement).backgroundColor);
  if (docBg && docBg[3] > 0.02 && (!layers[0] || layers[0][3] < 0.98)) {
    layers.unshift(docBg);
  }

  // Chromium default canvas backdrop is solid white
  let acc: [number, number, number, number] = [255, 255, 255, 1];
  for (const layer of layers) {
    acc = compositeOver(layer, acc);
  }
  return acc;
}

function toPascalCase(raw: string): string {
  return raw
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('');
}

export function inferSemanticComponentName(el: HTMLElement, reactName?: string | null): string {
  if (
    reactName &&
    reactName.length > 2 &&
    !/^[a-z]$/.test(reactName) &&
    reactName !== 'AnonymousComponent' &&
    !reactName.startsWith('Styled') &&
    !reactName.startsWith('_')
  ) {
    return reactName;
  }

  const tag = el.tagName.toLowerCase();
  const testId = el.getAttribute('data-testid') || el.getAttribute('data-component');
  if (testId) {
    const clean = toPascalCase(testId);
    if (clean.length > 2) return clean;
  }

  const aria = el.getAttribute('aria-label');
  if (aria && aria.length <= 28) {
    const clean = toPascalCase(aria);
    if (clean.length > 2) return clean;
  }

  if (el.id && !el.id.startsWith('vre-') && el.id.length <= 28) {
    const clean = toPascalCase(el.id);
    if (clean.length > 2) return clean;
  }

  const cls = typeof el.className === 'string' ? el.className.toLowerCase() : '';
  if (tag === 'header' || cls.includes('navbar') || cls.includes('topbar')) return 'SiteHeader';
  if (tag === 'nav') return 'NavigationBar';
  if (tag === 'footer') return 'SiteFooter';
  if (tag === 'aside') return 'SidebarPanel';
  if (tag === 'form') return cls.includes('search') ? 'SearchForm' : 'FormContainer';
  if (tag === 'section' && el.querySelector('h1')) return 'HeroSection';
  if (cls.includes('hero')) return 'HeroSection';
  if (cls.includes('pricing') || cls.includes('plan')) return 'PricingCard';
  if (cls.includes('metric') || cls.includes('stat') || cls.includes('kpi')) return 'MetricCard';
  if (cls.includes('card')) return 'ContentCard';
  if (tag === 'article') return 'ArticleCard';
  if (tag === 'button') return 'ActionButton';
  if (tag === 'a' && el.getBoundingClientRect().height >= 34) return 'LinkButton';

  if (tag === 'section') {
    const h = el.querySelector('h2, h3');
    const hText = h?.textContent?.trim();
    if (hText && hText.length <= 30) {
      const clean = toPascalCase(hText);
      if (clean.length > 2) return `${clean}Section`;
    }
    return 'PageSection';
  }

  return `${tag.toUpperCase()}Element`;
}

function classifyRegionRole(el: HTMLElement, componentName: string): VisualRegionBox['role'] {
  const tag = el.tagName.toLowerCase();
  const lower = componentName.toLowerCase();
  if (tag === 'header' || tag === 'nav' || lower.includes('nav') || lower.includes('header')) {
    return 'navigation';
  }
  if (lower.includes('hero') || (tag === 'section' && Boolean(el.querySelector('h1')))) {
    return 'hero';
  }
  if (lower.includes('metric') || lower.includes('stat') || lower.includes('kpi')) {
    return 'metric';
  }
  if (tag === 'button' || (tag === 'a' && el.getBoundingClientRect().height >= 34)) {
    return 'cta';
  }
  if (tag === 'article' || lower.includes('card') || lower.includes('plan')) {
    return 'card';
  }
  return 'section';
}

function detectPageFramework(): string {
  const w = window as unknown as Record<string, unknown>;
  if (document.getElementById('__next') || w.__NEXT_DATA__) return 'Next.js';
  if (w.__REACT_DEVTOOLS_GLOBAL_HOOK__ || document.querySelector('[data-reactroot]')) return 'React';
  if (document.getElementById('__nuxt') || w.__NUXT__) return 'Nuxt';
  if (w.__VUE__ || document.querySelector('[data-v-app]')) return 'Vue';
  if (document.querySelector('[class*="svelte-"]')) return 'Svelte';
  if (document.querySelector('astro-island')) return 'Astro';
  if (document.querySelector('meta[name="generator"]')) {
    const gen = document.querySelector('meta[name="generator"]')?.getAttribute('content');
    if (gen) return gen.split(/\s+/)[0];
  }
  return 'HTML / CSS';
}

export function extractCleanElementHtml(el: HTMLElement): string {
  try {
    const clone = el.cloneNode(true) as HTMLElement;
    clone.removeAttribute('data-vre-id');
    clone.querySelectorAll('[data-vre-id]').forEach((n) => n.removeAttribute('data-vre-id'));
    const html = clone.outerHTML;
    return html.length > 1400 ? `${html.slice(0, 1400)}\n<!-- truncated -->` : html;
  } catch {
    return `<${el.tagName.toLowerCase()}>...</${el.tagName.toLowerCase()}>`;
  }
}

export interface FiberLookupResult {
  reactName: string | null;
  isComponentRoot: boolean;
}

export interface UniversalScanCallbacks {
  getOrAssignVreId: (el: HTMLElement) => string;
  getFiberComponent?: (el: HTMLElement) => FiberLookupResult;
}

export function runUniversalVisualScan(callbacks: UniversalScanCallbacks): VisualScanSnapshot {
  const all = walkVisibleElements(document.body);

  const colorCounts = new Map<
    string,
    { rgb: string; count: number; isBg: boolean; isAccent: boolean; isText: boolean }
  >();
  const spacingSet = new Set<number>();
  const radiiSet = new Set<number>();
  const fontSet = new Set<string>();
  const regions: VisualRegionBox[] = [];
  const seenRegionIds = new Set<string>();
  const otherAuditIssues: VisualAuditIssue[] = [];
  const overflowCandidates: Array<{
    el: HTMLElement;
    vreId: string;
    componentName: string;
    overflowPx: number;
    rect: VisualRegionBox['rect'];
  }> = [];
  const mappedComponents = new Set<string>();
  const extractedAssets: ExtractedAssetItem[] = [];
  const seenSvgMarkup = new Set<string>();
  const seenImgSrc = new Set<string>();
  let extractedSvgCount = 0;
  let extractedImgCount = 0;

  const recordColor = (cssColor: string, kind: 'bg' | 'text' | 'border' | 'svg') => {
    const parsed = resolveCssColorToRgba(cssColor);
    if (!parsed || parsed[3] < 0.2) return;
    const hex = rgbTupleToHex(parsed);
    const rgb = `rgb(${parsed[0]}, ${parsed[1]}, ${parsed[2]})`;
    const isNeutral = Math.max(parsed[0], parsed[1], parsed[2]) - Math.min(parsed[0], parsed[1], parsed[2]) < 24;
    const cur = colorCounts.get(hex) ?? { rgb, count: 0, isBg: false, isAccent: false, isText: false };
    cur.count += 1;
    if (kind === 'bg') cur.isBg = true;
    if (kind === 'text') cur.isText = true;
    if (!isNeutral && kind !== 'border') cur.isAccent = true;
    colorCounts.set(hex, cur);
  };

  // Sample root canvas background
  const bodyBg = resolveCssColorToRgba(getComputedStyle(document.body).backgroundColor);
  const htmlBg = resolveCssColorToRgba(getComputedStyle(document.documentElement).backgroundColor);
  const rootBg =
    bodyBg && bodyBg[3] > 0.1
      ? bodyBg
      : htmlBg && htmlBg[3] > 0.1
      ? htmlBg
      : ([255, 255, 255, 1] as [number, number, number, number]);
  const canvasHex = rgbTupleToHex(rootBg);
  recordColor(canvasHex, 'bg');

  let contrastPassCount = 0;
  let contrastTotalCount = 0;
  let svgCount = 0;
  let imgCount = 0;

  interface ScannedElementRead {
    el: HTMLElement;
    tag: string;
    rect: DOMRect;
    cs: {
      fontFamily: string;
      fontSize: string;
      fontWeight: string;
      backgroundColor: string;
      color: string;
      borderWidth: string;
      borderColor: string;
      paddingTop: string;
      gap: string;
      borderRadius: string;
      overflowX: string;
      display: string;
    };
    scrollWidth: number;
    clientWidth: number;
    ownTextLength: number;
    effectiveBg: [number, number, number, number] | null;
    fillAttr: string | null;
    strokeAttr: string | null;
  }

  // Pass 1 (READ ONLY): gather layout geometry & computed styles without mutating data-vre-id
  const reads: ScannedElementRead[] = [];
  for (let i = 0; i < all.length && i < 420; i++) {
    const el = all[i];
    const tag = el.tagName.toLowerCase();
    if (tag === 'svg') svgCount += 1;
    if (tag === 'img') imgCount += 1;

    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;

    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;

    const ownText = Array.from(el.childNodes)
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => (n.textContent ?? '').trim())
      .join(' ');
    const effectiveBg = ownText.length > 0 ? resolveEffectiveBackground(el) : null;

    reads.push({
      el,
      tag,
      rect,
      cs: {
        fontFamily: cs.fontFamily,
        fontSize: cs.fontSize,
        fontWeight: cs.fontWeight,
        backgroundColor: cs.backgroundColor,
        color: cs.color,
        borderWidth: cs.borderWidth,
        borderColor: cs.borderColor,
        paddingTop: cs.paddingTop,
        gap: cs.gap,
        borderRadius: cs.borderRadius,
        overflowX: cs.overflowX,
        display: cs.display,
      },
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
      ownTextLength: ownText.length,
      effectiveBg,
      fillAttr:
        tag === 'svg' || tag === 'path' || tag === 'rect' || tag === 'circle'
          ? el.getAttribute('fill')
          : null,
      strokeAttr:
        tag === 'svg' || tag === 'path' || tag === 'rect' || tag === 'circle'
          ? el.getAttribute('stroke')
          : null,
    });
  }

  // Pass 2 (WRITE / ASSIGN IDs & BUILD SNAPSHOT): assign data-vre-id cleanly after layout reads
  for (let i = 0; i < reads.length; i++) {
    const {
      el,
      tag,
      rect,
      cs,
      scrollWidth,
      clientWidth,
      ownTextLength,
      effectiveBg,
      fillAttr,
      strokeAttr,
    } = reads[i];

    const primaryFont = cs.fontFamily.split(',')[0]?.replace(/['"]/g, '').trim();
    if (primaryFont) fontSet.add(primaryFont);

    const vreId = callbacks.getOrAssignVreId(el);
    recordColor(cs.backgroundColor, 'bg');
    recordColor(cs.color, 'text');
    if (parseFloat(cs.borderWidth) > 0) recordColor(cs.borderColor, 'border');

    if (fillAttr && fillAttr !== 'none' && fillAttr !== 'currentColor') {
      recordColor(fillAttr, 'svg');
    }
    if (strokeAttr && strokeAttr !== 'none' && strokeAttr !== 'currentColor') {
      recordColor(strokeAttr, 'svg');
    }

    // Collect standalone SVG assets
    if (tag === 'svg' && extractedSvgCount < 12 && rect.width >= 14 && rect.height >= 14) {
      try {
        const clone = el.cloneNode(true) as SVGElement;
        clone.removeAttribute('data-vre-id');
        clone.querySelectorAll('[data-vre-id]').forEach((n) => n.removeAttribute('data-vre-id'));
        if (!clone.getAttribute('xmlns')) {
          clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        }
        if (!clone.getAttribute('width')) clone.setAttribute('width', String(Math.round(rect.width)));
        if (!clone.getAttribute('height')) clone.setAttribute('height', String(Math.round(rect.height)));
        const markup = clone.outerHTML;
        if (!seenSvgMarkup.has(markup) && markup.length < 18000) {
          seenSvgMarkup.add(markup);
          extractedSvgCount += 1;
          const parentHint =
            el.getAttribute('aria-label') ||
            el.querySelector('title')?.textContent?.trim() ||
            el.closest('button, a, article, section')?.getAttribute('aria-label') ||
            el.closest('button, a')?.textContent?.trim()?.slice(0, 26) ||
            `Vector Graphic #${extractedSvgCount}`;
          extractedAssets.push({
            id: `svg-${vreId}`,
            vreId,
            kind: 'svg',
            label: parentHint,
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            content: markup,
          });
        }
      } catch {
        // Ignore SVG clone error
      }
    }

    // Collect visible <img> assets
    if (tag === 'img' && extractedImgCount < 12 && rect.width >= 16 && rect.height >= 16) {
      const imgEl = el as unknown as HTMLImageElement;
      const src = imgEl.currentSrc || imgEl.src;
      if (src && !seenImgSrc.has(src)) {
        seenImgSrc.add(src);
        extractedImgCount += 1;
        const alt = el.getAttribute('alt');
        extractedAssets.push({
          id: `img-${vreId}`,
          vreId,
          kind: 'img',
          label: alt?.trim() || `Image #${extractedImgCount}`,
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          content: src,
          alt: alt ?? undefined,
        });
      }
    }

    const pad = Math.round(parseFloat(cs.paddingTop) || 0);
    const gap = Math.round(parseFloat(cs.gap) || 0);
    const rad = Math.round(parseFloat(cs.borderRadius) || 0);
    if (pad >= 4 && pad <= 96) spacingSet.add(pad);
    if (gap >= 4 && gap <= 96) spacingSet.add(gap);
    if (rad > 0 && rad <= 32) radiiSet.add(rad);

    const fiberInfo = callbacks.getFiberComponent?.(el);
    const ownedReactName = fiberInfo?.isComponentRoot ? fiberInfo.reactName : null;
    const componentName = inferSemanticComponentName(el, ownedReactName);
    if (ownedReactName || tag === 'section' || tag === 'article' || tag === 'header' || tag === 'nav') {
      mappedComponents.add(componentName);
    }

    const clsLower = typeof el.className === 'string' ? el.className.toLowerCase() : '';
    const isContainerLandmark =
      tag === 'header' ||
      tag === 'nav' ||
      tag === 'footer' ||
      tag === 'section' ||
      tag === 'article' ||
      (tag === 'button' && rect.width >= 80) ||
      (Boolean(fiberInfo?.isComponentRoot) &&
        (componentName.includes('Card') || componentName.includes('Banner') || componentName.includes('Hero'))) ||
      (!fiberInfo?.reactName &&
        (clsLower.includes('card') || clsLower.includes('hero') || clsLower.includes('pricing')) &&
        rect.width >= 160);

    if (isContainerLandmark && !seenRegionIds.has(vreId) && regions.length < 24) {
      seenRegionIds.add(vreId);
      regions.push({
        vreId,
        componentName,
        tag,
        role: classifyRegionRole(el, componentName),
        rect: {
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          right: Math.round(rect.right),
          bottom: Math.round(rect.bottom),
        },
        backgroundColor: cs.backgroundColor,
        borderRadius: cs.borderRadius,
      });
    }

    // Collect horizontal overflow candidates (we deduplicate parent wrappers after scanning)
    if (scrollWidth > clientWidth + 2 && cs.overflowX !== 'auto' && cs.overflowX !== 'scroll') {
      overflowCandidates.push({
        el,
        vreId,
        componentName,
        overflowPx: Math.round(scrollWidth - clientWidth),
        rect: {
          top: Math.round(rect.top),
          left: Math.round(rect.left),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
          right: Math.round(rect.right),
          bottom: Math.round(rect.bottom),
        },
      });
    }

    // Contrast audit on direct readable text nodes
    if (ownTextLength > 0 && contrastTotalCount < 45) {
      const fg = resolveCssColorToRgba(cs.color);
      const bg = effectiveBg ?? [255, 255, 255, 1];
      if (fg && fg[3] > 0.25) {
        contrastTotalCount += 1;
        const compositeFg = fg[3] < 0.98 ? compositeOver(fg, bg) : fg;
        const ratio = wcagContrastRatio(compositeFg, bg);
        const fontSizePx = parseFloat(cs.fontSize) || 14;
        const isLarge = isLargeTextWcagAA(fontSizePx, cs.fontWeight);
        const minRatio = isLarge ? WCAG_AA_LARGE_RATIO : WCAG_AA_BODY_RATIO;
        if (ratio >= minRatio) {
          contrastPassCount += 1;
        } else if (otherAuditIssues.length < 20) {
          const bgLum = relativeLuminance(bg);
          otherAuditIssues.push({
            id: `audit-contrast-${vreId}`,
            severity: 'high',
            category: 'contrast',
            title: `Low text contrast (${ratio}:1 vs ${minRatio}:1 AA)`,
            detail: `Text inside <${componentName} /> falls below WCAG AA legibility.`,
            vreId,
            componentName,
            rect: {
              top: Math.round(rect.top),
              left: Math.round(rect.left),
              width: Math.round(rect.width),
              height: Math.round(rect.height),
              right: Math.round(rect.right),
              bottom: Math.round(rect.bottom),
            },
            quickFix: { color: bgLum > 0.35 ? '#18181b' : '#f4f4f5' },
          });
        }
      }
    }

    // Accessibility & CLS: images missing alt or explicit dimensions + unlabeled interactive controls + compact touch targets
    if (tag === 'img' && otherAuditIssues.length < 20) {
      if (!el.hasAttribute('alt')) {
        otherAuditIssues.push({
          id: `audit-img-alt-${vreId}`,
          severity: 'medium',
          category: 'a11y',
          title: 'Image missing alt attribute',
          detail: `Provide descriptive alt text or alt="" for decorative images in <${componentName} />.`,
          vreId,
          componentName,
          rect: {
            top: Math.round(rect.top),
            left: Math.round(rect.left),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            right: Math.round(rect.right),
            bottom: Math.round(rect.bottom),
          },
        });
      }
      if ((!el.hasAttribute('width') || !el.hasAttribute('height')) && rect.width >= 60 && rect.height >= 40) {
        otherAuditIssues.push({
          id: `audit-img-cls-${vreId}`,
          severity: 'info',
          category: 'a11y',
          title: 'Image missing explicit width/height',
          detail: `Set width and height attributes on <${componentName} /> to prevent layout shift (CLS).`,
          vreId,
          componentName,
          rect: {
            top: Math.round(rect.top),
            left: Math.round(rect.left),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            right: Math.round(rect.right),
            bottom: Math.round(rect.bottom),
          },
          quickFix: { aspectRatio: `${Math.round(rect.width)} / ${Math.round(rect.height)}` },
        });
      }
    }

    if ((tag === 'button' || tag === 'a') && otherAuditIssues.length < 20) {
      const text = (el.textContent ?? '').trim();
      const ariaLabel = el.getAttribute('aria-label');
      if (!text && !ariaLabel && !el.getAttribute('title')) {
        otherAuditIssues.push({
          id: `audit-a11y-${vreId}`,
          severity: 'medium',
          category: 'a11y',
          title: `Missing accessible label on <${tag}>`,
          detail: `Interactive control inside <${componentName} /> has no visible text or aria-label.`,
          vreId,
          componentName,
          rect: {
            top: Math.round(rect.top),
            left: Math.round(rect.left),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            right: Math.round(rect.right),
            bottom: Math.round(rect.bottom),
          },
        });
      }
      if ((rect.height < MIN_TAP_TARGET_PX || rect.width < MIN_TAP_TARGET_PX) && rect.width > 12) {
        otherAuditIssues.push({
          id: `audit-tap-${vreId}`,
          severity: 'info',
          category: 'tap-target',
          title: `Compact hit target (${Math.round(rect.width)}×${Math.round(rect.height)}px)`,
          detail: `Consider >= ${MIN_TAP_TARGET_PX}px touch height on <${componentName} /> for easier mobile tapping.`,
          vreId,
          componentName,
          rect: {
            top: Math.round(rect.top),
            left: Math.round(rect.left),
            width: Math.round(rect.width),
            height: Math.round(rect.height),
            right: Math.round(rect.right),
            bottom: Math.round(rect.bottom),
          },
          quickFix:
            cs.display === 'inline'
              ? {
                  minHeight: `${MIN_TAP_TARGET_PX}px`,
                  display: 'inline-flex',
                  alignItems: 'center',
                  paddingTop: '8px',
                  paddingBottom: '8px',
                }
              : { minHeight: `${MIN_TAP_TARGET_PX}px`, paddingTop: '8px', paddingBottom: '8px' },
        });
      }
    }
  }

  // Keep innermost/leaf overflowing elements to avoid cascading ancestor wrapper noise
  const leafOverflowCandidates = overflowCandidates.filter(
    (c) => !overflowCandidates.some((other) => other !== c && c.el.contains(other.el))
  );
  const leafOverflowIssues: VisualAuditIssue[] = leafOverflowCandidates.slice(0, 8).map((c) => ({
    id: `audit-ov-${c.vreId}`,
    severity: 'high',
    category: 'overflow',
    title: `Horizontal overflow (+${c.overflowPx}px)`,
    detail: `<${c.componentName} /> overflows its container horizontally.`,
    vreId: c.vreId,
    componentName: c.componentName,
    rect: c.rect,
    quickFix: { overflowX: 'hidden', maxWidth: '100%', boxSizing: 'border-box' },
  }));

  let overflowCount = leafOverflowIssues.length;
  // Document-level horizontal scroll overflow check
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 2) {
    overflowCount = Math.max(1, overflowCount);
  }

  const auditIssues: VisualAuditIssue[] = [...leafOverflowIssues, ...otherAuditIssues].slice(0, 20);

  // Typography specimens (skip tiny uppercase/monospace eyebrows when picking Body Copy)
  const h1 = document.querySelector<HTMLElement>('h1');
  const h2 = document.querySelector<HTMLElement>('h2');
  const paragraphs = Array.from(document.querySelectorAll<HTMLElement>('main p, article p, p')).filter(
    (p) => !p.closest(`#${HOST_ELEMENT_ID}`) && !p.closest('[data-morph-ignore="true"]')
  );
  const bodyEl =
    paragraphs.find((p) => {
      const len = (p.textContent ?? '').trim().length;
      const cls = typeof p.className === 'string' ? p.className : '';
      return len >= 40 && !cls.includes('font-mono');
    }) ||
    paragraphs[0] ||
    document.body;
  const monoEl = document.querySelector<HTMLElement>('code, pre, [class*="font-mono"]');

  const toSpecimen = (role: string, el: HTMLElement): VisualTypeSpecimen => {
    const cs = getComputedStyle(el);
    return {
      role,
      fontFamily: cs.fontFamily.split(',')[0]?.replace(/['"]/g, '').trim() || 'system-ui',
      fontSize: cs.fontSize,
      fontWeight: cs.fontWeight,
      lineHeight: cs.lineHeight,
    };
  };

  const typography: VisualTypeSpecimen[] = [];
  if (h1) typography.push(toSpecimen('Display H1', h1));
  if (h2) typography.push(toSpecimen('Heading H2', h2));
  typography.push(toSpecimen('Body Copy', bodyEl));
  if (monoEl) typography.push(toSpecimen('Mono / Metrics', monoEl));

  const h1Size = h1 ? parseFloat(getComputedStyle(h1).fontSize) : 32;
  const bodySize = parseFloat(getComputedStyle(bodyEl).fontSize) || 14;
  const h1BodyRatio = Number((h1Size / Math.max(1, bodySize)).toFixed(2));

  if (h1 && h1BodyRatio < 2.0 && auditIssues.length < 20) {
    const r = h1.getBoundingClientRect();
    auditIssues.push({
      id: 'audit-type-ratio',
      severity: 'info',
      category: 'typography',
      title: `H1/Body scale ratio is ${h1BodyRatio}×`,
      detail: 'Boosting Display H1 to >= 2.2× body size strengthens first-fold focal hierarchy.',
      vreId: callbacks.getOrAssignVreId(h1),
      componentName: 'h1',
      rect: {
        top: Math.round(r.top),
        left: Math.round(r.left),
        width: Math.round(r.width),
        height: Math.round(r.height),
        right: Math.round(r.right),
        bottom: Math.round(r.bottom),
      },
      quickFix: { fontSize: '40px', lineHeight: '1.1' },
    });
  }

  // Heading document outline (H1 - H4) — two-pass read before write
  const headingReads = Array.from(document.querySelectorAll<HTMLElement>('h1, h2, h3, h4'))
    .filter(
      (h) =>
        h.id !== HOST_ELEMENT_ID &&
        !h.closest(`#${HOST_ELEMENT_ID}`) &&
        !h.closest('[data-morph-ignore="true"]') &&
        h.getBoundingClientRect().height > 0
    )
    .slice(0, 18)
    .map((h) => ({
      h,
      level: Number(h.tagName.slice(1)) as HeadingOutlineItem['level'],
      text: (h.textContent ?? '').trim().slice(0, 90) || `<${h.tagName.toLowerCase()}>`,
      fontSize: getComputedStyle(h).fontSize,
    }));

  const headingOutline: HeadingOutlineItem[] = headingReads.map(({ h, level, text, fontSize }) => ({
    level,
    text,
    fontSize,
    vreId: callbacks.getOrAssignVreId(h),
  }));

  // Loaded Web Fonts inventory from document.fonts
  const loadedFonts: LoadedFontItem[] = [];
  const seenFontKeys = new Set<string>();
  try {
    if (typeof document !== 'undefined' && document.fonts) {
      document.fonts.forEach((face) => {
        const cleanFamily = face.family.replace(/['"]/g, '').trim();
        if (!cleanFamily) return;
        const key = `${cleanFamily}|${face.weight}|${face.style}`;
        if (seenFontKeys.has(key) || loadedFonts.length >= 12) return;
        seenFontKeys.add(key);
        const status: LoadedFontItem['status'] =
          face.status === 'loaded' ? 'loaded' : face.status === 'loading' ? 'loading' : 'unloaded';
        loadedFonts.push({
          family: cleanFamily,
          weight: String(face.weight || '400'),
          style: face.style || 'normal',
          status,
        });
      });
    }
  } catch {
    // Ignore FontFaceSet access errors
  }

  // Keyboard Focus / Tab Order sequence — two-pass read before write
  const focusableReads: Array<{ el: HTMLElement; rect: DOMRect; domIdx: number; tabOrderKey: number }> = [];
  const focusableAll = document.querySelectorAll<HTMLElement>(
    'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  );
  for (let i = 0; i < focusableAll.length; i++) {
    const el = focusableAll[i];
    if (
      el.id === HOST_ELEMENT_ID ||
      el.closest(`#${HOST_ELEMENT_ID}`) ||
      el.closest('[data-morph-ignore="true"]')
    ) {
      continue;
    }
    const r = el.getBoundingClientRect();
    if (r.width <= 0 || r.height <= 0) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') continue;
    const ti = Number(el.getAttribute('tabindex') || 0);
    focusableReads.push({
      el,
      rect: r,
      domIdx: i,
      tabOrderKey: ti > 0 ? ti : 100000 + i,
    });
  }

  const sortedFocusables = focusableReads
    .sort((a, b) => a.tabOrderKey - b.tabOrderKey)
    .slice(0, 24);

  const focusableElements: FocusableOrderItem[] = sortedFocusables.map(({ el, rect: r }, idx) => {
    const vreId = callbacks.getOrAssignVreId(el);
    const label =
      el.getAttribute('aria-label') ||
      (el.textContent ?? '').trim().slice(0, 32) ||
      el.getAttribute('placeholder') ||
      el.tagName.toLowerCase();
    return {
      vreId,
      order: idx + 1,
      tag: el.tagName.toLowerCase(),
      label,
      rect: {
        top: Math.round(r.top),
        left: Math.round(r.left),
        width: Math.round(r.width),
        height: Math.round(r.height),
        right: Math.round(r.right),
        bottom: Math.round(r.bottom),
      },
    };
  });

  // Build semantic palette
  const sortedEntries = Array.from(colorCounts.entries()).sort((a, b) => b[1].count - a[1].count);
  const usedRoles = new Set<string>();
  const paletteEntries: Array<
    [string, { rgb: string; count: number; isBg: boolean; isAccent: boolean; isText: boolean }]
  > = [];
  const canvasEntry = sortedEntries.find(([hex]) => hex === canvasHex);
  if (canvasEntry) paletteEntries.push(canvasEntry);
  for (const entry of sortedEntries) {
    if (paletteEntries.length >= 8) break;
    if (entry[0] === canvasHex) continue;
    paletteEntries.push(entry);
  }

  const parseHexTuple = (hex: string): [number, number, number, number] | null => {
    const clean = hex.trim().replace(/^#/, '');
    if (clean.length === 3) {
      const r = parseInt(clean[0] + clean[0], 16);
      const g = parseInt(clean[1] + clean[1], 16);
      const b = parseInt(clean[2] + clean[2], 16);
      return Number.isFinite(r + g + b) ? [r, g, b, 1] : null;
    }
    if (clean.length === 6) {
      const r = parseInt(clean.slice(0, 2), 16);
      const g = parseInt(clean.slice(2, 4), 16);
      const b = parseInt(clean.slice(4, 6), 16);
      return Number.isFinite(r + g + b) ? [r, g, b, 1] : null;
    }
    return null;
  };
  const canvasTuple = parseHexTuple(canvasHex) ?? ([15, 23, 42, 1] as [number, number, number, number]);
  const textCandidates = paletteEntries
    .filter(([, info]) => info.isText)
    .map(([hex]) => {
      const tuple = parseHexTuple(hex);
      return { hex, contrast: tuple ? wcagContrastRatio(tuple, canvasTuple) : 0 };
    })
    .sort((a, b) => b.contrast - a.contrast);
  const primaryInkHex = textCandidates[0]?.hex ?? null;
  const mutedInkCandidate = textCandidates.find(
    (c) => primaryInkHex && c.hex !== primaryInkHex && c.contrast < textCandidates[0].contrast
  );
  const mutedInkHex = mutedInkCandidate?.hex ?? null;

  let neutralIdx = 0;
  const palette: VisualColorSwatch[] = paletteEntries.map(([hex, info]) => {
    let role = 'Surface';
    if (hex === canvasHex && !usedRoles.has('Canvas')) role = 'Canvas';
    else if (hex === primaryInkHex && !usedRoles.has('Primary Ink')) role = 'Primary Ink';
    else if (hex === mutedInkHex && !usedRoles.has('Muted Ink')) role = 'Muted Ink';
    else if (info.isAccent && !usedRoles.has('Primary Accent')) role = 'Primary Accent';
    else if (info.isAccent && !usedRoles.has('Secondary Accent')) role = 'Secondary Accent';
    else if (info.isBg && !usedRoles.has('Elevated Surface')) role = 'Elevated Surface';
    else if (!usedRoles.has('Hairline Border')) role = 'Hairline Border';
    else {
      neutralIdx += 1;
      role = `Neutral ${neutralIdx}`;
    }
    usedRoles.add(role);
    return { hex, rgb: info.rgb, role, usageCount: info.count };
  });

  return {
    url: window.location.href,
    title: document.title || window.location.hostname || 'Web Page',
    frameworkHint: detectPageFramework(),
    viewport: { width: window.innerWidth, height: window.innerHeight },
    h1BodyRatio,
    overflowCount,
    componentsCount: Math.max(mappedComponents.size, regions.length),
    contrastPassCount,
    contrastTotalCount: Math.max(1, contrastTotalCount),
    palette,
    typography,
    spacingScale: Array.from(spacingSet)
      .sort((a, b) => a - b)
      .slice(0, 8)
      .map((v) => `${v}px`),
    radiiScale: Array.from(radiiSet)
      .sort((a, b) => a - b)
      .slice(0, 6)
      .map((v) => `${v}px`),
    assets: {
      svgCount,
      imgCount,
      fonts: Array.from(fontSet).slice(0, 6),
    },
    extractedAssets,
    headingOutline,
    loadedFonts,
    focusableElements,
    regions,
    auditIssues,
    scannedAt: Date.now(),
  };
}
