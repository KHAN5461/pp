import {
  parseDataUrlParts,
  resolveGeminiModelForTier,
  resolveServerGeminiUrl,
  type AiClientSettings,
  type GeminiModelTier,
} from './providers';
import { fetchGeminiViaBackgroundOrDirect } from './extensionFetch';

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

async function samplePaletteFromImageDataUrl(dataUrl: string): Promise<string[]> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return ['#0E0F12', '#18191F', '#2563EB', '#F4F4F5'];
  }
  return new Promise<string[]>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => resolve(['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']), 1200);
    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const w = 32;
        const h = Math.max(18, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 180) continue;
          const qr = Math.round(data[i] / 24) * 24;
          const qg = Math.round(data[i + 1] / 24) * 24;
          const qb = Math.round(data[i + 2] / 24) * 24;
          const key = `${qr},${qg},${qb}`;
          const prev = buckets.get(key);
          if (prev) {
            prev.r += data[i];
            prev.g += data[i + 1];
            prev.b += data[i + 2];
            prev.count += 1;
          } else {
            buckets.set(key, { r: data[i], g: data[i + 1], b: data[i + 2], count: 1 });
          }
        }
        const sorted = Array.from(buckets.values())
          .sort((a, b) => b.count - a.count)
          .slice(0, 6)
          .map((b) => rgbToHex(b.r / b.count, b.g / b.count, b.b / b.count));
        resolve(sorted.length >= 2 ? sorted : ['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']);
      } catch {
        resolve(['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']);
    };
    img.src = dataUrl;
  });
}

function buildLocalScreenshotDesignMd(name: string, hexes: string[]): string {
  const canvas = hexes[0] || '#0E0F12';
  const surface = hexes[1] || '#18191F';
  const primary = hexes[2] || '#2563EB';
  const ink = hexes[3] || '#F4F4F5';
  const extraHexes = hexes.slice(4);
  return [
    '---',
    'version: alpha',
    `name: "${name.replace(/"/g, "'")}"`,
    'colors:',
    `  canvas: "${canvas}"`,
    `  surface: "${surface}"`,
    `  primary: "${primary}"`,
    `  ink: "${ink}"`,
    ...extraHexes.map((h, i) => `  accent_${i + 1}: "${h}"`),
    '  accent: "{colors.primary}"',
    'typography:',
    '  display: "Inter"',
    '  body: "Inter"',
    '  mono: "JetBrains Mono"',
    'rounded:',
    '  sm: "6px"',
    '  md: "12px"',
    '  lg: "16px"',
    'spacing:',
    '  sm: "8px"',
    '  md: "16px"',
    '  lg: "24px"',
    '  xl: "32px"',
    'motion:',
    '  duration_fast: "150ms"',
    '  duration_base: "240ms"',
    '  easing: "cubic-bezier(0.2, 0, 0, 1)"',
    'components:',
    '  card:',
    '    background: "{colors.surface}"',
    '    radius: "{rounded.md}"',
    '    padding: "{spacing.md}"',
    '  button:',
    '    background: "{colors.primary}"',
    '    color: "{colors.ink}"',
    '    radius: "{rounded.md}"',
    '---',
    '',
    `# DESIGN.md — ${name}`,
    '',
    '## Overview',
    `- Extracted semantic tokens from reference screenshot \`${name}\` (palette, surface mood, spacing cadence, and corner radii only — existing DOM structure untouched).`,
    '',
    '## Colors',
    `- **Canvas** (\`{colors.canvas}\`): \`${canvas}\``,
    `- **Surface** (\`{colors.surface}\`): \`${surface}\``,
    `- **Primary** (\`{colors.primary}\`): \`${primary}\``,
    `- **Ink** (\`{colors.ink}\`): \`${ink}\``,
    ...extraHexes.map((h, i) => `- **Accent ${i + 1}** (\`{colors.accent_${i + 1}}\`): \`${h}\``),
    '',
    '## Typography',
    '- **Display**: `Inter`',
    '- **Body**: `Inter`',
    '- **Mono**: `JetBrains Mono`',
    '',
    '## Layout',
    '- Spacing scale: `8px` · `16px` · `24px` · `32px`',
    '',
    '## Elevation & Depth',
    '- Tonal matte layering using `{colors.surface}` over `{colors.canvas}` with crisp hairline borders.',
    '',
    '## Shapes',
    '- Border radii: `6px` · `12px` · `16px`',
    '',
    '## Motion & Micro-interaction',
    '- Fast `150ms` hover/press feedback, `240ms` surface transitions.',
    '',
    '## Voice & Content Strategy',
    '- Preserve the host app’s original copy and information hierarchy.',
    '',
    '## Components',
    '- Card uses `{colors.surface}`, `{rounded.md}`, `{spacing.md}`.',
    '- Button uses `{colors.primary}`, `{colors.ink}`, `{rounded.md}`.',
    '',
    "## Do's and Don'ts",
    '- **Do** borrow palette, radius, shadow, and tonal mood only.',
    "- **Don't** mutate existing DOM layout structure when applying style tokens.",
  ].join('\n');
}

export async function extractDesignMdFromScreenshot(params: {
  dataUrl: string;
  fileName?: string;
  settings: AiClientSettings;
  tier?: GeminiModelTier;
}): Promise<{ rawMarkdown: string; fileName: string; source: 'gemini' | 'local' }> {
  const cleanName = (params.fileName || 'reference-style').replace(/\.[^.]+$/, '');
  const outFileName = `${cleanName}.DESIGN.md`;

  if (params.settings.aiProvider === 'gemini') {
    const model = resolveGeminiModelForTier(params.tier ?? 'deep');
    const systemPrompt = [
      'Extract ONLY semantic design tokens (colors, typography, rounded, spacing, motion, mood) from this UI reference screenshot.',
      'Ignore the layout structure and copy; output a valid dual-layer DESIGN.md starting with YAML front-matter (`---`, `version: alpha`, `name`, `colors`, `typography`, `rounded`, `spacing`, `motion`, `components`) using dot-path references like `"{colors.primary}"`, `"{rounded.md}"`, `"{spacing.md}"`, followed by all 10 Markdown `##` sections: Overview, Colors, Typography, Layout, Elevation & Depth, Shapes, Motion & Micro-interaction, Voice & Content Strategy, Components, Do\'s and Don\'ts.',
      'Return ONLY the Markdown file content with no surrounding code fences.',
    ].join('\n');

    const imgPart = parseDataUrlParts(params.dataUrl);
    const key = (params.settings.aiApiKey || '').trim();
    try {
      let text = '';
      if (key) {
        const res = await fetchGeminiViaBackgroundOrDirect({
          url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': key,
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [
              {
                role: 'user',
                parts: [
                  { text: `Extract a dual-layer DESIGN.md from reference "${cleanName}".` },
                  ...(imgPart
                    ? [{ inlineData: { mimeType: imgPart.mimeType, data: imgPart.base64 } }]
                    : []),
                ],
              },
            ],
          }),
        });
        if (res.ok) {
          try {
            const json = JSON.parse(res.text) as {
              candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
            };
            text = json.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
          } catch {
            text = '';
          }
        }
      } else {
        const res = await fetch(resolveServerGeminiUrl('/api/gemini/generate'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            systemPrompt,
            userPrompt: `Extract a dual-layer DESIGN.md from reference "${cleanName}".`,
            screenshotDataUrl: params.dataUrl,
          }),
        });
        if (res.ok) {
          const json = (await res.json().catch(() => null)) as { text?: string } | null;
          text = json?.text ?? '';
        }
      }
      const trimmed = text.trim().replace(/^```(?:markdown|md)?\s*/i, '').replace(/\s*```$/, '');
      if (trimmed.includes('---') && /##\s+Colors/i.test(trimmed)) {
        return { rawMarkdown: trimmed, fileName: outFileName, source: 'gemini' };
      }
    } catch {
      // fall through to local canvas palette extraction
    }
  }

  const sampled = await samplePaletteFromImageDataUrl(params.dataUrl);
  return {
    rawMarkdown: buildLocalScreenshotDesignMd(cleanName, sampled),
    fileName: outFileName,
    source: 'local',
  };
}
