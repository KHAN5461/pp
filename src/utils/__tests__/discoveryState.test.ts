import { describe, expect, it } from 'vitest';
import {
  ADAPTIVE_TIP_COPY,
  CHECKLIST_STORAGE_KEY,
  COMMAND_GROUP_ORDER,
  DEFAULT_CHECKLIST_STATE,
  FIRST_RUN_CHECKLIST_STEPS,
  SEEN_TIPS_STORAGE_KEY,
  SHORTCUT_MAP_COLUMNS,
  countChecklistCompleted,
  getDefaultInspectorSections,
  groupAndFilterCommands,
  isChecklistComplete,
  isInteractiveMenuTrigger,
  loadChecklistState,
  loadSeenTips,
  markTipSeen,
  saveChecklistState,
  selectAdaptiveMicroTip,
  type SearchableCommand,
} from '../discoveryState';
import { formatShortcut } from '../shortcuts';

function createMemoryStorage(): Pick<Storage, 'getItem' | 'setItem'> {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
  };
}

describe('adaptive micro-tips', () => {
  it('picks contextual tips and graduates cleanly using morph_seen_tips_v1', () => {
    const store = createMemoryStorage();
    expect(SEEN_TIPS_STORAGE_KEY).toBe('morph_seen_tips_v1');

    let seen = loadSeenTips(store);
    expect(seen).toEqual([]);

    const companionTip = selectAdaptiveMicroTip({
      hasSelectedContainer: true,
      hasEdits: true,
      colorSectionOpen: true,
      companionOpen: true,
      seenTips: seen,
    });
    expect(companionTip?.id).toBe('companion-mentions');

    seen = markTipSeen(seen, 'companion-mentions', store);
    expect(JSON.parse(store.getItem(SEEN_TIPS_STORAGE_KEY) ?? '[]')).toEqual([
      'companion-mentions',
    ]);
    const peekTip = selectAdaptiveMicroTip({
      hasSelectedContainer: true,
      hasEdits: true,
      colorSectionOpen: true,
      companionOpen: true,
      seenTips: seen,
    });
    expect(peekTip?.id).toBe('peek-compare');

    seen = markTipSeen(seen, 'peek-compare', store);
    const treeTip = selectAdaptiveMicroTip({
      hasSelectedContainer: true,
      hasEdits: true,
      colorSectionOpen: true,
      companionOpen: false,
      seenTips: seen,
    });
    expect(treeTip?.id).toBe('tree-nav');

    seen = markTipSeen(seen, 'tree-nav', store);
    const eyeTip = selectAdaptiveMicroTip({
      hasSelectedContainer: true,
      hasEdits: true,
      colorSectionOpen: true,
      companionOpen: false,
      seenTips: seen,
    });
    expect(eyeTip?.id).toBe('eyedropper');

    // Fallback default shortcuts tip before retiring completely
    seen = markTipSeen(seen, 'eyedropper', store);
    const defaultTip = selectAdaptiveMicroTip({
      hasSelectedContainer: false,
      hasEdits: false,
      colorSectionOpen: false,
      companionOpen: false,
      seenTips: seen,
    });
    expect(defaultTip?.id).toBe('shortcuts-default');
    expect(defaultTip?.text).toContain('Press ?');

    seen = markTipSeen(seen, 'shortcuts-default', store);
    expect(
      selectAdaptiveMicroTip({
        hasSelectedContainer: true,
        hasEdits: true,
        colorSectionOpen: true,
        companionOpen: true,
        seenTips: seen,
      })
    ).toBeNull();
  });

  it('ignores malformed storage entries safely', () => {
    const store = createMemoryStorage();
    store.setItem(SEEN_TIPS_STORAGE_KEY, 'not-json');
    expect(loadSeenTips(store)).toEqual([]);
    store.setItem(SEEN_TIPS_STORAGE_KEY, JSON.stringify(['eyedropper', 'unknown-tip', 'eyedropper']));
    expect(loadSeenTips(store)).toEqual(['eyedropper']);
  });

  it('persists first-edit reassurance and contextual nudge tip IDs', () => {
    const store = createMemoryStorage();
    expect(ADAPTIVE_TIP_COPY['first-edit-reassurance']).toBe(
      'Live preview only · Saved across reloads · Export or Connect IDE to apply to code'
    );
    expect(ADAPTIVE_TIP_COPY['action-mode-nudge']).toBe(
      'Need to open this menu? Press Shift+A for Action Mode'
    );
    expect(ADAPTIVE_TIP_COPY['inline-ai-recall-nudge']).toBe('Press ↑ to reuse last prompt…');

    let seen = loadSeenTips(store);
    seen = markTipSeen(seen, 'first-edit-reassurance', store);
    seen = markTipSeen(seen, 'action-mode-nudge', store);
    seen = markTipSeen(seen, 'inline-ai-recall-nudge', store);

    expect(loadSeenTips(store)).toEqual([
      'first-edit-reassurance',
      'action-mode-nudge',
      'inline-ai-recall-nudge',
    ]);
    expect(isInteractiveMenuTrigger(null)).toBe(false);
  });
});

describe('smart inspector section auto-expand', () => {
  it('opens exactly the 2 most relevant sections per element kind', () => {
    expect(getDefaultInspectorSections('text')).toEqual({
      typography: true,
      fill: true,
      frame: false,
      effects: false,
      layout: false,
    });
    expect(getDefaultInspectorSections('container')).toEqual({
      layout: true,
      frame: true,
      typography: false,
      fill: false,
      effects: false,
    });
    expect(getDefaultInspectorSections('image')).toEqual({
      frame: true,
      effects: true,
      layout: false,
      typography: false,
      fill: false,
    });
    expect(getDefaultInspectorSections('button')).toEqual({
      fill: true,
      frame: true,
      layout: false,
      typography: false,
      effects: false,
    });
  });
});

describe('first-run 3-step checklist', () => {
  it('persists step progress and detects full completion', () => {
    const store = createMemoryStorage();
    expect(FIRST_RUN_CHECKLIST_STEPS).toHaveLength(3);
    expect(loadChecklistState(store)).toEqual(DEFAULT_CHECKLIST_STATE);

    const step1 = saveChecklistState({ ...DEFAULT_CHECKLIST_STATE, tweakedStyle: true }, store);
    expect(countChecklistCompleted(step1)).toBe(1);
    expect(isChecklistComplete(step1)).toBe(false);

    const step2 = saveChecklistState({ ...step1, measuredOrMoved: true }, store);
    expect(countChecklistCompleted(step2)).toBe(2);
    expect(isChecklistComplete(step2)).toBe(false);

    const step3 = saveChecklistState({ ...step2, exportedPrompt: true }, store);
    expect(countChecklistCompleted(step3)).toBe(3);
    expect(isChecklistComplete(step3)).toBe(true);

    const persisted = loadChecklistState(store);
    expect(persisted).toEqual(step3);
    expect(JSON.parse(store.getItem(CHECKLIST_STORAGE_KEY) ?? '{}').exportedPrompt).toBe(true);
  });

  it('replaces the outdated move tip with the unified Shift+A hint', () => {
    const step = FIRST_RUN_CHECKLIST_STEPS.find((s) => s.key === 'measuredOrMoved');
    expect(step?.label).toBe('Hold Alt for redlines · Shift+A to interact with menus');
    expect(step?.label.toLowerCase()).not.toContain('press m');
  });
});

describe('command palette grouping and keyword search', () => {
  const sample: SearchableCommand[] = [
    {
      id: 'ungroup',
      label: 'Ungroup Wrapper Element',
      category: 'Selection',
      shortcut: '⇧⌘G',
      keywords: ['ungroup', 'unwrap', 'flex'],
    },
    {
      id: 'wireframe',
      label: 'Show Layout Outlines',
      category: 'Canvas & View',
      shortcut: 'G',
      keywords: ['wireframe', 'outlines', 'grid'],
    },
    {
      id: 'eyedropper',
      label: 'Sample Color with EyeDropper',
      category: 'Selection',
      shortcut: 'I',
      keywords: ['color', 'pipette', 'hex'],
    },
    {
      id: 'companion',
      label: 'Ask Morph AI',
      category: 'AI & Lens',
      shortcut: '/',
      keywords: ['ai', 'ask', 'companion', 'review', 'diff'],
    },
    {
      id: 'export',
      label: 'Export Prompt, Diff & MCP',
      category: 'Export & Workspace',
      shortcut: '⌘E',
      keywords: ['export', 'prompt', 'diff', 'mcp'],
    },
  ];

  it('orders groups into the 4 plain-English intent sections', () => {
    const { groups } = groupAndFilterCommands(sample, '');
    expect(groups.map((g) => g.name)).toEqual([...COMMAND_GROUP_ORDER]);
  });

  it('matches wireframe, color, ungroup, and export keywords', () => {
    expect(groupAndFilterCommands(sample, 'wireframe').flat.map((c) => c.id)).toContain('wireframe');
    expect(groupAndFilterCommands(sample, 'color').flat.map((c) => c.id)).toContain('eyedropper');
    expect(groupAndFilterCommands(sample, 'ungroup').flat.map((c) => c.id)).toContain('ungroup');
    expect(groupAndFilterCommands(sample, 'mcp').flat.map((c) => c.id)).toContain('export');
  });

  it('organizes shortcut sheet into the exact 3 columns', () => {
    expect(SHORTCUT_MAP_COLUMNS.map((c) => c.title)).toEqual([
      'Canvas & Tree',
      'Styling & Peek',
      'AI, Lens & Export',
    ]);
    const canvasKeys = SHORTCUT_MAP_COLUMNS[0].rows.map((r) => r.keys);
    expect(canvasKeys).toEqual(['V', 'M', 'C', 'Enter', 'Shift+Enter', 'Tab', 'Alt+Hover', 'Shift+A']);
    const styleKeys = SHORTCUT_MAP_COLUMNS[1].rows.map((r) => r.keys);
    expect(styleKeys).toEqual(['I', 'Shift+I', 'Space', '\\', formatShortcut('Mod+Z'), 'Del']);
    const aiKeys = SHORTCUT_MAP_COLUMNS[2].rows.map((r) => r.keys);
    expect(aiKeys).toEqual([
      '/',
      '@review',
      '@diff',
      formatShortcut('Alt+L'),
      formatShortcut('Mod+K'),
      formatShortcut('Mod+E'),
    ]);
  });
});
