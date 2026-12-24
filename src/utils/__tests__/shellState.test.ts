import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHELL_STATE,
  appendScoreHistory,
  computeBugBotBadgeState,
  cycleViewportMode,
  dismissTopLayer,
  hasActiveBoxEffect,
  isFlexOrGridContainer,
  mapActionToSystemTab,
  mapSystemTabToAction,
  openInspectorForNode,
  openRightDrawer,
  openSurface,
  selectCanvasElement,
  setBottomDrawer,
  shouldShowTypography,
  toggleRightDrawer,
  toggleSurface,
} from '../shellState';
import type { FiberNodeInfo } from '../../types/editor';

function makeNode(overrides: Partial<FiberNodeInfo> & { display?: string } = {}): FiberNodeInfo {
  return {
    vreId: 'v1',
    componentName: 'TestNode',
    sourceLocation: null,
    fallbackSelector: overrides.fallbackSelector ?? 'div.box',
    propsSnapshot: {},
    textContent: overrides.textContent ?? null,
    computedBox: {
      rect: { top: 0, left: 0, width: 100, height: 40, right: 100, bottom: 40 },
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      padding: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      display: overrides.display ?? 'block',
      flexDirection: 'row',
      justifyContent: 'flex-start',
      alignItems: 'stretch',
      gap: '0px',
      backgroundColor: 'transparent',
      color: '#ffffff',
      borderRadius: '0px',
      borderWidth: '0px',
      borderColor: 'transparent',
      boxShadow: 'none',
      opacity: '1',
      fontSize: '14px',
      fontWeight: '400',
      lineHeight: '20px',
      letterSpacing: '0px',
      width: '100px',
      height: '40px',
      parentDisplay: 'block',
      parentFlexDirection: 'row',
      siblingIndex: 0,
      siblingCount: 1,
    },
    hierarchy: [],
    siblingGuides: [],
  };
}

describe('MorphShellState transitions', () => {
  it('defaults to calm canvas with no right drawer or companion open', () => {
    expect(DEFAULT_SHELL_STATE.rightDrawer).toBe('none');
    expect(DEFAULT_SHELL_STATE.companionOpen).toBe(false);
    expect(DEFAULT_SHELL_STATE.miniToolbarOpen).toBe(false);
    expect(DEFAULT_SHELL_STATE.peekMode).toBe(false);
    expect(DEFAULT_SHELL_STATE.bottomDrawer).toBe('none');
  });

  it('enforces mutual exclusion on right drawers and closes mini-toolbar for bugbot/system', () => {
    const withMini = selectCanvasElement(DEFAULT_SHELL_STATE);
    expect(withMini.miniToolbarOpen).toBe(true);
    expect(withMini.rightDrawer).toBe('none');

    const withBugBot = openRightDrawer(withMini, 'bugbot');
    expect(withBugBot.rightDrawer).toBe('bugbot');
    expect(withBugBot.miniToolbarOpen).toBe(false);

    const withSystem = openRightDrawer(withBugBot, 'system', { systemTab: 'audit', systemWideView: true });
    expect(withSystem.rightDrawer).toBe('system');
    expect(withSystem.systemTab).toBe('audit');
    expect(withSystem.systemWideView).toBe(true);

    const toggledOff = toggleRightDrawer(withSystem, 'system');
    expect(toggledOff.rightDrawer).toBe('none');
    expect(toggledOff.systemWideView).toBe(false);
  });

  it('opens inspector from mini-toolbar cleanly', () => {
    const s = openInspectorForNode(selectCanvasElement(DEFAULT_SHELL_STATE), 'dev');
    expect(s.rightDrawer).toBe('inspector');
    expect(s.inspectorTab).toBe('dev');
    expect(s.miniToolbarOpen).toBe(false);
  });

  it('dismisses layers in strict priority order on Escape', () => {
    let state: import('../../types/editor').MorphShellState = {
      ...DEFAULT_SHELL_STATE,
      commandPaletteOpen: true,
      bottomDrawer: 'timeline',
      companionOpen: true,
      rightDrawer: 'bugbot',
      miniToolbarOpen: true,
    };

    let res = dismissTopLayer(state, true);
    expect(res.dismissed).toBe('palette');
    state = res.next;

    res = dismissTopLayer(state, true);
    expect(res.dismissed).toBe('bottom-drawer');
    state = setBottomDrawer(res.next, 'none');

    res = dismissTopLayer(state, true);
    expect(res.dismissed).toBe('companion');
    state = res.next;

    res = dismissTopLayer(state, true);
    expect(res.dismissed).toBe('right-drawer');
    state = res.next;

    res = dismissTopLayer(state, true);
    expect(res.dismissed).toBe('deselect');
    state = res.next;

    res = dismissTopLayer(state, false);
    expect(res.dismissed).toBe('none');
  });

  it('cycles viewport modes desktop -> tablet -> mobile -> desktop', () => {
    expect(cycleViewportMode('full')).toBe('tablet');
    expect(cycleViewportMode('tablet')).toBe('mobile');
    expect(cycleViewportMode('mobile')).toBe('full');
  });

  it('maps system sub-tabs to quick actions consistently', () => {
    expect(mapSystemTabToAction('design-md')).toBe('design-md');
    expect(mapSystemTabToAction('assets')).toBe('assets');
    expect(mapSystemTabToAction('audit')).toBe('page-audit');
    expect(mapActionToSystemTab('page-audit')).toBe('audit');
    expect(mapActionToSystemTab('assets')).toBe('assets');
  });
});

describe('Inspector progressive disclosure helpers', () => {
  it('hides typography for non-text media/svg elements and shows for text nodes', () => {
    expect(shouldShowTypography(makeNode({ fallbackSelector: 'img.hero', textContent: null }))).toBe(false);
    expect(shouldShowTypography(makeNode({ fallbackSelector: 'svg.icon', textContent: null }))).toBe(false);
    expect(shouldShowTypography(makeNode({ fallbackSelector: 'div.wrapper', textContent: null }))).toBe(false);
    expect(shouldShowTypography(makeNode({ fallbackSelector: 'div.label', textContent: 'Hello' }))).toBe(true);
    expect(shouldShowTypography(makeNode({ fallbackSelector: 'h2.title', textContent: null }))).toBe(true);
  });

  it('detects flex/grid containers for auto-layout emphasis', () => {
    expect(isFlexOrGridContainer(makeNode({ display: 'flex' }))).toBe(true);
    expect(isFlexOrGridContainer(makeNode({ display: 'inline-grid' }))).toBe(true);
    expect(isFlexOrGridContainer(makeNode({ display: 'block' }))).toBe(false);
  });

  it('detects whether visual effects are present', () => {
    expect(hasActiveBoxEffect('none', '1')).toBe(false);
    expect(hasActiveBoxEffect('0 4px 12px rgba(0,0,0,0.2)', '1')).toBe(true);
    expect(hasActiveBoxEffect('none', '0.7')).toBe(true);
  });
});

describe('Standalone ActiveSurface routing & Bug Bot badge helpers', () => {
  it('toggles standalone surfaces cleanly without coupling to Studio', () => {
    expect(toggleSurface('none', 'bugbot')).toBe('bugbot');
    expect(toggleSurface('bugbot', 'bugbot')).toBe('none');
    expect(toggleSurface('bugbot', 'studio')).toBe('studio');
    expect(toggleSurface('studio', 'lens')).toBe('lens');
    expect(toggleSurface('lens', 'lens')).toBe('none');
    expect(openSurface('bugbot')).toBe('bugbot');
  });

  it('tracks rolling HMR score history capped at 6 entries and clamped 0-100', () => {
    let history: number[] = [];
    for (const s of [72, 76, 81, 84, 88, 91, 95]) {
      history = appendScoreHistory(history, s, 6);
    }
    expect(history).toEqual([76, 81, 84, 88, 91, 95]);
    expect(appendScoreHistory(history, 140, 6).at(-1)).toBe(100);
    expect(appendScoreHistory(history, -5, 6).at(-1)).toBe(0);
  });

  it('computes rose/amber/emerald toolbar badge states accurately', () => {
    const critical = computeBugBotBadgeState({ openCount: 4, criticalCount: 2, score: 62 });
    expect(critical.color).toBe('#E11D48');
    expect(critical.text).toBe('4');

    const warning = computeBugBotBadgeState({ openCount: 3, criticalCount: 0, score: 84 });
    expect(warning.color).toBe('#D97706');
    expect(warning.text).toBe('3');

    const clear = computeBugBotBadgeState({ openCount: 0, criticalCount: 0, score: 100 });
    expect(clear.color).toBe('#059669');
    expect(clear.text).toBe('✓');

    const capped = computeBugBotBadgeState({ openCount: 150, criticalCount: 1, score: 40 });
    expect(capped.text).toBe('99+');
  });
});

