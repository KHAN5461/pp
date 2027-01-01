import type {
  DockActiveTool,
  DockMode,
  DockSlotId,
  DockSubToolId,
  DrawSubTool,
} from '../hooks/useCanvasUiState';

export interface InteractFlyoutItem {
  id: 'select' | 'text' | 'comment' | 'play';
  label: string;
  shortcut: string;
}

export interface DrawFlyoutItem {
  id: DrawSubTool | 'clear';
  label: string;
  shortcut: string;
}

export interface AiSkillsFlyoutItem {
  id: 'try-3-directions' | 'theme-remix' | 'spec-xray' | 'paste-screenshot';
  label: string;
  shortcut?: string;
}

export interface ExportFlyoutItem {
  id: 'push-ide' | 'copy-prompt' | 'copy-diff' | 'review-snapshot';
  label: string;
  shortcut?: string;
  offlineHint?: string;
}

export const INTERACT_FLYOUT_ITEMS: readonly InteractFlyoutItem[] = [
  { id: 'select', label: 'Select / Move', shortcut: 'V' },
  { id: 'text', label: 'Edit Text', shortcut: 'T' },
  { id: 'comment', label: 'Comment for Prompt', shortcut: 'C' },
  { id: 'play', label: 'Play Live Site', shortcut: 'H' },
] as const;

export const DRAW_FLYOUT_ITEMS: readonly DrawFlyoutItem[] = [
  { id: 'sketch-pen', label: 'Freehand Pen', shortcut: 'P' },
  { id: 'sketch-box', label: 'Sketch Box', shortcut: '⇧P' },
  { id: 'sketch-arrow', label: 'Arrow Annotation', shortcut: 'A' },
  { id: 'clear', label: 'Clear Sketch', shortcut: 'Del' },
] as const;

export const AI_SKILLS_FLYOUT_ITEMS: readonly AiSkillsFlyoutItem[] = [
  { id: 'try-3-directions', label: 'Try 3 Directions' },
  { id: 'theme-remix', label: 'Theme Remix' },
  { id: 'spec-xray', label: 'Spec X-Ray', shortcut: 'D' },
  { id: 'paste-screenshot', label: 'Paste Screenshot' },
] as const;

export const EXPORT_FLYOUT_ITEMS: readonly ExportFlyoutItem[] = [
  { id: 'push-ide', label: 'Push to IDE', shortcut: 'B', offlineHint: 'Connect IDE Bridge' },
  { id: 'copy-prompt', label: 'Copy AI Prompt', shortcut: 'E' },
  { id: 'copy-diff', label: 'Copy Tailwind Diff' },
  { id: 'review-snapshot', label: 'Export Review Snapshot (.html)', shortcut: 'S' },
] as const;

export const DOCK_SHORTCUT_HELP_ROWS: readonly {
  keys: string;
  label: string;
}[] = [
  { keys: 'V / T / C / H', label: 'Select · Text · Comment · Play' },
  { keys: 'P', label: 'Draw-to-Morph Sketch' },
  { keys: '⌘K', label: 'AI & Skills Spotlight' },
  { keys: 'B / E', label: 'Push to IDE · Copy Prompt' },
  { keys: '⌘Z', label: 'Undo Staged Edit' },
  { keys: 'Esc', label: 'Dismiss · Exit Play' },
] as const;

/**
 * Pure descriptor for the context-aware merged Push / Copy primary split button.
 */
export function getPrimaryActionDescriptor(input: {
  mcpConnected: boolean;
  stagedCount: number;
}): {
  mode: 'push' | 'copy';
  label: string;
  showEmeraldDot: boolean;
} {
  const n = Math.max(0, Math.floor(input.stagedCount));
  if (input.mcpConnected) {
    return {
      mode: 'push',
      label: n > 0 ? `Push · ${n}` : 'Push',
      showEmeraldDot: true,
    };
  }
  return {
    mode: 'copy',
    label: n > 0 ? `Copy · ${n}` : 'Copy',
    showEmeraldDot: false,
  };
}

/**
 * Progressive Undo visibility helper: only show Undo button when edits are staged.
 */
export function shouldShowProgressiveUndo(stagedEdits: number): boolean {
  return stagedEdits > 0;
}

export interface DockShortcutAction {
  type:
    | 'tool'
    | 'draw-subtool'
    | 'play'
    | 'exit-play'
    | 'skills'
    | 'help'
    | 'clear-sketch'
    | 'spec-xray'
    | 'push-ide'
    | 'copy-prompt'
    | 'review-snapshot';
  tool?: DockActiveTool;
  drawSubTool?: DrawSubTool;
  slot?: DockSlotId;
  subTool?: DockSubToolId;
}

/**
 * Pure single-key shortcut resolver for Morph's Ultra-Lean Figma UI3 floating dock.
 * Strictly returns `null` when typing in inputs/contenteditable or editing a prompt comment pin.
 */
export function resolveDockShortcut(input: {
  key: string;
  shiftKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  isTyping: boolean;
  commentEditing?: boolean;
  dockMode?: DockMode;
  activeTool?: DockActiveTool;
  playMode: boolean;
}): DockShortcutAction | null {
  if (input.key === 'Escape') {
    if (input.playMode) return { type: 'exit-play' };
    return null;
  }

  if (input.isTyping || input.commentEditing) return null;

  // Spotlight / AI & Skills: Cmd+K or Ctrl+K
  if ((input.metaKey || input.ctrlKey) && !input.altKey && input.key.toLowerCase() === 'k') {
    return { type: 'skills' };
  }

  if (input.ctrlKey || input.metaKey || input.altKey) return null;

  if (input.key === '?') {
    return { type: 'help' };
  }

  const lower = input.key.toLowerCase();

  if (input.shiftKey) {
    if (lower === 'p') {
      return {
        type: 'draw-subtool',
        tool: 'draw',
        drawSubTool: 'sketch-box',
        slot: 'draw',
        subTool: 'sketch-box',
      };
    }
    return null;
  }

  switch (lower) {
    case 'v':
      return { type: 'tool', tool: 'select', slot: 'select', subTool: 'select' };
    case 't':
      return { type: 'tool', tool: 'text', slot: 'text', subTool: 'inline-text' };
    case 'c':
      return { type: 'tool', tool: 'comment', slot: 'comment', subTool: 'pin-comment' };
    case 'h':
      return { type: 'play', slot: 'select', subTool: 'play' };
    case 'p':
      return {
        type: 'draw-subtool',
        tool: 'draw',
        drawSubTool: 'sketch-pen',
        slot: 'draw',
        subTool: 'sketch-pen',
      };
    case 'a':
      return {
        type: 'draw-subtool',
        tool: 'draw',
        drawSubTool: 'sketch-arrow',
        slot: 'draw',
        subTool: 'sketch-arrow',
      };
    case 'd':
      return { type: 'spec-xray', slot: 'code', subTool: 'spec-xray' };
    case 'b':
      return { type: 'push-ide', slot: 'code', subTool: 'push-ide' };
    case 'e':
      return { type: 'copy-prompt', slot: 'code', subTool: 'copy-diff' };
    case 's':
      return { type: 'review-snapshot', slot: 'comment', subTool: 'review-snapshot' };
    default:
      if (
        (input.activeTool === 'draw' || input.dockMode === 'sketch') &&
        (input.key === 'Delete' || input.key === 'Backspace')
      ) {
        return { type: 'clear-sketch' };
      }
      return null;
  }
}
