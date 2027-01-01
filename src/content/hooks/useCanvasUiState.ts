import { useEffect, useState } from 'react';
import { computeViewportSafeArea, type ViewportSafeArea } from '../../core/dom/floatingLayout';

export type CanvasInteractionMode =
  | 'idle'
  | 'selected'
  | 'editing-text'
  | 'dragging-padding'
  | 'resizing'
  | 'scrubbing'
  | 'play'
  | 'spec-xray';

export type ActiveCanvasPopover =
  | 'none'
  | 'mini-style'
  | 'mini-states'
  | 'mini-more'
  | 'landmark-layout'
  | 'landmark-skill'
  | 'export-flyout'
  | 'parallel-queue'
  | 'context-menu';

export interface CanvasUiStateSnapshot {
  interactionMode: CanvasInteractionMode;
  activePopover: ActiveCanvasPopover;
  tooltipsSuppressed: boolean;
  safeArea: ViewportSafeArea;
}

export function isQuietGestureMode(mode: CanvasInteractionMode): boolean {
  return mode === 'dragging-padding' || mode === 'resizing' || mode === 'scrubbing';
}

export function shouldSuppressTooltips(
  activePopover: ActiveCanvasPopover,
  interactionMode: CanvasInteractionMode
): boolean {
  return (
    activePopover !== 'none' ||
    isQuietGestureMode(interactionMode) ||
    interactionMode === 'editing-text' ||
    interactionMode === 'play'
  );
}

/**
 * Pure mutual-exclusion popover transition helper.
 * Opening any popover replaces the active one; closing only clears if `next` matches or is `'none'`.
 */
export function transitionCanvasPopover(
  _current: ActiveCanvasPopover,
  next: ActiveCanvasPopover
): ActiveCanvasPopover {
  return next;
}

const DEFAULT_SAFE_AREA = computeViewportSafeArea({ vw: 1280, vh: 800 });

let state: CanvasUiStateSnapshot = {
  interactionMode: 'idle',
  activePopover: 'none',
  tooltipsSuppressed: false,
  safeArea: DEFAULT_SAFE_AREA,
};

const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getCanvasUiStateSnapshot(): CanvasUiStateSnapshot {
  return state;
}

export function subscribeCanvasUiState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function setGlobalActivePopover(next: ActiveCanvasPopover): void {
  const resolved = transitionCanvasPopover(state.activePopover, next);
  const suppressed = shouldSuppressTooltips(resolved, state.interactionMode);
  if (state.activePopover === resolved && state.tooltipsSuppressed === suppressed) return;
  state = {
    ...state,
    activePopover: resolved,
    tooltipsSuppressed: suppressed,
  };
  notify();
}

export function clearGlobalActivePopover(expected: ActiveCanvasPopover): void {
  if (state.activePopover !== expected) return;
  setGlobalActivePopover('none');
}

export function setGlobalInteractionMode(next: CanvasInteractionMode): void {
  const nextPopover =
    next === 'play' || isQuietGestureMode(next) || next === 'editing-text'
      ? 'none'
      : state.activePopover;
  const suppressed = shouldSuppressTooltips(nextPopover, next);
  if (
    state.interactionMode === next &&
    state.activePopover === nextPopover &&
    state.tooltipsSuppressed === suppressed
  ) {
    return;
  }
  state = {
    ...state,
    interactionMode: next,
    activePopover: nextPopover,
    tooltipsSuppressed: suppressed,
  };
  notify();
}

export function setGlobalSafeArea(next: ViewportSafeArea): void {
  const prev = state.safeArea;
  if (
    prev.top === next.top &&
    prev.right === next.right &&
    prev.bottom === next.bottom &&
    prev.left === next.left &&
    prev.width === next.width &&
    prev.height === next.height
  ) {
    return;
  }
  state = {
    ...state,
    safeArea: next,
  };
  notify();
}

export function resetCanvasUiStateForTest(): void {
  state = {
    interactionMode: 'idle',
    activePopover: 'none',
    tooltipsSuppressed: false,
    safeArea: DEFAULT_SAFE_AREA,
  };
  notify();
}

export function useCanvasUiState(): CanvasUiStateSnapshot & {
  setActivePopover: (next: ActiveCanvasPopover) => void;
  clearActivePopover: (expected: ActiveCanvasPopover) => void;
  setInteractionMode: (next: CanvasInteractionMode) => void;
  closeAllPopovers: () => void;
} {
  const [snap, setSnap] = useState<CanvasUiStateSnapshot>(state);

  useEffect(() => {
    setSnap(state);
    return subscribeCanvasUiState(() => setSnap(state));
  }, []);

  return {
    ...snap,
    setActivePopover: setGlobalActivePopover,
    clearActivePopover: clearGlobalActivePopover,
    setInteractionMode: setGlobalInteractionMode,
    closeAllPopovers: () => setGlobalActivePopover('none'),
  };
}
