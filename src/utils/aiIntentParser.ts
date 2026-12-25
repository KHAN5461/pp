import type { ComputedBox, FiberNodeInfo } from '../types/editor';

export type IntentConfidence = 'high' | 'medium' | 'none';

export interface ParsedDesignIntent {
  cssOverrides: Record<string, string>;
  tailwindClasses: string[];
  summary: string;
  confidence: IntentConfidence;
}

export interface StyleVariantCandidate {
  id: string;
  label: string;
  summary: string;
  cssOverrides: Record<string, string>;
  tailwindClasses: string[];
}

const SPACING_SCALE_PX = [0, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64] as const;
const FONT_SCALE_PX = [12, 14, 16, 18, 20, 24, 30, 36, 48] as const;
const RADIUS_SCALE_PX = [0, 4, 8, 12, 16, 24, 9999] as const;

const PX_TO_TW_SPACE: Record<number, string> = {
  0: '0',
  4: '1',
  8: '2',
  12: '3',
  16: '4',
  20: '5',
  24: '6',
  32: '8',
  40: '10',
  48: '12',
  64: '16',
};

const PX_TO_TW_FONT: Record<number, string> = {
  12: 'text-xs',
  14: 'text-sm',
  16: 'text-base',
  18: 'text-lg',
  20: 'text-xl',
  24: 'text-2xl',
  30: 'text-3xl',
  36: 'text-4xl',
  48: 'text-5xl',
};

const PX_TO_TW_RADIUS: Record<number, string> = {
  0: 'rounded-none',
  4: 'rounded',
  8: 'rounded-lg',
  12: 'rounded-xl',
  16: 'rounded-2xl',
  24: 'rounded-3xl',
  9999: 'rounded-full',
};

function parsePx(raw: string | undefined, fallback = 0): number {
  if (!raw) return fallback;
  const match = raw.match(/-?\d+(?:\.\d+)?/);
  if (!match) return fallback;
  const val = Number(match[0]);
  return Number.isFinite(val) ? Math.max(0, val) : fallback;
}

function stepScale(currentPx: number, scale: readonly number[], delta: 1 | -1): number {
  let nearestIdx = 0;
  let bestDist = Infinity;
  for (let i = 0; i < scale.length; i++) {
    const dist = Math.abs(scale[i] - currentPx);
    if (dist < bestDist) {
      bestDist = dist;
      nearestIdx = i;
    }
  }
  const targetIdx = Math.max(0, Math.min(scale.length - 1, nearestIdx + delta));
  return scale[targetIdx];
}

function getAveragePaddingPx(box?: ComputedBox): number {
  if (!box) return 12;
  const vals = [
    parsePx(box.padding.top),
    parsePx(box.padding.right),
    parsePx(box.padding.bottom),
    parsePx(box.padding.left),
  ];
  return vals.reduce((a, b) => a + b, 0) / vals.length;
}

function pushUnique(list: string[], value: string): void {
  if (!list.includes(value)) list.push(value);
}

/**
 * Pure, deterministic natural-language intent parser that converts common UI
 * requests into live CSS overrides and idiomatic Tailwind classes.
 * Relative phrases ("more padding", "bigger text") scale from `currentNode.computedBox`.
 */
export function parseDesignIntentToCss(
  prompt: string,
  currentNode?: FiberNodeInfo | null
): ParsedDesignIntent {
  const raw = (prompt || '').trim();
  const q = raw.toLowerCase();
  if (!q) {
    return { cssOverrides: {}, tailwindClasses: [], summary: '', confidence: 'none' };
  }

  const box = currentNode?.computedBox;
  const css: Record<string, string> = {};
  const tw: string[] = [];
  const actions: string[] = [];
  let explicitMatches = 0;
  let heuristicMatches = 0;

  // --- 1. SPACING (padding & gap) ---
  const explicitPadMatch = q.match(/(?:padding|pad|p)\s*(?:to|=|:)?\s*(\d{1,3})\s*(?:px)?\b/);
  if (explicitPadMatch) {
    const px = Math.min(128, Math.max(0, Number(explicitPadMatch[1])));
    css.padding = `${px}px`;
    const tok = PX_TO_TW_SPACE[px];
    pushUnique(tw, tok !== undefined ? `p-${tok}` : `p-[${px}px]`);
    actions.push(`padding → ${px}px`);
    explicitMatches += 1;
  } else if (/\b(?:more|bigger|larger|increase|add|extra)\s+padding\b|\bpad(?:ded)?\s+(?:more|up)\b|\blooser\s+spacing\b|\bmore\s+breathing\s+room\b/.test(q)) {
    const nextPx = stepScale(getAveragePaddingPx(box), SPACING_SCALE_PX, 1);
    css.padding = `${nextPx}px`;
    pushUnique(tw, `p-${PX_TO_TW_SPACE[nextPx] ?? `[${nextPx}px]`}`);
    actions.push(`padding → ${nextPx}px`);
    explicitMatches += 1;
  } else if (/\b(?:less|smaller|reduce|decrease|tighter)\s+padding\b|\btighter\s+spacing\b|\bmore\s+compact\b|\bcompact\b/.test(q)) {
    const curPad = getAveragePaddingPx(box);
    const nextPx = stepScale(curPad, SPACING_SCALE_PX, -1);
    css.padding = `${nextPx}px`;
    pushUnique(tw, `p-${PX_TO_TW_SPACE[nextPx] ?? `[${nextPx}px]`}`);
    actions.push(`padding → ${nextPx}px`);
    explicitMatches += 1;
  }

  const explicitGapMatch = q.match(/\bgap\s*(?:to|=|:)?\s*(\d{1,3})\s*(?:px)?\b/);
  if (explicitGapMatch) {
    const px = Math.min(96, Math.max(0, Number(explicitGapMatch[1])));
    css.gap = `${px}px`;
    const tok = PX_TO_TW_SPACE[px];
    pushUnique(tw, tok !== undefined ? `gap-${tok}` : `gap-[${px}px]`);
    actions.push(`gap → ${px}px`);
    explicitMatches += 1;
  } else if (/\b(?:bigger|larger|more|wider|increase)\s+gap\b|\blooser\s+spacing\b/.test(q)) {
    const curGap = parsePx(box?.gap, 8);
    const nextPx = stepScale(curGap, SPACING_SCALE_PX, 1);
    css.gap = `${nextPx}px`;
    pushUnique(tw, `gap-${PX_TO_TW_SPACE[nextPx] ?? `[${nextPx}px]`}`);
    actions.push(`gap → ${nextPx}px`);
    explicitMatches += 1;
  } else if (/\b(?:smaller|less|tighter|reduce)\s+gap\b|\btighter\s+spacing\b/.test(q)) {
    const curGap = parsePx(box?.gap, 16);
    const nextPx = stepScale(curGap, SPACING_SCALE_PX, -1);
    css.gap = `${nextPx}px`;
    pushUnique(tw, `gap-${PX_TO_TW_SPACE[nextPx] ?? `[${nextPx}px]`}`);
    actions.push(`gap → ${nextPx}px`);
    explicitMatches += 1;
  }

  // --- 2. RADIUS & SHAPE ---
  if (/\bpill(?:\s*shape|\s*button|\s*corners?)?\b|\bfully\s+rounded\b/.test(q)) {
    css.borderRadius = '9999px';
    pushUnique(tw, 'rounded-full');
    actions.push('pill shape');
    explicitMatches += 1;
  } else if (/\bsharp(?:\s+corners?|\s+edges?)?\b|\bsquare(?:\s+corners?)?\b|\bno\s+radius\b|\bunrounded\b/.test(q)) {
    css.borderRadius = '0px';
    pushUnique(tw, 'rounded-none');
    actions.push('sharp corners');
    explicitMatches += 1;
  } else if (/\b(?:more\s+rounded|rounder|rounded|soft\s+corners?)\b/.test(q)) {
    const curR = parsePx(box?.borderRadius, 8);
    const nextR = /\brounder|more\s+rounded\b/.test(q)
      ? Math.min(24, stepScale(curR, RADIUS_SCALE_PX, 1))
      : Math.max(12, curR);
    css.borderRadius = `${nextR}px`;
    pushUnique(tw, PX_TO_TW_RADIUS[nextR] ?? `rounded-[${nextR}px]`);
    actions.push(`radius → ${nextR}px`);
    explicitMatches += 1;
  }

  // --- 3. SURFACE & ELEVATION ---
  if (/\bglass(?:morphism|y)?\b|\bfrosted\b/.test(q)) {
    css.backgroundColor = 'rgba(255, 255, 255, 0.12)';
    css.backdropFilter = 'blur(16px)';
    css.borderWidth = '1px';
    css.borderStyle = 'solid';
    css.borderColor = 'rgba(255, 255, 255, 0.22)';
    pushUnique(tw, 'bg-white/12');
    pushUnique(tw, 'backdrop-blur-lg');
    pushUnique(tw, 'border');
    pushUnique(tw, 'border-white/20');
    actions.push('glass surface');
    explicitMatches += 1;
  }

  if (/\bdark\s+card\b|\bdark\s+surface\b|\bdarker\s+card\b/.test(q)) {
    css.backgroundColor = '#14161b';
    css.color = '#f4f4f5';
    css.borderWidth = '1px';
    css.borderStyle = 'solid';
    css.borderColor = 'rgba(255, 255, 255, 0.1)';
    pushUnique(tw, 'bg-[#14161b]');
    pushUnique(tw, 'text-zinc-100');
    pushUnique(tw, 'border');
    pushUnique(tw, 'border-white/10');
    actions.push('dark card surface');
    explicitMatches += 1;
  } else if (/\bclean\s+white\b|\bwhite\s+card\b|\blight\s+surface\b/.test(q)) {
    css.backgroundColor = '#ffffff';
    css.color = '#18181b';
    css.borderWidth = '1px';
    css.borderStyle = 'solid';
    css.borderColor = '#e4e4e7';
    pushUnique(tw, 'bg-white');
    pushUnique(tw, 'text-zinc-900');
    pushUnique(tw, 'border');
    pushUnique(tw, 'border-zinc-200');
    actions.push('clean white surface');
    explicitMatches += 1;
  }

  if (/\bstrong\s+shadow\b|\bbig(?:ger)?\s+shadow\b|\bdeep\s+shadow\b|\bheavy\s+shadow\b|\bmore\s+elevation\b/.test(q)) {
    css.boxShadow = '0 20px 44px -12px rgba(0, 0, 0, 0.36)';
    pushUnique(tw, 'shadow-2xl');
    actions.push('strong shadow');
    explicitMatches += 1;
  } else if (/\bsoft\s+shadow\b|\bsubtle\s+shadow\b|\blight\s+shadow\b|\bshadow\b/.test(q)) {
    css.boxShadow = '0 8px 24px -6px rgba(0, 0, 0, 0.16)';
    pushUnique(tw, 'shadow-md');
    actions.push('soft shadow');
    explicitMatches += 1;
  }

  if (/\bsubtle\s+border\b|\bthin\s+border\b|\badd\s+border\b|\bhairline\s+border\b/.test(q)) {
    css.borderWidth = '1px';
    css.borderStyle = 'solid';
    css.borderColor = 'rgba(148, 163, 184, 0.28)';
    pushUnique(tw, 'border');
    pushUnique(tw, 'border-slate-400/30');
    actions.push('subtle border');
    explicitMatches += 1;
  }

  // --- 4. TYPOGRAPHY ---
  if (/\b(?:bigger|larger|increase)\s+(?:text|font|type)\b|\blarger\b|\bbigger\s+heading\b/.test(q)) {
    const nextFont = stepScale(parsePx(box?.fontSize, 16), FONT_SCALE_PX, 1);
    css.fontSize = `${nextFont}px`;
    pushUnique(tw, PX_TO_TW_FONT[nextFont] ?? `text-[${nextFont}px]`);
    actions.push(`font → ${nextFont}px`);
    explicitMatches += 1;
  } else if (/\b(?:smaller|reduce|decrease)\s+(?:text|font|type)\b|\bsmaller\b/.test(q)) {
    const nextFont = stepScale(parsePx(box?.fontSize, 16), FONT_SCALE_PX, -1);
    css.fontSize = `${nextFont}px`;
    pushUnique(tw, PX_TO_TW_FONT[nextFont] ?? `text-[${nextFont}px]`);
    actions.push(`font → ${nextFont}px`);
    explicitMatches += 1;
  }

  if (/\bbolder\b|\bbold\b|\bheavier\s+weight\b/.test(q)) {
    const curW = parseInt(box?.fontWeight || '400', 10) || 400;
    const nextW = curW >= 600 ? 700 : 600;
    css.fontWeight = String(nextW);
    pushUnique(tw, nextW >= 700 ? 'font-bold' : 'font-semibold');
    actions.push(`weight → ${nextW}`);
    explicitMatches += 1;
  }

  if (/\bmuted\b|\bsubtler?\s+text\b|\bsofter\s+text\b|\bdim\s+text\b/.test(q)) {
    css.opacity = '0.7';
    pushUnique(tw, 'opacity-70');
    actions.push('muted text');
    heuristicMatches += 1;
  }

  if (/\btighter\s+tracking\b|\btight\s+tracking\b|\btighter\s+letter/i.test(q)) {
    css.letterSpacing = '-0.025em';
    pushUnique(tw, 'tracking-tight');
    actions.push('tighter tracking');
    explicitMatches += 1;
  }

  if (/\buppercase\b|\ball\s+caps\b/.test(q)) {
    css.textTransform = 'uppercase';
    pushUnique(tw, 'uppercase');
    actions.push('uppercase');
    explicitMatches += 1;
  }

  if (/\bcenter(?:ed)?\s+text\b|\btext\s+center\b/.test(q)) {
    css.textAlign = 'center';
    pushUnique(tw, 'text-center');
    actions.push('center text');
    explicitMatches += 1;
  }

  // --- 5. LAYOUT ---
  const gridMatch = q.match(/\b([2-4])[\s-]*(?:col(?:umn)?s?)\s*(?:grid)?\b/);
  if (gridMatch) {
    const cols = Number(gridMatch[1]);
    css.display = 'grid';
    css.gridTemplateColumns = `repeat(${cols}, minmax(0, 1fr))`;
    if (!css.gap) {
      css.gap = '16px';
      pushUnique(tw, 'gap-4');
    }
    pushUnique(tw, 'grid');
    pushUnique(tw, `grid-cols-${cols}`);
    actions.push(`${cols}-column grid`);
    explicitMatches += 1;
  } else if (/\bstack\s+vertically\b|\bvertical\s+stack\b|\bflex\s*col(?:umn)?\b|\bcolumn\s+layout\b/.test(q)) {
    css.display = 'flex';
    css.flexDirection = 'column';
    pushUnique(tw, 'flex');
    pushUnique(tw, 'flex-col');
    actions.push('vertical stack');
    explicitMatches += 1;
  } else if (/\b(?:horizontal|row\s+layout|side\s+by\s+side|in\s+a\s+row|flex\s*row)\b/.test(q) || /\brow\b/.test(q)) {
    css.display = 'flex';
    css.flexDirection = 'row';
    pushUnique(tw, 'flex');
    pushUnique(tw, 'flex-row');
    actions.push('horizontal row');
    heuristicMatches += 1;
  }

  if (/\bcenter(?:ed)?\b/.test(q) && !/\bcenter(?:ed)?\s+text\b|\btext\s+center\b/.test(q)) {
    css.display = css.display || 'flex';
    css.alignItems = 'center';
    css.justifyContent = 'center';
    css.textAlign = 'center';
    pushUnique(tw, 'flex');
    pushUnique(tw, 'items-center');
    pushUnique(tw, 'justify-center');
    pushUnique(tw, 'text-center');
    actions.push('centered layout');
    explicitMatches += 1;
  }

  const totalMatches = explicitMatches + heuristicMatches;
  if (totalMatches === 0) {
    return {
      cssOverrides: {},
      tailwindClasses: [],
      summary: '',
      confidence: 'none',
    };
  }

  const confidence: IntentConfidence =
    explicitMatches >= 1 ? 'high' : 'medium';

  return {
    cssOverrides: css,
    tailwindClasses: tw,
    summary: actions.join(' · '),
    confidence,
  };
}

/**
 * Generates 3 deterministic local A/B/C style variants with zero network calls.
 * Used when `aiProvider === 'local'` or as a graceful fallback if a BYOK call fails.
 */
export function buildLocalStyleVariants(
  prompt: string,
  currentNode?: FiberNodeInfo | null
): StyleVariantCandidate[] {
  const parsed = parseDesignIntentToCss(prompt, currentNode);
  const basePad = Math.max(8, Math.round(getAveragePaddingPx(currentNode?.computedBox)));
  const baseR = parsePx(currentNode?.computedBox.borderRadius, 8);

  if (parsed.confidence !== 'none') {
    const subtleCss: Record<string, string> = { ...parsed.cssOverrides };
    if (subtleCss.padding) {
      subtleCss.padding = `${Math.max(8, Math.round(parsePx(subtleCss.padding) * 0.85))}px`;
    }
    const boldCss: Record<string, string> = {
      ...parsed.cssOverrides,
      boxShadow: parsed.cssOverrides.boxShadow || '0 18px 36px -12px rgba(0, 0, 0, 0.32)',
    };
    if (boldCss.padding) {
      boldCss.padding = `${Math.min(64, Math.round(parsePx(boldCss.padding) * 1.25))}px`;
    }
    return [
      {
        id: 'local-subtle',
        label: 'Subtle',
        summary: `Restrained ${parsed.summary}`,
        cssOverrides: subtleCss,
        tailwindClasses: parsed.tailwindClasses,
      },
      {
        id: 'local-matched',
        label: 'Balanced',
        summary: parsed.summary,
        cssOverrides: parsed.cssOverrides,
        tailwindClasses: parsed.tailwindClasses,
      },
      {
        id: 'local-bold',
        label: 'Bold',
        summary: `${parsed.summary} + extra elevation`,
        cssOverrides: boldCss,
        tailwindClasses: [...parsed.tailwindClasses, 'shadow-xl'],
      },
    ];
  }

  return [
    {
      id: 'local-crisp',
      label: 'Crisp Border',
      summary: 'Subtle hairline border + tighter rhythm',
      cssOverrides: {
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'rgba(148, 163, 184, 0.28)',
        borderRadius: `${Math.max(10, baseR)}px`,
        padding: `${basePad}px`,
      },
      tailwindClasses: ['border', 'border-slate-400/30', 'rounded-xl'],
    },
    {
      id: 'local-elevated',
      label: 'Elevated',
      summary: 'Softer corner radius + gentle lift shadow',
      cssOverrides: {
        borderRadius: '16px',
        boxShadow: '0 10px 28px -8px rgba(0, 0, 0, 0.22)',
        padding: `${Math.min(40, stepScale(basePad, SPACING_SCALE_PX, 1))}px`,
      },
      tailwindClasses: ['rounded-2xl', 'shadow-lg'],
    },
    {
      id: 'local-glass',
      label: 'Frosted',
      summary: 'Translucent glass surface with blur',
      cssOverrides: {
        backgroundColor: 'rgba(255, 255, 255, 0.1)',
        backdropFilter: 'blur(14px)',
        borderWidth: '1px',
        borderStyle: 'solid',
        borderColor: 'rgba(255, 255, 255, 0.2)',
        borderRadius: '16px',
      },
      tailwindClasses: ['bg-white/10', 'backdrop-blur-md', 'border', 'border-white/20', 'rounded-2xl'],
    },
  ];
}
