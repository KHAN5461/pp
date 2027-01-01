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
  | 'context-menu'
  | 'dock-flyout';

export type DockActiveTool = 'select' | 'text' | 'comment' | 'draw';
export type DrawSubTool = 'sketch-pen' | 'sketch-box' | 'sketch-arrow';

export type DockMode = 'sketch' | 'design' | 'code';

export type DockSlotId =
  | 'select'
  | 'frame'
  | 'layout'
  | 'draw'
  | 'text'
  | 'code'
  | 'comment';

export type DockSubToolId =
  | 'select'
  | 'play'
  | 'multi-select'
  | 'landmark-swap'
  | 'ghost-blueprint'
  | 'grab-dna'
  | 'bento-grid'
  | 'split-60-40'
  | 'minimal-stack'
  | 'sketch-pen'
  | 'sketch-box'
  | 'sketch-arrow'
  | 'inline-text'
  | 'typography-remix'
  | 'push-ide'
  | 'spec-xray'
  | 'copy-diff'
  | 'pin-comment'
  | 'review-snapshot';

export type DockFlyoutId =
  | 'none'
  | 'interact'
  | 'draw'
  | 'skills'
  | 'export'
  | 'help'
  | DockSlotId;

export interface PromptComment {
  id: string;
  pinNumber: number;
  vreId: string;
  componentName: string;
  filePath: string | null;
  selector: string;
  text: string;
  top: number;
  left: number;
  createdAt: number;
}

export interface AddPromptCommentInput {
  id?: string;
  vreId: string;
  componentName: string;
  filePath: string | null;
  selector: string;
  text?: string;
  top: number;
  left: number;
}

export interface CanvasUiStateSnapshot {
  interactionMode: CanvasInteractionMode;
  activePopover: ActiveCanvasPopover;
  tooltipsSuppressed: boolean;
  safeArea: ViewportSafeArea;
  /** Ultra-lean unified dock tool */
  activeTool: DockActiveTool;
  /** Active Draw-to-Morph sub-tool */
  drawSubTool: DrawSubTool;
  /** Numbered spatial prompt comments serialized into exported prompts/pushes */
  promptComments: PromptComment[];
  /** Currently open inline comment editor pin ID (guards single-key shortcuts) */
  activeCommentId: string | null;
  /** Combined staged edits + prompt comments count */
  stagedCount: number;
  dockMode: DockMode;
  activeSlot: DockSlotId;
  activeSubTool: DockSubToolId;
  openFlyout: DockFlyoutId;
  playMode: boolean;
}

export function isSketchSubTool(subTool: DockSubToolId): boolean {
  return subTool === 'sketch-pen' || subTool === 'sketch-box' || subTool === 'sketch-arrow';
}

export function isQuietGestureMode(mode: CanvasInteractionMode): boolean {
  return mode === 'dragging-padding' || mode === 'resizing' || mode === 'scrubbing';
}

export function shouldSuppressTooltips(
  activePopover: ActiveCanvasPopover,
  interactionMode: CanvasInteractionMode,
  openFlyout: DockFlyoutId = 'none',
  activeCommentId: string | null = null
): boolean {
  return (
    activePopover !== 'none' ||
    openFlyout !== 'none' ||
    activeCommentId !== null ||
    isQuietGestureMode(interactionMode) ||
    interactionMode === 'editing-text' ||
    interactionMode === 'play'
  );
}

export function transitionCanvasPopover(
  _current: ActiveCanvasPopover,
  next: ActiveCanvasPopover
): ActiveCanvasPopover {
  return next;
}

export function transitionActiveTool(
  current: CanvasUiStateSnapshot,
  tool: DockActiveTool
): CanvasUiStateSnapshot {
  const nextSlot: DockSlotId =
    tool === 'draw' ? 'draw' : tool === 'text' ? 'text' : tool === 'comment' ? 'comment' : 'select';
  const nextSubTool: DockSubToolId =
    tool === 'draw'
      ? current.drawSubTool
      : tool === 'text'
        ? 'inline-text'
        : tool === 'comment'
          ? 'pin-comment'
          : 'select';
  const nextDockMode: DockMode = tool === 'draw' ? 'sketch' : 'design';
  const nextInteraction: CanvasInteractionMode =
    current.interactionMode === 'play' ? 'idle' : current.interactionMode;

  return {
    ...current,
    activeTool: tool,
    dockMode: nextDockMode,
    activeSlot: nextSlot,
    activeSubTool: nextSubTool,
    openFlyout: 'none',
    activePopover: 'none',
    playMode: false,
    interactionMode: nextInteraction,
    tooltipsSuppressed: shouldSuppressTooltips('none', nextInteraction, 'none', current.activeCommentId),
  };
}

export function transitionDrawSubTool(
  current: CanvasUiStateSnapshot,
  subTool: DrawSubTool
): CanvasUiStateSnapshot {
  const nextInteraction: CanvasInteractionMode =
    current.interactionMode === 'play' ? 'idle' : current.interactionMode;
  return {
    ...current,
    activeTool: 'draw',
    drawSubTool: subTool,
    dockMode: 'sketch',
    activeSlot: 'draw',
    activeSubTool: subTool,
    openFlyout: 'none',
    activePopover: 'none',
    playMode: false,
    interactionMode: nextInteraction,
    tooltipsSuppressed: shouldSuppressTooltips('none', nextInteraction, 'none', current.activeCommentId),
  };
}

export function addPromptCommentInState(
  current: CanvasUiStateSnapshot,
  input: AddPromptCommentInput
): { next: CanvasUiStateSnapshot; created: PromptComment } {
  const maxPin = current.promptComments.reduce((max, c) => Math.max(max, c.pinNumber), 0);
  const created: PromptComment = {
    id: input.id ?? `pcomment_${Date.now()}_${maxPin + 1}`,
    pinNumber: maxPin + 1,
    vreId: input.vreId,
    componentName: input.componentName,
    filePath: input.filePath,
    selector: input.selector,
    text: input.text ?? '',
    top: input.top,
    left: input.left,
    createdAt: Date.now(),
  };
  const promptComments = [...current.promptComments, created];
  return {
    created,
    next: {
      ...current,
      promptComments,
      activeCommentId: created.id,
      openFlyout: 'none',
      activePopover: 'none',
      tooltipsSuppressed: shouldSuppressTooltips('none', current.interactionMode, 'none', created.id),
    },
  };
}

export function updatePromptCommentInState(
  current: CanvasUiStateSnapshot,
  id: string,
  text: string
): CanvasUiStateSnapshot {
  let changed = false;
  const promptComments = current.promptComments.map((c) => {
    if (c.id !== id) return c;
    if (c.text === text) return c;
    changed = true;
    return { ...c, text };
  });
  if (!changed) return current;
  return {
    ...current,
    promptComments,
  };
}

export function removePromptCommentInState(
  current: CanvasUiStateSnapshot,
  id: string
): CanvasUiStateSnapshot {
  const filtered = current.promptComments.filter((c) => c.id !== id);
  if (filtered.length === current.promptComments.length) return current;
  const renumbered = filtered.map((c, idx) => ({ ...c, pinNumber: idx + 1 }));
  const nextActiveId = current.activeCommentId === id ? null : current.activeCommentId;
  return {
    ...current,
    promptComments: renumbered,
    activeCommentId: nextActiveId,
    tooltipsSuppressed: shouldSuppressTooltips(
      current.activePopover,
      current.interactionMode,
      current.openFlyout,
      nextActiveId
    ),
  };
}

export function transitionDockMode(
  current: CanvasUiStateSnapshot,
  nextMode: DockMode
): CanvasUiStateSnapshot {
  let nextSlot = current.activeSlot;
  let nextSubTool = current.activeSubTool;
  let nextTool = current.activeTool;
  let nextInteraction: CanvasInteractionMode =
    current.interactionMode === 'play' ? 'idle' : current.interactionMode;

  if (nextMode === 'sketch') {
    nextTool = 'draw';
    nextSlot = 'draw';
    nextSubTool = isSketchSubTool(current.activeSubTool) ? current.activeSubTool : current.drawSubTool;
    nextInteraction = 'idle';
  } else if (nextMode === 'code') {
    nextTool = current.activeTool === 'draw' ? 'select' : current.activeTool;
    nextSlot = 'code';
    nextSubTool =
      current.activeSubTool === 'push-ide' ||
      current.activeSubTool === 'spec-xray' ||
      current.activeSubTool === 'copy-diff'
        ? current.activeSubTool
        : 'spec-xray';
    nextInteraction = 'spec-xray';
  } else {
    if (isSketchSubTool(current.activeSubTool) || current.activeTool === 'draw') {
      nextTool = 'select';
      nextSlot = 'select';
      nextSubTool = 'select';
    }
    if (nextInteraction === 'spec-xray') {
      nextInteraction = 'idle';
    }
  }

  return {
    ...current,
    activeTool: nextTool,
    dockMode: nextMode,
    activeSlot: nextSlot,
    activeSubTool: nextSubTool,
    openFlyout: 'none',
    activePopover: 'none',
    playMode: false,
    interactionMode: nextInteraction,
    tooltipsSuppressed: shouldSuppressTooltips('none', nextInteraction, 'none', current.activeCommentId),
  };
}

export function transitionDockFlyout(
  current: CanvasUiStateSnapshot,
  nextFlyout: DockFlyoutId
): CanvasUiStateSnapshot {
  const nextPopover: ActiveCanvasPopover =
    nextFlyout === 'none'
      ? current.activePopover === 'dock-flyout'
        ? 'none'
        : current.activePopover
      : 'dock-flyout';
  return {
    ...current,
    openFlyout: nextFlyout,
    activePopover: nextPopover,
    tooltipsSuppressed: shouldSuppressTooltips(
      nextPopover,
      current.interactionMode,
      nextFlyout,
      current.activeCommentId
    ),
  };
}

export function transitionSelectSubTool(
  current: CanvasUiStateSnapshot,
  slot: DockSlotId,
  subTool: DockSubToolId
): CanvasUiStateSnapshot {
  let nextMode: DockMode = current.dockMode;
  let nextTool: DockActiveTool = current.activeTool;
  let nextDrawSub: DrawSubTool = current.drawSubTool;
  let nextPlay = false;
  let nextInteraction: CanvasInteractionMode =
    current.interactionMode === 'play' ? 'idle' : current.interactionMode;

  if (isSketchSubTool(subTool)) {
    nextMode = 'sketch';
    nextTool = 'draw';
    nextDrawSub = subTool as DrawSubTool;
    nextInteraction = 'idle';
  } else if (subTool === 'play') {
    nextPlay = true;
    nextInteraction = 'play';
  } else if (subTool === 'inline-text') {
    nextTool = 'text';
    if (current.dockMode === 'sketch') nextMode = 'design';
  } else if (subTool === 'pin-comment') {
    nextTool = 'comment';
    if (current.dockMode === 'sketch') nextMode = 'design';
  } else if (subTool === 'select') {
    nextTool = 'select';
    if (current.dockMode === 'sketch') nextMode = 'design';
  } else if (subTool === 'spec-xray') {
    nextMode = 'code';
    nextInteraction = 'spec-xray';
  } else if (current.dockMode === 'sketch') {
    nextMode = 'design';
    nextTool = 'select';
    nextInteraction = 'idle';
  }

  return {
    ...current,
    activeTool: nextTool,
    drawSubTool: nextDrawSub,
    dockMode: nextMode,
    activeSlot: slot,
    activeSubTool: subTool,
    openFlyout: 'none',
    activePopover: 'none',
    playMode: nextPlay,
    interactionMode: nextInteraction,
    tooltipsSuppressed: shouldSuppressTooltips('none', nextInteraction, 'none', current.activeCommentId),
  };
}

export function transitionPlayMode(
  current: CanvasUiStateSnapshot,
  enabled: boolean
): CanvasUiStateSnapshot {
  const nextInteraction: CanvasInteractionMode = enabled
    ? 'play'
    : current.dockMode === 'code'
      ? 'spec-xray'
      : 'idle';
  const nextSlot: DockSlotId = enabled
    ? 'select'
    : current.activeSubTool === 'play'
      ? 'select'
      : current.activeSlot;
  const nextSubTool: DockSubToolId = enabled
    ? 'play'
    : current.activeSubTool === 'play'
      ? 'select'
      : current.activeSubTool;
  const nextCommentId = enabled ? null : current.activeCommentId;

  return {
    ...current,
    playMode: enabled,
    activeSlot: nextSlot,
    activeSubTool: nextSubTool,
    activeCommentId: nextCommentId,
    interactionMode: nextInteraction,
    openFlyout: 'none',
    activePopover: 'none',
    tooltipsSuppressed: shouldSuppressTooltips('none', nextInteraction, 'none', nextCommentId),
  };
}

const DEFAULT_SAFE_AREA = computeViewportSafeArea({ vw: 1280, vh: 800 });

function createInitialState(): CanvasUiStateSnapshot {
  return {
    interactionMode: 'idle',
    activePopover: 'none',
    tooltipsSuppressed: false,
    safeArea: DEFAULT_SAFE_AREA,
    activeTool: 'select',
    drawSubTool: 'sketch-pen',
    promptComments: [],
    activeCommentId: null,
    stagedCount: 0,
    dockMode: 'design',
    activeSlot: 'select',
    activeSubTool: 'select',
    openFlyout: 'none',
    playMode: false,
  };
}

let state: CanvasUiStateSnapshot = createInitialState();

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
  const nextFlyout: DockFlyoutId = resolved === 'dock-flyout' ? state.openFlyout : 'none';
  const suppressed = shouldSuppressTooltips(
    resolved,
    state.interactionMode,
    nextFlyout,
    state.activeCommentId
  );
  if (
    state.activePopover === resolved &&
    state.openFlyout === nextFlyout &&
    state.tooltipsSuppressed === suppressed
  ) {
    return;
  }
  state = {
    ...state,
    activePopover: resolved,
    openFlyout: nextFlyout,
    tooltipsSuppressed: suppressed,
  };
  notify();
}

export function clearGlobalActivePopover(expected: ActiveCanvasPopover): void {
  if (state.activePopover !== expected) return;
  setGlobalActivePopover('none');
}

export function setGlobalInteractionMode(next: CanvasInteractionMode): void {
  const closePopovers =
    next === 'play' || isQuietGestureMode(next) || next === 'editing-text';
  const nextPopover = closePopovers ? 'none' : state.activePopover;
  const nextFlyout: DockFlyoutId = closePopovers ? 'none' : state.openFlyout;
  const nextPlay = next === 'play' ? true : state.playMode && next === 'idle' ? false : state.playMode;
  const suppressed = shouldSuppressTooltips(nextPopover, next, nextFlyout, state.activeCommentId);
  if (
    state.interactionMode === next &&
    state.activePopover === nextPopover &&
    state.openFlyout === nextFlyout &&
    state.playMode === nextPlay &&
    state.tooltipsSuppressed === suppressed
  ) {
    return;
  }
  state = {
    ...state,
    interactionMode: next,
    activePopover: nextPopover,
    openFlyout: nextFlyout,
    playMode: nextPlay,
    tooltipsSuppressed: suppressed,
  };
  notify();
}

export function setGlobalActiveTool(tool: DockActiveTool): void {
  const next = transitionActiveTool(state, tool);
  if (
    state.activeTool === next.activeTool &&
    state.dockMode === next.dockMode &&
    state.activeSlot === next.activeSlot &&
    state.activeSubTool === next.activeSubTool &&
    state.openFlyout === next.openFlyout &&
    state.activePopover === next.activePopover &&
    state.playMode === next.playMode &&
    state.interactionMode === next.interactionMode
  ) {
    return;
  }
  state = next;
  notify();
}

export function setGlobalDrawSubTool(subTool: DrawSubTool): void {
  const next = transitionDrawSubTool(state, subTool);
  if (
    state.activeTool === next.activeTool &&
    state.drawSubTool === next.drawSubTool &&
    state.dockMode === next.dockMode &&
    state.activeSlot === next.activeSlot &&
    state.activeSubTool === next.activeSubTool &&
    state.openFlyout === next.openFlyout &&
    state.activePopover === next.activePopover &&
    state.playMode === next.playMode
  ) {
    return;
  }
  state = next;
  notify();
}

export function addGlobalPromptComment(input: AddPromptCommentInput): PromptComment {
  const { next, created } = addPromptCommentInState(state, input);
  state = next;
  notify();
  return created;
}

export function updateGlobalPromptComment(id: string, text: string): void {
  const next = updatePromptCommentInState(state, id, text);
  if (next === state) return;
  state = next;
  notify();
}

export function removeGlobalPromptComment(id: string): void {
  const next = removePromptCommentInState(state, id);
  if (next === state) return;
  state = next;
  notify();
}

export function clearGlobalPromptComments(): void {
  if (state.promptComments.length === 0 && state.activeCommentId === null) return;
  state = {
    ...state,
    promptComments: [],
    activeCommentId: null,
    tooltipsSuppressed: shouldSuppressTooltips(
      state.activePopover,
      state.interactionMode,
      state.openFlyout,
      null
    ),
  };
  notify();
}

export function setGlobalActiveCommentId(id: string | null): void {
  if (state.activeCommentId === id) return;
  state = {
    ...state,
    activeCommentId: id,
    openFlyout: id ? 'none' : state.openFlyout,
    activePopover: id ? 'none' : state.activePopover,
    tooltipsSuppressed: shouldSuppressTooltips(
      id ? 'none' : state.activePopover,
      state.interactionMode,
      id ? 'none' : state.openFlyout,
      id
    ),
  };
  notify();
}

export function setGlobalStagedCount(count: number): void {
  const normalized = Math.max(0, Math.floor(count));
  if (state.stagedCount === normalized) return;
  state = {
    ...state,
    stagedCount: normalized,
  };
  notify();
}

export function setGlobalDockMode(nextMode: DockMode): void {
  const next = transitionDockMode(state, nextMode);
  if (
    state.activeTool === next.activeTool &&
    state.dockMode === next.dockMode &&
    state.activeSlot === next.activeSlot &&
    state.activeSubTool === next.activeSubTool &&
    state.openFlyout === next.openFlyout &&
    state.activePopover === next.activePopover &&
    state.playMode === next.playMode &&
    state.interactionMode === next.interactionMode
  ) {
    return;
  }
  state = next;
  notify();
}

export function setGlobalDockFlyout(nextFlyout: DockFlyoutId): void {
  const next = transitionDockFlyout(state, nextFlyout);
  if (
    state.openFlyout === next.openFlyout &&
    state.activePopover === next.activePopover &&
    state.tooltipsSuppressed === next.tooltipsSuppressed
  ) {
    return;
  }
  state = next;
  notify();
}

export function selectGlobalDockSubTool(slot: DockSlotId, subTool: DockSubToolId): void {
  const next = transitionSelectSubTool(state, slot, subTool);
  if (
    state.activeTool === next.activeTool &&
    state.drawSubTool === next.drawSubTool &&
    state.dockMode === next.dockMode &&
    state.activeSlot === next.activeSlot &&
    state.activeSubTool === next.activeSubTool &&
    state.openFlyout === next.openFlyout &&
    state.activePopover === next.activePopover &&
    state.playMode === next.playMode &&
    state.interactionMode === next.interactionMode
  ) {
    return;
  }
  state = next;
  notify();
}

export function setGlobalPlayMode(enabled: boolean): void {
  const next = transitionPlayMode(state, enabled);
  if (
    state.playMode === next.playMode &&
    state.activeSlot === next.activeSlot &&
    state.activeSubTool === next.activeSubTool &&
    state.activeCommentId === next.activeCommentId &&
    state.interactionMode === next.interactionMode &&
    state.openFlyout === next.openFlyout &&
    state.activePopover === next.activePopover
  ) {
    return;
  }
  state = next;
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
  state = createInitialState();
  notify();
}

export function useCanvasUiState(): CanvasUiStateSnapshot & {
  setActivePopover: (next: ActiveCanvasPopover) => void;
  clearActivePopover: (expected: ActiveCanvasPopover) => void;
  setInteractionMode: (next: CanvasInteractionMode) => void;
  setActiveTool: (tool: DockActiveTool) => void;
  setDrawSubTool: (subTool: DrawSubTool) => void;
  addPromptComment: (input: AddPromptCommentInput) => PromptComment;
  updatePromptComment: (id: string, text: string) => void;
  removePromptComment: (id: string) => void;
  clearPromptComments: () => void;
  setActiveCommentId: (id: string | null) => void;
  setStagedCount: (count: number) => void;
  setDockMode: (next: DockMode) => void;
  setDockFlyout: (next: DockFlyoutId) => void;
  selectDockSubTool: (slot: DockSlotId, subTool: DockSubToolId) => void;
  setPlayMode: (enabled: boolean) => void;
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
    setActiveTool: setGlobalActiveTool,
    setDrawSubTool: setGlobalDrawSubTool,
    addPromptComment: addGlobalPromptComment,
    updatePromptComment: updateGlobalPromptComment,
    removePromptComment: removeGlobalPromptComment,
    clearPromptComments: clearGlobalPromptComments,
    setActiveCommentId: setGlobalActiveCommentId,
    setStagedCount: setGlobalStagedCount,
    setDockMode: setGlobalDockMode,
    setDockFlyout: setGlobalDockFlyout,
    selectDockSubTool: selectGlobalDockSubTool,
    setPlayMode: setGlobalPlayMode,
    closeAllPopovers: () => setGlobalActivePopover('none'),
  };
}
