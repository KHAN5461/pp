import type { LeftDrawerSlot, RightDrawerSlot } from '../types/editor';

export type StudioViewportMode = 'full' | 'tablet' | 'mobile';
export type StudioActiveModal = 'none' | 'export' | 'command-palette' | 'shortcuts' | 'context-menu';
export type StudioInteractionMode = 'design' | 'action';
export type StudioDockSide = 'left' | 'right';
export type StudioBridgeStatus = 'connected' | 'reconnecting' | 'disconnected' | 'fallback';

export interface StudioReducerState {
  leftDrawer: LeftDrawerSlot;
  rightDrawer: RightDrawerSlot;
  activeModal: StudioActiveModal;
  interactionMode: StudioInteractionMode;
  viewportMode: StudioViewportMode;
  wireframe: boolean;
  compactMode: boolean;
  dockSide: StudioDockSide;
  bridgeStatus: StudioBridgeStatus;
  staleNodeReason: string | null;
  contextInvalidated: boolean;
  crossOriginIframeNotice: string | null;
}

export type StudioAction =
  | { type: 'SET_LEFT_DRAWER'; drawer: LeftDrawerSlot }
  | { type: 'SET_RIGHT_DRAWER'; drawer: RightDrawerSlot }
  | { type: 'OPEN_MODAL'; modal: StudioActiveModal }
  | { type: 'CLOSE_MODALS' }
  | { type: 'SET_INTERACTION_MODE'; mode: StudioInteractionMode }
  | { type: 'TOGGLE_INTERACTION_MODE' }
  | { type: 'SET_VIEWPORT_MODE'; viewport: StudioViewportMode }
  | { type: 'SET_WIREFRAME'; enabled: boolean }
  | { type: 'TOGGLE_WIREFRAME' }
  | { type: 'SET_COMPACT_MODE'; enabled: boolean }
  | { type: 'SET_DOCK_SIDE'; side: StudioDockSide }
  | { type: 'SET_BRIDGE_STATUS'; status: StudioBridgeStatus }
  | { type: 'SET_STALE_NODE_REASON'; reason: string | null }
  | { type: 'SET_CONTEXT_INVALIDATED'; invalidated: boolean }
  | { type: 'SET_CROSS_ORIGIN_IFRAME_NOTICE'; message: string | null }
  | { type: 'RESET_TRANSIENT_UI' };

export const INITIAL_STUDIO_STATE: StudioReducerState = {
  leftDrawer: 'none',
  rightDrawer: 'none',
  activeModal: 'none',
  interactionMode: 'design',
  viewportMode: 'full',
  wireframe: false,
  compactMode: false,
  dockSide: 'right',
  bridgeStatus: 'connected',
  staleNodeReason: null,
  contextInvalidated: false,
  crossOriginIframeNotice: null,
};

export function studioReducer(state: StudioReducerState, action: StudioAction): StudioReducerState {
  switch (action.type) {
    case 'SET_LEFT_DRAWER':
      return state.leftDrawer === action.drawer ? state : { ...state, leftDrawer: action.drawer };
    case 'SET_RIGHT_DRAWER':
      return state.rightDrawer === action.drawer ? state : { ...state, rightDrawer: action.drawer };
    case 'OPEN_MODAL': {
      const closeCompanionForExport =
        action.modal === 'export' && state.leftDrawer === 'companion';
      return {
        ...state,
        activeModal: action.modal,
        leftDrawer: closeCompanionForExport ? 'none' : state.leftDrawer,
      };
    }
    case 'CLOSE_MODALS':
      return state.activeModal === 'none' ? state : { ...state, activeModal: 'none' };
    case 'SET_INTERACTION_MODE':
      return state.interactionMode === action.mode
        ? state
        : { ...state, interactionMode: action.mode };
    case 'TOGGLE_INTERACTION_MODE':
      return {
        ...state,
        interactionMode: state.interactionMode === 'design' ? 'action' : 'design',
      };
    case 'SET_VIEWPORT_MODE':
      return state.viewportMode === action.viewport
        ? state
        : { ...state, viewportMode: action.viewport };
    case 'SET_WIREFRAME':
      return state.wireframe === action.enabled ? state : { ...state, wireframe: action.enabled };
    case 'TOGGLE_WIREFRAME':
      return { ...state, wireframe: !state.wireframe };
    case 'SET_COMPACT_MODE':
      return state.compactMode === action.enabled
        ? state
        : { ...state, compactMode: action.enabled };
    case 'SET_DOCK_SIDE':
      return state.dockSide === action.side ? state : { ...state, dockSide: action.side };
    case 'SET_BRIDGE_STATUS':
      return state.bridgeStatus === action.status
        ? state
        : { ...state, bridgeStatus: action.status };
    case 'SET_STALE_NODE_REASON':
      return state.staleNodeReason === action.reason
        ? state
        : { ...state, staleNodeReason: action.reason };
    case 'SET_CONTEXT_INVALIDATED':
      return state.contextInvalidated === action.invalidated
        ? state
        : { ...state, contextInvalidated: action.invalidated };
    case 'SET_CROSS_ORIGIN_IFRAME_NOTICE':
      return state.crossOriginIframeNotice === action.message
        ? state
        : { ...state, crossOriginIframeNotice: action.message };
    case 'RESET_TRANSIENT_UI':
      return {
        ...state,
        activeModal: 'none',
        staleNodeReason: null,
        crossOriginIframeNotice: null,
      };
  }
}

export const studioActions = {
  setLeftDrawer: (drawer: LeftDrawerSlot): StudioAction => ({ type: 'SET_LEFT_DRAWER', drawer }),
  setRightDrawer: (drawer: RightDrawerSlot): StudioAction => ({ type: 'SET_RIGHT_DRAWER', drawer }),
  openModal: (modal: StudioActiveModal): StudioAction => ({ type: 'OPEN_MODAL', modal }),
  closeModals: (): StudioAction => ({ type: 'CLOSE_MODALS' }),
  setInteractionMode: (mode: StudioInteractionMode): StudioAction => ({
    type: 'SET_INTERACTION_MODE',
    mode,
  }),
  toggleInteractionMode: (): StudioAction => ({ type: 'TOGGLE_INTERACTION_MODE' }),
  setViewportMode: (viewport: StudioViewportMode): StudioAction => ({
    type: 'SET_VIEWPORT_MODE',
    viewport,
  }),
  setWireframe: (enabled: boolean): StudioAction => ({ type: 'SET_WIREFRAME', enabled }),
  toggleWireframe: (): StudioAction => ({ type: 'TOGGLE_WIREFRAME' }),
  setCompactMode: (enabled: boolean): StudioAction => ({ type: 'SET_COMPACT_MODE', enabled }),
  setDockSide: (side: StudioDockSide): StudioAction => ({ type: 'SET_DOCK_SIDE', side }),
  setBridgeStatus: (status: StudioBridgeStatus): StudioAction => ({
    type: 'SET_BRIDGE_STATUS',
    status,
  }),
  setStaleNodeReason: (reason: string | null): StudioAction => ({
    type: 'SET_STALE_NODE_REASON',
    reason,
  }),
  setContextInvalidated: (invalidated: boolean): StudioAction => ({
    type: 'SET_CONTEXT_INVALIDATED',
    invalidated,
  }),
  setCrossOriginIframeNotice: (message: string | null): StudioAction => ({
    type: 'SET_CROSS_ORIGIN_IFRAME_NOTICE',
    message,
  }),
  resetTransientUi: (): StudioAction => ({ type: 'RESET_TRANSIENT_UI' }),
};
