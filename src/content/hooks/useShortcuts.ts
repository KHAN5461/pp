import { useEffect } from 'react';
import type { ContentToPageMessage, EditSession, FiberNodeInfo } from '../../types/editor';

interface UseShortcutsOptions {
  active: boolean;
  minimized: boolean;
  showCommandPalette: boolean;
  showShortcutSheet?: boolean;
  showExport: boolean;
  showLayers?: boolean;
  companionOpen?: boolean;
  rightDrawerOpen?: boolean;
  activeTool?: 'select' | 'move' | 'text' | 'comment';
  commentPopoverOpen?: boolean;
  directPromptOpen?: boolean;
  hasContextMenu: boolean;
  selectedNode: FiberNodeInfo | null;
  activeEdit: EditSession | null;
  postToBridge: (msg: ContentToPageMessage) => void;
  onToggleMinimized: () => void;
  onToggleCommandPalette: () => void;
  onCloseCommandPalette: () => void;
  onToggleShortcutSheet?: () => void;
  onCloseShortcutSheet?: () => void;
  onDiscoveryEvent?: (event: 'alt-redline' | 'peek-space' | 'peek-override' | 'eyedropper' | 'tree-nav') => void;
  onCloseContextMenu: () => void;
  onCloseCommentPopover?: () => void;
  onCloseDirectPrompt?: () => void;
  onCloseExport: () => void;
  onCloseLayers?: () => void;
  onCloseCompanion?: () => void;
  onCloseRightDrawer?: () => void;
  onDeselect: () => void;
  onToggleExport: () => void;
  onToggleLayers: () => void;
  onToggleWireframe: () => void;
  onToggleCompanion?: () => void;
  onToggleCommentPin?: () => void;
  onPeekChange?: (peeking: boolean) => void;
  onOverridePeekChange?: (peeking: boolean) => void;
  onSelectChild?: () => void;
  onSelectParent?: () => void;
  onSelectSibling?: (dir: 1 | -1) => void;
  onEyedropper?: (target: 'auto' | 'color') => void;
  onUndo: () => void;
  onRedo: () => void;
  onDeleteSelected: () => void;
  onMoveOffset: (x: number, y: number) => void;
  onSetTool: (tool: 'select' | 'move' | 'text' | 'comment') => void;
  onToggleDevMode?: () => void;
  onToggleInteractionMode?: () => void;
  interactionMode?: 'design' | 'action';
  onDetachInstance?: () => void;
  onUngroup?: () => void;
  onGroupInFlex?: () => void;
  onCopyStyle?: () => void;
  onPasteStyle?: () => void;
  onToggleLock?: () => void;
  onToggleHide?: () => void;
  onDuplicate?: () => void;
  onToast: (msg: string) => void;
}

/**
 * Walks the full `composedPath()` (including Shadow DOM boundaries) to detect
 * typing inside native inputs, textareas, selects, contenteditable editors,
 * or `[role="textbox"]` surfaces (Monaco, CodeMirror, Notion, TipTap).
 */
export function isEventTyping(e: Pick<KeyboardEvent, 'composedPath' | 'target'>): boolean {
  const path =
    typeof e.composedPath === 'function' && e.composedPath().length > 0
      ? e.composedPath()
      : e.target
        ? [e.target]
        : [];
  for (const node of path) {
    if (!node || typeof node !== 'object') continue;
    const el = node as {
      tagName?: unknown;
      isContentEditable?: unknown;
      getAttribute?: (name: string) => string | null;
    };
    const tag = typeof el.tagName === 'string' ? el.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') {
      return true;
    }
    if (el.isContentEditable === true) {
      return true;
    }
    if (typeof el.getAttribute === 'function') {
      const ce = el.getAttribute('contenteditable');
      if (ce === 'true' || ce === '') {
        return true;
      }
      const role = el.getAttribute('role');
      if (role && role.toLowerCase() === 'textbox') {
        return true;
      }
    }
  }
  return false;
}

/**
 * Computes the next translate offset for arrow-key nudging (1px normal, 8px with Shift).
 */
export function computeArrowNudge(
  curX: number,
  curY: number,
  key: string,
  shiftKey: boolean
): { nextX: number; nextY: number } {
  const step = shiftKey ? 8 : 1;
  let nextX = curX;
  let nextY = curY;
  if (key === 'ArrowLeft') nextX -= step;
  else if (key === 'ArrowRight') nextX += step;
  else if (key === 'ArrowUp') nextY -= step;
  else if (key === 'ArrowDown') nextY += step;
  return { nextX, nextY };
}

export function useShortcuts(opts: UseShortcutsOptions): void {
  const {
    active,
    minimized,
    showCommandPalette,
    showShortcutSheet = false,
    showExport,
    showLayers = false,
    companionOpen = false,
    rightDrawerOpen = false,
    activeTool = 'select',
    commentPopoverOpen = false,
    directPromptOpen = false,
    hasContextMenu,
    selectedNode,
    activeEdit,
    postToBridge,
    onToggleMinimized,
    onToggleCommandPalette,
    onCloseCommandPalette,
    onToggleShortcutSheet,
    onCloseShortcutSheet,
    onDiscoveryEvent,
    onCloseContextMenu,
    onCloseCommentPopover,
    onCloseDirectPrompt,
    onCloseExport,
    onCloseLayers,
    onCloseCompanion,
    onCloseRightDrawer,
    onDeselect,
    onToggleExport,
    onToggleLayers,
    onToggleWireframe,
    onToggleCompanion,
    onToggleCommentPin,
    onPeekChange,
    onOverridePeekChange,
    onSelectChild,
    onSelectParent,
    onSelectSibling,
    onEyedropper,
    onUndo,
    onRedo,
    onDeleteSelected,
    onMoveOffset,
    onSetTool,
    onToggleDevMode,
    onToggleInteractionMode,
    interactionMode = 'design',
    onDetachInstance,
    onUngroup,
    onGroupInFlex,
    onCopyStyle,
    onPasteStyle,
    onToggleLock,
    onToggleHide,
    onDuplicate,
    onToast,
  } = opts;

  useEffect(() => {
    if (!active) return;

    const isInteractiveMorphControl = (e: KeyboardEvent) => {
      const path = e.composedPath();
      const insideMorph = path.some(
        (node) => node instanceof HTMLElement && node.id === 'visual-react-editor-root'
      );
      if (!insideMorph) return false;
      for (const node of path) {
        if (node instanceof ShadowRoot) break;
        if (!(node instanceof HTMLElement)) continue;
        if (node.id === 'visual-react-editor-root') break;
        if (
          node.matches(
            'button, a, summary, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [tabindex]:not([tabindex="-1"])'
          )
        ) {
          return true;
        }
      }
      return false;
    };

    const isEventInsideMorph = (e: Pick<KeyboardEvent, 'composedPath' | 'target'>) => {
      const path =
        typeof e.composedPath === 'function' && e.composedPath().length > 0
          ? e.composedPath()
          : e.target
            ? [e.target]
            : [];
      return path.some(
        (node) =>
          Boolean(node) &&
          typeof node === 'object' &&
          (node as { id?: unknown }).id === 'visual-react-editor-root'
      );
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.isComposing) return;

      // In Action Mode, keep only Shift+A (return to Design Mode) and Escape active.
      if (interactionMode === 'action') {
        if (isEventTyping(e)) return;
        if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          if (showCommandPalette) onCloseCommandPalette();
          else if (showShortcutSheet && onCloseShortcutSheet) onCloseShortcutSheet();
          else if (directPromptOpen && onCloseDirectPrompt) onCloseDirectPrompt();
          else if (commentPopoverOpen && onCloseCommentPopover) onCloseCommentPopover();
          else if (hasContextMenu) onCloseContextMenu();
          else if (showExport) onCloseExport();
          else if (showLayers && onCloseLayers) onCloseLayers();
          else if (companionOpen && onCloseCompanion) onCloseCompanion();
          else if (rightDrawerOpen && onCloseRightDrawer) onCloseRightDrawer();
          else onDeselect();
          return;
        }
        if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'a') {
          if (onToggleInteractionMode) {
            e.preventDefault();
            onToggleInteractionMode();
          }
        }
        return;
      }

      const typing = isEventTyping(e);
      const insideMorph = isEventInsideMorph(e);

      // Shell-level chords: never hijack host-page editors or Alt/Shift variants.
      // Inside Morph's own Shadow DOM inputs (Inspector/Composer), Mod+K (when not minimized)
      // and Mod+\ remain active.
      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key.toLowerCase() === 'k'
      ) {
        if (!minimized && (!typing || insideMorph)) {
          e.preventDefault();
          onToggleCommandPalette();
          return;
        }
      }

      if (
        (e.metaKey || e.ctrlKey) &&
        !e.altKey &&
        !e.shiftKey &&
        e.key === '\\'
      ) {
        if (!typing || insideMorph) {
          e.preventDefault();
          onToggleMinimized();
          return;
        }
      }

      if (typing) return;

      if (minimized) return;

      // Hold Space for Peek Mode (fades all Morph chrome to opacity 0 while held)
      if (
        e.code === 'Space' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isInteractiveMorphControl(e) &&
        onPeekChange
      ) {
        e.preventDefault();
        if (!e.repeat) {
          onPeekChange(true);
          onDiscoveryEvent?.('peek-space');
        }
        return;
      }

      // Hold bare \ for Override-Only Peek (disables live CSS overrides while keeping Studio visible)
      if (
        e.key === '\\' &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isInteractiveMorphControl(e) &&
        onOverridePeekChange
      ) {
        e.preventDefault();
        if (!e.repeat) {
          onOverridePeekChange(true);
          onDiscoveryEvent?.('peek-override');
        }
        return;
      }

      // Strict layered Escape dismissal:
      // Command Palette -> Shortcut Sheet -> Inline AI Pill -> Comment/Context Popover -> Export -> Drawers -> Non-select tool -> Deselect
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (showCommandPalette) onCloseCommandPalette();
        else if (showShortcutSheet && onCloseShortcutSheet) onCloseShortcutSheet();
        else if (directPromptOpen && onCloseDirectPrompt) onCloseDirectPrompt();
        else if (commentPopoverOpen && onCloseCommentPopover) onCloseCommentPopover();
        else if (hasContextMenu) onCloseContextMenu();
        else if (showExport) onCloseExport();
        else if (activeTool !== 'select') onSetTool('select');
        else if (showLayers && onCloseLayers) onCloseLayers();
        else if (companionOpen && onCloseCompanion) onCloseCompanion();
        else if (rightDrawerOpen && onCloseRightDrawer) onCloseRightDrawer();
        else onDeselect();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) onRedo();
        else onUndo();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'e') {
        e.preventDefault();
        onToggleExport();
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.altKey && e.key.toLowerCase() === 'b' && selectedNode && onDetachInstance) {
        e.preventDefault();
        onDetachInstance();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'g' && selectedNode && onUngroup) {
        e.preventDefault();
        onUngroup();
        return;
      }
      if (e.shiftKey && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'a') {
        if (onToggleInteractionMode) {
          e.preventDefault();
          onToggleInteractionMode();
          return;
        }
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'g') {
        if (onGroupInFlex) {
          e.preventDefault();
          onGroupInFlex();
          return;
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.altKey && e.key.toLowerCase() === 'c' && selectedNode && onCopyStyle) {
        e.preventDefault();
        onCopyStyle();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.altKey && e.key.toLowerCase() === 'v' && selectedNode && onPasteStyle) {
        e.preventDefault();
        onPasteStyle();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'l' && selectedNode && onToggleLock) {
        e.preventDefault();
        onToggleLock();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key.toLowerCase() === 'h' && selectedNode && onToggleHide) {
        e.preventDefault();
        onToggleHide();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'd' && selectedNode && onDuplicate) {
        e.preventDefault();
        onDuplicate();
        return;
      }

      if (e.key === 'Delete' && selectedNode) {
        e.preventDefault();
        onDeleteSelected();
        return;
      }

      if (e.key === 'Backspace') {
        if (selectedNode && selectedNode.textContent !== null) {
          e.preventDefault();
          postToBridge({
            source: 'morph-content-script',
            type: 'START_INLINE_EDIT',
            vreId: selectedNode.vreId,
            mode: 'backspace',
          });
        }
        return;
      }

      if (selectedNode && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        e.preventDefault();
        const curReorder = activeEdit?.layoutReorder;
        const curX = curReorder?.mode === 'transform' ? (curReorder.translateX ?? 0) : 0;
        const curY = curReorder?.mode === 'transform' ? (curReorder.translateY ?? 0) : 0;
        const { nextX, nextY } = computeArrowNudge(curX, curY, e.key, e.shiftKey);
        onMoveOffset(nextX, nextY);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const noModalOpen =
          !showCommandPalette && !showShortcutSheet && !showExport && !hasContextMenu && !commentPopoverOpen;
        const focusedMorphControl = isInteractiveMorphControl(e);
        if (e.key === '?' && !focusedMorphControl && !showCommandPalette && onToggleShortcutSheet) {
          e.preventDefault();
          onToggleShortcutSheet();
          return;
        }
        if (selectedNode && noModalOpen && !focusedMorphControl && e.key === 'Enter') {
          if (e.shiftKey && onSelectParent) {
            e.preventDefault();
            onDiscoveryEvent?.('tree-nav');
            onSelectParent();
            return;
          }
          if (!e.shiftKey && onSelectChild) {
            e.preventDefault();
            onDiscoveryEvent?.('tree-nav');
            onSelectChild();
            return;
          }
        }
        if (selectedNode && noModalOpen && !focusedMorphControl && e.key === 'Tab' && onSelectSibling) {
          e.preventDefault();
          onSelectSibling(e.shiftKey ? -1 : 1);
          return;
        }
        if (e.key === '/' && onToggleCompanion) {
          e.preventDefault();
          onToggleCompanion();
          return;
        }
        if (e.shiftKey && e.key.toLowerCase() === 'd' && onToggleDevMode) {
          e.preventDefault();
          onToggleDevMode();
          return;
        }
        const lower = e.key.toLowerCase();
        if (lower === 'i' && selectedNode && noModalOpen && onEyedropper) {
          e.preventDefault();
          onDiscoveryEvent?.('eyedropper');
          onEyedropper(e.shiftKey ? 'color' : 'auto');
          return;
        }
        if (lower === 'c' && !e.shiftKey && onToggleCommentPin) {
          e.preventDefault();
          onToggleCommentPin();
          return;
        }
        if (lower === 'l') {
          e.preventDefault();
          onToggleLayers();
          return;
        }
        if (lower === 'g') {
          e.preventDefault();
          onToggleWireframe();
          return;
        }
        if (lower === 't') {
          if (selectedNode && selectedNode.textContent !== null) {
            e.preventDefault();
            postToBridge({
              source: 'morph-content-script',
              type: 'START_INLINE_EDIT',
              vreId: selectedNode.vreId,
              mode: 'cursor',
            });
            return;
          }
          e.preventDefault();
          onSetTool('text');
          onToast('Text tool (T)');
          return;
        }
        if (lower === 'm') {
          e.preventDefault();
          onSetTool('move');
          onToast('Move tool (M) — drag selected element');
          return;
        }
        if (lower === 'h' && noModalOpen && !focusedMorphControl) {
          e.preventDefault();
          onSetTool('move');
          onToast('Pan / Move tool (H)');
          return;
        }
        if (lower === 'v') {
          e.preventDefault();
          onSetTool('select');
          onToast('Select tool (V)');
          return;
        }
        if (selectedNode && selectedNode.textContent !== null && e.key.length === 1) {
          e.preventDefault();
          postToBridge({
            source: 'morph-content-script',
            type: 'START_INLINE_EDIT',
            vreId: selectedNode.vreId,
            mode: 'overwrite',
            initialChar: e.key,
          });
        }
      }
    };

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space' && onPeekChange) {
        onPeekChange(false);
      }
      if (e.key === '\\' && onOverridePeekChange) {
        onOverridePeekChange(false);
      }
    };

    const onBlur = () => {
      if (onPeekChange) onPeekChange(false);
      if (onOverridePeekChange) onOverridePeekChange(false);
    };

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    window.addEventListener('blur', onBlur);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
      window.removeEventListener('blur', onBlur);
    };
  }, [
    active,
    minimized,
    showCommandPalette,
    showShortcutSheet,
    showExport,
    showLayers,
    companionOpen,
    rightDrawerOpen,
    activeTool,
    commentPopoverOpen,
    directPromptOpen,
    hasContextMenu,
    selectedNode,
    activeEdit,
    postToBridge,
    onToggleMinimized,
    onToggleCommandPalette,
    onCloseCommandPalette,
    onToggleShortcutSheet,
    onCloseShortcutSheet,
    onDiscoveryEvent,
    onCloseContextMenu,
    onCloseCommentPopover,
    onCloseDirectPrompt,
    onCloseExport,
    onCloseLayers,
    onCloseCompanion,
    onCloseRightDrawer,
    onDeselect,
    onToggleExport,
    onToggleLayers,
    onToggleWireframe,
    onToggleCompanion,
    onToggleCommentPin,
    onPeekChange,
    onOverridePeekChange,
    onSelectChild,
    onSelectParent,
    onSelectSibling,
    onEyedropper,
    onUndo,
    onRedo,
    onDeleteSelected,
    onMoveOffset,
    onSetTool,
    onToggleDevMode,
    onToggleInteractionMode,
    interactionMode,
    onDetachInstance,
    onUngroup,
    onGroupInFlex,
    onCopyStyle,
    onPasteStyle,
    onToggleLock,
    onToggleHide,
    onDuplicate,
    onToast,
  ]);
}
