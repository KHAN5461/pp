import { describe, expect, it } from 'vitest';
import type { FiberNodeInfo } from '../../types/editor';
import {
  PADDING_CYCLE,
  RADIUS_CYCLE,
  classifyElementKind,
  extractSitePaletteHexes,
  normalizeHex,
  pickReadableInk,
  stepCycleValue,
} from '../quickStyle';

function makeNode(overrides: Partial<FiberNodeInfo> = {}): FiberNodeInfo {
  return {
    vreId: 'vre-1',
    componentName: 'Box',
    sourceLocation: null,
    fallbackSelector: 'div.box',
    propsSnapshot: {},
    textContent: null,
    hierarchy: [],
    siblingGuides: [],
    computedBox: {
      rect: { top: 0, left: 0, width: 200, height: 100, right: 200, bottom: 100 },
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      padding: { top: '8px', right: '8px', bottom: '8px', left: '8px' },
      display: 'block',
      flexDirection: 'row',
      justifyContent: 'flex-start',
      alignItems: 'stretch',
      gap: '0px',
      backgroundColor: 'rgb(24, 24, 27)',
      color: 'rgb(244, 244, 245)',
      borderRadius: '8px',
      borderWidth: '0px',
      borderColor: 'transparent',
      boxShadow: 'none',
      opacity: '1',
      fontSize: '14px',
      fontWeight: '400',
      lineHeight: '20px',
      letterSpacing: '0px',
      width: '200px',
      height: '100px',
      parentDisplay: 'block',
      parentFlexDirection: 'row',
      siblingIndex: 0,
      siblingCount: 1,
    },
    ...overrides,
  };
}

describe('quickStyle helpers', () => {
  it('classifies text, image, button, and container nodes accurately', () => {
    expect(classifyElementKind(makeNode({ fallbackSelector: 'h2.title', textContent: 'Hello' }))).toBe('text');
    expect(classifyElementKind(makeNode({ fallbackSelector: 'img.avatar' }))).toBe('image');
    expect(classifyElementKind(makeNode({ componentName: 'ActionButton', fallbackSelector: 'button.cta', textContent: 'Go' }))).toBe('button');
    expect(
      classifyElementKind(
        makeNode({
          componentName: 'CardRow',
          computedBox: { ...makeNode().computedBox, display: 'flex' },
        })
      )
    ).toBe('container');
  });

  it('normalizes hex and rgb colors and ignores transparent rgba', () => {
    expect(normalizeHex('#abc')).toBe('#aabbcc');
    expect(normalizeHex('rgb(37, 99, 235)')).toBe('#2563eb');
    expect(normalizeHex('rgba(0, 0, 0, 0)')).toBeNull();
    expect(normalizeHex('transparent')).toBeNull();
  });

  it('picks readable foreground ink for light and dark surfaces', () => {
    expect(pickReadableInk('#ffffff')).toBe('#0f172a');
    expect(pickReadableInk('#0f172a')).toBe('#f8fafc');
  });

  it('extracts unique color tokens from DesignToken list', () => {
    const hexes = extractSitePaletteHexes(
      [
        { name: '--bg', value: '#0e0f12', category: 'color' },
        { name: '--accent', value: '#2563eb', category: 'color' },
        { name: '--accent-dup', value: '#2563EB', category: 'color' },
        { name: '--space', value: '16px', category: 'spacing' },
      ],
      6
    );
    expect(hexes).toEqual(['#0e0f12', '#2563eb']);
  });

  it('cycles forward and backward cleanly across spacing and radius scales', () => {
    expect(stepCycleValue(PADDING_CYCLE, '8px', 1)).toEqual({
      next: { value: '12px', label: '12px', tw: 'p-3' },
      prevLabel: '8px',
    });
    expect(stepCycleValue(PADDING_CYCLE, '12px', -1).next.value).toBe('8px');
    expect(stepCycleValue(RADIUS_CYCLE, '9999px', 1).next.value).toBe('0px');
    expect(stepCycleValue(RADIUS_CYCLE, '10px', 1).next.value).toBe('12px');
  });
});
