import { afterEach, describe, expect, it, vi } from 'vitest';
import { computeAttentionHeatmap } from '../../core/audit/attentionHeatmap';
import { DEFAULT_MORPH_SETTINGS, normalizeMorphSettings } from '../settingsStore';

interface MockRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

function mockElementBox(el: HTMLElement, rect: MockRect) {
  Object.defineProperty(el, 'getBoundingClientRect', {
    configurable: true,
    value: () => ({
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
      x: rect.left,
      y: rect.top,
      toJSON: () => ({}),
    }),
  });
}

function createFakeDom(
  nodes: Array<{
    tag: string;
    text: string;
    attrs?: Record<string, string>;
    className?: string;
    rect: MockRect;
    style: Partial<CSSStyleDeclaration>;
  }>
) {
  const elements: HTMLElement[] = [];
  const docLike = Object.create(Document.prototype) as Document;
  const winLike = {
    innerWidth: 1440,
    innerHeight: 900,
    getComputedStyle: (el: Element) => {
      const idx = elements.indexOf(el as HTMLElement);
      const custom = idx >= 0 ? nodes[idx].style : {};
      return {
        display: 'block',
        visibility: 'visible',
        opacity: '1',
        color: 'rgb(15, 23, 42)',
        backgroundColor: 'rgba(0, 0, 0, 0)',
        fontWeight: '400',
        borderTopWidth: '0px',
        borderRadius: '0px',
        paddingLeft: '0px',
        ...custom,
      } as CSSStyleDeclaration;
    },
  } as unknown as Window;

  Object.defineProperty(docLike, 'defaultView', { configurable: true, value: winLike });

  for (const spec of nodes) {
    const attrs = new Map<string, string>(Object.entries(spec.attrs || {}));
    const el = {
      tagName: spec.tag.toUpperCase(),
      textContent: spec.text,
      className: spec.className || '',
      children: [],
      parentElement: null,
      ownerDocument: docLike,
      getAttribute(name: string) {
        return attrs.get(name) ?? null;
      },
      setAttribute(name: string, value: string) {
        attrs.set(name, value);
      },
      hasAttribute(name: string) {
        return attrs.has(name);
      },
      closest() {
        return null;
      },
      getBoundingClientRect() {
        return {
          top: spec.rect.top,
          left: spec.rect.left,
          width: spec.rect.width,
          height: spec.rect.height,
          right: spec.rect.left + spec.rect.width,
          bottom: spec.rect.top + spec.rect.height,
          x: spec.rect.left,
          y: spec.rect.top,
          toJSON: () => ({}),
        };
      },
    } as unknown as HTMLElement;
    mockElementBox(el, spec.rect);
    elements.push(el);
  }

  Object.defineProperty(docLike, 'querySelectorAll', {
    configurable: true,
    value: () => elements,
  });

  // Ensure `el instanceof HTMLElement` passes in node environment
  const originalHasInstance = Object.getOwnPropertyDescriptor(globalThis, 'HTMLElement');
  if (!originalHasInstance) {
    // fallback handled by stub below
  }
  return { doc: docLike, elements };
}

describe('attentionHeatmap', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('produces deterministic, repeatable scores across runs', () => {
    class FakeElement {}
    vi.stubGlobal('HTMLElement', FakeElement);
    vi.stubGlobal('Document', class FakeDocument {});
    const { doc, elements } = createFakeDom([
      {
        tag: 'h1',
        text: 'Design faster with precision',
        rect: { top: 120, left: 120, width: 640, height: 64 },
        style: {
          color: 'rgb(15, 23, 42)',
          backgroundColor: 'rgb(255, 255, 255)',
          fontWeight: '700',
        },
      },
      {
        tag: 'button',
        text: 'Get Started',
        attrs: { 'data-vre-id': 'cta-1', 'data-primary-cta': 'true' },
        rect: { top: 240, left: 120, width: 180, height: 48 },
        style: {
          color: 'rgb(255, 255, 255)',
          backgroundColor: 'rgb(37, 99, 235)',
          fontWeight: '700',
          borderRadius: '10px',
        },
      },
    ]);
    for (const el of elements) {
      Object.setPrototypeOf(el, FakeElement.prototype);
    }
    Object.setPrototypeOf(doc, Document.prototype);

    const runA = computeAttentionHeatmap(doc, { viewportWidth: 1440, viewportHeight: 900 });
    const runB = computeAttentionHeatmap(doc, { viewportWidth: 1440, viewportHeight: 900 });

    expect(runA.nodes).toEqual(runB.nodes);
    expect(runA.finding).toEqual(runB.finding);
    expect(runA.finding.detected).toBe(false);
    expect(runA.finding.primaryCta?.vreId).toBe('cta-1');
    expect(runA.elapsedMs).toBeLessThan(50);
  });

  it('flags Von Restorff Effect when a saturated secondary badge outscores a muted primary CTA', () => {
    class FakeElement {}
    vi.stubGlobal('HTMLElement', FakeElement);
    vi.stubGlobal('Document', class FakeDocument {});
    const { doc, elements } = createFakeDom([
      {
        tag: 'span',
        text: 'NEW 2.0 LAUNCH BANNER',
        className: 'badge promo-pill',
        attrs: { 'data-vre-id': 'badge-loud' },
        rect: { top: 64, left: 120, width: 220, height: 32 },
        style: {
          color: 'rgb(255, 255, 255)',
          backgroundColor: 'rgb(239, 68, 68)',
          fontWeight: '700',
          borderRadius: '9999px',
        },
      },
      {
        tag: 'button',
        text: 'Get Started',
        attrs: { 'data-vre-id': 'cta-muted', 'data-primary-cta': 'true' },
        rect: { top: 540, left: 120, width: 140, height: 38 },
        style: {
          color: 'rgb(148, 163, 184)',
          backgroundColor: 'rgb(241, 245, 249)',
          fontWeight: '400',
          borderRadius: '8px',
        },
      },
    ]);
    for (const el of elements) {
      Object.setPrototypeOf(el, FakeElement.prototype);
    }
    Object.setPrototypeOf(doc, Document.prototype);

    const result = computeAttentionHeatmap(doc, { viewportWidth: 1440, viewportHeight: 900 });
    expect(result.finding.detected).toBe(true);
    expect(result.finding.title).toBe('Von Restorff Effect');
    expect(result.finding.competingElement?.vreId).toBe('badge-loud');
    expect(result.finding.primaryCta?.vreId).toBe('cta-muted');
    expect(result.finding.scoreGap).toBeGreaterThan(0);
    expect(result.finding.suggestedFix?.vreId).toBe('cta-muted');
    expect(result.finding.suggestedFix?.cssOverrides.backgroundColor).toBe('#2563EB');
  });

  it('defaults autoStageSafeFixes to false and preserves boolean values in settings normalization', () => {
    expect(DEFAULT_MORPH_SETTINGS.autoStageSafeFixes).toBe(false);
    expect(normalizeMorphSettings({}).autoStageSafeFixes).toBe(false);
    expect(normalizeMorphSettings({ autoStageSafeFixes: true }).autoStageSafeFixes).toBe(true);
    expect(normalizeMorphSettings({ autoStageSafeFixes: 'yes' }).autoStageSafeFixes).toBe(false);
  });
});
