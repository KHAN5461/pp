import type { DesignToken, FiberNodeInfo } from '../types/editor';

export type QuickElementKind = 'text' | 'container' | 'image' | 'button' | 'element';

export interface CycleStep {
  value: string;
  label: string;
  tw: string;
}

export const PADDING_CYCLE: CycleStep[] = [
  { value: '0px', label: '0', tw: 'p-0' },
  { value: '8px', label: '8px', tw: 'p-2' },
  { value: '12px', label: '12px', tw: 'p-3' },
  { value: '16px', label: '16px', tw: 'p-4' },
  { value: '24px', label: '24px', tw: 'p-6' },
  { value: '32px', label: '32px', tw: 'p-8' },
];

export const RADIUS_CYCLE: CycleStep[] = [
  { value: '0px', label: '0', tw: 'rounded-none' },
  { value: '8px', label: '8px', tw: 'rounded-lg' },
  { value: '12px', label: '12px', tw: 'rounded-xl' },
  { value: '16px', label: '16px', tw: 'rounded-2xl' },
  { value: '9999px', label: 'full', tw: 'rounded-full' },
];

export const GAP_CYCLE: CycleStep[] = [
  { value: '0px', label: '0', tw: 'gap-0' },
  { value: '4px', label: '4px', tw: 'gap-1' },
  { value: '8px', label: '8px', tw: 'gap-2' },
  { value: '12px', label: '12px', tw: 'gap-3' },
  { value: '16px', label: '16px', tw: 'gap-4' },
  { value: '24px', label: '24px', tw: 'gap-6' },
  { value: '32px', label: '32px', tw: 'gap-8' },
];

export const FONT_SIZE_CYCLE: CycleStep[] = [
  { value: '12px', label: '12px', tw: 'text-xs' },
  { value: '14px', label: '14px', tw: 'text-sm' },
  { value: '16px', label: '16px', tw: 'text-base' },
  { value: '20px', label: '20px', tw: 'text-xl' },
  { value: '24px', label: '24px', tw: 'text-2xl' },
  { value: '32px', label: '32px', tw: 'text-[32px]' },
  { value: '40px', label: '40px', tw: 'text-[40px]' },
];

export const FONT_WEIGHT_CYCLE: CycleStep[] = [
  { value: '400', label: '400', tw: 'font-normal' },
  { value: '500', label: '500', tw: 'font-medium' },
  { value: '600', label: '600', tw: 'font-semibold' },
  { value: '700', label: '700', tw: 'font-bold' },
];

export const SHADOW_CYCLE: CycleStep[] = [
  { value: 'none', label: 'none', tw: 'shadow-none' },
  { value: '0 1px 2px 0 rgba(0,0,0,0.08)', label: 'sm', tw: 'shadow-sm' },
  { value: '0 4px 12px -2px rgba(0,0,0,0.16)', label: 'md', tw: 'shadow-md' },
  { value: '0 12px 28px -6px rgba(0,0,0,0.28)', label: 'lg', tw: 'shadow-lg' },
];

export const FIT_CYCLE: CycleStep[] = [
  { value: 'cover', label: 'cover', tw: 'object-cover' },
  { value: 'contain', label: 'contain', tw: 'object-contain' },
  { value: 'fill', label: 'fill', tw: 'object-fill' },
];

function inferTagFromSelector(node: FiberNodeInfo): string {
  const rawHtml = typeof node.propsSnapshot?.__cleanHtml === 'string' ? node.propsSnapshot.__cleanHtml : '';
  const htmlMatch = rawHtml.match(/^<\s*([a-z0-9-]+)/i);
  if (htmlMatch) return htmlMatch[1].toLowerCase();
  const selPart = node.fallbackSelector.split('>').pop()?.trim() || '';
  const selMatch = selPart.match(/^([a-z0-9-]+)/i);
  return selMatch ? selMatch[1].toLowerCase() : '';
}

export function classifyElementKind(node: FiberNodeInfo): QuickElementKind {
  const tag = inferTagFromSelector(node);
  const name = node.componentName.toLowerCase();
  const display = (node.computedBox.display || '').toLowerCase();

  if (tag === 'img' || tag === 'picture' || tag === 'video') return 'image';
  if (tag === 'button' || name.includes('button') || name.includes('cta')) return 'button';
  if (
    display.includes('flex') ||
    display.includes('grid')
  ) {
    // Small flex buttons/pills behave more like buttons than layout containers
    if (node.textContent !== null && node.computedBox.rect.width < 260 && node.computedBox.rect.height < 64) {
      return 'button';
    }
    return 'container';
  }
  if (
    /^h[1-6]$/.test(tag) ||
    tag === 'p' ||
    tag === 'span' ||
    tag === 'label' ||
    tag === 'a' ||
    node.textContent !== null
  ) {
    return 'text';
  }
  return 'element';
}

export function normalizeHex(input?: string | null): string | null {
  if (!input) return null;
  const raw = input.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(raw)) return raw;
  if (/^#[0-9a-f]{3}$/.test(raw)) {
    return `#${raw[1]}${raw[1]}${raw[2]}${raw[2]}${raw[3]}${raw[3]}`;
  }
  const rgb = raw.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/);
  if (rgb) {
    const a = rgb[4] !== undefined ? parseFloat(rgb[4]) : 1;
    if (a < 0.15) return null;
    const toHex = (n: string) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0');
    return `#${toHex(rgb[1])}${toHex(rgb[2])}${toHex(rgb[3])}`;
  }
  return null;
}

export function pickReadableInk(bgHex: string): string {
  const clean = bgHex.replace('#', '');
  if (clean.length !== 6) return '#f8fafc';
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.56 ? '#0f172a' : '#f8fafc';
}

/**
 * Extracts up to `max` unique site color hexes from DesignTokens and falls back
 * to sampling visible DOM elements so the Quick Style Surface row reflects the active site.
 */
export function extractSitePaletteHexes(designTokens?: DesignToken[], max = 6): string[] {
  const seen = new Set<string>();
  const out: string[] = [];

  const push = (val?: string | null) => {
    if (out.length >= max) return;
    const hex = normalizeHex(val);
    if (!hex || seen.has(hex)) return;
    seen.add(hex);
    out.push(hex);
  };

  if (designTokens && designTokens.length > 0) {
    for (const tok of designTokens) {
      if (tok.category === 'color') push(tok.value);
    }
  }

  if (out.length < max && typeof document !== 'undefined') {
    try {
      const counts = new Map<string, number>();
      const nodes = document.querySelectorAll<HTMLElement>('header, nav, main, section, button, a, div, h1, h2, p');
      const limit = Math.min(nodes.length, 160);
      for (let i = 0; i < limit; i++) {
        const el = nodes[i];
        if (el.id === 'visual-react-editor-root' || el.closest('[data-morph-ignore="true"]')) continue;
        const cs = getComputedStyle(el);
        const bg = normalizeHex(cs.backgroundColor);
        const fg = normalizeHex(cs.color);
        if (bg) counts.set(bg, (counts.get(bg) || 0) + 2);
        if (fg) counts.set(fg, (counts.get(fg) || 0) + 1);
      }
      const ranked = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([hex]) => hex);
      for (const hex of ranked) push(hex);
    } catch {
      // ignore detached / security errors
    }
  }

  // Ensure a crisp baseline fallback if the page is completely blank
  if (out.length === 0) {
    for (const fallback of ['#18181b', '#2563eb', '#f4f4f5', '#059669']) push(fallback);
  }
  return out;
}

export function stepCycleValue(
  steps: CycleStep[],
  currentRaw: string | undefined,
  dir: 1 | -1 = 1
): { next: CycleStep; prevLabel: string } {
  const cur = (currentRaw || '').trim().toLowerCase();
  let idx = steps.findIndex((s) => s.value.toLowerCase() === cur);
  if (idx === -1 && cur) {
    const curNum = parseFloat(cur);
    if (Number.isFinite(curNum)) {
      let bestDist = Infinity;
      steps.forEach((s, i) => {
        const sNum = parseFloat(s.value);
        if (!Number.isFinite(sNum)) return;
        const dist = Math.abs(sNum - curNum);
        if (dist < bestDist) {
          bestDist = dist;
          idx = i;
        }
      });
    }
  }
  const prevLabel = idx >= 0 ? steps[idx].label : cur ? cur.replace('9999px', 'full') : 'auto';
  const nextIdx =
    idx < 0
      ? dir === 1
        ? 1 % steps.length
        : steps.length - 1
      : (idx + dir + steps.length) % steps.length;
  return { next: steps[nextIdx], prevLabel };
}
