import type { ComputedBox, FiberNodeInfo } from '../../types/editor';

export type IntentConfidence = 'high' | 'medium' | 'none';

export interface ParsedDesignIntent {
  cssOverrides: Record<string, string>;
  tailwindClasses: string[];
  summary: string;
  confidence: IntentConfidence;
}

export interface StyleVariantChildPatch {
  slot: string;
  vreId?: string;
  cssOverrides: Record<string, string>;
  textOverride?: string;
  tailwindClasses?: string[];
}

export interface StyleVariantCandidate {
  id: string;
  label: string;
  summary: string;
  diagnosis?: string;
  plan?: string;
  healedReasons?: string[];
  cssOverrides: Record<string, string>;
  tailwindClasses: string[];
  childPatches?: StyleVariantChildPatch[];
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
  const consumedForBareFont: string[] = [];
  const markConsumed = (match: RegExpMatchArray | null) => {
    if (match?.[0]) consumedForBareFont.push(match[0]);
  };

  const explicitPadMatch = q.match(/\b(?:padding|pad|p)\s*(?:to|=|:)?\s*(\d{1,3})\s*(?:px)?\b/);
  const morePadRe =
    /\b(?:more|bigger|larger|increase|add|extra)\s+padding\b|\bpadding\s+(?:more|bigger|larger|up)\b|\bpad(?:ded)?\s+(?:more|up)\b|\blooser\s+spacing\b|\bmore\s+breathing\s+room\b/;
  const lessPadRe =
    /\b(?:less|smaller|reduce|decrease|tighter)\s+padding\b|\bpadding\s+(?:less|smaller|tighter|down)\b|\btighter\s+spacing\b|\bmore\s+compact\b|\bcompact\b/;

  if (explicitPadMatch) {
    const px = Math.min(128, Math.max(0, Number(explicitPadMatch[1])));
    css.padding = `${px}px`;
    const tok = PX_TO_TW_SPACE[px];
    pushUnique(tw, tok !== undefined ? `p-${tok}` : `p-[${px}px]`);
    actions.push(`padding → ${px}px`);
    explicitMatches += 1;
    markConsumed(explicitPadMatch);
  } else if (morePadRe.test(q)) {
    const nextPx = stepScale(getAveragePaddingPx(box), SPACING_SCALE_PX, 1);
    css.padding = `${nextPx}px`;
    pushUnique(tw, `p-${PX_TO_TW_SPACE[nextPx] ?? `[${nextPx}px]`}`);
    actions.push(`padding → ${nextPx}px`);
    explicitMatches += 1;
    markConsumed(q.match(morePadRe));
  } else if (lessPadRe.test(q)) {
    const curPad = getAveragePaddingPx(box);
    const nextPx = stepScale(curPad, SPACING_SCALE_PX, -1);
    css.padding = `${nextPx}px`;
    pushUnique(tw, `p-${PX_TO_TW_SPACE[nextPx] ?? `[${nextPx}px]`}`);
    actions.push(`padding → ${nextPx}px`);
    explicitMatches += 1;
    markConsumed(q.match(lessPadRe));
  }

  const explicitGapMatch = q.match(/\bgap\s*(?:to|=|:)?\s*(\d{1,3})\s*(?:px)?\b/);
  const moreGapRe =
    /\b(?:bigger|larger|more|wider|increase)\s+gap\b|\bgap\s+(?:bigger|larger|more|wider|up)\b|\blooser\s+spacing\b/;
  const lessGapRe =
    /\b(?:smaller|less|tighter|narrower|reduce|decrease)\s+gap\b|\bgap\s+(?:smaller|less|tighter|narrower|down)\b|\btighter\s+spacing\b/;

  if (explicitGapMatch) {
    const px = Math.min(96, Math.max(0, Number(explicitGapMatch[1])));
    css.gap = `${px}px`;
    const tok = PX_TO_TW_SPACE[px];
    pushUnique(tw, tok !== undefined ? `gap-${tok}` : `gap-[${px}px]`);
    actions.push(`gap → ${px}px`);
    explicitMatches += 1;
    markConsumed(explicitGapMatch);
  } else if (moreGapRe.test(q)) {
    const curGap = parsePx(box?.gap, 8);
    const nextPx = stepScale(curGap, SPACING_SCALE_PX, 1);
    css.gap = `${nextPx}px`;
    pushUnique(tw, `gap-${PX_TO_TW_SPACE[nextPx] ?? `[${nextPx}px]`}`);
    actions.push(`gap → ${nextPx}px`);
    explicitMatches += 1;
    markConsumed(q.match(moreGapRe));
  } else if (lessGapRe.test(q)) {
    const curGap = parsePx(box?.gap, 16);
    const nextPx = stepScale(curGap, SPACING_SCALE_PX, -1);
    css.gap = `${nextPx}px`;
    pushUnique(tw, `gap-${PX_TO_TW_SPACE[nextPx] ?? `[${nextPx}px]`}`);
    actions.push(`gap → ${nextPx}px`);
    explicitMatches += 1;
    markConsumed(q.match(lessGapRe));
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
  // Mask out already-consumed spacing/gap/shadow/radius/margin/border adjective phrases so
  // e.g. "smaller gap", "larger padding", or "larger shadow" never bleed into fontSize.
  let fontQuery = q;
  for (const phrase of consumedForBareFont) {
    fontQuery = fontQuery.replace(phrase, ' ');
  }
  fontQuery = fontQuery
    .replace(
      /\b(?:bigger|larger|smaller|less|more|tighter|wider)\s+(?:padding|gap|space|spacing|shadow|radius|corners?|border|margin|width|height)\b/g,
      ' '
    )
    .replace(
      /\b(?:padding|gap|space|spacing|shadow|radius|corners?|border|margin|width|height)\s+(?:bigger|larger|smaller|less|more|tighter|wider)\b/g,
      ' '
    );

  if (
    /\b(?:bigger|larger|increase)\s+(?:text|font|type)\b|\b(?:text|font|type|heading)\s+(?:bigger|larger)\b|\blarger\b|\bbigger\s+heading\b/.test(
      fontQuery
    )
  ) {
    const nextFont = stepScale(parsePx(box?.fontSize, 16), FONT_SCALE_PX, 1);
    css.fontSize = `${nextFont}px`;
    pushUnique(tw, PX_TO_TW_FONT[nextFont] ?? `text-[${nextFont}px]`);
    actions.push(`font → ${nextFont}px`);
    explicitMatches += 1;
  } else if (
    /\b(?:smaller|reduce|decrease)\s+(?:text|font|type)\b|\b(?:text|font|type|heading)\s+smaller\b|\bsmaller\b/.test(
      fontQuery
    )
  ) {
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

  // --- 4b. FOREGROUND TEXT COLOR ---
  const TEXT_COLOR_MAP: Array<{ pattern: RegExp; css: string; tw: string; label: string }> = [
    { pattern: /\b(?:emerald|green)\b/, css: '#10B981', tw: 'text-emerald-500', label: 'green' },
    { pattern: /\b(?:rose|crimson|red)\b/, css: '#EF4444', tw: 'text-red-500', label: 'red' },
    { pattern: /\b(?:cobalt|indigo|sky|blue)\b/, css: '#2563EB', tw: 'text-blue-600', label: 'blue' },
    { pattern: /\b(?:amber|orange|yellow|gold)\b/, css: '#F59E0B', tw: 'text-amber-500', label: 'amber' },
    { pattern: /\b(?:violet|purple)\b/, css: '#8B5CF6', tw: 'text-purple-500', label: 'purple' },
    { pattern: /\bwhite\b/, css: '#FFFFFF', tw: 'text-white', label: 'white' },
    { pattern: /\bblack\b/, css: '#09090B', tw: 'text-zinc-950', label: 'black' },
    { pattern: /\b(?:slate|gray|grey)\b/, css: '#64748B', tw: 'text-slate-500', label: 'slate' },
  ];
  // Avoid overriding explicit surface presets like "white card", "dark surface", or "clean white"
  const colorQuery = q
    .replace(/\b(?:clean|dark|light|white|black)\s+(?:card|surface|background|bg)\b/g, ' ')
    .replace(/\b(?:background|bg)\s+(?:color\s+)?(?:to\s+|is\s+)?[a-z]+\b/g, ' ')
    .replace(/\bborder\s+(?:color\s+)?(?:to\s+|is\s+)?[a-z]+\b/g, ' ');
  for (const entry of TEXT_COLOR_MAP) {
    if (entry.pattern.test(colorQuery)) {
      css.color = entry.css;
      pushUnique(tw, entry.tw);
      actions.push(`color → ${entry.label}`);
      explicitMatches += 1;
      break;
    }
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
 * Generates 3 deterministic local `@style` variants (`Crisp` · `Editorial` · `Compact`)
 * with zero network calls. Used when `aiProvider === 'none'` or as a graceful fallback.
 */
export function buildLocalStyleVariants(
  prompt: string,
  currentNode?: FiberNodeInfo | null
): StyleVariantCandidate[] {
  const parsed = parseDesignIntentToCss(prompt, currentNode);
  const basePad = Math.max(8, Math.round(getAveragePaddingPx(currentNode?.computedBox)));
  const baseR = parsePx(currentNode?.computedBox.borderRadius, 8);
  const baseFont = parsePx(currentNode?.computedBox.fontSize, 15);
  const matched = parsed.confidence !== 'none';

  const crispCss: Record<string, string> = {
    ...(matched ? parsed.cssOverrides : {}),
    borderWidth: '1px',
    borderStyle: 'solid',
    borderColor: matched
      ? parsed.cssOverrides.borderColor || 'rgba(148, 163, 184, 0.30)'
      : 'rgba(148, 163, 184, 0.28)',
    borderRadius: parsed.cssOverrides.borderRadius || `${Math.max(10, Math.min(16, baseR || 12))}px`,
    padding: parsed.cssOverrides.padding || `${Math.min(28, Math.max(12, basePad))}px`,
    boxShadow: parsed.cssOverrides.boxShadow || '0 1px 2px rgba(0, 0, 0, 0.08)',
  };

  const editorialCss: Record<string, string> = {
    ...(matched ? parsed.cssOverrides : {}),
    padding: `${Math.min(48, Math.max(20, stepScale(basePad, SPACING_SCALE_PX, 1)))}px`,
    borderRadius: parsed.cssOverrides.borderRadius || `${Math.max(4, Math.min(12, baseR || 6))}px`,
    letterSpacing: '-0.02em',
    lineHeight: '1.5',
    boxShadow: '0 12px 32px -14px rgba(0, 0, 0, 0.28)',
  };

  const compactPad = Math.max(8, stepScale(basePad, SPACING_SCALE_PX, -1));
  const compactGap = Math.max(6, Math.round(parsePx(currentNode?.computedBox.gap, 12) * 0.75));
  const compactCss: Record<string, string> = {
    ...(matched ? parsed.cssOverrides : {}),
    padding: `${compactPad}px`,
    gap: `${compactGap}px`,
    borderRadius: parsed.cssOverrides.borderRadius === '9999px' ? '9999px' : '8px',
    fontSize: `${Math.max(12, Math.round(baseFont * 0.92))}px`,
  };

  return [
    {
      id: 'style-crisp',
      label: 'Crisp',
      summary: matched ? `${parsed.summary} · hairline border` : '1px hairline border · balanced rhythm',
      cssOverrides: crispCss,
      tailwindClasses: Array.from(
        new Set([...parsed.tailwindClasses, 'border', 'border-slate-400/30', 'shadow-sm'])
      ),
    },
    {
      id: 'style-editorial',
      label: 'Editorial',
      summary: matched ? `${parsed.summary} · generous breathing room` : 'Roomy padding · tight tracking · soft lift',
      cssOverrides: editorialCss,
      tailwindClasses: Array.from(
        new Set([...parsed.tailwindClasses, 'p-6', 'tracking-tight', 'leading-relaxed', 'shadow-lg'])
      ),
    },
    {
      id: 'style-compact',
      label: 'Compact',
      summary: matched ? `${parsed.summary} · denser layout` : 'Tighter spacing & scale for higher density',
      cssOverrides: compactCss,
      tailwindClasses: Array.from(
        new Set([
          ...parsed.tailwindClasses.filter((c) => !c.startsWith('p-')),
          `p-${PX_TO_TW_SPACE[compactPad] ?? `[${compactPad}px]`}`,
          'rounded-lg',
          'text-sm',
        ])
      ),
    },
  ];
}

export interface CopyRewriteCandidate {
  id: string;
  tone: 'Crisp' | 'Action' | 'Calm';
  text: string;
  rationale: string;
}

const FILLER_WORDS_RE = /\b(?:really|very|just|simply|actually|basically|in order to|please note that|click here to|learn more about)\s+/gi;

function capitalizeFirst(value: string): string {
  const t = value.trim();
  if (!t) return t;
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/**
 * Deterministic Tier-1 microcopy & CTA rewrites for `@copy` with zero network calls.
 */
export function buildCopyRewrites(
  currentText: string | null | undefined,
  prompt?: string
): CopyRewriteCandidate[] {
  const source = (currentText || '').replace(/\s+/g, ' ').trim();
  const q = (prompt || '').toLowerCase();

  if (!source) {
    return [
      { id: 'copy-crisp', tone: 'Crisp', text: 'Get started', rationale: 'Direct primary action' },
      { id: 'copy-action', tone: 'Action', text: 'Start free trial', rationale: 'Low-friction CTA' },
      { id: 'copy-calm', tone: 'Calm', text: 'Explore features', rationale: 'Low-pressure secondary CTA' },
    ];
  }

  const tightened = capitalizeFirst(
    source
      .replace(FILLER_WORDS_RE, '')
      .replace(/\bclick here\b/gi, 'Continue')
      .replace(/\bsubmit\b/gi, 'Save changes')
      .replace(/\blearn more\b/gi, 'See details')
      .replace(/[!]{2,}/g, '')
      .replace(/\s+\./g, '.')
      .trim()
  );

  const words = tightened.split(' ');
  const isShortCta = words.length <= 4;

  const crispText = isShortCta
    ? tightened.replace(/\.$/, '')
    : words.slice(0, Math.max(4, Math.min(words.length - 1, 9))).join(' ').replace(/[,:;]$/, '');

  let actionText = tightened;
  if (/\b(?:start|try|build|create|launch|get|choose|run|save|copy|export)\b/i.test(tightened)) {
    actionText = isShortCta ? `${tightened.replace(/\.$/, '')} now` : `${tightened.replace(/\.$/, '')} in seconds`;
  } else if (isShortCta) {
    actionText = `Try ${tightened.charAt(0).toLowerCase()}${tightened.slice(1).replace(/\.$/, '')}`;
  } else {
    actionText = `${tightened.replace(/\.$/, '')} — ready when you are`;
  }

  const calmText = q.includes('shorter')
    ? words.slice(0, Math.max(2, Math.min(4, words.length))).join(' ').replace(/[,:;.]$/, '')
    : isShortCta
      ? tightened.replace(/\bnow\b/i, '').replace(/!$/, '').trim()
      : tightened.replace(/\binstant(?:ly)?\b/gi, 'quickly').replace(/!+$/, '.');

  const unique = new Set<string>();
  const candidates: CopyRewriteCandidate[] = [
    {
      id: 'copy-crisp',
      tone: 'Crisp',
      text: crispText || source,
      rationale: crispText.length < source.length ? 'Tightened filler words' : 'Sharper punctuation & rhythm',
    },
    {
      id: 'copy-action',
      tone: 'Action',
      text: actionText || source,
      rationale: 'Stronger momentum for CTAs',
    },
    {
      id: 'copy-calm',
      tone: 'Calm',
      text: calmText || source,
      rationale: q.includes('shorter') ? 'Short scannable version' : 'Restrained, clear tone',
    },
  ];

  return candidates.map((c, idx) => {
    if (!unique.has(c.text.toLowerCase())) {
      unique.add(c.text.toLowerCase());
      return c;
    }
    const alt = idx === 1 ? `${source.replace(/\.$/, '')} →` : idx === 2 ? source.replace(/[.!]+$/, '') : c.text;
    unique.add(alt.toLowerCase());
    return { ...c, text: alt };
  });
}
