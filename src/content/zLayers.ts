/**
 * Unified, non-overlapping z-index ladder for Morph's Shadow DOM surfaces.
 * Applied via inline `style={{ zIndex: Z_LAYERS.* }}` so Tailwind purging
 * cannot strip arbitrary numeric z-index classes inside the Shadow DOM root.
 */
export const Z_LAYERS = {
  /** CanvasOverlay, selection boxes, redlines, gap & radius handles */
  CANVAS_OVERLAY: 2147483640,
  /** AgentCanvasWidgets, VisualScanOverlay backdrop */
  AGENT_WIDGETS: 2147483641,
  /** SelectionMiniToolbar floating near the active selection */
  MINI_TOOLBAR: 2147483642,
  /** Top Pill, StitchToolRail, LayersDrawer, StitchCompanion, EdgeLauncher, docked panels */
  DOCKED_CHROME: 2147483643,
  /** MorphWindowFrame when detached in floating mode */
  FLOATING_WINDOW: 2147483644,
  /** MorphWindowFrame when focused via pointerdown */
  FLOATING_WINDOW_FOCUSED: 2147483645,
  /** ContextMenu, CommandPalette, ExportModal, Lens Action Card, Toasts, ErrorBoundary */
  OVERLAY_MENUS: 2147483647,
} as const;

export type ZLayerKey = keyof typeof Z_LAYERS;
