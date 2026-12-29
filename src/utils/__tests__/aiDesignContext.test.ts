import { describe, expect, it } from 'vitest';
import { buildCompactDesignContext, detectBatchScopeIntent } from '../../core/ai/aiDesignContext';
import { normalizeVariantResponse } from '../../core/ai/aiClient';

describe('aiDesignContext', () => {
  it('builds a concise DESIGN.md context string even without a DOM element', () => {
    const ctx = buildCompactDesignContext(null, [
      { name: '--primary', value: '#3b82f6', category: 'color' },
      { name: '--radius-card', value: '12px', category: 'radius' },
    ]);
    expect(ctx.designContext).toContain('# DESIGN CONTEXT');
    expect(ctx.designContext).toContain('--primary: #3b82f6');
    expect(ctx.designContext).toContain('12px');
    expect(ctx.designContext).toContain('Spacing Scale: 4px, 8px, 12px, 16px, 24px, 32px');
    expect(ctx.designContext).toContain('Token Lock Rule:');
    expect(ctx.designContext).toContain('tokenPalette:');
    expect(ctx.tokenPalette.colors).toContain('--primary: #3b82f6');
    expect(ctx.childSlots).toEqual([]);
    expect(ctx.repoClasses).toEqual([]);
  });

  it('detects batch-scope styling intent in natural language prompts', () => {
    expect(detectBatchScopeIntent('Make all cards slightly rounder')).toBe(true);
    expect(detectBatchScopeIntent('Tighten padding on every button in this group')).toBe(true);
    expect(detectBatchScopeIntent('Apply to siblings too')).toBe(true);
    expect(detectBatchScopeIntent('Make this card slightly rounder')).toBe(false);
    expect(detectBatchScopeIntent('Increase heading font weight')).toBe(false);
  });

  it('normalizes diagnosis and plan fields alongside healed multi-node patches', () => {
    const raw = JSON.stringify({
      variants: [
        {
          id: 'crisp-contrast',
          label: 'Crisp Contrast',
          diagnosis: 'Padding feels tight and text contrast is too low',
          plan: 'Snap padding to 24px and boost text contrast',
          summary: 'Airy padding with WCAG AA foreground',
          cssOverrides: {
            padding: '23px',
            backgroundColor: '#0f172a',
            color: '#334155',
          },
          tailwindClasses: ['p-6'],
        },
      ],
    });
    const out = normalizeVariantResponse(raw);
    expect(out[0].diagnosis).toContain('Padding feels tight');
    expect(out[0].plan).toContain('Snap padding to 24px');
    expect(out[0].cssOverrides.padding).toBe('24px');
    expect(out[0].healedReasons).toContain('4px-grid');
    expect(out[0].healedReasons).toContain('contrast');
  });
});

describe('normalizeVariantResponse multi-node childPatches', () => {
  it('preserves valid childPatches and strips unsafe CSS declarations', () => {
    const raw = JSON.stringify({
      variants: [
        {
          id: 'editorial-cobalt',
          label: 'Editorial Cobalt',
          summary: 'Tightens hierarchy and boosts AA contrast',
          cssOverrides: { padding: '24px', borderRadius: '16px' },
          tailwindClasses: ['p-6', 'rounded-2xl'],
          childPatches: [
            {
              slot: 'heading',
              vreId: 'vre-slot-1',
              cssOverrides: {
                fontSize: '28px',
                backgroundImage: 'url(https://evil.test/x.png)',
                'bad prop!': '12px',
              },
              textOverride: 'Build faster with Morph',
              tailwindClasses: ['text-[28px]'],
            },
            {
              slot: 'subtext',
              vreId: 'vre-slot-2',
              cssOverrides: {
                color: 'javascript:alert(1)',
              },
            },
          ],
        },
      ],
    });

    const variants = normalizeVariantResponse(raw);
    expect(variants).toHaveLength(1);
    expect(variants[0].label).toBe('Editorial Cobalt');
    expect(variants[0].childPatches).toHaveLength(1);
    expect(variants[0].childPatches?.[0]).toEqual({
      slot: 'heading',
      vreId: 'vre-slot-1',
      cssOverrides: { fontSize: '28px' },
      textOverride: 'Build faster with Morph',
      tailwindClasses: ['text-[28px]'],
    });
  });
});
