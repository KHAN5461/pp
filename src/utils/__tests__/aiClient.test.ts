import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildOpenAiCompatibleChatUrl,
  buildOpenAiCompatibleHeaders,
  detectReferenceRestyleIntent,
  generateLiveStyleVariants,
  generateWholeSiteReview,
  normalizeCopyResponse,
  normalizeCritiqueResponse,
  normalizeSiteReviewResponse,
  normalizeVariantResponse,
  regenerateBlueprintCard,
  requestRemoteVariants,
  streamGeminiText,
  testAiConnection,
} from '../../core/ai/aiClient';
import type { WholeSiteBrief } from '../../core/audit/siteIntelligence';
import { DEFAULT_AI_MODELS } from '../settingsStore';

describe('aiClient', () => {
  it('normalizes fenced JSON variants and blocks unsafe CSS values', () => {
    const raw = `Here you go:
\`\`\`json
{
  "variants": [
    {
      "id": "a",
      "label": "Crisp",
      "summary": "Gentle padding and radius",
      "cssOverrides": {
        "padding": "16px",
        "borderRadius": "12px",
        "backgroundImage": "url(javascript:alert(1))",
        "bad-prop!": "10px"
      },
      "tailwindClasses": ["p-4", "rounded-xl"]
    },
    {
      "id": "b",
      "label": "Editorial",
      "summary": "Frosted surface",
      "cssOverrides": {
        "backdropFilter": "blur(12px)",
        "backgroundColor": "rgba(255,255,255,0.12)"
      },
      "tailwindClasses": "backdrop-blur-md bg-white/12"
    },
    {
      "id": "c",
      "label": "Compact",
      "summary": "Tight lift",
      "cssOverrides": { "boxShadow": "0 18px 36px -12px rgba(0,0,0,0.3)" },
      "tailwindClasses": ["shadow-2xl"]
    },
    {
      "id": "d",
      "label": "Extra",
      "summary": "Should be capped to 3",
      "cssOverrides": { "padding": "40px" }
    }
  ]
}
\`\`\``;

    const variants = normalizeVariantResponse(raw);
    expect(variants).toHaveLength(3);
    expect(variants[0].cssOverrides).toEqual({
      padding: '16px',
      borderRadius: '12px',
    });
    expect(variants[1].tailwindClasses).toEqual(['backdrop-blur-md', 'bg-white/12']);
    expect(variants[2].label).toBe('Compact');
  });

  it('returns local Crisp/Editorial/Compact variants with zero network calls when aiProvider is none', async () => {
    const res = await generateLiveStyleVariants({
      prompt: 'pill shape with soft shadow',
      settings: {
        aiProvider: 'none',
        aiApiKey: '',
        aiModel: DEFAULT_AI_MODELS.gemini,
      },
    });

    expect(res.source).toBe('local');
    expect(res.provider).toBe('none');
    expect(res.fallbackReason).toBeUndefined();
    expect(res.variants.map((v) => v.label)).toEqual(['Crisp', 'Editorial', 'Compact']);
    expect(res.variants[0].cssOverrides.borderRadius).toBe('9999px');
  });

  it('normalizes BYOK copy rewrites and critique fixes with CSS sanitization', () => {
    const copyRaw = `\`\`\`json
{"rewrites":[
  {"tone":"Crisp","text":"Ship faster","rationale":"Tighter"},
  {"tone":"Action","text":"Launch now","rationale":"More urgent"},
  {"tone":"Invalid","text":"See details","rationale":"Fallback tone"}
]}\`\`\``;
    const rewrites = normalizeCopyResponse(copyRaw);
    expect(rewrites).toHaveLength(3);
    expect(rewrites[0].tone).toBe('Crisp');
    expect(rewrites[1].text).toBe('Launch now');
    expect(rewrites[2].tone).toBe('Calm');

    const critiqueRaw = JSON.stringify({
      fixes: [
        {
          lens: 'a11y',
          severity: 'high',
          title: 'Increase button contrast',
          rationale: 'Low contrast text',
          cssOverrides: { color: '#ffffff', backgroundImage: 'url(https://evil.test/x)' },
          tailwindClasses: ['text-white'],
        },
        {
          lens: 'unknown',
          severity: 'weird',
          title: 'Add breathing room',
          rationale: 'Tight padding',
          textOverride: 'Save changes',
        },
      ],
    });
    const fixes = normalizeCritiqueResponse(critiqueRaw, 'vre-42');
    expect(fixes).toHaveLength(2);
    expect(fixes[0].vreId).toBe('vre-42');
    expect(fixes[0].cssOverrides).toEqual({ color: '#ffffff' });
    expect(fixes[1].lens).toBe('usability');
    expect(fixes[1].severity).toBe('medium');
    expect(fixes[1].textOverride).toBe('Save changes');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('builds OpenAI-compatible chat URLs and omits Authorization when API key is blank', () => {
    expect(buildOpenAiCompatibleChatUrl('http://localhost:11434/v1/')).toBe(
      'http://localhost:11434/v1/chat/completions'
    );
    expect(
      buildOpenAiCompatibleChatUrl('https://openrouter.ai/api/v1/chat/completions')
    ).toBe('https://openrouter.ai/api/v1/chat/completions');

    expect(buildOpenAiCompatibleHeaders('')).toEqual({
      'Content-Type': 'application/json',
    });
    expect(buildOpenAiCompatibleHeaders('   ')).toEqual({
      'Content-Type': 'application/json',
    });
    expect(buildOpenAiCompatibleHeaders('sk-local-123')).toEqual({
      'Content-Type': 'application/json',
      Authorization: 'Bearer sk-local-123',
    });
  });

  it('detects reference restyle intent when image and element are active', () => {
    expect(detectReferenceRestyleIntent('', true, true)).toBe(true);
    expect(detectReferenceRestyleIntent('match this look', true, true)).toBe(true);
    expect(detectReferenceRestyleIntent('restyle the card', true, true)).toBe(true);
    expect(detectReferenceRestyleIntent('explain spacing', true, true)).toBe(false);
    expect(detectReferenceRestyleIntent('', true, false)).toBe(false);
    expect(detectReferenceRestyleIntent('match this', false, true)).toBe(false);
  });

  it('delegates requestRemoteVariants through a pluggable AiTransport and supports custom fetch without key', async () => {
    const fakeTransport = {
      id: 'fake',
      execute: vi.fn(async () => ({
        ok: true as const,
        text: JSON.stringify({
          variants: [
            {
              id: 't1',
              label: 'Clean',
              summary: 'Tight spacing',
              cssOverrides: { padding: '16px' },
              tailwindClasses: ['p-4'],
            },
          ],
        }),
      })),
    };

    const transportRes = await requestRemoteVariants(
      {
        prompt: 'refine card',
        nodeSummary: { componentName: 'Card' },
        settings: {
          aiProvider: 'custom',
          aiApiKey: '',
          aiModel: 'llama3.2-vision',
          aiBaseUrl: 'http://localhost:11434/v1',
        },
      },
      fakeTransport
    );
    expect(fakeTransport.execute).toHaveBeenCalledTimes(1);
    expect(transportRes.ok).toBe(true);
    if (transportRes.ok) {
      expect(transportRes.variants?.[0].cssOverrides.padding).toBe('16px');
    }

    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [
          {
            message: {
              content: JSON.stringify({
                variants: [
                  {
                    id: 'ollama-1',
                    label: 'Local',
                    summary: 'Ollama result',
                    cssOverrides: { borderRadius: '12px' },
                  },
                ],
              }),
            },
          },
        ],
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const customRes = await requestRemoteVariants({
      prompt: 'match reference',
      referenceRestyle: true,
      nodeSummary: { componentName: 'HeroCard' },
      settings: {
        aiProvider: 'custom',
        aiApiKey: '',
        aiModel: 'llama3.2-vision',
        aiBaseUrl: 'http://localhost:11434/v1/',
      },
    });
    expect(customRes.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const callArgs = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(callArgs[0]).toBe('http://localhost:11434/v1/chat/completions');
    expect((callArgs[1].headers as Record<string, string>).Authorization).toBeUndefined();
    const sentBody = JSON.parse(String(callArgs[1].body));
    expect(sentBody.response_format).toBeUndefined();
    expect(sentBody.model).toBe('llama3.2-vision');
  });

  it('normalizes fenced SiteDesignDirectorPlan JSON, sanitizes CSS, and auto-heals Track A values', () => {
    const brief: WholeSiteBrief = {
      url: 'https://acme.test',
      title: 'Acme SaaS',
      archetype: 'saas',
      archetypeConfidence: 'high',
      archetypeReasons: ['Detected pricing'],
      sections: [
        { vreId: 'vre-hero', role: 'hero', label: 'Hero', componentName: 'HeroSection', sourceFile: 'src/Hero.tsx' },
      ],
      designMdSummary: 'Palette: #F8FAFC, #0F172A, #2563EB · Fonts: Inter',
      paletteHexes: ['#F8FAFC', '#0F172A', '#2563EB'],
      fontFamilies: ['Inter'],
      auditScore: 72,
      auditIssueCounts: { contrast: 1, overflow: 0, typography: 1, tapTarget: 1, total: 3 },
      topAuditIssues: [{ id: 'i1', title: 'Low contrast subtitle', severity: 'high', vreId: 'vre-hero' }],
    };

    const raw = `\`\`\`json
{
  "archetype": "saas",
  "archetypeSummary": "Strong palette with weak hero conversion hierarchy.",
  "estimatedScoreLift": "+12 pts",
  "livePatches": [
    {
      "id": "p1",
      "title": "Snap hero padding and darken copy",
      "rationale": "Improves WCAG contrast and 4px rhythm.",
      "lawBadge": "WCAG AA Contrast",
      "targetVreId": "vre-hero",
      "targetLabel": "HeroSection",
      "cssOverrides": {
        "paddingTop": "13px",
        "color": "#0F172A",
        "backgroundImage": "url(https://evil.test/x.png)"
      }
    }
  ],
  "redesignBlueprints": [
    {
      "id": "b1",
      "title": "Split Hero + Visual Proof",
      "sectionLabel": "Hero",
      "lawBadge": "Visual Hierarchy (F/Z-Pattern)",
      "rationale": "Pairs outcome H1 directly with live product proof.",
      "beforeStructure": "Centered text-only stack.",
      "afterStructure": "2-column grid with framed product UI right.",
      "targetFiles": ["src/Hero.tsx"],
      "blueprintId": "bp-split-hero-visual-proof",
      "tailwindHints": ["grid lg:grid-cols-12 gap-10"]
    }
  ]
}
\`\`\``;

    const plan = normalizeSiteReviewResponse(raw, brief);
    expect(plan).not.toBeNull();
    expect(plan?.source).toBe('byok');
    expect(plan?.archetype).toBe('saas');
    expect(plan?.estimatedScoreLift).toBe('+12 pts');
    expect(plan?.livePatches).toHaveLength(1);
    // 13px snapped to 12px by autoHealCssOverrides and unsafe url() stripped
    expect(plan?.livePatches[0].cssOverrides).toEqual({
      paddingTop: '12px',
      color: '#0F172A',
    });
    expect(plan?.livePatches[0].lawBadge).toBe('WCAG AA Contrast');
    expect(plan?.redesignBlueprints).toHaveLength(1);
    expect(plan?.redesignBlueprints[0].targetFiles).toEqual(['src/Hero.tsx']);
  });

  it('falls back gracefully to offline Design Director plan when aiProvider is none or BYOK fails', async () => {
    const brief: WholeSiteBrief = {
      url: 'https://portfolio.test',
      title: 'Maya Portfolio',
      archetype: 'portfolio',
      archetypeConfidence: 'high',
      archetypeReasons: ['Detected portfolio'],
      sections: [
        { vreId: 'vre-hero', role: 'hero', label: 'Hero', componentName: 'Hero', sourceFile: 'src/Hero.tsx' },
      ],
      designMdSummary: 'Palette: #0F172A, #F8FAFC',
      paletteHexes: ['#0F172A', '#F8FAFC'],
      fontFamilies: ['Inter'],
      auditScore: 66,
      auditIssueCounts: { contrast: 1, overflow: 0, typography: 0, tapTarget: 1, total: 2 },
      topAuditIssues: [
        { id: 'c1', title: 'Low contrast caption', severity: 'high', vreId: 'vre-cap' },
        { id: 't1', title: 'Small button tap target', severity: 'high', vreId: 'vre-btn' },
      ],
    };

    const localPlan = await generateWholeSiteReview({
      brief,
      settings: { aiProvider: 'none', aiApiKey: '', aiModel: DEFAULT_AI_MODELS.gemini },
    });
    expect(localPlan.source).toBe('local');
    expect(localPlan.archetype).toBe('portfolio');
    expect(localPlan.livePatches.map((p) => p.lawBadge)).toEqual([
      'WCAG AA Contrast',
      "Fitts's Law",
    ]);
    expect(localPlan.redesignBlueprints.length).toBeGreaterThanOrEqual(1);

    // Simulate malformed BYOK reply — should seamlessly fall back to local plan
    const sendMessage = vi.fn(async () => ({ ok: true, rawText: 'not valid json {{{' }));
    vi.stubGlobal('chrome', { runtime: { sendMessage } });

    const fallbackPlan = await generateWholeSiteReview({
      brief,
      settings: { aiProvider: 'gemini', aiApiKey: 'key-123', aiModel: DEFAULT_AI_MODELS.gemini },
    });
    expect(sendMessage).toHaveBeenCalledTimes(1);
    const sentMsg = (sendMessage.mock.calls[0] as unknown as Array<Record<string, unknown>>)[0];
    expect(sentMsg.task).toBe('site-review');
    expect(String(sentMsg.knowledgeBlock || '')).toContain('Design Knowledge Grounding');
    expect(fallbackPlan.source).toBe('local');
  });

  it('attaches viewportScreenshotDataUrl only for gemini/openai/anthropic and omits for custom Ollama', async () => {
    const brief: WholeSiteBrief = {
      url: 'https://vision.test',
      title: 'Vision Test',
      archetype: 'saas',
      archetypeConfidence: 'high',
      archetypeReasons: ['Detected pricing'],
      sections: [{ vreId: 'vre-hero', role: 'hero', label: 'Hero', componentName: 'Hero' }],
      designMdSummary: 'Palette: #FFFFFF, #0F172A',
      paletteHexes: ['#FFFFFF', '#0F172A'],
      fontFamilies: ['Inter'],
      auditScore: 80,
      auditIssueCounts: { contrast: 0, overflow: 0, typography: 0, tapTarget: 0, total: 0 },
      topAuditIssues: [],
    };
    const fakeShot = 'data:image/jpeg;base64,AAAA';
    const sendMessage = vi.fn(async () => ({ ok: false, error: 'offline' }));
    vi.stubGlobal('chrome', { runtime: { sendMessage } });

    await generateWholeSiteReview({
      brief,
      viewportScreenshotDataUrl: fakeShot,
      settings: { aiProvider: 'gemini', aiApiKey: 'k', aiModel: DEFAULT_AI_MODELS.gemini },
    });
    await generateWholeSiteReview({
      brief,
      viewportScreenshotDataUrl: fakeShot,
      settings: { aiProvider: 'openai', aiApiKey: 'k', aiModel: DEFAULT_AI_MODELS.openai },
    });
    await generateWholeSiteReview({
      brief,
      viewportScreenshotDataUrl: fakeShot,
      settings: { aiProvider: 'anthropic', aiApiKey: 'k', aiModel: DEFAULT_AI_MODELS.anthropic },
    });
    await generateWholeSiteReview({
      brief,
      viewportScreenshotDataUrl: fakeShot,
      settings: { aiProvider: 'custom', aiApiKey: '', aiModel: 'llama3.2' },
    });

    expect(sendMessage).toHaveBeenCalledTimes(4);
    const calls = sendMessage.mock.calls.map(
      (c) => (c as unknown as Array<Record<string, unknown>>)[0]
    );
    expect(calls[0].screenshotDataUrl).toBe(fakeShot);
    expect(calls[1].screenshotDataUrl).toBe(fakeShot);
    expect(calls[2].screenshotDataUrl).toBe(fakeShot);
    expect(calls[3].screenshotDataUrl).toBeUndefined();
  });

  it('routes Gemini calls to server-side /api/gemini/* endpoints with no browser API key', async () => {
    const fetchMock = vi.fn(async (): Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }> => ({
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        text: JSON.stringify({
          variants: [
            {
              id: 'g1',
              label: 'Crisp',
              summary: 'Balanced',
              cssOverrides: { padding: '16px' },
            },
          ],
        }),
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const res = await requestRemoteVariants({
      prompt: 'refine card',
      nodeSummary: { componentName: 'Card' },
      settings: {
        aiProvider: 'gemini',
        aiApiKey: '',
        aiModel: 'gemini-2.5-flash',
      },
    });
    expect(res.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('/api/gemini/generate');
    expect(url).not.toContain('generativelanguage.googleapis.com');
    expect(url).not.toContain('?key=');
    expect((init.headers as Record<string, string>)['x-goog-api-key']).toBeUndefined();

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ ok: true, model: 'gemini-2.5-pro' }),
    });
    const connOk = await testAiConnection({
      aiProvider: 'gemini',
      aiApiKey: '',
      aiModel: 'gemini-2.5-pro',
    });
    expect(connOk).toEqual({ ok: true, model: 'gemini-2.5-pro' });
    const [testUrl, testInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(testUrl).toBe('/api/gemini/test');
    expect(testUrl).not.toContain('generativelanguage.googleapis.com');
    expect(testUrl).not.toContain('?key=');
    expect((testInit.headers as Record<string, string>)['x-goog-api-key']).toBeUndefined();

    fetchMock.mockResolvedValueOnce({
      ok: false,
      status: 503,
      json: async () => ({
        ok: false,
        error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
      }),
    });
    const connErr = await testAiConnection({
      aiProvider: 'gemini',
      aiApiKey: '',
      aiModel: 'gemini-2.5-flash',
    });
    expect(connErr).toEqual({
      ok: false,
      error: 'GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets.',
    });
  });

  it('calls Gemini BYOK directly with x-goog-api-key header (never ?key=) when aiApiKey is provided and sends Anthropic CORS header', async () => {
    const fetchMock = vi.fn(async (): Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }> => ({
      ok: true,
      status: 200,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                {
                  text: JSON.stringify({
                    variants: [
                      {
                        id: 'g-direct',
                        label: 'Crisp',
                        summary: 'Balanced',
                        cssOverrides: { padding: '16px' },
                      },
                    ],
                  }),
                },
              ],
            },
          },
        ],
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);

    const directRes = await requestRemoteVariants({
      prompt: 'refine card',
      nodeSummary: { componentName: 'Card' },
      settings: {
        aiProvider: 'gemini',
        aiApiKey: 'AIza-test-123',
        aiModel: 'gemini-2.5-flash',
      },
    });
    expect(directRes.ok).toBe(true);
    const [genUrl, genInit] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(genUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
    );
    expect(genUrl).not.toContain('?key=');
    expect((genInit.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-test-123');

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({ candidates: [{ content: { parts: [{ text: 'OK' }] } }] }),
    });
    const testRes = await testAiConnection({
      aiProvider: 'gemini',
      aiApiKey: 'AIza-test-123',
      aiModel: 'gemini-2.5-pro',
    });
    expect(testRes).toEqual({ ok: true, model: 'gemini-2.5-pro' });
    const [testUrl, testInit] = fetchMock.mock.calls[1] as unknown as [string, RequestInit];
    expect(testUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent'
    );
    expect(testUrl).not.toContain('?key=');
    expect((testInit.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-test-123');

    fetchMock.mockResolvedValueOnce({
      ok: true,
      status: 200,
      json: async () => ({
        content: [
          {
            type: 'text',
            text: JSON.stringify({
              variants: [
                {
                  id: 'a1',
                  label: 'Calm',
                  summary: 'Clean spacing',
                  cssOverrides: { padding: '20px' },
                },
              ],
            }),
          },
        ],
      }),
    });
    const antRes = await requestRemoteVariants({
      prompt: 'refine card',
      nodeSummary: { componentName: 'Card' },
      settings: {
        aiProvider: 'anthropic',
        aiApiKey: 'sk-ant-test',
        aiModel: DEFAULT_AI_MODELS.anthropic,
      },
    });
    expect(antRes.ok).toBe(true);
    const [antUrl, antInit] = fetchMock.mock.calls[2] as unknown as [string, RequestInit];
    expect(antUrl).toBe('https://api.anthropic.com/v1/messages');
    expect((antInit.headers as Record<string, string>)['anthropic-dangerous-direct-browser-access']).toBe(
      'true'
    );
  });

  it('parses SSE deltas in streamGeminiText and handles error events cleanly', async () => {
    const encoder = new TextEncoder();
    const sseBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"type":"delta","text":"Boost "}\n\n'));
        controller.enqueue(encoder.encode('data: {"type":"delta","text":"CTA contrast."}\n\n'));
        controller.enqueue(encoder.encode('data: {"type":"done","text":"Boost CTA contrast."}\n\n'));
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        body: sseBody,
      }))
    );

    const seen: string[] = [];
    const res = await streamGeminiText({
      userPrompt: 'summarize site',
      model: 'gemini-helium',
      onDelta: (_delta, acc) => seen.push(acc),
    });
    expect(res).toEqual({ ok: true, text: 'Boost CTA contrast.' });
    expect(seen).toEqual(['Boost ', 'Boost CTA contrast.']);

    const errBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(encoder.encode('data: {"type":"error","error":"Quota reached"}\n\n'));
        controller.close();
      },
    });
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        body: errBody,
      }))
    );
    const errRes = await streamGeminiText({ userPrompt: 'summarize site' });
    expect(errRes).toEqual({ ok: false, error: 'Quota reached' });
  });

  it('regenerates Track B blueprint cards locally and via server Gemini', async () => {
    const sampleBrief = {
      url: 'https://example.com',
      title: 'Example',
      archetype: 'saas',
      auditScore: 80,
      auditIssueCounts: { contrast: 1, overflow: 0, typography: 0, tapTarget: 0, total: 1 },
      topAuditIssues: [],
      paletteHexes: ['#0e0f12', '#2563eb'],
      fontFamilies: ['Plus Jakarta Sans'],
      sections: [],
    } as unknown as WholeSiteBrief;
    const sampleCard = {
      id: 'bp-1',
      title: 'Hero Split',
      sectionLabel: 'Hero',
      lawBadge: 'Visual Hierarchy (F/Z-Pattern)',
      rationale: 'Tighter scan path.',
      beforeStructure: 'Centered stack',
      afterStructure: 'Two-column hero',
      targetFiles: ['src/Hero.tsx'],
      tailwindHints: ['grid lg:grid-cols-12'],
    };

    const localRes = await regenerateBlueprintCard({
      card: sampleCard,
      brief: sampleBrief,
      customNote: 'minimal dark bento',
      settings: { aiProvider: 'none', aiApiKey: '', aiModel: '' },
    });
    expect(localRes.source).toBe('local');
    expect(localRes.card.afterStructure).toContain('minimal dark bento');
    expect(localRes.card.tailwindHints).toContain('grid grid-cols-1 md:grid-cols-3 gap-4');

    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        json: async () => ({
          ok: true,
          text: JSON.stringify({
            title: 'Bento Hero Frame',
            rationale: 'Anchors KPI preview right beside primary value prop.',
            afterStructure: 'Asymmetric 3-tile dark bento hero with single cobalt CTA.',
            tailwindHints: ['grid-cols-12', 'gap-4', 'bg-zinc-950'],
          }),
        }),
      }))
    );
    const serverRes = await regenerateBlueprintCard({
      card: sampleCard,
      brief: sampleBrief,
      customNote: 'minimal dark bento',
      settings: { aiProvider: 'gemini', aiApiKey: '', aiModel: 'gemini-helium' },
    });
    expect(serverRes.source).toBe('server');
    expect(serverRes.card.title).toBe('Bento Hero Frame');
    expect(serverRes.card.tailwindHints).toEqual(['grid-cols-12', 'gap-4', 'bg-zinc-950']);
  });

  it('calls Gemini BYOK directly with x-goog-api-key header in streamGeminiText and regenerateBlueprintCard', async () => {
    const encoder = new TextEncoder();
    const sseBody = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"Raise "}]}}]}\n\n'
          )
        );
        controller.enqueue(
          encoder.encode(
            'data: {"candidates":[{"content":{"parts":[{"text":"contrast."}]}}]}\n\n'
          )
        );
        controller.close();
      },
    });
    const fetchMock = vi.fn(async (url: string | URL | Request, _init?: RequestInit) => {
      const target = String(url);
      if (target.includes(':streamGenerateContent')) {
        return { ok: true, status: 200, body: sseBody };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [
                  {
                    text: JSON.stringify({
                      title: 'BYOK Bento Hero',
                      rationale: 'Direct Gemini rewrite.',
                      afterStructure: 'Three-column bento hero.',
                      tailwindHints: ['grid-cols-3', 'gap-4'],
                    }),
                  },
                ],
              },
            },
          ],
        }),
      };
    });
    vi.stubGlobal('fetch', fetchMock);

    const deltas: string[] = [];
    const streamRes = await streamGeminiText({
      userPrompt: 'summarize',
      model: 'gemini-2.5-flash',
      apiKey: 'AIza-direct-key',
      onDelta: (_d, acc) => deltas.push(acc),
    });
    expect(streamRes).toEqual({ ok: true, text: 'Raise contrast.' });
    expect(deltas).toEqual(['Raise ', 'Raise contrast.']);
    const [streamUrl, streamInit] = fetchMock.mock.calls[0];
    expect(String(streamUrl)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse'
    );
    expect(String(streamUrl)).not.toContain('key=');
    expect((streamInit?.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-direct-key');

    const sampleBrief = {
      url: 'https://example.com',
      title: 'Example',
      archetype: 'saas',
      auditScore: 80,
      auditIssueCounts: { contrast: 1, overflow: 0, typography: 0, tapTarget: 0, total: 1 },
      topAuditIssues: [],
      paletteHexes: ['#0e0f12', '#2563eb'],
      fontFamilies: ['Plus Jakarta Sans'],
      sections: [],
    } as unknown as WholeSiteBrief;
    const sampleCard = {
      id: 'bp-1',
      title: 'Hero Split',
      sectionLabel: 'Hero',
      lawBadge: 'Visual Hierarchy (F/Z-Pattern)',
      rationale: 'Tighter scan path.',
      beforeStructure: 'Centered stack',
      afterStructure: 'Two-column hero',
      targetFiles: ['src/Hero.tsx'],
      tailwindHints: ['grid lg:grid-cols-12'],
    };
    const regenRes = await regenerateBlueprintCard({
      card: sampleCard,
      brief: sampleBrief,
      customNote: 'bento layout',
      settings: { aiProvider: 'gemini', aiApiKey: 'AIza-direct-key', aiModel: 'gemini-2.5-pro' },
    });
    expect(regenRes.source).toBe('server');
    expect(regenRes.card.title).toBe('BYOK Bento Hero');
    const [regenUrl, regenInit] = fetchMock.mock.calls[1];
    expect(String(regenUrl)).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-pro:generateContent'
    );
    expect(String(regenUrl)).not.toContain('key=');
    expect((regenInit?.headers as Record<string, string>)['x-goog-api-key']).toBe('AIza-direct-key');
  });
});
