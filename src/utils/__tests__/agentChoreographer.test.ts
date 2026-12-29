import { describe, expect, it } from 'vitest';
import type { SiteDesignDirectorPlan } from '../../types/editor';
import {
  buildChoreographerSteps,
  buildHaloBadgeText,
  computeCursorPointFromRect,
  formatChoreographerDelta,
  formatMicroDeltaBadge,
  getShortFileLabel,
  isRectOffscreen,
  isSafeLivePatch,
} from '../agentChoreographer';

const samplePlan: SiteDesignDirectorPlan = {
  archetype: 'saas',
  archetypeSummary: 'Clean SaaS landing page',
  source: 'local',
  livePatches: [
    {
      id: 'patch-contrast',
      title: 'Fix muted caption contrast',
      rationale: 'Meets WCAG AA contrast.',
      lawBadge: 'WCAG AA Contrast',
      targetVreId: 'el-1',
      targetLabel: 'HeroSubtitle',
      cssOverrides: { color: '#0F172A' },
    },
    {
      id: 'patch-spacing',
      title: 'Relax hero stack gap',
      rationale: 'More breathing room.',
      lawBadge: 'Visual Rhythm',
      targetVreId: 'el-2',
      targetLabel: 'HeroSection',
      cssOverrides: { gap: '24px', paddingTop: '64px' },
    },
    {
      id: 'patch-needs-target',
      title: 'Pick button first',
      rationale: 'Requires manual selection.',
      lawBadge: 'Fitts Law',
      targetLabel: 'CTA',
      needsTarget: true,
      cssOverrides: { minHeight: '44px' },
    },
  ],
  redesignBlueprints: [
    {
      id: 'bp-1',
      title: 'Split hero grid',
      sectionLabel: 'Hero',
      lawBadge: 'Visual Hierarchy',
      rationale: 'Improves above-the-fold scannability.',
      beforeStructure: 'Centered single column',
      afterStructure: '2-column split hero with visual anchor',
      targetFiles: ['src/components/HeroSection.tsx'],
    },
  ],
};

describe('agentChoreographer helpers', () => {
  it('builds ordered live + code steps and skips patches requiring a manual target', () => {
    const steps = buildChoreographerSteps(samplePlan);
    expect(steps.map((s) => s.id)).toEqual(['patch-contrast', 'patch-spacing', 'bp-1']);
    expect(steps[0].kind).toBe('live');
    expect(steps[0].deltaSummary).toBe('color: #0F172A');
    expect(steps[1].deltaSummary).toBe('gap: 24px (+1)');
    expect(steps[2].kind).toBe('code');
    if (steps[2].kind === 'code') {
      expect(steps[2].fileLabel).toBe('HeroSection.tsx');
      expect(steps[2].deltaSummary).toBe('Queued for HeroSection.tsx');
    }
  });

  it('filters safe live patches when onlySafeLive is enabled', () => {
    expect(isSafeLivePatch(samplePlan.livePatches[0])).toBe(true);
    expect(isSafeLivePatch(samplePlan.livePatches[1])).toBe(false);
    expect(isSafeLivePatch(samplePlan.livePatches[2])).toBe(false);

    const safeSteps = buildChoreographerSteps(samplePlan, {
      onlySafeLive: true,
      includeCodePlans: false,
    });
    expect(safeSteps.map((s) => s.id)).toEqual(['patch-contrast']);
  });

  it('formats short deltas and file labels cleanly', () => {
    expect(formatChoreographerDelta({})).toBe('Live CSS polish');
    expect(formatChoreographerDelta({ backgroundColor: '#10B981' })).toBe(
      'background-color: #10B981'
    );
    expect(getShortFileLabel(['src/pages/Pricing/TierCard.tsx'], 'Pricing')).toBe('TierCard.tsx');
    expect(getShortFileLabel([], 'Pricing')).toBe('Pricing');
  });

  it('computes off-screen visibility and cursor anchor points', () => {
    expect(isRectOffscreen({ top: 100, bottom: 200, left: 40, right: 300 }, 1280, 720)).toBe(false);
    expect(isRectOffscreen({ top: 900, bottom: 1020, left: 40, right: 300 }, 1280, 720)).toBe(true);
    expect(isRectOffscreen({ top: -120, bottom: -10, left: 40, right: 300 }, 1280, 720)).toBe(true);

    const pt = computeCursorPointFromRect({ top: 100, left: 200, width: 300, height: 80 });
    expect(pt).toEqual({ x: 284, y: 128 });
  });

  it('builds consistent Morph AI halo badge copy for every phase', () => {
    expect(buildHaloBadgeText('scanning', 'HeroSection')).toBe('Morph AI · Reading HeroSection…');
    expect(
      buildHaloBadgeText('editing', 'HeroSection', {
        kind: 'live',
        deltaSummary: 'gap: 24px',
      })
    ).toBe('Morph AI · gap: 24px');
    expect(buildHaloBadgeText('done', 'HeroSection')).toBe('✓ Applied');
    expect(buildHaloBadgeText('rolled-back', 'HeroButton')).toBe('Rolled back · HeroButton');
    expect(
      buildHaloBadgeText('editing', 'Hero', { kind: 'code', fileLabel: 'HeroSection.tsx' })
    ).toBe('Morph AI · Queued for HeroSection.tsx');
  });

  it('formats crisp micro-delta badges for contrast, tap targets, and spacing', () => {
    expect(formatMicroDeltaBadge({ color: '#0F172A' }, 'Verified · 3.1 → 7.2:1')).toBe('3.1 → 7.2 AAA');
    expect(formatMicroDeltaBadge({ color: '#1E293B' }, 'Verified · 3.1 → 5.1:1')).toBe('3.1 → 5.1 AA');
    expect(formatMicroDeltaBadge({ minHeight: '44px' }, 'Verified · 44px hit')).toBe('44px target');
    expect(formatMicroDeltaBadge({ padding: '12px' })).toBe('+12px pad');
    expect(formatMicroDeltaBadge({ gap: '16px' })).toBe('16px gap');
    expect(formatMicroDeltaBadge({ borderRadius: '10px' })).toBe('10px radius');
  });
});
