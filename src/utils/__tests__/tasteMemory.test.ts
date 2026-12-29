import { describe, expect, it } from 'vitest';
import {
  applyTasteSignal,
  createEmptyTasteProfile,
  formatTastePrompt,
  inferTasteFromStyles,
} from '../tasteMemory';

describe('tasteMemory', () => {
  it('infers density, corners, and surface from applied styles', () => {
    expect(inferTasteFromStyles({ padding: '8px', borderRadius: '2px', borderWidth: '1px' })).toEqual({
      density: 'compact',
      corners: 'sharp',
      surface: 'bordered',
    });
    expect(inferTasteFromStyles({ padding: '24px', borderRadius: '9999px', backgroundColor: '#18181b' })).toEqual({
      density: 'airy',
      corners: 'pill',
      surface: 'tonal',
    });
  });

  it('aggregates signals, caps dismissedRuleIds, and formats a concise prompt', () => {
    let profile = createEmptyTasteProfile('localhost');
    profile = applyTasteSignal(profile, { kind: 'styles', styles: { padding: '24px', borderRadius: '9999px' } });
    profile = applyTasteSignal(profile, { kind: 'styles', styles: { padding: '20px', borderRadius: '9999px' } });
    expect(profile.density).toBe('airy');
    expect(profile.corners).toBe('pill');

    for (let i = 0; i < 35; i++) {
      profile = applyTasteSignal(profile, { kind: 'dismiss-rule', ruleId: `rule_${i}` });
    }
    expect(profile.dismissedRuleIds).toHaveLength(30);
    expect(profile.dismissedRuleIds[0]).toBe('rule_34');

    const prompt = formatTastePrompt(profile);
    expect(prompt).toContain('density=airy');
    expect(prompt).toContain('corners=pill');
    expect(prompt).toContain('rule_34');
  });

  it('records rejected style patterns on undo/revert and injects them into formatTastePrompt', () => {
    let profile = createEmptyTasteProfile('localhost');
    profile = applyTasteSignal(profile, {
      kind: 'reject-styles',
      styles: { borderRadius: '9999px' },
    });
    profile = applyTasteSignal(profile, {
      kind: 'reject-styles',
      styles: { borderRadius: '9999px' },
    });
    profile = applyTasteSignal(profile, {
      kind: 'reject-styles',
      styles: { padding: '32px', gap: '28px' },
    });

    expect(profile.rejectedPatterns).toHaveLength(2);
    expect(profile.rejectedPatterns?.[0].label).toBe('airy spacing');
    expect(profile.rejectedPatterns?.[1].label).toBe('border-radius: 9999px');
    expect(profile.rejectedPatterns?.[1].count).toBe(2);

    const prompt = formatTastePrompt(profile);
    expect(prompt).toContain('Avoid repeating recently undone/rejected style patterns:');
    expect(prompt).toContain('airy spacing');
    expect(prompt).toContain('border-radius: 9999px');
  });
});
