import { useEffect } from 'react';
import type { ContentToPageMessage, EditSession, FiberNodeInfo } from '../../types/editor';

interface UseShortcutsOptions {
  active: boolean;
  minimized: boolean;
  showCommandPalette: boolean;
  showExport: boolean;
  showLayers?: boolean;
  companionOpen?: boolean;
  rightDrawerOpen?: boolean;
  activeTool?: 'select' | 'move' | 'text' | 'comment';
  commentPopoverOpen?: boolean;
  hasContextMenu: boolean;
  selectedNode: FiberNodeInfo | null;
  activeEdit: EditSession | null;
  postToBridge: (msg: ContentToPageMessage) => void;
  onToggleMinimized: () => void;
  onToggleCommandPalette: () => void;
  onCloseCommandPalette: () => void;
  onCloseContextMenu: () => void;
  onCloseCommentPopover?: () => void;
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

export function useShortcuts(opts: UseShortcutsOptions): void {
  const {
    active,
    minimized,
    showCommandPalette,
    showExport,
    showLayers = false,
    companionOpen = false,
    rightDrawerOpen = false,
    activeTool = 'select',
    commentPopoverOpen = false,
    hasContextMenu,
    selectedNode,
    activeEdit,
    postToBridge,
    onToggleMinimized,
    onToggleCommandPalette,
    onCloseCommandPalette,
    onCloseContextMenu,
    onCloseCommentPopover,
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

    const isEventTyping = (e: KeyboardEvent) => {
      const target = e.composedPath()[0] as HTMLElement | undefined;
      const tag = target?.tagName?.toLowerCase();
      return tag === 'input' || tag === 'textarea' || tag === 'select' || Boolean(target?.isContentEditable);
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onToggleCommandPalette();
        return;
      }

      if (isEventTyping(e)) return;

      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        onToggleMinimized();
        return;
      }

      if (minimized) return;

      // Hold Space for Peek Mode (fades all Morph chrome to opacity 0 while held)
      if (e.code === 'Space' && !e.ctrlKey && !e.metaKey && !e.altKey && onPeekChange) {
        e.preventDefault();
        if (!e.repeat) onPeekChange(true);
        return;
      }

      // Hold bare \ for Override-Only Peek (disables live CSS overrides while keeping Studio visible)
      if (e.key === '\\' && !e.ctrlKey && !e.metaKey && !e.altKey && onOverridePeekChange) {
        e.preventDefault();
        if (!e.repeat) onOverridePeekChange(true);
        return;
      }

      // Strict layered Escape dismissal:
      // Command Palette -> Comment/Context Popover -> Export -> Drawers -> Non-select tool -> Deselect
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (showCommandPalette) onCloseCommandPalette();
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
      if (((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'g') || (e.shiftKey && !e.metaKey && !e.ctrlKey && e.key.toLowerCase() === 'a')) {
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
        const step = e.shiftKey ? 10 : 1;
        const curReorder = activeEdit?.layoutReorder;
        const curX = curReorder?.mode === 'transform' ? (curReorder.translateX ?? 0) : 0;
        const curY = curReorder?.mode === 'transform' ? (curReorder.translateY ?? 0) : 0;
        const nextX = curX + (e.key === 'ArrowRight' ? step : e.key === 'ArrowLeft' ? -step : 0);
        const nextY = curY + (e.key === 'ArrowDown' ? step : e.key === 'ArrowUp' ? -step : 0);
        onMoveOffset(nextX, nextY);
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const noModalOpen =
          !showCommandPalette && !showExport && !hasContextMenu && !commentPopoverOpen;
        if (selectedNode && noModalOpen && e.key === 'Enter') {
          if (e.shiftKey && onSelectParent) {
            e.preventDefault();
            onSelectParent();
            return;
          }
          if (!e.shiftKey && onSelectChild) {
            e.preventDefault();
            onSelectChild();
            return;
          }
        }
        if (selectedNode && noModalOpen && e.key === 'Tab' && onSelectSibling) {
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
    showExport,
    showLayers,
    companionOpen,
    rightDrawerOpen,
    activeTool,
    commentPopoverOpen,
    hasContextMenu,
    selectedNode,
    activeEdit,
    postToBridge,
    onToggleMinimized,
    onToggleCommandPalette,
    onCloseCommandPalette,
    onCloseContextMenu,
    onCloseCommentPopover,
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
