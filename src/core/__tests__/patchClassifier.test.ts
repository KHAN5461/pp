import { describe, expect, it } from 'vitest';
import {
  classifySessionChanges,
  promoteFailedDirectEdits,
} from '../export/patchClassifier';
import { buildHybridRemainderPrompt } from '../export/promptBuilder';
import type { EditSession } from '../../types/editor';

function makeEdit(overrides: Partial<EditSession> & { id: string }): EditSession {
  return {
    vreId: overrides.id,
    enabled: true,
    target: {
      component_name: 'Card',
      source_file: 'src/Card.tsx',
      source_line: 18,
      fallback_selector: '.card',
      hierarchy: [],
    },
    userIntentNote: '',
    styleDeltas: [{ property: 'padding', before: '12px', after: '24px' }],
    layoutReorder: null,
    motionSpec: null,
    overrides: { padding: '24px' },
    updatedAt: Date.now(),
    ...overrides,
  } as unknown as EditSession;
}

describe('patchClassifier (Direct-First -> Prompt-Second Hybrid Pipeline)', () => {
  it('splits deterministic style edits with sourceLocation into DIRECT and structural/responsive/missing-source into AGENT', () => {
    const directStyle = makeEdit({ id: 'e-direct' });
    const missingSource = makeEdit({
      id: 'e-nosrc',
      target: {
        component_name: 'Badge',
        source_file: null,
        source_line: null,
        fallback_selector: '.badge',
        hierarchy: [],
      } as unknown as EditSession['target'],
    });
    const mobileEdit = makeEdit({
      id: 'e-mobile',
      viewportContext: 'mobile',
    });
    const disabledEdit = makeEdit({
      id: 'e-disabled',
      enabled: false,
    });

    const result = classifySessionChanges(
      [directStyle, missingSource, mobileEdit, disabledEdit],
      [
        {
          id: 'op-archetype',
          kind: 'archetype',
          label: 'Landing -> Portfolio',
        },
        {
          id: 'op-hide-mapped',
          kind: 'hide',
          vreId: 'sec-1',
          sourceLocation: { fileName: 'src/Pricing.tsx', lineNumber: 1 },
        },
      ],
      [
        {
          id: 'ghost-1',
          title: 'Experience Timeline',
          sectionLabel: 'Timeline',
          targetFiles: ['src/App.tsx'],
          jsxStub: 'export function Timeline() { return <section />; }',
        },
      ]
    );

    expect(result.directEdits.map((e) => e.id)).toEqual(['e-direct']);
    expect(result.summary.directCount).toBe(1);
    expect(result.summary.agentCount).toBe(4);
    expect(result.agentItems.some((a) => a.editId === 'e-nosrc')).toBe(true);
    expect(result.agentItems.some((a) => a.editId === 'e-mobile' && a.kind === 'responsive')).toBe(true);
    expect(result.agentItems.some((a) => a.id === 'op-archetype')).toBe(true);
    expect(result.agentItems.some((a) => a.kind === 'ghost-slot' && a.jsxStub?.includes('Timeline'))).toBe(true);
  });

  it('promotes failed Stage-1 direct edits into remainingAgentItems without data loss', () => {
    const e1 = makeEdit({ id: 'e-1' });
    const e2 = makeEdit({ id: 'e-2' });
    const promoted = promoteFailedDirectEdits([e1, e2], ['e-1'], []);
    expect(promoted.promotedCount).toBe(1);
    expect(promoted.remainingAgentItems).toHaveLength(1);
    expect(promoted.remainingAgentItems[0].editId).toBe('e-2');
    expect(promoted.remainingAgentItems[0].reason).toContain('promoted to Agent');
  });

  it('builds a trimmed Stage-2 remainder prompt skipping already-applied direct edits', () => {
    const prompt = buildHybridRemainderPrompt(
      [
        {
          label: 'Timeline',
          reason: 'New Ghost Preview Slot component',
          fileName: 'src/App.tsx',
          lineNumber: 42,
          jsxStub: 'export function Timeline() { return <section />; }',
        },
      ],
      3
    );
    expect(prompt).toContain('3 direct CSS/text edits have already been applied');
    expect(prompt).toContain('Do NOT re-apply them.');
    expect(prompt).toContain('src/App.tsx:42');
    expect(prompt).toContain('export function Timeline()');
    expect(buildHybridRemainderPrompt([], 3)).toBe('');
  });
});
