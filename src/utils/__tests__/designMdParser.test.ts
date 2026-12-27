import { describe, expect, it } from 'vitest';
import { mergeImportedDesignTokens, parseDesignMdTokens } from '../designMdParser';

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
});
