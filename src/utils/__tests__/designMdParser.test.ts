import { describe, expect, it } from 'vitest';
import type { VisualScanSnapshot } from '../../types/editor';
import {
  extractYamlFrontMatter,
  listDesignMdSections,
  mergeImportedDesignTokens,
  parseDesignMdTokens,
  resolveDesignTokenRef,
  resolveYamlTokenMap,
} from '../../core/tokens/designMdParser';
import { synthesizeDesignMd } from '../../core/tokens/visualAnalyzer';
import { resolveGeminiModelForTier } from '../../core/ai/aiClient';

describe('designMdParser', () => {
  it('parses colors, fonts, spacing, and radii from Stitch-style DESIGN.md', () => {
    const md = `
# DESIGN.md

## Color Palette
| Role | Hex |
| Primary | #2563eb |
| Surface | #f0f1f4 |
| Accent | #10B981 |

## Typography
- Display: 'Plus Jakarta Sans', sans-serif
- Body: Inter, system-ui
- Mono: "JetBrains Mono", monospace

## Spacing & Radii
- Spacing: 4px, 8px, 16px, 24px
- Border Radius: 8px, 12px, 16px
`;
    const parsed = parseDesignMdTokens(md);
    expect(parsed.colors).toEqual([
      { name: 'primary', hex: '#2563EB' },
      { name: 'surface', hex: '#F0F1F4' },
      { name: 'accent', hex: '#10B981' },
    ]);
    expect(parsed.fonts).toEqual(['Plus Jakarta Sans', 'Inter', 'JetBrains Mono']);
    expect(parsed.spacingScale).toEqual(['4px', '8px', '16px', '24px']);
    expect(parsed.radiiScale).toEqual(['8px', '12px', '16px']);
  });

  it('normalizes 3-digit hex, deduplicates tokens, and parses CSS variable snippets', () => {
    const md = `
:root {
  --brand-ink: #0f0;
  --brand-ink-dup: #00FF00;
  font-family: "DM Sans", sans-serif;
}
Spacing: 0.5rem, 1rem | Radii: 0.75rem, 12px
`;
    const parsed = parseDesignMdTokens(md);
    expect(parsed.colors).toEqual([{ name: 'brand-ink', hex: '#00FF00' }]);
    expect(parsed.fonts).toEqual(['DM Sans']);
    expect(parsed.spacingScale).toEqual(['0.5rem', '1rem']);
    expect(parsed.radiiScale).toEqual(['0.75rem', '12px']);
  });

  it('handles malformed markdown and empty input gracefully', () => {
    expect(parseDesignMdTokens('')).toEqual({
      colors: [],
      fonts: [],
      spacingScale: [],
      radiiScale: [],
    });
    expect(parseDesignMdTokens('   \n\n  ')).toEqual({
      colors: [],
      fonts: [],
      spacingScale: [],
      radiiScale: [],
    });
    expect(parseDesignMdTokens('### Broken\nnot a #zzzzzz color | ###')).toEqual({
      colors: [],
      fonts: [],
      spacingScale: [],
      radiiScale: [],
    });
  });

  it('merges imported tokens ahead of existing tokens without value duplicates', () => {
    const parsed = parseDesignMdTokens('# Palette\n- Brand: #2563EB\n- Spacing: 8px\n- Radius: 12px');
    const merged = mergeImportedDesignTokens(parsed, [
      { name: '--existing-primary', value: '#2563eb', category: 'color' },
      { name: '--existing-bg', value: '#18191F', category: 'color' },
    ]);
    expect(merged).toEqual([
      { name: '--imported-brand', value: '#2563EB', category: 'color' },
      { name: '--imported-space-8px', value: '8px', category: 'spacing' },
      { name: '--imported-radius-12px', value: '12px', category: 'radius' },
      { name: '--existing-bg', value: '#18191F', category: 'color' },
    ]);
  });

  it('parses dual-layer YAML front-matter and resolves {path.to.token} dot-path references', () => {
    const md = `---
version: alpha
name: "Stitch Editorial"
colors:
  canvas: "#0E0F12"
  surface: "#18191F"
  primary: "#2563EB"
  accent: "{colors.primary}"
typography:
  display: "Plus Jakarta Sans"
  body: "Inter"
rounded:
  sm: "6px"
  md: "12px"
spacing:
  sm: "8px"
  md: "16px"
motion:
  duration_fast: "150ms"
components:
  button:
    background: "{colors.accent}"
    radius: "{rounded.md}"
    padding: "{spacing.md}"
---

# DESIGN.md — Stitch Editorial
`;
    const { tree } = extractYamlFrontMatter(md);
    const { resolved, resolvedRefsCount } = resolveYamlTokenMap(tree);
    expect(resolved['colors.accent']).toBe('#2563EB');
    expect(resolved['components.button.background']).toBe('#2563EB');
    expect(resolved['components.button.radius']).toBe('12px');
    expect(resolved['components.button.padding']).toBe('16px');
    expect(resolvedRefsCount).toBeGreaterThanOrEqual(4);

    const parsed = parseDesignMdTokens(md);
    expect(parsed.hasFrontMatter).toBe(true);
    expect(parsed.version).toBe('alpha');
    expect(parsed.name).toBe('Stitch Editorial');
    expect(parsed.colors.map((c) => c.hex)).toEqual(['#0E0F12', '#18191F', '#2563EB']);
    expect(parsed.fonts).toEqual(['Plus Jakarta Sans', 'Inter']);
    expect(parsed.radiiScale).toEqual(['6px', '12px']);
    expect(parsed.spacingScale).toEqual(['8px', '16px']);
  });

  it('protects against cyclic {path.to.token} references', () => {
    const cyclic = resolveDesignTokenRef('{a}', { a: '{b}', b: '{a}' });
    expect(cyclic.value).toBe('{a}');
  });

  it('round-trips synthesizeDesignMd output with YAML front-matter and all 10 ordered sections', () => {
    const snapshot: VisualScanSnapshot = {
      url: 'https://example.com',
      title: 'Acme Studio',
      frameworkHint: 'React',
      componentsCount: 2,
      viewport: { width: 1440, height: 900 },
      palette: [
        { role: 'Canvas', hex: '#0E0F12', rgb: 'rgb(14, 15, 18)', usageCount: 4 },
        { role: 'Surface', hex: '#18191F', rgb: 'rgb(24, 25, 31)', usageCount: 8 },
        { role: 'Primary', hex: '#2563EB', rgb: 'rgb(37, 99, 235)', usageCount: 3 },
        { role: 'Ink', hex: '#F4F4F5', rgb: 'rgb(244, 244, 245)', usageCount: 12 },
      ],
      typography: [
        { role: 'H1 Display', fontFamily: 'Plus Jakarta Sans', fontSize: '42px', lineHeight: '1.1', fontWeight: '700' },
        { role: 'Body', fontFamily: 'Inter', fontSize: '15px', lineHeight: '1.6', fontWeight: '400' },
      ],
      h1BodyRatio: 2.8,
      spacingScale: ['8px', '16px', '24px', '32px'],
      radiiScale: ['6px', '12px', '16px'],
      contrastPassCount: 16,
      contrastTotalCount: 16,
      overflowCount: 0,
      regions: [
        { vreId: 'r1', componentName: 'HeroSection', tag: 'section', role: 'hero', rect: { top: 0, left: 0, right: 1200, bottom: 400, width: 1200, height: 400 } },
        { vreId: 'r2', componentName: 'PricingGrid', tag: 'section', role: 'section', rect: { top: 420, left: 0, right: 1200, bottom: 920, width: 1200, height: 500 } },
      ],
      auditIssues: [
        {
          id: 'issue-1',
          severity: 'medium',
          category: 'typography',
          title: 'Tight line height on mobile cards',
          detail: 'Increase line-height from 1.2 to 1.5',
        },
      ],
      scannedAt: 1700000000000,
    };

    const exported = synthesizeDesignMd(snapshot, [{ name: '--brand', value: '#2563EB', category: 'color' }]);
    const sections = listDesignMdSections(exported);
    expect(sections).toEqual([
      'Overview',
      'Colors',
      'Typography',
      'Layout',
      'Elevation & Depth',
      'Shapes',
      'Motion & Micro-interaction',
      'Voice & Content Strategy',
      'Components',
      "Do's and Don'ts",
    ]);

    const reparsed = parseDesignMdTokens(exported);
    expect(reparsed.hasFrontMatter).toBe(true);
    expect(reparsed.version).toBe('alpha');
    expect(reparsed.name).toBe('Acme Studio');
    expect(reparsed.resolvedRefsCount).toBeGreaterThanOrEqual(5);
    expect(reparsed.colors.map((c) => c.hex)).toEqual(['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']);
    expect(reparsed.fonts).toEqual(['Plus Jakarta Sans', 'Inter', 'JetBrains Mono']);
    expect(reparsed.spacingScale).toEqual(['8px', '16px', '24px', '32px']);
    expect(reparsed.radiiScale).toEqual(['6px', '12px', '16px', '9999px']);
  });

  it('routes Fast and Deep Gemini tiers to flash and pro models', () => {
    expect(resolveGeminiModelForTier('fast')).toBe('gemini-2.5-flash');
    expect(resolveGeminiModelForTier('deep')).toBe('gemini-2.5-pro');
  });
});
