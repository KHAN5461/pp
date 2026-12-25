import { describe, expect, it } from 'vitest';
import {
  generateLiveStyleVariants,
  normalizeCopyResponse,
  normalizeCritiqueResponse,
  normalizeVariantResponse,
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
});
