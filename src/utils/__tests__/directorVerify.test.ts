import { describe, expect, it } from 'vitest';
import type { LiveDesignPatch } from '../../types/editor';
import {
  measureDirectorPatchBaseline,
  verifyAppliedLivePatch,
} from '../../core/audit/directorVerify';

interface MockNodeOptions {
  color?: string;
  backgroundColor?: string;
  scrollWidth?: number;
  clientWidth?: number;
  height?: number;
  viewportWidth?: number;
  parent?: {
    scrollWidth: number;
    clientWidth: number;
    backgroundColor?: string;
  };
}

function makeMockElement(opts: MockNodeOptions) {
  const viewportWidth = opts.viewportWidth ?? 390;
  const parentEl = opts.parent
    ? {
        scrollWidth: opts.parent.scrollWidth,
        clientWidth: opts.parent.clientWidth,
        parentElement: null,
        __computed: {
          color: '#0F172A',
          backgroundColor: opts.parent.backgroundColor ?? 'rgba(0, 0, 0, 0)',
        },
      }
    : null;

  const computedMap = new WeakMap<object, { color: string; backgroundColor: string }>();
  const el = {
    scrollWidth: opts.scrollWidth ?? 220,
    clientWidth: opts.clientWidth ?? 220,
    parentElement: parentEl,
    ownerDocument: {
      defaultView: {
        innerWidth: viewportWidth,
        getComputedStyle(node: object) {
          return (
            computedMap.get(node) ?? {
              color: '#0F172A',
              backgroundColor: 'rgba(0, 0, 0, 0)',
            }
          );
        },
      },
    },
    getBoundingClientRect() {
      return { height: opts.height ?? 44, width: opts.clientWidth ?? 220 };
    },
  };

  computedMap.set(el, {
    color: opts.color ?? '#0F172A',
    backgroundColor: opts.backgroundColor ?? '#FFFFFF',
  });
  if (parentEl) {
    computedMap.set(parentEl, parentEl.__computed);
  }

  return el as unknown as HTMLElement;
}

describe('directorVerify post-apply verification & auto-rollback', () => {
  it('verifies contrast improvement and emits a before→after Emerald note', () => {
    const beforeEl = makeMockElement({ color: '#94A3B8', backgroundColor: '#FFFFFF' });
    const afterEl = makeMockElement({ color: '#0F172A', backgroundColor: '#FFFFFF' });
    const patch: LiveDesignPatch = {
      id: 'patch-contrast-aa',
      title: 'Strengthen low-contrast copy',
      rationale: 'Meets WCAG AA contrast.',
      lawBadge: 'WCAG AA Contrast',
      targetLabel: 'Hero',
      cssOverrides: { color: '#0F172A' },
    };

    const baseline = measureDirectorPatchBaseline(beforeEl);
    const verdict = verifyAppliedLivePatch(afterEl, patch, baseline);
    expect(verdict.ok).toBe(true);
    expect(verdict.note).toMatch(/^Verified · \d+\.\d+ → \d+\.\d+:1$/);
  });

  it('rolls back contrast patches when contrast drops on the target surface', () => {
    const beforeEl = makeMockElement({ color: '#0F172A', backgroundColor: '#FFFFFF' });
    const afterEl = makeMockElement({ color: '#CBD5E1', backgroundColor: '#FFFFFF' });
    const patch: LiveDesignPatch = {
      id: 'patch-contrast-regress',
      title: 'Lighten heading color',
      rationale: 'Contrast check regression test.',
      lawBadge: 'WCAG AA Contrast',
      targetLabel: 'Heading',
      cssOverrides: { color: '#CBD5E1' },
    };

    const baseline = measureDirectorPatchBaseline(beforeEl);
    const verdict = verifyAppliedLivePatch(afterEl, patch, baseline);
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toContain('contrast dropped');
  });

  it('rolls back Buttons on One Line / overflow patch when element exceeds viewport width', () => {
    const beforeEl = makeMockElement({
      viewportWidth: 390,
      scrollWidth: 260,
      clientWidth: 260,
    });
    const afterEl = makeMockElement({
      viewportWidth: 390,
      scrollWidth: 440,
      clientWidth: 260,
    });
    const patch: LiveDesignPatch = {
      id: 'polish-wrapped-button-0',
      title: 'Keep button label on one line',
      rationale: 'Avoid wrapping.',
      lawBadge: 'Buttons on One Line',
      targetLabel: 'CTA',
      cssOverrides: { whiteSpace: 'nowrap' },
    };

    const baseline = measureDirectorPatchBaseline(beforeEl);
    const verdict = verifyAppliedLivePatch(afterEl, patch, baseline);
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toContain('overflow');
  });

  it('rolls back overflow patch when parent horizontal overflow worsens', () => {
    const beforeEl = makeMockElement({
      viewportWidth: 1280,
      scrollWidth: 200,
      parent: { scrollWidth: 300, clientWidth: 300 },
    });
    const afterEl = makeMockElement({
      viewportWidth: 1280,
      scrollWidth: 360,
      parent: { scrollWidth: 360, clientWidth: 300 },
    });
    const patch: LiveDesignPatch = {
      id: 'polish-wrapped-button-1',
      title: 'Keep CTA label on one line',
      rationale: 'Avoid wrapping.',
      lawBadge: 'Buttons on One Line',
      targetLabel: 'CTA',
      cssOverrides: { whiteSpace: 'nowrap' },
    };

    const baseline = measureDirectorPatchBaseline(beforeEl);
    const verdict = verifyAppliedLivePatch(afterEl, patch, baseline);
    expect(verdict.ok).toBe(false);
    expect(verdict.reason).toContain('parent horizontal overflow');
  });

  it('verifies overflow/nowrap patch cleanly when no overflow occurs', () => {
    const beforeEl = makeMockElement({
      viewportWidth: 390,
      scrollWidth: 180,
      parent: { scrollWidth: 360, clientWidth: 360 },
    });
    const afterEl = makeMockElement({
      viewportWidth: 390,
      scrollWidth: 200,
      parent: { scrollWidth: 360, clientWidth: 360 },
    });
    const patch: LiveDesignPatch = {
      id: 'polish-wrapped-button-2',
      title: 'Keep button label on one line',
      rationale: 'Avoid wrapping.',
      lawBadge: 'Buttons on One Line',
      targetLabel: 'CTA',
      cssOverrides: { whiteSpace: 'nowrap' },
    };

    const baseline = measureDirectorPatchBaseline(beforeEl);
    const verdict = verifyAppliedLivePatch(afterEl, patch, baseline);
    expect(verdict.ok).toBe(true);
    expect(verdict.note).toBe('Verified · No overflow');
  });

  it('verifies tap-target height >= 44px and rolls back when still under 44px', () => {
    const patch: LiveDesignPatch = {
      id: 'patch-tap-target',
      title: 'Expand compact hit targets to ≥44px',
      rationale: 'Comfortable touch height.',
      lawBadge: "Fitts's Law",
      targetLabel: 'Button',
      cssOverrides: { minHeight: '44px' },
    };

    const tooShort = makeMockElement({ height: 32 });
    const failVerdict = verifyAppliedLivePatch(tooShort, patch);
    expect(failVerdict.ok).toBe(false);
    expect(failVerdict.reason).toContain('32px');

    const tallEnough = makeMockElement({ height: 44 });
    const passVerdict = verifyAppliedLivePatch(tallEnough, patch);
    expect(passVerdict.ok).toBe(true);
    expect(passVerdict.note).toBe('Verified · 44px hit');
  });
});
