/**
 * OS-aware keyboard shortcut formatter.
 * Translates canonical shortcut tokens (`Mod`, `Alt`, `Shift`, `Ctrl`, `Meta`)
 * into platform-native glyph or text combinations (`⌘K` vs `Ctrl+K`,
 * `⌥⌘V` vs `Ctrl+Alt+V`, `⇧⌘G` vs `Ctrl+Shift+G`).
 */

interface NavigatorWithUAData extends Navigator {
  userAgentData?: {
    platform?: string;
  };
}

export function isMacPlatform(platformOverride?: string): boolean {
  if (typeof platformOverride === 'string') {
    return /mac|iphone|ipad|ipod/i.test(platformOverride);
  }
  if (typeof navigator === 'undefined') {
    return false;
  }
  const nav = navigator as NavigatorWithUAData;
  const raw =
    nav.userAgentData?.platform ||
    nav.platform ||
    nav.userAgent ||
    '';
  return /mac|iphone|ipad|ipod/i.test(raw);
}

type CanonicalModifier = 'ctrl' | 'alt' | 'shift' | 'mod' | 'meta';

function normalizeToken(raw: string): CanonicalModifier | string {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  if (lower === 'mod' || lower === 'cmd' || lower === 'command' || trimmed === '⌘') return 'mod';
  if (lower === 'ctrl' || lower === 'control' || trimmed === '⌃') return 'ctrl';
  if (lower === 'alt' || lower === 'opt' || lower === 'option' || trimmed === '⌥') return 'alt';
  if (lower === 'shift' || trimmed === '⇧') return 'shift';
  if (lower === 'meta' || lower === 'win' || lower === 'super') return 'meta';
  return trimmed;
}

const MAC_ORDER: CanonicalModifier[] = ['ctrl', 'alt', 'shift', 'mod', 'meta'];
const NON_MAC_ORDER: CanonicalModifier[] = ['mod', 'ctrl', 'alt', 'shift', 'meta'];

const MAC_LABELS: Record<CanonicalModifier, string> = {
  ctrl: '⌃',
  alt: '⌥',
  shift: '⇧',
  mod: '⌘',
  meta: '⌘',
};

const NON_MAC_LABELS: Record<CanonicalModifier, string> = {
  mod: 'Ctrl',
  ctrl: 'Ctrl',
  alt: 'Alt',
  shift: 'Shift',
  meta: 'Meta',
};

export function formatShortcut(combo: string, isMac: boolean = isMacPlatform()): string {
  if (!combo) return '';
  const parts = combo
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return '';

  const mods = new Set<CanonicalModifier>();
  const keys: string[] = [];

  for (const part of parts) {
    const token = normalizeToken(part);
    if (
      token === 'mod' ||
      token === 'ctrl' ||
      token === 'alt' ||
      token === 'shift' ||
      token === 'meta'
    ) {
      mods.add(token);
    } else {
      keys.push(token);
    }
  }

  // Deduplicate Ctrl/Mod on non-Mac and Mod/Meta everywhere
  if (!isMac && mods.has('mod') && mods.has('ctrl')) {
    mods.delete('ctrl');
  }
  if (mods.has('mod') && mods.has('meta')) {
    mods.delete('meta');
  }

  const order = isMac ? MAC_ORDER : NON_MAC_ORDER;
  const labels = isMac ? MAC_LABELS : NON_MAC_LABELS;
  const formattedMods = order.filter((m) => mods.has(m)).map((m) => labels[m]);

  if (isMac) {
    return [...formattedMods, ...keys].join('');
  }
  return [...formattedMods, ...keys].join('+');
}
