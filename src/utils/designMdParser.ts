import type { DesignToken } from '../types/editor';

export interface ParsedDesignMdColor {
  name: string;
  hex: string;
}

export interface ParsedDesignMdTokens {
  colors: ParsedDesignMdColor[];
  fonts: string[];
  spacingScale: string[];
  radiiScale: string[];
}

function normalizeHex(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(cleaned)) {
    const [r, g, b] = cleaned.split('');
    return `#${r}${r}${g}${g}${b}${b}`.toUpperCase();
  }
  if (/^[0-9a-fA-F]{6}$/.test(cleaned)) {
    return `#${cleaned.toUpperCase()}`;
  }
  return null;
}

function slugTokenName(raw: string, fallback: string): string {
  const cleaned = raw
    .trim()
    .replace(/^[-*•\d.)\s]+/, '')
    .replace(/^--/, '')
    .replace(/[`*_]/g, '')
    .replace(/[:=].*$/, '')
    .trim();
  if (!cleaned) return fallback;
  return cleaned
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32) || fallback;
}

const GENERIC_FONT_KEYWORDS = new Set([
  'sans-serif',
  'serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-sans-serif',
  'ui-serif',
  'ui-monospace',
  'inherit',
  'initial',
  'unset',
  'normal',
  'none',
]);

function extractFontCandidates(value: string): string[] {
  const out: string[] = [];
  for (const part of value.split(',')) {
    const cleaned = part
      .trim()
      .replace(/^['"`]+|['"`]+$/g, '')
      .replace(/\s*\(.*?\)\s*/g, '')
      .replace(/\s*(?:·|\||\/|—|–).*$/, '')
      .trim();
    if (!cleaned) continue;
    if (cleaned.length < 2 || cleaned.length > 42) continue;
    if (/^\d/.test(cleaned)) continue;
    if (GENERIC_FONT_KEYWORDS.has(cleaned.toLowerCase())) continue;
    if (!/[a-zA-Z]/.test(cleaned)) continue;
    out.push(cleaned);
  }
  return out;
}

function pushUnique(target: string[], seen: Set<string>, value: string, limit: number): void {
  const key = value.toLowerCase();
  if (!value || seen.has(key) || target.length >= limit) return;
  seen.add(key);
  target.push(value);
}

/**
 * Parses hex color palettes, font family names, and spacing/radius scale tokens
 * from any Stitch-exported or hand-written `DESIGN.md` markdown file.
 */
export function parseDesignMdTokens(markdown: string): ParsedDesignMdTokens {
  const empty: ParsedDesignMdTokens = {
    colors: [],
    fonts: [],
    spacingScale: [],
    radiiScale: [],
  };
  if (typeof markdown !== 'string' || !markdown.trim()) return empty;

  const colors: ParsedDesignMdColor[] = [];
  const seenHex = new Set<string>();
  const fonts: string[] = [];
  const seenFonts = new Set<string>();
  const spacingScale: string[] = [];
  const seenSpacing = new Set<string>();
  const radiiScale: string[] = [];
  const seenRadii = new Set<string>();

  const lines = markdown.split(/\r?\n/);
  let section: 'none' | 'color' | 'font' | 'spacing' | 'radius' | 'both-scales' = 'none';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Detect markdown heading sections
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      const h = headingMatch[1].toLowerCase();
      if (/color|palette|surface|theme|swatch/.test(h)) section = 'color';
      else if (/font|typograph|type\b/.test(h)) section = 'font';
      else if (/spac|rhythm|grid/.test(h) && /radi|corner|round/.test(h)) section = 'both-scales';
      else if (/radi|corner|round/.test(h)) section = 'radius';
      else if (/spac|rhythm|padding|gap/.test(h)) section = 'spacing';
      else section = 'none';
      continue;
    }

    // 1. Hex colors (supports tables, CSS vars, bullet lists, and inline prose)
    const hexMatches = line.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g);
    for (const m of hexMatches) {
      const hex = normalizeHex(m[0]);
      if (!hex || seenHex.has(hex) || colors.length >= 16) continue;
      seenHex.add(hex);

      // Try extracting a friendly name before the hex on the same line
      let name = '';
      const before = line.slice(0, m.index ?? 0);
      const cssVarMatch = before.match(/--([a-zA-Z0-9-_]+)\s*:\s*$/);
      const tableMatch = line.match(/^\|\s*([^|]+?)\s*\|/);
      const labelMatch = before.match(/(?:^|[-*•|])\s*`?\**([a-zA-Z][a-zA-Z0-9 _/-]{1,30}?)\**`?\s*[:=—–-]\s*$/);

      if (cssVarMatch) name = slugTokenName(cssVarMatch[1], `color-${colors.length + 1}`);
      else if (labelMatch) name = slugTokenName(labelMatch[1], `color-${colors.length + 1}`);
      else if (tableMatch && !tableMatch[1].includes('#')) {
        name = slugTokenName(tableMatch[1], `color-${colors.length + 1}`);
      } else {
        name = `color-${colors.length + 1}`;
      }
      colors.push({ name, hex });
    }

    // 2. Font families (CSS font-family, labeled Font/Display/Body/Mono, or typography table rows)
    const cssFontMatch = line.match(/font-family\s*:\s*([^;]+)/i);
    if (cssFontMatch) {
      for (const f of extractFontCandidates(cssFontMatch[1])) {
        pushUnique(fonts, seenFonts, f, 6);
      }
    } else if (
      section === 'font' ||
      /^(?:[-*•]\s*)?(?:\*\*)?(?:primary|heading|display|body|mono|code|font)(?:\s+font)?(?:\*\*)?\s*:/i.test(line)
    ) {
      const kv = line.match(/^[^:|]*:\s*(.+)$/);
      const tableCols = line.startsWith('|')
        ? line
            .split('|')
            .map((c) => c.trim())
            .filter(Boolean)
        : null;
      if (tableCols && tableCols.length >= 2 && !/^-+$/.test(tableCols[0])) {
        const fontCell = tableCols[1];
        if (!/^font(\s+family)?$/i.test(fontCell)) {
          for (const f of extractFontCandidates(fontCell)) {
            pushUnique(fonts, seenFonts, f, 6);
          }
        }
      } else if (kv) {
        for (const f of extractFontCandidates(kv[1])) {
          pushUnique(fonts, seenFonts, f, 6);
        }
      }
    }

    // 3. Spacing and radius scale tokens
    const isRadiusLine =
      section === 'radius' || /\b(?:radius|radii|rounded|corner|border-radius)\b/i.test(line);
    const isSpacingLine =
      section === 'spacing' || /\b(?:spacing|space|padding|gap|rhythm|margin)\b/i.test(line);

    const units = Array.from(line.matchAll(/\b(\d+(?:\.\d+)?(?:px|rem))\b/gi)).map((m) =>
      m[1].toLowerCase()
    );
    if (units.length > 0) {
      if (isRadiusLine && !isSpacingLine) {
        for (const u of units) pushUnique(radiiScale, seenRadii, u, 10);
      } else if (isSpacingLine && !isRadiusLine) {
        for (const u of units) pushUnique(spacingScale, seenSpacing, u, 12);
      } else if (isRadiusLine && isSpacingLine) {
        // Split inline "Spacing: 4px, 8px | Radii: 12px" lines cleanly
        const lower = line.toLowerCase();
        const rIdx = lower.search(/\b(?:radius|radii|rounded|corner|border-radius)\b/);
        const sIdx = lower.search(/\b(?:spacing|space|padding|gap|rhythm|margin)\b/);
        if (rIdx >= 0 && sIdx >= 0 && rIdx !== sIdx) {
          const splitAt = Math.max(rIdx, sIdx);
          const firstUnits = Array.from(line.slice(0, splitAt).matchAll(/\b(\d+(?:\.\d+)?(?:px|rem))\b/gi)).map(
            (m) => m[1].toLowerCase()
          );
          const secondUnits = Array.from(line.slice(splitAt).matchAll(/\b(\d+(?:\.\d+)?(?:px|rem))\b/gi)).map(
            (m) => m[1].toLowerCase()
          );
          if (sIdx < rIdx) {
            for (const u of firstUnits) pushUnique(spacingScale, seenSpacing, u, 12);
            for (const u of secondUnits) pushUnique(radiiScale, seenRadii, u, 10);
          } else {
            for (const u of firstUnits) pushUnique(radiiScale, seenRadii, u, 10);
            for (const u of secondUnits) pushUnique(spacingScale, seenSpacing, u, 12);
          }
        }
      } else if (section === 'both-scales') {
        for (const u of units) pushUnique(spacingScale, seenSpacing, u, 12);
      }
    }
  }

  return { colors, fonts, spacingScale, radiiScale };
}

/**
 * Converts parsed DESIGN.md tokens into Morph's shared `DesignToken[]` format
 * and merges them ahead of existing scanned page tokens without duplicates.
 */
export function mergeImportedDesignTokens(
  parsed: ParsedDesignMdTokens,
  existing: DesignToken[] = []
): DesignToken[] {
  const imported: DesignToken[] = [];
  const seenKey = new Set<string>();

  const addToken = (token: DesignToken) => {
    const key = `${token.category}:${token.value.toLowerCase()}`;
    if (seenKey.has(key)) return;
    seenKey.add(key);
    imported.push(token);
  };

  for (const c of parsed.colors) {
    addToken({ name: `--imported-${c.name}`, value: c.hex, category: 'color' });
  }
  for (const s of parsed.spacingScale) {
    addToken({ name: `--imported-space-${s.replace(/[^a-z0-9]/gi, '')}`, value: s, category: 'spacing' });
  }
  for (const r of parsed.radiiScale) {
    addToken({ name: `--imported-radius-${r.replace(/[^a-z0-9]/gi, '')}`, value: r, category: 'radius' });
  }
  for (const t of existing) {
    addToken(t);
  }

  return imported;
}
