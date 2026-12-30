import { useCallback, useState } from 'react';
import type { FiberNodeInfo } from '../../types/editor';
import type { ExportViewMode } from '../components/ExportModal';

export type FloatingSurfaceKey = 'context' | 'palette' | 'shortcuts' | 'export' | 'toolbar' | 'directPrompt' | 'none';

export interface StudioContextMenuState {
  x: number;
  y: number;
  node: FiberNodeInfo;
}

/**
 * Manages mutually exclusive floating overlays, context menus, and drawer modal triggers
 * inside StudioWorkspace so overlay visibility logic stays decoupled from canvas editing.
 */
export function useStudioDrawers() {
  const [showExport, setShowExport] = useState(false);
  const [exportInitialMode, setExportInitialMode] = useState<ExportViewMode>('prompt');
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [showShortcutSheet, setShowShortcutSheet] = useState(false);
  const [closeToolbarPopoverTrigger, setCloseToolbarPopoverTrigger] = useState(0);
  const [contextMenu, setContextMenu] = useState<StudioContextMenuState | null>(null);

  const closeOtherFloatingSurfaces = useCallback((keep: FloatingSurfaceKey) => {
    if (keep !== 'context') setContextMenu(null);
    if (keep !== 'palette') setShowCommandPalette(false);
    if (keep !== 'shortcuts') setShowShortcutSheet(false);
    if (keep !== 'export') setShowExport(false);
    if (keep !== 'toolbar') setCloseToolbarPopoverTrigger((t) => t + 1);
  }, []);

  const openExportModal = useCallback(
    (mode: ExportViewMode = 'prompt') => {
      closeOtherFloatingSurfaces('export');
      setExportInitialMode(mode);
      setShowExport(true);
    },
    [closeOtherFloatingSurfaces]
  );

  const closeExportModal = useCallback(() => {
    setShowExport(false);
  }, []);

  const toggleCommandPalette = useCallback(() => {
    setShowCommandPalette((prev) => {
      const next = !prev;
      if (next) closeOtherFloatingSurfaces('palette');
      return next;
    });
  }, [closeOtherFloatingSurfaces]);

  const toggleShortcutSheet = useCallback(() => {
    setShowShortcutSheet((prev) => {
      const next = !prev;
      if (next) closeOtherFloatingSurfaces('shortcuts');
      return next;
    });
  }, [closeOtherFloatingSurfaces]);

  return {
    showExport,
    setShowExport,
    exportInitialMode,
    setExportInitialMode,
    showCommandPalette,
    setShowCommandPalette,
    showShortcutSheet,
    setShowShortcutSheet,
    closeToolbarPopoverTrigger,
    contextMenu,
    setContextMenu,
    closeOtherFloatingSurfaces,
    openExportModal,
    closeExportModal,
    toggleCommandPalette,
    toggleShortcutSheet,
  };
}
