import { describe, expect, it } from 'vitest';
import {
  computeEdgePaddingDrag,
  computeSelectionScrollTop,
  stepLayerInTree,
} from '../dom/canvasChrome';
import {
  matchTokenBlastRadius,
  parseContextMentions,
  parsePinCommentCommand,
  serializePinCommentSync,
} from '../ai/mentionParser';

describe('Closing Upgrades Unit Tests', () => {
  it('computes 0.35 * vh return-to-selection scroll offset and clamps >= 0', () => {
    expect(computeSelectionScrollTop(600, 200, 800)).toBe(520);
    expect(computeSelectionScrollTop(50, 0, 800)).toBe(0);
    expect(computeSelectionScrollTop(1200, 1000, 1000)).toBe(1850);
  });

  it('snaps interactive padding edge drag deltas for all 4 edges', () => {
    const topDrag = computeEdgePaddingDrag('top', 16, 0, 7);
    expect(topDrag.property).toBe('paddingTop');
    expect(topDrag.snappedPx).toBe(24);
    expect(topDrag.label).toBe('p-6 · 24px');

    const bottomDrag = computeEdgePaddingDrag('bottom', 16, 0, -8);
    expect(bottomDrag.property).toBe('paddingBottom');
    expect(bottomDrag.snappedPx).toBe(24);

    const leftDrag = computeEdgePaddingDrag('left', 12, 5, 0);
    expect(leftDrag.property).toBe('paddingLeft');
    expect(leftDrag.snappedPx).toBe(16);

    const rightDrag = computeEdgePaddingDrag('right', 12, -4, 0);
    expect(rightDrag.property).toBe('paddingRight');
    expect(rightDrag.snappedPx).toBe(16);

    // Clamps non-negative
    expect(computeEdgePaddingDrag('top', 4, 0, -50).snappedPx).toBe(0);
  });

  it('steps cleanly up/down DOM tree while skipping body, html, and Morph overlays', () => {
    class StubEl {
      tagName: string;
      id = '';
      hidden = false;
      parentElement: StubEl | null = null;
      children: StubEl[] = [];
      attrs = new Set<string>();
      constructor(tag: string) {
        this.tagName = tag.toUpperCase();
      }
      hasAttribute(name: string) {
        return this.attrs.has(name);
      }
    }
    const prevHtmlEl = (globalThis as { HTMLElement?: unknown }).HTMLElement;
    (globalThis as { HTMLElement?: unknown }).HTMLElement = StubEl;
    try {
      const body = new StubEl('body');
      const section = new StubEl('section');
      const ignored = new StubEl('div');
      ignored.attrs.add('data-morph-ignore');
      const card = new StubEl('article');
      section.parentElement = body;
      ignored.parentElement = section;
      card.parentElement = section;
      section.children = [ignored, card];

      expect(stepLayerInTree(card as unknown as HTMLElement, 'parent')).toBe(section);
      expect(stepLayerInTree(section as unknown as HTMLElement, 'parent')).toBeNull();
      expect(stepLayerInTree(section as unknown as HTMLElement, 'child')).toBe(card);
    } finally {
      (globalThis as { HTMLElement?: unknown }).HTMLElement = prevHtmlEl;
    }
  });

  it('parses @ mention chips and matches token blast radius', () => {
    expect(parseContextMentions('Refactor @Hero with @bento and @tokens')).toEqual([
      'hero',
      'bento',
      'tokens',
    ]);
    const mockNodes = [
      { id: '', getAttribute: () => 'a', closest: () => null, backgroundColor: 'rgb(24, 24, 27)' },
      { id: '', getAttribute: () => 'b', closest: () => null, backgroundColor: 'rgb(24, 24, 27)' },
      { id: '', getAttribute: () => 'c', closest: () => null, backgroundColor: 'rgb(255, 255, 255)' },
    ];
    const blast = matchTokenBlastRadius({
      tokenName: '--surface-card',
      tokenValue: 'rgb(24, 24, 27)',
      property: 'backgroundColor',
      doc: { body: { querySelectorAll: () => mockNodes } } as unknown as Document,
      win: { getComputedStyle: (el: { backgroundColor: string }) => el } as unknown as Window,
    });
    expect(blast.affectedCount).toBe(2);
    expect(blast.affectedVreIds).toEqual(['a', 'b']);
  });

  it('parses @morph pin commands and serializes IDE comment sync payload', () => {
    expect(parsePinCommentCommand('@morph tighten padding to 16px')).toEqual({
      isMorphCommand: true,
      instruction: 'tighten padding to 16px',
    });
    const sync = serializePinCommentSync({
      pinId: 'pin-9',
      vreId: 'vre-9',
      selector: 'section.hero',
      text: '@morph sharpen CTA contrast',
      resolved: true,
      fileName: 'src/Hero.tsx',
      lineNumber: 14,
    });
    expect(sync.type).toBe('COMMENT_PIN_SYNC');
    expect(sync.resolved).toBe(true);
    expect(sync.fileName).toBe('src/Hero.tsx');
  });
});
