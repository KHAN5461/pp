import { describe, expect, it } from 'vitest';
import { PushSnapshotStore } from '../../../ide-extension/src/snapshotStore';
import {
  extractDesignRulesSection,
  serializeRepoSkillMarkdown,
  skillSlug,
} from '../../../ide-extension/src/skillsSync';
import {
  buildHybridRemainderPrompt,
  formatApplyLockBlock,
  formatFileReferenceForIde,
} from '../export/promptBuilder';
import {
  buildWriteRepoSkillPayload,
  mergeRepoSkills,
  type MorphAgentSkill,
} from '../ai/skillsStore';
import { normalizeMorphSettings } from '../../utils/settingsStore';

describe('PushSnapshotStore (multi-file revert ring buffer)', () => {
  it('stores and pops multi-file snapshots keyed by snapshotId', () => {
    const store = new PushSnapshotStore(3);
    store.saveSnapshot('snap-1', {
      'src/Hero.tsx': 'const a = 1;',
      'src/Footer.tsx': 'const b = 2;',
    });
    store.saveSnapshot('snap-2', { 'src/Nav.tsx': 'const c = 3;' });

    expect(store.size()).toBe(2);
    expect(store.getLatest()?.snapshotId).toBe('snap-2');

    const popped = store.popSnapshot('snap-1');
    expect(popped?.files).toEqual({
      'src/Hero.tsx': 'const a = 1;',
      'src/Footer.tsx': 'const b = 2;',
    });
    expect(store.size()).toBe(1);
    expect(store.getSnapshot('snap-1')).toBeUndefined();
  });

  it('evicts oldest snapshots beyond maxSnapshots', () => {
    const store = new PushSnapshotStore(10);
    for (let i = 1; i <= 12; i++) {
      store.saveSnapshot(`snap-${i}`, { [`src/F${i}.tsx`]: `v${i}` });
    }
    expect(store.size()).toBe(10);
    expect(store.getSnapshot('snap-1')).toBeUndefined();
    expect(store.getSnapshot('snap-2')).toBeUndefined();
    expect(store.getSnapshot('snap-3')).toBeDefined();
    expect(store.getLatest()?.snapshotId).toBe('snap-12');
  });
});

describe('Apply & Lock guardrail block', () => {
  it('appends DO NOT REVERT block with exact files and properties', () => {
    const block = formatApplyLockBlock([
      { fileName: 'src/Hero.tsx', componentName: 'Hero', properties: ['p-6', 'rounded-xl'] },
    ]);
    expect(block).toContain('## Applied Direct Edits (DO NOT REVERT)');
    expect(block).toContain('`src/Hero.tsx`');
    expect(block).toContain('`<Hero />`');
    expect(block).toContain('`p-6`');
    expect(block).toContain('`rounded-xl`');

    const prompt = buildHybridRemainderPrompt(
      [{ label: 'Add Bento Grid', reason: 'New JSX section', fileName: 'src/Hero.tsx', lineNumber: 12 }],
      1,
      [{ fileName: 'src/Hero.tsx', properties: ['p-6'] }]
    );
    expect(prompt).toContain('## Applied Direct Edits (DO NOT REVERT)');
    expect(prompt).toContain('1. **Add Bento Grid**');
  });
});

describe('IDE-aware smart clipboard formatting', () => {
  it('prefixes @ for Cursor and Windsurf, plain path for VS Code and Claude Code', () => {
    expect(formatFileReferenceForIde('src/components/Hero.tsx', 42, 'cursor')).toBe(
      '@src/components/Hero.tsx:42'
    );
    expect(formatFileReferenceForIde('src/components/Hero.tsx', null, 'windsurf')).toBe(
      '@src/components/Hero.tsx'
    );
    expect(formatFileReferenceForIde('src/components/Hero.tsx', 42, 'vscode')).toBe(
      'src/components/Hero.tsx:42'
    );
    expect(formatFileReferenceForIde('@src/components/Hero.tsx', null, 'claude-code')).toBe(
      'src/components/Hero.tsx'
    );
  });

  it('persists valid preferredIde and defaults invalid values to cursor', () => {
    expect(normalizeMorphSettings({ preferredIde: 'claude-code' }).preferredIde).toBe('claude-code');
    expect(normalizeMorphSettings({ preferredIde: 'windsurf' }).preferredIde).toBe('windsurf');
    expect(normalizeMorphSettings({ preferredIde: 'unknown-ide' }).preferredIde).toBe('cursor');
  });
});

describe('Two-way .morph/skills/ sync serialization', () => {
  it('serializes skills with YAML frontmatter and extracts safe slugs', () => {
    expect(skillSlug('Brand: Minimal & Clean!')).toBe('brand-minimal-clean');
    const md = serializeRepoSkillMarkdown({
      name: 'Brand Minimal',
      description: 'Keep hairlines crisp',
      scope: 'style',
      trigger: '/brand',
      instructions: '- Use 1px borders\n- Use tabular-nums',
      tokenConstraints: ['border-radius: 12px'],
    });
    expect(md).toContain('name: Brand Minimal');
    expect(md).toContain('scope: style');
    expect(md).toContain('trigger: /brand');
    expect(md).toContain('tokens: ["border-radius: 12px"]');
    expect(md).toContain('- Use 1px borders');
  });

  it('extracts design sections from CLAUDE.md and ignores unrelated sections', () => {
    const doc = [
      '# Testing',
      '- Run vitest',
      '',
      '## Design & Tailwind Rules',
      '- Prefer gap-4 and rounded-xl',
      '- Never use drop shadows',
      '',
      '## Database',
      '- Use Postgres',
    ].join('\n');

    const extracted = extractDesignRulesSection(doc, 'CLAUDE.md');
    expect(extracted).not.toBeNull();
    expect(extracted?.parsed?.source).toBe('repo');
    expect(extracted?.content).toContain('Prefer gap-4 and rounded-xl');
    expect(extracted?.content).not.toContain('Use Postgres');
  });

  it('merges repo skills cleanly and builds WRITE_REPO_SKILL payload', () => {
    const custom: MorphAgentSkill = {
      id: 'custom-1',
      name: 'My Custom',
      description: 'Local rule',
      scope: 'style',
      instructions: '- Keep calm spacing',
      enabled: true,
      source: 'edits',
      updatedAt: 1,
    };
    const repo: MorphAgentSkill = {
      id: 'repo-brand',
      name: 'Repo Brand',
      description: 'Synced rule',
      scope: 'style',
      instructions: '- Use neutral surfaces',
      enabled: true,
      source: 'repo',
      updatedAt: 2,
    };
    const merged = mergeRepoSkills([custom], [repo]);
    expect(merged).toHaveLength(2);
    expect(merged[1].source).toBe('repo');

    const payload = buildWriteRepoSkillPayload(custom);
    expect(payload.type).toBe('WRITE_REPO_SKILL');
    expect(payload.name).toBe('My Custom');
    expect(payload.instructions).toBe('- Keep calm spacing');
  });
});
