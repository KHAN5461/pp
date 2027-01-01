import { beforeEach, describe, expect, it } from 'vitest';
import {
  AI_SKILLS_FLYOUT_ITEMS,
  DOCK_SHORTCUT_HELP_ROWS,
  DRAW_FLYOUT_ITEMS,
  EXPORT_FLYOUT_ITEMS,
  INTERACT_FLYOUT_ITEMS,
  getPrimaryActionDescriptor,
  resolveDockShortcut,
  shouldShowProgressiveUndo,
} from '../../content/components/dockConfig';
import {
  addGlobalPromptComment,
  getCanvasUiStateSnapshot,
  removeGlobalPromptComment,
  resetCanvasUiStateForTest,
  setGlobalActiveCommentId,
  setGlobalActivePopover,
  setGlobalActiveTool,
  setGlobalDockFlyout,
  setGlobalDrawSubTool,
  setGlobalPlayMode,
  updateGlobalPromptComment,
} from '../../content/hooks/useCanvasUiState';
import { isEventTyping } from '../../content/hooks/useShortcuts';
import { buildAgentPrompt, formatPromptCommentsSection } from '../export/promptBuilder';

describe('Ultra-Lean Figma UI3 floating dock state & transitions', () => {
  beforeEach(() => {
    resetCanvasUiStateForTest();
  });

  it('starts in select mode with clean state and defines the 4 ultra-lean flyout catalogs', () => {
    const snap = getCanvasUiStateSnapshot();
    expect(snap.activeTool).toBe('select');
    expect(snap.drawSubTool).toBe('sketch-pen');
    expect(snap.openFlyout).toBe('none');
    expect(snap.playMode).toBe(false);
    expect(snap.promptComments).toEqual([]);
    expect(snap.activeCommentId).toBeNull();
    expect(snap.stagedCount).toBe(0);

    expect(INTERACT_FLYOUT_ITEMS.map((i) => i.id)).toEqual(['select', 'text', 'comment', 'play']);
    expect(DRAW_FLYOUT_ITEMS.map((i) => i.id)).toEqual([
      'sketch-pen',
      'sketch-box',
      'sketch-arrow',
      'clear',
    ]);
    expect(AI_SKILLS_FLYOUT_ITEMS.map((i) => i.id)).toEqual([
      'try-3-directions',
      'theme-remix',
      'spec-xray',
      'paste-screenshot',
    ]);
    expect(EXPORT_FLYOUT_ITEMS.map((i) => i.id)).toEqual([
      'push-ide',
      'copy-prompt',
      'copy-diff',
      'review-snapshot',
    ]);
    expect(DOCK_SHORTCUT_HELP_ROWS.length).toBeGreaterThanOrEqual(6);
  });

  it('switches unified Interact tools and Draw sub-tools cleanly while dismissing flyouts', () => {
    setGlobalDockFlyout('interact');
    expect(getCanvasUiStateSnapshot().openFlyout).toBe('interact');

    setGlobalActiveTool('text');
    let snap = getCanvasUiStateSnapshot();
    expect(snap.activeTool).toBe('text');
    expect(snap.dockMode).toBe('design');
    expect(snap.openFlyout).toBe('none');

    setGlobalActiveTool('comment');
    snap = getCanvasUiStateSnapshot();
    expect(snap.activeTool).toBe('comment');
    expect(snap.openFlyout).toBe('none');

    setGlobalDrawSubTool('sketch-box');
    snap = getCanvasUiStateSnapshot();
    expect(snap.activeTool).toBe('draw');
    expect(snap.drawSubTool).toBe('sketch-box');
    expect(snap.dockMode).toBe('sketch');
    expect(snap.openFlyout).toBe('none');

    setGlobalDrawSubTool('sketch-arrow');
    snap = getCanvasUiStateSnapshot();
    expect(snap.activeTool).toBe('draw');
    expect(snap.drawSubTool).toBe('sketch-arrow');
    expect(snap.dockMode).toBe('sketch');

    setGlobalActiveTool('select');
    snap = getCanvasUiStateSnapshot();
    expect(snap.activeTool).toBe('select');
    expect(snap.dockMode).toBe('design');
  });

  it('manages prompt comment CRUD, renumbering, and tooltip/shortcut suppression', () => {
    const first = addGlobalPromptComment({
      id: 'pc-1',
      vreId: 'vre-1',
      componentName: 'HeroCard',
      filePath: 'src/components/HeroCard.tsx',
      selector: 'section.hero > h1',
      top: 120,
      left: 240,
    });
    expect(first.pinNumber).toBe(1);
    expect(getCanvasUiStateSnapshot().activeCommentId).toBe('pc-1');
    expect(getCanvasUiStateSnapshot().tooltipsSuppressed).toBe(true);

    updateGlobalPromptComment('pc-1', 'Tighten tracking and increase vertical padding');
    const second = addGlobalPromptComment({
      id: 'pc-2',
      vreId: 'vre-2',
      componentName: 'PrimaryButton',
      filePath: null,
      selector: 'button.cta',
      text: 'Make radius 12px',
      top: 300,
      left: 420,
    });
    expect(second.pinNumber).toBe(2);

    removeGlobalPromptComment('pc-1');
    const snap = getCanvasUiStateSnapshot();
    expect(snap.promptComments).toHaveLength(1);
    expect(snap.promptComments[0].id).toBe('pc-2');
    expect(snap.promptComments[0].pinNumber).toBe(1);

    setGlobalActiveCommentId(null);
    expect(getCanvasUiStateSnapshot().tooltipsSuppressed).toBe(false);
  });

  it('serializes numbered prompt comments into exported AI prompts and skips blank notes', () => {
    const lines = formatPromptCommentsSection([
      {
        pinNumber: 1,
        componentName: 'HeroCard',
        filePath: 'src/components/HeroCard.tsx',
        selector: 'section.hero',
        text: 'Increase contrast on subtitle',
      },
      {
        pinNumber: 2,
        componentName: 'EmptyNote',
        filePath: 'src/components/Empty.tsx',
        selector: 'div.empty',
        text: '   ',
      },
    ]);
    expect(lines.join('\n')).toContain('### Spatial Prompt Comments (1)');
    expect(lines.join('\n')).toContain('#1 `<HeroCard />`');
    expect(lines.join('\n')).toContain('src/components/HeroCard.tsx');
    expect(lines.join('\n')).toContain('section.hero');
    expect(lines.join('\n')).toContain('Increase contrast on subtitle');
    expect(lines.join('\n')).not.toContain('EmptyNote');

    const prompt = buildAgentPrompt(
      {
        protocol: 'react-visual-intent/v1',
        page_context: { url: 'http://localhost:3000', viewport: { width: 1280, height: 800 }, breakpoint: 'desktop' },
        global_instruction: '',
        edits: [],
      },
      'react',
      {
        promptComments: [
          {
            pinNumber: 1,
            componentName: 'Navbar',
            filePath: 'src/Navbar.tsx',
            selector: 'header > nav',
            text: 'Reduce link gap to 16px',
          },
        ],
      }
    );
    expect(prompt).toContain('Spatial Prompt Comments (1)');
    expect(prompt).toContain('#1 `<Navbar />`');
    expect(prompt).toContain('Reduce link gap to 16px');
  });

  it('computes context-aware Push/Copy split pill descriptor and progressive Undo visibility', () => {
    expect(getPrimaryActionDescriptor({ mcpConnected: true, stagedCount: 0 })).toEqual({
      mode: 'push',
      label: 'Push',
      showEmeraldDot: true,
    });
    expect(getPrimaryActionDescriptor({ mcpConnected: true, stagedCount: 4 })).toEqual({
      mode: 'push',
      label: 'Push · 4',
      showEmeraldDot: true,
    });
    expect(getPrimaryActionDescriptor({ mcpConnected: false, stagedCount: 0 })).toEqual({
      mode: 'copy',
      label: 'Copy',
      showEmeraldDot: false,
    });
    expect(getPrimaryActionDescriptor({ mcpConnected: false, stagedCount: 3 })).toEqual({
      mode: 'copy',
      label: 'Copy · 3',
      showEmeraldDot: false,
    });

    expect(shouldShowProgressiveUndo(0)).toBe(false);
    expect(shouldShowProgressiveUndo(-1)).toBe(false);
    expect(shouldShowProgressiveUndo(1)).toBe(true);
    expect(shouldShowProgressiveUndo(5)).toBe(true);
  });

  it('enforces mutual exclusion across interact, draw, skills, export, help, and canvas popovers', () => {
    const flyouts = ['interact', 'draw', 'skills', 'export', 'help'] as const;
    for (const id of flyouts) {
      setGlobalDockFlyout(id);
      const snap = getCanvasUiStateSnapshot();
      expect(snap.openFlyout).toBe(id);
      expect(snap.activePopover).toBe('dock-flyout');
      expect(snap.tooltipsSuppressed).toBe(true);
    }

    setGlobalActivePopover('mini-style');
    expect(getCanvasUiStateSnapshot().openFlyout).toBe('none');
    expect(getCanvasUiStateSnapshot().activePopover).toBe('mini-style');

    setGlobalDockFlyout('skills');
    expect(getCanvasUiStateSnapshot().openFlyout).toBe('skills');
    expect(getCanvasUiStateSnapshot().activePopover).toBe('dock-flyout');
  });

  it('collapses to Play mode and restores cleanly while clearing active comment editor', () => {
    addGlobalPromptComment({
      id: 'pc-play',
      vreId: 'vre-p',
      componentName: 'Banner',
      filePath: null,
      selector: 'div.banner',
      text: 'Note',
      top: 40,
      left: 40,
    });
    expect(getCanvasUiStateSnapshot().activeCommentId).toBe('pc-play');

    setGlobalPlayMode(true);
    let snap = getCanvasUiStateSnapshot();
    expect(snap.playMode).toBe(true);
    expect(snap.interactionMode).toBe('play');
    expect(snap.openFlyout).toBe('none');
    expect(snap.activeCommentId).toBeNull();
    expect(snap.tooltipsSuppressed).toBe(true);

    setGlobalPlayMode(false);
    snap = getCanvasUiStateSnapshot();
    expect(snap.playMode).toBe(false);
    expect(snap.interactionMode).toBe('idle');
    expect(snap.activeSubTool).toBe('select');
  });

  it('guards all single-key dock shortcuts while typing or editing a prompt comment', () => {
    const typingCases = [
      { tagName: 'INPUT' },
      { tagName: 'TEXTAREA' },
      { tagName: 'DIV', isContentEditable: true },
      { tagName: 'DIV', getAttribute: (n: string) => (n === 'contenteditable' ? 'true' : null) },
      { tagName: 'DIV', getAttribute: (n: string) => (n === 'role' ? 'textbox' : null) },
    ];
    for (const target of typingCases) {
      expect(
        isEventTyping({
          target: target as unknown as EventTarget,
          composedPath: () => [target as unknown as EventTarget],
        })
      ).toBe(true);
    }

    const keys = ['v', 't', 'c', 'h', 'p', 'a', 'd', 'b', 'e', 's', '?'];
    for (const key of keys) {
      expect(
        resolveDockShortcut({
          key,
          shiftKey: false,
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          isTyping: true,
          commentEditing: false,
          playMode: false,
        })
      ).toBeNull();

      expect(
        resolveDockShortcut({
          key,
          shiftKey: false,
          ctrlKey: false,
          metaKey: false,
          altKey: false,
          isTyping: false,
          commentEditing: true,
          playMode: false,
        })
      ).toBeNull();
    }

    expect(
      resolveDockShortcut({
        key: 'v',
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        isTyping: false,
        activeTool: 'comment',
        playMode: false,
      })
    ).toEqual({ type: 'tool', tool: 'select', slot: 'select', subTool: 'select' });

    expect(
      resolveDockShortcut({
        key: 'p',
        shiftKey: true,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        isTyping: false,
        activeTool: 'select',
        playMode: false,
      })
    ).toEqual({
      type: 'draw-subtool',
      tool: 'draw',
      drawSubTool: 'sketch-box',
      slot: 'draw',
      subTool: 'sketch-box',
    });

    expect(
      resolveDockShortcut({
        key: 'Backspace',
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        isTyping: false,
        activeTool: 'draw',
        playMode: false,
      })
    ).toEqual({ type: 'clear-sketch' });

    expect(
      resolveDockShortcut({
        key: 'k',
        shiftKey: false,
        ctrlKey: false,
        metaKey: true,
        altKey: false,
        isTyping: false,
        playMode: false,
      })
    ).toEqual({ type: 'skills' });

    expect(
      resolveDockShortcut({
        key: 'Escape',
        shiftKey: false,
        ctrlKey: false,
        metaKey: false,
        altKey: false,
        isTyping: false,
        playMode: true,
      })
    ).toEqual({ type: 'exit-play' });
  });
});
