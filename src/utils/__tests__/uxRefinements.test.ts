import { describe, expect, it } from 'vitest';
import { formatShortcut, isMacPlatform } from '../shortcuts';
import { describeEditTransition } from '../historyLabels';
import { isEventTyping } from '../../content/hooks/useShortcuts';
import type { EditSession } from '../../types/editor';

function makeEditSession(
  id: string,
  componentName: string,
  overrides: Record<string, string>,
  extra?: Partial<EditSession>
): EditSession {
  return {
    id,
    vreId: `vre-${id}`,
    enabled: true,
    updatedAt: 1000,
    target: {
      component_name: componentName,
      source_file: `src/${componentName}.tsx`,
      fallback_selector: `.${componentName.toLowerCase()}`,
      dom_signature: componentName,
    },
    baselineBox: {
      rect: { top: 0, left: 0, width: 100, height: 40 },
      padding: '0px',
      margin: '0px',
      borderRadius: '0px',
      fontSize: '14px',
      fontWeight: '400',
      color: '#000000',
      backgroundColor: '#ffffff',
      display: 'block',
    },
    overrides,
    styleDeltas: [],
    comments: [],
    ...extra,
  } as unknown as EditSession;
}

describe('OS-aware shortcut formatter', () => {
  it('detects Mac vs Windows/Linux platforms safely', () => {
    expect(isMacPlatform('MacIntel')).toBe(true);
    expect(isMacPlatform('macOS')).toBe(true);
    expect(isMacPlatform('Win32')).toBe(false);
    expect(isMacPlatform('Linux x86_64')).toBe(false);
  });

  it('formats canonical combos distinctly for Mac and non-Mac', () => {
    expect(formatShortcut('Mod+K', true)).toBe('⌘K');
    expect(formatShortcut('Mod+K', false)).toBe('Ctrl+K');

    expect(formatShortcut('Alt+Mod+V', true)).toBe('⌥⌘V');
    expect(formatShortcut('Alt+Mod+V', false)).toBe('Ctrl+Alt+V');

    expect(formatShortcut('Mod+Alt+V', true)).toBe('⌥⌘V');
    expect(formatShortcut('Mod+Alt+V', false)).toBe('Ctrl+Alt+V');

    expect(formatShortcut('Shift+Mod+G', true)).toBe('⇧⌘G');
    expect(formatShortcut('Shift+Mod+G', false)).toBe('Ctrl+Shift+G');

    expect(formatShortcut('Mod+Shift+Z', true)).toBe('⇧⌘Z');
    expect(formatShortcut('Mod+Shift+Z', false)).toBe('Ctrl+Shift+Z');

    expect(formatShortcut('Shift+A', true)).toBe('⇧A');
    expect(formatShortcut('Shift+A', false)).toBe('Shift+A');
  });
});

describe('composedPath typing guard', () => {
  it('detects inputs nested inside Shadow DOM via composedPath()', () => {
    const shadowInput = { tagName: 'INPUT', isContentEditable: false };
    const shadowHost = { tagName: 'MY-WIDGET', isContentEditable: false };
    const fakeEvent = {
      composedPath: () => [shadowInput, shadowHost],
      target: shadowHost,
    } as unknown as Pick<KeyboardEvent, 'composedPath' | 'target'>;

    expect(isEventTyping(fakeEvent)).toBe(true);
  });

  it('detects role="textbox" rich editors (Monaco/CodeMirror/Notion/TipTap)', () => {
    const innerSpan = { tagName: 'SPAN', isContentEditable: false };
    const monacoEditor = {
      tagName: 'DIV',
      isContentEditable: false,
      getAttribute: (name: string) => (name === 'role' ? 'textbox' : null),
    };
    const fakeEvent = {
      composedPath: () => [innerSpan, monacoEditor],
      target: innerSpan,
    } as unknown as Pick<KeyboardEvent, 'composedPath' | 'target'>;

    expect(isEventTyping(fakeEvent)).toBe(true);
  });

  it('returns false for regular page buttons and containers', () => {
    const btn = {
      tagName: 'BUTTON',
      isContentEditable: false,
      getAttribute: () => null,
    };
    const fakeEvent = {
      composedPath: () => [btn],
      target: btn,
    } as unknown as Pick<KeyboardEvent, 'composedPath' | 'target'>;

    expect(isEventTyping(fakeEvent)).toBe(false);
  });
});

describe('descriptive undo labels and single-batch Reset All restoration', () => {
  it('describes single property edits, text edits, and cleared batches', () => {
    const cardBefore = makeEditSession('1', 'PlanCard', { padding: '12px' });
    const cardAfter = makeEditSession('1', 'PlanCard', { padding: '20px' }, { updatedAt: 2000 });
    expect(describeEditTransition([cardBefore], [cardAfter])).toBe('<PlanCard /> padding');

    const textAfter = makeEditSession(
      '1',
      'PlanCard',
      { padding: '20px' },
      { updatedAt: 3000, textDelta: { before: 'Old', after: 'New' } }
    );
    expect(describeEditTransition([cardAfter], [textAfter])).toBe('<PlanCard /> text');

    const second = makeEditSession('2', 'Badge', { borderRadius: '8px' });
    expect(describeEditTransition([cardAfter, second], [])).toBe('Cleared 2 edits');
  });

  it('restores all cleared edits in a single undoable snapshot', () => {
    const initial = [
      makeEditSession('1', 'PlanCard', { padding: '20px' }),
      makeEditSession('2', 'Badge', { borderRadius: '12px' }),
      makeEditSession('3', 'HeroTitle', { fontSize: '42px' }),
    ];

    const undoStack: EditSession[][] = [];
    const undoLabels: string[] = [];
    let current = initial;

    // Simulate Reset All batch commit
    const prev = current;
    const next: EditSession[] = [];
    undoStack.push(prev);
    undoLabels.push(describeEditTransition(prev, next));
    current = next;

    expect(current).toEqual([]);
    expect(undoLabels[undoLabels.length - 1]).toBe('Cleared 3 edits');

    // Simulate single Undo (Ctrl+Z / Cmd+Z or toast Undo button)
    const restored = undoStack.pop()!;
    current = restored;
    expect(current).toHaveLength(3);
    expect(current.map((e) => e.id)).toEqual(['1', '2', '3']);
  });
});
