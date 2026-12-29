import { describe, expect, it } from 'vitest';
import {
  parseTailwindClassToCss,
  prefixTailwindForPseudoState,
  suggestTailwindTokens,
} from '../../core/tokens/tailwindMapper';

describe('parseTailwindClassToCss', () => {
  it('maps spacing utilities (padding, margin, gap)', () => {
    expect(parseTailwindClassToCss('p-4')).toEqual({
      paddingTop: '16px',
      paddingRight: '16px',
      paddingBottom: '16px',
      paddingLeft: '16px',
    });
    expect(parseTailwindClassToCss('px-5')).toEqual({
      paddingLeft: '20px',
      paddingRight: '20px',
    });
    expect(parseTailwindClassToCss('py-2')).toEqual({
      paddingTop: '8px',
      paddingBottom: '8px',
    });
    expect(parseTailwindClassToCss('mt-3')).toEqual({ marginTop: '12px' });
    expect(parseTailwindClassToCss('-mt-2')).toEqual({ marginTop: '-8px' });
    expect(parseTailwindClassToCss('mx-auto')).toEqual({
      marginLeft: 'auto',
      marginRight: 'auto',
    });
    expect(parseTailwindClassToCss('gap-6')).toEqual({ gap: '24px' });
  });

  it('maps radius, sizing, layout, shadow, and opacity', () => {
    expect(parseTailwindClassToCss('rounded-2xl')).toEqual({ borderRadius: '16px' });
    expect(parseTailwindClassToCss('rounded-full')).toEqual({ borderRadius: '9999px' });
    expect(parseTailwindClassToCss('rounded')).toEqual({ borderRadius: '4px' });
    expect(parseTailwindClassToCss('w-full')).toEqual({ width: '100%' });
    expect(parseTailwindClassToCss('h-10')).toEqual({ height: '40px' });
    expect(parseTailwindClassToCss('flex')).toEqual({ display: 'flex' });
    expect(parseTailwindClassToCss('grid')).toEqual({ display: 'grid' });
    expect(parseTailwindClassToCss('items-center')).toEqual({ alignItems: 'center' });
    expect(parseTailwindClassToCss('justify-between')).toEqual({
      justifyContent: 'space-between',
    });
    expect(parseTailwindClassToCss('shadow-md')?.boxShadow).toContain('rgba');
    expect(parseTailwindClassToCss('opacity-75')).toEqual({ opacity: '0.75' });
  });

  it('maps typography, colors, borders, and arbitrary values', () => {
    expect(parseTailwindClassToCss('text-lg')).toEqual({ fontSize: '18px' });
    expect(parseTailwindClassToCss('text-white')).toEqual({ color: '#ffffff' });
    expect(parseTailwindClassToCss('font-semibold')).toEqual({ fontWeight: '600' });
    expect(parseTailwindClassToCss('bg-blue-600')).toEqual({ backgroundColor: '#2563eb' });
    expect(parseTailwindClassToCss('border')).toEqual({ borderWidth: '1px' });
    expect(parseTailwindClassToCss('border-2')).toEqual({ borderWidth: '2px' });
    expect(parseTailwindClassToCss('p-[18px]')).toEqual({
      paddingTop: '18px',
      paddingRight: '18px',
      paddingBottom: '18px',
      paddingLeft: '18px',
    });
    expect(parseTailwindClassToCss('bg-[#2563EB]')).toEqual({ backgroundColor: '#2563EB' });
    expect(parseTailwindClassToCss('text-[15px]')).toEqual({ fontSize: '15px' });
    expect(parseTailwindClassToCss('border-[#10B981]')).toEqual({ borderColor: '#10B981' });
    expect(parseTailwindClassToCss('hover:bg-blue-600')).toEqual({ backgroundColor: '#2563eb' });
    expect(parseTailwindClassToCss('not-a-real-class')).toBeNull();
    expect(parseTailwindClassToCss('   ')).toBeNull();
  });
});

describe('suggestTailwindTokens', () => {
  it('returns at most 8 relevant prefix-ranked suggestions including site palette hexes', () => {
    const rounded = suggestTailwindTokens('rounded-');
    expect(rounded.length).toBeGreaterThan(0);
    expect(rounded.length).toBeLessThanOrEqual(8);
    expect(rounded.every((t) => t.startsWith('rounded-'))).toBe(true);

    const palette = suggestTailwindTokens('bg-[#25', ['#2563EB', '#10B981']);
    expect(palette).toContain('bg-[#2563EB]');

    expect(suggestTailwindTokens('')).toHaveLength(8);
  });

  it('prefixes Tailwind classes for hover and focus pseudo-states without double-prefixing', () => {
    expect(prefixTailwindForPseudoState('bg-blue-600', 'default')).toBe('bg-blue-600');
    expect(prefixTailwindForPseudoState('bg-blue-600', 'hover')).toBe('hover:bg-blue-600');
    expect(prefixTailwindForPseudoState('ring-2', 'focus')).toBe('focus-visible:ring-2');
    expect(prefixTailwindForPseudoState('hover:bg-blue-600', 'hover')).toBe('hover:bg-blue-600');
  });
});
