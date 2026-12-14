import type { ComputedBox, StyleDelta } from '../types/editor';

const SPACING_SCALE: Array<{ px: number; token: string }> = [
  { px: 0, token: '0' },
  { px: 1, token: 'px' },
  { px: 2, token: '0.5' },
  { px: 4, token: '1' },
  { px: 6, token: '1.5' },
  { px: 8, token: '2' },
  { px: 10, token: '2.5' },
  { px: 12, token: '3' },
  { px: 14, token: '3.5' },
  { px: 16, token: '4' },
  { px: 20, token: '5' },
  { px: 24, token: '6' },
  { px: 28, token: '7' },
  { px: 32, token: '8' },
  { px: 36, token: '9' },
  { px: 40, token: '10' },
  { px: 44, token: '11' },
  { px: 48, token: '12' },
  { px: 56, token: '14' },
  { px: 64, token: '16' },
  { px: 80, token: '20' },
  { px: 96, token: '24' },
  { px: 112, token: '28' },
  { px: 128, token: '32' },
  { px: 144, token: '36' },
  { px: 160, token: '40' },
  { px: 176, token: '44' },
  { px: 192, token: '48' },
  { px: 208, token: '52' },
  { px: 224, token: '56' },
  { px: 240, token: '60' },
  { px: 256, token: '64' },
  { px: 288, token: '72' },
  { px: 320, token: '80' },
  { px: 384, token: '96' },
];

const RADIUS_SCALE: Array<{ px: number; cls: string }> = [
  { px: 0, cls: 'rounded-none' },
  { px: 2, cls: 'rounded-sm' },
  { px: 4, cls: 'rounded' },
  { px: 6, cls: 'rounded-md' },
  { px: 8, cls: 'rounded-lg' },
  { px: 12, cls: 'rounded-xl' },
  { px: 16, cls: 'rounded-2xl' },
  { px: 24, cls: 'rounded-3xl' },
  { px: 9999, cls: 'rounded-full' },
];

const FONT_SIZE_SCALE: Array<{ px: number; cls: string }> = [
  { px: 12, cls: 'text-xs' },
  { px: 14, cls: 'text-sm' },
  { px: 16, cls: 'text-base' },
  { px: 18, cls: 'text-lg' },
  { px: 20, cls: 'text-xl' },
  { px: 24, cls: 'text-2xl' },
  { px: 30, cls: 'text-3xl' },
  { px: 36, cls: 'text-4xl' },
  { px: 48, cls: 'text-5xl' },
];

const FONT_WEIGHT_MAP: Record<string, string> = {
  '100': 'font-thin',
  '200': 'font-extralight',
  '300': 'font-light',
  '400': 'font-normal',
  '500': 'font-medium',
  '600': 'font-semibold',
  '700': 'font-bold',
  '800': 'font-extrabold',
  '900': 'font-black',
};

const SPACING_PREFIX_MAP: Record<string, string> = {
  padding: 'p',
  paddingTop: 'pt',
  paddingRight: 'pr',
  paddingBottom: 'pb',
  paddingLeft: 'pl',
  margin: 'm',
  marginTop: 'mt',
  marginRight: 'mr',
  marginBottom: 'mb',
  marginLeft: 'ml',
  gap: 'gap',
  width: 'w',
  height: 'h',
  translateX: 'translate-x',
  translateY: 'translate-y',
};

const TAILWIND_COLOR_PALETTE: Array<{ name: string; rgb: [number, number, number] }> = [
  { name: 'black', rgb: [0, 0, 0] },
  { name: 'white', rgb: [255, 255, 255] },
  { name: 'slate-50', rgb: [248, 250, 252] },
  { name: 'slate-100', rgb: [241, 245, 249] },
  { name: 'slate-200', rgb: [226, 232, 240] },
  { name: 'slate-300', rgb: [203, 213, 225] },
  { name: 'slate-400', rgb: [148, 163, 184] },
  { name: 'slate-500', rgb: [100, 116, 139] },
  { name: 'slate-600', rgb: [71, 85, 105] },
  { name: 'slate-700', rgb: [51, 65, 85] },
  { name: 'slate-800', rgb: [30, 41, 59] },
  { name: 'slate-900', rgb: [15, 23, 42] },
  { name: 'slate-950', rgb: [2, 6, 23] },
  { name: 'gray-100', rgb: [243, 244, 246] },
  { name: 'gray-200', rgb: [229, 231, 235] },
  { name: 'gray-500', rgb: [107, 114, 128] },
  { name: 'gray-900', rgb: [17, 24, 39] },
  { name: 'zinc-900', rgb: [24, 24, 27] },
  { name: 'zinc-950', rgb: [9, 9, 11] },
  { name: 'red-500', rgb: [239, 68, 68] },
  { name: 'red-600', rgb: [220, 38, 38] },
  { name: 'orange-500', rgb: [249, 115, 22] },
  { name: 'amber-500', rgb: [245, 158, 11] },
  { name: 'yellow-400', rgb: [250, 204, 21] },
  { name: 'green-500', rgb: [34, 197, 94] },
  { name: 'emerald-500', rgb: [16, 185, 129] },
  { name: 'teal-500', rgb: [20, 184, 166] },
  { name: 'cyan-500', rgb: [6, 182, 212] },
  { name: 'sky-500', rgb: [14, 165, 233] },
  { name: 'blue-500', rgb: [59, 130, 246] },
  { name: 'blue-600', rgb: [37, 99, 235] },
  { name: 'indigo-500', rgb: [99, 102, 241] },
  { name: 'indigo-600', rgb: [79, 70, 229] },
  { name: 'violet-500', rgb: [139, 92, 246] },
  { name: 'purple-500', rgb: [168, 85, 247] },
  { name: 'pink-500', rgb: [236, 72, 153] },
  { name: 'rose-500', rgb: [244, 63, 94] },
];

function parseColorRgb(val: string): [number, number, number] | null {
  const s = val.trim().toLowerCase();
  if (s === 'transparent' || s === 'rgba(0, 0, 0, 0)' || s === 'rgba(0,0,0,0)') return null;
  const hexMatch = s.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3) {
      return [parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16)];
    }
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  }
  const rgbMatch = s.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/);
  if (rgbMatch) {
    return [Number(rgbMatch[1]), Number(rgbMatch[2]), Number(rgbMatch[3])];
  }
  return null;
}

function mapColorToTailwind(prefix: 'bg' | 'text' | 'border', value: string, snapToScale: boolean): string {
  const lower = value.trim().toLowerCase();
  if (lower === 'transparent' || lower === 'rgba(0, 0, 0, 0)' || lower === 'rgba(0,0,0,0)') {
    return `${prefix}-transparent`;
  }
  if (snapToScale) {
    const rgb = parseColorRgb(value);
    if (rgb) {
      let bestName: string | null = null;
      let bestDist = Infinity;
      for (const entry of TAILWIND_COLOR_PALETTE) {
        const dr = rgb[0] - entry.rgb[0];
        const dg = rgb[1] - entry.rgb[1];
        const db = rgb[2] - entry.rgb[2];
        const dist = Math.sqrt(dr * dr + dg * dg + db * db);
        if (dist < bestDist) {
          bestDist = dist;
          bestName = entry.name;
        }
      }
      if (bestName && bestDist <= 18) {
        return `${prefix}-${bestName}`;
      }
    }
  }
  return `${prefix}-[${normalizeCssColor(value)}]`;
}

export const SHADOW_PRESETS: Array<{ label: string; tailwind: string; css: string }> = [
  { label: 'None', tailwind: 'shadow-none', css: 'none' },
  { label: 'SM', tailwind: 'shadow-sm', css: '0 1px 2px 0 rgba(0, 0, 0, 0.05)' },
  { label: 'MD', tailwind: 'shadow-md', css: '0 4px 6px -1px rgba(0, 0, 0, 0.1), 0 2px 4px -2px rgba(0, 0, 0, 0.1)' },
  { label: 'LG', tailwind: 'shadow-lg', css: '0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)' },
  { label: 'XL', tailwind: 'shadow-xl', css: '0 20px 25px -5px rgba(0, 0, 0, 0.1), 0 8px 10px -6px rgba(0, 0, 0, 0.1)' },
  { label: '2XL', tailwind: 'shadow-2xl', css: '0 25px 50px -12px rgba(0, 0, 0, 0.25)' },
];

function parsePx(value: string): number | null {
  const trimmed = value.trim();
  if (trimmed === '0') return 0;
  const match = trimmed.match(/^(-?\d+(?:\.\d+)?)px$/);
  return match ? parseFloat(match[1]) : null;
}

function nearestToken<T extends { px: number }>(px: number, scale: T[]): T {
  let best = scale[0];
  let bestDiff = Math.abs(px - best.px);
  for (let i = 1; i < scale.length; i++) {
    const diff = Math.abs(px - scale[i].px);
    if (diff < bestDiff) {
      best = scale[i];
      bestDiff = diff;
    }
  }
  return best;
}

function normalizeCssColor(val: string): string {
  return val.trim().replace(/\s+/g, '');
}

export function mapCssToTailwind(property: string, value: string, snapToScale = true): string {
  const v = value.trim();

  // Display
  if (property === 'display') {
    const map: Record<string, string> = {
      block: 'block',
      'inline-block': 'inline-block',
      flex: 'flex',
      'inline-flex': 'inline-flex',
      grid: 'grid',
      none: 'hidden',
    };
    return map[v] || `[display:${v}]`;
  }

  // Flex direction
  if (property === 'flexDirection') {
    const map: Record<string, string> = {
      row: 'flex-row',
      'row-reverse': 'flex-row-reverse',
      column: 'flex-col',
      'column-reverse': 'flex-col-reverse',
    };
    return map[v] || `[flex-direction:${v}]`;
  }

  // Justify content
  if (property === 'justifyContent') {
    const map: Record<string, string> = {
      'flex-start': 'justify-start',
      start: 'justify-start',
      center: 'justify-center',
      'flex-end': 'justify-end',
      end: 'justify-end',
      'space-between': 'justify-between',
      'space-around': 'justify-around',
      'space-evenly': 'justify-evenly',
    };
    return map[v] || `[justify-content:${v}]`;
  }

  // Align items
  if (property === 'alignItems') {
    const map: Record<string, string> = {
      'flex-start': 'items-start',
      start: 'items-start',
      center: 'items-center',
      'flex-end': 'items-end',
      end: 'items-end',
      stretch: 'items-stretch',
      baseline: 'items-baseline',
    };
    return map[v] || `[align-items:${v}]`;
  }

  // Spacing / dimensions
  if (property in SPACING_PREFIX_MAP) {
    const prefix = SPACING_PREFIX_MAP[property];
    if (v === 'auto') return `${prefix}-auto`;
    if (v === '100%') return `${prefix}-full`;
    const px = parsePx(v);
    if (px !== null) {
      if (!snapToScale) {
        return `${prefix}-[${Math.round(px)}px]`;
      }
      const absPx = Math.abs(px);
      const sign = px < 0 ? '-' : '';
      const nearest = nearestToken(absPx, SPACING_SCALE);
      if (Math.abs(absPx - nearest.px) <= 4 || absPx <= 384) {
        return `${sign}${prefix}-${nearest.token}`;
      }
      return `${sign}${prefix}-[${Math.round(absPx)}px]`;
    }
    return `${prefix}-[${v.replace(/\s+/g, '_')}]`;
  }

  // Border radius
  if (property === 'borderRadius') {
    const px = parsePx(v);
    if (px !== null) {
      if (!snapToScale) return `rounded-[${Math.round(px)}px]`;
      if (px >= 999) return 'rounded-full';
      return nearestToken(px, RADIUS_SCALE).cls;
    }
    return `rounded-[${v}]`;
  }

  // Border width
  if (property === 'borderWidth') {
    const px = parsePx(v);
    if (px !== null) {
      if (px === 0) return 'border-0';
      if (px === 1) return 'border';
      if (px === 2 || px === 4 || px === 8) return `border-${px}`;
      return `border-[${Math.round(px)}px]`;
    }
    return `border-[${v}]`;
  }

  // Opacity
  if (property === 'opacity') {
    const num = parseFloat(v);
    if (!Number.isNaN(num)) {
      const pct = Math.round(num * 100);
      if (snapToScale) {
        const snapped = Math.round(pct / 5) * 5;
        return `opacity-${snapped}`;
      }
      return `opacity-[${num}]`;
    }
  }

  // Font size
  if (property === 'fontSize') {
    const px = parsePx(v);
    if (px !== null) {
      if (!snapToScale) return `text-[${Math.round(px)}px]`;
      return nearestToken(px, FONT_SIZE_SCALE).cls;
    }
    return `text-[${v}]`;
  }

  // Font weight
  if (property === 'fontWeight') {
    return FONT_WEIGHT_MAP[v] || `font-[${v}]`;
  }

  // Line height
  if (property === 'lineHeight') {
    return `leading-[${v}]`;
  }

  // Letter spacing
  if (property === 'letterSpacing') {
    if (v === '0px' || v === 'normal') return 'tracking-normal';
    return `tracking-[${v}]`;
  }

  // Colors
  if (property === 'backgroundColor') {
    return mapColorToTailwind('bg', v, snapToScale);
  }
  if (property === 'color') {
    return mapColorToTailwind('text', v, snapToScale);
  }
  if (property === 'borderColor') {
    return mapColorToTailwind('border', v, snapToScale);
  }

  // Box shadow
  if (property === 'boxShadow') {
    const preset = SHADOW_PRESETS.find((p) => p.css === v);
    if (preset) return preset.tailwind;
    return `shadow-[${v.replace(/\s+/g, '_')}]`;
  }

  // Transform translate / scale / rotate
  if (property === 'transform') {
    const parts: string[] = [];
    const translateMatch = v.match(/translate(?:3d)?\(\s*(-?\d+(?:\.\d+)?)px,\s*(-?\d+(?:\.\d+)?)px/);
    if (translateMatch) {
      const tx = parseFloat(translateMatch[1]);
      const ty = parseFloat(translateMatch[2]);
      if (tx !== 0) parts.push(mapCssToTailwind('translateX', `${tx}px`, snapToScale));
      if (ty !== 0) parts.push(mapCssToTailwind('translateY', `${ty}px`, snapToScale));
    }
    const rotateMatch = v.match(/rotate\(\s*(-?\d+(?:\.\d+)?)deg\s*\)/);
    if (rotateMatch) {
      const deg = Math.round(parseFloat(rotateMatch[1]));
      if (deg !== 0) parts.push(deg < 0 ? `-rotate-${Math.abs(deg)}` : `rotate-${deg}`);
    }
    const scaleMatch = v.match(/scale\(\s*(-?\d+(?:\.\d+)?)\s*\)/);
    if (scaleMatch) {
      const pct = Math.round(parseFloat(scaleMatch[1]) * 100);
      if (pct !== 100) parts.push(`scale-${pct}`);
    }
    if (parts.length > 0) return parts.join(' ');
    if (v === 'none') return 'transform-none';
  }

  const kebab = property.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
  return `[${kebab}:${v.replace(/\s+/g, '_')}]`;
}

export function getBaselineValue(box: ComputedBox, property: string): string {
  switch (property) {
    case 'paddingTop': return box.padding.top;
    case 'paddingRight': return box.padding.right;
    case 'paddingBottom': return box.padding.bottom;
    case 'paddingLeft': return box.padding.left;
    case 'marginTop': return box.margin.top;
    case 'marginRight': return box.margin.right;
    case 'marginBottom': return box.margin.bottom;
    case 'marginLeft': return box.margin.left;
    case 'display': return box.display;
    case 'flexDirection': return box.flexDirection;
    case 'justifyContent': return box.justifyContent;
    case 'alignItems': return box.alignItems;
    case 'gap': return box.gap;
    case 'backgroundColor': return box.backgroundColor;
    case 'color': return box.color;
    case 'borderRadius': return box.borderRadius;
    case 'borderWidth': return box.borderWidth;
    case 'borderColor': return box.borderColor;
    case 'boxShadow': return box.boxShadow;
    case 'opacity': return box.opacity;
    case 'fontSize': return box.fontSize;
    case 'fontWeight': return box.fontWeight;
    case 'lineHeight': return box.lineHeight;
    case 'letterSpacing': return box.letterSpacing;
    case 'width': return box.width;
    case 'height': return box.height;
    case 'transform': return 'none';
    default: return '';
  }
}

export function computeStyleDeltas(
  baseline: ComputedBox,
  overrides: Record<string, string>,
  snapToScale: boolean
): StyleDelta[] {
  const deltas: StyleDelta[] = [];
  for (const [property, after] of Object.entries(overrides)) {
    if (!after) continue;
    const before = getBaselineValue(baseline, property);
    if (before === after) continue;
    deltas.push({
      property,
      before,
      after,
      tailwindSuggestion: mapCssToTailwind(property, after, snapToScale),
    });
  }
  return deltas;
}

export function extractComputedTailwind(box: ComputedBox, snapToScale: boolean): string {
  const classes: string[] = [];
  if (box.display && box.display !== 'block') {
    classes.push(mapCssToTailwind('display', box.display, snapToScale));
  }
  if (box.display.includes('flex')) {
    if (box.flexDirection !== 'row') {
      classes.push(mapCssToTailwind('flexDirection', box.flexDirection, snapToScale));
    }
    if (box.justifyContent !== 'normal' && box.justifyContent !== 'flex-start') {
      classes.push(mapCssToTailwind('justifyContent', box.justifyContent, snapToScale));
    }
    if (box.alignItems !== 'normal' && box.alignItems !== 'stretch') {
      classes.push(mapCssToTailwind('alignItems', box.alignItems, snapToScale));
    }
    if (box.gap && box.gap !== '0px') {
      classes.push(mapCssToTailwind('gap', box.gap, snapToScale));
    }
  }
  const pads = [
    ['paddingTop', box.padding.top],
    ['paddingRight', box.padding.right],
    ['paddingBottom', box.padding.bottom],
    ['paddingLeft', box.padding.left],
  ] as const;
  if (
    pads[0][1] !== '0px' &&
    pads[0][1] === pads[1][1] &&
    pads[0][1] === pads[2][1] &&
    pads[0][1] === pads[3][1]
  ) {
    classes.push(mapCssToTailwind('padding', pads[0][1], snapToScale));
  } else {
    for (const [prop, val] of pads) {
      if (val && val !== '0px') classes.push(mapCssToTailwind(prop, val, snapToScale));
    }
  }
  if (box.borderRadius && box.borderRadius !== '0px') {
    classes.push(mapCssToTailwind('borderRadius', box.borderRadius, snapToScale));
  }
  if (box.fontSize) {
    classes.push(mapCssToTailwind('fontSize', box.fontSize, snapToScale));
  }
  if (box.fontWeight && box.fontWeight !== '400') {
    classes.push(mapCssToTailwind('fontWeight', box.fontWeight, snapToScale));
  }
  return classes.join(' ');
}
