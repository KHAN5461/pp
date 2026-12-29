import { describe, expect, it } from 'vitest';
import {
  INITIAL_SESSION_STATE,
  selectExportQueueCount,
  sessionReducer,
} from '../../state/SessionStore';
import { INITIAL_SURFACE_STATE, surfaceReducer } from '../../state/SurfaceStore';
import { INITIAL_SELECTION_STATE, selectionReducer } from '../../state/SelectionStore';
import type { AcceptedCodePlan, EditSession, FiberNodeInfo } from '../../types/editor';

const sampleEdit = (id: string, enabled = true, commentCount = 0): EditSession =>
  ({
    id,
    vreId: `vre-${id}`,
    enabled,
    styleDeltas: [],
    overrides: {},
    comments: Array.from({ length: commentCount }, (_, idx) => ({
      id: `${id}-c-${idx}`,
      text: `note ${idx}`,
      createdAt: 1,
    })),
    target: {
      component_name: 'Button',
      source_file: 'src/Button.tsx',
      fallback_selector: 'button',
    },
  }) as unknown as EditSession;

const samplePlan = (id: string): AcceptedCodePlan => ({
  id,
  title: `Plan ${id}`,
  sectionLabel: 'Hero',
  lawBadge: 'Hick',
  beforeStructure: 'before',
  afterStructure: 'after',
  targetFiles: ['src/Hero.tsx'],
  blastRadiusLabel: '1 file',
  acceptedAt: 1,
});

describe('SessionStore reducer & selector', () => {
  it('computes unified exportQueueCount across enabled edits, comments, pins, and code plans', () => {
    let state = sessionReducer(INITIAL_SESSION_STATE, {
      type: 'COMMIT_EDITS',
      edits: [sampleEdit('1', true, 2), sampleEdit('2', false, 1)],
    });
    state = sessionReducer(state, { type: 'ACCEPT_CODE_PLAN', plan: samplePlan('p1') });
    state = sessionReducer(state, { type: 'SET_COMMENT_PINS', ids: ['pin-1'] });
    // 1 enabled edit + 3 comments + 1 code plan + 1 standalone pin = 6
    expect(selectExportQueueCount(state)).toBe(6);
  });

  it('supports undo/redo and HMR status lifecycle staged -> sent -> verified', () => {
    let state = sessionReducer(INITIAL_SESSION_STATE, {
      type: 'COMMIT_EDITS',
      edits: [sampleEdit('1')],
    });
    state = sessionReducer(state, {
      type: 'COMMIT_EDITS',
      edits: [sampleEdit('1'), sampleEdit('2')],
    });
    expect(state.edits).toHaveLength(2);
    state = sessionReducer(state, { type: 'UNDO' });
    expect(state.edits).toHaveLength(1);
    state = sessionReducer(state, { type: 'REDO' });
    expect(state.edits).toHaveLength(2);

    state = sessionReducer(state, { type: 'ACCEPT_CODE_PLAN', plan: samplePlan('p1') });
    expect(state.hmrStatuses.p1).toBe('staged');
    state = sessionReducer(state, { type: 'MARK_ALL_HMR_STATUS', ids: ['p1'], status: 'sent' });
    expect(state.hmrStatuses.p1).toBe('sent');
    state = sessionReducer(state, { type: 'MARK_ALL_HMR_STATUS', ids: ['p1'], status: 'verified' });
    expect(state.hmrStatuses.p1).toBe('verified');
  });
});

describe('SurfaceStore reducer', () => {
  it('enforces one active primary drawer at a time while respecting inspectorPinned', () => {
    let state = surfaceReducer(INITIAL_SURFACE_STATE, { type: 'OPEN_DRAWER', drawer: 'inspector' });
    expect(state.activeDrawer).toBe('inspector');
    expect(state.inspectorOpen).toBe(true);

    // Unpinned inspector collapses when companion opens
    state = surfaceReducer(state, { type: 'OPEN_DRAWER', drawer: 'companion' });
    expect(state.activeDrawer).toBe('companion');
    expect(state.companionOpen).toBe(true);
    expect(state.inspectorOpen).toBe(false);

    // Pinned inspector stays open when companion opens
    state = surfaceReducer(state, { type: 'OPEN_DRAWER', drawer: 'inspector' });
    state = surfaceReducer(state, { type: 'SET_INSPECTOR_PINNED', pinned: true });
    state = surfaceReducer(state, { type: 'OPEN_DRAWER', drawer: 'companion' });
    expect(state.activeDrawer).toBe('companion');
    expect(state.inspectorOpen).toBe(true);

    // Opening Morph Lens collapses Ask Morph
    state = surfaceReducer(state, { type: 'OPEN_DRAWER', drawer: 'lens' });
    expect(state.activeDrawer).toBe('lens');
    expect(state.companionOpen).toBe(false);

    // Clean Peek toggles cleanly
    state = surfaceReducer(state, { type: 'SET_CLEAN_PEEK', active: true });
    expect(state.cleanPeek).toBe(true);
  });
});

describe('SelectionStore reducer', () => {
  it('switches tool, multi-select set, and resets pseudo-state when node changes', () => {
    const nodeA = { vreId: 'a' } as FiberNodeInfo;
    const nodeB = { vreId: 'b' } as FiberNodeInfo;
    let state = selectionReducer(INITIAL_SELECTION_STATE, { type: 'SET_TOOL', tool: 'comment' });
    expect(state.activeTool).toBe('comment');
    state = selectionReducer(state, { type: 'SET_SELECTED', node: nodeA });
    state = selectionReducer(state, { type: 'SET_PSEUDO_STATE', mode: 'hover' });
    expect(state.activePseudoState).toBe('hover');

    // Selecting same node keeps pseudo-state; switching node resets to default
    state = selectionReducer(state, { type: 'SET_SELECTED', node: nodeA });
    expect(state.activePseudoState).toBe('hover');
    state = selectionReducer(state, { type: 'SET_SELECTED', node: nodeB });
    expect(state.activePseudoState).toBe('default');

    state = selectionReducer(state, { type: 'TOGGLE_MULTI_SELECT', vreId: 'a' });
    state = selectionReducer(state, { type: 'TOGGLE_MULTI_SELECT', vreId: 'b' });
    expect(state.multiSelectIds).toEqual(['a', 'b']);
    state = selectionReducer(state, { type: 'TOGGLE_MULTI_SELECT', vreId: 'a' });
    expect(state.multiSelectIds).toEqual(['b']);
    state = selectionReducer(state, { type: 'CLEAR_MULTI_SELECT' });
    expect(state.multiSelectIds).toEqual([]);
  });
});
