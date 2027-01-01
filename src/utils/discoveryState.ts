import type { QuickElementKind } from './quickStyle';
import { formatShortcut } from './shortcuts';

export type AdaptiveTipId =
  | 'tree-nav'
  | 'peek-compare'
  | 'eyedropper'
  | 'companion-mentions'
  | 'shortcuts-default'
  | 'first-edit-reassurance'
  | 'action-mode-nudge'
  | 'inline-ai-recall-nudge';

export interface AdaptiveTip {
  id: AdaptiveTipId;
  text: string;
}

export interface AdaptiveTipContext {
  hasSelectedContainer: boolean;
  hasEdits: boolean;
  colorSectionOpen: boolean;
  companionOpen: boolean;
  seenTips: readonly AdaptiveTipId[];
}

export const SEEN_TIPS_STORAGE_KEY = 'morph_seen_tips_v1';
export const CHECKLIST_STORAGE_KEY = 'morph_first_run_checklist_v1';

const ALL_TIP_IDS: ReadonlySet<string> = new Set<AdaptiveTipId>([
  'tree-nav',
  'peek-compare',
  'eyedropper',
  'companion-mentions',
  'shortcuts-default',
  'first-edit-reassurance',
  'action-mode-nudge',
  'inline-ai-recall-nudge',
]);

export const ADAPTIVE_TIP_COPY: Record<AdaptiveTipId, string> = {
  'tree-nav': 'Enter dives in · Shift+Enter climbs up · Hold Alt for spacing',
  'peek-compare': 'Hold \\ to compare original CSS · Space peeks clean app',
  eyedropper: 'Press I to sample any pixel with EyeDropper',
  'companion-mentions': 'Try @review or @diff — or paste a screenshot to restyle',
  'shortcuts-default': `Press ? for all shortcuts · ${formatShortcut('Mod+K')} for commands`,
  'first-edit-reassurance': 'Live preview only · Saved across reloads · Export or Connect IDE to apply to code',
  'action-mode-nudge': 'Need to open this menu? Press Shift+A for Action Mode',
  'inline-ai-recall-nudge': 'Press ↑ to reuse last prompt…',
};

/**
 * Returns true when the clicked target is an interactive menu/dropdown/tab trigger
 * that users commonly try to open directly inside Design Mode.
 */
export function isInteractiveMenuTrigger(target: EventTarget | null): boolean {
  if (!target || typeof Element === 'undefined') return false;
  const el = target instanceof Element ? target : null;
  if (!el) return false;
  return Boolean(
    el.closest('[role="tab"], [role="combobox"], [aria-haspopup], select, summary')
  );
}

function getSafeStorage(storage?: Pick<Storage, 'getItem' | 'setItem'> | null): Pick<Storage, 'getItem' | 'setItem'> | null {
  if (storage !== undefined) return storage;
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadSeenTips(storage?: Pick<Storage, 'getItem' | 'setItem'> | null): AdaptiveTipId[] {
  const store = getSafeStorage(storage);
  if (!store) return [];
  try {
    const raw = store.getItem(SEEN_TIPS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(new Set(parsed.filter((v): v is AdaptiveTipId => typeof v === 'string' && ALL_TIP_IDS.has(v))));
  } catch {
    return [];
  }
}

export function saveSeenTips(
  tips: readonly AdaptiveTipId[],
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): AdaptiveTipId[] {
  const unique = Array.from(new Set(tips));
  const store = getSafeStorage(storage);
  if (store) {
    try {
      store.setItem(SEEN_TIPS_STORAGE_KEY, JSON.stringify(unique));
    } catch {
      // Ignore quota / privacy mode failures
    }
  }
  return unique;
}

export function markTipSeen(
  current: readonly AdaptiveTipId[],
  tipId: AdaptiveTipId,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): AdaptiveTipId[] {
  if (current.includes(tipId)) return Array.from(current);
  return saveSeenTips([...current, tipId], storage);
}

/**
 * Picks a single quiet, context-relevant micro-tip for the InspectorDock footer.
 * Automatically retires tips once used (or dismissed) and graduates to the next relevant one.
 */
export function selectAdaptiveMicroTip(ctx: AdaptiveTipContext): AdaptiveTip | null {
  const seen = new Set(ctx.seenTips);

  if (ctx.companionOpen && !seen.has('companion-mentions')) {
    return { id: 'companion-mentions', text: ADAPTIVE_TIP_COPY['companion-mentions'] };
  }
  if (ctx.hasEdits && !seen.has('peek-compare')) {
    return { id: 'peek-compare', text: ADAPTIVE_TIP_COPY['peek-compare'] };
  }
  if (ctx.hasSelectedContainer && !seen.has('tree-nav')) {
    return { id: 'tree-nav', text: ADAPTIVE_TIP_COPY['tree-nav'] };
  }
  if (ctx.colorSectionOpen && !seen.has('eyedropper')) {
    return { id: 'eyedropper', text: ADAPTIVE_TIP_COPY['eyedropper'] };
  }
  if (!seen.has('shortcuts-default')) {
    return { id: 'shortcuts-default', text: ADAPTIVE_TIP_COPY['shortcuts-default'] };
  }
  return null;
}

export interface InspectorSectionOpenState {
  frame: boolean;
  fill: boolean;
  effects: boolean;
  typography: boolean;
  layout: boolean;
}

/**
 * Smart section auto-expand based on element kind.
 * Opens exactly the 2 most relevant sections for the selected node so Inspector stays calm.
 */
export function getDefaultInspectorSections(kind: QuickElementKind): InspectorSectionOpenState {
  switch (kind) {
    case 'text':
      return { typography: true, fill: true, frame: false, effects: false, layout: false };
    case 'container':
      return { layout: true, frame: true, typography: false, fill: false, effects: false };
    case 'image':
      return { frame: true, effects: true, layout: false, typography: false, fill: false };
    case 'button':
    default:
      return { fill: true, frame: true, layout: false, typography: false, effects: false };
  }
}

export interface FirstRunChecklistState {
  tweakedStyle: boolean;
  measuredOrMoved: boolean;
  exportedPrompt: boolean;
  dismissed: boolean;
}

export type FirstRunChecklistKey = 'tweakedStyle' | 'measuredOrMoved' | 'exportedPrompt';

export interface FirstRunChecklistStep {
  key: FirstRunChecklistKey;
  label: string;
}

export const FIRST_RUN_CHECKLIST_STEPS: readonly FirstRunChecklistStep[] = [
  { key: 'tweakedStyle', label: 'Click any element & tweak a style' },
  { key: 'measuredOrMoved', label: 'Hold Alt for redlines · Shift+A to interact with menus' },
  { key: 'exportedPrompt', label: 'Click Copy Prompt to copy an AI prompt' },
];

export const DEFAULT_CHECKLIST_STATE: FirstRunChecklistState = {
  tweakedStyle: false,
  measuredOrMoved: false,
  exportedPrompt: false,
  dismissed: false,
};

export function loadChecklistState(
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): FirstRunChecklistState {
  const store = getSafeStorage(storage);
  if (!store) return { ...DEFAULT_CHECKLIST_STATE };
  try {
    const raw = store.getItem(CHECKLIST_STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CHECKLIST_STATE };
    const parsed = JSON.parse(raw) as Partial<FirstRunChecklistState>;
    return {
      tweakedStyle: Boolean(parsed.tweakedStyle),
      measuredOrMoved: Boolean(parsed.measuredOrMoved),
      exportedPrompt: Boolean(parsed.exportedPrompt),
      dismissed: Boolean(parsed.dismissed),
    };
  } catch {
    return { ...DEFAULT_CHECKLIST_STATE };
  }
}

export function saveChecklistState(
  state: FirstRunChecklistState,
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null
): FirstRunChecklistState {
  const store = getSafeStorage(storage);
  if (store) {
    try {
      store.setItem(CHECKLIST_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore quota / privacy mode failures
    }
  }
  return state;
}

export function isChecklistComplete(state: FirstRunChecklistState): boolean {
  return state.tweakedStyle && state.measuredOrMoved && state.exportedPrompt;
}

export function countChecklistCompleted(state: FirstRunChecklistState): number {
  return (
    (state.tweakedStyle ? 1 : 0) +
    (state.measuredOrMoved ? 1 : 0) +
    (state.exportedPrompt ? 1 : 0)
  );
}

export const COMMAND_GROUP_ORDER = [
  'Selection',
  'AI & Lens',
  'Canvas & View',
  'Export & Workspace',
] as const;

export type CommandGroupName = (typeof COMMAND_GROUP_ORDER)[number];

export interface SearchableCommand {
  id: string;
  label: string;
  category: string;
  description?: string;
  shortcut?: string;
  keywords?: readonly string[];
}

export interface CommandGroup<T extends SearchableCommand> {
  name: string;
  items: T[];
}

export function matchesCommandQuery(item: SearchableCommand, rawQuery: string): boolean {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return true;
  const tokens = q.split(/\s+/).filter(Boolean);
  // Filter strictly against title/label, description, shortcut, and keywords — NOT group header category.
  const haystack = [
    item.label,
    item.description ?? '',
    item.shortcut ?? '',
    ...(item.keywords ?? []),
  ]
    .join(' ')
    .toLowerCase();
  return tokens.every((tok) => haystack.includes(tok));
}

export function groupAndFilterCommands<T extends SearchableCommand>(
  items: readonly T[],
  query: string,
  groupOrder: readonly string[] = COMMAND_GROUP_ORDER
): { groups: CommandGroup<T>[]; flat: T[] } {
  const matched = items.filter((item) => matchesCommandQuery(item, query));
  const buckets = new Map<string, T[]>();

  for (const name of groupOrder) {
    buckets.set(name, []);
  }
  for (const item of matched) {
    const existing = buckets.get(item.category);
    if (existing) {
      existing.push(item);
    } else {
      buckets.set(item.category, [item]);
    }
  }

  const groups: CommandGroup<T>[] = [];
  const flat: T[] = [];
  for (const [name, list] of buckets.entries()) {
    if (list.length === 0) continue;
    groups.push({ name, items: list });
    flat.push(...list);
  }
  return { groups, flat };
}

export type ShortcutActionKey =
  | 'select-tool'
  | 'move-tool'
  | 'comment-tool'
  | 'layers'
  | 'ungroup'
  | 'group-flex'
  | 'duplicate'
  | 'delete'
  | 'undo'
  | 'redo'
  | 'eyedropper'
  | 'eyedropper-color'
  | 'pseudo-hover'
  | 'pseudo-focus'
  | 'override-peek'
  | 'space-peek'
  | 'wireframe'
  | 'viewport-mobile'
  | 'viewport-tablet'
  | 'companion'
  | 'system'
  | 'theme-remix'
  | 'export'
  | 'export-pr-card'
  | 'command-palette'
  | 'dev-mode';

export interface ShortcutMapRow {
  id: string;
  label: string;
  keys: string;
  hint?: string;
  action?: ShortcutActionKey;
}

export interface ShortcutMapColumn {
  title: 'Canvas & Tree' | 'Styling & Peek' | 'AI, Lens & Export';
  rows: readonly ShortcutMapRow[];
}

export const SHORTCUT_MAP_COLUMNS: readonly ShortcutMapColumn[] = [
  {
    title: 'Canvas & Tree',
    rows: [
      { id: 'select', label: 'Select tool', keys: 'V', action: 'select-tool' },
      { id: 'move', label: 'Move & drag tool', keys: 'M', action: 'move-tool' },
      { id: 'comment', label: 'Pin comment', keys: 'C', action: 'comment-tool' },
      { id: 'dive-in', label: 'Dive into child', keys: 'Enter', hint: 'Select a container on canvas, then press Enter' },
      { id: 'climb-up', label: 'Climb to parent', keys: 'Shift+Enter', hint: 'Select a nested element, then press Shift+Enter' },
      { id: 'siblings', label: 'Cycle siblings', keys: 'Tab', hint: 'Press Tab / Shift+Tab with a node selected' },
      { id: 'redlines', label: 'Measure spacing', keys: 'Alt+Hover', hint: 'Hold Alt while hovering another element' },
      { id: 'group', label: 'Group in Flex', keys: 'Shift+A', action: 'group-flex' },
    ],
  },
  {
    title: 'Styling & Peek',
    rows: [
      { id: 'eyedropper', label: 'Sample Fill color', keys: 'I', action: 'eyedropper' },
      { id: 'eyedropper-text', label: 'Sample Text color', keys: 'Shift+I', action: 'eyedropper-color' },
      { id: 'peek-space', label: 'Peek clean app', keys: 'Space', action: 'space-peek' },
      { id: 'peek-override', label: 'Compare original CSS', keys: '\\', action: 'override-peek' },
      { id: 'undo', label: 'Undo edit', keys: formatShortcut('Mod+Z'), action: 'undo' },
      { id: 'delete', label: 'Hide / delete element', keys: 'Del', action: 'delete' },
    ],
  },
  {
    title: 'AI, Lens & Export',
    rows: [
      { id: 'companion', label: 'Ask Morph Companion', keys: '/', action: 'companion' },
      { id: 'mention-review', label: 'UX / a11y critique', keys: '@review', hint: 'Type @review inside Ask Morph' },
      { id: 'mention-diff', label: 'Screenshot diff overlay', keys: '@diff', hint: 'Type @diff or paste a screenshot in Ask Morph' },
      { id: 'lens', label: 'Morph Lens scan', keys: formatShortcut('Alt+L'), action: 'system' },
      { id: 'palette', label: 'Command Palette', keys: formatShortcut('Mod+K'), action: 'command-palette' },
      { id: 'export', label: 'Export prompt / diff', keys: formatShortcut('Mod+E'), action: 'export' },
    ],
  },
];
