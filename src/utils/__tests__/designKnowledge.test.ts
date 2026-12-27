import { describe, expect, it } from 'vitest';
import {
  ALL_DESIGN_RULES,
  ARCHETYPE_RULES,
  DESIGN_SYSTEM_RULES,
  SECTION_BLUEPRINTS,
  UX_LAW_RULES,
  formatKnowledgePromptBlock,
  selectRelevantDesignRules,
  type WebsiteArchetype,
} from '../designKnowledge';

describe('designKnowledge mini-RAG', () => {
  it('contains exact curated counts across all 4 collections', () => {
    expect(UX_LAW_RULES).toHaveLength(12);
    expect(DESIGN_SYSTEM_RULES).toHaveLength(15);
    expect(ARCHETYPE_RULES).toHaveLength(36);
    expect(ALL_DESIGN_RULES).toHaveLength(63);
    expect(SECTION_BLUEPRINTS).toHaveLength(12);

    const archetypes: WebsiteArchetype[] = [
      'portfolio',
      'saas',
      'ecommerce',
      'dashboard',
      'docs',
      'agency',
    ];
    for (const arch of archetypes) {
      const count = ARCHETYPE_RULES.filter((r) => r.archetypes?.includes(arch)).length;
      expect(count).toBe(6);
    }
  });

  it('retrieves default 7 rules + 2 blueprints without leaking other archetype playbooks', () => {
    const start = performance.now();
    const res = selectRelevantDesignRules({ archetype: 'portfolio' });
    const elapsedMs = performance.now() - start;

    expect(res.rules).toHaveLength(7);
    expect(res.blueprints).toHaveLength(2);
    expect(elapsedMs).toBeLessThan(20);

    for (const rule of res.rules) {
      if (rule.category === 'archetype') {
        expect(rule.archetypes).toContain('portfolio');
      }
    }
    for (const bp of res.blueprints) {
      expect(bp.archetypes).toContain('portfolio');
    }
  });

  it('boosts rules matching audit tags and element kinds', () => {
    const res = selectRelevantDesignRules({
      archetype: 'saas',
      auditTags: ['contrast', 'tap-target'],
      elementKind: 'button',
      maxRules: 6,
      maxBlueprints: 2,
    });

    const lawNames = res.rules.map((r) => r.law);
    expect(lawNames).toContain('WCAG AA Contrast');
    expect(lawNames).toContain("Fitts's Law");
  });

  it('boosts prompt-relevant rules and blueprints', () => {
    const res = selectRelevantDesignRules({
      archetype: 'saas',
      userPrompt: 'redesign the pricing section with 3 anchored tiers',
      maxRules: 7,
      maxBlueprints: 2,
    });

    expect(res.blueprints.some((bp) => bp.id === 'bp-anchored-pricing')).toBe(true);
    expect(res.rules.some((r) => r.id === 'arch-saas-anchored-pricing')).toBe(true);
  });

  it('formats a compact prompt block citing every retrieved law name', () => {
    const selection = selectRelevantDesignRules({
      archetype: 'ecommerce',
      auditTags: ['contrast', 'overflow'],
      maxRules: 7,
      maxBlueprints: 2,
    });

    const block = formatKnowledgePromptBlock(selection);
    // Rough token budget check: ~4 chars per token; expect compact block well under 1000 tokens
    const approxTokens = Math.ceil(block.length / 4);
    expect(approxTokens).toBeGreaterThan(120);
    expect(approxTokens).toBeLessThan(800);

    for (const rule of selection.rules) {
      expect(block).toContain(rule.law);
    }
    for (const bp of selection.blueprints) {
      expect(block).toContain(bp.name);
    }
  });
});
