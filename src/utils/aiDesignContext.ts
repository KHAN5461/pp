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

export interface ParentContextSummary {
  display: string;
  flexDirection: string;
  gridTemplateColumns?: string;
  gap?: string;
  overflow?: string;
  padding?: string;
  size?: string;
}

export interface SiblingStyleSummary {
  tag: string;
  height?: string;
  borderRadius?: string;
  border?: string;
  fontSize?: string;
  fontWeight?: string;
  padding?: string;
  backgroundColor?: string;
}

export interface CompactDesignContext {
  designContext: string;
  childSlots: ChildSlotSummary[];
  polarity: 'dark' | 'light';
  parentContext?: ParentContextSummary;
  siblingStyle?: SiblingStyleSummary;
  repoClasses: string[];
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

const SEMANTIC_TW_RE =
  /^(bg-|text-|border-|ring-|rounded|gap-|p[xytrbl]?-|m[xytrbl]?-|shadow|font-|tracking-|leading-|flex|grid|items-|justify-)/;

function collectParentContext(rootEl: HTMLElement | null): ParentContextSummary | undefined {
  const parent = rootEl?.parentElement;
  if (!parent || typeof window === 'undefined') return undefined;
  const cs = window.getComputedStyle(parent);
  const rect = parent.getBoundingClientRect?.();
  return {
    display: cs.display,
    flexDirection: cs.flexDirection,
    ...(cs.gridTemplateColumns && cs.gridTemplateColumns !== 'none'
      ? { gridTemplateColumns: cs.gridTemplateColumns }
      : {}),
    ...(cs.gap && cs.gap !== 'normal' && cs.gap !== '0px' ? { gap: cs.gap } : {}),
    ...(cs.overflow && cs.overflow !== 'visible' ? { overflow: cs.overflow } : {}),
    ...(cs.padding && cs.padding !== '0px' ? { padding: cs.padding } : {}),
    ...(rect && rect.width > 0 ? { size: `${Math.round(rect.width)}x${Math.round(rect.height)}px` } : {}),
  };
}

function collectSiblingStyle(rootEl: HTMLElement | null): SiblingStyleSummary | undefined {
  const parent = rootEl?.parentElement;
  if (!rootEl || !parent || typeof window === 'undefined') return undefined;
  const sibling = Array.from(parent.children).find(
    (c): c is HTMLElement =>
      c !== rootEl &&
      c instanceof HTMLElement &&
      !c.closest('[data-morph-ignore="true"]') &&
      (c.tagName === rootEl.tagName || c.getAttribute('role') === rootEl.getAttribute('role'))
  );
  if (!sibling) return undefined;
  const cs = window.getComputedStyle(sibling);
  const rect = sibling.getBoundingClientRect?.();
  return {
    tag: sibling.tagName.toLowerCase(),
    ...(rect && rect.height > 0 ? { height: `${Math.round(rect.height)}px` } : {}),
    ...(cs.borderRadius && cs.borderRadius !== '0px' ? { borderRadius: cs.borderRadius } : {}),
    ...(cs.borderWidth && cs.borderWidth !== '0px' ? { border: `${cs.borderWidth} ${rgbToHexShort(cs.borderColor)}` } : {}),
    fontSize: cs.fontSize,
    fontWeight: cs.fontWeight,
    ...(cs.padding && cs.padding !== '0px' ? { padding: cs.padding } : {}),
    ...(cs.backgroundColor && cs.backgroundColor !== 'rgba(0, 0, 0, 0)'
      ? { backgroundColor: rgbToHexShort(cs.backgroundColor) }
      : {}),
  };
}

function collectRepoClasses(rootEl: HTMLElement | null): string[] {
  if (typeof document === 'undefined') return [];
  const scope = rootEl?.parentElement?.parentElement || document.body;
  if (!scope) return [];
  const nodes = scope.querySelectorAll<HTMLElement>('[class]');
  const counts = new Map<string, number>();
  const limit = Math.min(nodes.length, 120);
  for (let i = 0; i < limit; i++) {
    const el = nodes[i];
    if (el.closest('[data-morph-ignore="true"]')) continue;
    const raw = typeof el.className === 'string' ? el.className : '';
    for (const token of raw.split(/\s+/)) {
      if (!token || token.length > 40 || !SEMANTIC_TW_RE.test(token)) continue;
      counts.set(token, (counts.get(token) ?? 0) + 1);
    }
  }
  const prioritize = (cls: string) =>
    /^(bg-card|bg-background|bg-muted|text-foreground|text-muted-foreground|border-border|ring-)/.test(cls)
      ? 100
      : 0;
  return Array.from(counts.entries())
    .sort((a, b) => b[1] + prioritize(b[0]) - (a[1] + prioritize(a[0])))
    .slice(0, 22)
    .map(([cls]) => cls);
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

  const parentContext = collectParentContext(rootEl);
  if (parentContext) {
    lines.push(
      `Parent Constraints: display=${parentContext.display}, dir=${parentContext.flexDirection}${
        parentContext.gridTemplateColumns ? `, cols=${parentContext.gridTemplateColumns}` : ''
      }${parentContext.gap ? `, gap=${parentContext.gap}` : ''}${
        parentContext.overflow ? `, overflow=${parentContext.overflow}` : ''
      }`
    );
  }

  const siblingStyle = collectSiblingStyle(rootEl);
  if (siblingStyle) {
    lines.push(
      `Sibling Mirror (<${siblingStyle.tag}>): h=${siblingStyle.height || 'auto'}, r=${
        siblingStyle.borderRadius || '0px'
      }, fs=${siblingStyle.fontSize || 'auto'}, bg=${siblingStyle.backgroundColor || 'transparent'}`
    );
  }

  const repoClasses = collectRepoClasses(rootEl);
  if (repoClasses.length > 0) {
    lines.push(`Repo Tailwind Vocabulary: ${repoClasses.join(' ')}`);
  }

  return {
    designContext: lines.join('\n'),
    childSlots,
    polarity,
    ...(parentContext ? { parentContext } : {}),
    ...(siblingStyle ? { siblingStyle } : {}),
    repoClasses,
  };
}
