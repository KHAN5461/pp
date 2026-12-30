import { useCallback, useReducer } from 'react';
import {
  INITIAL_STUDIO_STATE,
  studioActions,
  studioReducer,
  type StudioActiveModal,
  type StudioBridgeStatus,
  type StudioDockSide,
  type StudioInteractionMode,
  type StudioViewportMode,
} from '../../state/studioReducer';
import type { LeftDrawerSlot, RightDrawerSlot } from '../../types/editor';

export interface UseStudioStateOptions {
  initialLeftDrawer?: LeftDrawerSlot;
  initialRightDrawer?: RightDrawerSlot;
  initialViewportMode?: StudioViewportMode;
  initialCompactMode?: boolean;
  initialDockSide?: StudioDockSide;
}

/**
 * Wraps `studioReducer` with memoized action helpers and modal exclusivity
 * so floating surfaces, drawers, bridge status, and interaction modes stay in sync.
 */
export function useStudioState(options: UseStudioStateOptions = {}) {
  const [state, dispatch] = useReducer(studioReducer, {
    ...INITIAL_STUDIO_STATE,
    leftDrawer: options.initialLeftDrawer ?? INITIAL_STUDIO_STATE.leftDrawer,
    rightDrawer: options.initialRightDrawer ?? INITIAL_STUDIO_STATE.rightDrawer,
    viewportMode: options.initialViewportMode ?? INITIAL_STUDIO_STATE.viewportMode,
    compactMode: options.initialCompactMode ?? INITIAL_STUDIO_STATE.compactMode,
    dockSide: options.initialDockSide ?? INITIAL_STUDIO_STATE.dockSide,
  });

  const setLeftDrawer = useCallback(
    (drawer: LeftDrawerSlot) => dispatch(studioActions.setLeftDrawer(drawer)),
    []
  );
  const setRightDrawer = useCallback(
    (drawer: RightDrawerSlot) => dispatch(studioActions.setRightDrawer(drawer)),
    []
  );
  const openModal = useCallback(
    (modal: StudioActiveModal) => dispatch(studioActions.openModal(modal)),
    []
  );
  const closeModals = useCallback(() => dispatch(studioActions.closeModals()), []);
  const setInteractionMode = useCallback(
    (mode: StudioInteractionMode) => dispatch(studioActions.setInteractionMode(mode)),
    []
  );
  const toggleInteractionMode = useCallback(
    () => dispatch(studioActions.toggleInteractionMode()),
    []
  );
  const setViewportMode = useCallback(
    (viewport: StudioViewportMode) => dispatch(studioActions.setViewportMode(viewport)),
    []
  );
  const setWireframe = useCallback(
    (enabled: boolean) => dispatch(studioActions.setWireframe(enabled)),
    []
  );
  const toggleWireframe = useCallback(() => dispatch(studioActions.toggleWireframe()), []);
  const setCompactMode = useCallback(
    (enabled: boolean) => dispatch(studioActions.setCompactMode(enabled)),
    []
  );
  const setDockSide = useCallback(
    (side: StudioDockSide) => dispatch(studioActions.setDockSide(side)),
    []
  );
  const setBridgeStatus = useCallback(
    (status: StudioBridgeStatus) => dispatch(studioActions.setBridgeStatus(status)),
    []
  );
  const setStaleNodeReason = useCallback(
    (reason: string | null) => dispatch(studioActions.setStaleNodeReason(reason)),
    []
  );
  const setContextInvalidated = useCallback(
    (invalidated: boolean) => dispatch(studioActions.setContextInvalidated(invalidated)),
    []
  );
  const setCrossOriginIframeNotice = useCallback(
    (message: string | null) => dispatch(studioActions.setCrossOriginIframeNotice(message)),
    []
  );
  const resetTransientUi = useCallback(() => dispatch(studioActions.resetTransientUi()), []);

  return {
    state,
    dispatch,
    setLeftDrawer,
    setRightDrawer,
    openModal,
    closeModals,
    setInteractionMode,
    toggleInteractionMode,
    setViewportMode,
    setWireframe,
    toggleWireframe,
    setCompactMode,
    setDockSide,
    setBridgeStatus,
    setStaleNodeReason,
    setContextInvalidated,
    setCrossOriginIframeNotice,
    resetTransientUi,
  };
}
