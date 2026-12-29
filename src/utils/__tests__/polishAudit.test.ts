import { describe, expect, it } from 'vitest';
import { runPolishAudit } from '../../core/audit/polishAudit';

interface MockRect {
  top: number;
  width: number;
  height: number;
}

interface MockElementOptions {
  tagName: string;
  textContent?: string;
  className?: string;
  attrs?: Record<string, string>;
  style?: Partial<CSSStyleDeclaration>;
  computed?: Partial<CSSStyleDeclaration>;
  lineRects?: MockRect[];
  ignored?: boolean;
}

function makeMockElement(opts: MockElementOptions) {
  const attrs = opts.attrs ?? {};
  return {
    tagName: opts.tagName.toUpperCase(),
    textContent: opts.textContent ?? '',
    className: opts.className ?? '',
    style: opts.style ?? {},
    __computed: {
      display: 'block',
      visibility: 'visible',
      opacity: '1',
      whiteSpace: 'normal',
      fontSize: '16px',
      fontWeight: '400',
      transitionProperty: '',
      transitionDuration: '0s',
      ...(opts.computed ?? {}),
    },
    __lineRects: opts.lineRects ?? [],
    getAttribute(name: string) {
      return attrs[name] ?? null;
    },
    closest() {
      return opts.ignored ? {} : null;
    },
  };
}

function makeMockDocument(params: {
  buttons?: ReturnType<typeof makeMockElement>[];
  shells?: ReturnType<typeof makeMockElement>[];
  texts?: ReturnType<typeof makeMockElement>[];
  interactives?: ReturnType<typeof makeMockElement>[];
  meta?: Record<string, string>;
}) {
  const metaMap = params.meta ?? {};
  const win = {
    getComputedStyle(el: ReturnType<typeof makeMockElement>) {
      return el.__computed as unknown as CSSStyleDeclaration;
    },
  } as unknown as Window;

  const doc = {
    documentElement: {},
    defaultView: win,
    createRange() {
      let current: ReturnType<typeof makeMockElement> | null = null;
      return {
        selectNodeContents(node: ReturnType<typeof makeMockElement>) {
          current = node;
        },
        getClientRects() {
          return current?.__lineRects ?? [];
        },
      };
    },
    querySelector(selector: string) {
      const content = metaMap[selector];
      if (!content) return null;
      return {
        getAttribute(name: string) {
          return name === 'content' ? content : null;
        },
      };
    },
    querySelectorAll(selector: string) {
      if (selector === 'button, a[role="button"]') return params.buttons ?? [];
      if (selector === 'section, main, header, div, article') return params.shells ?? [];
      if (selector.includes('figcaption')) return params.texts ?? [];
      if (selector.includes('textarea')) return params.interactives ?? [];
      return [];
    },
  };

  return doc as unknown as Document;
}

describe('polishAudit', () => {
  it('flags wrapped button text with whiteSpace nowrap fix', () => {
    const doc = makeMockDocument({
      buttons: [
        makeMockElement({
          tagName: 'button',
          textContent: 'Start your free workspace trial',
          attrs: { 'data-vre-id': 'vre-cta' },
          lineRects: [
            { top: 10, width: 120, height: 20 },
            { top: 34, width: 90, height: 20 },
          ],
        }),
      ],
      meta: {
        'meta[name="description"]': 'Complete description',
        'meta[property="og:title"]': 'Demo',
        'meta[property="og:image"]': 'https://example.com/og.png',
      },
    });

    const findings = runPolishAudit(doc);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      lawBadge: 'Buttons on One Line',
      track: 'live',
      vreId: 'vre-cta',
      cssOverrides: { whiteSpace: 'nowrap' },
      category: 'polish',
    });
  });

  it('flags 100vh shell containers and ignores 100svh containers', () => {
    const doc = makeMockDocument({
      shells: [
        makeMockElement({
          tagName: 'section',
          className: 'min-h-screen flex items-center',
          attrs: { 'data-vre-id': 'vre-hero' },
        }),
        makeMockElement({
          tagName: 'section',
          className: 'min-h-svh flex items-center',
          attrs: { 'data-vre-id': 'vre-good' },
        }),
      ],
      meta: {
        'meta[name="description"]': 'ok',
        'meta[property="og:title"]': 'ok',
        'meta[property="og:image"]': 'https://example.com/og.png',
      },
    });

    const findings = runPolishAudit(doc);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      lawBadge: 'Full Screens in svh',
      track: 'live',
      vreId: 'vre-hero',
      cssOverrides: { minHeight: '100svh' },
    });
  });

  it('flags thin small text (<16px & weight <400)', () => {
    const doc = makeMockDocument({
      texts: [
        makeMockElement({
          tagName: 'p',
          textContent: 'Fine print disclaimer copy',
          attrs: { 'data-vre-id': 'vre-copy' },
          computed: { fontSize: '14px', fontWeight: '300' },
        }),
        makeMockElement({
          tagName: 'h1',
          textContent: 'Display Headline',
          computed: { fontSize: '48px', fontWeight: '200' },
        }),
      ],
      meta: {
        'meta[name="description"]': 'ok',
        'meta[property="og:title"]': 'ok',
        'meta[property="og:image"]': 'https://example.com/og.png',
      },
    });

    const findings = runPolishAudit(doc);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      lawBadge: 'No Thin Small Text',
      track: 'live',
      vreId: 'vre-copy',
      cssOverrides: { fontWeight: '400' },
    });
  });

  it('flags non-GPU transition: all on interactive controls', () => {
    const doc = makeMockDocument({
      interactives: [
        makeMockElement({
          tagName: 'button',
          textContent: 'Upgrade',
          attrs: { 'data-vre-id': 'vre-btn' },
          computed: { transitionProperty: 'all', transitionDuration: '0.2s' },
        }),
      ],
      meta: {
        'meta[name="description"]': 'ok',
        'meta[property="og:title"]': 'ok',
        'meta[property="og:image"]': 'https://example.com/og.png',
      },
    });

    const findings = runPolishAudit(doc);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      lawBadge: '24–60fps GPU-Only Properties',
      track: 'live',
      vreId: 'vre-btn',
      category: 'motion',
      cssOverrides: {
        transitionProperty: 'transform, opacity, background-color, border-color, color',
      },
    });
  });

  it('flags missing description and OG meta tags as blueprint Track B fix', () => {
    const doc = makeMockDocument({
      meta: {
        'meta[property="og:title"]': 'Existing Title',
      },
    });

    const findings = runPolishAudit(doc);
    expect(findings).toHaveLength(1);
    expect(findings[0]).toMatchObject({
      lawBadge: 'Meta Tags + OG Preview',
      track: 'blueprint',
    });
    expect(findings[0].cssOverrides).toBeUndefined();
    expect(findings[0].detail).toContain('meta[name="description"]');
    expect(findings[0].detail).toContain('meta[property="og:image"]');
    expect(findings[0].detail).not.toContain('og:title');
  });

  it('ignores Morph overlay elements and returns [] safely with no document', () => {
    const doc = makeMockDocument({
      buttons: [
        makeMockElement({
          tagName: 'button',
          textContent: 'Morph internal button wrapping',
          ignored: true,
          lineRects: [
            { top: 0, width: 100, height: 18 },
            { top: 24, width: 100, height: 18 },
          ],
        }),
      ],
      meta: {
        'meta[name="description"]': 'ok',
        'meta[property="og:title"]': 'ok',
        'meta[property="og:image"]': 'https://example.com/og.png',
      },
    });

    expect(runPolishAudit(doc)).toEqual([]);
    expect(runPolishAudit()).toEqual([]);
  });
});
