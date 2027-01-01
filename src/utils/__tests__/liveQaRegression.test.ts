import { describe, expect, it } from 'vitest';
import { isTopLevelLandmark } from '../../core/dom/canvasChrome';
import {
  isTailwindFontSizeClass,
  replaceTailwindFontSizeClass,
} from '../../core/tokens/tailwindMapper';
import { cullSpecChips } from '../../content/components/SpecXRayOverlay';
import { computeAuditPinPosition } from '../../content/components/VisualScanOverlay';
import { extractStyleClipboard } from '../../core/dom/styleClipboard';
import { matchesCommandQuery } from '../discoveryState';
import {
  INITIAL_SESSION_STATE,
  selectExportQueueCount,
  sessionReducer,
} from '../../state/SessionStore';
import type { EditSession } from '../../types/editor';

describe('Live QA regression suite', () => {
  it('isTopLevelLandmark rejects buttons, headings, links, and small rects, and accepts large sections/headers', () => {
    expect(
      isTopLevelLandmark({
        componentName: 'CTAButton',
        fallbackSelector: 'main > div > button.primary',
        computedBox: { rect: { width: 160, height: 40 } },
      })
    ).toBe(false);

    expect(
      isTopLevelLandmark({
        componentName: 'HeroTitle',
        fallbackSelector: 'section > h1',
        computedBox: { rect: { width: 640, height: 72 } },
      })
    ).toBe(false);

    expect(
      isTopLevelLandmark({
        componentName: 'NavLink',
        fallbackSelector: 'header > nav > a',
        computedBox: { rect: { width: 90, height: 32 } },
      })
    ).toBe(false);

    expect(
      isTopLevelLandmark({
        componentName: 'TinySection',
        fallbackSelector: 'main > section.mini',
        computedBox: { rect: { width: 160, height: 40 } },
      })
    ).toBe(false);

    expect(
      isTopLevelLandmark({
        componentName: 'HeroSection',
        fallbackSelector: 'main > section.hero',
        computedBox: { rect: { width: 960, height: 420 } },
      })
    ).toBe(true);

    expect(
      isTopLevelLandmark({
        componentName: 'SiteHeader',
        fallbackSelector: 'body > header',
        computedBox: { rect: { width: 1280, height: 120 } },
      })
    ).toBe(true);
  });

  it('replaces Tailwind font-size classes without leaving stale text-xs and preserves color/alignment classes', () => {
    expect(isTailwindFontSizeClass('text-xs')).toBe(true);
    expect(isTailwindFontSizeClass('text-lg')).toBe(true);
    expect(isTailwindFontSizeClass('text-3xl')).toBe(true);
    expect(isTailwindFontSizeClass('text-[18px]')).toBe(true);
    expect(isTailwindFontSizeClass('text-white')).toBe(false);
    expect(isTailwindFontSizeClass('text-center')).toBe(false);

    const updated = replaceTailwindFontSizeClass(
      ['text-xs', 'text-lg', 'text-white', 'text-center', 'font-semibold'],
      'text-3xl'
    );
    expect(updated).toContain('text-3xl');
    expect(updated).toContain('text-white');
    expect(updated).toContain('text-center');
    expect(updated).toContain('font-semibold');
    expect(updated).not.toContain('text-xs');
    expect(updated).not.toContain('text-lg');
  });

  it('cullSpecChips drops unhovered targets narrower than 90px and colliding chip bounds', () => {
    const result = cullSpecChips(
      [
        { key: 'small', left: 10, top: 10, width: 60, height: 20, targetWidth: 48, hovered: false },
        { key: 'small-hovered', left: 200, top: 10, width: 60, height: 20, targetWidth: 48, hovered: true },
        { key: 'primary', left: 10, top: 100, width: 80, height: 20, targetWidth: 160, hovered: false },
        { key: 'overlap', left: 50, top: 105, width: 80, height: 20, targetWidth: 160, hovered: false },
        { key: 'clear', left: 120, top: 100, width: 80, height: 20, targetWidth: 160, hovered: false },
      ],
      90,
      4
    );
    expect(result.map((c) => c.key)).toEqual(['small-hovered', 'primary', 'clear']);
  });

  it('computeAuditPinPosition keeps position:fixed bottom-right targets near their corner', () => {
    const pos = computeAuditPinPosition(
      { top: 730, left: 1120, right: 1260, bottom: 770, width: 140, height: 40 },
      1280,
      800,
      true
    );
    expect(pos.left).toBeGreaterThan(1000);
    expect(pos.top).toBeGreaterThan(680);
  });

  it('extractStyleClipboard omits inherited fontFamily and default solid border on zero-width borders', () => {
    const mockEl = { tagName: 'DIV', style: {} as Partial<CSSStyleDeclaration> };
    const mockWin = {
      getComputedStyle: () =>
        ({
          fontFamily: 'Inter, system-ui, sans-serif',
          fontSize: '16px',
          fontWeight: '600',
          lineHeight: '24px',
          letterSpacing: 'normal',
          color: 'rgb(255, 255, 255)',
          backgroundColor: 'rgb(37, 99, 235)',
          borderWidth: '0px',
          borderStyle: 'solid',
          borderColor: 'rgb(255, 255, 255)',
          borderRadius: '12px',
          boxShadow: 'none',
        }) as unknown as CSSStyleDeclaration,
    };

    const clip = extractStyleClipboard(mockEl, 'Card', mockWin);
    expect(clip.tokens.fontFamily).toBeUndefined();
    expect(clip.tokens.borderStyle).toBeUndefined();
    expect(clip.tokens.borderColor).toBeUndefined();
    expect(clip.tokens.borderWidth).toBeUndefined();
    expect(clip.tokens.fontSize).toBe('16px');
    expect(clip.tokens.backgroundColor).toBe('rgb(37, 99, 235)');
    expect(clip.tokens.borderRadius).toBe('12px');
  });

  it('matchesCommandQuery excludes category header-only matches', () => {
    const cmd = {
      id: 'open-lens',
      label: 'Open Morph Lens',
      description: 'Inspect colors and fonts',
      category: 'Navigation',
      shortcut: 'Alt+L',
      keywords: ['tokens', 'audit'],
    };
    expect(matchesCommandQuery(cmd, 'navigation')).toBe(false);
    expect(matchesCommandQuery(cmd, 'lens')).toBe(true);
    expect(matchesCommandQuery(cmd, 'tokens')).toBe(true);
  });

  it('selectExportQueueCount counts text-only, hidden-section, and layout-swap edits consistently', () => {
    const textEdit = {
      id: 'ed-text',
      vreId: 'v-1',
      enabled: true,
      textDelta: { before: 'Old', after: 'New' },
      styleDeltas: [],
      overrides: {},
      target: {
        component_name: 'Heading',
        source_file: null,
        source_line: null,
        fallback_selector: 'h1',
        props_context: {},
      },
      userIntentNote: '',
      layoutReorder: null,
      motionSpec: null,
      updatedAt: 1,
    } as unknown as EditSession;

    const hiddenEdit = {
      ...textEdit,
      id: 'ed-hide',
      vreId: 'v-2',
      deleted: true,
      textDelta: undefined,
      overrides: { display: 'none' },
    } as unknown as EditSession;

    const state = sessionReducer(INITIAL_SESSION_STATE, {
      type: 'COMMIT_EDITS',
      edits: [textEdit, hiddenEdit],
    });
    expect(selectExportQueueCount(state)).toBe(2);

    const undone = sessionReducer(state, { type: 'UNDO' });
    expect(selectExportQueueCount(undone)).toBe(0);
  });
});
