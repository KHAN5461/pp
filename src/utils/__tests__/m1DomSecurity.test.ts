import { describe, expect, it, vi, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  buildDeterministicSelector,
  escapeCssIdent,
  formatSafeOverrideRulesCss,
  safeInsertBefore,
  safeQueryVreElement,
  sanitizeCssDeclarationValue,
  walkVisibleElements,
} from '../../core/dom/domHelpers';
import { formatOverrideRulesCss } from '../../core/export/studioBridge';
import { compileLiveOverridesCss } from '../../core/tokens/visualAnalyzer';
import { createElementFlasher, isElementFlashing } from '../hardening';
import { evaluateWidthMediaQuery } from '../viewportMediaShim';
import { getRouteStorageKey, ROUTE_OVERRIDE_PREFIX } from '../../content/domFallback';
import { runUniversalVisualScan } from '../../core/dom/domScanner';
import { readStoredSessionEdits, SESSION_PREFIX } from '../sessionStorage';

describe('M1 safe CSS compiler & selector escaping', () => {
  it('escapes CSS identifiers with safe Node fallback', () => {
    expect(escapeCssIdent('vre-123')).toBe('vre-123');
    expect(escapeCssIdent('a"b]c')).toBe('a\\"b\\]c');
    expect(escapeCssIdent('hero:cta')).toBe('hero\\:cta');
  });

  it('rejects CSS breakout tokens and dangerous directives in sanitizeCssDeclarationValue', () => {
    expect(sanitizeCssDeclarationValue('red; } body { display: none')).toBeNull();
    expect(sanitizeCssDeclarationValue('red } .x { color: blue')).toBeNull();
    expect(sanitizeCssDeclarationValue('red { color: blue')).toBeNull();
    expect(sanitizeCssDeclarationValue('/* comment */ red')).toBeNull();
    expect(sanitizeCssDeclarationValue('red */')).toBeNull();
    expect(sanitizeCssDeclarationValue('red\\20blue')).toBeNull();
    expect(sanitizeCssDeclarationValue('red\ncolor: blue')).toBeNull();
    expect(sanitizeCssDeclarationValue('red\rcolor: blue')).toBeNull();
    expect(sanitizeCssDeclarationValue('expression(alert(1))')).toBeNull();
    expect(sanitizeCssDeclarationValue('EXPRESSION(1+1)')).toBeNull();
    expect(sanitizeCssDeclarationValue('javascript:alert(1)')).toBeNull();
    expect(sanitizeCssDeclarationValue('vbscript:msgbox(1)')).toBeNull();
    expect(sanitizeCssDeclarationValue('@import url("evil.css")')).toBeNull();
    expect(sanitizeCssDeclarationValue('url(javascript:alert(1))')).toBeNull();
    expect(sanitizeCssDeclarationValue('url("data:text/html,<script>")')).toBeNull();
    expect(sanitizeCssDeclarationValue('   ')).toBeNull();
  });

  it('preserves valid CSS values intact', () => {
    expect(sanitizeCssDeclarationValue('#2563eb')).toBe('#2563eb');
    expect(sanitizeCssDeclarationValue('calc(100% - 16px)')).toBe('calc(100% - 16px)');
    expect(sanitizeCssDeclarationValue('var(--morph-primary-fg)')).toBe('var(--morph-primary-fg)');
    expect(sanitizeCssDeclarationValue('rgb(16, 185, 129)')).toBe('rgb(16, 185, 129)');
    expect(sanitizeCssDeclarationValue('linear-gradient(to right, #000, #fff)')).toBe(
      'linear-gradient(to right, #000, #fff)'
    );
    expect(sanitizeCssDeclarationValue("'Inter', sans-serif")).toBe("'Inter', sans-serif");
    expect(sanitizeCssDeclarationValue('10px 18px')).toBe('10px 18px');
  });

  it('sanitizes rules, property names, and escapes vreId in formatSafeOverrideRulesCss', () => {
    const css = formatSafeOverrideRulesCss([
      {
        vreId: 'bad"id]',
        styles: {
          backgroundColor: '#2563eb',
          color: 'red; } body { display: none',
          'bad;prop': '12px',
          '123prop': '12px',
          font_size: '14px',
          padding: '10px 18px',
        },
      },
    ]);
    expect(css).toContain('[data-vre-id="bad\\"id\\]"]');
    expect(css).toContain('  background-color: #2563eb !important;');
    expect(css).toContain('  padding: 10px 18px !important;');
    expect(css).not.toContain('body { display: none');
    expect(css).not.toContain('bad;prop');
    expect(css).not.toContain('123prop');
    expect(css).not.toContain('font_size');
  });

  it('shares safe formatting across studioBridge and visualAnalyzer compilers', () => {
    const studioCss = formatOverrideRulesCss([
      {
        vreId: 'x"y',
        styles: { color: '#fff', backgroundImage: 'url(javascript:alert(1))' },
        pseudoState: 'hover',
        pinned: true,
      },
    ]);
    expect(studioCss).toContain('[data-vre-id="x\\"y"]:hover,\n[data-vre-id="x\\"y"]');
    expect(studioCss).toContain('color: #fff !important;');
    expect(studioCss).not.toContain('javascript:');

    const analyzerCss = compileLiveOverridesCss([
      { vreId: 'a]b', styles: { borderRadius: '8px', width: 'expression(1)' } },
      { vreId: 'a]b', styles: { borderRadius: '14px' } },
    ]);
    expect(analyzerCss).toContain('[data-vre-id="a\\]b"]');
    expect(analyzerCss).toContain('  border-radius: 14px;');
    expect(analyzerCss).not.toContain('!important');
    expect(analyzerCss).not.toContain('expression(');
  });

  it('escapes element IDs in buildDeterministicSelector', () => {
    const el = {
      id: 'card:main.v2',
      tagName: 'DIV',
      parentElement: null,
    } as unknown as HTMLElement;
    expect(buildDeterministicSelector(el)).toBe('#card\\:main\\.v2');
  });
});

describe('M1 viewportMediaShim hardening', () => {
  it('supports comma-separated OR media query lists', () => {
    const q = '(max-width: 400px), (min-width: 1024px)';
    expect(evaluateWidthMediaQuery(q, 390)).toBe(true);
    expect(evaluateWidthMediaQuery(q, 768)).toBe(false);
    expect(evaluateWidthMediaQuery(q, 1280)).toBe(true);
  });

  it('supports leading not negation on width queries', () => {
    expect(evaluateWidthMediaQuery('not (min-width: 768px)', 390)).toBe(true);
    expect(evaluateWidthMediaQuery('not (min-width: 768px)', 768)).toBe(false);
    expect(evaluateWidthMediaQuery('not (width >= 48rem)', 390, 16)).toBe(true);
    expect(evaluateWidthMediaQuery('not (width >= 48rem)', 800, 16)).toBe(false);
  });

  it('evaluates multiple AND conditions and returns null when any OR branch is non-width', () => {
    expect(evaluateWidthMediaQuery('(min-width: 400px) and (max-width: 800px)', 390)).toBe(false);
    expect(evaluateWidthMediaQuery('(min-width: 400px) and (max-width: 800px)', 600)).toBe(true);
    expect(evaluateWidthMediaQuery('(min-width: 400px) and (max-width: 800px)', 900)).toBe(false);
    expect(evaluateWidthMediaQuery('(min-width: 768px), (prefers-color-scheme: dark)', 390)).toBeNull();
  });
});

describe('M1 elementFlasher infinite-loop guard', () => {
  it('marks element as flashing across the microtask window for both write and restore', async () => {
    const timers = new Map<number, () => void>();
    let nextId = 1;
    const flasher = createElementFlasher({
      durationMs: 240,
      outlineValue: '2px solid emerald',
      setTimer: (fn) => {
        const id = nextId++;
        timers.set(id, fn);
        return id;
      },
      clearTimer: (id) => {
        timers.delete(id);
      },
    });
    const el = { style: { outline: 'none' } } as unknown as HTMLElement;
    const other = { style: { outline: 'none' } } as unknown as HTMLElement;

    expect(isElementFlashing(el)).toBe(false);
    flasher.flash(el);
    expect(isElementFlashing(el)).toBe(true);
    expect(isElementFlashing(other)).toBe(false);

    // First microtask (when MutationObserver callback runs) must still see flashing === true
    await Promise.resolve();
    expect(isElementFlashing(el)).toBe(true);

    // After second microtask flush, guard releases cleanly
    await Promise.resolve();
    expect(isElementFlashing(el)).toBe(false);

    // Restore write inside timer callback must also raise the guard
    const [restore] = Array.from(timers.values());
    restore();
    expect(flasher.hasActiveFlash(el)).toBe(false);
    expect(isElementFlashing(el)).toBe(true);
    expect(el.style.outline).toBe('none');
    await Promise.resolve();
    expect(isElementFlashing(el)).toBe(true);
    await Promise.resolve();
    expect(isElementFlashing(el)).toBe(false);
  });
});

describe('M1 domFallback route key & shadow/iframe walker', () => {
  const originalWindow = globalThis.window;
  const originalDocument = globalThis.document;
  const originalNode = globalThis.Node;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      globalThis.window = originalWindow;
    }
    if (originalDocument === undefined) {
      delete (globalThis as { document?: unknown }).document;
    } else {
      globalThis.document = originalDocument;
    }
    if (originalNode === undefined) {
      delete (globalThis as { Node?: unknown }).Node;
    } else {
      globalThis.Node = originalNode;
    }
    vi.restoreAllMocks();
  });

  it('includes hash route in getRouteStorageKey for #/ and #! hashes only', () => {
    (globalThis as { window: unknown }).window = {
      location: { origin: 'http://localhost:3000', pathname: '/', hash: '#/pricing' },
    };
    expect(getRouteStorageKey()).toBe(`${ROUTE_OVERRIDE_PREFIX}http://localhost:3000/#/pricing`);

    (globalThis as { window: unknown }).window = {
      location: { origin: 'http://localhost:3000', pathname: '/app', hash: '#!/settings' },
    };
    expect(getRouteStorageKey()).toBe(`${ROUTE_OVERRIDE_PREFIX}http://localhost:3000/app#!/settings`);

    (globalThis as { window: unknown }).window = {
      location: { origin: 'http://localhost:3000', pathname: '/docs', hash: '#install' },
    };
    expect(getRouteStorageKey()).toBe(`${ROUTE_OVERRIDE_PREFIX}http://localhost:3000/docs`);
  });

  it('walks open shadow roots and same-origin iframes while skipping Morph host and cross-origin frames', () => {
    const shadowLeaf = {
      id: 'shadow-btn',
      tagName: 'BUTTON',
      children: [],
      getAttribute: (name: string) => (name === 'data-vre-id' ? 'vre-shadow-1' : null),
    };
    const closedShadowLeaf = {
      id: 'closed-btn',
      tagName: 'BUTTON',
      children: [],
      getAttribute: () => null,
    };
    const iframeLeaf = {
      id: 'iframe-p',
      tagName: 'P',
      children: [],
      getAttribute: () => null,
    };
    const hostShadowEl = {
      id: 'custom-card',
      tagName: 'CUSTOM-CARD',
      children: [],
      shadowRoot: {
        mode: 'open',
        children: [shadowLeaf],
        querySelector: (sel: string) => (sel === '[data-vre-id="vre-shadow-1"]' ? shadowLeaf : null),
      },
      getAttribute: () => null,
    };
    const closedShadowEl = {
      id: 'closed-card',
      tagName: 'CLOSED-CARD',
      children: [],
      shadowRoot: { mode: 'closed', children: [closedShadowLeaf] },
      getAttribute: () => null,
    };
    const sameOriginIframe = {
      id: 'same-iframe',
      tagName: 'IFRAME',
      children: [],
      contentDocument: {
        location: { href: 'http://localhost:3000/frame' },
        body: { children: [iframeLeaf] },
      },
      getAttribute: () => null,
    };
    const crossOriginIframe = {
      id: 'cross-iframe',
      tagName: 'IFRAME',
      children: [],
      get contentDocument() {
        throw new Error('SecurityError');
      },
      getAttribute: () => null,
    };
    const morphHost = {
      id: 'visual-react-editor-root',
      tagName: 'DIV',
      children: [{ id: 'morph-inner', tagName: 'DIV', children: [], getAttribute: () => null }],
      getAttribute: () => null,
    };
    const ignoredEl = {
      id: 'ignored',
      tagName: 'DIV',
      children: [{ id: 'ignored-child', tagName: 'SPAN', children: [], getAttribute: () => null }],
      getAttribute: (name: string) => (name === 'data-morph-ignore' ? 'true' : null),
    };
    const root = {
      children: [hostShadowEl, closedShadowEl, sameOriginIframe, crossOriginIframe, morphHost, ignoredEl],
      querySelector: () => null,
    } as unknown as ParentNode;

    const walked = walkVisibleElements(root).map((el) => el.id);
    expect(walked).toContain('custom-card');
    expect(walked).toContain('shadow-btn');
    expect(walked).toContain('iframe-p');
    expect(walked).not.toContain('closed-btn');
    expect(walked).not.toContain('visual-react-editor-root');
    expect(walked).not.toContain('morph-inner');
    expect(walked).not.toContain('ignored');
    expect(walked).not.toContain('ignored-child');

    expect(safeQueryVreElement('vre-shadow-1', root)).toBe(shadowLeaf);
  });

  it('runs domScanner in two passes (reads before vreId writes) and enforces WCAG 2.1 AA large-text thresholds', () => {
    const events: string[] = [];
    const makeEl = (id: string, fontSize: string, fontWeight: string, color: string, text: string) => ({
      id,
      tagName: 'P',
      className: '',
      children: [],
      childNodes: [{ nodeType: 3, textContent: text }],
      textContent: text,
      parentElement: null,
      scrollWidth: 100,
      clientWidth: 100,
      hasAttribute: () => false,
      getAttribute: () => null,
      closest: () => null,
      getBoundingClientRect: () => {
        events.push(`read:${id}`);
        return { top: 0, left: 0, width: 200, height: 30, right: 200, bottom: 30 };
      },
      _style: {
        visibility: 'visible',
        display: 'block',
        fontFamily: 'Inter',
        fontSize,
        fontWeight,
        backgroundColor: 'rgb(255, 255, 255)',
        color,
        borderWidth: '0px',
        borderColor: 'transparent',
        paddingTop: '0px',
        gap: '0px',
        borderRadius: '0px',
        overflowX: 'visible',
      },
    });

    // Gray #8a8a8a on #ffffff has ~3.47:1 contrast -> PASSES large-text AA (3.0:1), FAILS normal-text AA (4.5:1)
    const el18Bold = makeEl('t18b', '18px', '700', '#8a8a8a', 'Eighteen bold');
    const el1867Bold = makeEl('t1867b', '18.67px', '700', '#8a8a8a', 'Exact 14pt bold');
    const el24Normal = makeEl('t24n', '24px', '400', '#8a8a8a', 'Exact 18pt normal');

    const body = {
      children: [el18Bold, el1867Bold, el24Normal],
      _style: {
        backgroundColor: 'rgb(255, 255, 255)',
        fontFamily: 'Inter, sans-serif',
        fontSize: '16px',
        fontWeight: '400',
        lineHeight: '24px',
      },
    };

    class MockNode {
      static TEXT_NODE = 3;
    }
    (globalThis as { Node: unknown }).Node = MockNode;
    (globalThis as { window: unknown }).window = {
      location: { href: 'http://localhost:3000/' },
      innerWidth: 1280,
      innerHeight: 800,
      getComputedStyle: (el: { _style?: Record<string, string> }) => el._style ?? body._style,
    };
    (globalThis as { document: unknown }).document = {
      title: 'Test',
      body,
      documentElement: {
        scrollWidth: 1280,
        clientWidth: 1280,
        _style: { backgroundColor: 'rgb(255, 255, 255)' },
      },
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
    };
    vi.stubGlobal('getComputedStyle', (el: { _style?: Record<string, string> }) => el._style ?? body._style);

    const snapshot = runUniversalVisualScan({
      getOrAssignVreId: (el) => {
        events.push(`write:${el.id}`);
        return `vre-${el.id}`;
      },
    });

    const lastReadIdx = events.map((e) => e.startsWith('read:')).lastIndexOf(true);
    const firstWriteIdx = events.findIndex((e) => e.startsWith('write:'));
    expect(lastReadIdx).toBeGreaterThanOrEqual(0);
    expect(firstWriteIdx).toBeGreaterThan(lastReadIdx);

    const contrastIssueIds = snapshot.auditIssues
      .filter((issue) => issue.category === 'contrast')
      .map((issue) => issue.vreId);
    expect(contrastIssueIds).toContain('vre-t18b');
    expect(contrastIssueIds).not.toContain('vre-t1867b');
    expect(contrastIssueIds).not.toContain('vre-t24n');

    vi.unstubAllGlobals();
  });
});

describe('M1 chromeShim, safeInsertBefore contract & MCP activeSockets', () => {
  it('uses ROUTE_OVERRIDE_PREFIX, wraps sessions in record envelope, and handles MORPH_AI_REQUEST', async () => {
    const store = new Map<string, string>();
    const fakeLocalStorage = {
      get length() {
        return store.size;
      },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, v);
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    };
    const prevWindow = globalThis.window;
    const prevLocalStorage = globalThis.localStorage;
    const prevChrome = (globalThis as { chrome?: unknown }).chrome;

    try {
      delete (globalThis as { chrome?: unknown }).chrome;
      (globalThis as { localStorage: unknown }).localStorage = fakeLocalStorage;
      (globalThis as { window: unknown }).window = {
        location: { origin: 'http://localhost:3000', pathname: '/demo', hash: '#/tab', href: 'http://localhost:3000/demo#/tab' },
        localStorage: fakeLocalStorage,
      };
      const routeKey = `${ROUTE_OVERRIDE_PREFIX}http://localhost:3000/demo#/tab`;
      fakeLocalStorage.setItem(routeKey, JSON.stringify([{ vreId: 'vre-1', styles: { color: '#fff' } }, { vreId: 'vre-2', styles: {} }]));

      vi.resetModules();
      await import('../../web/chromeShim');
      const chromeMock = (globalThis as unknown as {
        chrome: {
          runtime: {
            sendMessage: (msg: unknown, cb: (res: unknown) => void) => void;
          };
        };
      }).chrome;

      const send = (msg: unknown) =>
        new Promise<Record<string, unknown>>((resolvePromise) => {
          chromeMock.runtime.sendMessage(msg, (res) => resolvePromise(res as Record<string, unknown>));
        });

      const tabState = await send({ type: 'GET_TAB_STATE' });
      expect(tabState.editsCount).toBe(2);

      const sampleEdit = { id: 'e1', vreId: 'vre-1' };
      await send({ type: 'SAVE_SESSION', sessionKey: 'k1', edits: [sampleEdit] });
      const rawStored = fakeLocalStorage.getItem(`morph_web_ext_${SESSION_PREFIX}k1`);
      expect(rawStored).toBeTruthy();
      const parsedEnvelope = JSON.parse(rawStored!) as { savedAt: number; edits: unknown[] };
      expect(typeof parsedEnvelope.savedAt).toBe('number');
      expect(readStoredSessionEdits(parsedEnvelope)).toEqual([sampleEdit]);

      const loaded = await send({ type: 'LOAD_SESSION', sessionKey: 'k1' });
      expect(loaded.edits).toEqual([sampleEdit]);

      const aiRes = await send({ type: 'MORPH_AI_REQUEST', url: 'https://evil.example.com/v1' });
      expect(aiRes.ok).toBe(false);
      expect(String(aiRes.error)).toContain('AI proxy unavailable');
    } finally {
      globalThis.window = prevWindow;
      globalThis.localStorage = prevLocalStorage;
      (globalThis as { chrome?: unknown }).chrome = prevChrome;
    }
  });

  it('handles disconnected parents, stale sibling refs, and valid inserts in safeInsertBefore', () => {
    const inserted: Array<{ node: unknown; ref: unknown }> = [];
    const connectedParent = {
      isConnected: true,
      insertBefore: (node: Node, ref: Node | null) => {
        inserted.push({ node, ref });
        return node;
      },
    } as unknown as Node;
    const disconnectedParent = {
      isConnected: false,
      insertBefore: vi.fn(),
    } as unknown as Node;
    const node = { id: 'n1' } as unknown as Node;
    const validRef = { id: 'r1', parentNode: connectedParent } as unknown as Node;
    const staleRef = { id: 'r2', parentNode: null } as unknown as Node;

    expect(safeInsertBefore(null, node, validRef)).toBe(false);
    expect(safeInsertBefore(disconnectedParent, node, validRef)).toBe(false);
    expect(disconnectedParent.insertBefore).not.toHaveBeenCalled();

    expect(safeInsertBefore(connectedParent, node, validRef)).toBe(true);
    expect(safeInsertBefore(connectedParent, node, staleRef)).toBe(true);
    expect(inserted).toEqual([
      { node, ref: validRef },
      { node, ref: null },
    ]);
  });

  it('keys MCP activeSockets by tabId::pageKey in morph-mcp.mjs', () => {
    const src = readFileSync(resolve(process.cwd(), 'mcp-server/morph-mcp.mjs'), 'utf8');
    expect(src).toContain('function makeSocketKey(pageKey, tabId)');
    expect(src).toContain('return `${cleanTab}::${cleanPage}`;');
    expect(src).toContain("socketTabId = u.searchParams.get('tabId') || 'default';");
    expect(src).toContain('activeSockets.set(socketKey, socket);');
    expect(src).toContain('findSocketForPageKey(key)');
  });
});

describe('Wave F1 security & DOM regressions', () => {
  it('hex-escapes null bytes, newlines, carriage returns, and leading digits in escapeCssIdent fallback', () => {
    expect(escapeCssIdent('123start')).toBe('\\31 23start');
    expect(escapeCssIdent('-99')).toBe('-\\39 9');
    expect(escapeCssIdent('-')).toBe('\\-');
    expect(escapeCssIdent('a\x00b')).toBe('a\\0 b');
    expect(escapeCssIdent('a\nb')).toBe('a\\a b');
    expect(escapeCssIdent('a\r\nb')).toBe('a\\d \\a b');
  });

  it('allows digits in CSS custom properties and rejects prototype keys, CRLF, SVG data URLs, and </style breakout', () => {
    expect(sanitizeCssDeclarationValue('1px solid red\r\n')).toBeNull();
    expect(sanitizeCssDeclarationValue('\nred')).toBeNull();
    expect(sanitizeCssDeclarationValue('red\u0000blue')).toBeNull();
    expect(sanitizeCssDeclarationValue('red\fblue')).toBeNull();
    expect(sanitizeCssDeclarationValue('url(data:image/svg+xml,<svg onload=alert(1)></svg>)')).toBeNull();
    expect(sanitizeCssDeclarationValue('"</style><script>alert(1)</script>"')).toBeNull();
    expect(sanitizeCssDeclarationValue('"</STYLE><img src=x onerror=1>"')).toBeNull();

    const css = formatSafeOverrideRulesCss([
      {
        vreId: 'v1',
        styles: {
          '--color-500': '#2563eb',
          '--space-4': '16px',
          '--z-10': '10',
          '1bad': 'red',
          constructor: 'red',
          toString: 'blue',
          valueOf: 'green',
          hasOwnProperty: 'pink',
          prototype: 'yellow',
          __proto__: 'black',
        },
      },
    ]);
    expect(css).toContain('  --color-500: #2563eb !important;');
    expect(css).toContain('  --space-4: 16px !important;');
    expect(css).toContain('  --z-10: 10 !important;');
    expect(css).not.toContain('1bad');
    expect(css).not.toContain('constructor');
    expect(css).not.toContain('to-string');
    expect(css).not.toContain('value-of');
    expect(css).not.toContain('has-own-property');
    expect(css).not.toContain('prototype');
    expect(css).not.toContain('__proto__');
  });

  it('conservatively returns null in evaluateWidthMediaQuery for non-width features, nested not, and MQ4 or', () => {
    expect(evaluateWidthMediaQuery('screen and (not (min-width: 600px))', 800)).toBeNull();
    expect(evaluateWidthMediaQuery('(not (min-width: 600px))', 800)).toBeNull();
    expect(evaluateWidthMediaQuery('(min-width: 1200px) or (max-width: 600px)', 500)).toBeNull();
    expect(evaluateWidthMediaQuery('(min-width: 600px) and (prefers-color-scheme: dark)', 800)).toBeNull();
    expect(evaluateWidthMediaQuery('(min-width: 600px) and (prefers-reduced-motion: reduce)', 800)).toBeNull();
    expect(evaluateWidthMediaQuery('print and (min-width: 600px)', 800)).toBeNull();
    expect(evaluateWidthMediaQuery('(min-width: 600px) and (orientation: landscape)', 800)).toBeNull();
    expect(evaluateWidthMediaQuery('(min-width: 600px) and (hover: hover)', 800)).toBeNull();
    expect(evaluateWidthMediaQuery('(min-width: 600px) and (pointer: fine)', 800)).toBeNull();
    expect(evaluateWidthMediaQuery('(600px <= width <= 1200px)', 800)).toBe(true);
    expect(evaluateWidthMediaQuery('(600px <= width <= 1200px)', 500)).toBe(false);
    expect(evaluateWidthMediaQuery('((min-width: 600px))', 800)).toBe(true);
    expect(evaluateWidthMediaQuery('only screen and (min-width: 768px)', 800)).toBe(true);
    expect(evaluateWidthMediaQuery('(width: 600px)', 600)).toBeNull();
  });

  it('falls back empty pathname to / in getRouteStorageKey', () => {
    const prevWindow = globalThis.window;
    try {
      (globalThis as { window: unknown }).window = {
        location: { origin: 'https://example.com', pathname: '', hash: '' },
      };
      expect(getRouteStorageKey()).toBe(`${ROUTE_OVERRIDE_PREFIX}https://example.com/`);
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        globalThis.window = prevWindow;
      }
    }
  });

  it('enforces handshake guard, siteIntelligence helper reuse, background WS/redirect guards, and MCP hardening in source', () => {
    const contentSrc = readFileSync(resolve(process.cwd(), 'src/content/index.tsx'), 'utf8');
    expect(contentSrc).toContain('if (handshakeConfirmedRef.current) return;');

    const siteSrc = readFileSync(resolve(process.cwd(), 'src/core/audit/siteIntelligence.ts'), 'utf8');
    expect(siteSrc).toContain("import { safeQueryVreElement } from '../dom/domHelpers';");
    expect(siteSrc).toContain('targetEl = safeQueryVreElement(targetIssue.vreId);');

    const bgSrc = readFileSync(resolve(process.cwd(), 'src/background.ts'), 'utf8');
    expect(bgSrc).toContain('function isAllowedLoopbackWsUrl(rawUrl: string): boolean');
    expect(bgSrc).toContain('if (!isAllowedLoopbackWsUrl(wsUrl))');
    expect(bgSrc).toContain('if (!isAllowedLoopbackWsUrl(message.wsUrl))');
    const redirectManualCount = (bgSrc.match(/redirect:\s*'manual'/g) || []).length;
    expect(redirectManualCount).toBe(5);
    expect(bgSrc).toContain('signal: controller.signal');

    const mcpSrc = readFileSync(resolve(process.cwd(), 'mcp-server/morph-mcp.mjs'), 'utf8');
    expect(mcpSrc).toContain('const CHROME_EXT_ORIGIN_RE = /^chrome-extension:\\/\\/([a-p]{32})$/;');
    expect(mcpSrc).toContain("Buffer.from(provided, 'utf8')");
    expect(mcpSrc).toContain("socket.on('end', onSocketEnd)");
    expect(mcpSrc).toContain('sock.readable && sock.writable && !sock.writableEnded');
    expect(mcpSrc).not.toContain('return match || activeSockets.values().next().value;');
  });
});

