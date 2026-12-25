import { describe, expect, it } from 'vitest';
import type { DesignToken } from '../../types/editor';
import {
  computeContrastRatio,
  evaluateElementCritique,
  parseCssColor,
  type ElementAuditSample,
} from '../companionCritique';

function makeSample(overrides: Partial<ElementAuditSample> = {}): ElementAuditSample {
  return {
    vreId: 'vre-1',
    componentName: 'ActionBtn',
    tagName: 'BUTTON',
    textContent: 'Click here',
    ariaLabel: '',
    role: '',
    hasSvgChild: false,
    isInteractive: true,
    width: 120,
    height: 36,
    fontSizePx: 14,
    color: '#94a3b8',
    backgroundColor: '#f8fafc',
    borderRadiusPx: 10,
    paddingTopPx: 4,
    paddingRightPx: 8,
    paddingBottomPx: 4,
    paddingLeftPx: 8,
    scrollWidth: 140,
    clientWidth: 120,
    ...overrides,
  };
}

describe('companionCritique', () => {
  it('parses CSS colors and calculates accurate WCAG contrast ratios', () => {
    expect(parseCssColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseCssColor('rgba(15, 23, 42, 0.5)')).toEqual({ r: 15, g: 23, b: 42, a: 0.5 });
    expect(parseCssColor('transparent')).toEqual({ r: 0, g: 0, b: 0, a: 0 });

    const bw = computeContrastRatio('#000000', '#ffffff');
    expect(bw).toBeCloseTo(21, 1);

    const low = computeContrastRatio('#94a3b8', '#f8fafc');
    expect(low).not.toBeNull();
    expect(low!).toBeLessThan(3);
  });

  it('flags contrast, <44px tap targets, missing aria-label, clipped text, and heading jumps in @a11y', () => {
    const iconBtn = makeSample({
      vreId: 'vre-icon',
      textContent: '',
      hasSvgChild: true,
      width: 32,
      height: 32,
    });
    const heading = makeSample({
      vreId: 'vre-h4',
      tagName: 'H4',
      isInteractive: false,
      textContent: 'Details',
      headingLevel: 4,
      previousHeadingLevel: 1,
      color: '#0f172a',
      backgroundColor: '#ffffff',
      scrollWidth: 100,
      clientWidth: 100,
    });

    const fixes = evaluateElementCritique([makeSample(), iconBtn, heading], { mode: 'a11y' });
    expect(fixes.some((f) => f.id.startsWith('a11y_contrast'))).toBe(true);
    expect(fixes.some((f) => f.id.startsWith('a11y_tap'))).toBe(true);
    expect(fixes.some((f) => f.id.startsWith('a11y_aria'))).toBe(true);
    expect(fixes.some((f) => f.id.startsWith('a11y_clip'))).toBe(true);
    expect(fixes.some((f) => f.id.startsWith('a11y_heading'))).toBe(true);
  });

  it('includes usability and copy fixes in @critic and supports push-back filtering', () => {
    const fixes = evaluateElementCritique([makeSample()], { mode: 'critic' });
    expect(fixes.some((f) => f.lens === 'usability')).toBe(true);
    expect(fixes.some((f) => f.lens === 'copy' && f.textOverride === 'Continue')).toBe(true);

    const noContrast = evaluateElementCritique([makeSample()], {
      mode: 'critic',
      pushBackNote: 'skip contrast',
    });
    expect(noContrast.some((f) => f.id.startsWith('a11y_contrast'))).toBe(false);

    const onlyCopy = evaluateElementCritique([makeSample()], {
      mode: 'critic',
      pushBackNote: 'only copy',
    });
    expect(onlyCopy.every((f) => f.lens === 'copy')).toBe(true);
  });

  it('detects color and radius token drift in @brand mode', () => {
    const tokens: DesignToken[] = [
      {
        name: '--brand-surface',
        value: '#18181b',
        category: 'color',
      },
      {
        name: '--radius-card',
        value: '12px',
        category: 'radius',
      },
    ];
    const driftSample = makeSample({
      backgroundColor: '#2a2a36',
      borderRadiusPx: 9,
    });
    const fixes = evaluateElementCritique([driftSample], { mode: 'brand', tokens });
    expect(fixes.some((f) => f.id.startsWith('brand_bg') && f.tokenName === '--brand-surface')).toBe(true);
    expect(fixes.some((f) => f.id.startsWith('brand_radius') && f.tokenName === '--radius-card')).toBe(true);
  });

  it('combines a11y, usability, copy, and brand checks sorted by severity in unified @review mode', () => {
    const tokens: DesignToken[] = [
      { name: '--brand-surface', value: '#18181b', category: 'color' },
      { name: '--radius-card', value: '12px', category: 'radius' },
    ];
    const sample = makeSample({
      backgroundColor: '#2a2a36',
      borderRadiusPx: 9,
      color: '#64748b',
    });
    const fixes = evaluateElementCritique([sample], { mode: 'review', tokens });
    const lenses = new Set(fixes.map((f) => f.lens));
    expect(lenses.has('a11y')).toBe(true);
    expect(lenses.has('usability')).toBe(true);
    expect(lenses.has('copy')).toBe(true);
    expect(lenses.has('brand')).toBe(true);

    const rank = { high: 0, medium: 1, low: 2 };
    for (let i = 1; i < fixes.length; i++) {
      expect(rank[fixes[i].severity]).toBeGreaterThanOrEqual(rank[fixes[i - 1].severity]);
    }
  });
});
