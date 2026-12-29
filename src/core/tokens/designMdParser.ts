import type { DesignToken } from '../../types/editor';

export interface ParsedDesignMdColor {
  name: string;
  hex: string;
}

export interface ParsedDesignMdTokens {
  colors: ParsedDesignMdColor[];
  fonts: string[];
  spacingScale: string[];
  radiiScale: string[];
  version?: string;
  name?: string;
  resolvedRefsCount?: number;
  sections?: string[];
  hasFrontMatter?: boolean;
}

type YamlValue = string | YamlObject;
interface YamlObject {
  [key: string]: YamlValue;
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
  return (
    cleaned
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 32) || fallback
  );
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
      .replace(/^['"`]+|['"`]+$/g, '')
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

function stripYamlQuotes(value: string): string {
  const trimmed = value.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"') && trimmed.length >= 2) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'") && trimmed.length >= 2)
  ) {
    return trimmed.slice(1, -1).trim();
  }
  // Strip trailing inline YAML comment when not inside quotes
  const hashIdx = trimmed.indexOf(' #');
  return hashIdx >= 0 ? trimmed.slice(0, hashIdx).trim() : trimmed;
}

/**
 * Extracts raw YAML front-matter (between opening and closing `---` lines)
 * and the remaining Markdown body. Zero external dependencies.
 */
export function extractYamlFrontMatter(markdown: string): {
  yamlText: string | null;
  body: string;
  tree: YamlObject;
} {
  const match = markdown.match(/^\uFEFF?\s*---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!match) {
    return { yamlText: null, body: markdown, tree: {} };
  }
  const yamlText = match[1];
  const body = markdown.slice(match[0].length);
  const root: YamlObject = {};
  const stack: Array<{ indent: number; obj: YamlObject }> = [{ indent: -1, obj: root }];

  for (const rawLine of yamlText.split(/\r?\n/)) {
    if (!rawLine.trim() || rawLine.trim().startsWith('#')) continue;
    const lineMatch = rawLine.match(/^(\s*)([a-zA-Z0-9_.-]+)\s*:\s*(.*)$/);
    if (!lineMatch) continue;
    const indent = lineMatch[1].replace(/\t/g, '  ').length;
    const key = lineMatch[2].trim();
    const rawVal = lineMatch[3];

    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) {
      stack.pop();
    }
    const parent = stack[stack.length - 1].obj;

    if (!rawVal.trim()) {
      const child: YamlObject = {};
      parent[key] = child;
      stack.push({ indent, obj: child });
    } else {
      parent[key] = stripYamlQuotes(rawVal);
    }
  }

  return { yamlText, body, tree: root };
}

function flattenYamlTree(tree: YamlObject, prefix = '', out: Record<string, string> = {}): Record<string, string> {
  for (const [key, val] of Object.entries(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    if (typeof val === 'string') {
      out[path] = val;
    } else {
      flattenYamlTree(val, path, out);
    }
  }
  return out;
}

/**
 * Resolves `{path.to.token}` dot-path token references safely with cycle protection.
 */
export function resolveDesignTokenRef(
  value: string,
  flatTokens: Record<string, string>,
  depth = 0,
  visited = new Set<string>()
): { value: string; resolvedCount: number } {
  if (depth > 8 || !value.includes('{')) {
    return { value, resolvedCount: 0 };
  }
  let resolvedCount = 0;
  const replaced = value.replace(/\{([a-zA-Z0-9_.-]+)\}/g, (full, path: string) => {
    const key = path.trim();
    if (visited.has(key) || !(key in flatTokens)) return full;
    visited.add(key);
    resolvedCount += 1;
    const nested = resolveDesignTokenRef(flatTokens[key], flatTokens, depth + 1, new Set(visited));
    resolvedCount += nested.resolvedCount;
    return nested.value;
  });
  return { value: replaced, resolvedCount };
}

/**
 * Resolves every `{path.to.token}` reference in a flat token map.
 */
export function resolveYamlTokenMap(tree: YamlObject): {
  resolved: Record<string, string>;
  resolvedRefsCount: number;
} {
  const flat = flattenYamlTree(tree);
  const resolved: Record<string, string> = {};
  let resolvedRefsCount = 0;
  for (const [k, v] of Object.entries(flat)) {
    const res = resolveDesignTokenRef(v, flat, 0, new Set([k]));
    resolved[k] = res.value;
    resolvedRefsCount += res.resolvedCount;
  }
  return { resolved, resolvedRefsCount };
}

/**
 * Returns the ordered Markdown `##` section headings present in a DESIGN.md file.
 */
export function listDesignMdSections(markdown: string): string[] {
  const { body } = extractYamlFrontMatter(markdown);
  const sections: string[] = [];
  for (const rawLine of body.split(/\r?\n/)) {
    const m = rawLine.trim().match(/^##\s+(.+)$/);
    if (m && m[1].trim()) {
      sections.push(m[1].trim());
    }
  }
  return sections;
}

/**
 * Parses hex color palettes, font family names, and spacing/radius scale tokens
 * from any dual-layer Google Stitch / `@google/design.md` file (with YAML front-matter
 * and `{path.to.token}` dot-path references) or plain hand-written `DESIGN.md`.
 */
export function parseDesignMdTokens(markdown: string): ParsedDesignMdTokens {
  const empty: ParsedDesignMdTokens = {
    colors: [],
    fonts: [],
    spacingScale: [],
    radiiScale: [],
  };
  if (typeof markdown !== 'string' || !markdown.trim()) return empty;

  const { yamlText, body, tree } = extractYamlFrontMatter(markdown);
  const hasFrontMatter = Boolean(yamlText);

  const colors: ParsedDesignMdColor[] = [];
  const seenHex = new Set<string>();
  const fonts: string[] = [];
  const seenFonts = new Set<string>();
  const spacingScale: string[] = [];
  const seenSpacing = new Set<string>();
  const radiiScale: string[] = [];
  const seenRadii = new Set<string>();

  let version: string | undefined;
  let name: string | undefined;
  let resolvedRefsCount = 0;

  // 0. Parse dual-layer YAML front-matter first & resolve `{path.to.token}` references
  if (hasFrontMatter) {
    const { resolved, resolvedRefsCount: refCount } = resolveYamlTokenMap(tree);
    resolvedRefsCount = refCount;
    if (resolved.version) version = resolved.version;
    if (resolved.name) name = resolved.name;

    for (const [path, val] of Object.entries(resolved)) {
      const lowerPath = path.toLowerCase();
      if (lowerPath.startsWith('colors.') || lowerPath.startsWith('color.')) {
        const hex = normalizeHex(val);
        if (hex && !seenHex.has(hex) && colors.length < 16) {
          seenHex.add(hex);
          const tokenKey = path.split('.').slice(1).join('-');
          colors.push({
            name: slugTokenName(tokenKey, `color-${colors.length + 1}`),
            hex,
          });
        }
      } else if (
        lowerPath.startsWith('typography.') ||
        lowerPath.startsWith('fonts.') ||
        lowerPath.startsWith('font.')
      ) {
        if (!/ratio|weight|size|line/i.test(lowerPath)) {
          for (const f of extractFontCandidates(val)) {
            pushUnique(fonts, seenFonts, f, 6);
          }
        }
      } else if (lowerPath.startsWith('rounded.') || lowerPath.startsWith('radii.') || lowerPath.startsWith('radius.')) {
        const unitMatch = val.match(/\b(\d+(?:\.\d+)?(?:px|rem))\b/i);
        if (unitMatch) {
          pushUnique(radiiScale, seenRadii, unitMatch[1].toLowerCase(), 10);
        }
      } else if (lowerPath.startsWith('spacing.') || lowerPath.startsWith('space.')) {
        const unitMatch = val.match(/\b(\d+(?:\.\d+)?(?:px|rem))\b/i);
        if (unitMatch) {
          pushUnique(spacingScale, seenSpacing, unitMatch[1].toLowerCase(), 12);
        }
      }
    }
  }

  const lines = body.split(/\r?\n/);
  const sections: string[] = [];
  let section: 'none' | 'color' | 'font' | 'spacing' | 'radius' | 'both-scales' = 'none';

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    // Detect markdown heading sections
    const h2Match = line.match(/^##\s+(.+)$/);
    if (h2Match && h2Match[1].trim()) {
      sections.push(h2Match[1].trim());
    }
    const headingMatch = line.match(/^#{1,4}\s+(.+)$/);
    if (headingMatch) {
      const h = headingMatch[1].toLowerCase();
      if (/color|palette|surface|theme|swatch/.test(h)) section = 'color';
      else if (/font|typograph|type\b/.test(h)) section = 'font';
      else if (/spac|rhythm|grid/.test(h) && /radi|corner|round|shape/.test(h)) section = 'both-scales';
      else if (/radi|corner|round|shape/.test(h)) section = 'radius';
      else if (/spac|rhythm|padding|gap|layout/.test(h)) section = 'spacing';
      else section = 'none';
      continue;
    }

    // 1. Hex colors (supports tables, CSS vars, bullet lists, and inline prose)
    const hexMatches = line.matchAll(/#([0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g);
    for (const m of hexMatches) {
      const hex = normalizeHex(m[0]);
      if (!hex || seenHex.has(hex) || colors.length >= 16) continue;
      seenHex.add(hex);

      let tokenName = '';
      const before = line.slice(0, m.index ?? 0);
      const cssVarMatch = before.match(/--([a-zA-Z0-9-_]+)\s*:\s*$/);
      const tableMatch = line.match(/^\|\s*([^|]+?)\s*\|/);
      const labelMatch = before.match(/(?:^|[-*•|])\s*`?\**([a-zA-Z][a-zA-Z0-9 _/-]{1,30}?)\**`?\s*[:=—–-]\s*$/);

      if (cssVarMatch) tokenName = slugTokenName(cssVarMatch[1], `color-${colors.length + 1}`);
      else if (labelMatch) tokenName = slugTokenName(labelMatch[1], `color-${colors.length + 1}`);
      else if (tableMatch && !tableMatch[1].includes('#')) {
        tokenName = slugTokenName(tableMatch[1], `color-${colors.length + 1}`);
      } else {
        tokenName = `color-${colors.length + 1}`;
      }
      colors.push({ name: tokenName, hex });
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
        const lower = line.toLowerCase();
        const rIdx = lower.search(/\b(?:radius|radii|rounded|corner|border-radius)\b/);
        const sIdx = lower.search(/\b(?:spacing|space|padding|gap|rhythm|margin)\b/);
        if (rIdx >= 0 && sIdx >= 0 && rIdx !== sIdx) {
          const splitAt = Math.max(rIdx, sIdx);
          const firstUnits = Array.from(
            line.slice(0, splitAt).matchAll(/\b(\d+(?:\.\d+)?(?:px|rem))\b/gi)
          ).map((m) => m[1].toLowerCase());
          const secondUnits = Array.from(
            line.slice(splitAt).matchAll(/\b(\d+(?:\.\d+)?(?:px|rem))\b/gi)
          ).map((m) => m[1].toLowerCase());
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

  const result: ParsedDesignMdTokens = { colors, fonts, spacingScale, radiiScale };
  if (hasFrontMatter) {
    result.hasFrontMatter = true;
    if (version) result.version = version;
    if (name) result.name = name;
    if (resolvedRefsCount > 0) result.resolvedRefsCount = resolvedRefsCount;
  }
  if (sections.length > 0) {
    result.sections = sections;
  }
  return result;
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
    addToken({
      name: `--imported-space-${s.replace(/[^a-z0-9]/gi, '')}`,
      value: s,
      category: 'spacing',
    });
  }
  for (const r of parsed.radiiScale) {
    addToken({
      name: `--imported-radius-${r.replace(/[^a-z0-9]/gi, '')}`,
      value: r,
      category: 'radius',
    });
  }
  for (const t of existing) {
    addToken(t);
  }

  return imported;
}
