import type {
  DesignToken,
  FiberNodeInfo,
  KeyframeStop,
  LayoutProposal,
  VisualAuditIssue,
  VisualScanSnapshot,
} from '../types/editor';
import { getContrastRatio } from './contrast';
import { extractComputedTailwind } from './tailwindMapper';

export interface IdeatedLayoutConcept extends LayoutProposal {
  diagramKind: 'bento' | 'editorial' | 'compact';
  keyImprovements: string[];
}

export interface MotionChoreographyItem {
  id: string;
  vreId: string;
  componentName: string;
  roleLabel: string;
  trigger: 'onMount' | 'inView' | 'onHover';
  durationMs: number;
  easing: string;
  rationale: string;
  keyframes: KeyframeStop[];
  framerHint: string;
  cssHint: string;
}

export interface ThemeRemixOption {
  id: string;
  name: string;
  summary: string;
  swatches: [string, string, string, string];
  globalCss: string;
  buildPatches: (snapshot: VisualScanSnapshot) => Array<{ vreId: string; styles: Record<string, string> }>;
}

export interface VisionFilterOption {
  id: 'none' | 'grayscale' | 'protanopia' | 'deuteranopia' | 'tritanopia';
  label: string;
  detail: string;
  bodyFilterCss: string;
}

// Machado et al. (2009) physiologically derived LMS color vision deficiency matrices
export const CVD_SVG_MATRICES: Record<'protanopia' | 'deuteranopia' | 'tritanopia', string> = {
  protanopia:
    '0.152286 1.052583 -0.204868 0 0 0.114503 0.786281 0.099216 0 0 -0.003882 -0.048116 1.051998 0 0 0 0 0 1 0',
  deuteranopia:
    '0.367322 0.860646 -0.227968 0 0 0.280085 0.672501 0.047413 0 0 -0.011820 0.042940 0.968881 0 0 0 0 0 1 0',
  tritanopia:
    '1.255528 -0.076749 -0.178779 0 0 -0.078411 0.930809 0.147602 0 0 0.004733 0.691367 0.303900 0 0 0 0 0 1 0',
};

export const VISION_FILTERS: VisionFilterOption[] = [
  { id: 'none', label: 'Normal Vision', detail: 'Full spectrum', bodyFilterCss: '' },
  {
    id: 'grayscale',
    label: 'Achromatopsia',
    detail: 'Luminance grayscale',
    bodyFilterCss: 'body { filter: grayscale(100%) !important; }',
  },
  {
    id: 'deuteranopia',
    label: 'Deuteranopia',
    detail: 'Clinical M-cone matrix',
    bodyFilterCss: 'body { filter: url(#morph-cvd-deuteranopia) !important; }',
  },
  {
    id: 'protanopia',
    label: 'Protanopia',
    detail: 'Clinical L-cone matrix',
    bodyFilterCss: 'body { filter: url(#morph-cvd-protanopia) !important; }',
  },
  {
    id: 'tritanopia',
    label: 'Tritanopia',
    detail: 'Clinical S-cone matrix',
    bodyFilterCss: 'body { filter: url(#morph-cvd-tritanopia) !important; }',
  },
];

export interface GrabbedComponentSpec {
  componentName: string;
  sourceLabel: string;
  dimensions: string;
  tailwindClasses: string;
  contrastLabel: string;
  vibeCss: Record<string, string>;
  jsxSnippet: string;
  htmlSnippet: string;
  cssSnippet: string;
  aiPrompt: string;
}

export function hexToHslString(hex: string): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h /= 6;
  }
  return `hsl(${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%)`;
}

export function synthesizeCssVariables(
  snapshot: VisualScanSnapshot,
  tokens: DesignToken[] = []
): string {
  const lines: string[] = [':root {'];
  snapshot.palette.forEach((sw) => {
    const slug = sw.role.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    lines.push(`  --color-${slug}: ${sw.hex};`);
  });
  if (snapshot.typography[0]) {
    lines.push(`  --font-display: "${snapshot.typography[0].fontFamily}", system-ui, sans-serif;`);
  }
  const bodyFont = snapshot.typography.find((t) => t.role.includes('Body'));
  if (bodyFont) {
    lines.push(`  --font-body: "${bodyFont.fontFamily}", system-ui, sans-serif;`);
  }
  if (snapshot.radiiScale[0]) {
    lines.push(`  --radius-base: ${snapshot.radiiScale[0]};`);
  }
  if (tokens.length > 0) {
    lines.push('');
    lines.push('  /* Page Native Tokens */');
    tokens.slice(0, 10).forEach((t) => {
      lines.push(`  ${t.name}: ${t.value};`);
    });
  }
  lines.push('}');
  return lines.join('\n');
}

export function synthesizeDesignMd(
  snapshot: VisualScanSnapshot,
  tokens: DesignToken[] = []
): string {
  const paletteLines =
    snapshot.palette.length > 0
      ? snapshot.palette
          .map((sw) => `- **${sw.role}**: \`${sw.hex}\` (\`${sw.rgb}\`, ${sw.usageCount} occurrences)`)
          .join('\n')
      : '- No distinct opaque color fills detected.';

  const typeLines =
    snapshot.typography.length > 0
      ? snapshot.typography
          .map(
            (t) =>
              `- **${t.role}**: \`${t.fontFamily}\` · \`${t.fontSize}\` / \`${t.lineHeight}\` · weight \`${t.fontWeight}\``
          )
          .join('\n')
      : '- Body scale unavailable';

  const spacingLine =
    snapshot.spacingScale.length > 0 ? snapshot.spacingScale.map((s) => `\`${s}\``).join(' · ') : '`8px · 16px · 24px`';

  const radiiLine =
    snapshot.radiiScale.length > 0 ? snapshot.radiiScale.map((r) => `\`${r}\``).join(' · ') : '`8px · 12px`';

  const componentNames = Array.from(new Set(snapshot.regions.map((r) => `<${r.componentName} />`)));

  const uniqueSvgCount = snapshot.extractedAssets
    ? snapshot.extractedAssets.filter((a) => a.kind === 'svg').length
    : snapshot.assets?.svgCount ?? 0;
  const svgSummary =
    snapshot.assets && uniqueSvgCount < snapshot.assets.svgCount
      ? `${uniqueSvgCount} unique (${snapshot.assets.svgCount} total)`
      : String(snapshot.assets?.svgCount ?? 0);

  const assetLine = snapshot.assets
    ? `\n## Fonts & Media Inventory\n- **Stack Detected**: \`${snapshot.frameworkHint || 'HTML / CSS'}\`\n- **Loaded Fonts**: ${
        snapshot.assets.fonts.length > 0 ? snapshot.assets.fonts.map((f) => `\`${f}\``).join(', ') : '`system-ui`'
      }\n- **Inline SVGs**: \`${svgSummary}\` · **Images**: \`${snapshot.assets.imgCount}\`\n`
    : '';

  const tokenSection =
    tokens.length > 0
      ? `\n## Harvested CSS Custom Properties\n${tokens
          .slice(0, 16)
          .map((t) => `- \`${t.name}\`: \`${t.value}\` (${t.category})`)
          .join('\n')}\n`
      : '';

  return [
    `# DESIGN.md — ${snapshot.title || snapshot.url}`,
    '',
    `> Extracted live from \`${snapshot.url}\` (${snapshot.frameworkHint || 'Web'}) at \`${snapshot.viewport.width}×${snapshot.viewport.height}\``,
    '',
    '## Color Palette',
    paletteLines,
    '',
    '## Typography System',
    `- **Heading-to-Body Ratio**: \`${snapshot.h1BodyRatio}×\` (${snapshot.h1BodyRatio >= 2 ? 'Strong editorial contrast' : 'Recommend >= 2.0× scale separation'})`,
    typeLines,
    '',
    '## Spacing & Radius Cadence',
    `- **Spacing Scale**: ${spacingLine}`,
    `- **Border Radii**: ${radiiLine}`,
    assetLine.trimEnd(),
    '',
    '## Detected UI Landmarks',
    componentNames.length > 0 ? componentNames.map((n) => `- \`${n}\``).join('\n') : '- Root DOM sections',
    tokenSection.trimEnd(),
    '',
    '## Visual Guardrails',
    `- Contrast checks passing WCAG AA: \`${snapshot.contrastPassCount}/${snapshot.contrastTotalCount}\``,
    `- Horizontal overflow culprits: \`${snapshot.overflowCount}\``,
    '- Maintain 1px hairline borders, tabular numerals on metrics, and single primary accent per section.',
  ]
    .filter((line) => line !== undefined && line !== '')
    .join('\n');
}

export function buildGrabbedComponentSpec(
  node: FiberNodeInfo,
  snapToScale = true
): GrabbedComponentSpec {
  const b = node.computedBox;
  const tw = extractComputedTailwind(b, snapToScale) || 'block';
  const effectiveBg =
    typeof node.propsSnapshot.__effectiveBg === 'string' && b.backgroundColor === 'rgba(0, 0, 0, 0)'
      ? node.propsSnapshot.__effectiveBg
      : b.backgroundColor;
  const contrast = getContrastRatio(b.color, effectiveBg);
  const contrastLabel = contrast ? `${contrast.ratio}:1 (${contrast.label})` : 'Layered bg';
  const sourceLabel = node.sourceLocation
    ? `${node.sourceLocation.fileName.split('/').slice(-2).join('/')}:${node.sourceLocation.lineNumber}`
    : node.fallbackSelector;

  const vibeCss: Record<string, string> = {
    display: b.display,
    backgroundColor: b.backgroundColor,
    color: b.color,
    borderRadius: b.borderRadius,
    border: `${b.borderWidth} solid ${b.borderColor}`,
    boxShadow: b.boxShadow,
    padding: `${b.padding.top} ${b.padding.right} ${b.padding.bottom} ${b.padding.left}`,
    fontSize: b.fontSize,
    fontWeight: b.fontWeight,
  };

  const propEntries = Object.entries(node.propsSnapshot)
    .filter(([k]) => !k.startsWith('__'))
    .slice(0, 4)
    .map(([k, v]) => `${k}={${JSON.stringify(v)}}`)
    .join(' ');

  const textBody = node.textContent ? node.textContent : `/* ${node.componentName} content */`;
  const jsxSnippet = `<${node.componentName}${propEntries ? ` ${propEntries}` : ''}\n  className="${tw}"\n>\n  ${textBody}\n</${node.componentName}>`;

  const htmlSnippet =
    typeof node.propsSnapshot.__cleanHtml === 'string'
      ? node.propsSnapshot.__cleanHtml
      : `<div class="${tw}">\n  ${textBody}\n</div>`;

  const cssClassSlug = node.componentName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const cssSnippet = [
    `.${cssClassSlug} {`,
    `  display: ${b.display};`,
    b.display.includes('flex') ? `  flex-direction: ${b.flexDirection};` : null,
    b.gap !== '0px' ? `  gap: ${b.gap};` : null,
    `  padding: ${b.padding.top} ${b.padding.right} ${b.padding.bottom} ${b.padding.left};`,
    `  background-color: ${b.backgroundColor};`,
    `  color: ${b.color};`,
    `  border: ${b.borderWidth} solid ${b.borderColor};`,
    `  border-radius: ${b.borderRadius};`,
    `  font-size: ${b.fontSize};`,
    `  font-weight: ${b.fontWeight};`,
    `  line-height: ${b.lineHeight};`,
    `}`,
  ]
    .filter(Boolean)
    .join('\n');

  const aiPrompt = [
    `Recreate the \`<${node.componentName} />\` UI component (${Math.round(b.rect.width)}×${Math.round(b.rect.height)}px):`,
    `- Source / Selector: ${sourceLabel}`,
    `- Tailwind classes: \`${tw}\``,
    `- Surface & Ink: background \`${effectiveBg}\`, text \`${b.color}\` (${contrastLabel})`,
    `- Geometry: padding \`${b.padding.top} ${b.padding.right}\`, radius \`${b.borderRadius}\`, font \`${b.fontSize}\` (${b.fontWeight})`,
    node.textContent ? `- Copy: "${node.textContent}"` : null,
  ]
    .filter(Boolean)
    .join('\n');

  return {
    componentName: node.componentName,
    sourceLabel,
    dimensions: `${Math.round(b.rect.width)} × ${Math.round(b.rect.height)} px`,
    tailwindClasses: tw,
    contrastLabel,
    vibeCss,
    jsxSnippet,
    htmlSnippet,
    cssSnippet,
    aiPrompt,
  };
}

export function isLightColorHex(hex?: string): boolean {
  if (!hex || !hex.startsWith('#')) return false;
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.45;
}

export function compileLiveOverridesCss(
  overrides: Array<{ vreId: string; styles: Record<string, string> }>,
  globalCss = ''
): string {
  const merged = new Map<string, Record<string, string>>();
  for (const rule of overrides) {
    const existing = merged.get(rule.vreId) ?? {};
    merged.set(rule.vreId, { ...existing, ...rule.styles });
  }

  const blocks: string[] = [];
  for (const [vreId, styles] of merged.entries()) {
    const entries = Object.entries(styles).filter(([, v]) => v !== '');
    if (entries.length === 0) continue;
    const decls = entries
      .map(([prop, val]) => `  ${prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${val};`)
      .join('\n');
    blocks.push(`[data-vre-id="${vreId}"] {\n${decls}\n}`);
  }

  if (globalCss.trim()) {
    blocks.push(`/* Global Remix Rules */\n${globalCss.trim()}`);
  }
  return blocks.join('\n\n');
}

export function buildLayoutCssPatch(concept: IdeatedLayoutConcept): string {
  const css = compileLiveOverridesCss(concept.livePreviewPatches);
  if (!css) return `/* ${concept.title} */\n/* ${concept.codeIntent} */`;
  return `/* ${concept.title} — ${concept.impactTags.join(', ')} */\n${css}`;
}

export function generateIdeatedLayouts(snapshot: VisualScanSnapshot): IdeatedLayoutConcept[] {
  const heroes = snapshot.regions.filter((r) => r.role === 'hero');
  const cards = snapshot.regions.filter((r) => r.role === 'card' || r.role === 'metric');
  const ctas = snapshot.regions.filter((r) => r.role === 'cta');
  const sections = snapshot.regions.filter((r) => r.role === 'section');
  const isLightCanvas = isLightColorHex(snapshot.palette[0]?.hex);

  const bentoPatches: Array<{ vreId: string; styles: Record<string, string> }> = [];
  if (cards[0]) {
    bentoPatches.push({
      vreId: cards[0].vreId,
      styles: isLightCanvas
        ? {
            borderColor: '#2563eb',
            backgroundColor: 'rgba(239, 246, 255, 0.92)',
            boxShadow: '0 8px 24px -8px rgba(37, 99, 235, 0.16)',
            borderRadius: '14px',
            padding: '24px',
          }
        : {
            borderColor: '#3b82f6',
            backgroundColor: 'rgba(30, 58, 138, 0.22)',
            borderRadius: '14px',
            padding: '24px',
          },
    });
  }
  cards.slice(1, 5).forEach((c) => {
    bentoPatches.push({
      vreId: c.vreId,
      styles: {
        borderRadius: '14px',
        padding: '20px',
        borderWidth: '1px',
      },
    });
  });

  const compactPatches: Array<{ vreId: string; styles: Record<string, string> }> = [];
  heroes.slice(0, 1).forEach((h) => {
    compactPatches.push({
      vreId: h.vreId,
      styles: {
        padding: '20px 24px',
      },
    });
  });
  sections.slice(0, 3).forEach((s) => {
    compactPatches.push({
      vreId: s.vreId,
      styles: {
        gap: '16px',
      },
    });
  });

  const editorialPatches: Array<{ vreId: string; styles: Record<string, string> }> = [];
  cards.slice(0, 6).forEach((c) => {
    editorialPatches.push({
      vreId: c.vreId,
      styles: {
        borderRadius: '8px',
        boxShadow: 'none',
        borderColor: isLightCanvas ? 'rgba(15, 23, 42, 0.14)' : 'rgba(148, 163, 184, 0.24)',
        padding: '22px',
      },
    });
  });
  if (ctas[0]) {
    editorialPatches.push({
      vreId: ctas[0].vreId,
      styles: {
        borderRadius: '8px',
        letterSpacing: '-0.01em',
      },
    });
  }

  return [
    {
      id: 'layout-bento-spotlight',
      title: 'Spotlight Bento Elevation',
      rationale:
        'Promotes the lead telemetry/tier card with subtle Cobalt accent framing while harmonizing secondary card radii to 14px.',
      diagramKind: 'bento',
      keyImprovements: ['Unified 14px corner cadence', 'Lead card contrast anchor', '20px/24px inner padding'],
      impactTags: ['Hierarchy', 'Card Rhythm'],
      livePreviewPatches: bentoPatches,
      codeIntent:
        'Promote the primary card with a crisp 1px Cobalt border highlight and unify secondary card radii to rounded-[14px].',
    },
    {
      id: 'layout-editorial-swiss',
      title: 'Editorial Hairline Discipline',
      rationale:
        'Flattens decorative glow, tightens corners to restrained 8px Swiss geometry, and sharpens 1px neutral structural dividers.',
      diagramKind: 'editorial',
      keyImprovements: ['Crisp 8px technical radius', 'Zero shadow noise', 'Balanced structural hairline borders'],
      impactTags: ['Anti-Slop', 'Swiss Grid'],
      livePreviewPatches: editorialPatches,
      codeIntent:
        'Apply Swiss editorial hairline geometry: rounded-lg (8px), shadow-none, crisp 1px slate borders.',
    },
    {
      id: 'layout-fold-compress',
      title: 'Above-the-Fold Compression',
      rationale:
        'Tightens hero padding and vertical section rhythm so metrics and layout cards move higher into the initial viewport.',
      diagramKind: 'compact',
      keyImprovements: ['Higher above-the-fold density', '20px compact hero padding', 'Reduced vertical scroll fatigue'],
      impactTags: ['Viewport Fit', 'Density'],
      livePreviewPatches: compactPatches,
      codeIntent:
        'Compress hero container padding to py-5 px-6 and tighten section spacing so telemetry and primary cards stay above the fold.',
    },
  ];
}

export function generateMotionChoreography(snapshot: VisualScanSnapshot): MotionChoreographyItem[] {
  const hero = snapshot.regions.find((r) => r.role === 'hero') ?? snapshot.regions[0];
  const metric = snapshot.regions.find((r) => r.role === 'metric');
  const card = snapshot.regions.find((r) => r.role === 'card' || r.role === 'section');
  const cta = snapshot.regions.find((r) => r.role === 'cta');

  const items: MotionChoreographyItem[] = [];

  if (hero) {
    items.push({
      id: 'motion-hero',
      vreId: hero.vreId,
      componentName: hero.componentName,
      roleLabel: 'Hero Entrance',
      trigger: 'onMount',
      durationMs: 360,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      rationale: 'Soft 12px upward settle without layout shift so display headlines anchor cleanly.',
      keyframes: [
        { offset: 0, translateX: 0, translateY: 12, scale: 0.99, rotate: 0, opacity: 0.15 },
        { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1 },
      ],
      framerHint: 'initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.36, ease: [0.16, 1, 0.3, 1] }}',
      cssHint: '@keyframes heroEnter { from { opacity: .15; transform: translateY(12px) scale(.99); } to { opacity: 1; transform: none; } }\n.hero { animation: heroEnter 360ms cubic-bezier(0.16,1,0.3,1) both; }',
    });
  }

  if (metric) {
    items.push({
      id: 'motion-metric',
      vreId: metric.vreId,
      componentName: metric.componentName,
      roleLabel: 'Telemetry Pulse',
      trigger: 'inView',
      durationMs: 280,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      rationale: 'Staggered subtle reveal as telemetry enters view.',
      keyframes: [
        { offset: 0, translateX: 0, translateY: 8, scale: 0.97, rotate: 0, opacity: 0.3 },
        { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1 },
      ],
      framerHint: 'whileInView={{ opacity: 1, y: 0, scale: 1 }} viewport={{ once: true }} transition={{ duration: 0.28 }}',
      cssHint: '@keyframes metricReveal { from { opacity: .3; transform: translateY(8px) scale(.97); } to { opacity: 1; transform: none; } }',
    });
  }

  if (card && card.vreId !== hero?.vreId) {
    items.push({
      id: 'motion-card',
      vreId: card.vreId,
      componentName: card.componentName,
      roleLabel: 'Card Tactile Lift',
      trigger: 'onHover',
      durationMs: 220,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      rationale: 'Micro 4px vertical lift confirms interactivity under pointer hover.',
      keyframes: [
        { offset: 0, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1 },
        { offset: 0.5, translateX: 0, translateY: -5, scale: 1.01, rotate: 0, opacity: 1 },
        { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1 },
      ],
      framerHint: 'whileHover={{ y: -4, scale: 1.01 }} transition={{ type: "spring", stiffness: 360, damping: 28 }}',
      cssHint: '.card { transition: transform 220ms cubic-bezier(0.16,1,0.3,1); }\n.card:hover { transform: translateY(-4px) scale(1.01); }',
    });
  }

  if (cta) {
    items.push({
      id: 'motion-cta',
      vreId: cta.vreId,
      componentName: cta.componentName,
      roleLabel: 'Primary CTA Feedback',
      trigger: 'onHover',
      durationMs: 180,
      easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      rationale: 'Subtle tactile scale settle (<200ms) for immediate click readiness.',
      keyframes: [
        { offset: 0, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1 },
        { offset: 0.5, translateX: 0, translateY: -2, scale: 1.02, rotate: 0, opacity: 1 },
        { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1 },
      ],
      framerHint: 'whileHover={{ y: -1, scale: 1.02 }} whileTap={{ scale: 0.98 }} transition={{ duration: 0.16 }}',
      cssHint: '.cta { transition: transform 160ms ease-out; }\n.cta:hover { transform: translateY(-1px) scale(1.02); }',
    });
  }

  return items;
}

export const THEME_REMIX_OPTIONS: ThemeRemixOption[] = [
  {
    id: 'remix-original',
    name: 'Original Site Palette',
    summary: 'Restore the active website’s native colors and surface hierarchy.',
    swatches: ['#0e0f12', '#18181b', '#2563eb', '#f4f4f5'],
    globalCss: '',
    buildPatches: () => [],
  },
  {
    id: 'remix-warm-paper',
    name: 'Warm Editorial Paper',
    summary: 'Archival off-white canvas & cards with deep graphite ink on any website.',
    swatches: ['#faf9f6', '#ffffff', '#1d4ed8', '#18181b'],
    globalCss: `
      html, body, body > div { background-color: #faf9f6 !important; color: #18181b !important; }
      header, nav, main, section, article { background-color: #ffffff !important; border-color: #dcd9d0 !important; color: #18181b !important; }
      h1, h2, h3, h4, p, li, label { color: #18181b !important; }
      a:not([class*="bg-"]), span:not(button span):not([role="button"] span):not(a[class*="bg-"] span) { color: #18181b !important; }
      code, pre, kbd { background-color: #f0ede4 !important; color: #18181b !important; border-color: #dcd9d0 !important; }
      button, [role="button"] { background-color: #18181b !important; color: #faf9f6 !important; border-color: #18181b !important; }
      button *, [role="button"] * { color: #faf9f6 !important; }
    `,
    buildPatches: (snapshot) => {
      const patches: Array<{ vreId: string; styles: Record<string, string> }> = [];
      snapshot.regions.forEach((r) => {
        if (r.role === 'hero' || r.role === 'card' || r.role === 'metric') {
          patches.push({
            vreId: r.vreId,
            styles: {
              backgroundColor: '#ffffff',
              color: '#18181b',
              borderColor: '#dcd9d0',
            },
          });
        } else if (r.role === 'cta') {
          patches.push({
            vreId: r.vreId,
            styles: {
              backgroundColor: '#18181b',
              color: '#faf9f6',
              borderColor: '#18181b',
            },
          });
        }
      });
      return patches;
    },
  },
  {
    id: 'remix-emerald-lab',
    name: 'Midnight Emerald Lab',
    summary: 'Instrument slate containers accented by high-contrast signal emerald.',
    swatches: ['#0b1114', '#121b20', '#059669', '#ecfdf5'],
    globalCss: `
      html, body, body > div { background-color: #0b1114 !important; color: #ecfdf5 !important; }
      header, nav { background-color: rgba(11, 17, 20, 0.94) !important; border-color: #1f333c !important; }
      main, section, article { border-color: #1f333c !important; }
      h1, h2, h3, strong { color: #ecfdf5 !important; }
      p, li, span { color: #cbd5e1 !important; }
    `,
    buildPatches: (snapshot) => {
      const patches: Array<{ vreId: string; styles: Record<string, string> }> = [];
      snapshot.regions.forEach((r) => {
        if (r.role === 'hero' || r.role === 'card' || r.role === 'metric') {
          patches.push({
            vreId: r.vreId,
            styles: {
              backgroundColor: '#121b20',
              borderColor: '#1f333c',
              color: '#ecfdf5',
            },
          });
        } else if (r.role === 'cta') {
          patches.push({
            vreId: r.vreId,
            styles: {
              backgroundColor: '#059669',
              color: '#ffffff',
            },
          });
        }
      });
      return patches;
    },
  },
];

export function buildAuditMarkdown(snapshot: VisualScanSnapshot): string {
  const header = [
    `# Morph Visual Page Audit — ${snapshot.url}`,
    `- Stack: ${snapshot.frameworkHint || 'HTML / CSS'}`,
    `- Viewport: ${snapshot.viewport.width}×${snapshot.viewport.height}`,
    `- Contrast AA Pass: ${snapshot.contrastPassCount}/${snapshot.contrastTotalCount}`,
    `- H1 / Body Scale: ${snapshot.h1BodyRatio}×`,
    `- Horizontal Overflows: ${snapshot.overflowCount}`,
    '',
    '## Findings',
  ];

  if (snapshot.auditIssues.length === 0) {
    header.push('- No contrast, overflow, or tap-target issues detected.');
    return header.join('\n');
  }

  const lines = snapshot.auditIssues.map(
    (issue: VisualAuditIssue, idx: number) =>
      `${idx + 1}. **[${issue.severity.toUpperCase()} · ${issue.category}]** ${issue.title}${
        issue.componentName ? ` (\`<${issue.componentName} />\`)` : ''
      } — ${issue.detail}`
  );

  return [...header, ...lines].join('\n');
}
