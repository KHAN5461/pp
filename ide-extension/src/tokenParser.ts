import type {
  DesignToken,
  MorphSkillScope,
  MorphSkillSource,
  ParsedRepoSkill,
} from './types';

const VALID_SCOPES = new Set<MorphSkillScope>(['style', 'structure', 'audit']);
const VALID_SOURCES = new Set<MorphSkillSource>([
  'built-in',
  'custom',
  'lens',
  'edits',
  'repo',
]);

const COLOR_VALUE_RE = /^(#[0-9a-f]{3,8}|rgb\(|rgba\(|hsl\(|hsla\(|oklch\(|oklab\(|color\()/i;

function classifyCssToken(name: string, value: string): DesignToken['category'] | null {
  const lower = name.toLowerCase();
  if (lower.includes('radius') || lower.includes('rounded')) {
    return 'radius';
  }
  if (
    lower.includes('space') ||
    lower.includes('spacing') ||
    lower.includes('gap') ||
    lower.includes('pad') ||
    lower.includes('margin')
  ) {
    return 'spacing';
  }
  if (COLOR_VALUE_RE.test(value.trim())) {
    return 'color';
  }
  if (
    lower.includes('color') ||
    lower.includes('bg') ||
    lower.includes('background') ||
    lower.includes('fg') ||
    lower.includes('foreground') ||
    lower.includes('border') ||
    lower.includes('accent') ||
    lower.includes('primary') ||
    lower.includes('secondary') ||
    lower.includes('muted') ||
    lower.includes('brand')
  ) {
    return 'color';
  }
  return null;
}

/**
 * Parse CSS custom properties from globals.css / index.css into DesignToken[].
 * Skips --morph-* internal tokens.
 */
export function parseCssVariablesToTokens(css: string): DesignToken[] {
  if (!css || typeof css !== 'string') return [];
  const stripped = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const tokens: DesignToken[] = [];
  const seen = new Set<string>();
  const re = /(--[A-Za-z0-9_-]+)\s*:\s*([^;{}]+?)\s*(?:;|(?=\}))/g;
  let match: RegExpExecArray | null;

  while ((match = re.exec(stripped)) !== null) {
    const name = match[1].trim();
    const value = match[2].trim();
    if (!name || !value) continue;
    if (name.toLowerCase().startsWith('--morph-')) continue;
    if (seen.has(name)) continue;

    const category = classifyCssToken(name, value);
    if (!category) continue;

    seen.add(name);
    tokens.push({ name, value, category });
  }

  return tokens;
}

function stripJsComments(source: string): string {
  let out = '';
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = i + 1 < source.length ? source[i + 1] : '';

    if (inSingle || inDouble || inTemplate) {
      out += ch;
      if (ch === '\\' && i + 1 < source.length) {
        out += source[i + 1];
        i++;
        continue;
      }
      if (inSingle && ch === "'") inSingle = false;
      else if (inDouble && ch === '"') inDouble = false;
      else if (inTemplate && ch === '`') inTemplate = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      if (i < source.length) out += '\n';
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i++; // skip closing '/'
      continue;
    }

    if (ch === "'") inSingle = true;
    else if (ch === '"') inDouble = true;
    else if (ch === '`') inTemplate = true;
    out += ch;
  }
  return out;
}

function findMatchingBrace(source: string, openIdx: number): number {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;
  for (let i = openIdx; i < source.length; i++) {
    const ch = source[i];
    const next = i + 1 < source.length ? source[i + 1] : '';

    if (inSingle || inDouble || inTemplate) {
      if (ch === '\\') {
        i++;
        continue;
      }
      if (inSingle && ch === "'") inSingle = false;
      else if (inDouble && ch === '"') inDouble = false;
      else if (inTemplate && ch === '`') inTemplate = false;
      continue;
    }

    if (ch === '/' && next === '/') {
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i + 1 < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i++; // skip closing '/'
      continue;
    }

    if (ch === "'") {
      inSingle = true;
      continue;
    }
    if (ch === '"') {
      inDouble = true;
      continue;
    }
    if (ch === '`') {
      inTemplate = true;
      continue;
    }
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function findObjectBlockRange(
  source: string,
  key: string
): { matchStart: number; openIdx: number; closeIdx: number } | null {
  const re = new RegExp(`(?:^|[,{\\s])${key}\\s*:\\s*\\{`, 'm');
  const match = re.exec(source);
  if (!match) return null;
  const openIdx = source.indexOf('{', match.index);
  if (openIdx < 0) return null;
  const closeIdx = findMatchingBrace(source, openIdx);
  if (closeIdx < 0) return null;
  return { matchStart: match.index, openIdx, closeIdx };
}

function extractObjectBlock(source: string, key: string): string | null {
  const range = findObjectBlockRange(source, key);
  if (!range) return null;
  return source.slice(range.openIdx + 1, range.closeIdx);
}

function removeObjectBlock(source: string, key: string): string {
  const range = findObjectBlockRange(source, key);
  if (!range) return source;
  const leading = source[range.matchStart] === ',' || source[range.matchStart] === '{'
    ? source[range.matchStart]
    : '';
  return `${source.slice(0, range.matchStart)}${leading}${source.slice(range.closeIdx + 1)}`;
}

function parseFlatEntries(
  block: string,
  prefix: string,
  category: DesignToken['category'],
  out: DesignToken[],
  seen: Set<string>
): void {
  let i = 0;
  while (i < block.length) {
    // Skip whitespace and commas
    while (i < block.length && /[\s,]/.test(block[i])) i++;
    if (i >= block.length) break;

    // Read key
    let key = '';
    const ch = block[i];
    if (ch === '"' || ch === "'") {
      const q = ch;
      i++;
      const start = i;
      while (i < block.length && block[i] !== q) {
        if (block[i] === '\\') i++;
        i++;
      }
      key = block.slice(start, i);
      i++;
    } else {
      const start = i;
      while (i < block.length && /[A-Za-z0-9_.-]/.test(block[i])) i++;
      key = block.slice(start, i);
    }

    while (i < block.length && /\s/.test(block[i])) i++;
    if (!key || block[i] !== ':') {
      i++;
      continue;
    }
    i++; // skip ':'
    while (i < block.length && /\s/.test(block[i])) i++;
    if (i >= block.length) break;

    if (block[i] === '{') {
      const closeIdx = findMatchingBrace(block, i);
      if (closeIdx < 0) break;
      const nested = block.slice(i + 1, closeIdx);
      const nextPrefix = prefix ? `${prefix}-${key}` : key;
      parseFlatEntries(nested, nextPrefix, category, out, seen);
      i = closeIdx + 1;
    } else if (block[i] === '"' || block[i] === "'" || block[i] === '`') {
      const q = block[i];
      i++;
      const start = i;
      while (i < block.length && block[i] !== q) {
        if (block[i] === '\\') i++;
        i++;
      }
      const value = block.slice(start, i).trim();
      i++;
      if (value) {
        const nameKey =
          key === 'DEFAULT'
            ? prefix || 'default'
            : prefix
              ? `${prefix}-${key}`
              : key;
        const tokenName = `--tw-${category}-${nameKey}`.replace(/[^A-Za-z0-9_-]/g, '-');
        if (!seen.has(tokenName)) {
          seen.add(tokenName);
          out.push({ name: tokenName, value, category });
        }
      }
    } else {
      // Skip non-string expressions (e.g. function calls or spread)
      while (i < block.length && block[i] !== ',' && block[i] !== '\n') i++;
    }
  }
}

/**
 * Lightweight parser for tailwind.config.{js,ts,mjs,cjs}.
 * Extracts theme.extend / theme colors, spacing, and borderRadius.
 */
export function parseTailwindConfigToTokens(source: string): DesignToken[] {
  if (!source || typeof source !== 'string') return [];
  const cleaned = stripJsComments(source);

  const themeBlock = extractObjectBlock(cleaned, 'theme');
  if (!themeBlock) return [];

  const extendBlock = extractObjectBlock(themeBlock, 'extend');
  const themeWithoutExtend = removeObjectBlock(themeBlock, 'extend');
  const tokens: DesignToken[] = [];
  const seen = new Set<string>();

  const sections: Array<{ key: string; category: DesignToken['category'] }> = [
    { key: 'colors', category: 'color' },
    { key: 'spacing', category: 'spacing' },
    { key: 'borderRadius', category: 'radius' },
  ];

  // Scan extend first so extend entries win on duplicate keys, then base theme entries.
  for (const block of [extendBlock, themeWithoutExtend]) {
    if (!block) continue;
    for (const sec of sections) {
      const secBlock = extractObjectBlock(block, sec.key);
      if (secBlock) {
        parseFlatEntries(secBlock, '', sec.category, tokens, seen);
      }
    }
  }

  return tokens;
}

function unquoteYaml(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\(["'\\])/g, '$1').trim();
  }
  return trimmed;
}

function slugify(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

function parseListValue(raw: string): string[] {
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const inner =
    trimmed.startsWith('[') && trimmed.endsWith(']')
      ? trimmed.slice(1, -1)
      : trimmed;
  return inner
    .split(',')
    .map((item) => unquoteYaml(item))
    .filter(Boolean);
}

/**
 * Parse a .morph/skills/*.md file matching src/core/ai/skillsStore.ts
 * parseMorphSkillMarkdown frontmatter grammar and sanitizeSkillRecord limits.
 */
export function parseRepoSkillMarkdown(
  md: string,
  fallback?: { name?: string; source?: MorphSkillSource; scope?: MorphSkillScope }
): ParsedRepoSkill | null {
  if (!md || typeof md !== 'string') return null;
  const normalized = md.replace(/\r\n/g, '\n').trim();
  if (!normalized) return null;

  let body = normalized;
  const meta: Record<string, string | string[]> = {};

  if (normalized.startsWith('---\n')) {
    const closeIdx = normalized.indexOf('\n---', 4);
    if (closeIdx > 4) {
      const frontmatter = normalized.slice(4, closeIdx);
      body = normalized.slice(closeIdx + 4).trim();
      let currentListKey: string | null = null;
      for (const line of frontmatter.split('\n')) {
        const bulletMatch = line.match(/^\s*-\s+(.+)$/);
        if (bulletMatch && currentListKey) {
          const item = unquoteYaml(bulletMatch[1]);
          if (item) {
            const list = Array.isArray(meta[currentListKey])
              ? (meta[currentListKey] as string[])
              : [];
            list.push(item);
            meta[currentListKey] = list;
          }
          continue;
        }
        const kvMatch = line.match(/^([A-Za-z0-9_-]+)\s*:\s*(.*)$/);
        if (!kvMatch) {
          currentListKey = null;
          continue;
        }
        const key = kvMatch[1].toLowerCase();
        const rawVal = kvMatch[2].trim();
        if (key === 'tokens' || key === 'tokenconstraints' || key === 'automatch') {
          if (rawVal) {
            meta[key] = parseListValue(rawVal);
            currentListKey = null;
          } else {
            meta[key] = [];
            currentListKey = key;
          }
        } else {
          meta[key] = unquoteYaml(rawVal);
          currentListKey = null;
        }
      }
    }
  }

  if (!body) return null;

  const headingMatch = body.match(/^#\s+(.+)$/m);
  const firstNonEmpty = body
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean);

  const inferredName = (
    (typeof meta.name === 'string' && meta.name) ||
    fallback?.name ||
    headingMatch?.[1]?.trim() ||
    firstNonEmpty?.replace(/^[-*#\s]+/, '').slice(0, 40) ||
    'Custom Skill'
  )
    .trim()
    .slice(0, 64);

  const strippedInstructions = body.replace(/^#\s+.+\n?/, '').trim();
  const instructions = strippedInstructions || body;
  if (!instructions) return null;

  const rawScope = typeof meta.scope === 'string' ? meta.scope.toLowerCase() : '';
  const scope: MorphSkillScope = VALID_SCOPES.has(rawScope as MorphSkillScope)
    ? (rawScope as MorphSkillScope)
    : fallback?.scope && VALID_SCOPES.has(fallback.scope)
      ? fallback.scope
      : 'style';

  const rawSource = typeof meta.source === 'string' ? meta.source.toLowerCase() : '';
  const source: MorphSkillSource =
    fallback?.source === 'repo'
      ? 'repo'
      : rawSource === 'built-in'
        ? 'repo'
        : VALID_SOURCES.has(rawSource as MorphSkillSource)
          ? (rawSource as MorphSkillSource)
          : fallback?.source && VALID_SOURCES.has(fallback.source) && fallback.source !== 'built-in'
            ? fallback.source
            : 'repo';

  const firstInstructionLine = instructions
    .split('\n')
    .map((l) => l.trim())
    .find(Boolean);
  const description = (
    (typeof meta.description === 'string' && meta.description) ||
    firstInstructionLine?.slice(0, 140) ||
    `Custom ${scope} skill`
  )
    .trim()
    .slice(0, 180);

  let trigger: string | undefined;
  if (typeof meta.trigger === 'string' && meta.trigger.trim()) {
    const rawTrigger = meta.trigger.trim();
    trigger = rawTrigger.startsWith('/') ? rawTrigger : `/${slugify(rawTrigger)}`;
  }

  const rawTokens = meta.tokens ?? meta.tokenconstraints;
  const tokenConstraints = Array.isArray(rawTokens)
    ? rawTokens.map((t) => String(t).trim()).filter(Boolean).slice(0, 24)
    : undefined;

  const autoMatch = Array.isArray(meta.automatch)
    ? meta.automatch.map((t) => String(t).trim().toLowerCase()).filter(Boolean).slice(0, 16)
    : undefined;

  const id = `custom-${slugify(inferredName) || 'skill'}`.slice(0, 80);

  return {
    id,
    name: inferredName,
    description,
    scope,
    ...(trigger ? { trigger } : {}),
    instructions,
    ...(tokenConstraints && tokenConstraints.length > 0 ? { tokenConstraints } : {}),
    ...(autoMatch && autoMatch.length > 0 ? { autoMatch } : {}),
    builtIn: false,
    source,
    enabled: true,
    updatedAt: Date.now(),
  };
}
