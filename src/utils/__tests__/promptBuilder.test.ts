import { describe, expect, it } from 'vitest';
import type { AgentJsonManifest } from '../../types/editor';
import { buildAgentPrompt, estimatePromptTokens } from '../promptBuilder';

function createSampleManifest(): AgentJsonManifest {
  return {
    protocol: 'react-visual-intent/v1',
    page_context: {
      url: 'http://localhost:3000/dashboard',
      viewport: { width: 1440, height: 900 },
      breakpoint: 'desktop',
    },
    global_instruction: 'Prefer crisp 1px borders and tight linear typography.',
    edits: [
      {
        id: 'edit-1',
        summary: 'Increase padding and soften corners on PricingCard',
        viewport_context: 'full',
        target: {
          component_name: 'PricingCard',
          source_file: 'src/components/PricingCard.tsx',
          source_line: 42,
          fallback_selector: 'section > div:nth-child(2)',
          current_tailwind: 'p-4 rounded-lg border border-zinc-800 bg-zinc-950',
          props_context: { tier: 'Pro', highlighted: true },
        },
        user_intent_note: 'Make the Pro card breathe more with a pill CTA vibe.',
        comments: [
          {
            text: 'Keep price baseline aligned across cards.',
            category: 'Layout',
            created_at: '2026-12-24T00:00:00.000Z',
          },
        ],
        structural_intents: [
          {
            type: 'tidy-up',
            target_vre_ids: ['vre-1'],
            instruction: 'Increase vertical card rhythm by 8px',
          },
        ],
        style_deltas: [
          {
            property: 'padding',
            before: '16px',
            after: '24px',
            tailwind_suggestion: 'p-6',
          },
          {
            property: 'borderRadius',
            before: '8px',
            after: '16px',
            tailwind_suggestion: 'rounded-2xl',
          },
        ],
        layout_reorder: null,
        motion_spec: {
          trigger: 'onHover',
          duration_ms: 180,
          easing: 'ease-out',
          keyframes: [],
          framer_motion_hint: 'whileHover={{ y: -2 }}',
        },
      },
    ],
  };
}

describe('buildAgentPrompt', () => {
  it('defaults to compact mode omitting raw JSON and showing current classes → delta', () => {
    const manifest = createSampleManifest();
    const prompt = buildAgentPrompt(manifest, 'vite-react');

    expect(prompt).not.toContain('```json');
    expect(prompt).not.toContain('"protocol": "react-visual-intent/v1"');
    expect(prompt).toContain('Vite + React');
    expect(prompt).toContain('src/components/PricingCard.tsx:42');
    expect(prompt).toContain('Prefer crisp 1px borders and tight linear typography.');
    expect(prompt).toContain(
      '`p-4 rounded-lg border border-zinc-800 bg-zinc-950` → `p-6 rounded-2xl`'
    );
    expect(prompt).toContain('padding: 16px→24px');
    expect(prompt).toContain('Make the Pro card breathe more');
    expect(prompt).toContain('Keep price baseline aligned across cards.');
    expect(prompt).toContain('`tidy-up`');
    expect(prompt).toContain('Motion: `onHover` (180ms, `ease-out`)');
  });

  it('appends full JSON manifest when mode is json and compact saves significant tokens', () => {
    const manifest = createSampleManifest();
    const compact = buildAgentPrompt(manifest, 'nextjs', { mode: 'compact' });
    const full = buildAgentPrompt(manifest, 'nextjs', { mode: 'json' });

    expect(full).toContain('```json');
    expect(full).toContain('"protocol": "react-visual-intent/v1"');
    expect(full).toContain('Current: `p-4 rounded-lg border border-zinc-800 bg-zinc-950`');

    const compactTokens = estimatePromptTokens(compact);
    const fullTokens = estimatePromptTokens(full);
    expect(compactTokens).toBeGreaterThan(0);
    expect(fullTokens).toBeGreaterThan(compactTokens);
    expect(compact.length).toBeLessThan(full.length * 0.6);
  });

  it('omits current classes when includeCurrentClasses is false', () => {
    const manifest = createSampleManifest();
    const prompt = buildAgentPrompt(manifest, 'react', {
      mode: 'compact',
      includeCurrentClasses: false,
    });

    expect(prompt).not.toContain('p-4 rounded-lg border border-zinc-800 bg-zinc-950');
    expect(prompt).toContain('Tailwind: `p-6 rounded-2xl`');
  });
});
