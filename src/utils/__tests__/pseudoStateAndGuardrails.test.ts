import { describe, expect, it } from 'vitest';
import type { EditSession, FiberNodeInfo } from '../../types/editor';
import {
  buildOverrideRulesFromSessions,
  formatOverrideRulesCss,
  resetSessionProperty,
  upsertSessionStyle,
} from '../../core/export/studioBridge';
import { compileAgentJson, generateTailwindCssPatch } from '../../core/export/jsonCompiler';
import { buildAgentPrompt, buildIssueMarkdown } from '../../core/export/promptBuilder';
import { computePreExportGuardrails } from '../../core/export/preExportGuardrails';

function makeNode(vreId = 'vre-btn', color = '#94a3b8', backgroundColor = '#ffffff'): FiberNodeInfo {
  return {
    vreId,
    componentName: 'ActionButton',
    sourceLocation: { fileName: 'src/ActionButton.tsx', lineNumber: 18 },
    fallbackSelector: 'button.action',
    propsSnapshot: {},
    textContent: 'Save',
    computedBox: {
      rect: { top: 0, left: 0, width: 120, height: 40, right: 120, bottom: 40 },
      margin: { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      padding: { top: '8px', right: '16px', bottom: '8px', left: '16px' },
      display: 'inline-flex',
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: '8px',
      backgroundColor,
      color,
      borderRadius: '8px',
      borderWidth: '0px',
      borderColor: 'transparent',
      boxShadow: 'none',
      opacity: '1',
      fontSize: '14px',
      fontWeight: '600',
      lineHeight: '20px',
      letterSpacing: '0px',
      width: '120px',
      height: '40px',
      parentDisplay: 'flex',
      parentFlexDirection: 'row',
      siblingIndex: 0,
      siblingCount: 1,
    },
    hierarchy: [],
    siblingGuides: [],
  };
}

describe('pseudoState pinning in studioBridge, jsonCompiler, and promptBuilder', () => {
  it('stores hover/focus edits on StyleDelta without mutating default overrides', () => {
    const node = makeNode('vre-btn', '#ffffff', '#3b82f6');
    let edits: EditSession[] = [];

    edits = upsertSessionStyle(edits, node, 'backgroundColor', '#2563eb', 'full', true, 'default');
    edits = upsertSessionStyle(edits, node, 'backgroundColor', '#1d4ed8', 'full', true, 'hover');
    edits = upsertSessionStyle(edits, node, 'borderColor', '#60a5fa', 'full', true, 'focus');

    expect(edits).toHaveLength(1);
    expect(edits[0].overrides).toEqual({ backgroundColor: '#2563eb' });

    const hoverDelta = edits[0].styleDeltas.find((d) => d.pseudoState === 'hover');
    const focusDelta = edits[0].styleDeltas.find((d) => d.pseudoState === 'focus');
    expect(hoverDelta?.after).toBe('#1d4ed8');
    expect(hoverDelta?.tailwindSuggestion.startsWith('hover:')).toBe(true);
    expect(focusDelta?.after).toBe('#60a5fa');
    expect(focusDelta?.tailwindSuggestion.startsWith('focus-visible:')).toBe(true);

    // Resetting hover does not remove default or focus
    edits = resetSessionProperty(edits, 'vre-btn', 'backgroundColor', true, 'hover');
    expect(edits[0].overrides).toEqual({ backgroundColor: '#2563eb' });
    expect(edits[0].styleDeltas.some((d) => d.pseudoState === 'hover')).toBe(false);
    expect(edits[0].styleDeltas.some((d) => d.pseudoState === 'focus')).toBe(true);
  });

  it('emits :hover and :focus-visible CSS rules and pins active pseudo-state onto base selector', () => {
    const node = makeNode('vre-btn', '#ffffff', '#3b82f6');
    let edits = upsertSessionStyle([], node, 'backgroundColor', '#2563eb', 'full', true, 'hover');
    edits = upsertSessionStyle(edits, node, 'borderColor', '#10b981', 'full', true, 'focus');

    const unpinnedRules = buildOverrideRulesFromSessions(edits, null);
    const unpinnedCss = formatOverrideRulesCss(unpinnedRules);
    expect(unpinnedCss).toContain('[data-vre-id="vre-btn"]:hover {');
    expect(unpinnedCss).toContain('[data-vre-id="vre-btn"]:focus,\n[data-vre-id="vre-btn"]:focus-visible {');
    expect(unpinnedCss).not.toMatch(/,\n\[data-vre-id="vre-btn"\] \{/);

    const pinnedRules = buildOverrideRulesFromSessions(edits, {
      vreId: 'vre-btn',
      pseudoState: 'hover',
    });
    const pinnedCss = formatOverrideRulesCss(pinnedRules);
    expect(pinnedCss).toContain('[data-vre-id="vre-btn"]:hover,\n[data-vre-id="vre-btn"] {');
    // Focus remains unpinned while hover is pinned
    expect(pinnedCss).toContain('[data-vre-id="vre-btn"]:focus-visible {');
  });

  it('prefixes hover and focus-visible deltas in Agent JSON, CSS patch, prompt, and issue markdown', () => {
    const node = makeNode('vre-btn', '#ffffff', '#3b82f6');
    let edits = upsertSessionStyle([], node, 'backgroundColor', '#2563eb', 'full', true, 'hover');
    edits = upsertSessionStyle(edits, node, 'borderWidth', '2px', 'full', true, 'focus');

    const manifest = compileAgentJson(edits, 'http://localhost:3000', { width: 1280, height: 800 });
    expect(manifest.edits[0].style_deltas[0].pseudo_state).toBe('hover');
    expect(manifest.edits[0].style_deltas[0].tailwind_suggestion).toContain('hover:bg-');
    expect(manifest.edits[0].style_deltas[1].pseudo_state).toBe('focus');
    expect(manifest.edits[0].style_deltas[1].tailwind_suggestion).toBe('focus-visible:border-2');

    const patch = generateTailwindCssPatch(edits);
    expect(patch).toContain('button.action:hover {');
    expect(patch).toContain('button.action:focus-visible {');

    const prompt = buildAgentPrompt(manifest, 'vite-react', { mode: 'compact' });
    expect(prompt).toContain('hover:bg-');
    expect(prompt).toContain('focus-visible:border-2');
    expect(prompt).toContain('hover:backgroundColor');
    expect(prompt).toContain('focus-visible:borderWidth');

    const issue = buildIssueMarkdown({ manifest, framework: 'vite-react' });
    expect(issue).toContain('`hover:backgroundColor`');
    expect(issue).toContain('`focus-visible:borderWidth`');
  });
});

describe('computePreExportGuardrails', () => {
  it('passes when all enabled edits meet WCAG AA and overflow count is 0', () => {
    const goodNode = makeNode('vre-good', '#0f172a', '#ffffff');
    const edits = upsertSessionStyle([], goodNode, 'paddingTop', '12px', 'full', true);
    const result = computePreExportGuardrails(edits, 0);
    expect(result).toEqual({
      contrastIssues: 0,
      overflowIssues: 0,
      affectedContrastVreIds: [],
      allClear: true,
    });
  });

  it('flags low-contrast normal text and mobile overflows, skipping disabled edits', () => {
    const lowContrastNode = makeNode('vre-bad', '#94a3b8', '#ffffff');
    const disabledBadNode = makeNode('vre-off', '#e2e8f0', '#ffffff');

    let edits = upsertSessionStyle([], lowContrastNode, 'color', '#cbd5e1', 'full', true);
    edits = upsertSessionStyle(edits, disabledBadNode, 'color', '#e2e8f0', 'full', true);
    edits[1] = { ...edits[1], enabled: false };

    const result = computePreExportGuardrails(edits, 2);
    expect(result.contrastIssues).toBe(1);
    expect(result.overflowIssues).toBe(2);
    expect(result.affectedContrastVreIds).toEqual(['vre-bad']);
    expect(result.allClear).toBe(false);
  });

  it('uses relaxed 3:1 AA threshold for large bold text', () => {
    const largeNode = makeNode('vre-large', '#767676', '#ffffff'); // ~4.54:1
    largeNode.computedBox.fontSize = '24px';
    const edits = upsertSessionStyle([], largeNode, 'color', '#8c8c8c', 'full', true); // ~3.38:1
    const result = computePreExportGuardrails(edits, 0);
    expect(result.contrastIssues).toBe(0);
    expect(result.allClear).toBe(true);
  });
});
