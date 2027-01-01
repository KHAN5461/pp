import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function readProjectFile(relPath: string): string {
  return readFileSync(resolve(process.cwd(), relPath), 'utf8');
}

describe('Figma UI Kit & AI-Agent Workspace upgrades', () => {
  it('wires Inspector spacing hover/focus events to CanvasOverlay hatched padding/margin overlays', () => {
    const layoutSrc = readProjectFile('src/content/components/panels/design/AutoLayoutSection.tsx');
    const overlaySrc = readProjectFile('src/content/components/CanvasOverlay.tsx');

    expect(layoutSrc).toContain("new CustomEvent('morph:spacing-hover'");
    expect(layoutSrc).toContain("emitSpacingHover('padding')");
    expect(layoutSrc).toContain("emitSpacingHover('margin')");
    expect(layoutSrc).toContain("emitSpacingHover('none')");

    expect(overlaySrc).toContain("window.addEventListener('morph:spacing-hover', onSpacingHover)");
    expect(overlaySrc).toContain("const showPaddingHatch = altHeld || spacingPreviewMode === 'padding' || draggingPadEdge;");
    expect(overlaySrc).toContain("const showMarginHatch = altHeld || spacingPreviewMode === 'margin';");
    expect(overlaySrc).toContain('data-morph-hatch="padding"');
    expect(overlaySrc).toContain('data-morph-hatch="margin"');
    expect(overlaySrc).toContain('setDraggingPadEdge(true)');
    expect(overlaySrc).toContain('setDraggingPadEdge(false)');
  });

  it('upgrades StitchCompanion What\'s Next empty state into 4 collapsible intent drawers', () => {
    const companionSrc = readProjectFile('src/content/components/StitchCompanion.tsx');

    expect(companionSrc).toContain('openIntentDrawer');
    expect(companionSrc).toContain('data-morph-intent-drawer={drawer.id}');
    expect(companionSrc).toContain("title: 'Tidy & Polish'");
    expect(companionSrc).toContain("title: 'Morph Page Structure'");
    expect(companionSrc).toContain("title: 'Apply Design Skill'");
    expect(companionSrc).toContain("title: 'Ship to IDE'");
    expect(companionSrc).toContain('aria-expanded={isOpen}');
    expect(companionSrc).toContain('className="morph-collapse"');
    expect(companionSrc).toContain('handleToggleSkill(skill.id)');
  });

  it('renders the ultra-lean Figma UI3 floating dock without left +, Frame/Box slots, or 3-mode capsule', () => {
    const railSrc = readProjectFile('src/content/components/StitchToolRail.tsx');

    expect(railSrc).toContain("type RailMode = 'primary' | 'agentRun' | 'agentSummary' | 'review' | 'multiSelect'");
    expect(railSrc).toContain('data-morph-dock-slot="interact"');
    expect(railSrc).toContain('data-morph-dock-slot="draw"');
    expect(railSrc).toContain('data-morph-skills-trigger="true"');
    expect(railSrc).toContain('data-morph-export-split="true"');
    expect(railSrc).toContain('data-morph-primary-cta');
    expect(railSrc).not.toContain('data-morph-mode-capsule="true"');
    expect(railSrc).not.toContain('data-morph-dock-slot="frame"');
    expect(railSrc).not.toContain('data-morph-dock-slot="layout"');
    expect(railSrc).toContain('Playing live site · Exit Play');
  });

  it('preserves semantic dual-color selection frames, LandmarkQuickSwapBar, and MCP footer row while removing the + ghost trigger', () => {
    const overlaySrc = readProjectFile('src/content/components/CanvasOverlay.tsx');
    const swapSrc = readProjectFile('src/content/components/LandmarkQuickSwapBar.tsx');
    const inspectorSrc = readProjectFile('src/content/components/InspectorDock.tsx');

    expect(overlaySrc).toContain('classifySelectionSemantic(selectedNode, agentActive)');
    expect(overlaySrc).toContain('bg-[#8B5CF6]');
    expect(overlaySrc).not.toContain('GHOST_QUICK_INSERT_PRESETS');
    expect(overlaySrc).not.toContain('data-morph-ghost-slot');
    expect(swapSrc).toContain('Bento Grid');
    expect(swapSrc).toContain('Split 60/40');
    expect(inspectorSrc).toContain('IDE Bridge · Offline');
    expect(inspectorSrc).toContain('Connected');
  });
});
