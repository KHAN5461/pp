import { describe, expect, it } from 'vitest';
import {
  classifyCodePlanWireframe,
  extractContrastTransition,
  formatReadyHandoffLabel,
  formatSettledReviewSummary,
  formatThoughtDuration,
  tokenizeCompanionProse,
} from '../companionProse';

describe('companionProse', () => {
  it('returns empty array for empty text', () => {
    expect(tokenizeCompanionProse('')).toEqual([]);
  });

  it('tokenizes inline hex codes and component chips declaratively', () => {
    expect(
      tokenizeCompanionProse('Updated <HeroBanner /> accent to #2563EB and border #fff.')
    ).toEqual([
      { kind: 'text', value: 'Updated ' },
      { kind: 'component', value: '<HeroBanner />' },
      { kind: 'text', value: ' accent to ' },
      { kind: 'hex', value: '#2563EB' },
      { kind: 'text', value: ' and border ' },
      { kind: 'hex', value: '#fff' },
      { kind: 'text', value: '.' },
    ]);
  });

  it('normalizes opening component tags to self-closing chips', () => {
    expect(tokenizeCompanionProse('Check <PrimaryButton> padding')).toEqual([
      { kind: 'text', value: 'Check ' },
      { kind: 'component', value: '<PrimaryButton />' },
      { kind: 'text', value: ' padding' },
    ]);
  });

  it('formats thought duration cleanly and suppresses sub-100ms noise', () => {
    expect(formatThoughtDuration(undefined)).toBeNull();
    expect(formatThoughtDuration(80)).toBeNull();
    expect(formatThoughtDuration(740)).toBe('0.7s');
    expect(formatThoughtDuration(1250)).toBe('1.3s');
  });

  it('extracts contrast ratio transitions across arrow notations', () => {
    expect(extractContrastTransition('Raise contrast from 3.1 → 7.2 for readability')).toEqual({
      from: '3.1',
      to: '7.2',
    });
    expect(extractContrastTransition('WCAG AA 2.8:1 -> 4.9:1')).toEqual({
      from: '2.8',
      to: '4.9',
    });
    expect(extractContrastTransition('Adjust spacing on hero')).toBeNull();
  });

  it('classifies code plan wireframe glyphs cleanly', () => {
    expect(classifyCodePlanWireframe('Upgrade to split hero')).toBe('split-hero');
    expect(classifyCodePlanWireframe('Add trust logo strip')).toBe('logo-strip');
    expect(classifyCodePlanWireframe('Reflow features into bento grid')).toBe('bento-grid');
    expect(classifyCodePlanWireframe('Polish footer rhythm')).toBe('section');
  });

  it('formats settled review summary and ready handoff copy with proper pluralization', () => {
    expect(formatSettledReviewSummary(1, 1)).toBe(
      'Staged 1 live fix and 1 layout update. Hover any row to preview on canvas.'
    );
    expect(formatSettledReviewSummary(3, 2)).toBe(
      'Staged 3 live fixes and 2 layout updates. Hover any row to preview on canvas.'
    );
    expect(formatReadyHandoffLabel(1)).toBe('1 update ready — ship via Export (⌘E).');
    expect(formatReadyHandoffLabel(4)).toBe('4 updates ready — ship via Export (⌘E).');
  });
});
