import { describe, expect, it } from 'vitest';
import {
  buildThreeDirections,
  discardVariantExploration,
  getActiveVariant,
  keepWinningVariant,
  startVariantExploration,
  switchVariantDirection,
} from '../ai/variantExplorer';
import {
  buildThemeRemixCss,
  computeThemeRemixTokens,
  DEFAULT_THEME_REMIX,
  DENSITY_PRESETS,
  exportThemeRemixDiff,
  FONT_PAIRINGS,
  isDefaultThemeRemix,
  PALETTE_PRESETS,
  RADIUS_MOODS,
} from '../tokens/themeRemix';

describe('Phase C · variantExplorer', () => {
  it('builds 3 distinct style directions (Minimal, High-Contrast, Bento)', () => {
    const directions = buildThreeDirections({ componentName: 'HeroSection', isDarkTheme: true });
    expect(directions).toHaveLength(3);
    expect(directions.map((d) => d.id)).toEqual(['minimal', 'high-contrast', 'bento']);
    expect(directions.map((d) => d.index)).toEqual([1, 2, 3]);
    expect(directions[0].cssOverrides['border-radius']).not.toBe(
      directions[1].cssOverrides['border-radius']
    );
    expect(directions[1].cssOverrides['border-radius']).not.toBe(
      directions[2].cssOverrides['border-radius']
    );
  });

  it('switches active direction immutably without mutating baseline snapshot', () => {
    const baseline = { 'background-color': 'rgb(10, 10, 12)', 'border-radius': '4px' };
    const start = startVariantExploration(
      { vreId: 'vre-hero', componentName: 'HeroSection' },
      baseline,
      { isDarkTheme: true }
    );
    expect(start.activeIndex).toBe(1);
    expect(getActiveVariant(start).id).toBe('minimal');

    const switched = switchVariantDirection(start, 3);
    expect(switched.activeIndex).toBe(3);
    expect(getActiveVariant(switched).id).toBe('bento');
    expect(start.activeIndex).toBe(1);
    expect(switched.baselineStyles).toEqual(baseline);
  });

  it('returns winning CSS overrides on keepWinningVariant and exact baseline on discard', () => {
    const baseline = {
      'background-color': '',
      'border-radius': '12px',
      padding: '24px',
    };
    let state = startVariantExploration(
      { vreId: 'vre-pricing', componentName: 'PricingGrid' },
      baseline,
      { isDarkTheme: false }
    );
    state = switchVariantDirection(state, 2);

    const winner = keepWinningVariant(state);
    expect(winner.targetVreId).toBe('vre-pricing');
    expect(winner.directionId).toBe('high-contrast');
    expect(winner.label).toBe('High-Contrast');
    expect(winner.cssOverrides['border-width']).toBe('2px');

    const discarded = discardVariantExploration(state);
    expect(discarded.targetVreId).toBe('vre-pricing');
    expect(discarded.restoreStyles).toEqual(baseline);
  });
});

describe('Phase C · themeRemix', () => {
  it('exposes the required preset sets and identifies default config', () => {
    expect(PALETTE_PRESETS.map((p) => p.label)).toEqual([
      'Neutral Dark',
      'Warm Paper',
      'Cobalt SaaS',
      'Emerald Editorial',
    ]);
    expect(FONT_PAIRINGS.map((f) => f.label)).toEqual([
      'Geometric Sans',
      'Editorial Serif + Sans',
      'Mono Technical',
    ]);
    expect(RADIUS_MOODS.map((r) => r.card)).toEqual(['0px', '8px', '16px']);
    expect(DENSITY_PRESETS.map((d) => d.label)).toEqual(['Compact', 'Balanced', 'Airy']);
    expect(isDefaultThemeRemix(DEFAULT_THEME_REMIX)).toBe(true);
    expect(isDefaultThemeRemix({ ...DEFAULT_THEME_REMIX, palette: 'warm-paper' })).toBe(false);
  });

  it('computes custom properties and emits valid CSS / Tailwind diff exports', () => {
    const config = {
      palette: 'emerald-editorial' as const,
      fontPairing: 'editorial-serif' as const,
      radiusMood: 'plush' as const,
      density: 'airy' as const,
    };

    const tokens = computeThemeRemixTokens(config);
    expect(tokens['--primary']).toBe('#047857');
    expect(tokens['--radius-card']).toBe('16px');
    expect(tokens['--space-section']).toBe('6rem');
    expect(tokens['--font-heading']).toContain('Newsreader');

    const css = buildThemeRemixCss(config);
    expect(css).toContain(':root {');
    expect(css).toContain('--primary: #047857;');
    expect(css).toContain('--radius-card: 16px;');

    const diff = exportThemeRemixDiff(config);
    expect(diff.tokensCss).toContain('Emerald Editorial');
    expect(diff.tokensCss).toContain('--primary: #047857;');

    const parsed = JSON.parse(diff.tailwindExtend) as {
      theme: { extend: { borderRadius: { card: string }; spacing: { section: string } } };
    };
    expect(parsed.theme.extend.borderRadius.card).toBe('16px');
    expect(parsed.theme.extend.spacing.section).toBe('6rem');
  });
});
