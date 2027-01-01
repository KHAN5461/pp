import type { ComputedBox, HierarchyNode, PseudoStateMode, RectBox, SiblingGuide } from '../../types/editor';

export function computeSiblingGuidesFromRects(
  targetRect: RectBox,
  siblingRects: RectBox[]
): SiblingGuide[] {
  const guides: SiblingGuide[] = [];
  let minLeft = Infinity;
  let minRight = Infinity;
  let minTop = Infinity;
  let minBottom = Infinity;

  let leftGuide: SiblingGuide | null = null;
  let rightGuide: SiblingGuide | null = null;
  let topGuide: SiblingGuide | null = null;
  let bottomGuide: SiblingGuide | null = null;

  for (const sr of siblingRects) {
    if (sr.width === 0 && sr.height === 0) continue;

    const yOverlap = Math.min(targetRect.bottom, sr.bottom) - Math.max(targetRect.top, sr.top);
    const xOverlap = Math.min(targetRect.right, sr.right) - Math.max(targetRect.left, sr.left);

    if (yOverlap > 4) {
      if (sr.right <= targetRect.left + 1) {
        const d = Math.round(targetRect.left - sr.right);
        if (d >= 0 && d < minLeft) {
          minLeft = d;
          const y = Math.round(Math.max(targetRect.top, sr.top) + yOverlap / 2);
          leftGuide = { direction: 'left', distance: d, x1: sr.right, y1: y, x2: targetRect.left, y2: y };
        }
      }
      if (sr.left >= targetRect.right - 1) {
        const d = Math.round(sr.left - targetRect.right);
        if (d >= 0 && d < minRight) {
          minRight = d;
          const y = Math.round(Math.max(targetRect.top, sr.top) + yOverlap / 2);
          rightGuide = { direction: 'right', distance: d, x1: targetRect.right, y1: y, x2: sr.left, y2: y };
        }
      }
    }

    if (xOverlap > 4) {
      if (sr.bottom <= targetRect.top + 1) {
        const d = Math.round(targetRect.top - sr.bottom);
        if (d >= 0 && d < minTop) {
          minTop = d;
          const x = Math.round(Math.max(targetRect.left, sr.left) + xOverlap / 2);
          topGuide = { direction: 'top', distance: d, x1: x, y1: sr.bottom, x2: x, y2: targetRect.top };
        }
      }
      if (sr.top >= targetRect.bottom - 1) {
        const d = Math.round(sr.top - targetRect.bottom);
        if (d >= 0 && d < minBottom) {
          minBottom = d;
          const x = Math.round(Math.max(targetRect.left, sr.left) + xOverlap / 2);
          bottomGuide = { direction: 'bottom', distance: d, x1: x, y1: targetRect.bottom, x2: x, y2: sr.top };
        }
      }
    }
  }

  if (leftGuide) guides.push(leftGuide);
  if (rightGuide) guides.push(rightGuide);
  if (topGuide) guides.push(topGuide);
  if (bottomGuide) guides.push(bottomGuide);
  return guides;
}

export function computeElementSiblingGuides(el: HTMLElement): SiblingGuide[] {
  const parent = el.parentElement;
  if (!parent) return [];
  const r = el.getBoundingClientRect();
  const targetRect: RectBox = {
    top: r.top,
    left: r.left,
    right: r.right,
    bottom: r.bottom,
    width: r.width,
    height: r.height,
  };
  const siblingRects = Array.from(parent.children)
    .filter((sib) => sib !== el)
    .map((sib) => {
      const sr = sib.getBoundingClientRect();
      return {
        top: sr.top,
        left: sr.left,
        right: sr.right,
        bottom: sr.bottom,
        width: sr.width,
        height: sr.height,
      };
    });
  return computeSiblingGuidesFromRects(targetRect, siblingRects);
}

export function buildFallbackHierarchy(
  el: HTMLElement,
  inferName: (node: HTMLElement, reactName?: string | null) => string,
  assignVreId: (node: HTMLElement) => string
): HierarchyNode[] {
  const chain: HierarchyNode[] = [];
  let cur: HTMLElement | null = el;
  let depth = 0;
  while (cur && cur !== document.body && cur !== document.documentElement && depth < 6) {
    const vreId = assignVreId(cur);
    const componentName = inferName(cur, null);
    chain.push({
      componentName,
      vreId,
      sourceLocation: null,
      fallbackSelector: buildDeterministicSelector(cur),
    });
    cur = cur.parentElement;
    depth += 1;
  }
  return chain;
}

export function buildDeterministicSelector(el: HTMLElement): string {
  if (el.id && !el.id.startsWith('vre-') && !el.id.startsWith('morph-')) {
    return `#${escapeCssIdent(el.id)}`;
  }
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  let steps = 0;
  while (cur && cur !== document.body && cur !== document.documentElement && steps < 4) {
    const tag = cur.tagName.toLowerCase();
    if (cur.id && !cur.id.startsWith('vre-') && !cur.id.startsWith('morph-')) {
      parts.unshift(`#${escapeCssIdent(cur.id)}`);
      break;
    }
    const parent: HTMLElement | null = cur.parentElement;
    if (!parent) {
      parts.unshift(tag);
      break;
    }
    const sameTagSiblings = Array.from(parent.children).filter(
      (c) => c.tagName.toLowerCase() === tag
    );
    if (sameTagSiblings.length > 1) {
      const idx = sameTagSiblings.indexOf(cur) + 1;
      parts.unshift(`${tag}:nth-of-type(${Math.max(1, idx)})`);
    } else {
      parts.unshift(tag);
    }
    cur = parent;
    steps += 1;
  }
  return parts.join(' > ') || el.tagName.toLowerCase();
}

export function buildLayoutBadgeText(box: ComputedBox): string | null {
  const disp = box.display.toLowerCase();
  const isGrid = disp.includes('grid');
  const isFlex = disp.includes('flex');
  if (!isGrid && !isFlex) return null;
  const gapVal = box.gap && box.gap !== '0px' && box.gap !== 'normal' ? ` · gap ${box.gap}` : '';
  if (isGrid) {
    return `grid${gapVal}`;
  }
  const dir = box.flexDirection === 'column' ? ' col' : '';
  return `flex${dir}${gapVal}`;
}

export interface PersistedStyleEntry {
  selector: string;
  styles: Record<string, string>;
  text?: string;
}

export interface UndoRedoStack<T> {
  past: T[];
  present: T;
  future: T[];
}

export function createUndoStack<T>(initial: T): UndoRedoStack<T> {
  return { past: [], present: initial, future: [] };
}

export function pushUndoState<T>(stack: UndoRedoStack<T>, next: T, maxDepth = 30): UndoRedoStack<T> {
  const past = [...stack.past, stack.present].slice(-maxDepth);
  return { past, present: next, future: [] };
}

export function stepUndo<T>(stack: UndoRedoStack<T>): UndoRedoStack<T> {
  if (stack.past.length === 0) return stack;
  const previous = stack.past[stack.past.length - 1];
  return {
    past: stack.past.slice(0, -1),
    present: previous,
    future: [stack.present, ...stack.future],
  };
}

export function stepRedo<T>(stack: UndoRedoStack<T>): UndoRedoStack<T> {
  if (stack.future.length === 0) return stack;
  const next = stack.future[0];
  return {
    past: [...stack.past, stack.present],
    present: next,
    future: stack.future.slice(1),
  };
}

/**
 * Escapes a CSS attribute value/identifier safely even in test environments without `CSS.escape`.
 */
export function escapeCssIdent(raw: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(raw);
  }
  let out = '';
  const len = raw.length;
  for (let i = 0; i < len; i++) {
    const code = raw.charCodeAt(i);
    if (code === 0x0000) {
      out += '\\0 ';
    } else if (
      (code >= 0x0001 && code <= 0x001f) ||
      code === 0x007f ||
      (i === 0 && code >= 0x0030 && code <= 0x0039) ||
      (i === 1 && code >= 0x0030 && code <= 0x0039 && raw.charCodeAt(0) === 0x002d)
    ) {
      out += `\\${code.toString(16)} `;
    } else if (i === 0 && len === 1 && code === 0x002d) {
      out += '\\-';
    } else if (
      code >= 0x0080 ||
      code === 0x002d ||
      code === 0x005f ||
      (code >= 0x0030 && code <= 0x0039) ||
      (code >= 0x0041 && code <= 0x005a) ||
      (code >= 0x0061 && code <= 0x007a)
    ) {
      out += raw[i];
    } else {
      out += `\\${raw[i]}`;
    }
  }
  return out;
}

const PRE_TRIM_UNSAFE_CSS_RE = /[\r\n\0\f]/;
const UNSAFE_CSS_VALUE_RE = /[;{}\\\n\r\0\f]|\/\*|\*\//;
const UNSAFE_CSS_DIRECTIVE_RE = /(?:expression\s*\(|javascript:|vbscript:|@import|<\/style)/i;
const UNSAFE_CSS_URL_RE = /url\s*\(\s*['"]?\s*(?:javascript:|vbscript:|data\s*:\s*(?:text\/html|application\/xhtml\+xml|text\/javascript|application\/javascript|image\/svg\+xml))/i;
const SAFE_CSS_PROP_RE = /^(?:--[a-zA-Z0-9-]+|[a-zA-Z-]+)$/;

export const FORBIDDEN_CSS_KEYS: ReadonlySet<string> = new Set([
  'constructor',
  'toString',
  'valueOf',
  'hasOwnProperty',
  '__proto__',
  'prototype',
]);

/**
 * Validates a CSS declaration value against injection/breakout tokens.
 * Returns the trimmed safe value, or `null` if rejected.
 */
export function sanitizeCssDeclarationValue(value: string): string | null {
  if (typeof value !== 'string') return null;
  if (PRE_TRIM_UNSAFE_CSS_RE.test(value)) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (UNSAFE_CSS_VALUE_RE.test(trimmed)) return null;
  if (UNSAFE_CSS_DIRECTIVE_RE.test(trimmed)) return null;
  if (UNSAFE_CSS_URL_RE.test(trimmed)) return null;
  return trimmed;
}

export interface SafeOverrideRuleInput {
  vreId: string;
  styles: Record<string, string>;
  pseudoState?: PseudoStateMode;
  pinned?: boolean;
}

export interface FormatSafeOverrideOptions {
  important?: boolean;
  blockSeparator?: string;
}

/**
 * Shared safe CSS compiler used by page-bridge, studioBridge, and visualAnalyzer.
 * Validates property names against `/^(?:--[a-zA-Z0-9-]+|[a-zA-Z-]+)$/`, blocks
 * Object.prototype keys, sanitizes values via `sanitizeCssDeclarationValue()`,
 * and escapes `vreId` with `escapeCssIdent()`.
 */
export function formatSafeOverrideRulesCss(
  rules: ReadonlyArray<SafeOverrideRuleInput>,
  options?: FormatSafeOverrideOptions
): string {
  const useImportant = options?.important ?? true;
  const blockSeparator = options?.blockSeparator ?? '\n';
  const cssBlocks: string[] = [];

  for (const rule of rules) {
    if (!rule.vreId) continue;
    const decls: string[] = [];
    for (const [prop, rawVal] of Object.entries(rule.styles)) {
      if (FORBIDDEN_CSS_KEYS.has(prop)) continue;
      const kebab = prop.startsWith('--')
        ? prop
        : prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
      if (FORBIDDEN_CSS_KEYS.has(kebab)) continue;
      if (!SAFE_CSS_PROP_RE.test(kebab)) continue;
      const safeVal = sanitizeCssDeclarationValue(rawVal);
      if (safeVal === null) continue;
      decls.push(useImportant ? `  ${kebab}: ${safeVal} !important;` : `  ${kebab}: ${safeVal};`);
    }
    if (decls.length === 0) continue;

    const escapedId = escapeCssIdent(rule.vreId);
    const baseSelector = `[data-vre-id="${escapedId}"]`;
    const state = rule.pseudoState ?? 'default';
    const body = decls.join('\n');

    if (state === 'hover') {
      const sel = rule.pinned ? `${baseSelector}:hover,\n${baseSelector}` : `${baseSelector}:hover`;
      cssBlocks.push(`${sel} {\n${body}\n}`);
    } else if (state === 'focus') {
      const sel = rule.pinned
        ? `${baseSelector}:focus,\n${baseSelector}:focus-visible,\n${baseSelector}`
        : `${baseSelector}:focus,\n${baseSelector}:focus-visible`;
      cssBlocks.push(`${sel} {\n${body}\n}`);
    } else {
      cssBlocks.push(`${baseSelector} {\n${body}\n}`);
    }
  }

  return cssBlocks.join(blockSeparator);
}

/**
 * SPA-safe wrapper around `parent.insertBefore(node, ref)` that guards against
 * disconnected parents or stale sibling references removed by React re-renders.
 */
export function safeInsertBefore(parent: Node | null, node: Node, ref: Node | null): boolean {
  if (!parent || !parent.isConnected) return false;
  const validRef = ref && ref.parentNode === parent ? ref : null;
  try {
    parent.insertBefore(node, validRef);
    return true;
  } catch {
    return false;
  }
}

function isMorphOverlayNode(el: Element): boolean {
  if (el.id === 'visual-react-editor-root') return true;
  if (el.getAttribute?.('data-morph-ignore') === 'true') return true;
  try {
    return Boolean(el.closest?.('#visual-react-editor-root, [data-morph-ignore="true"]'));
  } catch {
    return false;
  }
}

function getAccessibleIframeBody(el: Element): HTMLElement | null {
  if (el.tagName?.toUpperCase() !== 'IFRAME') return null;
  try {
    const iframe = el as HTMLIFrameElement;
    const doc = iframe.contentDocument;
    if (!doc || !doc.body) return null;
    // Accessing location.href verifies same-origin access cleanly
    void doc.location?.href;
    return doc.body;
  } catch {
    return null;
  }
}

/**
 * Walks elements under `root` in document order, piercing open `shadowRoot`s
 * and accessible same-origin `iframe.contentDocument.body` while skipping
 * `#visual-react-editor-root` and `[data-morph-ignore="true"]`.
 */
export function walkVisibleElements(root?: ParentNode): HTMLElement[] {
  const start: ParentNode | undefined =
    root ?? (typeof document !== 'undefined' ? document.body : undefined);
  if (!start) return [];

  const result: HTMLElement[] = [];
  const visited = new Set<object>();

  const visitChildren = (parent: ParentNode): void => {
    if (visited.has(parent)) return;
    visited.add(parent);
    const children = parent.children;
    if (!children) return;
    for (let i = 0; i < children.length; i++) {
      const child = children[i];
      if (!child || typeof child.tagName !== 'string') continue;
      if (child.id === 'visual-react-editor-root') continue;
      if (child.getAttribute?.('data-morph-ignore') === 'true') continue;
      result.push(child as HTMLElement);

      const shadow = (child as HTMLElement).shadowRoot;
      if (shadow && shadow.mode === 'open') {
        visitChildren(shadow);
      }

      const iframeBody = getAccessibleIframeBody(child);
      if (iframeBody) {
        visitChildren(iframeBody);
      }

      visitChildren(child);
    }
  };

  visitChildren(start);
  return result;
}

function searchShadowAndIframesForVreId(root: ParentNode, selector: string, visited: Set<object>): HTMLElement | null {
  if (visited.has(root)) return null;
  visited.add(root);
  const children = root.children;
  if (!children) return null;
  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (!child || typeof child.tagName !== 'string') continue;
    if (child.id === 'visual-react-editor-root') continue;
    if (child.getAttribute?.('data-morph-ignore') === 'true') continue;

    const shadow = (child as HTMLElement).shadowRoot;
    if (shadow && shadow.mode === 'open') {
      try {
        const match = shadow.querySelector<HTMLElement>(selector);
        if (match && !isMorphOverlayNode(match)) return match;
      } catch {
        // Ignore query errors
      }
      const nested = searchShadowAndIframesForVreId(shadow, selector, visited);
      if (nested) return nested;
    }

    const iframeBody = getAccessibleIframeBody(child);
    if (iframeBody) {
      try {
        const match = iframeBody.querySelector<HTMLElement>(selector);
        if (match && !isMorphOverlayNode(match)) return match;
      } catch {
        // Ignore query errors
      }
      const nested = searchShadowAndIframesForVreId(iframeBody, selector, visited);
      if (nested) return nested;
    }

    const nested = searchShadowAndIframesForVreId(child, selector, visited);
    if (nested) return nested;
  }
  return null;
}

/**
 * Safely looks up a host-page element by its `data-vre-id` attribute using `CSS.escape()`.
 * Also pierces open shadow roots and accessible same-origin iframes if not found directly in `root`.
 * Returns `null` if the document is unavailable, the id is empty, or the selector fails.
 */
export function safeQueryVreElement(vreId?: string | null, root?: ParentNode): HTMLElement | null {
  if (!vreId) return null;
  const queryRoot = root ?? (typeof document !== 'undefined' ? document : undefined);
  if (!queryRoot) return null;
  try {
    const escaped = escapeCssIdent(vreId);
    const selector = `[data-vre-id="${escaped}"]`;
    const el = queryRoot.querySelector?.<HTMLElement>(selector) ?? null;
    if (el && !isMorphOverlayNode(el)) return el;
    const searchBase =
      queryRoot === (typeof document !== 'undefined' ? document : null)
        ? document.body ?? document.documentElement
        : queryRoot;
    if (!searchBase) return null;
    return searchShadowAndIframesForVreId(searchBase, selector, new Set<object>());
  } catch {
    return null;
  }
}

/**
 * Safely queries a single host-page element by an arbitrary CSS selector without throwing
 * on Tailwind arbitrary-value class strings (e.g. `w-[320px]`, `bg-black/50`, `sm:px-4`)
 * or malformed selectors. Ignores Morph's own overlay root and ignored nodes.
 */
export function safeQuerySelector(selector?: string | null): HTMLElement | null {
  const trimmed = selector?.trim();
  if (!trimmed || typeof document === 'undefined') return null;
  try {
    const matches = document.querySelectorAll<HTMLElement>(trimmed);
    for (let i = 0; i < matches.length; i++) {
      const candidate = matches[i];
      if (!isMorphOverlayNode(candidate)) return candidate;
    }
    return null;
  } catch {
    return null;
  }
}

