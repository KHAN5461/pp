import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildOpenAiCompatibleChatUrl,
  buildOpenAiCompatibleHeaders,
  detectReferenceRestyleIntent,
  generateLiveStyleVariants,
  normalizeCopyResponse,
  normalizeCritiqueResponse,
  normalizeVariantResponse,
  requestRemoteVariants,
} from '../aiClient';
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
});
