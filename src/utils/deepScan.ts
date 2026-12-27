import type { VisualScanSnapshot } from '../types/editor';

export interface DeepScanReport {
  domNodeCount: number;
  fonts: {
    loaded: string[];
    loading: number;
    failed: number;
  };
  images: {
    total: number;
    broken: number;
    missingAlt: number;
    unsized: number;
  };
  links: {
    total: number;
    deadHash: number;
  };
  duplicateIds: string[];
  seo: {
    lang: string | null;
    title: string;
    titleLength: number;
    hasDescription: boolean;
    hasCanonical: boolean;
    hasOgTitle: boolean;
    hasOgImage: boolean;
  };
  vitals: {
    ttfbMs: number | null;
    fcpMs: number | null;
    lcpMs: number | null;
    resourceCount: number;
    jsKb: number;
    cssKb: number;
  };
}

function isMorphNode(el: Element): boolean {
  try {
    return Boolean(el.closest('#visual-react-editor-root') || el.closest('[data-morph-ignore="true"]'));
  } catch {
    return false;
  }
}

export function collectDeepScanReport(
  doc: Document = document,
  win: Window = window
): DeepScanReport {
  // 1. Fonts
  const loadedFonts = new Set<string>();
  let loadingFonts = 0;
  let failedFonts = 0;
  try {
    const fontSet = (doc as Document & { fonts?: Iterable<{ family: string; status: string }> }).fonts;
    if (fontSet) {
      for (const f of fontSet) {
        const clean = f.family.replace(/^['"]|['"]$/g, '').trim();
        if (f.status === 'loaded' && clean) loadedFonts.add(clean);
        else if (f.status === 'loading') loadingFonts++;
        else if (f.status === 'error') failedFonts++;
      }
    }
  } catch {
    // Ignore unsupported FontFaceSet
  }

  // 2. Images (exclude Morph's own UI)
  const imgs = Array.from(doc.querySelectorAll('img')).filter((el) => !isMorphNode(el));
  let brokenImages = 0;
  let missingAlt = 0;
  let unsizedImages = 0;
  for (const img of imgs) {
    try {
      if (img.complete && img.naturalWidth === 0 && img.getAttribute('src')) {
        brokenImages++;
      }
      if (!img.hasAttribute('alt')) {
        missingAlt++;
      }
      if (!img.getAttribute('width') && !img.getAttribute('height')) {
        const style = img.getAttribute('style') || '';
        if (!/aspect-ratio/i.test(style)) {
          unsizedImages++;
        }
      }
    } catch {
      // Skip detached or cross-origin restricted image nodes
    }
  }

  // 3. Links & duplicate IDs (exclude Morph's own UI)
  const anchors = Array.from(doc.querySelectorAll('a[href]')).filter((el) => !isMorphNode(el));
  let deadHash = 0;
  for (const a of anchors) {
    const href = (a.getAttribute('href') || '').trim();
    if (href === '#' || href === 'javascript:void(0)') deadHash++;
  }

  const idCounts = new Map<string, number>();
  for (const el of doc.querySelectorAll('[id]')) {
    if (isMorphNode(el)) continue;
    const id = el.id.trim();
    if (!id || id.startsWith('visual-react-editor') || id.startsWith('morph-')) continue;
    idCounts.set(id, (idCounts.get(id) ?? 0) + 1);
  }
  const duplicateIds = Array.from(idCounts.entries())
    .filter(([, count]) => count > 1)
    .map(([id]) => id)
    .slice(0, 15);

  // 4. SEO / Meta
  const title = (doc.title || '').trim();
  const hasDescription = Boolean(doc.querySelector('meta[name="description"][content]'));
  const hasCanonical = Boolean(doc.querySelector('link[rel="canonical"][href]'));
  const hasOgTitle = Boolean(doc.querySelector('meta[property="og:title"][content]'));
  const hasOgImage = Boolean(doc.querySelector('meta[property="og:image"][content]'));
  const lang = doc.documentElement?.getAttribute('lang')?.trim() || null;

  // 5. Real Performance API Web Vitals & Resource Budget
  let ttfbMs: number | null = null;
  let fcpMs: number | null = null;
  let lcpMs: number | null = null;
  let resourceCount = 0;
  let jsBytes = 0;
  let cssBytes = 0;
  try {
    const perf = win.performance;
    if (perf?.getEntriesByType) {
      const navEntries = perf.getEntriesByType('navigation') as PerformanceNavigationTiming[];
      if (navEntries[0]?.responseStart > 0) {
        ttfbMs = Math.round(navEntries[0].responseStart);
      }
      const paintEntries = perf.getEntriesByType('paint');
      const fcp = paintEntries.find((e) => e.name === 'first-contentful-paint');
      if (fcp) fcpMs = Math.round(fcp.startTime);

      // Avoid Chrome deprecation warning from perf.getEntriesByType('largest-contentful-paint')
      const PO = (win as Window & { PerformanceObserver?: typeof PerformanceObserver }).PerformanceObserver;
      if (PO && Array.isArray(PO.supportedEntryTypes) && PO.supportedEntryTypes.includes('largest-contentful-paint')) {
        try {
          const po = new PO((list) => {
            const entries = list.getEntries();
            if (entries.length > 0) {
              lcpMs = Math.round(entries[entries.length - 1].startTime);
            }
          });
          po.observe({ type: 'largest-contentful-paint', buffered: true });
          const buffered = typeof po.takeRecords === 'function' ? po.takeRecords() : [];
          if (buffered.length > 0) {
            lcpMs = Math.round(buffered[buffered.length - 1].startTime);
          }
          po.disconnect();
        } catch {
          // Ignore environments disallowing buffered LCP observer
        }
      }

      const resources = perf.getEntriesByType('resource') as PerformanceResourceTiming[];
      resourceCount = resources.length;
      for (const r of resources) {
        const size = r.transferSize || r.encodedBodySize || 0;
        if (r.initiatorType === 'script' || /\.m?js(\?|$)/i.test(r.name)) jsBytes += size;
        else if (r.initiatorType === 'link' && /\.css(\?|$)/i.test(r.name)) cssBytes += size;
      }
    }
  } catch {
    // Ignore restricted Performance API
  }

  let domNodeCount = 0;
  try {
    domNodeCount = Array.from(doc.querySelectorAll('*')).filter((el) => !isMorphNode(el)).length;
  } catch {
    domNodeCount = 0;
  }

  return {
    domNodeCount,
    fonts: {
      loaded: Array.from(loadedFonts).slice(0, 12),
      loading: loadingFonts,
      failed: failedFonts,
    },
    images: {
      total: imgs.length,
      broken: brokenImages,
      missingAlt,
      unsized: unsizedImages,
    },
    links: {
      total: anchors.length,
      deadHash,
    },
    duplicateIds,
    seo: {
      lang,
      title,
      titleLength: title.length,
      hasDescription,
      hasCanonical,
      hasOgTitle,
      hasOgImage,
    },
    vitals: {
      ttfbMs,
      fcpMs,
      lcpMs,
      resourceCount,
      jsKb: Math.round(jsBytes / 1024),
      cssKb: Math.round(cssBytes / 1024),
    },
  };
}

/**
 * Deterministic 0-100 health score computed from real DOM audit & deep probe metrics.
 */
export function computeScanScore(
  snapshot: Pick<VisualScanSnapshot, 'contrastPassCount' | 'contrastTotalCount' | 'overflowCount' | 'auditIssues'>,
  deep: DeepScanReport
): number {
  let score = 100;

  const contrastIssues = snapshot.auditIssues.filter((i) => i.category === 'contrast').length;
  const tapTargetIssues = snapshot.auditIssues.filter((i) => i.category === 'tap-target').length;
  const contrastPenalty =
    snapshot.contrastTotalCount > 0
      ? Math.round((1 - snapshot.contrastPassCount / snapshot.contrastTotalCount) * 35)
      : 0;
  score -=
    contrastIssues > 0
      ? Math.max(contrastPenalty, Math.min(24, contrastIssues * 4))
      : contrastPenalty;
  score -= Math.min(12, tapTargetIssues * 2);
  score -= Math.min(20, snapshot.overflowCount * 6);
  score -= Math.min(12, deep.images.broken * 6);
  score -= Math.min(10, deep.images.missingAlt * 2);
  score -= Math.min(6, deep.images.unsized);
  score -= Math.min(6, deep.links.deadHash);
  score -= Math.min(6, deep.duplicateIds.length * 2);
  if (!deep.seo.lang) score -= 4;
  if (!deep.seo.hasDescription) score -= 3;
  if (deep.fonts.failed > 0) score -= 3;

  return Math.max(0, Math.min(100, score));
}
