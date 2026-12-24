import type {
  AncestorNode,
  ComputedBox,
  ContentToPageMessage,
  DesignToken,
  FiberNodeInfo,
  HierarchyNode,
  KeyframeStop,
  OverflowCulprit,
  PageSkeleton,
  PageSkeletonNode,
  PageToContentMessage,
  PointerEffect,
  RuntimeErrorEntry,
  SiblingGuide,
  SourceLocation,
  StackedLayerItem,
  VisualScanSnapshot,
  ZIndexBadge,
} from './types/editor';
import {
  extractCleanElementHtml,
  inferSemanticComponentName,
  resolveEffectiveBackground,
  rgbTupleToHex,
  runUniversalVisualScan,
} from './utils/domScanner';

// Zero external runtime dependencies: pure TypeScript/DOM for MAIN world injection.

interface ReactFiberLike {
  tag?: number;
  type?: unknown;
  elementType?: unknown;
  stateNode?: unknown;
  return?: ReactFiberLike | null;
  child?: ReactFiberLike | null;
  sibling?: ReactFiberLike | null;
  memoizedProps?: Record<string, unknown>;
  pendingProps?: Record<string, unknown>;
  _debugSource?: {
    fileName?: string;
    lineNumber?: number;
    columnNumber?: number;
  };
  _debugOwner?: ReactFiberLike | null;
  _debugStack?: { stack?: string };
}

const HOST_ELEMENT_ID = 'visual-react-editor-root';
const OVERRIDE_STYLE_ID = 'vre-live-overrides';
const GLOBAL_PREVIEW_STYLE_ID = 'vre-global-preview';
const WIREFRAME_STYLE_ID = 'vre-wireframe';
const VIEWPORT_STYLE_ID = 'vre-viewport';
const PUSH_CANVAS_STYLE_ID = 'vre-push-canvas';
const BRIDGE_LOADED_FLAG = '__morphPageBridgeLoaded';

function bootstrapMorphPageBridge(): void {
let isActive = false;
let isPickMode = false;
let idCounter = 0;
let lastHoveredEl: HTMLElement | null = null;
let inlineEditingEl: HTMLElement | null = null;
const elementToVreId = new WeakMap<HTMLElement, string>();
const vreIdToElement = new Map<string, HTMLElement>();
const originalTextMap = new Map<string, string>();
const scrubAnimationMap = new Map<string, { anim: Animation; sig: string }>();
const pointerEffectControllers = new Map<string, AbortController>();
const recentErrors: RuntimeErrorEntry[] = [];
let renderFlashObserver: MutationObserver | null = null;
let renderFlashEnabled = false;
let hmrObserver: MutationObserver | null = null;
let hmrTimer: number | null = null;
let isApplyingBugPreview = false;
const previewStyleBackup = new Map<
  string,
  {
    styles: Array<{ prop: string; value: string; priority: string }>;
    outline: string;
    outlinePriority: string;
    outlineOffset: string;
    outlineOffsetPriority: string;
  }
>();

function recordError(message: string, source?: string): void {
  recentErrors.push({ message: message.slice(0, 300), source, timestamp: Date.now() });
  if (recentErrors.length > 10) recentErrors.shift();
}

const origConsoleError = console.error.bind(console);
console.error = (...args: unknown[]) => {
  try {
    const msg = args.map((a) => (typeof a === 'string' ? a : a instanceof Error ? a.message : JSON.stringify(a))).join(' ');
    if (msg) recordError(msg, 'console.error');
  } catch {
    // Ignore serialization error
  }
  origConsoleError(...args);
};
window.addEventListener('error', (ev) => {
  if (ev.filename && /^(chrome|moz|safari-web)-extension:\/\//.test(ev.filename)) return;
  if (ev.message) recordError(ev.message, ev.filename);
});
window.addEventListener('unhandledrejection', (ev) => {
  const stack = ev.reason instanceof Error ? ev.reason.stack ?? '' : '';
  if (/\b(?:chrome|moz|safari-web)-extension:\/\//.test(stack)) return;
  recordError(String(ev.reason || 'Unhandled promise rejection'), 'unhandledrejection');
});
let activeScrollPreview: {
  vreId: string;
  keyframes: KeyframeStop[];
  easing: string;
  mode: 'view' | 'page';
} | null = null;
let scrollRafId = 0;

function postToContent(msg: PageToContentMessage): void {
  window.postMessage(msg, '*');
}

function getOrAssignVreId(el: HTMLElement): string {
  const existing = el.getAttribute('data-vre-id') || elementToVreId.get(el);
  if (existing) {
    elementToVreId.set(el, existing);
    vreIdToElement.set(existing, el);
    return existing;
  }
  idCounter += 1;
  const id = `vre-${idCounter}`;
  el.setAttribute('data-vre-id', id);
  elementToVreId.set(el, id);
  vreIdToElement.set(id, el);
  return id;
}

function findFiberFromElement(el: HTMLElement): ReactFiberLike | null {
  const keys = Object.keys(el);
  for (let i = 0; i < keys.length; i++) {
    const key = keys[i];
    if (key.startsWith('__reactFiber$') || key.startsWith('__reactInternalInstance$')) {
      return (el as unknown as Record<string, ReactFiberLike>)[key] || null;
    }
  }
  return null;
}

function isInternalWrapper(type: unknown): boolean {
  if (!type) return true;
  if (typeof type === 'symbol') return true;
  if (typeof type === 'object') {
    const obj = type as { $$typeof?: symbol; render?: unknown; type?: unknown };
    const symStr = obj.$$typeof ? String(obj.$$typeof) : '';
    // Skip Context.Provider, Context.Consumer, Fragment, Suspense, StrictMode, Profiler
    if (
      symStr.includes('react.provider') ||
      symStr.includes('react.context') ||
      symStr.includes('react.fragment') ||
      symStr.includes('react.suspense') ||
      symStr.includes('react.strict_mode') ||
      symStr.includes('react.profiler')
    ) {
      return true;
    }
    // ForwardRef or Memo are valid user composite wrappers
    if (symStr.includes('react.forward_ref') || symStr.includes('react.memo')) {
      return false;
    }
    return true;
  }
  return typeof type !== 'function';
}

function getComponentName(fiber: ReactFiberLike): string {
  const type = fiber.type as
    | ((...args: unknown[]) => unknown) & { displayName?: string; name?: string }
    | { displayName?: string; name?: string; render?: { displayName?: string; name?: string }; type?: { displayName?: string; name?: string } }
    | undefined;
  if (!type) return 'AnonymousComponent';
  if (typeof type === 'function') {
    return type.displayName || type.name || 'AnonymousComponent';
  }
  if (typeof type === 'object') {
    if (type.displayName) return type.displayName;
    if (type.render) return type.render.displayName || type.render.name || 'ForwardRef';
    if (type.type) return type.type.displayName || type.type.name || 'MemoComponent';
  }
  return 'AnonymousComponent';
}

function extractSourceLocation(fiber: ReactFiberLike): SourceLocation | null {
  // React 18 _debugSource
  if (fiber._debugSource?.fileName) {
    return {
      fileName: fiber._debugSource.fileName,
      lineNumber: fiber._debugSource.lineNumber ?? 1,
      columnNumber: fiber._debugSource.columnNumber,
    };
  }
  // React 19 _debugStack fallback (parse first user frame if available)
  if (fiber._debugStack?.stack) {
    const lines = fiber._debugStack.stack.split('\n');
    for (const line of lines) {
      const match = line.match(/\(?((?:https?:\/\/|\/|[A-Za-z]:)[^():]+):(\d+):(\d+)\)?/);
      if (match && !match[1].includes('node_modules')) {
        return {
          fileName: match[1],
          lineNumber: parseInt(match[2], 10),
          columnNumber: parseInt(match[3], 10),
        };
      }
    }
  }
  // Walk up _debugOwner briefly for React 19
  let owner = fiber._debugOwner;
  let hops = 0;
  while (owner && hops < 3) {
    if (owner._debugSource?.fileName) {
      return {
        fileName: owner._debugSource.fileName,
        lineNumber: owner._debugSource.lineNumber ?? 1,
        columnNumber: owner._debugSource.columnNumber,
      };
    }
    owner = owner._debugOwner;
    hops += 1;
  }
  return null;
}

function buildFallbackSelector(el: HTMLElement): string {
  if (el.id && !el.id.startsWith('vre-')) {
    return `#${CSS.escape(el.id)}`;
  }
  const parts: string[] = [];
  let current: HTMLElement | null = el;
  let depth = 0;
  while (current && current !== document.body && current !== document.documentElement && depth < 6) {
    const tag = current.tagName.toLowerCase();
    if (current.id && !current.id.startsWith('vre-')) {
      parts.unshift(`#${CSS.escape(current.id)}`);
      break;
    }
    const parent: HTMLElement | null = current.parentElement;
    if (parent) {
      const siblings = Array.from(parent.children).filter((c) => c.tagName === current!.tagName);
      if (siblings.length > 1) {
        const idx = siblings.indexOf(current) + 1;
        parts.unshift(`${tag}:nth-of-type(${idx})`);
      } else {
        const cls = typeof current.className === 'string'
          ? current.className
              .trim()
              .split(/\s+/)
              .filter((c) => c && !c.startsWith('vre-'))
              .slice(0, 2)
              .map((c) => `.${CSS.escape(c)}`)
              .join('')
          : '';
        parts.unshift(`${tag}${cls}`);
      }
    } else {
      parts.unshift(tag);
    }
    current = parent;
    depth += 1;
  }
  return parts.join(' > ') || el.tagName.toLowerCase();
}

function serializeProps(props: Record<string, unknown> | undefined): Record<string, unknown> {
  if (!props || typeof props !== 'object') return {};
  const result: Record<string, unknown> = {};
  const keys = Object.keys(props);
  let count = 0;
  for (let i = 0; i < keys.length && count < 12; i++) {
    const k = keys[i];
    if (k === 'children' || k.startsWith('__') || k === 'ref' || k === 'key') continue;
    const val = props[k];
    if (typeof val === 'string') {
      result[k] = val.length > 80 ? `${val.slice(0, 77)}...` : val;
      count += 1;
    } else if (typeof val === 'number' || typeof val === 'boolean') {
      result[k] = val;
      count += 1;
    } else if (Array.isArray(val) && val.length <= 5) {
      const primitives = val.filter((item) => {
        const it = typeof item;
        return it === 'string' || it === 'number' || it === 'boolean';
      });
      if (primitives.length === val.length) {
        result[k] = primitives;
        count += 1;
      }
    }
  }
  return result;
}

function findFirstDomElement(fiber: ReactFiberLike): HTMLElement | null {
  if (fiber.stateNode instanceof HTMLElement) {
    return fiber.stateNode;
  }
  let child = fiber.child;
  let guard = 0;
  while (child && guard < 40) {
    if (child.stateNode instanceof HTMLElement) {
      return child.stateNode;
    }
    child = child.child;
    guard += 1;
  }
  return null;
}

function computeBox(el: HTMLElement): ComputedBox {
  const rect = el.getBoundingClientRect();
  const cs = window.getComputedStyle(el);
  const parent = el.parentElement;
  const parentCs = parent ? window.getComputedStyle(parent) : null;
  const siblings = parent ? Array.from(parent.children) : [el];

  return {
    rect: {
      top: rect.top,
      left: rect.left,
      width: rect.width,
      height: rect.height,
      right: rect.right,
      bottom: rect.bottom,
    },
    margin: {
      top: cs.marginTop,
      right: cs.marginRight,
      bottom: cs.marginBottom,
      left: cs.marginLeft,
    },
    padding: {
      top: cs.paddingTop,
      right: cs.paddingRight,
      bottom: cs.paddingBottom,
      left: cs.paddingLeft,
    },
    display: cs.display,
    flexDirection: cs.flexDirection,
    justifyContent: cs.justifyContent,
    alignItems: cs.alignItems,
    gap: cs.gap === 'normal' ? '0px' : cs.gap,
    backgroundColor: cs.backgroundColor,
    color: cs.color,
    borderRadius: cs.borderRadius,
    borderWidth: cs.borderWidth,
    borderColor: cs.borderColor,
    boxShadow: cs.boxShadow,
    opacity: cs.opacity,
    fontSize: cs.fontSize,
    fontWeight: cs.fontWeight,
    lineHeight: cs.lineHeight,
    letterSpacing: cs.letterSpacing,
    width: `${Math.round(rect.width)}px`,
    height: `${Math.round(rect.height)}px`,
    parentDisplay: parentCs?.display || 'block',
    parentFlexDirection: parentCs?.flexDirection || 'row',
    siblingIndex: Math.max(0, siblings.indexOf(el)),
    siblingCount: siblings.length,
  };
}

function computeSiblingGuides(el: HTMLElement): SiblingGuide[] {
  const parent = el.parentElement;
  if (!parent) return [];
  const rect = el.getBoundingClientRect();
  const guides: SiblingGuide[] = [];
  const children = Array.from(parent.children).filter(
    (c): c is HTMLElement => c instanceof HTMLElement && c !== el && c.id !== HOST_ELEMENT_ID
  );

  let nearestLeft: { dist: number; sibRect: DOMRect } | null = null;
  let nearestRight: { dist: number; sibRect: DOMRect } | null = null;
  let nearestTop: { dist: number; sibRect: DOMRect } | null = null;
  let nearestBottom: { dist: number; sibRect: DOMRect } | null = null;

  for (const sib of children) {
    const sr = sib.getBoundingClientRect();
    if (sr.width === 0 || sr.height === 0) continue;

    // Horizontal overlap check for top/bottom guides
    const hOverlap = sr.left < rect.right && sr.right > rect.left;
    if (hOverlap) {
      if (sr.bottom <= rect.top) {
        const d = Math.round(rect.top - sr.bottom);
        if (!nearestTop || d < nearestTop.dist) nearestTop = { dist: d, sibRect: sr };
      } else if (sr.top >= rect.bottom) {
        const d = Math.round(sr.top - rect.bottom);
        if (!nearestBottom || d < nearestBottom.dist) nearestBottom = { dist: d, sibRect: sr };
      }
    }

    // Vertical overlap check for left/right guides
    const vOverlap = sr.top < rect.bottom && sr.bottom > rect.top;
    if (vOverlap) {
      if (sr.right <= rect.left) {
        const d = Math.round(rect.left - sr.right);
        if (!nearestLeft || d < nearestLeft.dist) nearestLeft = { dist: d, sibRect: sr };
      } else if (sr.left >= rect.right) {
        const d = Math.round(sr.left - rect.right);
        if (!nearestRight || d < nearestRight.dist) nearestRight = { dist: d, sibRect: sr };
      }
    }
  }

  const midX = rect.left + rect.width / 2;
  const midY = rect.top + rect.height / 2;

  if (nearestTop && nearestTop.dist > 0) {
    guides.push({ direction: 'top', distance: nearestTop.dist, x1: midX, y1: nearestTop.sibRect.bottom, x2: midX, y2: rect.top });
  }
  if (nearestBottom && nearestBottom.dist > 0) {
    guides.push({ direction: 'bottom', distance: nearestBottom.dist, x1: midX, y1: rect.bottom, x2: midX, y2: nearestBottom.sibRect.top });
  }
  if (nearestLeft && nearestLeft.dist > 0) {
    guides.push({ direction: 'left', distance: nearestLeft.dist, x1: nearestLeft.sibRect.right, y1: midY, x2: rect.left, y2: midY });
  }
  if (nearestRight && nearestRight.dist > 0) {
    guides.push({ direction: 'right', distance: nearestRight.dist, x1: rect.right, y1: midY, x2: nearestRight.sibRect.left, y2: midY });
  }

  return guides;
}

function inspectElement(el: HTMLElement): FiberNodeInfo {
  const vreId = getOrAssignVreId(el);
  const startFiber = findFiberFromElement(el);

  let compositeFiber: ReactFiberLike | null = null;
  const hierarchy: HierarchyNode[] = [];

  if (startFiber) {
    let cursor: ReactFiberLike | null | undefined = startFiber;
    let guard = 0;
    while (cursor && guard < 60) {
      if (!isInternalWrapper(cursor.type)) {
        if (!compositeFiber) {
          compositeFiber = cursor;
        }
        const domTarget = findFirstDomElement(cursor);
        const nodeVreId = domTarget ? getOrAssignVreId(domTarget) : vreId;
        const rawName = getComponentName(cursor);
        const displayName =
          rawName.length <= 2 && domTarget
            ? inferSemanticComponentName(domTarget, rawName)
            : rawName;
        hierarchy.unshift({
          componentName: displayName,
          vreId: nodeVreId,
          sourceLocation: extractSourceLocation(cursor),
          fallbackSelector: domTarget ? buildFallbackSelector(domTarget) : buildFallbackSelector(el),
        });
      }
      cursor = cursor.return;
      guard += 1;
    }
  }

  // Deduplicate adjacent identical hierarchy entries
  const compactHierarchy: HierarchyNode[] = [];
  for (const node of hierarchy) {
    const prev = compactHierarchy[compactHierarchy.length - 1];
    if (!prev || prev.vreId !== node.vreId || prev.componentName !== node.componentName) {
      compactHierarchy.push(node);
    }
  }

  const rawReactName = compositeFiber ? getComponentName(compositeFiber) : null;
  const componentName = inferSemanticComponentName(el, rawReactName);
  const propsSnapshot = compositeFiber
    ? serializeProps(compositeFiber.memoizedProps || compositeFiber.pendingProps)
    : {};
  propsSnapshot.__cleanHtml = extractCleanElementHtml(el);
  propsSnapshot.__effectiveBg = rgbTupleToHex(resolveEffectiveBackground(el));

  // Extract direct/leaf text content if the element has no complex child elements
  const hasOnlyTextOrInline = el.children.length === 0;
  const rawText = hasOnlyTextOrInline ? (el.textContent ?? '').trim() : null;
  const textContent = rawText !== null && rawText.length > 0 && rawText.length <= 300 ? rawText : null;

  const ancestors: AncestorNode[] = [];
  let ancEl: HTMLElement | null = el.parentElement;
  while (
    ancEl &&
    ancEl !== document.body &&
    ancEl !== document.documentElement &&
    ancestors.length < 6
  ) {
    const ancFiber = findFiberFromElement(ancEl);
    const ancRawName = ancFiber && !isInternalWrapper(ancFiber.type) ? getComponentName(ancFiber) : null;
    const ancName = inferSemanticComponentName(ancEl, ancRawName && ancRawName.length > 2 ? ancRawName : null);
    ancestors.push({
      vreId: getOrAssignVreId(ancEl),
      componentName: ancName,
      tagName: ancEl.tagName.toLowerCase(),
    });
    ancEl = ancEl.parentElement;
  }

  let instanceCount = 1;
  if (compositeFiber && !detachedVreIds.has(vreId)) {
    const src = extractSourceLocation(compositeFiber);
    const scanRoot = el.parentElement?.parentElement?.parentElement || document.body;
    const candidates = scanRoot.querySelectorAll<HTMLElement>(el.tagName.toLowerCase());
    let matches = 0;
    const limit = Math.min(candidates.length, 120);
    for (let i = 0; i < limit; i++) {
      const c = candidates[i];
      if (isEditorElement(c)) continue;
      const cf = findFiberFromElement(c);
      if (!cf) continue;
      if (src) {
        const cSrc = extractSourceLocation(cf);
        if (cSrc && cSrc.fileName === src.fileName && cSrc.lineNumber === src.lineNumber) {
          matches++;
          continue;
        }
      }
      if (cf.type === compositeFiber.type) matches++;
    }
    if (matches > 1) instanceCount = matches;
  }

  return {
    vreId,
    componentName,
    sourceLocation: compositeFiber ? extractSourceLocation(compositeFiber) : null,
    fallbackSelector: buildFallbackSelector(el),
    propsSnapshot,
    textContent,
    computedBox: computeBox(el),
    hierarchy: compactHierarchy.slice(-6),
    ancestors,
    instanceCount,
    isDetached: detachedVreIds.has(vreId),
    isLocked: lockedVreIds.has(vreId),
    isHidden: hiddenVreIds.has(vreId),
    siblingGuides: computeSiblingGuides(el),
  };
}

const lockedVreIds = new Set<string>();
const hiddenVreIds = new Set<string>();
const detachedVreIds = new Set<string>();
const multiSelectedVreIds = new Set<string>();
const editScopeMap = new Map<string, 'instance' | 'all-instances'>();
const unwrappedBackups = new Map<
  string,
  { parent: HTMLElement; nextSibling: Node | null; wrapper: HTMLElement; children: Node[] }
>();
const groupFlexBackups = new Map<
  string,
  { parent: HTMLElement; wrapper: HTMLElement; children: Node[] }
>();

function getElByVreId(vreId: string): HTMLElement | null {
  return (
    vreIdToElement.get(vreId) ||
    document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`)
  );
}

function queryLayersAtPoint(x: number, y: number): StackedLayerItem[] {
  const els = document.elementsFromPoint(x, y);
  const layers: StackedLayerItem[] = [];
  for (let i = 0; i < els.length && layers.length < 12; i++) {
    const node = els[i];
    if (!(node instanceof HTMLElement)) continue;
    if (isEditorElement(node)) continue;
    if (node === document.body || node === document.documentElement) continue;
    const fiber = findFiberFromElement(node);
    const rawName = fiber && !isInternalWrapper(fiber.type) ? getComponentName(fiber) : null;
    layers.push({
      vreId: getOrAssignVreId(node),
      componentName: inferSemanticComponentName(node, rawName && rawName.length > 2 ? rawName : null),
      tagName: node.tagName.toLowerCase(),
      depth: layers.length,
    });
  }
  return layers;
}

function setLayerLock(vreId: string, locked: boolean): void {
  const el = getElByVreId(vreId);
  if (locked) {
    lockedVreIds.add(vreId);
    if (el) {
      el.setAttribute('data-vre-locked', 'true');
      el.style.setProperty('pointer-events', 'none', 'important');
    }
  } else {
    lockedVreIds.delete(vreId);
    if (el) {
      el.removeAttribute('data-vre-locked');
      el.style.removeProperty('pointer-events');
    }
  }
}

function setLayerVisibility(vreId: string, hidden: boolean): void {
  const el = getElByVreId(vreId);
  if (hidden) {
    hiddenVreIds.add(vreId);
    if (el) {
      el.setAttribute('data-vre-hidden', 'true');
      el.style.setProperty('opacity', '0', 'important');
      el.style.setProperty('pointer-events', 'none', 'important');
    }
  } else {
    hiddenVreIds.delete(vreId);
    if (el) {
      el.removeAttribute('data-vre-hidden');
      el.style.removeProperty('opacity');
      if (!lockedVreIds.has(vreId)) el.style.removeProperty('pointer-events');
    }
  }
}

function ungroupWrapper(vreId: string): void {
  const wrapper = getElByVreId(vreId);
  const parent = wrapper?.parentElement;
  if (!wrapper || !parent || wrapper.children.length === 0) return;
  const children = Array.from(wrapper.childNodes);
  const nextSibling = wrapper.nextSibling;
  unwrappedBackups.set(vreId, { parent, nextSibling, wrapper, children });
  const frag = document.createDocumentFragment();
  for (const child of children) frag.appendChild(child);
  parent.insertBefore(frag, wrapper);
  wrapper.remove();
  const firstEl = children.find((n): n is HTMLElement => n instanceof HTMLElement);
  if (firstEl) {
    postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(firstEl) });
  }
}

function groupInFlex(vreIds: string[], direction: 'row' | 'col' = 'row'): void {
  if (vreIds.length < 2) return;
  const els = vreIds.map(getElByVreId).filter((e): e is HTMLElement => Boolean(e));
  if (els.length < 2) return;
  const parent = els[0].parentElement;
  if (!parent || !els.every((e) => e.parentElement === parent)) return;
  const wrapper = document.createElement('div');
  const groupId = getOrAssignVreId(wrapper);
  wrapper.setAttribute('data-vre-group', 'true');
  wrapper.style.display = 'flex';
  wrapper.style.flexDirection = direction === 'col' ? 'column' : 'row';
  wrapper.style.alignItems = direction === 'col' ? 'stretch' : 'center';
  wrapper.style.gap = '12px';
  parent.insertBefore(wrapper, els[0]);
  for (const el of els) wrapper.appendChild(el);
  groupFlexBackups.set(groupId, { parent, wrapper, children: els });
  postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(wrapper) });
}

function tidyUpSiblings(vreId: string, gapPx = 12): void {
  const el = getElByVreId(vreId);
  if (!el) return;
  const cs = getComputedStyle(el);
  const target = cs.display.includes('flex') || cs.display.includes('grid') ? el : el.parentElement;
  if (!target) return;
  const snapped = Math.max(0, Math.round(gapPx / 4) * 4);
  target.style.setProperty('gap', `${snapped}px`);
  postToContent({
    source: 'morph-page-bridge',
    type: 'REFRESH_BOX',
    payload: {
      vreId: getOrAssignVreId(el),
      computedBox: computeBox(el),
      siblingGuides: computeSiblingGuides(el),
    },
  });
}

function isEditorElement(target: EventTarget | null): boolean {
  if (!(target instanceof Node)) return false;
  const host = document.getElementById(HOST_ELEMENT_ID);
  if (host && (target === host || host.contains(target))) return true;
  const el = target instanceof Element ? target : target.parentElement;
  return Boolean(el?.closest('[data-morph-ignore="true"]'));
}

function handleMouseOver(e: MouseEvent): void {
  if (!isActive || !isPickMode) return;
  if (isEditorElement(e.target)) return;
  const el = e.target instanceof HTMLElement ? e.target : null;
  if (!el || el === document.body || el === document.documentElement) {
    lastHoveredEl = null;
    postToContent({ source: 'morph-page-bridge', type: 'HOVER_NODE', payload: null });
    return;
  }
  if (el === lastHoveredEl) return;
  lastHoveredEl = el;
  postToContent({
    source: 'morph-page-bridge',
    type: 'HOVER_NODE',
    payload: inspectElement(el),
  });
}

function handleClick(e: MouseEvent): void {
  if (!isActive || !isPickMode) return;
  if (isEditorElement(e.target)) return;
  if (inlineEditingEl && (e.target === inlineEditingEl || inlineEditingEl.contains(e.target as Node))) {
    return;
  }
  const el = e.target instanceof HTMLElement ? e.target : null;
  if (!el || el === document.body || el === document.documentElement) return;
  e.preventDefault();
  e.stopPropagation();
  postToContent({
    source: 'morph-page-bridge',
    type: 'SELECT_NODE',
    payload: inspectElement(el),
  });
}

function handleDblClick(e: MouseEvent): void {
  if (!isActive || !isPickMode) return;
  if (isEditorElement(e.target)) return;
  const el = e.target instanceof HTMLElement ? e.target : null;
  if (!el) return;
  e.preventDefault();
  e.stopPropagation();
  if (el.children.length === 0) {
    const vreId = getOrAssignVreId(el);
    startInlineEdit(vreId, 'cursor');
    return;
  }
  const child = el.firstElementChild instanceof HTMLElement ? el.firstElementChild : el;
  postToContent({
    source: 'morph-page-bridge',
    type: 'SELECT_NODE',
    payload: inspectElement(child),
  });
}

function handleContextMenu(e: MouseEvent): void {
  if (!isActive || !isPickMode) return;
  if (isEditorElement(e.target)) return;
  if (inlineEditingEl && (e.target === inlineEditingEl || inlineEditingEl.contains(e.target as Node))) {
    return;
  }
  const el = e.target instanceof HTMLElement ? e.target : null;
  if (!el || el === document.body || el === document.documentElement) return;
  e.preventDefault();
  e.stopPropagation();
  postToContent({
    source: 'morph-page-bridge',
    type: 'CONTEXT_SELECT_NODE',
    payload: inspectElement(el),
    x: e.clientX,
    y: e.clientY,
  });
}

function applyOverrides(rules: Array<{ vreId: string; styles: Record<string, string> }>): void {
  let styleEl = document.getElementById(OVERRIDE_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = OVERRIDE_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  const cssBlocks: string[] = [];
  for (const rule of rules) {
    const entries = Object.entries(rule.styles).filter(([, v]) => v !== '');
    if (entries.length === 0) continue;
    const decls = entries
      .map(([prop, val]) => {
        const kebab = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
        return `  ${kebab}: ${val} !important;`;
      })
      .join('\n');
    cssBlocks.push(`[data-vre-id="${rule.vreId}"] {\n${decls}\n}`);
  }
  styleEl.textContent = cssBlocks.join('\n');
}

function applyGlobalCss(css: string): void {
  const existing = document.getElementById(GLOBAL_PREVIEW_STYLE_ID) as HTMLStyleElement | null;
  if (!css.trim()) {
    existing?.remove();
    return;
  }
  const styleEl = existing || document.createElement('style');
  styleEl.id = GLOBAL_PREVIEW_STYLE_ID;
  styleEl.textContent = css;
  if (!existing) document.head.appendChild(styleEl);
}

function toWaapiFrames(keyframes: KeyframeStop[]): Keyframe[] {
  return keyframes
    .slice()
    .sort((a, b) => a.offset - b.offset)
    .map((kf) => ({
      offset: kf.offset,
      transform: `translate(${kf.translateX}px, ${kf.translateY}px) scale(${kf.scale}) rotate(${kf.rotate}deg)`,
      opacity: kf.opacity,
      ...(kf.blur !== undefined ? { filter: `blur(${kf.blur}px)` } : {}),
      ...(kf.boxShadow ? { boxShadow: kf.boxShadow } : {}),
      ...(kf.backgroundColor ? { backgroundColor: kf.backgroundColor } : {}),
      ...(kf.color ? { color: kf.color } : {}),
    }));
}

function previewAnimation(
  vreId: string,
  keyframes: KeyframeStop[],
  duration: number,
  delay: number,
  easing: string
): void {
  const el = vreIdToElement.get(vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!el || keyframes.length < 2) return;

  // Cancel any active scrub animation so full playback is unobstructed
  clearScrubAnimation(vreId);

  el.animate(toWaapiFrames(keyframes), {
    duration,
    delay,
    easing,
    fill: 'none',
  });
}

function clearScrubAnimation(vreId: string): void {
  const existing = scrubAnimationMap.get(vreId);
  if (existing) {
    existing.anim.cancel();
    scrubAnimationMap.delete(vreId);
  }
}

function scrubAnimation(
  vreId: string,
  keyframes: KeyframeStop[],
  easing: string,
  progress: number | null
): void {
  if (progress === null || keyframes.length < 2) {
    clearScrubAnimation(vreId);
    return;
  }
  const el = vreIdToElement.get(vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!el) return;

  const sig = JSON.stringify({ keyframes, easing });
  let entry = scrubAnimationMap.get(vreId);
  if (!entry || entry.sig !== sig) {
    clearScrubAnimation(vreId);
    const anim = el.animate(toWaapiFrames(keyframes), {
      duration: 1000,
      easing,
      fill: 'both',
    });
    anim.pause();
    entry = { anim, sig };
    scrubAnimationMap.set(vreId, entry);
  }
  const clamped = Math.max(0, Math.min(1, progress));
  entry.anim.currentTime = clamped * 1000;
}

function updateScrollPreviewFrame(): void {
  if (!activeScrollPreview) return;
  const { vreId, keyframes, easing, mode } = activeScrollPreview;
  const el = vreIdToElement.get(vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!el) return;

  let progress = 0;
  if (mode === 'page') {
    const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
    progress = window.scrollY / maxScroll;
  } else {
    const rect = el.getBoundingClientRect();
    const totalTravel = window.innerHeight + rect.height;
    progress = totalTravel > 0 ? (window.innerHeight - rect.top) / totalTravel : 0;
  }
  scrubAnimation(vreId, keyframes, easing, Math.max(0, Math.min(1, progress)));
}

window.addEventListener(
  'scroll',
  () => {
    if (!activeScrollPreview) return;
    if (scrollRafId) cancelAnimationFrame(scrollRafId);
    scrollRafId = requestAnimationFrame(updateScrollPreviewFrame);
  },
  { passive: true, capture: true }
);

function applyText(vreId: string, text: string): void {
  const el = vreIdToElement.get(vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!el) return;
  if (!originalTextMap.has(vreId)) {
    originalTextMap.set(vreId, el.textContent ?? '');
  }
  el.textContent = text;
}

function placeCaretAtEnd(el: HTMLElement): void {
  const range = document.createRange();
  range.selectNodeContents(el);
  range.collapse(false);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
}

function startInlineEdit(
  vreId: string,
  mode: 'cursor' | 'overwrite' | 'backspace',
  initialChar?: string
): void {
  const el = vreIdToElement.get(vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!el) return;
  if (inlineEditingEl === el) return;

  const beforeText = el.textContent ?? '';
  if (!originalTextMap.has(vreId)) {
    originalTextMap.set(vreId, beforeText);
  }

  inlineEditingEl = el;
  const prevOutline = el.style.outline;
  try {
    el.contentEditable = 'plaintext-only';
  } catch {
    el.contentEditable = 'true';
  }
  el.style.outline = 'none';

  if (mode === 'overwrite' && initialChar !== undefined) {
    el.textContent = initialChar;
  } else if (mode === 'backspace') {
    el.textContent = beforeText.slice(0, -1);
  }

  el.focus();
  placeCaretAtEnd(el);

  const cleanup = () => {
    el.removeAttribute('contenteditable');
    el.style.outline = prevOutline;
    el.removeEventListener('keydown', onKeyDown);
    el.removeEventListener('blur', onBlur);
    inlineEditingEl = null;
  };

  const onBlur = () => {
    const nextText = el.textContent ?? '';
    cleanup();
    postToContent({ source: 'morph-page-bridge', type: 'INLINE_EDIT_COMMIT', vreId, text: nextText });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const nextText = el.textContent ?? '';
      cleanup();
      postToContent({ source: 'morph-page-bridge', type: 'INLINE_EDIT_COMMIT', vreId, text: nextText });
    } else if (e.key === 'Escape') {
      e.preventDefault();
      el.textContent = beforeText;
      cleanup();
      postToContent({ source: 'morph-page-bridge', type: 'INLINE_EDIT_CANCEL', vreId });
    }
  };

  el.addEventListener('keydown', onKeyDown);
  el.addEventListener('blur', onBlur);
}

function setWireframe(enabled: boolean): void {
  const existing = document.getElementById(WIREFRAME_STYLE_ID);
  if (!enabled) {
    if (existing) existing.remove();
    return;
  }
  if (!existing) {
    const styleEl = document.createElement('style');
    styleEl.id = WIREFRAME_STYLE_ID;
    styleEl.textContent = `body *:not(#${HOST_ELEMENT_ID}) { outline: 1px dashed rgba(13, 153, 255, 0.28) !important; outline-offset: -1px !important; }`;
    document.head.appendChild(styleEl);
  }
}

function rehydrateTargets(targets: Array<{ vreId: string; selector: string; text?: string }>): void {
  for (const t of targets) {
    let el = vreIdToElement.get(t.vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${t.vreId}"]`);
    if (!el && t.selector) {
      try {
        el = document.querySelector<HTMLElement>(t.selector);
      } catch {
        el = null;
      }
    }
    if (!el) continue;
    el.setAttribute('data-vre-id', t.vreId);
    elementToVreId.set(el, t.vreId);
    vreIdToElement.set(t.vreId, el);
    if (t.text !== undefined) {
      if (!originalTextMap.has(t.vreId)) {
        originalTextMap.set(t.vreId, el.textContent ?? '');
      }
      el.textContent = t.text;
    }
  }
}

function setViewport(width: number | null): void {
  const existing = document.getElementById(VIEWPORT_STYLE_ID);
  if (!width) {
    if (existing) existing.remove();
    return;
  }
  const styleEl = existing || document.createElement('style');
  styleEl.id = VIEWPORT_STYLE_ID;
  styleEl.textContent = `body { max-width: ${width}px !important; margin-left: auto !important; margin-right: auto !important; box-shadow: 0 0 0 1px rgba(13, 153, 255, 0.45) !important; min-height: 100vh !important; }`;
  if (!existing) document.head.appendChild(styleEl);
}

function setCompareMode(active: boolean): void {
  const styleEl = document.getElementById(OVERRIDE_STYLE_ID) as HTMLStyleElement | null;
  if (styleEl) {
    styleEl.disabled = active;
  }
}

function duplicateElement(vreId: string): void {
  const el = vreIdToElement.get(vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!el || !el.parentElement) return;
  const clone = el.cloneNode(true) as HTMLElement;
  clone.removeAttribute('data-vre-id');
  clone.setAttribute('data-vre-clone', 'true');
  el.parentElement.insertBefore(clone, el.nextSibling);
}

const GOOGLE_FONT_URLS: Record<string, string> = {
  Inter: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap',
  'Plus Jakarta Sans': 'https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap',
  'Space Grotesk': 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;600;700&display=swap',
  'JetBrains Mono': 'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500;600;700&display=swap',
  Geist: 'https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600;700&display=swap',
};

function loadFont(fontFamily: string): void {
  const url = GOOGLE_FONT_URLS[fontFamily];
  if (!url) return;
  const id = `vre-font-${fontFamily.toLowerCase().replace(/\s+/g, '-')}`;
  if (document.getElementById(id)) return;
  const link = document.createElement('link');
  link.id = id;
  link.rel = 'stylesheet';
  link.href = url;
  document.head.appendChild(link);
}

function revertAll(): void {
  const styleEl = document.getElementById(OVERRIDE_STYLE_ID);
  if (styleEl) styleEl.remove();
  const globalEl = document.getElementById(GLOBAL_PREVIEW_STYLE_ID);
  if (globalEl) globalEl.remove();
  const wfEl = document.getElementById(WIREFRAME_STYLE_ID);
  if (wfEl) wfEl.remove();
  const vpEl = document.getElementById(VIEWPORT_STYLE_ID);
  if (vpEl) vpEl.remove();
  const pushEl = document.getElementById(PUSH_CANVAS_STYLE_ID);
  if (pushEl) pushEl.remove();
  for (const ac of pointerEffectControllers.values()) {
    ac.abort();
  }
  pointerEffectControllers.clear();
  document.querySelectorAll('[data-vre-clone="true"]').forEach((node) => node.remove());
  for (const [vreId, origText] of originalTextMap.entries()) {
    const el = vreIdToElement.get(vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
    if (el) el.textContent = origText;
  }
  originalTextMap.clear();
  for (const id of Array.from(lockedVreIds)) setLayerLock(id, false);
  for (const id of Array.from(hiddenVreIds)) setLayerVisibility(id, false);
  detachedVreIds.clear();
  multiSelectedVreIds.clear();
  editScopeMap.clear();
  for (const backup of unwrappedBackups.values()) {
    for (const child of backup.children) backup.wrapper.appendChild(child);
    backup.parent.insertBefore(backup.wrapper, backup.nextSibling);
  }
  unwrappedBackups.clear();
  for (const backup of groupFlexBackups.values()) {
    const frag = document.createDocumentFragment();
    for (const child of backup.children) frag.appendChild(child);
    backup.parent.insertBefore(frag, backup.wrapper);
    backup.wrapper.remove();
  }
  groupFlexBackups.clear();
  clearAllBugPreviews();
}

function camelToKebab(prop: string): string {
  if (prop.startsWith('--')) return prop;
  return prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

function applyBugFixPreview(vreId: string, fixedCss: Record<string, string>, enabled: boolean): void {
  const el =
    vreIdToElement.get(vreId) ||
    document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!el) return;

  isApplyingBugPreview = true;
  try {
    if (!enabled) {
      const backup = previewStyleBackup.get(vreId);
      if (backup) {
        for (const item of backup.styles) {
          if (item.value) {
            el.style.setProperty(item.prop, item.value, item.priority);
          } else {
            el.style.removeProperty(item.prop);
          }
        }
        if (backup.outline) {
          el.style.setProperty('outline', backup.outline, backup.outlinePriority);
        } else {
          el.style.removeProperty('outline');
        }
        if (backup.outlineOffset) {
          el.style.setProperty('outline-offset', backup.outlineOffset, backup.outlineOffsetPriority);
        } else {
          el.style.removeProperty('outline-offset');
        }
        previewStyleBackup.delete(vreId);
      }
      return;
    }

    if (!previewStyleBackup.has(vreId)) {
      const styles = Object.keys(fixedCss).map((rawProp) => {
        const prop = camelToKebab(rawProp);
        return {
          prop,
          value: el.style.getPropertyValue(prop),
          priority: el.style.getPropertyPriority(prop),
        };
      });
      previewStyleBackup.set(vreId, {
        styles,
        outline: el.style.getPropertyValue('outline'),
        outlinePriority: el.style.getPropertyPriority('outline'),
        outlineOffset: el.style.getPropertyValue('outline-offset'),
        outlineOffsetPriority: el.style.getPropertyPriority('outline-offset'),
      });
    } else {
      const backup = previewStyleBackup.get(vreId)!;
      const recorded = new Set(backup.styles.map((s) => s.prop));
      for (const rawProp of Object.keys(fixedCss)) {
        const prop = camelToKebab(rawProp);
        if (!recorded.has(prop)) {
          backup.styles.push({
            prop,
            value: el.style.getPropertyValue(prop),
            priority: el.style.getPropertyPriority(prop),
          });
        }
      }
    }

    for (const [rawProp, val] of Object.entries(fixedCss)) {
      if (typeof val !== 'string' || !val.trim()) continue;
      el.style.setProperty(camelToKebab(rawProp), val, 'important');
    }
    el.style.setProperty('outline', '2px dashed #10b981', 'important');
    el.style.setProperty('outline-offset', '2px', 'important');
  } finally {
    window.setTimeout(() => {
      isApplyingBugPreview = false;
    }, 0);
  }
}

function clearAllBugPreviews(): void {
  const ids = Array.from(previewStyleBackup.keys());
  for (const id of ids) {
    applyBugFixPreview(id, {}, false);
  }
  previewStyleBackup.clear();
}

function setHmrObserver(enabled: boolean): void {
  if (!enabled) {
    hmrObserver?.disconnect();
    hmrObserver = null;
    if (hmrTimer !== null) {
      window.clearTimeout(hmrTimer);
      hmrTimer = null;
    }
    return;
  }
  if (hmrObserver || !document.body) return;
  hmrObserver = new MutationObserver((mutations) => {
    if (!isActive || isApplyingBugPreview) return;
    let hasPageMutation = false;
    for (let i = 0; i < mutations.length; i++) {
      const m = mutations[i];
      if (m.type === 'attributes' && m.attributeName?.startsWith('data-vre-')) continue;
      const target = m.target instanceof HTMLElement ? m.target : m.target.parentElement;
      if (!target) continue;
      if (
        target.id === HOST_ELEMENT_ID ||
        target.closest(`#${HOST_ELEMENT_ID}`) ||
        target.closest('[data-morph-ignore="true"]')
      ) {
        continue;
      }
      hasPageMutation = true;
      break;
    }
    if (!hasPageMutation) return;
    if (hmrTimer !== null) window.clearTimeout(hmrTimer);
    hmrTimer = window.setTimeout(() => {
      hmrTimer = null;
      if (!isActive || isApplyingBugPreview) return;
      postToContent({ source: 'morph-page-bridge', type: 'HMR_SETTLED', timestamp: Date.now() });
    }, 600);
  });
  hmrObserver.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['class', 'style', 'href', 'src', 'aria-label', 'disabled'],
    characterData: true,
  });
}

window.addEventListener('message', (event: MessageEvent<ContentToPageMessage>) => {
  if (event.source !== window || !event.data || event.data.source !== 'morph-content-script') {
    return;
  }
  const msg = event.data;
  switch (msg.type) {
    case 'SET_ACTIVE':
      isActive = msg.active;
      setHmrObserver(isActive);
      if (!isActive) {
        isPickMode = false;
        lastHoveredEl = null;
        clearAllBugPreviews();
      }
      break;
    case 'SET_PICK_MODE':
      isPickMode = msg.enabled;
      if (!isPickMode) {
        lastHoveredEl = null;
        postToContent({ source: 'morph-page-bridge', type: 'HOVER_NODE', payload: null });
      }
      break;
    case 'RUN_VISUAL_SCAN': {
      postToContent({
        source: 'morph-page-bridge',
        type: 'VISUAL_SCAN_RESULT',
        snapshot: extractVisualScanSnapshot(),
      });
      break;
    }
    case 'SCROLL_TO_VRE_ID': {
      const el =
        vreIdToElement.get(msg.vreId) ||
        document.querySelector<HTMLElement>(`[data-vre-id="${msg.vreId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        const prevOutline = el.style.outline;
        const prevOffset = el.style.outlineOffset;
        el.style.outline = '2px solid #3b82f6';
        el.style.outlineOffset = '3px';
        window.setTimeout(() => {
          el.style.outline = prevOutline;
          el.style.outlineOffset = prevOffset;
        }, 1600);
      }
      break;
    }
    case 'SELECT_BY_VRE_ID': {
      const el =
        vreIdToElement.get(msg.vreId) ||
        document.querySelector<HTMLElement>(`[data-vre-id="${msg.vreId}"]`);
      if (el) {
        postToContent({
          source: 'morph-page-bridge',
          type: 'SELECT_NODE',
          payload: inspectElement(el),
        });
      }
      break;
    }
    case 'REQUEST_REFRESH': {
      const el =
        vreIdToElement.get(msg.vreId) ||
        document.querySelector<HTMLElement>(`[data-vre-id="${msg.vreId}"]`);
      if (el) {
        postToContent({
          source: 'morph-page-bridge',
          type: 'REFRESH_BOX',
          payload: {
            vreId: msg.vreId,
            computedBox: computeBox(el),
            siblingGuides: computeSiblingGuides(el),
          },
        });
      }
      break;
    }
    case 'REQUEST_LIVE_INSPECT': {
      const el =
        vreIdToElement.get(msg.vreId) ||
        document.querySelector<HTMLElement>(`[data-vre-id="${msg.vreId}"]`);
      postToContent({
        source: 'morph-page-bridge',
        type: 'LIVE_INSPECT_RESULT',
        requestId: msg.requestId,
        payload: el
          ? {
              vreId: msg.vreId,
              computedBox: computeBox(el),
              overflow: {
                horizontal: el.scrollWidth > el.clientWidth + 1,
                vertical: el.scrollHeight > el.clientHeight + 1,
              },
              textContent: el.childElementCount === 0 ? (el.textContent ?? null) : null,
            }
          : null,
      });
      break;
    }
    case 'REQUEST_DESIGN_TOKENS': {
      postToContent({
        source: 'morph-page-bridge',
        type: 'DESIGN_TOKENS',
        tokens: harvestDesignTokens(),
      });
      break;
    }
    case 'SET_PUSH_CANVAS': {
      let el = document.getElementById(PUSH_CANVAS_STYLE_ID) as HTMLStyleElement | null;
      if (!msg.enabled || msg.side === 'center') {
        el?.remove();
      } else {
        if (!el) {
          el = document.createElement('style');
          el.id = PUSH_CANVAS_STYLE_ID;
          document.head.appendChild(el);
        }
        el.textContent =
          msg.side === 'right'
            ? `html { width: calc(100% - ${msg.widthPx}px) !important; contain: layout; transition: width 180ms ease-out; }`
            : `html { width: calc(100% - ${msg.widthPx}px) !important; margin-left: ${msg.widthPx}px !important; contain: layout; transition: width 180ms ease-out; }`;
      }
      break;
    }
    case 'SET_LAYOUT_DEBUG': {
      setRenderFlash(msg.renderFlash);
      const zIndices: ZIndexBadge[] = [];
      const overflows: OverflowCulprit[] = [];
      if (msg.zIndexMap || msg.overflowAudit) {
        const all = document.querySelectorAll<HTMLElement>('body *');
        for (let i = 0; i < all.length && (zIndices.length < 30 || overflows.length < 20); i++) {
          const el = all[i];
          if (el.id === HOST_ELEMENT_ID || el.closest(`#${HOST_ELEMENT_ID}`)) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (msg.zIndexMap && zIndices.length < 30) {
            const z = getComputedStyle(el).zIndex;
            if (z && z !== 'auto' && z !== '0') {
              zIndices.push({
                vreId: getOrAssignVreId(el),
                zIndex: z,
                rect: { top: r.top, left: r.left, width: r.width, height: r.height },
              });
            }
          }
          if (msg.overflowAudit && overflows.length < 20 && el.scrollWidth > el.clientWidth + 2) {
            overflows.push({
              vreId: getOrAssignVreId(el),
              componentName: el.tagName.toLowerCase(),
              overflowX: Math.round(el.scrollWidth - el.clientWidth),
              rect: { top: r.top, left: r.left, width: r.width, height: r.height },
            });
          }
        }
      }
      postToContent({
        source: 'morph-page-bridge',
        type: 'LAYOUT_DEBUG_OVERLAYS',
        zIndices,
        overflows,
      });
      break;
    }
    case 'EXTRACT_ASSET': {
      const el = vreIdToElement.get(msg.vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${msg.vreId}"]`);
      if (!el) {
        postToContent({ source: 'morph-page-bridge', type: 'ASSET_EXTRACT_RESULT', kind: 'svg', content: null });
        break;
      }
      const svg = el.tagName.toLowerCase() === 'svg' ? el : el.querySelector('svg');
      if (svg) {
        postToContent({ source: 'morph-page-bridge', type: 'ASSET_EXTRACT_RESULT', kind: 'svg', content: svg.outerHTML });
        break;
      }
      const img = el.tagName.toLowerCase() === 'img' ? (el as HTMLImageElement) : el.querySelector('img');
      postToContent({
        source: 'morph-page-bridge',
        type: 'ASSET_EXTRACT_RESULT',
        kind: 'img',
        content: img?.src || null,
      });
      break;
    }
    case 'REQUEST_RUNTIME_ERRORS': {
      postToContent({ source: 'morph-page-bridge', type: 'RUNTIME_ERRORS', errors: recentErrors.slice() });
      break;
    }
    case 'SET_POINTER_EFFECT': {
      setPointerEffect(msg.vreId, msg.effect);
      break;
    }
    case 'PREVIEW_STAGGER': {
      previewStagger(msg.vreId, msg.delayMs, msg.direction, msg.keyframes, msg.duration, msg.easing);
      break;
    }
    case 'EXTRACT_PAGE_SKELETON': {
      postToContent({
        source: 'morph-page-bridge',
        type: 'PAGE_SKELETON',
        requestId: msg.requestId,
        skeleton: extractPageSkeleton(),
      });
      break;
    }
    case 'APPLY_OVERRIDES':
      applyOverrides(msg.rules);
      break;
    case 'APPLY_GLOBAL_CSS':
      applyGlobalCss(msg.css);
      break;
    case 'APPLY_TEXT':
      applyText(msg.vreId, msg.text);
      break;
    case 'START_INLINE_EDIT':
      startInlineEdit(msg.vreId, msg.mode, msg.initialChar);
      break;
    case 'PREVIEW_ANIMATION':
      previewAnimation(msg.vreId, msg.keyframes, msg.duration, msg.delay, msg.easing);
      break;
    case 'SCRUB_ANIMATION':
      scrubAnimation(msg.vreId, msg.keyframes, msg.easing, msg.progress);
      break;
    case 'SET_SCROLL_PREVIEW':
      if (msg.enabled) {
        activeScrollPreview = {
          vreId: msg.vreId,
          keyframes: msg.keyframes,
          easing: msg.easing,
          mode: msg.mode,
        };
        updateScrollPreviewFrame();
      } else {
        if (activeScrollPreview) {
          clearScrubAnimation(activeScrollPreview.vreId);
        }
        activeScrollPreview = null;
      }
      break;
    case 'SET_WIREFRAME':
      setWireframe(msg.enabled);
      break;
    case 'SET_VIEWPORT':
      setViewport(msg.width);
      break;
    case 'SET_COMPARE':
      setCompareMode(msg.active);
      break;
    case 'DUPLICATE_ELEMENT':
      duplicateElement(msg.vreId);
      break;
    case 'SET_MULTI_SELECT':
      multiSelectedVreIds.clear();
      for (const id of msg.vreIds) multiSelectedVreIds.add(id);
      break;
    case 'SELECT_ANCESTOR': {
      const anc = getElByVreId(msg.vreId);
      if (anc) {
        postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(anc) });
      }
      break;
    }
    case 'QUERY_LAYERS_AT_POINT':
      postToContent({
        source: 'morph-page-bridge',
        type: 'LAYERS_AT_POINT_RESULT',
        layers: queryLayersAtPoint(msg.x, msg.y),
        x: msg.x,
        y: msg.y,
      });
      break;
    case 'SET_EDIT_SCOPE':
      editScopeMap.set(msg.vreId, msg.scope);
      if (msg.scope === 'all-instances') detachedVreIds.delete(msg.vreId);
      break;
    case 'DETACH_INSTANCE': {
      detachedVreIds.add(msg.vreId);
      editScopeMap.set(msg.vreId, 'instance');
      const detEl = getElByVreId(msg.vreId);
      if (detEl) {
        postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(detEl) });
      }
      break;
    }
    case 'UNGROUP_WRAPPER':
      ungroupWrapper(msg.vreId);
      break;
    case 'GROUP_IN_FLEX':
      groupInFlex(msg.vreIds, msg.direction);
      break;
    case 'APPLY_STYLE_SNAPSHOT': {
      const snapEl = getElByVreId(msg.vreId);
      if (snapEl) {
        for (const [k, v] of Object.entries(msg.styles)) {
          snapEl.style.setProperty(camelToKebab(k), v);
        }
        postToContent({
          source: 'morph-page-bridge',
          type: 'REFRESH_BOX',
          payload: {
            vreId: msg.vreId,
            computedBox: computeBox(snapEl),
            siblingGuides: computeSiblingGuides(snapEl),
          },
        });
      }
      break;
    }
    case 'SET_LAYER_LOCK':
      setLayerLock(msg.vreId, msg.locked);
      break;
    case 'SET_LAYER_VISIBILITY':
      setLayerVisibility(msg.vreId, msg.hidden);
      break;
    case 'TIDY_UP_SIBLINGS':
      tidyUpSiblings(msg.vreId, msg.gapPx);
      break;
    case 'LOAD_FONT':
      loadFont(msg.fontFamily);
      break;
    case 'REHYDRATE_TARGETS':
      rehydrateTargets(msg.targets);
      break;
    case 'PREVIEW_BUG_FIX':
      applyBugFixPreview(msg.vreId, msg.fixedCss, msg.enabled);
      break;
    case 'REVERT_ALL':
      revertAll();
      break;
  }
});

function handlePickKeyDown(e: KeyboardEvent): void {
  if (!isActive || !isPickMode || !lastHoveredEl) return;
  if (e.key === 'ArrowUp') {
    const parent = lastHoveredEl.parentElement;
    if (!parent || parent === document.body || parent === document.documentElement || isEditorElement(parent)) {
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    lastHoveredEl = parent;
    postToContent({
      source: 'morph-page-bridge',
      type: 'HOVER_NODE',
      payload: inspectElement(parent),
    });
  }
}

document.addEventListener('mouseover', handleMouseOver, true);
document.addEventListener('click', handleClick, true);
document.addEventListener('dblclick', handleDblClick, true);
document.addEventListener('contextmenu', handleContextMenu, true);
document.addEventListener('keydown', handlePickKeyDown, true);

function flashElement(el: HTMLElement): void {
  if (!renderFlashEnabled || el.id === HOST_ELEMENT_ID || el.closest(`#${HOST_ELEMENT_ID}`)) return;
  const prev = el.style.outline;
  el.style.outline = '2px solid rgba(16, 185, 129, 0.85)';
  window.setTimeout(() => {
    el.style.outline = prev;
  }, 240);
}

function setRenderFlash(enabled: boolean): void {
  renderFlashEnabled = enabled;
  if (!enabled) {
    renderFlashObserver?.disconnect();
    renderFlashObserver = null;
    return;
  }
  if (!renderFlashObserver) {
    renderFlashObserver = new MutationObserver((mutations) => {
      if (!renderFlashEnabled) return;
      const flashed = new Set<HTMLElement>();
      for (const m of mutations) {
        if (m.type === 'attributes' && m.attributeName?.startsWith('data-vre-')) continue;
        const target = m.target instanceof HTMLElement ? m.target : m.target.parentElement;
        if (!target || target.id === HOST_ELEMENT_ID || target.closest(`#${HOST_ELEMENT_ID}`)) continue;
        if (!flashed.has(target)) {
          flashed.add(target);
          flashElement(target);
        }
      }
    });
    renderFlashObserver.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      characterData: true,
    });
  }
}

function setPointerEffect(vreId: string, effect: PointerEffect): void {
  const existing = pointerEffectControllers.get(vreId);
  if (existing) {
    existing.abort();
    pointerEffectControllers.delete(vreId);
  }
  const el = vreIdToElement.get(vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!el || effect === 'none') {
    if (el) {
      el.style.transform = '';
      el.style.backgroundImage = '';
    }
    return;
  }

  const ac = new AbortController();
  pointerEffectControllers.set(vreId, ac);
  const prevTransition = el.style.transition;
  el.style.transition = 'transform 160ms cubic-bezier(0.22, 1, 0.36, 1)';

  el.addEventListener(
    'mousemove',
    (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) return;
      const nx = (e.clientX - r.left) / r.width - 0.5;
      const ny = (e.clientY - r.top) / r.height - 0.5;
      if (effect === 'tilt-3d') {
        el.style.transform = `perspective(800px) rotateX(${(-ny * 14).toFixed(2)}deg) rotateY(${(nx * 14).toFixed(2)}deg) scale(1.02)`;
      } else if (effect === 'magnetic') {
        el.style.transform = `translate(${(nx * 18).toFixed(1)}px, ${(ny * 18).toFixed(1)}px)`;
      } else if (effect === 'spotlight') {
        const px = ((e.clientX - r.left) / r.width) * 100;
        const py = ((e.clientY - r.top) / r.height) * 100;
        el.style.backgroundImage = `radial-gradient(240px circle at ${px.toFixed(1)}% ${py.toFixed(1)}%, rgba(99, 102, 241, 0.22), transparent 70%)`;
      }
    },
    { signal: ac.signal }
  );

  el.addEventListener(
    'mouseleave',
    () => {
      el.style.transform = '';
      if (effect === 'spotlight') el.style.backgroundImage = '';
    },
    { signal: ac.signal }
  );

  ac.signal.addEventListener('abort', () => {
    el.style.transform = '';
    el.style.transition = prevTransition;
    if (effect === 'spotlight') el.style.backgroundImage = '';
  });
}

function previewStagger(
  vreId: string,
  delayMs: number,
  direction: 'first-to-last' | 'center-out' | 'random',
  keyframes: KeyframeStop[],
  duration: number,
  easing: string
): void {
  const parent = vreIdToElement.get(vreId) || document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!parent || keyframes.length < 2) return;
  const children = Array.from(parent.children).filter(
    (c): c is HTMLElement => c instanceof HTMLElement && c.id !== HOST_ELEMENT_ID
  );
  if (children.length === 0) return;

  const frames = toWaapiFrames(keyframes);
  const mid = (children.length - 1) / 2;
  children.forEach((child, idx) => {
    let order = idx;
    if (direction === 'center-out') order = Math.abs(idx - mid);
    else if (direction === 'random') order = Math.random() * children.length;
    child.animate(frames, {
      duration,
      delay: Math.round(order * delayMs),
      easing,
      fill: 'none',
    });
  });
}

function extractPageSkeleton(): PageSkeleton {
  const nodes: PageSkeletonNode[] = [];
  const candidates = document.querySelectorAll<HTMLElement>(
    'header, nav, main, section, footer, article, aside, h1, h2, [class*="grid"], [class*="card"]'
  );
  let overflowCount = 0;
  for (let i = 0; i < candidates.length && nodes.length < 50; i++) {
    const el = candidates[i];
    if (el.id === HOST_ELEMENT_ID || el.closest(`#${HOST_ELEMENT_ID}`)) continue;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) continue;
    if (el.scrollWidth > el.clientWidth + 2) overflowCount += 1;
    const cs = getComputedStyle(el);
    const fiber = findFiberFromElement(el);
    let owner: ReactFiberLike | null = fiber;
    while (owner && isInternalWrapper(owner.type)) {
      owner = owner.return ?? null;
    }
    nodes.push({
      vreId: getOrAssignVreId(el),
      tag: el.tagName.toLowerCase(),
      componentName: owner ? getComponentName(owner) : el.tagName.toLowerCase(),
      display: cs.display,
      childCount: el.childElementCount,
      fontSize: cs.fontSize,
      rect: { top: Math.round(r.top), left: Math.round(r.left), width: Math.round(r.width), height: Math.round(r.height) },
    });
  }
  const h1 = document.querySelector('h1');
  const h1Size = h1 ? parseFloat(getComputedStyle(h1).fontSize) : 32;
  const bodySize = parseFloat(getComputedStyle(document.body).fontSize) || 16;
  return {
    url: window.location.href,
    viewport: { width: window.innerWidth, height: window.innerHeight },
    h1BodyRatio: Number((h1Size / Math.max(1, bodySize)).toFixed(2)),
    overflowCount,
    nodes,
  };
}

function harvestDesignTokens(): DesignToken[] {
  const seen = new Set<string>();
  const tokens: DesignToken[] = [];
  const rootStyle = getComputedStyle(document.documentElement);

  const classifyAndPush = (prop: string, rawVal: string) => {
    const name = prop.trim();
    if (!name.startsWith('--') || seen.has(name)) return;
    if (name.startsWith('--morph-')) return;
    const val = (rawVal || rootStyle.getPropertyValue(name)).trim();
    if (!val) return;
    seen.add(name);
    const lower = val.toLowerCase();
    if (
      lower.startsWith('#') ||
      lower.startsWith('rgb') ||
      lower.startsWith('hsl') ||
      lower.startsWith('oklch') ||
      lower.startsWith('color(') ||
      name.includes('color') ||
      name.includes('bg') ||
      name.includes('primary') ||
      name.includes('accent') ||
      name.includes('surface')
    ) {
      tokens.push({ name, value: val, category: 'color' });
    } else if (name.includes('radius') || name.includes('rounded')) {
      tokens.push({ name, value: val, category: 'radius' });
    } else if (/^-?\d+(?:\.\d+)?(px|rem|em)$/.test(val) && (name.includes('space') || name.includes('spacing') || name.includes('gap'))) {
      tokens.push({ name, value: val, category: 'spacing' });
    }
  };

  try {
    for (let i = 0; i < document.styleSheets.length; i++) {
      const sheet = document.styleSheets[i];
      let rules: CSSRuleList;
      try {
        rules = sheet.cssRules;
      } catch {
        continue; // Cross-origin stylesheet
      }
      for (let j = 0; j < rules.length; j++) {
        const rule = rules[j];
        if (rule instanceof CSSStyleRule && (rule.selectorText === ':root' || rule.selectorText === ':host' || rule.selectorText.includes(':root'))) {
          for (let k = 0; k < rule.style.length; k++) {
            const prop = rule.style[k];
            if (prop.startsWith('--')) {
              classifyAndPush(prop, rule.style.getPropertyValue(prop));
            }
          }
        }
      }
    }
  } catch {
    // Ignore stylesheet traversal errors
  }

  return tokens.slice(0, 48);
}

function resolveSourceLocationForVreId(vreId?: string): SourceLocation | null {
  if (!vreId) return null;
  const el =
    vreIdToElement.get(vreId) ||
    document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!el) return null;
  const fiber = findFiberFromElement(el);
  if (!fiber) return null;
  let owner: ReactFiberLike | null = fiber;
  while (owner && isInternalWrapper(owner.type)) {
    owner = owner.return ?? null;
  }
  return extractSourceLocation(owner ?? fiber) ?? extractSourceLocation(fiber);
}

function extractVisualScanSnapshot(): VisualScanSnapshot {
  const snapshot = runUniversalVisualScan({
    getOrAssignVreId,
    getFiberComponent: (el) => {
      const fiber = findFiberFromElement(el);
      let owner: ReactFiberLike | null = fiber;
      while (owner && isInternalWrapper(owner.type)) {
        owner = owner.return ?? null;
      }
      const parentFiber = el.parentElement ? findFiberFromElement(el.parentElement) : null;
      let parentOwner: ReactFiberLike | null = parentFiber;
      while (parentOwner && isInternalWrapper(parentOwner.type)) {
        parentOwner = parentOwner.return ?? null;
      }
      return {
        reactName: owner ? getComponentName(owner) : null,
        isComponentRoot: Boolean(owner && owner !== parentOwner),
      };
    },
  });

  // Enrich scanned regions and audit issues with React Fiber _debugSource line pinning
  const regionSourceMap = new Map<string, SourceLocation | null>();
  for (const region of snapshot.regions) {
    const loc = resolveSourceLocationForVreId(region.vreId);
    region.sourceLocation = loc;
    regionSourceMap.set(region.vreId, loc);
  }
  for (const issue of snapshot.auditIssues) {
    if (issue.vreId) {
      issue.sourceLocation = regionSourceMap.has(issue.vreId)
        ? regionSourceMap.get(issue.vreId) ?? null
        : resolveSourceLocationForVreId(issue.vreId);
    }
  }

  return snapshot;
}

const hasReact =
  Boolean((window as unknown as Record<string, unknown>).__REACT_DEVTOOLS_GLOBAL_HOOK__) ||
  Boolean(document.querySelector('[data-reactroot], #root, #__next'));

postToContent({ source: 'morph-page-bridge', type: 'BRIDGE_READY', hasReact });
}

if (!(window as unknown as Record<string, unknown>)[BRIDGE_LOADED_FLAG]) {
  (window as unknown as Record<string, unknown>)[BRIDGE_LOADED_FLAG] = true;
  bootstrapMorphPageBridge();
} else {
  const hasReact =
    Boolean((window as unknown as Record<string, unknown>).__REACT_DEVTOOLS_GLOBAL_HOOK__) ||
    Boolean(document.querySelector('[data-reactroot], #root, #__next'));
  window.postMessage(
    { source: 'morph-page-bridge', type: 'BRIDGE_READY', hasReact } satisfies PageToContentMessage,
    '*'
  );
}

