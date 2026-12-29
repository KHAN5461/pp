import { describe, expect, it } from 'vitest';
import { autoHealCssOverrides } from '../../core/ai/aiAutoHeal';
import { getContrastRatio } from '../../core/tokens/contrast';

describe('aiAutoHeal', () => {
  it('snaps off-grid px spacing and radius values to the 4px grid while preserving 9999px pills', () => {
    const res = autoHealCssOverrides({
      padding: '15px',
      gap: '11px',
      borderRadius: '13px',
    });
    expect(res.cssOverrides.padding).toBe('16px');
    expect(res.cssOverrides.gap).toBe('12px');
    expect(res.cssOverrides.borderRadius).toBe('12px');
    expect(res.healedReasons).toContain('4px-grid');

    const pill = autoHealCssOverrides({ borderRadius: '9999px', padding: '0px' });
    expect(pill.cssOverrides.borderRadius).toBe('9999px');
    expect(pill.cssOverrides.padding).toBe('0px');
    expect(pill.healedReasons).not.toContain('4px-grid');
  });

  it('auto-fixes low-contrast foreground text to meet WCAG AA (>= 4.5:1)', () => {
    const res = autoHealCssOverrides({
      backgroundColor: '#111827',
      color: '#374151',
    });
    expect(res.healedReasons).toContain('contrast');
    const ratio = getContrastRatio(res.cssOverrides.color, res.cssOverrides.backgroundColor);
    expect(ratio).not.toBeNull();
    expect(ratio!.ratio).toBeGreaterThanOrEqual(4.5);

    const onLight = autoHealCssOverrides({
      backgroundColor: '#f8fafc',
      color: '#cbd5e1',
    });
    expect(onLight.healedReasons).toContain('contrast');
    const lightRatio = getContrastRatio(onLight.cssOverrides.color, onLight.cssOverrides.backgroundColor);
    expect(lightRatio!.ratio).toBeGreaterThanOrEqual(4.5);
  });

  it('upgrades display:inline interactive elements to inline-flex centered on 44px tap-target patches', () => {
    const originalWindow = globalThis.window;
    try {
      (globalThis as Record<string, unknown>).window = {
        getComputedStyle: () => ({
          display: 'inline',
          color: 'rgb(15, 23, 42)',
          backgroundColor: 'rgba(0, 0, 0, 0)',
          fontSize: '14px',
          fontWeight: '400',
        }),
      };
      const fakeLink = {
        tagName: 'A',
        getAttribute: () => null,
        getBoundingClientRect: () => ({ height: 20, width: 64 }),
        isConnected: false,
        clientWidth: 0,
        scrollWidth: 0,
      } as unknown as HTMLElement;
      const res = autoHealCssOverrides({ minHeight: '44px' }, fakeLink);
      expect(res.cssOverrides.display).toBe('inline-flex');
      expect(res.cssOverrides.alignItems).toBe('center');
      expect(res.cssOverrides.minHeight).toBe('44px');
      expect(res.healedReasons).toContain('tap-target');
    } finally {
      (globalThis as Record<string, unknown>).window = originalWindow;
    }
  });
});

