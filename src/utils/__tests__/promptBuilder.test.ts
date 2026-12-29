import { describe, expect, it } from 'vitest';
import type { AgentJsonManifest } from '../../types/editor';
import { buildAgentPrompt, buildIssueMarkdown, estimatePromptTokens } from '../../core/export/promptBuilder';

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

  it('includes text_delta before and after copy changes in both compact and json modes', () => {
    const manifest = createSampleManifest();
    manifest.edits[0].text_delta = { before: 'Submit', after: 'Start free trial' };

    const compact = buildAgentPrompt(manifest, 'vite-react', { mode: 'compact' });
    const full = buildAgentPrompt(manifest, 'vite-react', { mode: 'json' });

    expect(compact).toContain('Text: "Submit" → "Start free trial"');
    expect(full).toContain('Text change: `Submit` → `Start free trial`');
  });

  it('builds a unified 4-section engineering brief with overlap reconciliation and session receipt', () => {
    const manifest = createSampleManifest();
    const prompt = buildAgentPrompt(manifest, 'vite-react', {
      preamble: 'cursor-claude',
      designMdSummary: '- Primary: #2563EB · Surface: #09090B',
      lockedMood: 'Editorial Dark',
      scoreBefore: 72,
      scoreAfter: 88,
      acceptedCodePlans: [
        {
          id: 'plan-pricing',
          title: 'Elevate Pro tier visual hierarchy',
          sectionLabel: 'Pricing',
          lawBadge: 'Von Restorff Effect',
          beforeStructure: 'Three equal flat pricing cards with low contrast CTA.',
          afterStructure: 'Highlight Pro card with 1px Cobalt border, Most Popular badge, and crisp pill CTA.',
          targetFiles: ['src/components/PricingCard.tsx'],
          blastRadiusLabel: '1 file · Low risk',
          tailwindHints: ['ring-1', 'ring-[#2563EB]', 'rounded-2xl'],
          acceptedAt: 1700000000000,
        },
      ],
    });

    expect(prompt).toContain('Session Design Receipt:** Score: 72 → 88/100 · Live fixes: 1 · Code plans: 1 · Locked mood: Editorial Dark');
    expect(prompt).toContain('### 1. Locked DESIGN.md Tokens');
    expect(prompt).toContain('- Primary: #2563EB · Surface: #09090B');
    expect(prompt).toContain('### 2. Accepted Live Tweaks (1)');
    expect(prompt).toContain('Reconciled: Overlaps queued Code Plan **"Elevate Pro tier visual hierarchy"**');
    expect(prompt).toContain('### 3. Accepted Structural Redesigns (1)');
    expect(prompt).toContain('Before: Three equal flat pricing cards');
    expect(prompt).toContain('After: Highlight Pro card with 1px Cobalt border');
    expect(prompt).toContain('_Von Restorff Effect_ · 1 file · Low risk');
    expect(prompt).toContain('### 4. Verification Checklist');
    expect(prompt).toContain('1 overlapping live tweak(s) were merged');
  });

  it('adapts preamble header for lovable-v0 and pr-description targets', () => {
    const manifest = createSampleManifest();
    const lovable = buildAgentPrompt(manifest, 'vite-react', { preamble: 'lovable-v0' });
    const pr = buildAgentPrompt(manifest, 'vite-react', { preamble: 'pr-description' });

    expect(lovable).toContain('Update the UI in this **Vite + React** app');
    expect(pr).toContain('## Summary — UI & UX Polish (Vite + React)');
  });
});

describe('buildIssueMarkdown', () => {
  it('generates a Linear/GitHub Markdown ticket with Fix List, CSS table, comments, and viewport', () => {
    const manifest = createSampleManifest();
    const md = buildIssueMarkdown({
      manifest,
      framework: 'vite-react',
      fixItems: [
        {
          lens: 'a11y',
          severity: 'high',
          title: 'Boost contrast (2.9:1 → ≥4.5:1)',
          status: 'verified',
          rationale: 'Low contrast label',
        },
        {
          lens: 'copy',
          severity: 'low',
          title: 'Sharpen CTA copy',
          status: 'open',
        },
      ],
    });

    expect(md).toContain('## UI polish: <PricingCard /> (src/components/PricingCard.tsx:42)');
    expect(md).toContain('`desktop` (1440×900)');
    expect(md).toContain('- [x] **@a11y** (high) — Boost contrast');
    expect(md).toContain('- [ ] **@copy** (low) — Sharpen CTA copy');
    expect(md).toContain('| Component | Property | Before | After | Tailwind |');
    expect(md).toContain('| `<PricingCard />` (`src/components/PricingCard.tsx:42`) | `padding` | `16px` | `24px` | `p-6` |');
    expect(md).toContain('Keep price baseline aligned across cards.');
    expect(md).toContain('Make the Pro card breathe more');
    expect(md).toContain('### Acceptance Criteria');
  });
});
