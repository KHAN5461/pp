export const STYLE_CLIPBOARD_KEYS = [
  'fontFamily',
  'fontSize',
  'fontWeight',
  'lineHeight',
  'letterSpacing',
  'color',
  'backgroundColor',
  'borderWidth',
  'borderStyle',
  'borderColor',
  'borderRadius',
  'boxShadow',
] as const;

export type StyleClipboardKey = (typeof STYLE_CLIPBOARD_KEYS)[number];

export interface CopiedStyleTokens {
  sourceLabel: string;
  tokens: Partial<Record<StyleClipboardKey, string>>;
  copiedAt: number;
}

let inMemoryStyleClipboard: CopiedStyleTokens | null = null;

/**
 * Extracts typography, background, text color, border, border-radius, and shadow
 * tokens from a live DOM element for Copy Styles (`⌘⌥C`).
 */
export function extractStyleClipboard(
  el: Pick<HTMLElement, 'tagName'> & { style?: Partial<CSSStyleDeclaration> },
  sourceLabel: string,
  win: Pick<Window, 'getComputedStyle'>
): CopiedStyleTokens {
  const cs = win.getComputedStyle(el as HTMLElement);
  const inlineStyle = el.style;
  const tokens: Partial<Record<StyleClipboardKey, string>> = {};
  const borderWidthRaw = (cs.borderWidth ?? '').trim();
  const hasVisibleBorder = Boolean(borderWidthRaw && parseFloat(borderWidthRaw) > 0);

  for (const key of STYLE_CLIPBOARD_KEYS) {
    const raw = (cs[key] ?? '').trim();
    if (!raw || raw === 'none' || raw === 'normal') continue;

    // Skip noisy inherited font-family stacks unless explicitly set inline on the source node.
    if (key === 'fontFamily') {
      const hasInlineFont = Boolean(inlineStyle?.fontFamily && inlineStyle.fontFamily.trim());
      if (!hasInlineFont) continue;
    }

    // Skip border style/color when border width is 0px unless explicitly styled inline.
    if (key === 'borderWidth' && parseFloat(raw) === 0) continue;
    if (
      (key === 'borderStyle' || key === 'borderColor') &&
      !hasVisibleBorder &&
      !(inlineStyle && typeof inlineStyle[key] === 'string' && inlineStyle[key]?.trim())
    ) {
      continue;
    }
    if (key === 'borderStyle' && raw === 'solid' && !hasVisibleBorder) continue;
    if (key === 'borderRadius' && raw === '0px') continue;
    if (key === 'backgroundColor' && (raw === 'rgba(0, 0, 0, 0)' || raw === 'transparent')) continue;
    tokens[key] = raw;
  }

  return {
    sourceLabel: sourceLabel.trim() || el.tagName.toLowerCase(),
    tokens,
    copiedAt: Date.now(),
  };
}

/**
 * Converts a `CopiedStyleTokens` snapshot into a flat `Record<string, string>`
 * suitable for applying as a single undoable `DIRECT` style edit (`⌘⌥V`).
 */
export function styleClipboardToPatch(clipboard: CopiedStyleTokens | null): Record<string, string> {
  if (!clipboard) return {};
  const patch: Record<string, string> = {};
  for (const [k, v] of Object.entries(clipboard.tokens)) {
    if (typeof v === 'string' && v.trim()) {
      patch[k] = v.trim();
    }
  }
  return patch;
}

export function saveStyleClipboard(clipboard: CopiedStyleTokens): void {
  inMemoryStyleClipboard = clipboard;
}

export function loadStyleClipboard(): CopiedStyleTokens | null {
  return inMemoryStyleClipboard;
}

export function clearStyleClipboard(): void {
  inMemoryStyleClipboard = null;
}
