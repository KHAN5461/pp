function parseRgb(color: string): [number, number, number] | null {
  const c = color.trim();
  const rgbMatch = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (rgbMatch) {
    return [parseInt(rgbMatch[1], 10), parseInt(rgbMatch[2], 10), parseInt(rgbMatch[3], 10)];
  }
  const hex6 = c.match(/^#([0-9a-f]{6})$/i);
  if (hex6) {
    const n = parseInt(hex6[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }
  const hex3 = c.match(/^#([0-9a-f]{3})$/i);
  if (hex3) {
    const [r, g, b] = hex3[1].split('').map((ch) => parseInt(ch + ch, 16));
    return [r, g, b];
  }
  return null;
}

function relativeLuminance([r, g, b]: [number, number, number]): number {
  const toLinear = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

export interface ContrastResult {
  ratio: number;
  label: 'AAA' | 'AA' | 'AA Large' | 'Fail';
}

export function getContrastRatio(fg: string, bg: string): ContrastResult | null {
  const fgRgb = parseRgb(fg);
  const bgRgb = parseRgb(bg);
  if (!fgRgb || !bgRgb) return null;
  const l1 = relativeLuminance(fgRgb);
  const l2 = relativeLuminance(bgRgb);
  const ratio = Number(((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2));
  let label: ContrastResult['label'] = 'Fail';
  if (ratio >= 7) label = 'AAA';
  else if (ratio >= 4.5) label = 'AA';
  else if (ratio >= 3) label = 'AA Large';
  return { ratio, label };
}

export function isTransparentColor(color: string | null | undefined): boolean {
  if (!color) return true;
  const c = color.trim().toLowerCase();
  if (c === 'transparent' || c === 'none' || c === 'inherit' || c === 'initial') return true;
  const rgba = c.match(/^rgba\(\s*\d+\s*,\s*\d+\s*,\s*\d+\s*,\s*([0-9.]+)\s*\)$/);
  if (rgba && parseFloat(rgba[1]) <= 0.01) return true;
  return false;
}

/**
 * Walks up the DOM ancestor chain to resolve the real painted background color
 * behind `el`, falling back to `#FFFFFF` if every ancestor is transparent.
 */
export function resolveEffectiveBackgroundColor(el: Element | null): string {
  if (!el || typeof window === 'undefined' || typeof getComputedStyle !== 'function') {
    return '#FFFFFF';
  }
  let curr: Element | null = el;
  let depth = 0;
  while (curr && depth < 16) {
    const bg = getComputedStyle(curr).backgroundColor;
    if (!isTransparentColor(bg)) return bg;
    curr = curr.parentElement;
    depth += 1;
  }
  return '#FFFFFF';
}

export interface FormattedContrastBadge extends ContrastResult {
  text: string;
  passes: boolean;
}

/**
 * Formats a concise Figma-style live contrast badge string (`4.8:1 AA ✓` or `2.6:1 Fail`).
 */
export function formatContrastBadge(fg: string, bg: string): FormattedContrastBadge | null {
  const result = getContrastRatio(fg, bg);
  if (!result) return null;
  const ratioStr = result.ratio.toFixed(1);
  if (result.label === 'AAA' || result.label === 'AA') {
    return {
      ...result,
      text: `${ratioStr}:1 ${result.label} ✓`,
      passes: true,
    };
  }
  if (result.label === 'AA Large') {
    return {
      ...result,
      text: `${ratioStr}:1 AA Lg`,
      passes: false,
    };
  }
  return {
    ...result,
    text: `${ratioStr}:1 Fail`,
    passes: false,
  };
}
