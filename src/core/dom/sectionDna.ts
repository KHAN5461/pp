import { safeLocalStorageGet, safeLocalStorageSet } from '../../utils/safeStorage';
import type { StructuralOp } from '../ai/structuralMorph';

export interface SectionDnaChildRatio {
  gridColumn?: string;
  gridRow?: string;
  flex?: string;
  padding?: string;
  borderRadius?: string;
}

export interface SectionDnaTypography {
  role: 'heading' | 'body' | 'label';
  fontSize?: string;
  fontWeight?: string;
  lineHeight?: string;
  letterSpacing?: string;
}

/**
 * Content-stripped structural blueprint extracted from a DOM section.
 * Intentionally stores zero text content, zero image URLs, and zero links.
 */
export interface SectionDnaBlueprint {
  id: string;
  name: string;
  display: string;
  flexDirection?: string;
  gridTemplateColumns?: string;
  gap?: string;
  padding?: string;
  alignItems?: string;
  justifyContent?: string;
  maxWidth?: string;
  borderRadius?: string;
  childCount: number;
  childRatios: SectionDnaChildRatio[];
  typographyScale: SectionDnaTypography[];
  capturedAt: number;
}

export const SECTION_DNA_STORAGE_KEY = 'morph_section_dna_v1';
export const SECTION_DNA_UPDATED_EVENT = 'morph:section-dna-updated';

function cleanCssVal(val?: string | null): string | undefined {
  const trimmed = (val ?? '').trim();
  if (!trimmed || trimmed === 'none' || trimmed === 'normal' || trimmed === 'auto') {
    return undefined;
  }
  // Never store URLs or image data inside Section DNA
  if (/url\s*\(|https?:\/\/|data:/i.test(trimmed)) return undefined;
  return trimmed;
}

/**
 * Extracts a content-stripped structural DNA blueprint from a live element.
 * Contains only layout, spacing, column ratio, and typography scale metadata —
 * zero third-party text, image URLs, or hrefs.
 */
export function extractSectionDna(
  el: HTMLElement,
  name = 'Grabbed Section',
  win: Window = typeof window !== 'undefined' ? window : ({} as Window)
): SectionDnaBlueprint {
  const cs = typeof win.getComputedStyle === 'function' ? win.getComputedStyle(el) : null;
  const children = Array.from(el.children).filter(
    (c): c is HTMLElement => c instanceof HTMLElement && !c.hasAttribute('data-morph-ignore')
  );

  const childRatios: SectionDnaChildRatio[] = children.slice(0, 8).map((child) => {
    const ccs = typeof win.getComputedStyle === 'function' ? win.getComputedStyle(child) : null;
    const ratio: SectionDnaChildRatio = {};
    const gc = cleanCssVal(ccs?.gridColumn);
    const gr = cleanCssVal(ccs?.gridRow);
    const fl = cleanCssVal(ccs?.flex);
    const pd = cleanCssVal(ccs?.padding);
    const br = cleanCssVal(ccs?.borderRadius);
    if (gc) ratio.gridColumn = gc;
    if (gr) ratio.gridRow = gr;
    if (fl && fl !== '0 1 auto') ratio.flex = fl;
    if (pd && pd !== '0px') ratio.padding = pd;
    if (br && br !== '0px') ratio.borderRadius = br;
    return ratio;
  });

  const typographyScale: SectionDnaTypography[] = [];
  const headingEl = el.querySelector<HTMLElement>('h1, h2, h3, h4');
  const bodyEl = el.querySelector<HTMLElement>('p');
  const labelEl = el.querySelector<HTMLElement>('button, a, span');

  const pushTypo = (role: SectionDnaTypography['role'], node: HTMLElement | null) => {
    if (!node || typeof win.getComputedStyle !== 'function') return;
    const tcs = win.getComputedStyle(node);
    typographyScale.push({
      role,
      ...(cleanCssVal(tcs.fontSize) ? { fontSize: cleanCssVal(tcs.fontSize) } : {}),
      ...(cleanCssVal(tcs.fontWeight) ? { fontWeight: cleanCssVal(tcs.fontWeight) } : {}),
      ...(cleanCssVal(tcs.lineHeight) ? { lineHeight: cleanCssVal(tcs.lineHeight) } : {}),
      ...(cleanCssVal(tcs.letterSpacing) ? { letterSpacing: cleanCssVal(tcs.letterSpacing) } : {}),
    });
  };
  pushTypo('heading', headingEl);
  pushTypo('body', bodyEl);
  pushTypo('label', labelEl);

  const safeName = (name || 'Grabbed Section').trim().slice(0, 60) || 'Grabbed Section';

  return {
    id: `dna-${Date.now().toString(36)}`,
    name: safeName,
    display: cs?.display || 'block',
    ...(cleanCssVal(cs?.flexDirection) ? { flexDirection: cleanCssVal(cs?.flexDirection) } : {}),
    ...(cleanCssVal(cs?.gridTemplateColumns) ? { gridTemplateColumns: cleanCssVal(cs?.gridTemplateColumns) } : {}),
    ...(cleanCssVal(cs?.gap) && cs?.gap !== '0px' ? { gap: cleanCssVal(cs?.gap) } : {}),
    ...(cleanCssVal(cs?.padding) && cs?.padding !== '0px' ? { padding: cleanCssVal(cs?.padding) } : {}),
    ...(cleanCssVal(cs?.alignItems) ? { alignItems: cleanCssVal(cs?.alignItems) } : {}),
    ...(cleanCssVal(cs?.justifyContent) ? { justifyContent: cleanCssVal(cs?.justifyContent) } : {}),
    ...(cleanCssVal(cs?.maxWidth) ? { maxWidth: cleanCssVal(cs?.maxWidth) } : {}),
    ...(cleanCssVal(cs?.borderRadius) && cs?.borderRadius !== '0px' ? { borderRadius: cleanCssVal(cs?.borderRadius) } : {}),
    childCount: children.length,
    childRatios,
    typographyScale,
    capturedAt: Date.now(),
  };
}

export function saveSectionDna(
  blueprint: SectionDnaBlueprint,
  storageOverride?: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
): void {
  safeLocalStorageSet(SECTION_DNA_STORAGE_KEY, JSON.stringify(blueprint), storageOverride);
  if (!storageOverride && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(SECTION_DNA_UPDATED_EVENT));
  }
}

export function loadSectionDna(
  storageOverride?: Pick<Storage, 'getItem'>
): SectionDnaBlueprint | null {
  const raw = safeLocalStorageGet(SECTION_DNA_STORAGE_KEY, storageOverride);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<SectionDnaBlueprint>;
    if (!parsed || typeof parsed.display !== 'string' || !Array.isArray(parsed.childRatios)) {
      return null;
    }
    return parsed as SectionDnaBlueprint;
  } catch {
    return null;
  }
}

export function clearSectionDna(
  storageOverride?: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
): void {
  try {
    if (storageOverride) {
      storageOverride.removeItem(SECTION_DNA_STORAGE_KEY);
    } else if (typeof window !== 'undefined') {
      window.localStorage.removeItem(SECTION_DNA_STORAGE_KEY);
      window.dispatchEvent(new CustomEvent(SECTION_DNA_UPDATED_EVENT));
    }
  } catch {
    // ignore storage errors
  }
}

/**
 * Generates reversible `layout` structural ops that remap a target section's
 * container & own child nodes into the grabbed Section DNA blueprint.
 */
export function buildSectionDnaOps(
  targetEl: HTMLElement,
  targetVreId: string,
  dna: SectionDnaBlueprint
): StructuralOp[] {
  const containerStyles: Record<string, string> = {
    display: dna.display,
  };
  if (dna.flexDirection) containerStyles.flexDirection = dna.flexDirection;
  if (dna.gridTemplateColumns) containerStyles.gridTemplateColumns = dna.gridTemplateColumns;
  if (dna.gap) containerStyles.gap = dna.gap;
  if (dna.padding) containerStyles.padding = dna.padding;
  if (dna.alignItems) containerStyles.alignItems = dna.alignItems;
  if (dna.justifyContent) containerStyles.justifyContent = dna.justifyContent;
  if (dna.maxWidth) containerStyles.maxWidth = dna.maxWidth;
  if (dna.borderRadius) containerStyles.borderRadius = dna.borderRadius;

  const children = Array.from(targetEl.children).filter(
    (c): c is HTMLElement => c instanceof HTMLElement && !c.hasAttribute('data-morph-ignore')
  );
  const childStyles: Array<{ vreId: string; styles: Record<string, string> }> = [];

  for (let i = 0; i < Math.min(children.length, dna.childRatios.length); i++) {
    const child = children[i];
    const ratio = dna.childRatios[i];
    const vreId = child.getAttribute('data-vre-id');
    if (!vreId) continue;
    const styles: Record<string, string> = {};
    if (ratio.gridColumn) styles.gridColumn = ratio.gridColumn;
    if (ratio.gridRow) styles.gridRow = ratio.gridRow;
    if (ratio.flex) styles.flex = ratio.flex;
    if (ratio.padding) styles.padding = ratio.padding;
    if (ratio.borderRadius) styles.borderRadius = ratio.borderRadius;
    if (Object.keys(styles).length > 0) {
      childStyles.push({ vreId, styles });
    }
  }

  return [
    {
      kind: 'layout',
      vreId: targetVreId,
      styles: containerStyles,
      ...(childStyles.length > 0 ? { childStyles } : {}),
    },
  ];
}
