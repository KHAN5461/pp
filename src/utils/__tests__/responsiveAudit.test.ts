import { describe, expect, it } from 'vitest';
import { computeSafeResponsivePatch } from '../../core/audit/responsiveAudit';

describe('responsiveAudit', () => {
  it('computes safe wrapping and padding reductions for horizontal flex overflows', () => {
    const patch = computeSafeResponsivePatch({
      kind: 'overflow-x',
      display: 'flex',
      flexDirection: 'row',
      flexWrap: 'nowrap',
      paddingLeft: 32,
      paddingRight: 24,
    });

    expect(patch).toEqual({
      maxWidth: '100%',
      minWidth: '0',
      overflowWrap: 'anywhere',
      flexWrap: 'wrap',
      paddingLeft: '12px',
      paddingRight: '12px',
    });
  });

  it('leaves padding untouched when already compact and skips flexWrap on block elements', () => {
    const patch = computeSafeResponsivePatch({
      kind: 'overflow-x',
      display: 'block',
      paddingLeft: 8,
      paddingRight: 16,
    });

    expect(patch).toEqual({
      maxWidth: '100%',
      minWidth: '0',
      overflowWrap: 'anywhere',
    });
  });

  it('enforces a minimum 44px tap target height for cramped mobile buttons', () => {
    const patch = computeSafeResponsivePatch({
      kind: 'tap-target',
      height: 28,
    });

    expect(patch).toEqual({
      minHeight: '44px',
    });
  });

  it('adds inline-flex and alignItems center when promoting inline tap targets to 44px', () => {
    const patch = computeSafeResponsivePatch({
      kind: 'tap-target',
      display: 'inline',
      height: 20,
    });

    expect(patch).toEqual({
      minHeight: '44px',
      display: 'inline-flex',
      alignItems: 'center',
    });
  });
});
