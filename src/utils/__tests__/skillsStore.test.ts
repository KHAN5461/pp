import { describe, expect, it } from 'vitest';
import {
  BUILT_IN_SKILLS,
  MAX_ACTIVE_SKILLS,
  SKILLS_STORAGE_KEY,
  clearActiveSkills,
  createSkillFromDesignMd,
  createSkillFromEdits,
  deleteCustomSkill,
  enforceMaxActiveSkills,
  formatActiveSkillsPrompt,
  getActiveSkills,
  getAllSkills,
  loadSkillsState,
  parseMorphSkillMarkdown,
  serializeMorphSkillMarkdown,
  suggestSkillsForContext,
  toggleActiveSkill,
  upsertCustomSkill,
} from '../../core/ai/skillsStore';
import { buildCompactDesignContext } from '../../core/ai/aiDesignContext';
import type { EditSession, FiberNodeInfo, VisualScanSnapshot } from '../../types/editor';
import { createEmptyTasteProfile } from '../tasteMemory';

function createMemoryStorage(): Pick<
  Storage,
  'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'
> {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(key: string) {
      return map.get(key) ?? null;
    },
    setItem(key: string, value: string) {
      map.set(key, value);
    },
    removeItem(key: string) {
      map.delete(key);
    },
  };
}

describe('Morph Agent Skills Engine (skillsStore)', () => {
  it('ships all 5 required built-in starter skills with triggers and scopes', () => {
    expect(BUILT_IN_SKILLS).toHaveLength(5);
    const names = BUILT_IN_SKILLS.map((s) => s.name);
    expect(names).toEqual([
      'Portfolio Architect',
      'Bento & Apple Minimal',
      'Conversion / CRO Optimizer',
      'WCAG AAA Guard',
      'Tailwind / Shadcn Strict',
    ]);
    expect(BUILT_IN_SKILLS.map((s) => s.trigger)).toEqual([
      '/portfolio',
      '/bento',
      '/cro',
      '/wcag-aaa',
      '/shadcn',
    ]);
    expect(BUILT_IN_SKILLS.every((s) => s.builtIn && s.source === 'built-in' && s.enabled)).toBe(
      true
    );
  });

  it('round-trips YAML frontmatter and Markdown body via parse/serialize', () => {
    const sample = BUILT_IN_SKILLS[1]; // Bento & Apple Minimal
    const md = serializeMorphSkillMarkdown(sample);
    expect(md).toContain('---');
    expect(md).toContain('name: "Bento & Apple Minimal"');
    expect(md).toContain('scope: structure');
    expect(md).toContain('trigger: /bento');
    expect(md).toContain('tokens:');
    expect(md).toContain('autoMatch:');

    const parsed = parseMorphSkillMarkdown(md);
    expect(parsed).not.toBeNull();
    expect(parsed!.name).toBe('Bento & Apple Minimal');
    expect(parsed!.scope).toBe('structure');
    expect(parsed!.trigger).toBe('/bento');
    expect(parsed!.tokenConstraints).toEqual(sample.tokenConstraints);
    expect(parsed!.autoMatch).toEqual(sample.autoMatch);
    expect(parsed!.instructions).toContain('asymmetric Bento grid cards');
    expect(parsed!.builtIn).toBe(false);
    expect(parsed!.source).toBe('custom');
  });

  it('parses plain-English rules without YAML frontmatter', () => {
    const parsed = parseMorphSkillMarkdown('Use crisp borders and generous 24px padding.');
    expect(parsed).not.toBeNull();
    expect(parsed!.scope).toBe('style');
    expect(parsed!.instructions).toContain('Use crisp borders');
  });

  it('enforces max-2 active skill stacking and prefers same-scope replacement', () => {
    const all = getAllSkills();
    // Activate 1 structure + 1 style
    let active = enforceMaxActiveSkills([], 'builtin-portfolio-architect', all);
    active = enforceMaxActiveSkills(active, 'builtin-tailwind-shadcn-strict', all);
    expect(active).toEqual([
      'builtin-portfolio-architect',
      'builtin-tailwind-shadcn-strict',
    ]);
    expect(active).toHaveLength(MAX_ACTIVE_SKILLS);

    // Activating another structure skill replaces Portfolio Architect, keeping Tailwind Strict
    active = enforceMaxActiveSkills(active, 'builtin-bento-apple-minimal', all);
    expect(active).toEqual([
      'builtin-bento-apple-minimal',
      'builtin-tailwind-shadcn-strict',
    ]);

    // Activating an audit skill when structure + style are active evicts the oldest
    active = enforceMaxActiveSkills(active, 'builtin-wcag-aaa-guard', all);
    expect(active).toHaveLength(MAX_ACTIVE_SKILLS);
    expect(active).toContain('builtin-wcag-aaa-guard');
    expect(active).toContain('builtin-tailwind-shadcn-strict');

    // Toggling an active skill removes it
    active = enforceMaxActiveSkills(active, 'builtin-wcag-aaa-guard', all);
    expect(active).toEqual(['builtin-tailwind-shadcn-strict']);
  });

  it('persists custom skills and active IDs via safeStorage', () => {
    const storage = createMemoryStorage();
    let state = loadSkillsState(storage);
    expect(state.customSkills).toEqual([]);
    expect(state.activeSkillIds).toEqual([]);

    const custom = parseMorphSkillMarkdown(
      '---\nname: Editorial Serif\nscope: style\ntrigger: /editorial\n---\nUse Georgia headings.',
      { source: 'custom' }
    )!;
    state = upsertCustomSkill(storage ? state : state, custom, true, storage);
    expect(storage.getItem(SKILLS_STORAGE_KEY)).toBeTruthy();

    const reloaded = loadSkillsState(storage);
    expect(reloaded.customSkills).toHaveLength(1);
    expect(reloaded.customSkills[0].name).toBe('Editorial Serif');
    expect(reloaded.activeSkillIds).toEqual([custom.id]);

    const toggledOff = toggleActiveSkill(reloaded, custom.id, storage);
    expect(toggledOff.activeSkillIds).toEqual([]);

    const reactivated = toggleActiveSkill(toggledOff, custom.id, storage);
    expect(getActiveSkills(reactivated).map((s) => s.id)).toEqual([custom.id]);

    const cleared = clearActiveSkills(reactivated, storage);
    expect(cleared.activeSkillIds).toEqual([]);

    const deleted = deleteCustomSkill(cleared, custom.id, storage);
    expect(deleted.customSkills).toEqual([]);
  });

  it('formats active skills instructions and token constraints for AI system context', () => {
    const prompt = formatActiveSkillsPrompt([BUILT_IN_SKILLS[3]]);
    expect(prompt).toContain('Active Agent Skills');
    expect(prompt).toContain('WCAG AAA Guard');
    expect(prompt).toContain('7:1');
    expect(prompt).toContain('Token Constraints:');
  });

  it('suggests relevant skills on contrast issues, pricing/CTA nodes, and prompt keywords', () => {
    const contrastSuggestion = suggestSkillsForContext({
      contrastIssuesCount: 3,
      activeSkillIds: [],
    });
    expect(contrastSuggestion?.skill.id).toBe('builtin-wcag-aaa-guard');

    const dismissed = new Set(['builtin-wcag-aaa-guard']);
    expect(
      suggestSkillsForContext({
        contrastIssuesCount: 3,
        activeSkillIds: [],
        dismissedIds: dismissed,
      })
    ).toBeNull();

    const ctaNode = {
      componentName: 'PricingCard',
      textContent: 'Upgrade plan now',
      fallbackSelector: 'button.pricing-cta',
    } as FiberNodeInfo;
    const croSuggestion = suggestSkillsForContext({
      selectedNode: ctaNode,
      activeSkillIds: [],
    });
    expect(croSuggestion?.skill.id).toBe('builtin-cro-optimizer');

    const keywordSuggestion = suggestSkillsForContext({
      prompt: 'Turn this into a clean bento layout',
      activeSkillIds: [],
    });
    expect(keywordSuggestion?.skill.id).toBe('builtin-bento-apple-minimal');
  });

  it('converts a Morph Lens VisualScanSnapshot into a reusable DESIGN.md skill', () => {
    const snapshot: VisualScanSnapshot = {
      url: 'https://linear.app/pricing',
      title: 'Linear',
      viewport: { width: 1440, height: 900 },
      overflowCount: 0,
      componentsCount: 12,
      contrastPassCount: 10,
      contrastTotalCount: 10,
      palette: [
        { role: 'Canvas', hex: '#0E0F12', rgb: 'rgb(14, 15, 18)', usageCount: 4 },
        { role: 'Primary', hex: '#2563EB', rgb: 'rgb(37, 99, 235)', usageCount: 2 },
      ],
      typography: [
        {
          role: 'Heading',
          fontFamily: 'Inter',
          fontSize: '40px',
          fontWeight: '600',
          lineHeight: '1.1',
        },
      ],
      h1BodyRatio: 2.5,
      spacingScale: ['4px', '8px', '16px', '24px'],
      radiiScale: ['8px', '12px'],
      regions: [],
      auditIssues: [],
      scannedAt: Date.now(),
    };
    const skill = createSkillFromDesignMd({ snapshot, loadedFonts: ['JetBrains Mono'] });
    expect(skill.source).toBe('lens');
    expect(skill.scope).toBe('style');
    expect(skill.name).toContain('linear.app');
    expect(skill.instructions).toContain('#0E0F12');
    expect(skill.instructions).toContain('Inter');
    expect(skill.instructions).toContain('JetBrains Mono');
    expect(skill.tokenConstraints?.some((t) => t.includes('4px'))).toBe(true);
  });

  it('distills active edits and tasteMemory into a reusable custom skill', () => {
    const edits = [
      {
        id: 'e1',
        vreId: 'v1',
        enabled: true,
        target: {
          componentName: 'Card',
          sourceLocation: null,
          fallbackSelector: '.card',
          hierarchy: [],
        },
        userIntentNote: '',
        overrides: { padding: '24px', borderRadius: '12px' },
        styleDeltas: [],
        layoutReorder: null,
        motionSpec: null,
        comments: [],
        updatedAt: Date.now(),
      },
    ] as unknown as EditSession[];
    const taste = createEmptyTasteProfile('example.com');
    taste.density = 'airy';
    taste.corners = 'rounded';
    const skill = createSkillFromEdits({ edits, tasteProfile: taste });
    expect(skill.source).toBe('edits');
    expect(skill.scope).toBe('style');
    expect(skill.tokenConstraints).toContain('padding: 24px');
    expect(skill.instructions).toContain('density=airy');
  });

  it('injects active skills into buildCompactDesignContext output', () => {
    const ctx = buildCompactDesignContext(null, [], [BUILT_IN_SKILLS[0]]);
    expect(ctx.designContext).toContain('Portfolio Architect');
    expect(ctx.designContext).toContain('Active Agent Skills');
  });
});
