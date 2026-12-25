import type { DesignToken } from '../types/editor';
import { extractHostname, loadDomainBaseline } from './tokenMemory';

export type ChildSlotKind =
  | 'heading'
  | 'subtext'
  | 'primaryButton'
  | 'secondaryButton'
  | 'badge'
  | 'media';

export interface ChildSlotSummary {
  slot: ChildSlotKind;
  vreId?: string;
  selector: string;
  tag: string;
  text: string;
  styles: {
    fontSize?: string;
    fontWeight?: string;
    padding?: string;
    color?: string;
    backgroundColor?: string;
    borderRadius?: string;
  };
}

export interface CompactDesignContext {
  designContext: string;
  childSlots: ChildSlotSummary[];
  polarity: 'dark' | 'light';
}

function parseRgbLuminance(color: string): number | null {
  const m = color.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
  if (!m) return null;
  const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
  if (alpha < 0.1) return null;
  const r = Number(m[1]) / 255;
  const g = Number(m[2]) / 255;
  const b = Number(m[3]) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function rgbToHexShort(raw: string): string {
  const m = raw.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/i);
  if (!m) return raw.trim();
  const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
  if (alpha === 0) return 'transparent';
  const toHex = (n: string) => Math.max(0, Math.min(255, Number(n))).toString(16).padStart(2, '0');
  return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
}

function buildRelativeSelector(el: HTMLElement, rootEl: HTMLElement): string {
  if (el.id) return `#${el.id}`;
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  let guard = 0;
  while (cur && cur !== rootEl && guard < 4) {
    const tag = cur.tagName.toLowerCase();
    const parent: HTMLElement | null = cur.parentElement;
    if (parent) {
      const sameTag = Array.from(parent.children).filter((c) => c.tagName === cur!.tagName);
      if (sameTag.length > 1) {
        parts.unshift(`${tag}:nth-of-type(${sameTag.indexOf(cur) + 1})`);
      } else {
        parts.unshift(tag);
      }
    } else {
      parts.unshift(tag);
    }
    cur = parent;
    guard++;
  }
  return parts.join(' > ') || el.tagName.toLowerCase();
}

let slotCounter = 0;
function getOrTagVreId(el: HTMLElement): string {
  const existing = el.getAttribute('data-vre-id');
  if (existing) return existing;
  slotCounter += 1;
  const id = `vre-slot-${slotCounter}`;
  el.setAttribute('data-vre-id', id);
  return id;
}

function summarizeSlot(
  slot: ChildSlotKind,
  el: HTMLElement,
  rootEl: HTMLElement
): ChildSlotSummary {
  const cs = typeof window !== 'undefined' ? window.getComputedStyle(el) : null;
  const text = (el.innerText || el.textContent || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  const padding = cs
    ? `${cs.paddingTop} ${cs.paddingRight} ${cs.paddingBottom} ${cs.paddingLeft}`
    : undefined;
  return {
    slot,
    vreId: getOrTagVreId(el),
    selector: buildRelativeSelector(el, rootEl),
    tag: el.tagName.toLowerCase(),
    text,
    styles: {
      fontSize: cs?.fontSize,
      fontWeight: cs?.fontWeight,
      padding: padding && padding !== '0px 0px 0px 0px' ? padding : undefined,
      color: cs?.color ? rgbToHexShort(cs.color) : undefined,
      backgroundColor:
        cs?.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)'
          ? rgbToHexShort(cs.backgroundColor)
          : undefined,
      borderRadius: cs?.borderRadius && cs.borderRadius !== '0px' ? cs.borderRadius : undefined,
    },
  };
}

function collectChildSlots(rootEl: HTMLElement | null): ChildSlotSummary[] {
  if (!rootEl || typeof window === 'undefined') return [];
  const slots: ChildSlotSummary[] = [];
  const used = new Set<HTMLElement>();

  const tryPick = (slot: ChildSlotKind, el: HTMLElement | null) => {
    if (!el || el === rootEl || used.has(el) || slots.length >= 6) return;
    if (el.closest('[data-morph-ignore="true"]')) return;
    used.add(el);
    slots.push(summarizeSlot(slot, el, rootEl));
  };

  // 1. Heading
  tryPick('heading', rootEl.querySelector<HTMLElement>('h1, h2, h3, h4'));

  // 2. Subtext / muted lead paragraph
  const paragraphs = Array.from(rootEl.querySelectorAll<HTMLElement>('p')).filter(
    (p) => !used.has(p) && (p.textContent || '').trim().length > 10
  );
  tryPick('subtext', paragraphs[0] ?? null);

  // 3. Primary & Secondary buttons / CTAs
  const ctas = Array.from(
    rootEl.querySelectorAll<HTMLElement>('button, a[role="button"], a')
  ).filter((el) => {
    if (used.has(el) || el.closest('[data-morph-ignore="true"]')) return false;
    const text = (el.textContent || '').trim();
    return text.length > 0 && text.length <= 40;
  });
  tryPick('primaryButton', ctas[0] ?? null);
  tryPick('secondaryButton', ctas[1] ?? null);

  // 4. Badge / Eyebrow pill
  const badgeCandidate =
    rootEl.querySelector<HTMLElement>('[class*="badge"], [class*="pill"], [class*="eyebrow"]') ||
    Array.from(rootEl.querySelectorAll<HTMLElement>('span')).find((sp) => {
      if (used.has(sp)) return false;
      const t = (sp.textContent || '').trim();
      return t.length >= 2 && t.length <= 28 && sp.parentElement === rootEl;
    }) ||
    null;
  tryPick('badge', badgeCandidate);

  // 5. Media (img / large svg)
  const media =
    rootEl.querySelector<HTMLElement>('img') ||
    Array.from(rootEl.querySelectorAll<HTMLElement>('svg')).find((svg) => {
      const r = svg.getBoundingClientRect();
      return r.width >= 32 || r.height >= 32;
    }) ||
    null;
  tryPick('media', media);

  return slots;
}

/**
 * Builds a concise (~20-line) Stitch-style DESIGN.md summary from the live page
 * plus cached domain token baseline, and maps up to 6 semantic child slots.
 */
export function buildCompactDesignContext(
  rootEl: HTMLElement | null,
  designTokens: DesignToken[] = []
): CompactDesignContext {
  const hasDom = typeof window !== 'undefined' && typeof document !== 'undefined';
  const bodyBg = hasDom ? window.getComputedStyle(document.body).backgroundColor : 'rgb(14, 15, 18)';
  const htmlBg = hasDom
    ? window.getComputedStyle(document.documentElement).backgroundColor
    : 'rgb(14, 15, 18)';
  const bodyColor = hasDom ? window.getComputedStyle(document.body).color : 'rgb(245, 245, 247)';
  const bodyFont = hasDom
    ? window.getComputedStyle(document.body).fontFamily.replace(/["']/g, '').split(',')[0].trim()
    : 'Inter';
  const bodySize = hasDom ? window.getComputedStyle(document.body).fontSize : '14px';

  const bgLum = parseRgbLuminance(bodyBg) ?? parseRgbLuminance(htmlBg) ?? 0.05;
  const polarity: 'dark' | 'light' = bgLum < 0.45 ? 'dark' : 'light';

  const hostname = hasDom ? extractHostname(window.location.href) : 'local';
  const baseline = hasDom ? loadDomainBaseline(hostname) : null;

  const h1 = hasDom ? document.querySelector<HTMLElement>('h1') : null;
  const h1Size = h1 ? window.getComputedStyle(h1).fontSize : '32px';

  const colorTokens = designTokens
    .filter((t) => t.category === 'color')
    .slice(0, 8)
    .map((t) => `${t.name}: ${t.value}`);

  const radiusTokens =
    baseline?.radii.length
      ? baseline.radii.slice(0, 5)
      : designTokens
          .filter((t) => t.category === 'radius')
          .slice(0, 5)
          .map((t) => t.value);

  const lines: string[] = [
    `# DESIGN CONTEXT (${polarity.toUpperCase()} theme · ${hostname})`,
    `Surface: ${rgbToHexShort(bodyBg)} | Primary Ink: ${rgbToHexShort(bodyColor)}`,
    `Typography: ${bodyFont || 'Inter'} | Body: ${bodySize} | H1: ${h1Size}`,
    `Spacing Scale: 4px, 8px, 12px, 16px, 24px, 32px`,
    `Radii Scale: ${radiusTokens.length > 0 ? radiusTokens.join(', ') : '6px, 8px, 12px, 16px, 9999px'}`,
  ];

  if (baseline?.colors.length) {
    lines.push(`Brand Palette: ${baseline.colors.slice(0, 8).join(', ')}`);
  }
  if (colorTokens.length > 0) {
    lines.push(`CSS Vars: ${colorTokens.join(' | ')}`);
  }

  const childSlots = collectChildSlots(rootEl);
  if (childSlots.length > 0) {
    lines.push('Child Slots:');
    for (const slot of childSlots) {
      const styleHints = [
        slot.styles.fontSize,
        slot.styles.fontWeight,
        slot.styles.color,
        slot.styles.backgroundColor,
        slot.styles.borderRadius,
      ]
        .filter(Boolean)
        .join(' ');
      lines.push(
        `- ${slot.slot} (<${slot.tag}>, vreId=${slot.vreId}): "${slot.text}"${styleHints ? ` [${styleHints}]` : ''}`
      );
    }
  }

  return {
    designContext: lines.join('\n'),
    childSlots,
    polarity,
  };
}
