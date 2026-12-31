import type { EditSession, FiberNodeInfo, VisualScanSnapshot } from '../../types/editor';
import { safeLocalStorageGet, safeLocalStorageSet } from '../../utils/safeStorage';
import type { PassiveTasteProfile } from '../../utils/tasteMemory';

export type MorphSkillScope = 'style' | 'structure' | 'audit';
export type MorphSkillSource = 'built-in' | 'custom' | 'lens' | 'edits' | 'repo';

export interface MorphAgentSkill {
  id: string;
  name: string;
  description: string;
  scope: MorphSkillScope;
  trigger?: string;
  instructions: string;
  tokenConstraints?: string[];
  autoMatch?: string[];
  builtIn?: boolean;
  source?: MorphSkillSource;
  enabled: boolean;
  updatedAt: number;
}

export interface MorphSkillsState {
  customSkills: MorphAgentSkill[];
  activeSkillIds: string[];
}

export interface SkillSuggestion {
  skill: MorphAgentSkill;
  reason: string;
}

export const MAX_ACTIVE_SKILLS = 2;
export const SKILLS_STORAGE_KEY = 'morph_agent_skills_v1';

const VALID_SCOPES = new Set<MorphSkillScope>(['style', 'structure', 'audit']);
const VALID_SOURCES = new Set<MorphSkillSource>(['built-in', 'custom', 'lens', 'edits', 'repo']);

export const BUILT_IN_SKILLS: readonly MorphAgentSkill[] = [
  {
    id: 'builtin-portfolio-architect',
    name: 'Portfolio Architect',
    description: 'Strip SaaS clutter into a personal intro hero, Bento project grid, and contact footer.',
    scope: 'structure',
    trigger: '/portfolio',
    instructions: [
      '- Strip SaaS clutter (pricing tiers, signup walls, busy badge rows, and dense mega-nav links).',
      '- Convert the hero into a calm personal intro: name/role eyebrow, clear positioning headline, short bio, and 1 primary contact/work CTA.',
      '- Transform feature grids into a 2-column or Bento project showcase with visual thumbnails, role, outcome, and link.',
      '- Simplify the footer to direct contact links (email, GitHub, LinkedIn/X) and copyright.',
    ].join('\n'),
    tokenConstraints: [
      'max-width: 1120px',
      'section-gap: >= 64px',
      'grid: 2-column or asymmetric Bento',
    ],
    autoMatch: ['portfolio', 'personal', 'case study', 'about me', 'projects'],
    builtIn: true,
    source: 'built-in',
    enabled: true,
    updatedAt: 0,
  },
  {
    id: 'builtin-bento-apple-minimal',
    name: 'Bento & Apple Minimal',
    description: 'Asymmetric Bento grids, generous whitespace, tabular-nums, hairline borders, zero heavy shadows.',
    scope: 'structure',
    trigger: '/bento',
    instructions: [
      '- Organize content into asymmetric Bento grid cards with clear primary/secondary visual weight.',
      '- Use generous whitespace and calm rhythm (padding 20px–32px, gap 16px–24px).',
      '- Apply `font-variant-numeric: tabular-nums` to all metrics, prices, counts, and timestamps.',
      '- Use crisp 1px hairline borders instead of heavy drop shadows (`box-shadow: none`).',
    ].join('\n'),
    tokenConstraints: [
      'border: 1px solid hairline',
      'box-shadow: none',
      'font-variant-numeric: tabular-nums',
      'border-radius: 12px | 16px',
    ],
    autoMatch: ['bento', 'minimal', 'apple', 'clean', 'cards', 'grid'],
    builtIn: true,
    source: 'built-in',
    enabled: true,
    updatedAt: 0,
  },
  {
    id: 'builtin-cro-optimizer',
    name: 'Conversion / CRO Optimizer',
    description: 'Sharpen above-the-fold CTA hierarchy, trust strip placement, and scannability.',
    scope: 'audit',
    trigger: '/cro',
    instructions: [
      '- Sharpen above-the-fold value proposition so headline + subhead + primary CTA fit cleanly without scrolling.',
      '- Establish a single dominant primary CTA button; demote secondary actions to subtle outline or ghost links.',
      '- Place a compact trust strip (logos, rating, or proof metric) immediately below the hero CTA or pricing cards.',
      '- Improve scannability: concise headlines, bold key benefits, and clear visual separation between sections.',
    ].join('\n'),
    tokenConstraints: [
      'primary-cta: single dominant fill',
      'cta-height: >= 44px',
      'line-height: 1.45–1.6',
    ],
    autoMatch: ['pricing', 'cta', 'buy', 'signup', 'subscribe', 'checkout', 'upgrade', 'convert', 'landing'],
    builtIn: true,
    source: 'built-in',
    enabled: true,
    updatedAt: 0,
  },
  {
    id: 'builtin-wcag-aaa-guard',
    name: 'WCAG AAA Guard',
    description: 'Enforce >= 7:1 contrast, >= 44px tap targets, :focus-visible rings, and <= 68ch measure.',
    scope: 'audit',
    trigger: '/wcag-aaa',
    instructions: [
      '- Enforce >= 7:1 contrast ratio for normal body text (>= 4.5:1 for large text >= 18px bold / 24px).',
      '- Ensure interactive controls and buttons have >= 44px minimum tap target height/width.',
      '- Keep clear, high-contrast `:focus-visible` outlines (2px solid with 2px offset) on all focusable elements.',
      '- Cap body paragraph line length at `max-width: 68ch` for effortless reading comfort.',
    ].join('\n'),
    tokenConstraints: [
      'contrast: >= 7:1 normal text',
      'min-tap-target: 44px',
      'max-measure: 68ch',
      'focus-ring: 2px solid :focus-visible',
    ],
    autoMatch: ['contrast', 'accessibility', 'a11y', 'wcag', 'focus', 'tap target', 'readable'],
    builtIn: true,
    source: 'built-in',
    enabled: true,
    updatedAt: 0,
  },
  {
    id: 'builtin-tailwind-shadcn-strict',
    name: 'Tailwind / Shadcn Strict',
    description: 'Ban arbitrary [px] values and snap every edit to standard Tailwind + neutral token scales.',
    scope: 'style',
    trigger: '/shadcn',
    instructions: [
      '- Ban arbitrary bracket values (e.g. `p-[13px]`, `text-[15px]`, `rounded-[10px]`, `gap-[18px]`).',
      '- Snap spacing and sizes to the standard Tailwind 4px scale (`p-2`, `p-3`, `p-4`, `p-6`, `gap-2`, `gap-4`, `gap-6`).',
      '- Use semantic neutral token classes (`bg-background`, `bg-card`, `bg-muted`, `text-foreground`, `text-muted-foreground`, `border-border`).',
      '- Keep typography on standard scale (`text-xs`, `text-sm`, `text-base`, `text-lg`, `text-xl`, `text-2xl`, `text-4xl`).',
    ].join('\n'),
    tokenConstraints: [
      'no-arbitrary-values: true',
      'spacing-scale: 4px, 8px, 12px, 16px, 24px, 32px',
      'radii-scale: rounded-sm | rounded-md | rounded-lg | rounded-xl',
    ],
    autoMatch: ['tailwind', 'shadcn', 'tokens', 'design system', 'scale', 'snap'],
    builtIn: true,
    source: 'built-in',
    enabled: true,
    updatedAt: 0,
  },
];

function slugify(value: string): string {
  const clean = value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'custom-skill';
}

function unquoteYaml(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, '\\').trim();
  }
  return trimmed;
}

function parseYamlList(value: string): string[] {
  const trimmed = value.trim();
  if (!trimmed) return [];
  if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
    return trimmed
      .slice(1, -1)
      .split(',')
      .map((item) => unquoteYaml(item))
      .filter(Boolean);
  }
  return trimmed
    .split(',')
    .map((item) => unquoteYaml(item))
    .filter(Boolean);
}

function normalizeTrigger(raw?: string): string | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  return trimmed.startsWith('/') ? trimmed : `/${slugify(trimmed)}`;
}

function normalizeScope(raw?: string): MorphSkillScope {
  const lower = (raw || '').trim().toLowerCase() as MorphSkillScope;
  return VALID_SCOPES.has(lower) ? lower : 'style';
}

function normalizeSource(raw?: string): MorphSkillSource | undefined {
  const lower = (raw || '').trim().toLowerCase() as MorphSkillSource;
  return VALID_SOURCES.has(lower) ? lower : undefined;
}

function sanitizeSkillRecord(raw: unknown): MorphAgentSkill | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 64) : '';
  const instructions = typeof obj.instructions === 'string' ? obj.instructions.trim() : '';
  if (!name || !instructions) return null;
  const id =
    typeof obj.id === 'string' && obj.id.trim()
      ? obj.id.trim().slice(0, 80)
      : `custom-${slugify(name)}`;
  const description =
    typeof obj.description === 'string'
      ? obj.description.trim().slice(0, 180)
      : instructions.split('\n')[0].replace(/^[-*#\s]+/, '').slice(0, 120);
  const tokenConstraints = Array.isArray(obj.tokenConstraints)
    ? obj.tokenConstraints
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim())
        .slice(0, 24)
    : undefined;
  const autoMatch = Array.isArray(obj.autoMatch)
    ? obj.autoMatch
        .filter((t): t is string => typeof t === 'string' && t.trim().length > 0)
        .map((t) => t.trim().toLowerCase())
        .slice(0, 16)
    : undefined;
  return {
    id,
    name,
    description,
    scope: normalizeScope(typeof obj.scope === 'string' ? obj.scope : undefined),
    trigger: normalizeTrigger(typeof obj.trigger === 'string' ? obj.trigger : undefined),
    instructions,
    ...(tokenConstraints && tokenConstraints.length > 0 ? { tokenConstraints } : {}),
    ...(autoMatch && autoMatch.length > 0 ? { autoMatch } : {}),
    builtIn: false,
    source: normalizeSource(typeof obj.source === 'string' ? obj.source : undefined) ?? 'custom',
    enabled: obj.enabled !== false,
    updatedAt: typeof obj.updatedAt === 'number' && Number.isFinite(obj.updatedAt) ? obj.updatedAt : Date.now(),
  };
}

/**
 * Parses a `.morph-skill.md` / `SKILL.md` / plain-English rules document
 * supporting YAML frontmatter (`name`, `description`, `scope`, `trigger`,
 * `tokens`, `autoMatch`) plus Markdown body instructions.
 */
export function parseMorphSkillMarkdown(
  md: string,
  fallback?: { name?: string; source?: MorphSkillSource; scope?: MorphSkillScope }
): MorphAgentSkill | null {
  const normalized = (md || '').replace(/\r\n/g, '\n').trim();
  if (!normalized) return null;

  let body = normalized;
  const meta: Record<string, string> = {};
  const listMeta: Record<string, string[]> = {};

  if (normalized.startsWith('---\n')) {
    const endIdx = normalized.indexOf('\n---', 4);
    if (endIdx > 4) {
      const frontmatter = normalized.slice(4, endIdx);
      body = normalized.slice(endIdx + 4).trim();
      let currentListKey: string | null = null;
      for (const rawLine of frontmatter.split('\n')) {
        const line = rawLine.trimEnd();
        const bulletMatch = line.match(/^\s*-\s+(.+)$/);
        if (bulletMatch && currentListKey) {
          listMeta[currentListKey] = [...(listMeta[currentListKey] ?? []), unquoteYaml(bulletMatch[1])].filter(
            Boolean
          );
          continue;
        }
        const kvMatch = line.match(/^([a-zA-Z][a-zA-Z0-9_-]*):\s*(.*)$/);
        if (kvMatch) {
          const key = kvMatch[1].trim().toLowerCase();
          const val = kvMatch[2].trim();
          currentListKey = null;
          if (!val) {
            currentListKey = key;
            listMeta[key] = listMeta[key] ?? [];
          } else if (key === 'tokens' || key === 'tokenconstraints' || key === 'automatch') {
            listMeta[key] = parseYamlList(val);
          } else {
            meta[key] = unquoteYaml(val);
          }
        }
      }
    }
  }

  let inferredName = meta.name || fallback?.name || '';
  if (!inferredName) {
    const headingMatch = body.match(/^#\s+(.+)$/m);
    if (headingMatch?.[1]) {
      inferredName = headingMatch[1].trim();
    } else {
      const firstLine = body
        .split('\n')
        .map((l) => l.replace(/^[-*#\s]+/, '').trim())
        .find(Boolean);
      inferredName = firstLine ? firstLine.slice(0, 40) : 'Custom Skill';
    }
  }

  const instructions = body
    .replace(/^#\s+.+\n?/, '')
    .trim() || body;
  if (!instructions) return null;

  const description =
    meta.description ||
    instructions
      .split('\n')
      .map((l) => l.replace(/^[-*#\s]+/, '').trim())
      .find(Boolean)
      ?.slice(0, 140) ||
    `Custom ${normalizeScope(meta.scope || fallback?.scope)} skill`;

  const tokenConstraints =
    listMeta.tokens ??
    listMeta.tokenconstraints ??
    undefined;
  const autoMatch = listMeta.automatch ?? undefined;

  return {
    id: `custom-${slugify(inferredName)}`,
    name: inferredName.slice(0, 64),
    description: description.slice(0, 180),
    scope: normalizeScope(meta.scope || fallback?.scope),
    trigger: normalizeTrigger(meta.trigger),
    instructions,
    ...(tokenConstraints && tokenConstraints.length > 0 ? { tokenConstraints } : {}),
    ...(autoMatch && autoMatch.length > 0
      ? { autoMatch: autoMatch.map((a) => a.toLowerCase()) }
      : {}),
    builtIn: false,
    source: normalizeSource(meta.source) ?? fallback?.source ?? 'custom',
    enabled: true,
    updatedAt: Date.now(),
  };
}

function escapeYamlScalar(value: string): string {
  const clean = value.replace(/\r?\n/g, ' ').trim();
  if (/[:#[\]{}&*!|>'"%@`]/.test(clean) || /^\s|\s$/.test(clean)) {
    return `"${clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return clean;
}

/**
 * Serializes a `MorphAgentSkill` to `.morph-skill.md` Markdown with YAML frontmatter.
 */
export function serializeMorphSkillMarkdown(skill: MorphAgentSkill): string {
  const fm: string[] = [
    '---',
    `name: ${escapeYamlScalar(skill.name)}`,
    `description: ${escapeYamlScalar(skill.description)}`,
    `scope: ${skill.scope}`,
  ];
  if (skill.trigger) {
    fm.push(`trigger: ${escapeYamlScalar(skill.trigger)}`);
  }
  if (skill.tokenConstraints && skill.tokenConstraints.length > 0) {
    fm.push('tokens:');
    for (const token of skill.tokenConstraints) {
      fm.push(`  - ${escapeYamlScalar(token)}`);
    }
  }
  if (skill.autoMatch && skill.autoMatch.length > 0) {
    fm.push(`autoMatch: [${skill.autoMatch.map((m) => escapeYamlScalar(m)).join(', ')}]`);
  }
  fm.push('---', '', `# ${skill.name}`, '', skill.instructions.trim(), '');
  return fm.join('\n');
}

export function getAllSkills(customSkills: readonly MorphAgentSkill[] = []): MorphAgentSkill[] {
  return [...BUILT_IN_SKILLS, ...customSkills];
}

/**
 * Enforces Morph's max-2 active skill stacking rule:
 * - Toggling an already active skill removes it.
 * - Activating a skill when 2 are already active replaces an existing skill of the
 *   same `scope` first (so 1 `structure` + 1 `style`/`audit` stacks cleanly),
 *   otherwise evicts the oldest active skill.
 */
export function enforceMaxActiveSkills(
  currentActiveIds: readonly string[],
  skillId: string,
  allSkills: readonly MorphAgentSkill[]
): string[] {
  const validIds = new Set(allSkills.map((s) => s.id));
  const current = currentActiveIds.filter((id, idx, arr) => validIds.has(id) && arr.indexOf(id) === idx);
  if (current.includes(skillId)) {
    return current.filter((id) => id !== skillId);
  }
  const target = allSkills.find((s) => s.id === skillId);
  if (!target) return current.slice(0, MAX_ACTIVE_SKILLS);
  if (current.length < MAX_ACTIVE_SKILLS) {
    return [...current, skillId];
  }
  const sameScopeIdx = current.findIndex((id) => {
    const existing = allSkills.find((s) => s.id === id);
    return existing?.scope === target.scope;
  });
  if (sameScopeIdx >= 0) {
    const next = current.slice();
    next[sameScopeIdx] = skillId;
    return next.slice(0, MAX_ACTIVE_SKILLS);
  }
  return [...current.slice(current.length - (MAX_ACTIVE_SKILLS - 1)), skillId];
}

export function getActiveSkills(
  state: MorphSkillsState
): MorphAgentSkill[] {
  const all = getAllSkills(state.customSkills);
  const byId = new Map(all.map((s) => [s.id, s]));
  const active: MorphAgentSkill[] = [];
  for (const id of state.activeSkillIds) {
    const found = byId.get(id);
    if (found && found.enabled) active.push(found);
    if (active.length >= MAX_ACTIVE_SKILLS) break;
  }
  return active;
}

export function loadSkillsState(
  storageOverride?: Pick<Storage, 'getItem'>
): MorphSkillsState {
  const raw = safeLocalStorageGet(SKILLS_STORAGE_KEY, storageOverride);
  if (!raw) {
    return { customSkills: [], activeSkillIds: [] };
  }
  try {
    const parsed = JSON.parse(raw) as Partial<MorphSkillsState>;
    const customSkills = Array.isArray(parsed.customSkills)
      ? parsed.customSkills
          .map((item) => sanitizeSkillRecord(item))
          .filter((item): item is MorphAgentSkill => item !== null)
      : [];
    const allIds = new Set(getAllSkills(customSkills).map((s) => s.id));
    const activeSkillIds = Array.isArray(parsed.activeSkillIds)
      ? parsed.activeSkillIds
          .filter((id): id is string => typeof id === 'string' && allIds.has(id))
          .filter((id, idx, arr) => arr.indexOf(id) === idx)
          .slice(0, MAX_ACTIVE_SKILLS)
      : [];
    return { customSkills, activeSkillIds };
  } catch {
    return { customSkills: [], activeSkillIds: [] };
  }
}

export function saveSkillsState(
  state: MorphSkillsState,
  storageOverride?: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
): MorphSkillsState {
  const all = getAllSkills(state.customSkills);
  const allIds = new Set(all.map((s) => s.id));
  const sanitized: MorphSkillsState = {
    customSkills: state.customSkills.filter((s) => !s.builtIn),
    activeSkillIds: state.activeSkillIds
      .filter((id, idx, arr) => allIds.has(id) && arr.indexOf(id) === idx)
      .slice(0, MAX_ACTIVE_SKILLS),
  };
  safeLocalStorageSet(SKILLS_STORAGE_KEY, JSON.stringify(sanitized), storageOverride);
  if (!storageOverride && typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent('morph:skills-updated'));
  }
  return sanitized;
}

export function toggleActiveSkill(
  state: MorphSkillsState,
  skillId: string,
  storageOverride?: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
): MorphSkillsState {
  const all = getAllSkills(state.customSkills);
  const nextActiveIds = enforceMaxActiveSkills(state.activeSkillIds, skillId, all);
  return saveSkillsState({ ...state, activeSkillIds: nextActiveIds }, storageOverride);
}

export function upsertCustomSkill(
  state: MorphSkillsState,
  skill: MorphAgentSkill,
  activate = true,
  storageOverride?: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
): MorphSkillsState {
  const normalized: MorphAgentSkill = {
    ...skill,
    builtIn: false,
    enabled: skill.enabled !== false,
    updatedAt: Date.now(),
  };
  const nextCustom = [
    normalized,
    ...state.customSkills.filter((s) => s.id !== normalized.id),
  ];
  const all = getAllSkills(nextCustom);
  const nextActive = activate
    ? state.activeSkillIds.includes(normalized.id)
      ? state.activeSkillIds
      : enforceMaxActiveSkills(state.activeSkillIds, normalized.id, all)
    : state.activeSkillIds;
  return saveSkillsState({ customSkills: nextCustom, activeSkillIds: nextActive }, storageOverride);
}

export function deleteCustomSkill(
  state: MorphSkillsState,
  skillId: string,
  storageOverride?: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
): MorphSkillsState {
  const nextCustom = state.customSkills.filter((s) => s.id !== skillId);
  const nextActive = state.activeSkillIds.filter((id) => id !== skillId);
  return saveSkillsState({ customSkills: nextCustom, activeSkillIds: nextActive }, storageOverride);
}

export function clearActiveSkills(
  state: MorphSkillsState,
  storageOverride?: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
): MorphSkillsState {
  return saveSkillsState({ ...state, activeSkillIds: [] }, storageOverride);
}

/**
 * Formats active skills' instructions and token constraints for injection into Gemini system context.
 */
export function formatActiveSkillsPrompt(skills: readonly MorphAgentSkill[]): string {
  const active = skills.filter((s) => s.enabled).slice(0, MAX_ACTIVE_SKILLS);
  if (active.length === 0) return '';
  const blocks: string[] = ['Active Agent Skills (follow strictly):'];
  for (const skill of active) {
    const header = `## ${skill.name} [${skill.scope}]${skill.trigger ? ` (${skill.trigger})` : ''}`;
    blocks.push(header);
    blocks.push(skill.instructions.trim().slice(0, 800));
    if (skill.tokenConstraints && skill.tokenConstraints.length > 0) {
      blocks.push(`Token Constraints: ${skill.tokenConstraints.slice(0, 12).join(' | ')}`);
    }
  }
  return blocks.join('\n').slice(0, 2200);
}

/**
 * Lightweight auto-trigger suggestion engine. Returns at most 1 non-active skill
 * chip that the user can accept with 1 click or dismiss — never silently activates.
 */
export function suggestSkillsForContext(params: {
  prompt?: string;
  selectedNode?: FiberNodeInfo | null;
  contrastIssuesCount?: number;
  activeSkillIds: readonly string[];
  allSkills?: readonly MorphAgentSkill[];
  dismissedIds?: ReadonlySet<string>;
}): SkillSuggestion | null {
  const {
    prompt = '',
    selectedNode = null,
    contrastIssuesCount = 0,
    activeSkillIds,
    allSkills = BUILT_IN_SKILLS,
    dismissedIds,
  } = params;
  const activeSet = new Set(activeSkillIds);
  const canSuggest = (id: string) => !activeSet.has(id) && !dismissedIds?.has(id);

  // 1. Contrast audit failure -> suggest WCAG AAA Guard
  if (contrastIssuesCount > 0 && canSuggest('builtin-wcag-aaa-guard')) {
    const wcag = allSkills.find((s) => s.id === 'builtin-wcag-aaa-guard');
    if (wcag) {
      return {
        skill: wcag,
        reason: `${contrastIssuesCount} contrast issue${contrastIssuesCount === 1 ? '' : 's'}`,
      };
    }
  }

  // 2. Pricing / CTA node -> suggest CRO Optimizer
  const nodeHaystack = `${selectedNode?.componentName ?? ''} ${selectedNode?.textContent ?? ''} ${selectedNode?.fallbackSelector ?? ''}`.toLowerCase();
  if (
    selectedNode &&
    /\b(pricing|price|plan|cta|button|buy|signup|sign up|subscribe|checkout|upgrade|get started)\b/i.test(
      nodeHaystack
    ) &&
    canSuggest('builtin-cro-optimizer')
  ) {
    const cro = allSkills.find((s) => s.id === 'builtin-cro-optimizer');
    if (cro) {
      return {
        skill: cro,
        reason: 'Pricing/CTA selected',
      };
    }
  }

  // 3. Prompt keyword match against skill autoMatch terms
  const promptLower = prompt.trim().toLowerCase();
  if (promptLower.length >= 3) {
    for (const skill of allSkills) {
      if (!skill.enabled || !canSuggest(skill.id)) continue;
      if (skill.trigger && promptLower.includes(skill.trigger.toLowerCase())) {
        return { skill, reason: `Matches ${skill.trigger}` };
      }
      const matchTerm = skill.autoMatch?.find((term) => term && promptLower.includes(term.toLowerCase()));
      if (matchTerm) {
        return { skill, reason: `Matches "${matchTerm}"` };
      }
    }
  }

  return null;
}

/**
 * Converts a Morph Lens `VisualScanSnapshot` (+ optional loaded fonts) into a reusable
 * `MorphAgentSkill` (`source: 'lens'`) for the DESIGN.md → Agent Skill flywheel.
 */
export function createSkillFromDesignMd(params: {
  snapshot: VisualScanSnapshot;
  loadedFonts?: readonly string[];
  name?: string;
}): MorphAgentSkill {
  const { snapshot, loadedFonts = [] } = params;
  const host = (snapshot.url || 'site')
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .split('/')[0]
    .trim() || 'Site';
  const skillName = (params.name?.trim() || `${host} Design System`).slice(0, 64);
  const trigger = `/${slugify(host).slice(0, 18)}`;

  const colors = snapshot.palette
    .slice(0, 8)
    .map((sw) => `${sw.role}: ${sw.hex}`);
  const fonts = Array.from(
    new Set([
      ...snapshot.typography.map((t) => t.fontFamily).filter(Boolean),
      ...loadedFonts.filter(Boolean),
    ])
  ).slice(0, 4);
  const spacing = snapshot.spacingScale.slice(0, 6);
  const radii = snapshot.radiiScale.slice(0, 6);

  const tokenConstraints: string[] = [];
  if (colors.length > 0) tokenConstraints.push(...colors.slice(0, 5));
  if (fonts.length > 0) tokenConstraints.push(`fonts: ${fonts.join(', ')}`);
  if (spacing.length > 0) tokenConstraints.push(`spacing: ${spacing.join(', ')}`);
  if (radii.length > 0) tokenConstraints.push(`radii: ${radii.join(', ')}`);

  const lines: string[] = [
    `- Match the extracted ${host} color palette strictly; avoid inventing off-brand hex values.`,
  ];
  if (colors.length > 0) {
    lines.push(`- Palette roles: ${colors.join(' · ')}.`);
  }
  if (fonts.length > 0) {
    lines.push(`- Typography: use ${fonts.join(', ')} with H1/Body ratio around ${snapshot.h1BodyRatio}×.`);
  }
  if (spacing.length > 0) {
    lines.push(`- Spacing scale: snap padding/margins/gaps to ${spacing.join(', ')}.`);
  }
  if (radii.length > 0) {
    lines.push(`- Corner radii scale: restrict border-radius to ${radii.join(', ')}.`);
  }

  return {
    id: `lens-${slugify(skillName)}`,
    name: skillName,
    description: `Extracted palette, typography, and spacing tokens from ${host}.`,
    scope: 'style',
    trigger,
    instructions: lines.join('\n'),
    tokenConstraints,
    autoMatch: [host.toLowerCase(), 'brand', 'on-brand'],
    builtIn: false,
    source: 'lens',
    enabled: true,
    updatedAt: Date.now(),
  };
}

/**
 * Distills active CSS overrides from `EditSession[]` and optional `PassiveTasteProfile`
 * into a reusable custom `MorphAgentSkill` (`source: 'edits'`).
 */
export function createSkillFromEdits(params: {
  edits: readonly EditSession[];
  tasteProfile?: PassiveTasteProfile | null;
  name?: string;
}): MorphAgentSkill {
  const { edits, tasteProfile = null } = params;
  const activeEdits = edits.filter((e) => e.enabled);
  const propValues = new Map<string, Set<string>>();

  for (const edit of activeEdits) {
    for (const [prop, val] of Object.entries(edit.overrides || {})) {
      const cleanVal = String(val ?? '').trim();
      if (!cleanVal) continue;
      if (!propValues.has(prop)) propValues.set(prop, new Set());
      propValues.get(prop)!.add(cleanVal);
    }
    for (const delta of edit.styleDeltas || []) {
      const cleanVal = String(delta.after ?? '').trim();
      if (!cleanVal) continue;
      if (!propValues.has(delta.property)) propValues.set(delta.property, new Set());
      propValues.get(delta.property)!.add(cleanVal);
    }
  }

  const tokenConstraints: string[] = [];
  for (const [prop, vals] of Array.from(propValues.entries()).slice(0, 10)) {
    const sample = Array.from(vals).slice(0, 3).join(' | ');
    tokenConstraints.push(`${prop}: ${sample}`);
  }

  const lines: string[] = [];
  if (tasteProfile) {
    lines.push(
      `- Match preferred taste profile: density=${tasteProfile.density}, corners=${tasteProfile.corners}, surface=${tasteProfile.surface}.`
    );
    const rejected = tasteProfile.rejectedPatterns ?? [];
    if (rejected.length > 0) {
      lines.push(
        `- Avoid previously rejected patterns: ${rejected.slice(0, 5).map((r) => r.label).join(', ')}.`
      );
    }
  }
  if (tokenConstraints.length > 0) {
    lines.push('- Apply these distilled style overrides consistently across matching components:');
    for (const tc of tokenConstraints.slice(0, 8)) {
      lines.push(`  - ${tc}`);
    }
  } else {
    lines.push('- Preserve the refined visual balance and spacing rhythm from this session.');
  }

  const labelHost = tasteProfile?.hostname && tasteProfile.hostname !== 'local'
    ? tasteProfile.hostname
    : 'Session';
  const skillName = (params.name?.trim() || `${labelHost} Edits Style`).slice(0, 64);

  return {
    id: `edits-${slugify(skillName)}-${Date.now().toString(36).slice(-4)}`,
    name: skillName,
    description: `Distilled from ${activeEdits.length} live edit${activeEdits.length === 1 ? '' : 's'}${tasteProfile ? ` and ${tasteProfile.density}/${tasteProfile.corners} taste` : ''}.`,
    scope: 'style',
    trigger: `/edits-${slugify(labelHost).slice(0, 12)}`,
    instructions: lines.join('\n'),
    tokenConstraints,
    builtIn: false,
    source: 'edits',
    enabled: true,
    updatedAt: Date.now(),
  };
}

/**
 * Merges incoming repository skills (from `.morph/skills/*.md`, `.cursorrules`, or `CLAUDE.md`)
 * with existing custom skills, tagging every repo skill with `source: 'repo'`.
 */
export function mergeRepoSkills(
  existing: readonly MorphAgentSkill[],
  incoming: readonly MorphAgentSkill[]
): MorphAgentSkill[] {
  const nonRepo = existing.filter((s) => s.source !== 'repo');
  const seen = new Set<string>(nonRepo.map((s) => s.id));
  const mergedRepo: MorphAgentSkill[] = [];
  for (const raw of incoming) {
    if (!raw || !raw.name?.trim() || !raw.instructions?.trim()) continue;
    const id = raw.id?.trim() || `repo-${slugify(raw.name)}`;
    if (seen.has(id)) continue;
    seen.add(id);
    mergedRepo.push({
      ...raw,
      id,
      builtIn: false,
      source: 'repo',
      enabled: raw.enabled !== false,
    });
  }
  return [...nonRepo, ...mergedRepo];
}

/**
 * Builds the `WRITE_REPO_SKILL` WebSocket payload sent to `ide-extension/`
 * when saving a Morph skill into `.morph/skills/<slug>.md`.
 */
export function buildWriteRepoSkillPayload(skill: MorphAgentSkill): {
  type: 'WRITE_REPO_SKILL';
  name: string;
  description: string;
  scope: MorphSkillScope;
  trigger?: string;
  instructions: string;
  tokenConstraints?: string[];
  autoMatch?: string[];
} {
  return {
    type: 'WRITE_REPO_SKILL',
    name: skill.name,
    description: skill.description,
    scope: skill.scope,
    ...(skill.trigger ? { trigger: skill.trigger } : {}),
    instructions: skill.instructions,
    ...(skill.tokenConstraints?.length ? { tokenConstraints: [...skill.tokenConstraints] } : {}),
    ...(skill.autoMatch?.length ? { autoMatch: [...skill.autoMatch] } : {}),
  };
}

