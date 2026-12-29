import { describe, expect, it } from 'vitest';
import {
  buildOverrideRulesFromSessions,
  reconcileSessionsWithOverrides,
} from '../../core/export/studioBridge';
import type { EditSession, FiberNodeInfo } from '../../types/editor';

function makeNode(vreId: string, componentName = 'Card'): FiberNodeInfo {
  return {
    vreId,
    componentName,
    sourceLocation: { fileName: `src/${componentName}.tsx`, lineNumber: 12 },
    fallbackSelector: `div.${componentName.toLowerCase()}`,
    propsSnapshot: {},
    textContent: 'Sample',
    computedBox: {
      rect: { top: 0, left: 0, width: 200, height: 100, right: 200, bottom: 100 },
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      padding: { top: '12px', right: '12px', bottom: '12px', left: '12px' },
      display: 'flex',
      flexDirection: 'column',
      justifyContent: 'flex-start',
      alignItems: 'stretch',
      gap: '8px',
      backgroundColor: '#18181b',
      color: '#ffffff',
      borderRadius: '8px',
      borderWidth: '1px',
      borderColor: '#27272a',
      boxShadow: 'none',
      opacity: '1',
      fontSize: '16px',
      fontWeight: '400',
      lineHeight: '24px',
      letterSpacing: '0px',
      width: '200px',
      height: '100px',
      parentDisplay: 'block',
      parentFlexDirection: 'column',
      siblingIndex: 0,
      siblingCount: 1,
    },
    hierarchy: [],
    siblingGuides: [],
  };
}

function makeSession(vreId: string, partial?: Partial<EditSession>): EditSession {
  const node = makeNode(vreId);
  return {
    id: `session_${vreId}`,
    vreId,
    enabled: true,
    viewportContext: 'full',
    applyScope: 'single',
    target: {
      component_name: node.componentName,
      source_file: node.sourceLocation?.fileName ?? null,
      source_line: node.sourceLocation?.lineNumber ?? null,
      fallback_selector: node.fallbackSelector,
      props_context: {},
    },
    userIntentNote: '',
    comments: [],
    styleDeltas: [],
    layoutReorder: null,
    motionSpec: null,
    overrides: { padding: '16px' },
    baselineBox: node.computedBox,
    updatedAt: 1,
    ...partial,
  };
}

describe('reconcileSessionsWithOverrides', () => {
  it('updates existing session styles and recomputes styleDeltas', () => {
    const existing = [makeSession('vre-1', { overrides: { padding: '16px' } })];
    const next = reconcileSessionsWithOverrides(
      existing,
      [{ vreId: 'vre-1', styles: { padding: '24px', borderRadius: '12px' } }],
      (id) => makeNode(id)
    );

    expect(next).toHaveLength(1);
    expect(next[0].overrides).toEqual({ padding: '24px', borderRadius: '12px' });
    expect(next[0].styleDeltas.some((d) => d.property === 'padding' && d.after === '24px')).toBe(true);
    expect(next[0].styleDeltas.some((d) => d.property === 'borderRadius' && d.after === '12px')).toBe(true);
  });

  it('drops style-only sessions when removed by Undo or Restore', () => {
    const existing = [makeSession('vre-1', { overrides: { padding: '20px' } })];
    const next = reconcileSessionsWithOverrides(existing, [], (id) => makeNode(id));
    expect(next).toEqual([]);
  });

  it('preserves sessions that carry comments, textDelta, motionSpec, or notes when styles are cleared', () => {
    const existing = [
      makeSession('vre-1', {
        overrides: { padding: '24px' },
        comments: [
          {
            id: 'c1',
            text: 'Check contrast here',
            category: 'Polish',
            createdAt: 100,
          },
        ],
        layoutReorder: {
          mode: 'transform',
          translateX: 16,
          translateY: 8,
        },
        deleted: true,
      }),
    ];

    const next = reconcileSessionsWithOverrides(existing, [], (id) => makeNode(id));
    expect(next).toHaveLength(1);
    expect(next[0].overrides).toEqual({});
    expect(next[0].styleDeltas).toEqual([]);
    expect(next[0].deleted).toBe(false);
    expect(next[0].layoutReorder).toBeNull();
    expect(next[0].comments).toHaveLength(1);
    expect(buildOverrideRulesFromSessions(next)).toEqual([]);
  });

  it('adds newly created Lens override rules as EditSessions', () => {
    const existing = [makeSession('vre-1', { overrides: { padding: '20px' } })];
    const next = reconcileSessionsWithOverrides(
      existing,
      [
        { vreId: 'vre-1', styles: { padding: '20px' } },
        { vreId: 'vre-2', styles: { gap: '24px' } },
      ],
      (id) => makeNode(id, id === 'vre-2' ? 'Hero' : 'Card')
    );

    expect(next).toHaveLength(2);
    expect(next[1].vreId).toBe('vre-2');
    expect(next[1].target.component_name).toBe('Hero');
    expect(next[1].overrides).toEqual({ gap: '24px' });
    expect(next[1].styleDeltas.some((d) => d.property === 'gap' && d.after === '24px')).toBe(true);
  });

  it('clears transform layoutReorder when transform is undone while other styles remain', () => {
    const existing = [
      makeSession('vre-1', {
        overrides: { padding: '20px' },
        layoutReorder: { mode: 'transform', translateX: 24, translateY: -8 },
      }),
    ];

    const next = reconcileSessionsWithOverrides(
      existing,
      [{ vreId: 'vre-1', styles: { padding: '20px' } }],
      (id) => makeNode(id)
    );

    expect(next).toHaveLength(1);
    expect(next[0].overrides).toEqual({ padding: '20px' });
    expect(next[0].layoutReorder).toBeNull();
  });

  it('handles deleted flag truthfully based on display: none presence', () => {
    const existing = [makeSession('vre-1', { deleted: true, overrides: { display: 'none' } })];

    const stillHidden = reconcileSessionsWithOverrides(
      existing,
      [{ vreId: 'vre-1', styles: { display: 'none' } }],
      (id) => makeNode(id)
    );
    expect(stillHidden[0].deleted).toBe(true);

    const restored = reconcileSessionsWithOverrides(
      existing,
      [{ vreId: 'vre-1', styles: { padding: '16px' } }],
      (id) => makeNode(id)
    );
    expect(restored[0].deleted).toBe(false);
  });
});
