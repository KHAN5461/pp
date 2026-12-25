import type {
  ActiveSurface,
  BottomDrawerSlot,
  FiberNodeInfo,
  InspectorSubTab,
  LeftDrawerSlot,
  MorphShellState,
  QuickActionKind,
  RightDrawerSlot,
  SystemSubTab,
} from '../types/editor';

export const DEFAULT_SHELL_STATE: MorphShellState = {
  rightDrawer: 'none',
  leftDrawer: 'none',
  inspectorTab: 'design',
  systemTab: 'design-md',
  systemWideView: false,
  miniToolbarOpen: false,
  peekMode: false,
  commandPaletteOpen: false,
  bottomDrawer: 'none',
};

export function openRightDrawer(
  state: MorphShellState,
  slot: RightDrawerSlot,
  opts?: { inspectorTab?: InspectorSubTab; systemTab?: SystemSubTab; systemWideView?: boolean }
): MorphShellState {
  return {
    ...state,
    rightDrawer: slot,
    inspectorTab: opts?.inspectorTab ?? state.inspectorTab,
    systemTab: opts?.systemTab ?? state.systemTab,
    systemWideView: opts?.systemWideView ?? (slot === 'system' ? state.systemWideView : false),
    miniToolbarOpen: slot === 'system' ? false : state.miniToolbarOpen,
  };
}

export function toggleRightDrawer(
  state: MorphShellState,
  slot: Exclude<RightDrawerSlot, 'none'>
): MorphShellState {
  if (state.rightDrawer === slot) {
    return { ...state, rightDrawer: 'none', systemWideView: false };
  }
  return openRightDrawer(state, slot);
}

export function selectCanvasElement(state: MorphShellState): MorphShellState {
  return {
    ...state,
    miniToolbarOpen: true,
    // Keep rightDrawer closed unless user already had Inspector open
    rightDrawer: state.rightDrawer === 'inspector' ? 'inspector' : state.rightDrawer,
  };
}

export function openInspectorForNode(
  state: MorphShellState,
  tab: InspectorSubTab = 'design'
): MorphShellState {
  return {
    ...state,
    rightDrawer: 'inspector',
    inspectorTab: tab,
    miniToolbarOpen: false,
  };
}

export function openLeftDrawer(
  state: MorphShellState,
  slot: LeftDrawerSlot
): MorphShellState {
  return { ...state, leftDrawer: slot };
}

export function toggleLeftDrawer(
  state: MorphShellState,
  slot: Exclude<LeftDrawerSlot, 'none'>
): MorphShellState {
  return {
    ...state,
    leftDrawer: state.leftDrawer === slot ? 'none' : slot,
  };
}

export function setBottomDrawer(
  state: MorphShellState,
  drawer: BottomDrawerSlot
): MorphShellState {
  return { ...state, bottomDrawer: drawer };
}

export type DismissOutcome =
  | 'palette'
  | 'bottom-drawer'
  | 'left-drawer'
  | 'right-drawer'
  | 'deselect'
  | 'none';

export function dismissTopLayer(
  state: MorphShellState,
  hasSelectedNode: boolean
): { next: MorphShellState; dismissed: DismissOutcome } {
  if (state.commandPaletteOpen) {
    return { next: { ...state, commandPaletteOpen: false }, dismissed: 'palette' };
  }
  if (state.bottomDrawer !== 'none') {
    return { next: { ...state, bottomDrawer: 'none' }, dismissed: 'bottom-drawer' };
  }
  if (state.leftDrawer !== 'none') {
    return { next: { ...state, leftDrawer: 'none' }, dismissed: 'left-drawer' };
  }
  if (state.rightDrawer !== 'none') {
    return { next: { ...state, rightDrawer: 'none', systemWideView: false }, dismissed: 'right-drawer' };
  }
  if (state.miniToolbarOpen || hasSelectedNode) {
    return { next: { ...state, miniToolbarOpen: false }, dismissed: 'deselect' };
  }
  return { next: state, dismissed: 'none' };
}

export function cycleViewportMode(
  current: 'full' | 'tablet' | 'mobile'
): 'full' | 'tablet' | 'mobile' {
  if (current === 'full') return 'tablet';
  if (current === 'tablet') return 'mobile';
  return 'full';
}

export function mapSystemTabToAction(tab: SystemSubTab): QuickActionKind {
  switch (tab) {
    case 'design-md':
      return 'design-md';
    case 'assets':
      return 'assets';
    case 'theme':
      return 'theme-remix';
    case 'audit':
    case 'ux':
      return 'page-audit';
  }
}

export function mapActionToSystemTab(action: QuickActionKind): SystemSubTab {
  switch (action) {
    case 'design-md':
      return 'design-md';
    case 'assets':
      return 'assets';
    case 'theme-remix':
      return 'theme';
    case 'page-audit':
      return 'audit';
    case 'grab-component':
      return 'ux';
  }
}

const NON_TEXT_TAGS = new Set([
  'img',
  'svg',
  'path',
  'circle',
  'rect',
  'line',
  'polygon',
  'polyline',
  'video',
  'audio',
  'canvas',
  'iframe',
  'hr',
  'br',
]);

export function shouldShowTypography(node: FiberNodeInfo | null): boolean {
  if (!node) return false;
  const tag = node.fallbackSelector.trim().split(/[.#[:\s>+~]/)[0]?.toLowerCase() ?? '';
  if (NON_TEXT_TAGS.has(tag)) return false;
  if (node.textContent !== null && node.textContent.trim().length > 0) return true;
  if (['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'a', 'button', 'label', 'li', 'input', 'textarea'].includes(tag)) {
    return true;
  }
  return false;
}

export function isFlexOrGridContainer(node: FiberNodeInfo | null): boolean {
  if (!node) return false;
  const d = node.computedBox.display.toLowerCase();
  return d.includes('flex') || d.includes('grid');
}

export function hasActiveBoxEffect(boxShadow: string | undefined, opacity: string | undefined): boolean {
  const shadow = (boxShadow ?? '').trim().toLowerCase();
  const op = parseFloat((opacity ?? '1').trim());
  const hasShadow = shadow !== '' && shadow !== 'none';
  const hasOpacity = Number.isFinite(op) && op < 0.999;
  return hasShadow || hasOpacity;
}

export function toggleSurface(
  current: ActiveSurface,
  target: Exclude<ActiveSurface, 'none'>
): ActiveSurface {
  return current === target ? 'none' : target;
}

export function openSurface(target: ActiveSurface): ActiveSurface {
  return target;
}

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const FLOATING_PANEL_MIN_WIDTH = 264;
export const FLOATING_PANEL_MIN_HEIGHT = 280;
export const FLOATING_PANEL_MARGIN = 12;

export function clampFloatingBounds(
  bounds: WindowBounds,
  viewportWidth: number,
  viewportHeight: number
): WindowBounds {
  const safeVw = Math.max(FLOATING_PANEL_MIN_WIDTH + FLOATING_PANEL_MARGIN * 2, viewportWidth);
  const safeVh = Math.max(FLOATING_PANEL_MIN_HEIGHT + FLOATING_PANEL_MARGIN * 2, viewportHeight);

  const maxW = Math.max(FLOATING_PANEL_MIN_WIDTH, safeVw - FLOATING_PANEL_MARGIN * 2);
  const maxH = Math.max(FLOATING_PANEL_MIN_HEIGHT, safeVh - FLOATING_PANEL_MARGIN * 2);

  const width = Math.round(Math.max(FLOATING_PANEL_MIN_WIDTH, Math.min(bounds.width, maxW)));
  const height = Math.round(Math.max(FLOATING_PANEL_MIN_HEIGHT, Math.min(bounds.height, maxH)));

  const maxX = Math.max(FLOATING_PANEL_MARGIN, safeVw - width - FLOATING_PANEL_MARGIN);
  const maxY = Math.max(FLOATING_PANEL_MARGIN, safeVh - height - FLOATING_PANEL_MARGIN);

  const x = Math.round(Math.max(FLOATING_PANEL_MARGIN, Math.min(bounds.x, maxX)));
  const y = Math.round(Math.max(FLOATING_PANEL_MARGIN, Math.min(bounds.y, maxY)));

  return { x, y, width, height };
}
