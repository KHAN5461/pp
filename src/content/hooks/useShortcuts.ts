import { useEffect } from 'react';
import type { ContentToPageMessage, EditSession, FiberNodeInfo } from '../../types/editor';

interface UseShortcutsOptions {
  active: boolean;
  minimized: boolean;
  showCommandPalette: boolean;
  showExport: boolean;
  showTimeline: boolean;
  hasContextMenu: boolean;
  selectedNode: FiberNodeInfo | null;
  activeEdit: EditSession | null;
  postToBridge: (msg: ContentToPageMessage) => void;
  onToggleMinimized: () => void;
  onToggleCommandPalette: () => void;
  onCloseCommandPalette: () => void;
  onCloseContextMenu: () => void;
  onCloseExport: () => void;
  onCloseTimeline: () => void;
  onDeselect: () => void;
  onToggleExport: () => void;
  onToggleTimeline: () => void;
  onToggleLayers: () => void;
  onToggleWireframe: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onDeleteSelected: () => void;
  onMoveOffset: (x: number, y: number) => void;
  onSetTool: (tool: 'select' | 'text') => void;
  onToggleDevMode?: () => void;
  onToggleSketch?: () => void;
  onToast: (msg: string) => void;
}

export function useShortcuts(opts: UseShortcutsOptions): void {
  const {
    active,
    minimized,
    showCommandPalette,
    showExport,
    showTimeline,
    hasContextMenu,
    selectedNode,
    activeEdit,
    postToBridge,
    onToggleMinimized,
    onToggleCommandPalette,
    onCloseCommandPalette,
    onCloseContextMenu,
    onCloseExport,
    onCloseTimeline,
    onDeselect,
    onToggleExport,
    onToggleTimeline,
    onToggleLayers,
    onToggleWireframe,
    onUndo,
    onRedo,
    onDeleteSelected,
    onMoveOffset,
    onSetTool,
    onToggleDevMode,
    onToggleSketch,
    onToast,
  } = opts;

  useEffect(() => {
    if (!active) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        onToggleCommandPalette();
        return;
      }

      const target = e.composedPath()[0] as HTMLElement | undefined;
      const tag = target?.tagName?.toLowerCase();
      const isTyping = tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable;
      if (isTyping) return;

      if ((e.metaKey || e.ctrlKey) && e.key === '\\') {
        e.preventDefault();
        onToggleMinimized();
        return;
      }

      if (minimized) return;

      if (e.key === 'Escape') {
        if (showCommandPalette) onCloseCommandPalette();
        else if (hasContextMenu) onCloseContextMenu();
        else if (showExport) onCloseExport();
        else if (showTimeline) onCloseTimeline();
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
        if (e.shiftKey && e.key.toLowerCase() === 'd' && onToggleDevMode) {
          e.preventDefault();
          onToggleDevMode();
          return;
        }
        const lower = e.key.toLowerCase();
        if (lower === 'd' && !e.shiftKey && onToggleSketch) {
          e.preventDefault();
          onToggleSketch();
          return;
        }
        if (lower === 'm' && selectedNode) {
          e.preventDefault();
          onToggleTimeline();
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

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [
    active,
    minimized,
    showCommandPalette,
    showExport,
    showTimeline,
    hasContextMenu,
    selectedNode,
    activeEdit,
    postToBridge,
    onToggleMinimized,
    onToggleCommandPalette,
    onCloseCommandPalette,
    onCloseContextMenu,
    onCloseExport,
    onCloseTimeline,
    onDeselect,
    onToggleExport,
    onToggleTimeline,
    onToggleLayers,
    onToggleWireframe,
    onUndo,
    onRedo,
    onDeleteSelected,
    onMoveOffset,
    onSetTool,
    onToast,
  ]);
}
