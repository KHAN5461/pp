import { describe, expect, it } from 'vitest';
import {
  completeParallelJob,
  enqueueParallelJob,
  failParallelJob,
  removeParallelJob,
  summarizeParallelQueue,
} from '../../content/hooks/useParallelAgentQueue';
import {
  buildReviewSnapshotHtml,
  escapeSnapshotHtml,
  extractSnapshotCommentPins,
} from '../export/reviewSnapshot';
import { getSmartExportConfig } from '../../content/components/SmartExportSplitButton';
import { parseCodeAnchors } from '../../../ide-extension/src/anchorParser';
import { MorphProtocolRouter, type HybridPushRequest } from '../../../ide-extension/src/protocol';
import type { EditSession } from '../../types/editor';

function makeSampleEdit(overrides?: Partial<EditSession>): EditSession {
  return {
    id: 'ed-1',
    vreId: 'vre-hero',
    enabled: true,
    target: {
      component_name: 'HeroSection',
      source_file: 'src/components/HeroSection.tsx',
      source_line: 18,
      fallback_selector: 'section.hero',
    },
    styleDeltas: [
      {
        property: 'padding',
        before: '16px',
        after: '32px',
        tailwindSuggestion: 'p-8',
      },
    ],
    textDelta: { before: 'Old headline', after: 'New headline' },
    comments: [
      {
        id: 'pin-1',
        text: 'Tighten mobile gap <script>alert(1)</script>',
        category: 'Layout',
        pinNumber: 1,
        resolved: false,
        createdAt: 1700000000000,
      },
    ],
    createdAt: 1700000000000,
    updatedAt: 1700000000000,
    ...overrides,
  } as EditSession;
}

describe('Phase D · useParallelAgentQueue pure helpers', () => {
  it('tracks concurrent per-vreId jobs and formats "N working · M to review"', () => {
    let q = enqueueParallelJob([], {
      id: 'j1',
      vreId: 'vre-a',
      componentName: 'Hero',
      prompt: 'Add breathing room',
      startedAt: 1,
    });
    q = enqueueParallelJob(q, {
      id: 'j2',
      vreId: 'vre-b',
      componentName: 'Pricing',
      prompt: 'Boost contrast',
      startedAt: 2,
    });
    expect(summarizeParallelQueue(q).label).toBe('2 working');

    q = completeParallelJob(q, 'j1', {
      summary: 'Increased vertical padding',
      cssOverrides: { padding: '48px 24px' },
    });
    expect(summarizeParallelQueue(q).label).toBe('1 working · 1 to review');

    q = failParallelJob(q, 'j2', 'Timeout');
    expect(summarizeParallelQueue(q).errorCount).toBe(1);

    const { nextQueue, removed } = removeParallelJob(q, 'j1');
    expect(removed?.id).toBe('j1');
    expect(nextQueue).toHaveLength(1);
  });

  it('replaces an older job targeting the same vreId without touching siblings', () => {
    let q = enqueueParallelJob([], {
      id: 'j1',
      vreId: 'vre-a',
      componentName: 'Hero',
      prompt: 'First',
    });
    q = enqueueParallelJob(q, {
      id: 'j2',
      vreId: 'vre-b',
      componentName: 'Footer',
      prompt: 'Keep me',
    });
    q = enqueueParallelJob(q, {
      id: 'j3',
      vreId: 'vre-a',
      componentName: 'Hero',
      prompt: 'Supersede first',
    });
    expect(q.map((j) => j.id)).toEqual(['j2', 'j3']);
  });
});

describe('Phase D · anchorParser', () => {
  it('extracts @morph-skill and @morph-tokens annotations attached to React components', () => {
    const src = [
      '// @morph-skill editorial-saas',
      '// @morph-tokens',
      'export function HeroSection() {',
      '  return <section />;',
      '}',
      '',
      '/* @morph-skill bento-grid */',
      'export const FeatureCards = () => <div />;',
    ].join('\n');

    const anchors = parseCodeAnchors(src, 'src/Hero.tsx');
    expect(anchors).toHaveLength(2);
    expect(anchors[0]).toMatchObject({
      fileName: 'src/Hero.tsx',
      componentName: 'HeroSection',
      lineNumber: 3,
      skills: ['editorial-saas'],
      lockTokens: true,
    });
    expect(anchors[1]).toMatchObject({
      fileName: 'src/Hero.tsx',
      componentName: 'FeatureCards',
      lineNumber: 8,
      skills: ['bento-grid'],
      lockTokens: false,
    });
  });

  it('ignores detached annotations separated by unrelated code', () => {
    const src = [
      '// @morph-skill orphan',
      'const value = 42;',
      'export function Detached() { return null; }',
    ].join('\n');
    expect(parseCodeAnchors(src, 'src/Detached.tsx')).toEqual([]);
  });
});

describe('Phase D · reviewSnapshot', () => {
  it('escapes HTML safely and exports CommentPin[] compatible JSON', () => {
    expect(escapeSnapshotHtml('<script>x</script>')).toBe('&lt;script&gt;x&lt;/script&gt;');
    const edit = makeSampleEdit();
    const pins = extractSnapshotCommentPins([edit]);
    expect(pins).toHaveLength(1);
    expect(pins[0].sourceLocation?.fileName).toBe('src/components/HeroSection.tsx');

    const html = buildReviewSnapshotHtml({
      pageUrl: 'https://example.com',
      pageTitle: 'QA Pass',
      edits: [edit],
    });
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('Export Comments JSON');
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('\\u003cscript>alert(1)');
    expect(html).toContain('morph-pins-data');
  });
});

describe('Phase D · HYBRID_PUSH branch routing and SmartExportSplitButton', () => {
  it('exposes Push to Branch (morph/ui-polish) only when online with structural AI items', () => {
    const withoutAi = getSmartExportConfig({
      ideBridgeConnected: true,
      editCount: 2,
      directPatchCount: 2,
      aiPlanCount: 0,
    });
    expect(withoutAi.flyoutItems.some((i) => i.id === 'push-branch')).toBe(false);

    const withAi = getSmartExportConfig({
      ideBridgeConnected: true,
      editCount: 2,
      directPatchCount: 2,
      aiPlanCount: 1,
    });
    const branchItem = withAi.flyoutItems.find((i) => i.id === 'push-branch');
    expect(branchItem?.label).toBe('Push to Branch (morph/ui-polish)');
  });

  it('forwards sanitized targetBranch through MorphProtocolRouter HYBRID_PUSH handler', () => {
    const captured: HybridPushRequest[] = [];
    const router = new MorphProtocolRouter({
      onHybridPush: (req, sendAck) => {
        captured.push(req);
        sendAck({
          type: 'PUSH_SYNC_ACK',
          snapshotId: req.snapshotId,
          appliedFiles: [],
          appliedEditIds: [],
          promotedCount: 0,
          agentDispatched: false,
          targetBranch: req.targetBranch,
        });
      },
    });
    const sent: string[] = [];
    const socket = {
      send: (d: string) => sent.push(d),
      close: () => undefined,
      isOpen: () => true,
    };

    router.handleRawMessage(
      socket,
      JSON.stringify({
        type: 'HYBRID_PUSH',
        snapshotId: 'snap-branch-1',
        mode: 'smart',
        directEdits: [],
        agentItems: [{ id: 'a1', label: 'Hero bento', reason: 'structural' }],
        targetBranch: 'morph/ui-polish',
      }),
    );

    expect(captured[0]?.targetBranch).toBe('morph/ui-polish');
    expect(JSON.parse(sent[0]).targetBranch).toBe('morph/ui-polish');

    router.handleRawMessage(
      socket,
      JSON.stringify({
        type: 'HYBRID_PUSH',
        snapshotId: 'snap-branch-bad',
        mode: 'smart',
        directEdits: [],
        agentItems: [],
        targetBranch: 'bad;rm -rf /',
      }),
    );
    expect(captured[1]?.targetBranch).toBeUndefined();
  });
});
