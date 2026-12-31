import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  applyStructuralOpsToDom,
  buildPageMorphPreset,
  generateGhostSectionStub,
  parseIdentitySeed,
  revertStructuralOpsOnDom,
} from '../../core/ai/structuralMorph';
import {
  buildSectionDnaOps,
  extractSectionDna,
  loadSectionDna,
  saveSectionDna,
  SECTION_DNA_STORAGE_KEY,
} from '../../core/dom/sectionDna';
import { buildMobileReflowPlan } from '../../core/audit/responsiveAudit';
import type { PageSkeleton } from '../../types/editor';

class MockStyle {
  private map = new Map<string, { value: string; priority: string }>();
  order = '';
  display = '';
  gridTemplateColumns = '';
  gap = '';
  padding = '';
  paddingLeft = '';
  paddingRight = '';
  flexDirection = '';
  flexWrap = '';
  overflowX = '';
  visibility = 'visible';
  opacity = '1';
  gridColumn = '';
  gridRow = '';
  flex = '';
  borderRadius = '';
  alignItems = '';
  justifyContent = '';
  maxWidth = '';
  fontSize = '';
  fontWeight = '';
  lineHeight = '';
  letterSpacing = '';

  setProperty(prop: string, value: string, priority = '') {
    this.map.set(prop, { value, priority });
    const camel = prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    if (camel in this) {
      (this as unknown as Record<string, string>)[camel] = value;
    }
  }
  getPropertyValue(prop: string): string {
    return this.map.get(prop)?.value ?? '';
  }
  getPropertyPriority(prop: string): string {
    return this.map.get(prop)?.priority ?? '';
  }
  removeProperty(prop: string) {
    this.map.delete(prop);
    const camel = prop.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    if (camel in this) {
      (this as unknown as Record<string, string>)[camel] = '';
    }
  }
}

class MockElement {
  tagName: string;
  id = '';
  hidden = false;
  isConnected = true;
  textContent = '';
  style = new MockStyle();
  children: MockElement[] = [];
  parentNode: MockElement | null = null;
  attrs = new Map<string, string>();
  clientWidth = 360;
  scrollWidth = 360;
  rect = { width: 360, height: 120, top: 0, left: 0, right: 360, bottom: 120 };

  constructor(tag: string) {
    this.tagName = tag.toUpperCase();
  }
  get nextSibling(): MockElement | null {
    if (!this.parentNode) return null;
    const idx = this.parentNode.children.indexOf(this);
    return idx >= 0 && idx + 1 < this.parentNode.children.length
      ? this.parentNode.children[idx + 1]
      : null;
  }
  setAttribute(k: string, v: string) {
    this.attrs.set(k, v);
  }
  getAttribute(k: string): string | null {
    return this.attrs.get(k) ?? null;
  }
  hasAttribute(k: string): boolean {
    return this.attrs.has(k);
  }
  removeAttribute(k: string) {
    this.attrs.delete(k);
  }
  appendChild(child: MockElement) {
    if (child.parentNode) {
      child.parentNode.children = child.parentNode.children.filter((c) => c !== child);
    }
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  append(...items: MockElement[]) {
    items.forEach((i) => this.appendChild(i));
  }
  insertBefore(node: MockElement, ref: MockElement | null) {
    if (node.parentNode) {
      node.parentNode.children = node.parentNode.children.filter((c) => c !== node);
    }
    node.parentNode = this;
    if (!ref) {
      this.children.push(node);
      return node;
    }
    const idx = this.children.indexOf(ref);
    if (idx < 0) this.children.push(node);
    else this.children.splice(idx, 0, node);
    return node;
  }
  contains(target: MockElement): boolean {
    if (target === this) return true;
    return this.children.some((c) => c.contains(target));
  }
  closest(): null {
    return null;
  }
  getBoundingClientRect() {
    return this.rect;
  }
  querySelector(selector: string): MockElement | null {
    const vreMatch = selector.match(/\[data-vre-id="([^"]+)"\]/);
    if (vreMatch) {
      const target = vreMatch[1].replace(/\\(.)/g, '$1');
      if (this.getAttribute('data-vre-id') === target) return this;
      for (const child of this.children) {
        const found = child.querySelector(selector);
        if (found) return found;
      }
      return null;
    }
    const tags = selector.split(',').map((s) => s.trim().toUpperCase());
    if (tags.includes(this.tagName)) return this;
    for (const child of this.children) {
      const found = child.querySelector(selector);
      if (found) return found;
    }
    return null;
  }
  querySelectorAll(selector: string): MockElement[] {
    const tags = new Set(selector.split(',').map((s) => s.trim().toUpperCase()));
    const out: MockElement[] = [];
    const walk = (node: MockElement) => {
      if (tags.has(node.tagName)) out.push(node);
      node.children.forEach(walk);
    };
    this.children.forEach(walk);
    return out;
  }
}

function createMemoryStorage(): Pick<
  Storage,
  'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'
> {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

describe('Full-Structure Page Morphing (structuralMorph)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('reorders, hides, remaps layout, swaps copy & CSS vars, and reverts 100% losslessly', () => {
    const html = new MockElement('html');
    const body = new MockElement('body');
    html.appendChild(body);
    const main = new MockElement('main');
    main.setAttribute('data-vre-id', 'main-1');
    const hero = new MockElement('section');
    hero.setAttribute('data-vre-id', 'hero-1');
    hero.textContent = 'Original Hero';
    const pricing = new MockElement('section');
    pricing.setAttribute('data-vre-id', 'pricing-1');
    pricing.textContent = 'Pricing Tiers';
    const features = new MockElement('section');
    features.setAttribute('data-vre-id', 'features-1');
    features.textContent = 'Features Grid';
    main.append(hero, pricing, features);
    body.appendChild(main);

    const mockDoc = {
      documentElement: html,
      body,
      querySelector: (sel: string) => html.querySelector(sel),
      querySelectorAll: (sel: string) => body.querySelectorAll(sel),
    } as unknown as Document;

    vi.stubGlobal('document', mockDoc);
    vi.stubGlobal('HTMLElement', MockElement);

    const snapshot = applyStructuralOpsToDom(mockDoc, 'batch-1', [
      { kind: 'reorder', vreId: 'features-1', parentVreId: 'main-1', beforeVreId: 'hero-1' },
      { kind: 'hide', vreId: 'pricing-1', hidden: true },
      {
        kind: 'layout',
        vreId: 'features-1',
        styles: { display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '24px' },
      },
      { kind: 'copy', vreId: 'hero-1', text: 'Alex Rivera — Product Designer' },
      { kind: 'css-vars', vars: { '--morph-measure': '68ch' } },
    ]);

    expect(main.children.map((el) => el.getAttribute('data-vre-id'))).toEqual([
      'features-1',
      'hero-1',
      'pricing-1',
    ]);
    expect(pricing.getAttribute('data-morph-hidden')).toBe('true');
    expect(pricing.hidden).toBe(true);
    expect(features.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))');
    expect(hero.textContent).toBe('Alex Rivera — Product Designer');
    expect(html.style.getPropertyValue('--morph-measure')).toBe('68ch');

    revertStructuralOpsOnDom(mockDoc, snapshot);

    expect(main.children.map((el) => el.getAttribute('data-vre-id'))).toEqual([
      'hero-1',
      'pricing-1',
      'features-1',
    ]);
    expect(pricing.getAttribute('data-morph-hidden')).toBeNull();
    expect(pricing.hidden).toBe(false);
    expect(features.style.gridTemplateColumns).toBe('');
    expect(hero.textContent).toBe('Original Hero');
    expect(html.style.getPropertyValue('--morph-measure')).toBe('');
  });

  it('parses 2-line Identity Seed and generates Ghost Section JSX stubs', () => {
    const seed = parseIdentitySeed('Alex Rivera · Product Designer\nProjects: Atlas, Pulse, Frame');
    expect(seed).toEqual({
      name: 'Alex Rivera',
      role: 'Product Designer',
      projects: ['Atlas', 'Pulse', 'Frame'],
    });

    const stub = generateGhostSectionStub('bento-grid', 'Selected Work', 'Bento Showcase');
    expect(stub).toContain('export function BentoShowcase()');
    expect(stub).toContain('md:col-span-2');
    expect(stub).not.toContain('innerHTML');

    const skeleton: PageSkeleton = {
      url: 'https://example.com',
      viewport: { width: 1440, height: 900 },
      h1BodyRatio: 2.5,
      overflowCount: 0,
      nodes: [
        {
          vreId: 'hero-1',
          tag: 'section',
          componentName: 'HeroSection',
          display: 'flex',
          childCount: 2,
          fontSize: '16px',
          rect: { top: 0, left: 0, width: 1200, height: 480 },
        },
        {
          vreId: 'pricing-1',
          tag: 'section',
          componentName: 'PricingSection',
          display: 'grid',
          childCount: 3,
          fontSize: '14px',
          rect: { top: 480, left: 0, width: 1200, height: 420 },
        },
        {
          vreId: 'features-1',
          tag: 'section',
          componentName: 'FeaturesGrid',
          display: 'grid',
          childCount: 3,
          fontSize: '14px',
          rect: { top: 900, left: 0, width: 1200, height: 400 },
        },
      ],
    };
    const batch = buildPageMorphPreset('portfolio', skeleton, seed);
    expect(batch.label).toBe('Morph → Portfolio');
    expect(batch.ops.some((op) => op.kind === 'hide' && op.vreId === 'pricing-1')).toBe(true);
    expect(batch.ops.some((op) => op.kind === 'copy' && op.text.includes('Alex Rivera'))).toBe(true);
    expect(batch.ops.some((op) => op.kind === 'ghost' && op.sectionLabel === 'Experience Timeline')).toBe(true);
  });
});

describe('Section DNA Transfer (sectionDna)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('extracts structure, ratios, and typography while stripping all text and URLs', () => {
    vi.stubGlobal('HTMLElement', MockElement);
    const mockWin = {
      getComputedStyle: (el: MockElement) => el.style,
    } as unknown as Window;

    const section = new MockElement('section');
    section.style.display = 'grid';
    section.style.gridTemplateColumns = '2fr 1fr';
    section.style.gap = '24px';
    section.style.padding = '32px';

    const col1 = new MockElement('div');
    col1.setAttribute('data-vre-id', 'c1');
    col1.style.gridColumn = 'span 2';
    const h2 = new MockElement('h2');
    h2.textContent = 'Secret Third Party Headline';
    h2.style.fontSize = '32px';
    h2.style.fontWeight = '700';
    const img = new MockElement('img');
    img.setAttribute('src', 'https://cdn.thirdparty.example/secret.png');
    const link = new MockElement('a');
    link.setAttribute('href', 'https://thirdparty.example/private');
    link.textContent = 'Confidential CTA';
    col1.append(h2, img, link);

    const col2 = new MockElement('p');
    col2.setAttribute('data-vre-id', 'c2');
    col2.textContent = 'Do not copy this paragraph text';
    col2.style.fontSize = '16px';
    section.append(col1, col2);

    const dna = extractSectionDna(section as unknown as HTMLElement, 'Hero Split', mockWin);
    const serialized = JSON.stringify(dna);
    expect(dna.display).toBe('grid');
    expect(dna.gridTemplateColumns).toBe('2fr 1fr');
    expect(dna.gap).toBe('24px');
    expect(dna.childCount).toBe(2);
    expect(dna.childRatios[0].gridColumn).toBe('span 2');
    expect(dna.typographyScale.some((t) => t.role === 'heading' && t.fontSize === '32px')).toBe(true);

    // Zero third-party text, URLs, or image paths leaked into DNA
    expect(serialized).not.toContain('Secret Third Party Headline');
    expect(serialized).not.toContain('Do not copy this paragraph text');
    expect(serialized).not.toContain('Confidential CTA');
    expect(serialized).not.toContain('thirdparty.example');
    expect(serialized).not.toContain('secret.png');

    // Persistence round-trip via safeStorage
    const storage = createMemoryStorage();
    saveSectionDna(dna, storage);
    expect(storage.getItem(SECTION_DNA_STORAGE_KEY)).toBeTruthy();
    expect(loadSectionDna(storage)?.name).toBe('Hero Split');

    // Maps cleanly onto user's own child nodes
    const ops = buildSectionDnaOps(section as unknown as HTMLElement, 'user-sec-1', dna);
    expect(ops).toHaveLength(1);
    expect(ops[0].kind).toBe('layout');
  });
});

describe('1-Click Auto-Reflow Mobile (responsiveAudit)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('detects crushed multi-column grids, overflow-x flex rows, and cramped tap targets', () => {
    const body = new MockElement('body');

    const grid = new MockElement('div');
    grid.setAttribute('data-vre-id', 'grid-1');
    grid.style.display = 'grid';
    grid.style.gridTemplateColumns = 'repeat(3, minmax(0, 1fr))';
    grid.rect = { width: 360, height: 200, top: 0, left: 0, right: 360, bottom: 200 };
    body.appendChild(grid);

    const row = new MockElement('div');
    row.setAttribute('data-vre-id', 'row-1');
    row.style.display = 'flex';
    row.style.flexDirection = 'row';
    row.style.paddingLeft = '32px';
    row.clientWidth = 360;
    row.scrollWidth = 480;
    row.rect = { width: 360, height: 80, top: 0, left: 0, right: 360, bottom: 80 };
    body.appendChild(row);

    const btn = new MockElement('button');
    btn.setAttribute('data-vre-id', 'btn-1');
    btn.textContent = 'Tiny';
    btn.style.display = 'inline-flex';
    btn.rect = { width: 60, height: 28, top: 0, left: 0, right: 60, bottom: 28 };
    body.appendChild(btn);

    const mockDoc = {
      body,
      querySelectorAll: (sel: string) => body.querySelectorAll(sel),
    } as unknown as Document;
    const mockWin = {
      getComputedStyle: (el: MockElement) => el.style,
    } as unknown as Window;

    const plan = buildMobileReflowPlan(mockDoc, mockWin, 16);
    const gridRule = plan.find((r) => r.vreId === 'grid-1');
    const rowRule = plan.find((r) => r.vreId === 'row-1');
    const btnRule = plan.find((r) => r.vreId === 'btn-1');

    expect(gridRule?.kind).toBe('crushed-grid');
    expect(gridRule?.tailwindClasses).toContain('grid-cols-1');
    expect(gridRule?.cssOverrides.gridTemplateColumns).toBe('minmax(0, 1fr)');

    expect(rowRule?.kind).toBe('overflow-x');
    expect(rowRule?.tailwindClasses).toContain('flex-col');
    expect(rowRule?.cssOverrides.flexDirection).toBe('column');
    expect(rowRule?.cssOverrides.paddingLeft).toBe('12px');

    expect(btnRule?.kind).toBe('tap-target');
    expect(btnRule?.cssOverrides.minHeight).toBe('44px');
  });
});
