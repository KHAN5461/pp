import { describe, expect, it } from 'vitest';
import { evaluateWidthMediaQuery } from '../viewportMediaShim';

describe('viewportMediaShim evaluateWidthMediaQuery', () => {
  it('evaluates classic min-width and max-width px/rem queries', () => {
    expect(evaluateWidthMediaQuery('(min-width: 768px)', 390)).toBe(false);
    expect(evaluateWidthMediaQuery('(min-width: 768px)', 768)).toBe(true);
    expect(evaluateWidthMediaQuery('(min-width: 48rem)', 390, 16)).toBe(false);
    expect(evaluateWidthMediaQuery('(min-width: 48rem)', 768, 16)).toBe(true);
    expect(evaluateWidthMediaQuery('(max-width: 640px)', 390)).toBe(true);
    expect(evaluateWidthMediaQuery('(max-width: 640px)', 768)).toBe(false);
  });

  it('evaluates Tailwind v4 range syntax', () => {
    expect(evaluateWidthMediaQuery('(width >= 48rem)', 390, 16)).toBe(false);
    expect(evaluateWidthMediaQuery('(width >= 48rem)', 768, 16)).toBe(true);
    expect(evaluateWidthMediaQuery('(width < 40rem)', 390, 16)).toBe(true);
    expect(evaluateWidthMediaQuery('(width < 40rem)', 768, 16)).toBe(false);
  });

  it('returns null for non-width media queries', () => {
    expect(evaluateWidthMediaQuery('(prefers-color-scheme: dark)', 390)).toBeNull();
    expect(evaluateWidthMediaQuery('screen', 768)).toBeNull();
  });
});
