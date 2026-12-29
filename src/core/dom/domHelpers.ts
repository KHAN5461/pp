import type { ComputedBox, HierarchyNode, RectBox, SiblingGuide } from '../../types/editor';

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
    return `#${el.id}`;
  }
  const parts: string[] = [];
  let cur: HTMLElement | null = el;
  let steps = 0;
  while (cur && cur !== document.body && cur !== document.documentElement && steps < 4) {
    const tag = cur.tagName.toLowerCase();
    if (cur.id && !cur.id.startsWith('vre-') && !cur.id.startsWith('morph-')) {
      parts.unshift(`#${cur.id}`);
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
  return raw.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
}

function isMorphOverlayNode(el: Element): boolean {
  return (
    el.id === 'visual-react-editor-root' ||
    Boolean(el.closest?.('#visual-react-editor-root, [data-morph-ignore="true"]'))
  );
}

/**
 * Safely looks up a host-page element by its `data-vre-id` attribute using `CSS.escape()`.
 * Returns `null` if the document is unavailable, the id is empty, or the selector fails.
 */
export function safeQueryVreElement(vreId?: string | null): HTMLElement | null {
  if (!vreId || typeof document === 'undefined') return null;
  try {
    const escaped = escapeCssIdent(vreId);
    const el = document.querySelector<HTMLElement>(`[data-vre-id="${escaped}"]`);
    if (!el || isMorphOverlayNode(el)) return null;
    return el;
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

