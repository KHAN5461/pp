import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  filterTimelineItems,
  type ChangesFilter,
  type TimelineItemKind,
} from '../../content/components/panels/design/EditsQueueSection';

const ROOT = resolve(process.cwd());

function readSrc(relPath: string): string {
  return readFileSync(resolve(ROOT, relPath), 'utf8');
}

const M4B_FILES = [
  'src/content/components/StudioWorkspace.tsx',
  'src/content/components/StitchToolRail.tsx',
  'src/content/components/StitchCompanion.tsx',
  'src/content/components/InspectorDock.tsx',
  'src/content/components/SelectionMiniToolbar.tsx',
  'src/content/components/CommandPalette.tsx',
  'src/content/components/ExportModal.tsx',
  'src/content/components/ShortcutsModal.tsx',
  'src/content/components/ContextMenu.tsx',
  'src/content/components/EdgeLauncher.tsx',
  'src/content/components/companion/AgentActivity.tsx',
  'src/content/components/companion/ApprovalDeck.tsx',
  'src/content/components/companion/PromptComposer.tsx',
  'src/content/components/companion/StreamingResponse.tsx',
  'src/content/components/companion/ThinkingShimmer.tsx',
  'src/content/components/companion/TodoChecklist.tsx',
  'src/content/components/panels/design/AutoLayoutSection.tsx',
  'src/content/components/panels/design/EditsQueueSection.tsx',
  'src/content/components/panels/design/EffectsSection.tsx',
  'src/content/components/panels/design/FillStrokeSection.tsx',
  'src/content/components/panels/design/FrameSection.tsx',
  'src/content/components/panels/design/TailwindTokenBar.tsx',
  'src/content/components/panels/design/TypographySection.tsx',
] as const;

describe('M4b: Studio Workspace, Tool Rail, Companion, Inspector, Modals, Menus & Morph Choreography', () => {
  it('filterTimelineItems() matches singular plan/note kinds and search queries accurately', () => {
    const items: Array<{ id: string; kind: TimelineItemKind; searchText: string }> = [
      { id: 'l1', kind: 'live', searchText: 'hero button background blue' },
      { id: 'p1', kind: 'plan', searchText: 'extract card component plan' },
      { id: 'n1', kind: 'note', searchText: 'tighten headline spacing note' },
      { id: 'n2', kind: 'note', searchText: 'update footer contrast' },
    ];

    expect(filterTimelineItems(items, 'all', '').map((i) => i.id)).toEqual(['l1', 'p1', 'n1', 'n2']);
    expect(filterTimelineItems(items, 'live', '').map((i) => i.id)).toEqual(['l1']);
    expect(filterTimelineItems(items, 'plan', '').map((i) => i.id)).toEqual(['p1']);
    expect(filterTimelineItems(items, 'note', '').map((i) => i.id)).toEqual(['n1', 'n2']);
    expect(filterTimelineItems(items, 'note', '  CONTRAST ').map((i) => i.id)).toEqual(['n2']);
    expect(filterTimelineItems(items, 'plan', 'nonexistent')).toEqual([]);
    expect(filterTimelineItems([], 'all', '')).toEqual([]);
    expect(
      filterTimelineItems(
        [
          { id: 'u1', kind: 'note', searchText: 'add ARIA LABEL' },
          { id: 'u2', kind: 'note', searchText: undefined },
        ],
        'note',
        'ARIA'
      ).map((i) => i.id)
    ).toEqual(['u1']);

    const editsQueueSrc = readSrc('src/content/components/panels/design/EditsQueueSection.tsx');
    const validFilterIds: ChangesFilter[] = ['all', 'live', 'plan', 'note'];
    for (const id of validFilterIds) {
      expect(editsQueueSrc).toContain(`id: '${id}'`);
    }
    expect(editsQueueSrc).not.toContain("id: 'plans'");
    expect(editsQueueSrc).not.toContain("id: 'notes'");
    expect(editsQueueSrc).toContain('morph-segmented-indicator');
  });

  it('replaces all undefined text-on-primary-container tokens with text-primary-on-container', () => {
    for (const file of M4B_FILES) {
      expect(readSrc(file), `broken token found in ${file}`).not.toContain('text-on-primary-container');
    }
    expect(readSrc('src/content/components/CommandPalette.tsx')).toContain('text-primary-on-container');
    expect(readSrc('src/content/components/SelectionMiniToolbar.tsx')).toContain('text-primary-on-container');
    expect(readSrc('src/content/components/ExportModal.tsx')).toContain('text-primary-on-container');
  });

  it('adds guarded onBlur preview cleanup and inert collapse to ApprovalDeck', () => {
    const src = readSrc('src/content/components/companion/ApprovalDeck.tsx');
    expect(src).toContain('onBlur={(e) => {');
    expect(src).toContain('e.currentTarget.contains(e.relatedTarget as Node | null)');
    expect(src).toContain('endHoverPreview();');
    expect(src).toContain('morph-collapse');
    expect(src).toContain("inert: ''");
  });

  it('hardens ContextMenu ARIA roles, keyboard navigation, Escape restore, and glass class', () => {
    const src = readSrc('src/content/components/ContextMenu.tsx');
    expect(src).toContain('role="menu"');
    const roleMatches = src.match(/role="menuitem"/g) ?? [];
    expect(roleMatches.length).toBeGreaterThanOrEqual(4);
    expect(src).toContain("e.key === 'ArrowDown'");
    expect(src).toContain("e.key === 'ArrowUp'");
    expect(src).toContain("e.key === 'Home'");
    expect(src).toContain("e.key === 'End'");
    expect(src).toContain("e.key === 'Escape'");
    expect(src).toContain('previouslyFocused.focus?.');
    expect(src).toContain('morph-surface morph-popover-enter');
    expect(src).not.toContain('backdropFilter');
    // Dead props removed
    expect(src).not.toContain('onSelectParent');
    expect(src).not.toContain('onStealVibe');
    expect(src).not.toContain('onDeleteElement');
    expect(src).not.toContain('stackedLayers');
  });

  it('aligns EdgeLauncher shortcut label and consolidates frosted glass class', () => {
    const src = readSrc('src/content/components/EdgeLauncher.tsx');
    expect(src).toContain("formatShortcut('Mod+\\\\')");
    expect(src).toContain('Alt+M');
    expect(src).toContain('morph-pill-surface');
    expect(src).not.toContain('backdropFilter');
  });

  it('wires Shadow-DOM-safe useDialogFocusTrap into CommandPalette, ExportModal, and ShortcutsModal without duplicate Escape listeners', () => {
    const modalFiles = [
      'src/content/components/CommandPalette.tsx',
      'src/content/components/ExportModal.tsx',
      'src/content/components/ShortcutsModal.tsx',
    ];
    for (const file of modalFiles) {
      const src = readSrc(file);
      expect(src, `${file} missing useDialogFocusTrap`).toContain('useDialogFocusTrap(');
      expect(src, `${file} should not duplicate Escape handler`).not.toContain("e.key === 'Escape'");
    }

    const exportSrc = readSrc('src/content/components/ExportModal.tsx');
    expect(exportSrc).toContain('morph-segmented-indicator');
    expect(exportSrc).toContain('morph-surface morph-popover-enter');
    expect(exportSrc).not.toContain('backdropFilter');
    expect(exportSrc).toContain('var(--morph-emerald-btn)');
    expect(exportSrc).toContain('var(--morph-emerald-btn-hover)');
  });

  it('hardens StudioWorkspace: removes dead code, double upsert, innerText reflow, surfaces fallbackReason, and clears notification rail', () => {
    const src = readSrc('src/content/components/StudioWorkspace.tsx');
    expect(src).not.toContain('{false &&');
    expect(src).not.toContain('innerText');
    expect(src).not.toContain('const [savedVibe');
    expect(src).not.toContain('const [stackedLayers');
    expect(src).not.toContain('const handleZOrder');
    expect(src).toContain('commitEdits(() => nextEditsSnapshot);');
    expect(src).toContain('window.setTimeout(finish, 100)');
    expect(src).toContain('import type { AiResultSource }');
    expect(src).toContain('fallbackReason = variantRes.fallbackReason;');
    expect(src).toContain('fallbackReason = byokFixes.fallbackReason;');
    expect(src).toContain('fallbackReason = copyRes.fallbackReason;');
    expect(src).toContain('if (variantRes.fallbackReason) {');
    expect(src).toContain('if (fallbackReason && aiProvider !== \'none\') {');
    expect(src).toContain('Local fallback used: ${fallbackReason}');
    expect(src).toContain('data-morph-hud="hmr-prompt"');
    expect(src).toContain("showCloseConfirm ? 'top-32' : 'top-16'");
    expect(src).toContain('useDialogFocusTrap(closeConfirmRef, showCloseConfirm');
    expect(src).toContain('}).catch(() => {');
  });

  it('morphs StitchToolRail smoothly across all 5 modes inside one .morph-pill-surface shell', () => {
    const src = readSrc('src/content/components/StitchToolRail.tsx');
    expect(src).toContain("type RailMode = 'primary' | 'agentRun' | 'agentSummary' | 'review' | 'multiSelect'");
    expect(src).toContain('data-morph-rail-mode={modeKey}');
    expect(src).toContain('usePrefersReducedMotion()');
    expect(src).toContain('el.animate(');
    expect(src).toContain('animRef.current?.cancel()');
    expect(src).toContain('morph-pill-surface');
    expect(src).toContain('morph-tool-pill-spring');
    expect(src).not.toContain('backdropFilter');
    expect(src).toContain('var(--morph-emerald-btn)');
    expect(src).toContain('var(--morph-emerald-btn-hover)');
    expect(src).not.toContain('bg-white/20');
    expect(src).toContain('bg-black/20');
    expect(src).toContain('var(--morph-pill-active-fg)');
    expect(src).not.toContain('bg-[#2563EB]/15 text-[var(--morph-primary-fg)]');

    const tailwindBarSrc = readSrc('src/content/components/panels/design/TailwindTokenBar.tsx');
    expect(tailwindBarSrc).toContain('var(--morph-pill-active-fg)');
    expect(tailwindBarSrc).not.toContain('bg-[#2563EB]/15 text-[var(--morph-primary-fg)]');

    const inspectorSrc = readSrc('src/content/components/InspectorDock.tsx');
    expect(inspectorSrc).not.toContain('bg-[#2563EB]/15 text-[var(--morph-primary-fg)]');
  });

  it('adds GPU sliding pill indicators in InspectorDock and .morph-collapse + inert across all 6 Inspector sections', () => {
    const inspectorSrc = readSrc('src/content/components/InspectorDock.tsx');
    const indicatorMatches = inspectorSrc.match(/morph-segmented-indicator/g) ?? [];
    expect(indicatorMatches.length).toBe(3);

    const sections = [
      'src/content/components/panels/design/FrameSection.tsx',
      'src/content/components/panels/design/TailwindTokenBar.tsx',
      'src/content/components/panels/design/TypographySection.tsx',
      'src/content/components/panels/design/AutoLayoutSection.tsx',
      'src/content/components/panels/design/FillStrokeSection.tsx',
      'src/content/components/panels/design/EffectsSection.tsx',
    ];
    for (const file of sections) {
      const src = readSrc(file);
      expect(src, `${file} missing morph-collapse`).toContain('morph-collapse');
      expect(src, `${file} missing morph-collapse-inner`).toContain('morph-collapse-inner');
      expect(src, `${file} missing data-open`).toContain("data-open={open ? 'true' : 'false'}");
      expect(src, `${file} missing inert`).toContain("inert: ''");
    }
  });

  it('subscribes StitchCompanion and SelectionMiniToolbar to dynamic reduced motion and surfaces fallback badges', () => {
    const companionSrc = readSrc('src/content/components/StitchCompanion.tsx');
    expect(companionSrc).toContain('usePrefersReducedMotion()');
    expect(companionSrc).toContain('reducedMotionRef.current');
    expect(companionSrc).toContain('max-h-[min(calc(100vh-140px),640px)]');
    expect(companionSrc).toContain('morph-island');
    expect(companionSrc).not.toContain('backdropFilter');
    expect(companionSrc).toContain('aiSource?: AiResultSource;');
    expect(companionSrc).toContain('Local fallback: {turn.fallbackReason}');
    expect(companionSrc).toContain('var(--morph-emerald-btn)');

    const miniToolbarSrc = readSrc('src/content/components/SelectionMiniToolbar.tsx');
    expect(miniToolbarSrc).toContain('usePrefersReducedMotion()');
    expect(miniToolbarSrc).toContain("behavior: reducedMotion ? 'auto' : 'smooth'");
  });

  it('contains zero raw [data-vre-id="${ interpolations, zero transition-all, zero inline backdropFilter, and zero failing raw text/button colors in M4b files', () => {
    const forbiddenPatterns: Array<[string, RegExp]> = [
      ['raw [data-vre-id] interpolation', /data-vre-id="\$\{/],
      ['transition-all', /\btransition-all\b/],
      ['inline backdropFilter', /backdropFilter|backdrop-filter/],
      ['raw cobalt text', /text-\[#2563EB\]/],
      ['raw emerald text', /text-\[#10B981\]/],
      ['raw amber-500 text', /text-amber-500\b/],
      ['raw amber-300 text', /text-amber-300\b/],
      ['raw amber-500 white badge', /bg-amber-500[^\n"]*text-white/],
      ['raw emerald-500 white badge', /bg-\[#10B981\][^\n"]*text-white/],
      ['text-figma-green', /\btext-figma-green\b/],
      ['text-figma-red', /\btext-figma-red\b/],
      ['text-figma-blue', /\btext-figma-blue\b/],
      ['text-figma-violet', /\btext-figma-violet\b/],
      ['text-primary', /\btext-primary(?![-\w])/],
      ['raw emerald-600 button bg', /bg-emerald-600\b/],
      ['raw emerald hover bg', /bg-\[#059669\]/],
    ];
    for (const file of M4B_FILES) {
      const src = readSrc(file);
      for (const [label, re] of forbiddenPatterns) {
        expect(src, `${label} found in ${file}`).not.toMatch(re);
      }
    }
  });
});
