import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  callByokText,
  generateByokCritiqueFixes,
  generateCopyRewrites,
  generateLiveStyleVariants,
  normalizeVariantResponse,
  requestRemoteVariants,
  resolveServerGeminiUrl,
  sanitizeCssOverrides,
  streamGeminiText,
  truncateSiteBriefSummary,
} from '../../core/ai/providers';
import { autoHealCssOverrides } from '../../core/ai/aiAutoHeal';
import { extractDesignMdFromScreenshot } from '../../core/ai/designMdExtractor';
import { isLargeTextWcagAA } from '../../core/audit/auditStandards';
import { computePreExportGuardrails } from '../../core/export/preExportGuardrails';
import { normalizeMorphSettings } from '../settingsStore';
import { upsertSessionStyle } from '../../core/export/studioBridge';
import type { FiberNodeInfo } from '../../types/editor';

const sampleNode: FiberNodeInfo = {
  vreId: 'vre-node-1',
  componentName: 'HeroCard',
  textContent: 'Ship faster with Morph',
  sourceLocation: null,
  fallbackSelector: '#hero-card',
  hierarchy: [],
  propsSnapshot: {},
  siblingGuides: [],
  computedBox: {
    rect: { top: 0, left: 0, right: 320, bottom: 160, width: 320, height: 160 },
    margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
    padding: { top: '16px', right: '16px', bottom: '16px', left: '16px' },
    borderWidth: '0px',
    borderColor: 'transparent',
    borderRadius: '12px',
    boxShadow: 'none',
    opacity: '1',
    fontSize: '16px',
    fontWeight: '400',
    lineHeight: '24px',
    letterSpacing: '0px',
    width: '320px',
    height: '160px',
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'flex-start',
    alignItems: 'stretch',
    gap: '12px',
    parentDisplay: 'block',
    parentFlexDirection: 'row',
    siblingIndex: 0,
    siblingCount: 1,
  },
};

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('M2: resolveServerGeminiUrl & settings serverBaseUrl', () => {
  it('resolves localhost URL inside MV3 service worker where window is undefined', () => {
    vi.stubGlobal('window', undefined);
    vi.stubGlobal('self', { location: { protocol: 'chrome-extension:' } });

    expect(resolveServerGeminiUrl('/api/gemini/generate')).toBe(
      'http://localhost:3000/api/gemini/generate'
    );
    expect(resolveServerGeminiUrl('/api/gemini/stream', 'http://127.0.0.1:4123/')).toBe(
      'http://127.0.0.1:4123/api/gemini/stream'
    );
    expect(resolveServerGeminiUrl('/api/gemini/test', 'javascript:alert(1)')).toBe(
      'http://localhost:3000/api/gemini/test'
    );
  });

  it('normalizes optional serverBaseUrl on MorphSettings without breaking default shape', () => {
    const withValid = normalizeMorphSettings({ serverBaseUrl: 'http://127.0.0.1:4555///' });
    expect(withValid.serverBaseUrl).toBe('http://127.0.0.1:4555');

    const withInvalid = normalizeMorphSettings({ serverBaseUrl: 'ftp://example.com' });
    expect(withInvalid.serverBaseUrl).toBeUndefined();
    expect('serverBaseUrl' in withInvalid).toBe(false);
  });
});

describe('M2: AI CSS sanitization & childPatches vreId validation', () => {
  it('rejects CSS breakout tokens consistently in sanitizeCssOverrides', () => {
    const sanitized = sanitizeCssOverrides({
      padding: '16px',
      color: 'red; } body { display: none',
      backgroundColor: '#fff { position: fixed }',
      borderColor: 'blue\\0000',
      margin: '10px\n20px',
      outline: '1px solid red\r\n',
      boxShadow: '0 0 0 /* comment */ red',
      background: 'expression(alert(1))',
      border: 'javascript:alert(1)',
      fontFamily: '@import "evil.css"',
      backgroundImage: 'url(https://evil.test/track.png)',
    });
    expect(sanitized).toEqual({ padding: '16px' });
  });

  it('rejects unknown childPatches[].vreId when allowed childSlots are provided', () => {
    const raw = JSON.stringify({
      variants: [
        {
          id: 'v1',
          label: 'Crisp',
          summary: 'Clean hierarchy',
          cssOverrides: { padding: '24px' },
          childPatches: [
            { slot: 'heading', vreId: 'allowed-1', cssOverrides: { fontSize: '28px' } },
            { slot: 'subtext', vreId: 'injected-unknown', cssOverrides: { fontSize: '16px' } },
            { slot: 'badge', cssOverrides: { padding: '4px' } },
          ],
        },
      ],
    });

    const variants = normalizeVariantResponse(raw, ['allowed-1']);
    expect(variants).toHaveLength(1);
    expect(variants[0].childPatches).toHaveLength(1);
    expect(variants[0].childPatches?.[0].vreId).toBe('allowed-1');
  });

  it('forwards req.childSlots allowlist inside requestRemoteVariants', async () => {
    const raw = JSON.stringify({
      variants: [
        {
          id: 'v1',
          label: 'Balanced',
          summary: 'Test',
          cssOverrides: { padding: '16px' },
          childPatches: [
            { slot: 'heading', vreId: 'slot-ok', cssOverrides: { fontSize: '24px' } },
            { slot: 'subtext', vreId: 'slot-rogue', cssOverrides: { color: '#111111' } },
          ],
        },
      ],
    });
    const res = await requestRemoteVariants(
      {
        task: 'style',
        prompt: 'refine card',
        nodeSummary: { componentName: 'Card' },
        childSlots: [
          {
            slot: 'heading',
            vreId: 'slot-ok',
            selector: 'h2',
            tag: 'h2',
            text: 'Heading',
            styles: {},
          },
        ],
        settings: { aiProvider: 'gemini', aiApiKey: 'test', aiModel: 'gemini-2.5-flash' },
      },
      { id: 'mock', execute: async () => ({ ok: true, text: raw }) }
    );
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.variants?.[0].childPatches).toHaveLength(1);
      expect(res.variants?.[0].childPatches?.[0].vreId).toBe('slot-ok');
    }
  });
});

describe('M2: structured siteBriefSummary trimming & retry logic', () => {
  it('always returns valid JSON under maxChars without slicing mid-string', () => {
    const hugeBrief = JSON.stringify({
      url: 'https://example.com/' + 'path/'.repeat(60),
      title: 'Very Long Dashboard Title '.repeat(20),
      archetype: 'dashboard',
      auditScore: 72,
      auditIssueCounts: { contrast: 4, overflow: 2, typography: 1, tapTarget: 3, total: 10 },
      designMdSummary: 'Design tokens summary '.repeat(120),
      paletteHexes: Array.from({ length: 12 }, (_, i) => `#${i.toString(16).padStart(6, '0')}`),
      fontFamilies: ['Inter', 'JetBrains Mono', 'Plus Jakarta Sans', 'Space Grotesk'],
      topAuditIssues: Array.from({ length: 10 }, (_, i) => ({
        title: `Issue ${i} `.repeat(15),
        vreId: `vre-${i}`,
      })),
      sections: Array.from({ length: 14 }, (_, i) => ({
        role: 'feature',
        label: `Section ${i} `.repeat(12),
        vreId: `sec-${i}`,
      })),
    });

    const trimmed = truncateSiteBriefSummary(hugeBrief, 1200);
    expect(trimmed.length).toBeLessThanOrEqual(1200);
    const parsed = JSON.parse(trimmed) as { archetype?: string };
    expect(parsed.archetype).toBe('dashboard');

    const malformed = truncateSiteBriefSummary('not-json-' + 'x'.repeat(500), 120);
    expect(malformed.length).toBeLessThanOrEqual(120);
    expect(JSON.parse(malformed)).toMatchObject({ truncated: true });
  });

  it('retries at most once on HTTP 429 respecting Retry-After and does not retry on 401', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        headers: new Headers({ 'retry-after': '0' }),
        json: async () => ({}),
      })
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({
          candidates: [{ content: { parts: [{ text: '{"variants":[]}' }] } }],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const okRes = await callByokText({
      prompt: 'polish',
      nodeSummary: { componentName: 'Card' },
      settings: { aiProvider: 'gemini', aiApiKey: 'key-1', aiModel: 'gemini-2.5-flash' },
    });
    expect(okRes).toEqual({ ok: true, text: '{"variants":[]}' });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const authMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      headers: new Headers(),
      json: async () => ({}),
    });
    vi.stubGlobal('fetch', authMock);
    const authRes = await callByokText({
      prompt: 'polish',
      nodeSummary: { componentName: 'Card' },
      settings: { aiProvider: 'gemini', aiApiKey: 'bad-key', aiModel: 'gemini-2.5-flash' },
    });
    expect(authRes.ok).toBe(false);
    expect(authMock).toHaveBeenCalledTimes(1);
  });
});

describe('M2: unified WCAG AA large-text, effective background, and shorthand snap', () => {
  it('enforces exact WCAG 2.1 AA large-text boundaries', () => {
    expect(isLargeTextWcagAA(24, 400)).toBe(true);
    expect(isLargeTextWcagAA(23.9, 400)).toBe(false);
    expect(isLargeTextWcagAA(18.67, 700)).toBe(true);
    expect(isLargeTextWcagAA(18.67, 'bold')).toBe(true);
    expect(isLargeTextWcagAA(18.67, 600)).toBe(false);
    expect(isLargeTextWcagAA(18.67, 400)).toBe(false);
    expect(isLargeTextWcagAA(18, 700)).toBe(false);
    expect(isLargeTextWcagAA(18, 600)).toBe(false);
  });

  it('snaps multi-value px shorthands independently while preserving 0px, 2px, and >= 900px', () => {
    const res = autoHealCssOverrides({
      padding: '10px 18px',
      margin: '0px 2px 13px 7px',
      borderRadius: '9999px 6px 2px 0px',
    });
    expect(res.cssOverrides.padding).toBe('12px 20px');
    expect(res.cssOverrides.margin).toBe('0px 2px 12px 8px');
    expect(res.cssOverrides.borderRadius).toBe('9999px 8px 2px 0px');
    expect(res.healedReasons).toContain('4px-grid');
  });

  it('resolves transparent backgrounds via parent chain in autoHealCssOverrides and preExportGuardrails', () => {
    const parentEl = {
      parentElement: null,
      style: {},
    } as unknown as HTMLElement;
    const childEl = {
      tagName: 'P',
      parentElement: parentEl,
      isConnected: false,
      clientWidth: 200,
      scrollWidth: 200,
      tabIndex: -1,
      getAttribute: () => null,
      hasAttribute: () => false,
    } as unknown as HTMLElement;

    const getComputedStyleMock = (el: unknown) => {
      if (el === parentEl) {
        return { backgroundColor: 'rgb(15, 23, 42)', color: 'rgb(248, 250, 252)' };
      }
      return {
        backgroundColor: 'rgba(0, 0, 0, 0)',
        color: 'rgb(30, 41, 59)',
        fontSize: '14px',
        fontWeight: '400',
        display: 'block',
        height: '20px',
        maxHeight: 'none',
      };
    };
    vi.stubGlobal('window', { getComputedStyle: getComputedStyleMock });

    const healed = autoHealCssOverrides({ color: '#1E293B' }, childEl);
    expect(healed.healedReasons).toContain('contrast');
    expect(healed.cssOverrides.color).toBe('#F8FAFC');

    const transparentNode: FiberNodeInfo = {
      ...sampleNode,
      vreId: 'vre-transparent',
      computedBox: {
        ...sampleNode.computedBox,
        color: '#1E293B',
        backgroundColor: 'transparent',
        fontSize: '14px',
        fontWeight: '400',
      },
    };
    const edits = upsertSessionStyle([], transparentNode, 'color', '#1E293B', 'full', true);
    const guardrails = computePreExportGuardrails(edits, 0, () => childEl);
    expect(guardrails.contrastIssues).toBe(1);
    expect(guardrails.affectedContrastVreIds).toEqual(['vre-transparent']);
  });
});

describe('M2: explicit fallbackReason, ABORT_AI_REQUEST & morph-ai-stream port', () => {
  it('preserves explicit fallbackReason on variant, copy, and critique failures', async () => {
    const sendMessage = vi.fn(async () => ({
      ok: false,
      error: 'Gemini HTTP 401 (invalid API key)',
    }));
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'ext-123',
        sendMessage,
      },
    });
    const settings = { aiProvider: 'gemini' as const, aiApiKey: 'bad', aiModel: 'gemini-2.5-flash' };

    const variants = await generateLiveStyleVariants({ prompt: 'refine', node: sampleNode, settings });
    expect(variants.source).toBe('local');
    expect(variants.fallbackReason).toBe('Gemini HTTP 401 (invalid API key)');

    const copy = await generateCopyRewrites({ prompt: 'tighten', node: sampleNode, settings });
    expect(copy.source).toBe('local');
    expect(copy.fallbackReason).toBe('Gemini HTTP 401 (invalid API key)');

    const fixes = await generateByokCritiqueFixes({ prompt: 'review', node: sampleNode, settings });
    expect(Array.isArray(fixes)).toBe(true);
    expect(fixes).toEqual([]);
    expect(fixes.source).toBe('local');
    expect(fixes.fallbackReason).toBe('Gemini HTTP 401 (invalid API key)');
  });

  it('sends ABORT_AI_REQUEST when generateLiveStyleVariants AbortSignal fires', async () => {
    const sentMessages: Array<{ type: string; requestId?: string }> = [];
    const sendMessage = vi.fn((msg: { type: string; requestId?: string }) => {
      sentMessages.push(msg);
      return new Promise(() => {
        // Never resolves until aborted
      });
    });
    vi.stubGlobal('chrome', {
      runtime: { id: 'ext-123', sendMessage },
    });

    const controller = new AbortController();
    const promise = generateLiveStyleVariants({
      prompt: 'refine',
      node: sampleNode,
      requestId: 'req-cancel-1',
      signal: controller.signal,
      settings: { aiProvider: 'gemini', aiApiKey: 'k', aiModel: 'gemini-2.5-flash' },
    });
    controller.abort();

    await expect(promise).rejects.toThrow();
    expect(sentMessages.some((m) => m.type === 'ABORT_AI_REQUEST' && m.requestId === 'req-cancel-1')).toBe(
      true
    );
  });

  it('streams via morph-ai-stream port in extension content scripts and forwards ABORT_STREAM', async () => {
    const messageListeners: Array<(msg: unknown) => void> = [];
    const disconnectListeners: Array<() => void> = [];
    const posted: Array<Record<string, unknown>> = [];
    const port = {
      name: 'morph-ai-stream',
      onMessage: { addListener: (cb: (msg: unknown) => void) => messageListeners.push(cb) },
      onDisconnect: { addListener: (cb: () => void) => disconnectListeners.push(cb) },
      postMessage: vi.fn((msg: Record<string, unknown>) => {
        posted.push(msg);
        if (msg.type === 'START_STREAM') {
          queueMicrotask(() => {
            for (const cb of messageListeners) {
              cb({
                type: 'STREAM_CHUNK',
                requestId: msg.requestId,
                chunk: 'data: {"type":"delta","text":"Tighten "}\n\n',
              });
              cb({
                type: 'STREAM_CHUNK',
                requestId: msg.requestId,
                chunk: 'data: {"type":"delta","text":"spacing."}\n\n',
              });
              cb({ type: 'STREAM_DONE', requestId: msg.requestId });
            }
          });
        }
      }),
      disconnect: vi.fn(),
    };
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'ext-123',
        connect: vi.fn(() => port),
      },
    });

    const deltas: string[] = [];
    const res = await streamGeminiText({
      userPrompt: 'summarize',
      onDelta: (_d, acc) => deltas.push(acc),
    });
    expect(res).toEqual({ ok: true, text: 'Tighten spacing.' });
    expect(deltas).toEqual(['Tighten ', 'Tighten spacing.']);
    expect(posted[0].type).toBe('START_STREAM');
    expect(port.disconnect).toHaveBeenCalledTimes(1);

    // Abort forwarding on hanging stream
    const abortPosted: Array<Record<string, unknown>> = [];
    const abortPort = {
      name: 'morph-ai-stream',
      onMessage: { addListener: vi.fn() },
      onDisconnect: { addListener: vi.fn() },
      postMessage: vi.fn((msg: Record<string, unknown>) => abortPosted.push(msg)),
      disconnect: vi.fn(),
    };
    vi.stubGlobal('chrome', {
      runtime: {
        id: 'ext-123',
        connect: vi.fn(() => abortPort),
      },
    });
    const ac = new AbortController();
    const abortedPromise = streamGeminiText({ userPrompt: 'long', signal: ac.signal });
    ac.abort();
    const abortedRes = await abortedPromise;
    expect(abortedRes).toEqual({ ok: false, error: 'Stream canceled' });
    expect(abortPosted.some((m) => m.type === 'ABORT_STREAM')).toBe(true);
    expect(abortPort.disconnect).toHaveBeenCalledTimes(1);
  });

  it('routes key-less designMdExtractor via background proxy and supports OpenAI vision + custom aiModel', async () => {
    const validMd = '---\nversion: alpha\nname: "Ref"\n---\n## Colors\n- Primary: `#2563EB`';
    const sendMessage = vi.fn(
      (
        msg: { type: string; url?: string; body?: string },
        cb?: (res: { ok: boolean; status: number; text: string }) => void
      ) => {
        if (msg.url?.includes('/api/gemini/generate')) {
          cb?.({ ok: true, status: 200, text: JSON.stringify({ ok: true, text: validMd }) });
        } else if (msg.url === 'https://api.openai.com/v1/chat/completions') {
          cb?.({
            ok: true,
            status: 200,
            text: JSON.stringify({ choices: [{ message: { content: validMd } }] }),
          });
        }
      }
    );
    vi.stubGlobal('window', { location: { protocol: 'chrome-extension:' } });
    vi.stubGlobal('chrome', {
      runtime: { id: 'ext-123', sendMessage },
    });

    const gemRes = await extractDesignMdFromScreenshot({
      dataUrl: 'data:image/png;base64,AAAA',
      fileName: 'shot.png',
      tier: 'deep',
      settings: { aiProvider: 'gemini', aiApiKey: '', aiModel: 'gemini-custom-model' },
    });
    expect(gemRes.source).toBe('gemini');
    const gemBody = JSON.parse(sendMessage.mock.calls[0][0].body || '{}') as { model?: string };
    expect(gemBody.model).toBe('gemini-custom-model');
    expect(sendMessage.mock.calls[0][0].url).toBe('http://localhost:3000/api/gemini/generate');

    const oaRes = await extractDesignMdFromScreenshot({
      dataUrl: 'data:image/png;base64,AAAA',
      fileName: 'shot.png',
      settings: { aiProvider: 'openai', aiApiKey: 'sk-test', aiModel: 'gpt-4o' },
    });
    expect(oaRes.source).toBe('gemini');
    expect(oaRes.provider).toBe('openai');
    const oaBody = JSON.parse(sendMessage.mock.calls[1][0].body || '{}') as { model?: string };
    expect(oaBody.model).toBe('gpt-4o');
  });
});

describe('Wave F1 AI, server CORS & WCAG regressions', () => {
  it('blocks Object.prototype keys in sanitizeCssOverrides without shadowing hasOwnProperty', () => {
    const out = sanitizeCssOverrides({
      constructor: 'evil',
      toString: 'evil',
      valueOf: 'evil',
      hasOwnProperty: 'evil',
      prototype: 'evil',
      __proto__: 'evil',
      color: '#111111',
    });
    expect(Object.keys(out)).toEqual(['color']);
    expect(Object.prototype.hasOwnProperty.call(out, 'color')).toBe(true);
    expect(typeof out.hasOwnProperty).toBe('function');
  });

  it('deduplicates childPatches by vreId and validates vreId even when allowedChildVreIds is undefined', () => {
    const raw = JSON.stringify({
      variants: [
        {
          id: 'v1',
          label: 'Clean',
          summary: 'Dedup & validation',
          cssOverrides: { padding: '16px' },
          childPatches: [
            { slot: 'heading', vreId: 'allowed-1', cssOverrides: { fontSize: '28px' } },
            { slot: 'heading-dup', vreId: 'allowed-1', cssOverrides: { fontSize: '12px' } },
            { slot: 'bad-proto', vreId: '__proto__', cssOverrides: { color: '#000' } },
            { slot: 'bad-ctor', vreId: 'constructor', cssOverrides: { color: '#000' } },
            { slot: 'bad-css', vreId: 'a]{background:red}/*', cssOverrides: { color: '#000' } },
            { slot: 'bad-space', vreId: 'a b', cssOverrides: { color: '#000' } },
            { slot: 'missing', cssOverrides: { color: '#000' } },
            { slot: 'ok-2', vreId: 'card:title.2', cssOverrides: { color: '#222' } },
          ],
        },
      ],
    });

    const variants = normalizeVariantResponse(raw);
    expect(variants).toHaveLength(1);
    expect(variants[0].childPatches?.map((p) => `${p.slot}:${p.vreId}`)).toEqual([
      'heading:allowed-1',
      'ok-2:card:title.2',
    ]);
  });

  it('rejects non-numeric font-weight strings like 700px and 700abc in isLargeTextWcagAA', () => {
    expect(isLargeTextWcagAA(18.67, '700')).toBe(true);
    expect(isLargeTextWcagAA(18.67, 700)).toBe(true);
    expect(isLargeTextWcagAA(18.67, '700px')).toBe(false);
    expect(isLargeTextWcagAA(18.67, '700abc')).toBe(false);
    expect(isLargeTextWcagAA(18.67, '700.0')).toBe(true);
    expect(isLargeTextWcagAA(24, '700px')).toBe(true);
  });

  it('aborts upstream fetch in callByokText when req.signal aborts', async () => {
    const controller = new AbortController();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const promise = callByokText({
      prompt: 'polish',
      nodeSummary: { componentName: 'Card' },
      settings: { aiProvider: 'gemini', aiApiKey: 'key-1', aiModel: 'gemini-2.5-flash' },
      signal: controller.signal,
    });
    controller.abort();
    const res = await promise;
    expect(res).toEqual({ ok: false, error: 'Request aborted' });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const preAborted = await callByokText({
      prompt: 'polish',
      nodeSummary: { componentName: 'Card' },
      settings: { aiProvider: 'gemini', aiApiKey: 'key-1', aiModel: 'gemini-2.5-flash' },
      signal: controller.signal,
    });
    expect(preAborted).toEqual({ ok: false, error: 'Request aborted' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('sends typed requestId on GENERATE_AI_VARIANTS without cast and checks server.ts CORS order', async () => {
    const { readFileSync } = await import('node:fs');
    const { resolve } = await import('node:path');

    const sendMessage = vi.fn(async () => ({
      ok: true,
      variants: [{ id: 'v1', label: 'A', summary: 'B', cssOverrides: { padding: '16px' }, tailwindClasses: [] }],
    }));
    vi.stubGlobal('chrome', { runtime: { id: 'ext-123', sendMessage } });
    const res = await generateLiveStyleVariants({
      prompt: 'crisp',
      node: sampleNode,
      requestId: 'req-fixed-1',
      settings: { aiProvider: 'gemini', aiApiKey: 'key', aiModel: 'gemini-2.5-flash' },
    });
    expect(res.source).toBe('ai');
    expect(sendMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'GENERATE_AI_VARIANTS', requestId: 'req-fixed-1' })
    );

    const serverSrc = readFileSync(resolve(process.cwd(), 'server.ts'), 'utf8');
    const extIdx = serverSrc.indexOf('CHROME_EXT_ORIGIN_RE.exec(origin)');
    const parsedOriginIdx = serverSrc.indexOf('if (parsed.origin !== origin) return false;');
    expect(extIdx).toBeGreaterThan(-1);
    expect(parsedOriginIdx).toBeGreaterThan(extIdx);
    expect(serverSrc).not.toContain("else if (req.method === 'OPTIONS')");
  });
});

