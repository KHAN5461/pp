import { afterEach, describe, expect, it, vi } from 'vitest';
import { escapeCssIdent, safeQuerySelector, safeQueryVreElement } from '../../core/dom/domHelpers';

function makeMockElement(id = '', ignored = false): HTMLElement {
  return {
    id,
    closest: (selector: string) => {
      if (ignored && selector.includes('data-morph-ignore')) return {} as Element;
      if (id === 'visual-react-editor-root' && selector.includes('visual-react-editor-root')) {
        return {} as Element;
      }
      return null;
    },
  } as unknown as HTMLElement;
}

describe('domHelpers safe query helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('escapes Tailwind arbitrary values, colons, and slashes in CSS identifiers', () => {
    const escaped = escapeCssIdent('card:sm/w-[320px]');
    expect(escaped).toContain('\\:');
    expect(escaped).toContain('\\/');
    expect(escaped).toContain('\\[');
    expect(escaped).toContain('\\]');
  });

  it('returns null safely for empty ids or when document is unavailable', () => {
    expect(safeQueryVreElement('')).toBeNull();
    expect(safeQueryVreElement(null)).toBeNull();
    expect(safeQueryVreElement('vre-123')).toBeNull();
    expect(safeQuerySelector('div.card')).toBeNull();
    expect(safeQuerySelector('   ')).toBeNull();
  });

  it('queries data-vre-id safely using escaped identifier and skips Morph overlay nodes', () => {
    const hostEl = makeMockElement('host-card');
    const overlayEl = makeMockElement('visual-react-editor-root');
    const ignoredEl = makeMockElement('badge', true);

    const querySelector = vi.fn((sel: string) => {
      if (sel.includes('host\\:1')) return hostEl;
      if (sel.includes('overlay')) return overlayEl;
      if (sel.includes('ignored')) return ignoredEl;
      if (sel.includes('boom')) throw new Error('SyntaxError: invalid selector');
      return null;
    });

    vi.stubGlobal('document', { querySelector });

    expect(safeQueryVreElement('host:1')).toBe(hostEl);
    expect(querySelector).toHaveBeenCalledWith('[data-vre-id="host\\:1"]');
    expect(safeQueryVreElement('overlay')).toBeNull();
    expect(safeQueryVreElement('ignored')).toBeNull();
    expect(safeQueryVreElement('boom')).toBeNull();
  });

  it('handles Tailwind classes and malformed selectors in safeQuerySelector without throwing', () => {
    const overlayEl = makeMockElement('visual-react-editor-root');
    const ignoredEl = makeMockElement('morph-hint', true);
    const liveEl = makeMockElement('real-button');

    const querySelectorAll = vi.fn((sel: string) => {
      if (sel === 'div.w-[320px].bg-black/50.sm:px-4') {
        throw new SyntaxError('Failed to execute querySelectorAll');
      }
      if (sel === 'button') {
        return [overlayEl, ignoredEl, liveEl];
      }
      if (sel === 'div.w-\\[320px\\].bg-black\\/50.sm\\:px-4') {
        return [liveEl];
      }
      return [];
    });

    vi.stubGlobal('document', { querySelectorAll });

    // Unescaped Tailwind selector throws in DOM API -> must return null instead of throwing
    expect(safeQuerySelector('div.w-[320px].bg-black/50.sm:px-4')).toBeNull();
    // Properly escaped Tailwind selector resolves cleanly
    expect(safeQuerySelector('div.w-\\[320px\\].bg-black\\/50.sm\\:px-4')).toBe(liveEl);
    // Skips Morph overlay root and data-morph-ignore nodes to return the live host element
    expect(safeQuerySelector('button')).toBe(liveEl);
  });
});
