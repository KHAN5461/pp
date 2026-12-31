import { describe, expect, it } from 'vitest';
import {
  CANVAS_COLORS,
  classifySelectionSemantic,
  computePaddingSnapReadout,
  computeSnapGapSuggestion,
  isInteractiveElement,
  isReactComponentNode,
  isTopLevelLandmark,
} from '../../core/dom/canvasChrome';
import {
  buildContextMentionCatalog,
  filterContextMentions,
  matchTokenBlastRadius,
  parseContextMentions,
  parsePinCommentCommand,
  serializePinCommentSync,
} from '../../core/ai/mentionParser';
import { BUILT_IN_SKILLS } from '../../core/ai/skillsStore';

describe('Canvas Selection Semantics & Snap Math (canvasChrome)', () => {
  it('classifies plain DOM nodes as Cobalt solid, React components as Violet dashed with </>, and Agent-active as Emerald pulse', () => {
    expect(isReactComponentNode({ componentName: 'div', sourceLocation: null })).toBe(false);
    expect(isReactComponentNode({ componentName: 'PricingCard', sourceLocation: null })).toBe(true);
    expect(
      isReactComponentNode({
        componentName: 'card',
        sourceLocation: { fileName: 'src/Card.tsx', lineNumber: 12 },
      })
    ).toBe(true);

    const domFrame = classifySelectionSemantic({ componentName: 'div', sourceLocation: null });
    expect(domFrame.kind).toBe('dom');
    expect(domFrame.strokeColor).toBe(CANVAS_COLORS.cobalt);
    expect(domFrame.borderStyle).toBe('solid');
    expect(domFrame.showJumpBadge).toBe(false);
    expect(domFrame.pulse).toBe(false);

    const reactFrame = classifySelectionSemantic({
      componentName: 'HeroSection',
      sourceLocation: { fileName: 'src/Hero.tsx', lineNumber: 4 },
    });
    expect(reactFrame.kind).toBe('component');
    expect(reactFrame.strokeColor).toBe(CANVAS_COLORS.violet);
    expect(reactFrame.borderStyle).toBe('dashed');
    expect(reactFrame.badgeLabel).toBe('❖ HeroSection');
    expect(reactFrame.showJumpBadge).toBe(true);
    expect(reactFrame.pulse).toBe(false);

    const agentFrame = classifySelectionSemantic(
      { componentName: 'HeroSection', sourceLocation: null },
      true
    );
    expect(agentFrame.kind).toBe('agent');
    expect(agentFrame.strokeColor).toBe(CANVAS_COLORS.emerald);
    expect(agentFrame.pulse).toBe(true);
  });

  it('computes Tailwind 4px snap-gap suggestions and padding drag readouts', () => {
    const offScale = computeSnapGapSuggestion(17, 'gap');
    expect(offScale.isOnScale).toBe(false);
    expect(offScale.nearestPx).toBe(16);
    expect(offScale.token).toBe('gap-4');
    expect(offScale.label).toBe('17px → gap-4 (16px)');

    const onScale = computeSnapGapSuggestion(24, 'gap');
    expect(onScale.isOnScale).toBe(true);
    expect(onScale.token).toBe('gap-6');
    expect(onScale.label).toBe('gap-6 · 24px');

    expect(computePaddingSnapReadout(23, 'all')).toBe('p-6 · 24px');
    expect(computePaddingSnapReadout(15, 'x')).toBe('px-4 · 16px');
  });

  it('detects top-level landmarks and interactive controls', () => {
    expect(
      isTopLevelLandmark({ componentName: 'HeroSection', fallbackSelector: 'main > section.hero' })
    ).toBe(true);
    expect(isTopLevelLandmark({ componentName: 'span', fallbackSelector: 'p > span.label' })).toBe(false);

    expect(isInteractiveElement({ componentName: 'PrimaryButton', fallbackSelector: 'button.cta' })).toBe(
      true
    );
    expect(isInteractiveElement({ componentName: 'CardWrapper', fallbackSelector: 'div.card' })).toBe(
      false
    );
  });
});

describe('@ Mentions & Token Blast Radius (mentionParser)', () => {
  it('parses deduplicated @<Landmark>, @<skill>, and @tokens mentions', () => {
    expect(parseContextMentions('Match @HeroSection using @bento and @tokens (@bento)')).toEqual([
      'herosection',
      'bento',
      'tokens',
    ]);

    const catalog = buildContextMentionCatalog({
      landmarks: [
        {
          vreId: 'lm-1',
          tag: 'section',
          componentName: 'HeroSection',
          display: 'grid',
          childCount: 2,
          fontSize: '16px',
          rect: { top: 0, left: 0, width: 1200, height: 500 },
        },
      ],
      skills: [BUILT_IN_SKILLS[1]],
      tokenCount: 14,
    });
    expect(filterContextMentions(catalog, 'hero').map((i) => i.token)).toEqual(['@HeroSection']);
    expect(filterContextMentions(catalog, 'bento').map((i) => i.token)).toEqual(['@bento']);
    expect(filterContextMentions(catalog, 'token').map((i) => i.token)).toEqual(['@tokens']);
  });

  it('counts visible elements matching a semantic token value for blast radius preview', () => {
    const mockNodes = [
      { id: '', getAttribute: () => 'v1', closest: () => null, color: 'rgb(37, 99, 235)' },
      { id: '', getAttribute: () => 'v2', closest: () => null, color: 'rgb(37, 99, 235)' },
      { id: '', getAttribute: () => 'v3', closest: () => null, color: 'rgb(0, 0, 0)' },
      { id: 'visual-react-editor-root', getAttribute: () => 'v4', closest: () => null, color: 'rgb(37, 99, 235)' },
    ];
    const mockDoc = {
      body: {
        querySelectorAll: () => mockNodes,
      },
    } as unknown as Document;
    const mockWin = {
      getComputedStyle: (el: { color: string }) => ({ color: el.color }),
    } as unknown as Window;

    const result = matchTokenBlastRadius({
      tokenName: '--primary',
      tokenValue: 'rgb(37, 99, 235)',
      property: 'color',
      doc: mockDoc,
      win: mockWin,
    });
    expect(result.affectedCount).toBe(2);
    expect(result.affectedVreIds).toEqual(['v1', 'v2']);
  });
});

describe('Canvas Pin Comments & IDE Sync Serialization', () => {
  it('detects @morph commands inside pin comments and serializes IDE sync payloads', () => {
    const cmd = parsePinCommentCommand('@morph make this button larger and sharper');
    expect(cmd.isMorphCommand).toBe(true);
    expect(cmd.instruction).toBe('make this button larger and sharper');

    const note = parsePinCommentCommand('Ask design about spacing here');
    expect(note.isMorphCommand).toBe(false);
    expect(note.instruction).toBe('Ask design about spacing here');

    const payload = serializePinCommentSync({
      pinId: 'pin-1',
      vreId: 'vre-42',
      selector: 'button.cta',
      text: '@morph increase contrast',
      resolved: false,
      fileName: 'src/Hero.tsx',
      lineNumber: 28,
    });
    expect(payload.type).toBe('COMMENT_PIN_SYNC');
    expect(payload.pinId).toBe('pin-1');
    expect(payload.resolved).toBe(false);
    expect(typeof payload.updatedAt).toBe('number');
  });
});
