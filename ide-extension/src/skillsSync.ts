import type { RepoSkillPayload } from './types';
import { parseRepoSkillMarkdown } from './tokenParser';

export interface WriteRepoSkillInput {
  name: string;
  description?: string;
  scope?: 'style' | 'structure' | 'audit';
  trigger?: string;
  instructions: string;
  tokenConstraints?: string[];
  autoMatch?: string[];
}

/**
 * Converts a skill display name into a safe `.morph/skills/<slug>.md` filename stem.
 */
export function skillSlug(name: string): string {
  const clean = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return clean || 'custom-skill';
}

function escapeYamlString(value: string): string {
  const clean = value.replace(/\r?\n/g, ' ').trim();
  if (/[:#[\]{},"']/.test(clean)) {
    return `"${clean.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;
  }
  return clean;
}

/**
 * Serializes a Morph skill payload to `.morph/skills/<slug>.md` with YAML frontmatter.
 */
export function serializeRepoSkillMarkdown(skill: WriteRepoSkillInput): string {
  const scope = skill.scope === 'structure' || skill.scope === 'audit' ? skill.scope : 'style';
  const lines: string[] = [
    '---',
    `name: ${escapeYamlString(skill.name.trim() || 'Custom Skill')}`,
  ];
  if (skill.description?.trim()) {
    lines.push(`description: ${escapeYamlString(skill.description)}`);
  }
  lines.push(`scope: ${scope}`);
  if (skill.trigger?.trim()) {
    lines.push(`trigger: ${escapeYamlString(skill.trigger)}`);
  }
  if (skill.tokenConstraints && skill.tokenConstraints.length > 0) {
    const items = skill.tokenConstraints.map((t) => escapeYamlString(t)).filter(Boolean);
    if (items.length > 0) {
      lines.push(`tokens: [${items.join(', ')}]`);
    }
  }
  if (skill.autoMatch && skill.autoMatch.length > 0) {
    const items = skill.autoMatch.map((m) => escapeYamlString(m)).filter(Boolean);
    if (items.length > 0) {
      lines.push(`autoMatch: [${items.join(', ')}]`);
    }
  }
  lines.push('---', '', skill.instructions.trim(), '');
  return lines.join('\n');
}

const DESIGN_HEADING_RE = /\b(design|ui|ux|style|tailwind|css|token|color|theme|typography|layout|spacing|accessibility|wcag|a11y)\b/i;

/**
 * Extracts design/UI/Tailwind/CSS sections from `.cursorrules` or `CLAUDE.md`
 * so Morph can surface repository design conventions as a `repo` skill.
 */
export function extractDesignRulesSection(markdown: string, sourceFile: string): RepoSkillPayload | null {
  const raw = markdown.trim();
  if (!raw) return null;

  const lines = raw.split(/\r?\n/);
  const captured: string[] = [];
  let inDesignSection = false;
  let sawAnyHeading = false;

  for (const line of lines) {
    const headingMatch = /^(#{1,3})\s+(.+)$/.exec(line);
    if (headingMatch) {
      sawAnyHeading = true;
      inDesignSection = DESIGN_HEADING_RE.test(headingMatch[2]);
      if (inDesignSection) {
        captured.push(line);
      }
      continue;
    }
    if (inDesignSection) {
      captured.push(line);
    }
  }

  let body = captured.join('\n').trim();
  if (!body && !sawAnyHeading && DESIGN_HEADING_RE.test(raw)) {
    body = raw.slice(0, 2000).trim();
  }
  if (!body) return null;

  const displayName = sourceFile.toLowerCase().includes('cursorrules')
    ? 'Repo Design Rules (.cursorrules)'
    : 'Repo Design Rules (CLAUDE.md)';
  const content = serializeRepoSkillMarkdown({
    name: displayName,
    description: `Design rules synced automatically from ${sourceFile}.`,
    scope: 'style',
    trigger: sourceFile.toLowerCase().includes('cursorrules') ? '/cursorrules' : '/claude-md',
    instructions: body,
  });
  const parsed = parseRepoSkillMarkdown(content, {
    name: displayName,
    source: 'repo',
  });
  if (!parsed) return null;

  return {
    fileName: sourceFile,
    content,
    parsed: { ...parsed, source: 'repo' },
  };
}
