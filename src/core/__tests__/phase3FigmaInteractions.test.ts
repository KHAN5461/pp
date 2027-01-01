import { afterEach, describe, expect, it } from 'vitest';
import {
  clearStyleClipboard,
  extractStyleClipboard,
  loadStyleClipboard,
  saveStyleClipboard,
  styleClipboardToPatch,
} from '../dom/styleClipboard';
import { computeArrowNudge } from '../../content/hooks/useShortcuts';
import { computeScrubValue } from '../../content/components/ui/ScrubNumberInput';

describe('styleClipboard (Copy / Paste Styles)', () => {
  afterEach(() => {
    clearStyleClipboard();
  });

  it('extracts meaningful style tokens and ignores transparent/none/0px defaults', () => {
    const mockEl = { tagName: 'BUTTON' };
    const mockWin = {
      getComputedStyle: () =>
        ({
          fontFamily: 'Inter, sans-serif',
          fontSize: '14px',
          fontWeight: '600',
          lineHeight: '20px',
          letterSpacing: 'normal',
          color: 'rgb(255, 255, 255)',
          backgroundColor: 'rgb(37, 99, 235)',
          borderWidth: '0px',
          borderStyle: 'none',
          borderColor: 'rgb(0, 0, 0)',
          borderRadius: '8px',
          boxShadow: 'none',
        }) as unknown as CSSStyleDeclaration,
    };

    const snapshot = extractStyleClipboard(mockEl, 'Primary CTA', mockWin);
    expect(snapshot.sourceLabel).toBe('Primary CTA');
    expect(snapshot.tokens.fontSize).toBe('14px');
    expect(snapshot.tokens.fontWeight).toBe('600');
    expect(snapshot.tokens.color).toBe('rgb(255, 255, 255)');
    expect(snapshot.tokens.backgroundColor).toBe('rgb(37, 99, 235)');
    expect(snapshot.tokens.borderRadius).toBe('8px');
    expect(snapshot.tokens.letterSpacing).toBeUndefined();
    expect(snapshot.tokens.borderWidth).toBeUndefined();
    expect(snapshot.tokens.borderStyle).toBeUndefined();
    expect(snapshot.tokens.boxShadow).toBeUndefined();
  });

  it('skips transparent backgrounds and converts snapshot to flat patch', () => {
    const mockWin = {
      getComputedStyle: () =>
        ({
          fontFamily: 'Geist, sans-serif',
          fontSize: '16px',
          fontWeight: '400',
          lineHeight: '24px',
          letterSpacing: '-0.01em',
          color: 'rgb(17, 24, 39)',
          backgroundColor: 'rgba(0, 0, 0, 0)',
          borderWidth: '1px',
          borderStyle: 'solid',
          borderColor: 'rgb(229, 231, 235)',
          borderRadius: '0px',
          boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
        }) as unknown as CSSStyleDeclaration,
    };

    const snapshot = extractStyleClipboard(
      { tagName: 'DIV', style: { fontFamily: 'Geist, sans-serif' } },
      '  ',
      mockWin
    );
    expect(snapshot.sourceLabel).toBe('div');
    expect(snapshot.tokens.backgroundColor).toBeUndefined();
    expect(snapshot.tokens.borderRadius).toBeUndefined();

    saveStyleClipboard(snapshot);
    expect(loadStyleClipboard()?.sourceLabel).toBe('div');

    const patch = styleClipboardToPatch(loadStyleClipboard());
    expect(patch).toEqual({
      fontFamily: 'Geist, sans-serif',
      fontSize: '16px',
      fontWeight: '400',
      lineHeight: '24px',
      letterSpacing: '-0.01em',
      color: 'rgb(17, 24, 39)',
      borderWidth: '1px',
      borderStyle: 'solid',
      borderColor: 'rgb(229, 231, 235)',
      boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
    });
    expect(styleClipboardToPatch(null)).toEqual({});
  });
});

describe('computeArrowNudge (Keyboard Nudge Math)', () => {
  it('nudges 1px per arrow press without Shift', () => {
    expect(computeArrowNudge(10, 20, 'ArrowLeft', false)).toEqual({ nextX: 9, nextY: 20 });
    expect(computeArrowNudge(10, 20, 'ArrowRight', false)).toEqual({ nextX: 11, nextY: 20 });
    expect(computeArrowNudge(10, 20, 'ArrowUp', false)).toEqual({ nextX: 10, nextY: 19 });
    expect(computeArrowNudge(10, 20, 'ArrowDown', false)).toEqual({ nextX: 10, nextY: 21 });
  });

  it('nudges 8px per arrow press with Shift', () => {
    expect(computeArrowNudge(10, 20, 'ArrowLeft', true)).toEqual({ nextX: 2, nextY: 20 });
    expect(computeArrowNudge(10, 20, 'ArrowRight', true)).toEqual({ nextX: 18, nextY: 20 });
    expect(computeArrowNudge(10, 20, 'ArrowUp', true)).toEqual({ nextX: 10, nextY: 12 });
    expect(computeArrowNudge(10, 20, 'ArrowDown', true)).toEqual({ nextX: 10, nextY: 28 });
  });

  it('leaves coordinates unchanged for non-arrow keys', () => {
    expect(computeArrowNudge(5, -3, 'KeyA', false)).toEqual({ nextX: 5, nextY: -3 });
  });
});

describe('computeScrubValue (ScrubNumberInput)', () => {
  it('scrubs 1px per 2px horizontal drag normally', () => {
    expect(computeScrubValue(16, 20, false)).toBe(26);
    expect(computeScrubValue(16, -10, false)).toBe(11);
  });

  it('snaps in 8px steps when Shift is held', () => {
    expect(computeScrubValue(16, 15, true)).toBe(32);
    expect(computeScrubValue(16, -9, true)).toBe(8);
  });

  it('clamps scrubbed values within min and max bounds', () => {
    expect(computeScrubValue(4, -50, false, 0, 100)).toBe(0);
    expect(computeScrubValue(90, 80, false, 0, 100)).toBe(100);
  });
});
