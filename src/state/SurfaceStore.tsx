import React, { createContext, useCallback, useContext, useMemo, useReducer } from 'react';

export type ActivePrimaryDrawer = 'none' | 'companion' | 'inspector' | 'lens' | 'export';
export type SurfaceViewportMode = 'full' | 'tablet' | 'mobile';
export type SurfaceTheme = 'dark' | 'light';

export interface SurfaceState {
  activeDrawer: ActivePrimaryDrawer;
  inspectorPinned: boolean;
  /** True only when Companion was explicitly auto-kept off due to Lens or Inspector focus. */
  companionOpen: boolean;
  inspectorOpen: boolean;
  viewportMode: SurfaceViewportMode;
  theme: SurfaceTheme;
  cleanPeek: boolean;
}

export type SurfaceAction =
  | { type: 'OPEN_DRAWER'; drawer: ActivePrimaryDrawer }
  | { type: 'CLOSE_DRAWER'; drawer?: ActivePrimaryDrawer }
  | { type: 'SET_INSPECTOR_PINNED'; pinned: boolean }
  | { type: 'SET_VIEWPORT'; mode: SurfaceViewportMode }
  | { type: 'SET_THEME'; theme: SurfaceTheme }
  | { type: 'SET_CLEAN_PEEK'; active: boolean };

export const INITIAL_SURFACE_STATE: SurfaceState = {
  activeDrawer: 'none',
  inspectorPinned: false,
  companionOpen: false,
  inspectorOpen: false,
  viewportMode: 'full',
  theme: 'dark',
  cleanPeek: false,
};

/**
 * Pure reducer enforcing Morph's quiet-canvas invariant:
 * - Opening Morph Lens collapses Ask Morph (and sets activeDrawer = 'lens').
 * - Opening Ask Morph collapses Inspector unless `inspectorPinned` is true.
 * - Only one primary drawer owns focus at a time.
 */
export function surfaceReducer(state: SurfaceState, action: SurfaceAction): SurfaceState {
  switch (action.type) {
    case 'OPEN_DRAWER': {
      const target = action.drawer;
      if (target === 'none') {
        return {
          ...state,
          activeDrawer: 'none',
          companionOpen: false,
          inspectorOpen: state.inspectorPinned ? state.inspectorOpen : false,
        };
      }
      if (target === 'lens') {
        return {
          ...state,
          activeDrawer: 'lens',
          companionOpen: false,
          inspectorOpen: state.inspectorPinned ? state.inspectorOpen : false,
        };
      }
      if (target === 'companion') {
        return {
          ...state,
          activeDrawer: 'companion',
          companionOpen: true,
          inspectorOpen: state.inspectorPinned ? state.inspectorOpen : false,
        };
      }
      if (target === 'inspector') {
        return {
          ...state,
          activeDrawer: 'inspector',
          inspectorOpen: true,
          companionOpen: false,
        };
      }
      // export modal overlays cleanly while preserving pin state
      return {
        ...state,
        activeDrawer: 'export',
        companionOpen: false,
      };
    }
    case 'CLOSE_DRAWER': {
      const which = action.drawer ?? state.activeDrawer;
      if (which === 'companion') {
        return {
          ...state,
          companionOpen: false,
          activeDrawer: state.inspectorOpen ? 'inspector' : 'none',
        };
      }
      if (which === 'inspector') {
        return {
          ...state,
          inspectorOpen: false,
          activeDrawer: state.companionOpen ? 'companion' : 'none',
        };
      }
      if (state.activeDrawer === which || action.drawer === undefined) {
        return {
          ...state,
          activeDrawer: 'none',
          companionOpen: which === 'lens' ? false : state.companionOpen,
        };
      }
      return state;
    }
    case 'SET_INSPECTOR_PINNED':
      return { ...state, inspectorPinned: action.pinned };
    case 'SET_VIEWPORT':
      return { ...state, viewportMode: action.mode };
    case 'SET_THEME':
      return { ...state, theme: action.theme };
    case 'SET_CLEAN_PEEK':
      return state.cleanPeek === action.active ? state : { ...state, cleanPeek: action.active };
    default:
      return state;
  }
}

export interface SurfaceContextValue {
  state: SurfaceState;
  dispatch: React.Dispatch<SurfaceAction>;
  openDrawer: (drawer: ActivePrimaryDrawer) => void;
  closeDrawer: (drawer?: ActivePrimaryDrawer) => void;
  setInspectorPinned: (pinned: boolean) => void;
  setViewportMode: (mode: SurfaceViewportMode) => void;
  setTheme: (theme: SurfaceTheme) => void;
  setCleanPeek: (active: boolean) => void;
}

const SurfaceContext = createContext<SurfaceContextValue | null>(null);

export const SurfaceProvider: React.FC<{
  children: React.ReactNode;
  initialState?: Partial<SurfaceState>;
}> = ({ children, initialState }) => {
  const [state, dispatch] = useReducer(
    surfaceReducer,
    initialState ? { ...INITIAL_SURFACE_STATE, ...initialState } : INITIAL_SURFACE_STATE
  );

  const openDrawer = useCallback((drawer: ActivePrimaryDrawer) => dispatch({ type: 'OPEN_DRAWER', drawer }), []);
  const closeDrawer = useCallback((drawer?: ActivePrimaryDrawer) => dispatch({ type: 'CLOSE_DRAWER', drawer }), []);
  const setInspectorPinned = useCallback((pinned: boolean) => dispatch({ type: 'SET_INSPECTOR_PINNED', pinned }), []);
  const setViewportMode = useCallback((mode: SurfaceViewportMode) => dispatch({ type: 'SET_VIEWPORT', mode }), []);
  const setTheme = useCallback((theme: SurfaceTheme) => dispatch({ type: 'SET_THEME', theme }), []);
  const setCleanPeek = useCallback((active: boolean) => dispatch({ type: 'SET_CLEAN_PEEK', active }), []);

  const value = useMemo<SurfaceContextValue>(
    () => ({
      state,
      dispatch,
      openDrawer,
      closeDrawer,
      setInspectorPinned,
      setViewportMode,
      setTheme,
      setCleanPeek,
    }),
    [state, openDrawer, closeDrawer, setInspectorPinned, setViewportMode, setTheme, setCleanPeek]
  );

  return <SurfaceContext.Provider value={value}>{children}</SurfaceContext.Provider>;
};

export function useSurface(): SurfaceContextValue {
  const ctx = useContext(SurfaceContext);
  if (!ctx) {
    throw new Error('useSurface must be used inside a SurfaceProvider');
  }
  return ctx;
}
