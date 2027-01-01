/**
 * Pure Theme & Vibe Remix token engine for Morph Lens ("Theme & Vibe Remix").
 * Generates CSS custom properties, live preview stylesheet rules, and copyable
 * tokens.css / Tailwind theme.extend diffs from 4 orthogonal presets:
 * Palette, Font Pairing, Radius Mood, and Density.
 */

export type PalettePresetId =
  | 'neutral-dark'
  | 'warm-paper'
  | 'cobalt-saas'
  | 'emerald-editorial';

export type FontPairingId =
  | 'geometric-sans'
  | 'editorial-serif'
  | 'mono-technical';

export type RadiusMoodId = 'sharp' | 'soft' | 'plush';

export type DensityId = 'compact' | 'balanced' | 'airy';

export interface ThemeRemixConfig {
  palette: PalettePresetId;
  fontPairing: FontPairingId;
  radiusMood: RadiusMoodId;
  density: DensityId;
}

export interface PalettePreset {
  id: PalettePresetId;
  label: string;
  swatch: string;
  background: string;
  surface: string;
  foreground: string;
  mutedForeground: string;
  primary: string;
  primaryForeground: string;
  border: string;
}

export interface FontPairingPreset {
  id: FontPairingId;
  label: string;
  shortLabel: string;
  sans: string;
  heading: string;
  mono: string;
}

export interface RadiusMoodPreset {
  id: RadiusMoodId;
  label: string;
  card: string;
  button: string;
  input: string;
}

export interface DensityPreset {
  id: DensityId;
  label: string;
  sectionPadding: string;
  cardPadding: string;
  gap: string;
}

export interface ThemeRemixDiff {
  tokensCss: string;
  tailwindExtend: string;
  summary: string;
}

export const THEME_REMIX_STYLE_ID = 'morph-theme-remix';

export const DEFAULT_THEME_REMIX: ThemeRemixConfig = {
  palette: 'cobalt-saas',
  fontPairing: 'geometric-sans',
  radiusMood: 'soft',
  density: 'balanced',
};

export const PALETTE_PRESETS: readonly PalettePreset[] = [
  {
    id: 'neutral-dark',
    label: 'Neutral Dark',
    swatch: '#18181B',
    background: '#09090B',
    surface: '#141518',
    foreground: '#F4F4F5',
    mutedForeground: '#A1A1AA',
    primary: '#E4E4E7',
    primaryForeground: '#09090B',
    border: 'rgba(255,255,255,0.12)',
  },
  {
    id: 'warm-paper',
    label: 'Warm Paper',
    swatch: '#F3EEE4',
    background: '#FAF7F2',
    surface: '#FFFFFF',
    foreground: '#1F1B16',
    mutedForeground: '#6B6258',
    primary: '#B45309',
    primaryForeground: '#FFFFFF',
    border: 'rgba(31,27,22,0.12)',
  },
  {
    id: 'cobalt-saas',
    label: 'Cobalt SaaS',
    swatch: '#2563EB',
    background: '#F8FAFC',
    surface: '#FFFFFF',
    foreground: '#0F172A',
    mutedForeground: '#64748B',
    primary: '#2563EB',
    primaryForeground: '#FFFFFF',
    border: 'rgba(15,23,42,0.10)',
  },
  {
    id: 'emerald-editorial',
    label: 'Emerald Editorial',
    swatch: '#047857',
    background: '#F4F7F5',
    surface: '#FFFFFF',
    foreground: '#11221B',
    mutedForeground: '#4B6358',
    primary: '#047857',
    primaryForeground: '#FFFFFF',
    border: 'rgba(17,34,27,0.12)',
  },
] as const;

export const FONT_PAIRINGS: readonly FontPairingPreset[] = [
  {
    id: 'geometric-sans',
    label: 'Geometric Sans',
    shortLabel: 'Geo Sans',
    sans: "'Inter', 'Plus Jakarta Sans', system-ui, sans-serif",
    heading: "'Plus Jakarta Sans', 'Inter', system-ui, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
  },
  {
    id: 'editorial-serif',
    label: 'Editorial Serif + Sans',
    shortLabel: 'Serif + Sans',
    sans: "'Inter', system-ui, sans-serif",
    heading: "'Newsreader', 'Georgia', Cambria, serif",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
  },
  {
    id: 'mono-technical',
    label: 'Mono Technical',
    shortLabel: 'Mono Tech',
    sans: "'IBM Plex Sans', 'Inter', system-ui, sans-serif",
    heading: "'JetBrains Mono', 'IBM Plex Mono', ui-monospace, monospace",
    mono: "'JetBrains Mono', ui-monospace, SFMono-Regular, monospace",
  },
] as const;

export const RADIUS_MOODS: readonly RadiusMoodPreset[] = [
  {
    id: 'sharp',
    label: 'Sharp 0px',
    card: '0px',
    button: '0px',
    input: '0px',
  },
  {
    id: 'soft',
    label: 'Soft 8px',
    card: '8px',
    button: '6px',
    input: '6px',
  },
  {
    id: 'plush',
    label: 'Plush 16px',
    card: '16px',
    button: '12px',
    input: '10px',
  },
] as const;

export const DENSITY_PRESETS: readonly DensityPreset[] = [
  {
    id: 'compact',
    label: 'Compact',
    sectionPadding: '2.5rem',
    cardPadding: '1rem',
    gap: '0.75rem',
  },
  {
    id: 'balanced',
    label: 'Balanced',
    sectionPadding: '4rem',
    cardPadding: '1.5rem',
    gap: '1.25rem',
  },
  {
    id: 'airy',
    label: 'Airy',
    sectionPadding: '6rem',
    cardPadding: '2.25rem',
    gap: '2rem',
  },
] as const;

function resolvePalette(id: PalettePresetId): PalettePreset {
  return PALETTE_PRESETS.find((p) => p.id === id) ?? PALETTE_PRESETS[2];
}

function resolveFontPairing(id: FontPairingId): FontPairingPreset {
  return FONT_PAIRINGS.find((f) => f.id === id) ?? FONT_PAIRINGS[0];
}

function resolveRadiusMood(id: RadiusMoodId): RadiusMoodPreset {
  return RADIUS_MOODS.find((r) => r.id === id) ?? RADIUS_MOODS[1];
}

function resolveDensity(id: DensityId): DensityPreset {
  return DENSITY_PRESETS.find((d) => d.id === id) ?? DENSITY_PRESETS[1];
}

export function isDefaultThemeRemix(config: ThemeRemixConfig): boolean {
  return (
    config.palette === DEFAULT_THEME_REMIX.palette &&
    config.fontPairing === DEFAULT_THEME_REMIX.fontPairing &&
    config.radiusMood === DEFAULT_THEME_REMIX.radiusMood &&
    config.density === DEFAULT_THEME_REMIX.density
  );
}

/**
 * Compute the flat map of CSS custom properties for the chosen remix config.
 */
export function computeThemeRemixTokens(
  config: ThemeRemixConfig,
): Record<string, string> {
  const palette = resolvePalette(config.palette);
  const fonts = resolveFontPairing(config.fontPairing);
  const radius = resolveRadiusMood(config.radiusMood);
  const density = resolveDensity(config.density);

  return {
    '--background': palette.background,
    '--surface': palette.surface,
    '--foreground': palette.foreground,
    '--muted-foreground': palette.mutedForeground,
    '--primary': palette.primary,
    '--primary-foreground': palette.primaryForeground,
    '--border': palette.border,
    '--font-sans': fonts.sans,
    '--font-heading': fonts.heading,
    '--font-mono': fonts.mono,
    '--radius-card': radius.card,
    '--radius-btn': radius.button,
    '--radius-input': radius.input,
    '--space-section': density.sectionPadding,
    '--space-card': density.cardPadding,
    '--space-gap': density.gap,
  };
}

/**
 * Build a scoped live-preview CSS string that mutates `:root` variables and
 * gently cascades font/surface/radius tokens onto the host page while avoiding
 * Morph's own overlay UI (`[data-morph-ui]`, `#morph-studio-root`).
 */
export function buildThemeRemixCss(config: ThemeRemixConfig): string {
  const tokens = computeThemeRemixTokens(config);
  const entries = Object.entries(tokens)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');

  return [
    `:root {`,
    entries,
    `}`,
    `body {`,
    `  background-color: var(--background);`,
    `  color: var(--foreground);`,
    `  font-family: var(--font-sans);`,
    `}`,
    `h1, h2, h3, h4 {`,
    `  font-family: var(--font-heading);`,
    `}`,
    `main section:not([data-morph-ui]) {`,
    `  padding-block: var(--space-section);`,
    `}`,
    `main button:not([data-morph-ui]), main a[role="button"]:not([data-morph-ui]) {`,
    `  border-radius: var(--radius-btn);`,
    `}`,
    `main article:not([data-morph-ui]), main [class*="card"]:not([data-morph-ui]) {`,
    `  border-radius: var(--radius-card);`,
    `  padding: var(--space-card);`,
    `}`,
  ].join('\n');
}

/**
 * Export a single clean `tokens.css` block, Tailwind `theme.extend` snippet,
 * and concise human-readable summary for Copy / Push workflows.
 */
export function exportThemeRemixDiff(config: ThemeRemixConfig): ThemeRemixDiff {
  const palette = resolvePalette(config.palette);
  const fonts = resolveFontPairing(config.fontPairing);
  const radius = resolveRadiusMood(config.radiusMood);
  const density = resolveDensity(config.density);

  const tokens = computeThemeRemixTokens(config);
  const cssVars = Object.entries(tokens)
    .map(([name, value]) => `  ${name}: ${value};`)
    .join('\n');

  const tokensCss = [
    `/* Morph Theme & Vibe Remix · ${palette.label} / ${fonts.shortLabel} / ${radius.label} / ${density.label} */`,
    `:root {`,
    cssVars,
    `}`,
  ].join('\n');

  const tailwindExtend = JSON.stringify(
    {
      theme: {
        extend: {
          colors: {
            background: 'var(--background)',
            surface: 'var(--surface)',
            foreground: 'var(--foreground)',
            'muted-foreground': 'var(--muted-foreground)',
            primary: {
              DEFAULT: 'var(--primary)',
              foreground: 'var(--primary-foreground)',
            },
            border: 'var(--border)',
          },
          fontFamily: {
            sans: [fonts.sans],
            heading: [fonts.heading],
            mono: [fonts.mono],
          },
          borderRadius: {
            card: radius.card,
            btn: radius.button,
            input: radius.input,
          },
          spacing: {
            section: density.sectionPadding,
            card: density.cardPadding,
            'vibe-gap': density.gap,
          },
        },
      },
    },
    null,
    2,
  );

  const summary = `${palette.label} · ${fonts.shortLabel} · ${radius.label} · ${density.label}`;
  return { tokensCss, tailwindExtend, summary };
}

/**
 * Mount or remove the live `<style id="morph-theme-remix">` tag inside the host
 * document head. Passing `null` cleans up all preview overrides.
 */
export function applyThemeRemixToDocument(
  doc: Document,
  config: ThemeRemixConfig | null,
): void {
  const existing = doc.getElementById(THEME_REMIX_STYLE_ID);
  if (!config) {
    existing?.remove();
    return;
  }
  const css = buildThemeRemixCss(config);
  if (existing && existing.tagName === 'STYLE') {
    existing.textContent = css;
    return;
  }
  const styleEl = doc.createElement('style');
  styleEl.id = THEME_REMIX_STYLE_ID;
  styleEl.setAttribute('data-morph-theme-remix', 'true');
  styleEl.textContent = css;
  doc.head.appendChild(styleEl);
}
