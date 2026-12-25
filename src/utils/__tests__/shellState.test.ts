import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SHELL_STATE,
  clampFloatingBounds,
  cycleViewportMode,
  dismissTopLayer,
  hasActiveBoxEffect,
  isFlexOrGridContainer,
  mapActionToSystemTab,
  mapSystemTabToAction,
  openInspectorForNode,
  openLeftDrawer,
  openRightDrawer,
  openSurface,
  selectCanvasElement,
  setBottomDrawer,
  shouldShowTypography,
  toggleLeftDrawer,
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
  it('defaults to calm canvas with no right or left drawer open', () => {
    expect(DEFAULT_SHELL_STATE.rightDrawer).toBe('none');
    expect(DEFAULT_SHELL_STATE.leftDrawer).toBe('none');
    expect(DEFAULT_SHELL_STATE.miniToolbarOpen).toBe(false);
    expect(DEFAULT_SHELL_STATE.peekMode).toBe(false);
    expect(DEFAULT_SHELL_STATE.bottomDrawer).toBe('none');
  });

  it('enforces mutual exclusion between layers and companion left drawers', () => {
    const withLayers = toggleLeftDrawer(DEFAULT_SHELL_STATE, 'layers');
    expect(withLayers.leftDrawer).toBe('layers');

    const withCompanion = toggleLeftDrawer(withLayers, 'companion');
    expect(withCompanion.leftDrawer).toBe('companion');

    const backToLayers = openLeftDrawer(withCompanion, 'layers');
    expect(backToLayers.leftDrawer).toBe('layers');

    const closed = toggleLeftDrawer(backToLayers, 'layers');
    expect(closed.leftDrawer).toBe('none');
  });

  it('enforces mutual exclusion on right drawers and closes mini-toolbar for inspector/system', () => {
    const withMini = selectCanvasElement(DEFAULT_SHELL_STATE);
    expect(withMini.miniToolbarOpen).toBe(true);
    expect(withMini.rightDrawer).toBe('none');

    const withInspector = openRightDrawer(withMini, 'inspector');
    expect(withInspector.rightDrawer).toBe('inspector');
    expect(withInspector.miniToolbarOpen).toBe(true);

    const withSystem = openRightDrawer(withInspector, 'system', { systemTab: 'audit', systemWideView: true });
    expect(withSystem.rightDrawer).toBe('system');
    expect(withSystem.miniToolbarOpen).toBe(false);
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
      bottomDrawer: 'layers',
      leftDrawer: 'layers',
      rightDrawer: 'inspector',
      miniToolbarOpen: true,
    };

    let res = dismissTopLayer(state, true);
    expect(res.dismissed).toBe('palette');
    state = res.next;

    res = dismissTopLayer(state, true);
    expect(res.dismissed).toBe('bottom-drawer');
    state = setBottomDrawer(res.next, 'none');

    res = dismissTopLayer(state, true);
    expect(res.dismissed).toBe('left-drawer');
    expect(res.next.leftDrawer).toBe('none');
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
    expect(mapSystemTabToAction('theme')).toBe('theme-remix');
    expect(mapSystemTabToAction('audit')).toBe('page-audit');
    expect(mapActionToSystemTab('page-audit')).toBe('audit');
    expect(mapActionToSystemTab('assets')).toBe('assets');
    expect(mapActionToSystemTab('theme-remix')).toBe('theme');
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

describe('2-surface ActiveSurface routing & floating bounds clamping', () => {
  it('toggles Studio and Lens surfaces cleanly', () => {
    expect(toggleSurface('none', 'studio')).toBe('studio');
    expect(toggleSurface('studio', 'studio')).toBe('none');
    expect(toggleSurface('studio', 'lens')).toBe('lens');
    expect(toggleSurface('lens', 'lens')).toBe('none');
    expect(openSurface('lens')).toBe('lens');
  });

  it('clamps floating panel bounds safely inside viewport with minimum dimensions', () => {
    const clamped = clampFloatingBounds(
      { x: 2000, y: -50, width: 120, height: 100 },
      1280,
      720
    );
    expect(clamped.width).toBe(264);
    expect(clamped.height).toBe(280);
    expect(clamped.x).toBe(1280 - 264 - 12);
    expect(clamped.y).toBe(12);

    const oversized = clampFloatingBounds(
      { x: 10, y: 10, width: 2000, height: 1500 },
      800,
      600
    );
    expect(oversized.width).toBe(800 - 24);
    expect(oversized.height).toBe(600 - 24);
    expect(oversized.x).toBe(12);
    expect(oversized.y).toBe(12);
  });
});
