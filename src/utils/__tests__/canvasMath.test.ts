import { describe, expect, it } from 'vitest';
import {
  createStructuralIntent,
  extractCopyableStyles,
  formatStructuralIntentLabel,
  snapGapToTailwind,
  snapRadiusToTailwind,
} from '../../core/dom/canvasMath';
import { compileAgentJson } from '../../core/export/jsonCompiler';
import { buildAgentPrompt } from '../../core/export/promptBuilder';
import type { ComputedBox, EditSession } from '../../types/editor';

const sampleBox: ComputedBox = {
  rect: { top: 0, left: 0, width: 200, height: 80, right: 200, bottom: 80 },
  margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
  padding: { top: '12px', right: '16px', bottom: '12px', left: '16px' },
  display: 'flex',
  flexDirection: 'row',
  justifyContent: 'flex-start',
  alignItems: 'center',
  gap: '12px',
  backgroundColor: 'rgb(24, 24, 27)',
  color: 'rgb(244, 244, 245)',
  borderRadius: '12px',
  borderWidth: '1px',
  borderColor: 'rgb(63, 63, 70)',
  boxShadow: '0 4px 12px rgba(0,0,0,0.2)',
  opacity: '1',
  fontSize: '14px',
  fontWeight: '600',
  lineHeight: '20px',
  letterSpacing: '-0.01em',
  width: '200px',
  height: '80px',
  parentDisplay: 'block',
  parentFlexDirection: 'row',
  siblingIndex: 0,
  siblingCount: 2,
};

describe('canvasMath', () => {
  it('snaps gap values to Tailwind 4px spacing tokens', () => {
    expect(snapGapToTailwind(0)).toEqual({ px: 0, token: 'gap-0' });
    expect(snapGapToTailwind(11)).toEqual({ px: 12, token: 'gap-3' });
    expect(snapGapToTailwind(17)).toEqual({ px: 16, token: 'gap-4' });
    expect(snapGapToTailwind(23)).toEqual({ px: 24, token: 'gap-6' });
    expect(snapGapToTailwind(-4)).toEqual({ px: 0, token: 'gap-0' });
  });

  it('snaps border radius values to Tailwind rounded tokens', () => {
    expect(snapRadiusToTailwind(0)).toEqual({ px: 0, token: 'rounded-none' });
    expect(snapRadiusToTailwind(6)).toEqual({ px: 6, token: 'rounded-md' });
    expect(snapRadiusToTailwind(11)).toEqual({ px: 12, token: 'rounded-xl' });
    expect(snapRadiusToTailwind(48)).toEqual({ px: 9999, token: 'rounded-full' });
  });

  it('filters copyable styles cleanly without copying box geometry', () => {
    const copied = extractCopyableStyles(sampleBox);
    expect(copied.paddingTop).toBe('12px');
    expect(copied.borderRadius).toBe('12px');
    expect(copied.borderWidth).toBe('1px');
    expect(copied.borderColor).toBe('rgb(63, 63, 70)');
    expect(copied.fontSize).toBe('14px');
    expect(copied.width).toBeUndefined();
    expect(copied.height).toBeUndefined();
  });

  it('creates and formats structural intents', () => {
    const detach = createStructuralIntent('detach-instance', ['vre-1'], 'Detach card');
    expect(detach.type).toBe('detach-instance');
    expect(formatStructuralIntentLabel(detach)).toContain('Detach instance');

    const group = createStructuralIntent('group-flex', ['vre-1', 'vre-2'], 'Group siblings', {
      direction: 'row',
    });
    expect(formatStructuralIntentLabel(group)).toContain('2 siblings');
  });

  it('compiles structural intents and detach flags into react-visual-intent/v1 and prompts', () => {
    const intent = createStructuralIntent('detach-instance', ['vre-card-1'], 'Fork single PricingCard');
    const edit: EditSession = {
      id: 'ed_1',
      vreId: 'vre-card-1',
      enabled: true,
      isDetached: true,
      applyScope: 'single',
      structuralIntents: [intent],
      target: {
        component_name: 'PricingCard',
        source_file: 'src/PricingCard.tsx',
        source_line: 12,
        fallback_selector: '.pricing-card',
        props_context: {},
      },
      userIntentNote: '',
      styleDeltas: [],
      layoutReorder: null,
      motionSpec: null,
      overrides: {},
      baselineBox: sampleBox,
      updatedAt: Date.now(),
    };

    const manifest = compileAgentJson([edit], 'http://localhost:4173/', { width: 1280, height: 720 });
    expect(manifest.edits[0].is_detached).toBe(true);
    expect(manifest.edits[0].scope).toBe('single');
    expect(manifest.edits[0].structural_intents?.[0].type).toBe('detach-instance');

    const prompt = buildAgentPrompt(manifest, 'vite-react');
    expect(prompt).toContain('detach-instance');
    expect(prompt).toContain('Detached instance');
  });
});
