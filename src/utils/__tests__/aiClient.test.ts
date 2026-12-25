import { describe, expect, it } from 'vitest';
import {
  generateLiveStyleVariants,
  normalizeVariantResponse,
} from '../aiClient';
import { DEFAULT_AI_MODELS, DEFAULT_OLLAMA_BASE_URL } from '../settingsStore';

describe('aiClient', () => {
  it('normalizes fenced JSON variants and blocks unsafe CSS values', () => {
    const raw = `Here you go:
\`\`\`json
{
  "variants": [
    {
      "id": "a",
      "label": "Subtle",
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
      "label": "Glass",
      "summary": "Frosted surface",
      "cssOverrides": {
        "backdropFilter": "blur(12px)",
        "backgroundColor": "rgba(255,255,255,0.12)"
      },
      "tailwindClasses": "backdrop-blur-md bg-white/12"
    },
    {
      "id": "c",
      "label": "Bold",
      "summary": "Strong lift",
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
    expect(variants[2].label).toBe('Bold');
  });

  it('returns local variants with zero network calls when aiProvider is local', async () => {
    const res = await generateLiveStyleVariants({
      prompt: 'pill shape with soft shadow',
      settings: {
        aiProvider: 'local',
        aiApiKey: '',
        aiModel: DEFAULT_AI_MODELS.gemini,
        ollamaBaseUrl: DEFAULT_OLLAMA_BASE_URL,
      },
    });

    expect(res.source).toBe('local');
    expect(res.provider).toBe('local');
    expect(res.fallbackReason).toBeUndefined();
    expect(res.variants).toHaveLength(3);
    expect(res.variants[1].cssOverrides.borderRadius).toBe('9999px');
  });
});
