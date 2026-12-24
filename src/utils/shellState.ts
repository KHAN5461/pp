import type {
  ActiveSurface,
  BottomDrawerSlot,
  FiberNodeInfo,
  InspectorSubTab,
  MorphShellState,
  QuickActionKind,
  RightDrawerSlot,
  SystemSubTab,
} from '../types/editor';

export const DEFAULT_SHELL_STATE: MorphShellState = {
  rightDrawer: 'none',
  inspectorTab: 'design',
  systemTab: 'design-md',
  systemWideView: false,
  companionOpen: false,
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
    miniToolbarOpen: slot === 'bugbot' || slot === 'system' ? false : state.miniToolbarOpen,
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

export function setBottomDrawer(
  state: MorphShellState,
  drawer: BottomDrawerSlot
): MorphShellState {
  return { ...state, bottomDrawer: drawer };
}

export type DismissOutcome = 'palette' | 'bottom-drawer' | 'companion' | 'right-drawer' | 'deselect' | 'none';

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
  if (state.companionOpen) {
    return { next: { ...state, companionOpen: false }, dismissed: 'companion' };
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
    case 'audit':
    case 'ux':
      return 'page-audit';
  }
}

export function mapActionToSystemTab(action: QuickActionKind): SystemSubTab {
  switch (action) {
    case 'design-md':
    case 'theme-remix':
      return 'design-md';
    case 'assets':
      return 'assets';
    case 'page-audit':
      return 'audit';
    case 'ai-layout':
    case 'motion-flow':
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

export function appendScoreHistory(
  history: number[],
  nextScore: number,
  maxLen = 6
): number[] {
  const clamped = Math.max(0, Math.min(100, Math.round(nextScore)));
  const safeMax = Math.max(1, maxLen);
  return [...history, clamped].slice(-safeMax);
}

export interface BugBotBadgeState {
  text: string;
  color: string;
  title: string;
}

export function computeBugBotBadgeState(input: {
  openCount: number;
  criticalCount: number;
  score: number;
}): BugBotBadgeState {
  const openCount = Math.max(0, Math.floor(input.openCount));
  const criticalCount = Math.max(0, Math.floor(input.criticalCount));
  const score = Math.max(0, Math.min(100, Math.round(input.score)));

  if (criticalCount > 0) {
    return {
      text: openCount > 99 ? '99+' : String(openCount),
      color: '#E11D48',
      title: `Morph Bug Bot · Score ${score} (${criticalCount} critical, ${openCount} open)`,
    };
  }
  if (openCount > 0) {
    return {
      text: openCount > 99 ? '99+' : String(openCount),
      color: '#D97706',
      title: `Morph Bug Bot · Score ${score} (${openCount} open)`,
    };
  }
  return {
    text: '✓',
    color: '#059669',
    title: `Morph Bug Bot · Score ${score} (All clear)`,
  };
}

