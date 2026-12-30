import fs from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const ROOT = path.resolve(__dirname, '../../..');
const readRepoFile = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function srgbToLinear(channel: number): number {
  const c = channel / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function parseColorToRgb(raw: string): [number, number, number] {
  const v = raw.trim();
  if (v.startsWith('#')) {
    const h = v.slice(1);
    const full = h.length === 3 ? h.split('').map((ch) => ch + ch).join('') : h;
    return [
      parseInt(full.slice(0, 2), 16),
      parseInt(full.slice(2, 4), 16),
      parseInt(full.slice(4, 6), 16),
    ];
  }
  const nums = v.split(/\s+/).map(Number);
  if (nums.length === 3 && nums.every((n) => Number.isFinite(n))) {
    return [nums[0], nums[1], nums[2]];
  }
  throw new Error(`Unsupported color token value: ${raw}`);
}

function contrastRatio(fgRaw: string, bgRaw: string): number {
  const lum = (raw: string) => {
    const [r, g, b] = parseColorToRgb(raw);
    return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
  };
  const l1 = Math.max(lum(fgRaw), lum(bgRaw));
  const l2 = Math.min(lum(fgRaw), lum(bgRaw));
  return (l1 + 0.05) / (l2 + 0.05);
}

function parseCssVars(cssBlock: string): Record<string, string> {
  const vars: Record<string, string> = {};
  const re = /(--[a-z0-9-]+)\s*:\s*([^;]+);/gi;
  let match: RegExpExecArray | null;
  while ((match = re.exec(cssBlock)) !== null) {
    vars[match[1]] = match[2].replace(/\/\*[\s\S]*?\*\//g, '').trim();
  }
  return vars;
}

function extractBlock(css: string, selectorRegex: RegExp): string {
  const m = selectorRegex.exec(css);
  if (!m) throw new Error(`Block not found for ${selectorRegex}`);
  const start = css.indexOf('{', m.index);
  let depth = 0;
  for (let i = start; i < css.length; i++) {
    if (css[i] === '{') depth++;
    if (css[i] === '}') {
      depth--;
      if (depth === 0) return css.slice(start + 1, i);
    }
  }
  throw new Error(`Unclosed block for ${selectorRegex}`);
}

// Lightweight React hook harness so we execute the real hook implementations in Node Vitest.
const hookState = vi.hoisted(() => ({
  values: [] as unknown[],
  cursor: 0,
  refs: [] as Array<{ current: unknown }>,
  refCursor: 0,
  effectCursor: 0,
  effectDeps: [] as Array<readonly unknown[] | undefined>,
  cleanups: [] as Array<(() => void) | undefined>,
  pendingEffects: [] as Array<{ slot: number; fn: () => void | (() => void); deps?: readonly unknown[] }>,
}));

vi.mock('react', async () => {
  const actual = await vi.importActual<typeof import('react')>('react');
  return {
    ...actual,
    useState: <T,>(initial: T | (() => T)) => {
      const idx = hookState.cursor++;
      if (!(idx in hookState.values)) {
        hookState.values[idx] = typeof initial === 'function' ? (initial as () => T)() : initial;
      }
      const setState = (next: T | ((prev: T) => T)) => {
        const cur = hookState.values[idx] as T;
        hookState.values[idx] = typeof next === 'function' ? (next as (prev: T) => T)(cur) : next;
      };
      return [hookState.values[idx] as T, setState] as const;
    },
    useRef: <T,>(initial: T) => {
      const idx = hookState.refCursor++;
      if (!(idx in hookState.refs)) {
        hookState.refs[idx] = { current: initial };
      }
      return hookState.refs[idx] as { current: T };
    },
    useEffect: (fn: () => void | (() => void), deps?: readonly unknown[]) => {
      const slot = hookState.effectCursor++;
      const prevDeps = hookState.effectDeps[slot];
      const changed =
        !(slot in hookState.effectDeps) ||
        deps === undefined ||
        prevDeps === undefined ||
        deps.length !== prevDeps.length ||
        deps.some((d, i) => !Object.is(d, prevDeps[i]));
      if (changed) {
        hookState.pendingEffects.push({ slot, fn, deps });
      }
    },
  };
});

import { usePrefersReducedMotion } from '../../content/hooks/usePrefersReducedMotion';
import { useDialogFocusTrap } from '../../content/hooks/useDialogFocusTrap';
import { useShortcuts } from '../../content/hooks/useShortcuts';

function resetHookHarness() {
  for (const cleanup of hookState.cleanups.splice(0)) {
    cleanup?.();
  }
  hookState.values = [];
  hookState.cursor = 0;
  hookState.refs = [];
  hookState.refCursor = 0;
  hookState.effectCursor = 0;
  hookState.effectDeps = [];
  hookState.pendingEffects = [];
}

function flushEffects() {
  const pending = hookState.pendingEffects.splice(0);
  for (const { slot, fn, deps } of pending) {
    hookState.cleanups[slot]?.();
    hookState.effectDeps[slot] = deps;
    const cleanup = fn();
    hookState.cleanups[slot] = typeof cleanup === 'function' ? cleanup : undefined;
  }
}

function runHook<T>(fn: () => T): T {
  hookState.cursor = 0;
  hookState.refCursor = 0;
  hookState.effectCursor = 0;
  const result = fn();
  flushEffects();
  return result;
}

describe('M3 design tokens & WCAG 2.2 AA contrast', () => {
  const stylesCss = readRepoFile('src/content/styles.css');
  const darkVars = parseCssVars(extractBlock(stylesCss, /:host\s*\{/));
  const lightVars = parseCssVars(extractBlock(stylesCss, /\[data-theme='light'\]\s*\{/));

  it('passes WCAG 2.2 AA (>= 4.5:1) for all semantic dark and light token pairs', () => {
    const pairs: Array<[string, string, string]> = [
      ['dark --morph-primary-fg on --morph-panel', darkVars['--morph-primary-fg'], darkVars['--morph-panel']],
      ['dark --morph-primary-fg on --morph-input', darkVars['--morph-primary-fg'], darkVars['--morph-input']],
      ['dark --morph-emerald-fg on --morph-panel', darkVars['--morph-emerald-fg'], darkVars['--morph-panel']],
      ['dark --morph-emerald-fg on --morph-input', darkVars['--morph-emerald-fg'], darkVars['--morph-input']],
      ['dark --morph-warning-fg on --morph-panel', darkVars['--morph-warning-fg'], darkVars['--morph-panel']],
      ['dark --morph-danger-fg on --morph-panel', darkVars['--morph-danger-fg'], darkVars['--morph-panel']],
      ['dark --morph-danger-fg on --morph-input', darkVars['--morph-danger-fg'], darkVars['--morph-input']],
      ['dark --morph-text on --morph-panel', darkVars['--morph-text'], darkVars['--morph-panel']],
      ['dark --morph-muted on --morph-panel', darkVars['--morph-muted'], darkVars['--morph-panel']],
      ['dark --morph-subtle on --morph-panel', darkVars['--morph-subtle'], darkVars['--morph-panel']],
      ['light --morph-primary-fg on --morph-panel', lightVars['--morph-primary-fg'], lightVars['--morph-panel']],
      ['light --morph-primary-fg on --morph-input', lightVars['--morph-primary-fg'], lightVars['--morph-input']],
      ['light --morph-primary-fg on --morph-hover', lightVars['--morph-primary-fg'], lightVars['--morph-hover']],
      ['light --morph-emerald-fg on --morph-panel', lightVars['--morph-emerald-fg'], lightVars['--morph-panel']],
      ['light --morph-emerald-fg on --morph-input', lightVars['--morph-emerald-fg'], lightVars['--morph-input']],
      ['light --morph-emerald-fg on --morph-hover', lightVars['--morph-emerald-fg'], lightVars['--morph-hover']],
      ['light --morph-warning-fg on --morph-panel', lightVars['--morph-warning-fg'], lightVars['--morph-panel']],
      ['light --morph-warning-fg on --morph-input', lightVars['--morph-warning-fg'], lightVars['--morph-input']],
      ['light --morph-warning-fg on --morph-hover', lightVars['--morph-warning-fg'], lightVars['--morph-hover']],
      ['light --morph-danger-fg on --morph-panel', lightVars['--morph-danger-fg'], lightVars['--morph-panel']],
      ['light --morph-danger-fg on --morph-input', lightVars['--morph-danger-fg'], lightVars['--morph-input']],
      ['light --morph-danger-fg on --morph-hover', lightVars['--morph-danger-fg'], lightVars['--morph-hover']],
      ['light --morph-text on --morph-panel', lightVars['--morph-text'], lightVars['--morph-panel']],
      ['light --morph-muted on --morph-panel', lightVars['--morph-muted'], lightVars['--morph-panel']],
      ['light --morph-subtle on --morph-panel', lightVars['--morph-subtle'], lightVars['--morph-panel']],
      ['emerald CTA white on --morph-emerald-btn', '#FFFFFF', darkVars['--morph-emerald-btn']],
      ['emerald CTA hover white on --morph-emerald-btn-hover', '#FFFFFF', darkVars['--morph-emerald-btn-hover']],
      ['light emerald CTA white on --morph-emerald-btn', '#FFFFFF', lightVars['--morph-emerald-btn']],
    ];

    for (const [label, fg, bg] of pairs) {
      const ratio = contrastRatio(fg, bg);
      expect(ratio, `${label} (${fg} on ${bg}) was ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('includes light-mode WCAG AA overrides for .text-amber-500, .text-emerald-500, and .text-rose-500', () => {
    const amberMatch = stylesCss.match(/\[data-theme='light'\]\s+\.text-amber-500[\s\S]*?color:\s*rgb\(([\d\s]+)\)/);
    const emeraldMatch = stylesCss.match(/\[data-theme='light'\]\s+\.text-emerald-500[\s\S]*?color:\s*rgb\(([\d\s]+)\)/);
    const roseMatch = stylesCss.match(/\[data-theme='light'\]\s+\.text-rose-500[\s\S]*?color:\s*rgb\(([\d\s]+)\)/);
    expect(amberMatch).not.toBeNull();
    expect(emeraldMatch).not.toBeNull();
    expect(roseMatch).not.toBeNull();
    expect(contrastRatio(amberMatch![1], lightVars['--morph-hover'])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(emeraldMatch![1], lightVars['--morph-hover'])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(roseMatch![1], lightVars['--morph-hover'])).toBeGreaterThanOrEqual(4.5);
  });

  it('ensures PopupSettings input placeholders and PopupHome stale CTA pass WCAG AA (>= 4.5:1)', () => {
    const popupSettings = readRepoFile('src/popup/PopupSettings.tsx');
    const darkInputMatch = popupSettings.match(/'bg-\[(#[0-9A-Fa-f]{6})\][^']*placeholder:text-\[(#[0-9A-Fa-f]{6})\][^']*\[color-scheme:dark\]'/);
    const lightInputMatch = popupSettings.match(/'bg-\[(#[0-9A-Fa-f]{6})\][^']*placeholder:text-\[(#[0-9A-Fa-f]{6})\][^']*\[color-scheme:light\]'/);

    expect(darkInputMatch).not.toBeNull();
    expect(lightInputMatch).not.toBeNull();
    expect(contrastRatio(darkInputMatch![2], darkInputMatch![1])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(lightInputMatch![2], lightInputMatch![1])).toBeGreaterThanOrEqual(4.5);

    const popupHome = readRepoFile('src/popup/PopupHome.tsx');
    const staleMatch = popupHome.match(/bg-\[(#[0-9A-Fa-f]{6})\]\s+text-white/);
    expect(staleMatch).not.toBeNull();
    expect(contrastRatio('#FFFFFF', staleMatch![1])).toBeGreaterThanOrEqual(4.5);
  });

  it('defines distinct expressive and spring motion curves and GPU-only agent halo', () => {
    expect(darkVars['--morph-ease-spring']).toBeDefined();
    expect(darkVars['--morph-ease-expressive']).toBeDefined();
    expect(darkVars['--morph-ease-spring']).not.toBe(darkVars['--morph-ease-expressive']);
    expect(lightVars['--morph-ease-spring']).not.toBe(lightVars['--morph-ease-expressive']);
    expect(darkVars['--morph-dur-fast']).toBe('140ms');
    expect(darkVars['--morph-dur-morph']).toBe('260ms');

    const haloBlock = extractBlock(stylesCss, /\.morph-agent-halo\s*\{/);
    expect(haloBlock).not.toMatch(/\bwidth\s+\d/);
    expect(haloBlock).not.toMatch(/\bheight\s+\d/);
    expect(haloBlock).toMatch(/\btransform\b/);

    const toolPopBlock = extractBlock(stylesCss, /@keyframes morphToolPop\s*\{/);
    const toolPillBlock = extractBlock(stylesCss, /@keyframes morphToolPillSpring\s*\{/);
    expect(toolPopBlock).toMatch(/transform\s*:/);
    expect(toolPillBlock).toMatch(/transform\s*:/);

    expect(stylesCss).toContain('.morph-segmented-indicator');
    expect(stylesCss).toContain('.morph-popover-enter');
    expect(stylesCss).toContain('@starting-style');
    expect(stylesCss).toContain('.morph-applied-shimmer');
    expect(stylesCss).toContain('.morph-view-enter');
    expect(stylesCss).toContain('@supports (animation-timing-function: linear(0, 1))');
  });

  it('configures selector-based darkMode, popup light-mode flash guard, and popup reduced motion', () => {
    const tailwindConfig = readRepoFile('tailwind.config.js');
    expect(tailwindConfig).toMatch(/darkMode:\s*\[\s*'selector'\s*,\s*'\[data-theme="dark"\]'\s*\]/);

    const popupHtml = readRepoFile('popup.html');
    expect(popupHtml).toContain('prefers-color-scheme: light');
    expect(popupHtml).toContain('color-scheme: light dark');
    expect(popupHtml).not.toContain('bg-[#0e0f12]');

    const popupCss = readRepoFile('src/popup/popup.css');
    expect(popupCss).toContain('@media (prefers-reduced-motion: reduce)');
    expect(popupCss.toLowerCase()).toContain('#141518');
    expect(popupCss.toLowerCase()).toContain('#1c1d22');
    expect(popupCss.toLowerCase()).toContain('#25272e');
    expect(popupCss.toLowerCase()).toContain('#f1f0ec');
    expect(popupCss.toLowerCase()).toContain('#faf9f6');
    expect(popupCss.toLowerCase()).toContain('#e6e4de');
  });

  it('wires MorphWindowFrame FLIP, KeycapTooltip semantics, and WaveReveal radial option', () => {
    const frameSrc = readRepoFile('src/content/components/ui/MorphWindowFrame.tsx');
    expect(frameSrc).not.toContain('frostedShellStyle');
    expect(frameSrc).not.toContain('backdropFilter');
    expect(frameSrc).toContain('morph-surface');
    expect(frameSrc).toContain('usePrefersReducedMotion');
    expect(frameSrc).toContain('el.animate(');

    const tooltipSrc = readRepoFile('src/content/components/ui/KeycapTooltip.tsx');
    expect(tooltipSrc).not.toContain('bg-[#14171F]');
    expect(tooltipSrc).toContain('aria-describedby');
    expect(tooltipSrc).toContain("event.key === 'Escape'");
    expect(tooltipSrc).toContain('morph-popover-enter');

    const waveSrc = readRepoFile('src/components/motion/wave-reveal.tsx');
    expect(waveSrc).toContain("revealStyle?: WaveRevealStyle");
    expect(waveSrc).toContain('clipPath: `circle(');
    expect(waveSrc).toContain("from '../../content/hooks/usePrefersReducedMotion'");
  });
});

describe('M3 shared hooks behavior', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    resetHookHarness();
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it('usePrefersReducedMotion returns false safely in SSR (no window)', () => {
    delete (globalThis as { window?: unknown }).window;
    expect(runHook(() => usePrefersReducedMotion())).toBe(false);
  });

  it('usePrefersReducedMotion subscribes to matchMedia change events and cleans up', () => {
    let listener: ((e: MediaQueryListEvent) => void) | null = null;
    const removeEventListener = vi.fn();
    (globalThis as { window?: unknown }).window = {
      matchMedia: vi.fn(() => ({
        matches: true,
        addEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) => {
          listener = cb;
        },
        removeEventListener,
      })),
    };

    expect(runHook(() => usePrefersReducedMotion())).toBe(true);
    expect(listener).not.toBeNull();

    listener!({ matches: false } as MediaQueryListEvent);
    expect(runHook(() => usePrefersReducedMotion())).toBe(false);

    resetHookHarness();
    expect(removeEventListener).toHaveBeenCalledTimes(1);
  });

  it('usePrefersReducedMotion falls back cleanly to legacy addListener/removeListener', () => {
    let listener: ((e: MediaQueryListEvent) => void) | null = null;
    const removeListener = vi.fn();
    (globalThis as { window?: unknown }).window = {
      matchMedia: vi.fn(() => ({
        matches: false,
        addListener: (cb: (e: MediaQueryListEvent) => void) => {
          listener = cb;
        },
        removeListener,
      })),
    };

    expect(runHook(() => usePrefersReducedMotion())).toBe(false);
    listener!({ matches: true } as MediaQueryListEvent);
    expect(runHook(() => usePrefersReducedMotion())).toBe(true);

    resetHookHarness();
    expect(removeListener).toHaveBeenCalledTimes(1);
  });

  it('useDialogFocusTrap traps Tab/Shift+Tab inside a Shadow DOM root, handles Escape, and restores focus', () => {
    const createEl = (name: string) => {
      const attrs = new Map<string, string>();
      const el = {
        name,
        isConnected: true,
        tabIndex: 0,
        focus: vi.fn(() => {
          shadowRoot.activeElement = el as unknown as HTMLElement;
        }),
        hasAttribute: (k: string) => attrs.has(k),
        getAttribute: (k: string) => attrs.get(k) ?? null,
        setAttribute: (k: string, v: string) => {
          attrs.set(k, v);
        },
        removeAttribute: (k: string) => {
          attrs.delete(k);
        },
        closest: () => null,
      };
      return el;
    };

    const opener = createEl('opener');
    const firstBtn = createEl('firstBtn');
    const lastBtn = createEl('lastBtn');
    const listeners = new Map<string, EventListener>();

    const shadowRoot = {
      activeElement: opener as unknown as HTMLElement,
      addEventListener: (type: string, cb: EventListener) => listeners.set(type, cb),
      removeEventListener: (type: string) => listeners.delete(type),
    };

    const container = {
      ...createEl('dialog'),
      getRootNode: () => shadowRoot,
      contains: (node: unknown) => node === firstBtn || node === lastBtn || node === container,
      querySelector: () => null,
      querySelectorAll: () => [firstBtn, lastBtn],
    };

    const onEscape = vi.fn();
    runHook(() =>
      useDialogFocusTrap({ current: container as unknown as HTMLElement }, true, onEscape)
    );

    // Moves initial focus to first focusable inside dialog
    expect(firstBtn.focus).toHaveBeenCalledTimes(1);
    expect(shadowRoot.activeElement).toBe(firstBtn);

    const keyHandler = listeners.get('keydown');
    expect(keyHandler).toBeDefined();

    // Shift+Tab from first wraps to last
    const shiftTabEvent = {
      key: 'Tab',
      shiftKey: true,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as KeyboardEvent;
    keyHandler!(shiftTabEvent);
    expect(shiftTabEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(shadowRoot.activeElement).toBe(lastBtn);

    // Tab from last wraps back to first
    const tabEvent = {
      key: 'Tab',
      shiftKey: false,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as KeyboardEvent;
    keyHandler!(tabEvent);
    expect(tabEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(shadowRoot.activeElement).toBe(firstBtn);

    // Escape calls onEscape and stops propagation
    const escEvent = {
      key: 'Escape',
      shiftKey: false,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as KeyboardEvent;
    keyHandler!(escEvent);
    expect(escEvent.preventDefault).toHaveBeenCalledTimes(1);
    expect(escEvent.stopPropagation).toHaveBeenCalledTimes(1);
    expect(onEscape).toHaveBeenCalledTimes(1);

    // Cleanup removes listener and restores focus to opener
    resetHookHarness();
    expect(listeners.has('keydown')).toBe(false);
    expect(opener.focus).toHaveBeenCalledTimes(1);
    expect(shadowRoot.activeElement).toBe(opener);
  });

  it('passes WCAG AA (>= 4.5:1) for light .morph-pill-active composited over --morph-hover and mirrors reduced motion in styles.css', () => {
    const stylesCss = readRepoFile('src/content/styles.css');
    const lightVars = parseCssVars(extractBlock(stylesCss, /\[data-theme='light'\]\s*\{/));
    const bgMatch = lightVars['--morph-pill-active-bg'].match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?\)/);
    expect(bgMatch).not.toBeNull();
    const alpha = bgMatch![4] !== undefined ? Number(bgMatch![4]) : 1;
    const hoverRgb = parseColorToRgb(lightVars['--morph-hover']);
    const tintRgb = [Number(bgMatch![1]), Number(bgMatch![2]), Number(bgMatch![3])];
    const composited = tintRgb.map((c, i) => Math.round(c * alpha + hoverRgb[i] * (1 - alpha)));
    const ratio = contrastRatio(lightVars['--morph-pill-active-fg'], composited.join(' '));
    expect(ratio, `light .morph-pill-active on --morph-hover was ${ratio.toFixed(2)}:1`).toBeGreaterThanOrEqual(4.5);

    const reducedBlock = extractBlock(stylesCss, /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{/);
    expect(reducedBlock).toContain('*::before');
    expect(reducedBlock).toContain('*::after');
    expect(reducedBlock).toContain('transition-delay: 0ms !important');
    expect(reducedBlock).toContain('.animate-spin');
    expect(reducedBlock).toContain('.animate-pulse');
  });

  it('useDialogFocusTrap preserves focus across re-renders with inline onEscape and ignores disabled [data-autofocus]', () => {
    const createEl = (name: string, opts?: { disabled?: boolean }) => {
      const attrs = new Map<string, string>();
      if (opts?.disabled) attrs.set('disabled', '');
      const el = {
        name,
        isConnected: true,
        tabIndex: opts?.disabled ? -1 : 0,
        focus: vi.fn(() => {
          shadowRoot.activeElement = el as unknown as HTMLElement;
        }),
        hasAttribute: (k: string) => attrs.has(k),
        getAttribute: (k: string) => attrs.get(k) ?? null,
        setAttribute: (k: string, v: string) => attrs.set(k, v),
        removeAttribute: (k: string) => attrs.delete(k),
        closest: () => null,
      };
      return el;
    };

    const opener = createEl('opener');
    const disabledAuto = createEl('disabledAuto', { disabled: true });
    const firstEnabled = createEl('firstEnabled');
    const secondaryBtn = createEl('secondaryBtn');
    const listeners = new Map<string, EventListener>();
    const shadowRoot = {
      activeElement: opener as unknown as HTMLElement,
      addEventListener: (type: string, cb: EventListener) => listeners.set(type, cb),
      removeEventListener: (type: string) => listeners.delete(type),
    };
    const container = {
      ...createEl('dialog'),
      getRootNode: () => shadowRoot,
      contains: (node: unknown) =>
        node === disabledAuto || node === firstEnabled || node === secondaryBtn || node === container,
      querySelector: (sel: string) => (sel === '[data-autofocus]' ? disabledAuto : null),
      querySelectorAll: () => [disabledAuto, firstEnabled, secondaryBtn],
    };

    const ref = { current: container as unknown as HTMLElement };
    runHook(() => useDialogFocusTrap(ref, true, () => {}));

    // Disabled [data-autofocus] must be skipped in favor of firstEnabled
    expect(disabledAuto.focus).not.toHaveBeenCalled();
    expect(shadowRoot.activeElement).toBe(firstEnabled);

    // Move focus to secondary button and re-render with a fresh inline callback
    secondaryBtn.focus();
    const escSpy = vi.fn();
    runHook(() => useDialogFocusTrap(ref, true, () => escSpy()));

    expect(shadowRoot.activeElement).toBe(secondaryBtn);
    expect(firstEnabled.focus).toHaveBeenCalledTimes(1);

    // Latest inline callback must still run on Escape
    const escEvent = {
      key: 'Escape',
      shiftKey: false,
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
    } as unknown as KeyboardEvent;
    listeners.get('keydown')!(escEvent);
    expect(escSpy).toHaveBeenCalledTimes(1);
  });

  it('useShortcuts guards Mod+K and Mod+\\ against modifiers, IME composition, minimized state, and host-page inputs while working inside Morph Shadow DOM', () => {
    const winListeners = new Map<string, EventListener>();
    (globalThis as { window?: unknown }).window = {
      addEventListener: (type: string, cb: EventListener) => winListeners.set(type, cb),
      removeEventListener: (type: string) => winListeners.delete(type),
    };

    const onToggleCommandPalette = vi.fn();
    const onToggleMinimized = vi.fn();

    const mount = (minimized: boolean) =>
      runHook(() =>
        useShortcuts({
          active: true,
          minimized,
          showCommandPalette: false,
          showExport: false,
          hasContextMenu: false,
          selectedNode: null,
          activeEdit: null,
          postToBridge: vi.fn(),
          onToggleMinimized,
          onToggleCommandPalette,
          onCloseCommandPalette: vi.fn(),
          onCloseContextMenu: vi.fn(),
          onCloseExport: vi.fn(),
          onDeselect: vi.fn(),
          onToggleExport: vi.fn(),
          onToggleLayers: vi.fn(),
          onToggleWireframe: vi.fn(),
          onUndo: vi.fn(),
          onRedo: vi.fn(),
          onDeleteSelected: vi.fn(),
          onMoveOffset: vi.fn(),
          onSetTool: vi.fn(),
          onToast: vi.fn(),
        })
      );

    const dispatch = (opts: {
      key: string;
      ctrlKey?: boolean;
      metaKey?: boolean;
      altKey?: boolean;
      shiftKey?: boolean;
      isComposing?: boolean;
      path: unknown[];
    }) => {
      const e = {
        key: opts.key,
        code: '',
        ctrlKey: Boolean(opts.ctrlKey),
        metaKey: Boolean(opts.metaKey),
        altKey: Boolean(opts.altKey),
        shiftKey: Boolean(opts.shiftKey),
        isComposing: Boolean(opts.isComposing),
        repeat: false,
        target: opts.path[0],
        composedPath: () => opts.path,
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
      };
      winListeners.get('keydown')!(e as unknown as Event);
      return e;
    };

    const hostInput = { tagName: 'INPUT', isContentEditable: false, getAttribute: () => null };
    const morphRoot = { id: 'visual-react-editor-root', tagName: 'DIV', isContentEditable: false, getAttribute: () => null };
    const morphInput = { tagName: 'INPUT', isContentEditable: false, getAttribute: () => null };
    const hostDiv = { tagName: 'DIV', isContentEditable: false, getAttribute: () => null };

    mount(false);

    // Ignored: Alt/Shift modifiers, IME composition, host-page inputs
    expect(dispatch({ key: 'k', ctrlKey: true, altKey: true, path: [morphInput, morphRoot] }).preventDefault).not.toHaveBeenCalled();
    expect(dispatch({ key: 'k', ctrlKey: true, shiftKey: true, path: [morphInput, morphRoot] }).preventDefault).not.toHaveBeenCalled();
    expect(dispatch({ key: '\\', ctrlKey: true, altKey: true, path: [morphInput, morphRoot] }).preventDefault).not.toHaveBeenCalled();
    expect(dispatch({ key: 'k', ctrlKey: true, isComposing: true, path: [morphInput, morphRoot] }).preventDefault).not.toHaveBeenCalled();
    expect(dispatch({ key: 'k', ctrlKey: true, path: [hostInput] }).preventDefault).not.toHaveBeenCalled();
    expect(dispatch({ key: '\\', ctrlKey: true, path: [hostInput] }).preventDefault).not.toHaveBeenCalled();
    expect(onToggleCommandPalette).toHaveBeenCalledTimes(0);
    expect(onToggleMinimized).toHaveBeenCalledTimes(0);

    // Allowed: Morph Shadow DOM input
    expect(dispatch({ key: 'k', ctrlKey: true, path: [morphInput, morphRoot] }).preventDefault).toHaveBeenCalledTimes(1);
    expect(dispatch({ key: '\\', ctrlKey: true, path: [morphInput, morphRoot] }).preventDefault).toHaveBeenCalledTimes(1);
    expect(onToggleCommandPalette).toHaveBeenCalledTimes(1);
    expect(onToggleMinimized).toHaveBeenCalledTimes(1);

    // Guarded when minimized: Mod+K must not hijack host page
    mount(true);
    expect(dispatch({ key: 'k', ctrlKey: true, path: [hostDiv] }).preventDefault).not.toHaveBeenCalled();
    expect(onToggleCommandPalette).toHaveBeenCalledTimes(1);
  });
});
