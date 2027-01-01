import type {
  AncestorNode,
  ComputedBox,
  ContentToPageMessage,
  DesignToken,
  FiberNodeInfo,
  HierarchyNode,
  OverflowCulprit,
  PageSkeleton,
  PageSkeletonNode,
  PageToContentMessage,
  PseudoStateMode,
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
} from './core/dom/domScanner';
import {
  escapeCssIdent,
  formatSafeOverrideRulesCss,
  safeInsertBefore,
  safeQueryVreElement,
  walkVisibleElements,
} from './core/dom/domHelpers';
import {
  createElementFlasher,
  getSafePostMessageOrigin,
  isElementFlashing,
} from './utils/hardening';
import {
  applyStructuralOpsToDom,
  revertStructuralOpsOnDom,
  type StructuralUndoSnapshot,
} from './core/ai/structuralMorph';

const structuralBatchSnapshots: StructuralUndoSnapshot[] = [];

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

// Guard at the top of the file before any window/document listeners can be attached.
const morphWindow = window as unknown as Record<string, unknown>;
if (morphWindow.__MORPH_BRIDGE_VERSION__ === 1) {
  // Already injected; prevent duplicate capture-phase listeners.
  const hasReact =
    Boolean(morphWindow.__REACT_DEVTOOLS_GLOBAL_HOOK__) ||
    Boolean(document.querySelector('[data-reactroot], #root, #__next'));
  window.postMessage(
    { source: 'morph-page-bridge', type: 'BRIDGE_READY', hasReact } satisfies PageToContentMessage,
    getSafePostMessageOrigin()
  );
} else {
  morphWindow.__MORPH_BRIDGE_VERSION__ = 1;
  morphWindow[BRIDGE_LOADED_FLAG] = true;
  bootstrapMorphPageBridge();
}

function bootstrapMorphPageBridge(): void {
let isActive = false;
let isPickMode = false;
let isActionMode = false;
let isPaused = false;
let hoverRafId: number | null = null;
let pendingHoverEl: HTMLElement | null = null;
let idCounter = 0;
let lastHoveredEl: HTMLElement | null = null;
let inlineEditingEl: HTMLElement | null = null;
type ElementEntry = HTMLElement | WeakRef<HTMLElement>;
const HAS_WEAK_REF = typeof WeakRef === 'function';
const elementToVreId = new WeakMap<HTMLElement, string>();
const vreIdToElement = new Map<string, ElementEntry>();
const originalTextMap = new Map<string, string>();
const recentErrors: RuntimeErrorEntry[] = [];
let renderFlashObserver: MutationObserver | null = null;
let renderFlashEnabled = false;
let sessionNonce: string | null = null;

function setVreElement(vreId: string, el: HTMLElement): void {
  elementToVreId.set(el, vreId);
  vreIdToElement.set(vreId, HAS_WEAK_REF ? new WeakRef(el) : el);
}

function derefVreElement(vreId: string): HTMLElement | null {
  const entry = vreIdToElement.get(vreId);
  if (!entry) return null;
  const el = HAS_WEAK_REF && entry instanceof WeakRef ? entry.deref() : (entry as HTMLElement);
  if (!el || !el.isConnected) {
    vreIdToElement.delete(vreId);
    return null;
  }
  return el;
}

function pruneDisconnectedVreEntries(): void {
  for (const [id] of Array.from(vreIdToElement.entries())) {
    derefVreElement(id);
  }
}

function recordError(message: string, source?: string): void {
  recentErrors.push({ message: message.slice(0, 300), source, timestamp: Date.now() });
  if (recentErrors.length > 10) recentErrors.shift();
}

window.addEventListener('error', (ev) => {
  if (!isActive) return;
  if (ev.filename && /^(chrome|moz|safari-web)-extension:\/\//.test(ev.filename)) return;
  if (ev.message) recordError(ev.message, ev.filename);
});
window.addEventListener('unhandledrejection', (ev) => {
  if (!isActive) return;
  const stack = ev.reason instanceof Error ? ev.reason.stack ?? '' : '';
  if (/\b(?:chrome|moz|safari-web)-extension:\/\//.test(stack)) return;
  recordError(String(ev.reason || 'Unhandled promise rejection'), 'unhandledrejection');
});

function postToContent(msg: PageToContentMessage): void {
  const outgoing =
    sessionNonce !== null && !msg.nonce
      ? ({ ...msg, nonce: sessionNonce } satisfies PageToContentMessage)
      : msg;
  window.postMessage(outgoing, getSafePostMessageOrigin());
}

function getOrAssignVreId(el: HTMLElement): string {
  const existing = el.getAttribute('data-vre-id') || elementToVreId.get(el);
  if (existing) {
    setVreElement(existing, el);
    return existing;
  }
  idCounter += 1;
  const id = `vre-${idCounter}`;
  el.setAttribute('data-vre-id', id);
  setVreElement(id, el);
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
    return `#${escapeCssIdent(el.id)}`;
  }
  const parts: string[] = [];
  let current: HTMLElement | null = el;
  let depth = 0;
  while (current && current !== document.body && current !== document.documentElement && depth < 6) {
    const tag = current.tagName.toLowerCase();
    if (current.id && !current.id.startsWith('vre-')) {
      parts.unshift(`#${escapeCssIdent(current.id)}`);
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
              .map((c) => `.${escapeCssIdent(c)}`)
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

  const children: AncestorNode[] = [];
  const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'meta', 'link', 'template', 'br', 'wbr']);
  for (let i = 0; i < el.children.length && children.length < 12; i++) {
    const ch = el.children[i];
    if (!(ch instanceof HTMLElement)) continue;
    if (isEditorElement(ch)) continue;
    const tag = ch.tagName.toLowerCase();
    if (SKIP_TAGS.has(tag)) continue;
    const chFiber = findFiberFromElement(ch);
    const chRawName = chFiber && !isInternalWrapper(chFiber.type) ? getComponentName(chFiber) : null;
    const chName = inferSemanticComponentName(ch, chRawName && chRawName.length > 2 ? chRawName : null);
    children.push({
      vreId: getOrAssignVreId(ch),
      componentName: chName,
      tagName: tag,
    });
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
    children,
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
type UnwrapBackup =
  | {
      kind: 'wrapper';
      parent: HTMLElement;
      nextSibling: Node | null;
      wrapper: HTMLElement;
      children: Node[];
    }
  | {
      kind: 'leaf';
      target: HTMLElement;
      originalParent: HTMLElement;
      originalNextSibling: Node | null;
    };
const unwrappedBackups = new Map<string, UnwrapBackup>();
const groupFlexBackups = new Map<
  string,
  { wrapperId: string; parent: HTMLElement; nextSibling: Node | null; wrapper: HTMLElement; children: HTMLElement[] }
>();
const duplicateBackups = new Map<
  string,
  { clone: HTMLElement; parent: HTMLElement; nextSibling: Node | null; originalEl: HTMLElement }
>();

function getElByVreId(vreId: string): HTMLElement | null {
  const cached = derefVreElement(vreId);
  if (cached) return cached;
  const found = safeQueryVreElement(vreId);
  if (found && found.isConnected) {
    setVreElement(vreId, found);
    return found;
  }
  return null;
}

function pruneStructuralBackups(): void {
  for (const [id, backup] of Array.from(unwrappedBackups.entries())) {
    const parent = backup.kind === 'wrapper' ? backup.parent : backup.originalParent;
    if (!parent?.isConnected) {
      unwrappedBackups.delete(id);
    }
  }
  for (const [id, backup] of Array.from(groupFlexBackups.entries())) {
    if (!backup.parent?.isConnected) {
      groupFlexBackups.delete(id);
    }
  }
  for (const [id, backup] of Array.from(duplicateBackups.entries())) {
    if (!backup.parent?.isConnected) {
      duplicateBackups.delete(id);
    }
  }
  for (const id of Array.from(originalTextMap.keys())) {
    if (!derefVreElement(id)) {
      originalTextMap.delete(id);
    }
  }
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
  const target = getElByVreId(vreId);
  const parent = target?.parentElement;
  if (!target || !parent) return;

  // Case A: selected node is a wrapper with child elements — unwrap children into parent
  if (target.children.length > 0) {
    const children = Array.from(target.childNodes);
    const nextSibling = target.nextSibling;
    unwrappedBackups.set(vreId, { kind: 'wrapper', parent, nextSibling, wrapper: target, children });
    const frag = document.createDocumentFragment();
    for (const child of children) frag.appendChild(child);
    parent.insertBefore(frag, target);
    target.remove();
    const firstEl = children.find((n): n is HTMLElement => n instanceof HTMLElement);
    if (firstEl) {
      getOrAssignVreId(firstEl);
      postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(firstEl) });
    }
    return;
  }

  // Case B: leaf child inside a non-body wrapper — pop child out right after parent
  const grandParent = parent.parentElement;
  if (parent !== document.body && parent !== document.documentElement && grandParent) {
    if (parent.getAttribute('data-vre-group') === 'true') {
      const parentId = getOrAssignVreId(parent);
      const children = Array.from(parent.childNodes);
      const backup: UnwrapBackup = {
        kind: 'wrapper',
        parent: grandParent,
        nextSibling: parent.nextSibling,
        wrapper: parent,
        children,
      };
      unwrappedBackups.set(parentId, backup);
      unwrappedBackups.set(vreId, backup);
      const frag = document.createDocumentFragment();
      for (const child of children) frag.appendChild(child);
      grandParent.insertBefore(frag, parent);
      parent.remove();
    } else {
      unwrappedBackups.set(vreId, {
        kind: 'leaf',
        target,
        originalParent: parent,
        originalNextSibling: target.nextSibling,
      });
      grandParent.insertBefore(target, parent.nextSibling);
    }
    postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(target) });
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
  const nextSibling = els[0];
  parent.insertBefore(wrapper, els[0]);
  for (const el of els) wrapper.appendChild(el);
  const backup = { wrapperId: groupId, parent, nextSibling, wrapper, children: els };
  groupFlexBackups.set(groupId, backup);
  for (const id of vreIds) {
    groupFlexBackups.set(id, backup);
  }
  postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(wrapper) });
}

function undoStructuralAction(action: 'ungroup' | 'group' | 'duplicate', vreId: string): void {
  if (action === 'ungroup') {
    const backup = unwrappedBackups.get(vreId);
    if (!backup) return;
    if (backup.kind === 'wrapper') {
      if (!backup.parent.isConnected) return;
      for (const child of backup.children) backup.wrapper.appendChild(child);
      if (!safeInsertBefore(backup.parent, backup.wrapper, backup.nextSibling)) return;
      getOrAssignVreId(backup.wrapper);
      postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(backup.wrapper) });
    } else {
      if (!safeInsertBefore(backup.originalParent, backup.target, backup.originalNextSibling)) return;
      postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(backup.target) });
    }
    return;
  }
  if (action === 'group') {
    const backup = groupFlexBackups.get(vreId);
    if (!backup || !backup.parent.isConnected) return;
    const frag = document.createDocumentFragment();
    for (const child of backup.children) frag.appendChild(child);
    if (!safeInsertBefore(backup.parent, frag, backup.wrapper)) return;
    backup.wrapper.remove();
    if (backup.children[0]) {
      postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(backup.children[0]) });
    }
    return;
  }
  if (action === 'duplicate') {
    const backup = duplicateBackups.get(vreId);
    if (!backup) return;
    if (backup.clone.parentNode) backup.clone.remove();
    if (backup.originalEl.isConnected) {
      postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(backup.originalEl) });
    }
  }
}

function redoStructuralAction(action: 'ungroup' | 'group' | 'duplicate', vreId: string): void {
  if (action === 'ungroup') {
    const backup = unwrappedBackups.get(vreId);
    if (!backup) return;
    if (backup.kind === 'wrapper') {
      if (!backup.parent.isConnected) return;
      const frag = document.createDocumentFragment();
      for (const child of backup.children) frag.appendChild(child);
      if (!safeInsertBefore(backup.parent, frag, backup.wrapper)) return;
      backup.wrapper.remove();
      const firstEl = backup.children.find((n): n is HTMLElement => n instanceof HTMLElement);
      if (firstEl) {
        postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(firstEl) });
      }
    } else {
      const gp = backup.originalParent.parentElement;
      if (gp && safeInsertBefore(gp, backup.target, backup.originalParent.nextSibling)) {
        postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(backup.target) });
      }
    }
    return;
  }
  if (action === 'group') {
    const backup = groupFlexBackups.get(vreId);
    if (!backup || !backup.children[0]) return;
    if (!safeInsertBefore(backup.parent, backup.wrapper, backup.children[0])) return;
    for (const child of backup.children) backup.wrapper.appendChild(child);
    postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(backup.wrapper) });
    return;
  }
  if (action === 'duplicate') {
    const backup = duplicateBackups.get(vreId);
    if (!backup) return;
    if (!safeInsertBefore(backup.parent, backup.clone, backup.nextSibling)) return;
    postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(backup.clone) });
  }
}

function tidyUpSiblings(vreId: string, gapPx = 12): void {
  const el = getElByVreId(vreId);
  if (!el) return;
  const cs = getComputedStyle(el);
  const target = cs.display.includes('flex') || cs.display.includes('grid') ? el : el.parentElement;
  if (!target) return;
  const targetCs = getComputedStyle(target);
  const snapped = Math.max(0, Math.round(gapPx / 4) * 4);
  if (!targetCs.display.includes('flex') && !targetCs.display.includes('grid')) {
    target.style.setProperty('display', 'flex');
    target.style.setProperty('flex-direction', 'column');
  }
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
  if (host) {
    let cur: Node | null = target;
    while (cur) {
      if (cur === host || host.contains(cur)) return true;
      const root: Node | null = typeof cur.getRootNode === 'function' ? cur.getRootNode() : null;
      cur = root instanceof ShadowRoot ? root.host : null;
    }
  }
  const el = target instanceof Element ? target : target.parentElement;
  return Boolean(el?.closest?.('[data-morph-ignore="true"]'));
}

function resolveEventTarget(e: Event): HTMLElement | null {
  if (isEditorElement(e.target)) return null;
  const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
  const raw = path.length > 0 ? path[0] : e.target;
  if (isEditorElement(raw)) return null;
  return raw instanceof HTMLElement ? raw : null;
}

function isCrossOriginIframe(el: HTMLElement): boolean {
  if (el.tagName !== 'IFRAME') return false;
  const iframe = el as HTMLIFrameElement;
  try {
    // Accessing contentDocument throws or returns null for cross-origin frames
    if (!iframe.contentDocument) return true;
    void iframe.contentDocument.location.href;
    return false;
  } catch {
    return true;
  }
}

function cancelPendingHover(): void {
  if (hoverRafId !== null) {
    window.cancelAnimationFrame(hoverRafId);
    hoverRafId = null;
  }
  pendingHoverEl = null;
}

function handleMouseOver(e: MouseEvent): void {
  if (!isActive || !isPickMode || isActionMode || isPaused) return;
  const el = resolveEventTarget(e);
  if (!el || el === document.body || el === document.documentElement) {
    cancelPendingHover();
    lastHoveredEl = null;
    postToContent({ source: 'morph-page-bridge', type: 'HOVER_NODE', payload: null });
    return;
  }
  if (el === lastHoveredEl && hoverRafId === null) return;
  pendingHoverEl = el;
  if (hoverRafId !== null) return;
  hoverRafId = window.requestAnimationFrame(() => {
    hoverRafId = null;
    const nextEl = pendingHoverEl;
    pendingHoverEl = null;
    if (!nextEl || !isActive || !isPickMode || isActionMode || isPaused) return;
    if (nextEl === lastHoveredEl) return;
    lastHoveredEl = nextEl;
    postToContent({
      source: 'morph-page-bridge',
      type: 'HOVER_NODE',
      payload: inspectElement(nextEl),
    });
  });
}

function handleClick(e: MouseEvent): void {
  if (!isActive || !isPickMode || isActionMode || isPaused) return;
  const el = resolveEventTarget(e);
  if (inlineEditingEl && el && (el === inlineEditingEl || inlineEditingEl.contains(el))) {
    return;
  }
  if (!el || el === document.body || el === document.documentElement) return;
  if (isCrossOriginIframe(el)) {
    e.preventDefault();
    e.stopPropagation();
    const src = (el as HTMLIFrameElement).src || 'embedded frame';
    postToContent({
      source: 'morph-page-bridge',
      type: 'CROSS_ORIGIN_IFRAME_CLICK',
      src,
      message: 'This iframe is isolated by browser cross-origin security and cannot be edited directly.',
    });
    return;
  }
  e.preventDefault();
  e.stopPropagation();
  postToContent({
    source: 'morph-page-bridge',
    type: 'SELECT_NODE',
    payload: inspectElement(el),
  });
}

function handleDblClick(e: MouseEvent): void {
  if (!isActive || !isPickMode || isActionMode || isPaused) return;
  const el = resolveEventTarget(e);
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
  if (!isActive || !isPickMode || isActionMode || isPaused) return;
  const el = resolveEventTarget(e);
  if (inlineEditingEl && el && (el === inlineEditingEl || inlineEditingEl.contains(el))) {
    return;
  }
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

function applyOverrides(
  rules: Array<{
    vreId: string;
    styles: Record<string, string>;
    pseudoState?: PseudoStateMode;
    pinned?: boolean;
  }>
): void {
  let styleEl = document.getElementById(OVERRIDE_STYLE_ID) as HTMLStyleElement | null;
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = OVERRIDE_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = formatSafeOverrideRulesCss(rules, { important: true });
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

function applyText(vreId: string, text: string): void {
  const el = getElByVreId(vreId);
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
  const el = getElByVreId(vreId);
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

  let finished = false;
  const cleanup = () => {
    if (finished) return;
    finished = true;
    el.removeAttribute('contenteditable');
    el.style.outline = prevOutline;
    el.removeEventListener('keydown', onKeyDown);
    el.removeEventListener('blur', onBlur);
    inlineEditingEl = null;
  };

  const commitOrCancel = (nextText: string) => {
    if (finished) return;
    cleanup();
    if (nextText === beforeText) {
      postToContent({ source: 'morph-page-bridge', type: 'INLINE_EDIT_CANCEL', vreId });
      return;
    }
    postToContent({ source: 'morph-page-bridge', type: 'INLINE_EDIT_COMMIT', vreId, text: nextText });
  };

  const onBlur = () => {
    commitOrCancel(el.textContent ?? '');
  };

  const onKeyDown = (e: KeyboardEvent) => {
    e.stopPropagation();
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      commitOrCancel(el.textContent ?? '');
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (finished) return;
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
    let el = getElByVreId(t.vreId);
    if (!el && t.selector) {
      try {
        el = document.querySelector<HTMLElement>(t.selector);
      } catch {
        el = null;
      }
    }
    if (!el) continue;
    el.setAttribute('data-vre-id', t.vreId);
    setVreElement(t.vreId, el);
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

function duplicateElement(vreId: string, cloneVreId?: string): void {
  const el = getElByVreId(vreId);
  if (!el || !el.parentElement) return;
  const clone = el.cloneNode(true) as HTMLElement;
  clone.removeAttribute('data-vre-id');
  clone.setAttribute('data-vre-clone', 'true');
  const nextSibling = el.nextSibling;
  el.parentElement.insertBefore(clone, nextSibling);
  let assignedId: string;
  if (cloneVreId) {
    clone.setAttribute('data-vre-id', cloneVreId);
    setVreElement(cloneVreId, clone);
    assignedId = cloneVreId;
  } else {
    assignedId = getOrAssignVreId(clone);
  }
  const backup = { clone, parent: el.parentElement, nextSibling, originalEl: el };
  duplicateBackups.set(assignedId, backup);
  duplicateBackups.set(vreId, backup);
  postToContent({ source: 'morph-page-bridge', type: 'SELECT_NODE', payload: inspectElement(clone) });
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
  document.querySelectorAll('[data-vre-clone="true"]').forEach((node) => node.remove());
  for (const [vreId, origText] of originalTextMap.entries()) {
    const el = getElByVreId(vreId);
    if (el) el.textContent = origText;
  }
  originalTextMap.clear();
  for (const id of Array.from(lockedVreIds)) setLayerLock(id, false);
  for (const id of Array.from(hiddenVreIds)) setLayerVisibility(id, false);
  detachedVreIds.clear();
  multiSelectedVreIds.clear();
  editScopeMap.clear();
  for (const backup of new Set(unwrappedBackups.values())) {
    if (backup.kind === 'wrapper') {
      if (!backup.parent.isConnected) continue;
      for (const child of backup.children) backup.wrapper.appendChild(child);
      safeInsertBefore(backup.parent, backup.wrapper, backup.nextSibling);
    } else {
      safeInsertBefore(backup.originalParent, backup.target, backup.originalNextSibling);
    }
  }
  unwrappedBackups.clear();
  for (const backup of new Set(groupFlexBackups.values())) {
    if (!backup.wrapper.parentNode || !backup.parent.isConnected) continue;
    const frag = document.createDocumentFragment();
    for (const child of backup.children) frag.appendChild(child);
    if (safeInsertBefore(backup.parent, frag, backup.wrapper)) {
      backup.wrapper.remove();
    }
  }
  groupFlexBackups.clear();
  duplicateBackups.clear();
  pruneDisconnectedVreEntries();
}

function camelToKebab(prop: string): string {
  if (prop.startsWith('--')) return prop;
  return prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
}

window.addEventListener('message', (event: MessageEvent<ContentToPageMessage>) => {
  if (event.source !== window || !event.data || event.data.source !== 'morph-content-script') {
    return;
  }
  const msg = event.data;
  if (msg.type === 'MORPH_HANDSHAKE') {
    if (!sessionNonce && typeof msg.nonce === 'string' && msg.nonce.length > 0) {
      sessionNonce = msg.nonce;
    } else if (sessionNonce && msg.nonce !== sessionNonce) {
      return;
    }
    const hasReactReady =
      Boolean((window as unknown as Record<string, unknown>).__REACT_DEVTOOLS_GLOBAL_HOOK__) ||
      Boolean(document.querySelector('[data-reactroot], #root, #__next'));
    postToContent({
      source: 'morph-page-bridge',
      type: 'BRIDGE_READY',
      hasReact: hasReactReady,
      nonce: sessionNonce ?? undefined,
    });
    return;
  }
  if (sessionNonce === null || msg.nonce !== sessionNonce) {
    return;
  }
  switch (msg.type) {
    case 'SET_ACTIVE':
      isActive = msg.active;
      if (!isActive) {
        isPickMode = false;
        isActionMode = false;
        isPaused = false;
        cancelPendingHover();
        lastHoveredEl = null;
      }
      break;
    case 'SET_PAUSED':
      isPaused = msg.paused;
      if (isPaused) {
        cancelPendingHover();
        lastHoveredEl = null;
        if (renderFlashObserver) {
          renderFlashObserver.disconnect();
        }
        postToContent({ source: 'morph-page-bridge', type: 'HOVER_NODE', payload: null });
      }
      break;
    case 'SET_INTERACTION_MODE':
      isActionMode = msg.mode === 'action';
      if (isActionMode) {
        cancelPendingHover();
        lastHoveredEl = null;
        postToContent({ source: 'morph-page-bridge', type: 'HOVER_NODE', payload: null });
      }
      break;
    case 'SET_PICK_MODE':
      isPickMode = msg.enabled;
      if (!isPickMode) {
        cancelPendingHover();
        lastHoveredEl = null;
        postToContent({ source: 'morph-page-bridge', type: 'HOVER_NODE', payload: null });
      }
      break;
    case 'HIGHLIGHT_COMPONENT_INSTANCES': {
      const targetName = msg.componentName;
      const matchedRects: Array<{ vreId?: string; top: number; left: number; width: number; height: number }> = [];
      const seenOwners = new Set<ReactFiberLike>();
      if (targetName && targetName !== 'AnonymousComponent') {
        const all = walkVisibleElements(document.body);
        for (let i = 0; i < all.length && matchedRects.length < 60; i++) {
          const el = all[i];
          if (isEditorElement(el)) continue;
          const fiber = findFiberFromElement(el);
          if (!fiber) continue;
          let owner: ReactFiberLike | null = fiber;
          while (owner && isInternalWrapper(owner.type)) {
            owner = owner.return ?? null;
          }
          if (!owner || seenOwners.has(owner)) continue;
          if (getComponentName(owner) !== targetName) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          seenOwners.add(owner);
          matchedRects.push({
            vreId: el.getAttribute('data-vre-id') || elementToVreId.get(el) || undefined,
            top: r.top,
            left: r.left,
            width: r.width,
            height: r.height,
          });
        }
      }
      postToContent({
        source: 'morph-page-bridge',
        type: 'COMPONENT_INSTANCES_RESULT',
        componentName: targetName,
        count: matchedRects.length,
        rects: matchedRects,
      });
      break;
    }
    case 'RUN_VISUAL_SCAN': {
      postToContent({
        source: 'morph-page-bridge',
        type: 'VISUAL_SCAN_RESULT',
        snapshot: extractVisualScanSnapshot(),
      });
      break;
    }
    case 'SCROLL_TO_VRE_ID': {
      const el = getElByVreId(msg.vreId);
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
    case 'SPOTLIGHT_SOURCE_LOCATION': {
      const normTarget = String(msg.fileName || '').replace(/\\/g, '/').replace(/^\.\//, '');
      const targetLine = Number(msg.lineNumber) || 1;
      const targetComp = msg.componentName;
      const all = walkVisibleElements(document.body);
      let bestEl: HTMLElement | null = null;
      let bestScore = Number.POSITIVE_INFINITY;

      for (let i = 0; i < all.length; i++) {
        const el = all[i];
        if (isEditorElement(el)) continue;
        const fiber = findFiberFromElement(el);
        if (!fiber) continue;
        const src = extractSourceLocation(fiber);
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;

        if (src && normTarget) {
          const normSrc = src.fileName.replace(/\\/g, '/').replace(/^\.\//, '');
          const fileMatches =
            normSrc === normTarget ||
            normSrc.endsWith(`/${normTarget}`) ||
            normTarget.endsWith(`/${normSrc}`);
          if (fileMatches) {
            const dist = Math.abs((src.lineNumber || 1) - targetLine);
            if (dist < bestScore) {
              bestScore = dist;
              bestEl = el;
            }
            continue;
          }
        }

        if (!bestEl && targetComp && targetComp !== 'AnonymousComponent') {
          let owner: ReactFiberLike | null = fiber;
          while (owner && isInternalWrapper(owner.type)) {
            owner = owner.return ?? null;
          }
          if (owner && getComponentName(owner) === targetComp) {
            bestEl = el;
            bestScore = 10_000;
          }
        }
      }

      if (bestEl) {
        bestEl.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        const prevOutline = bestEl.style.outline;
        const prevOffset = bestEl.style.outlineOffset;
        bestEl.style.outline = '2px solid #3b82f6';
        bestEl.style.outlineOffset = '3px';
        window.setTimeout(() => {
          if (bestEl) {
            bestEl.style.outline = prevOutline;
            bestEl.style.outlineOffset = prevOffset;
          }
        }, 1600);
      }
      break;
    }
    case 'SELECT_BY_VRE_ID': {
      const el = getElByVreId(msg.vreId);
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
      const el = getElByVreId(msg.vreId);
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
      const el = getElByVreId(msg.vreId);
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
        const all = walkVisibleElements(document.body);
        // Pass 1 (READ ONLY): gather layout rects, zIndex, and scroll overflow metrics
        const zReads: Array<{ el: HTMLElement; zIndex: string; rect: DOMRect }> = [];
        const ovReads: Array<{ el: HTMLElement; overflowX: number; rect: DOMRect }> = [];
        for (let i = 0; i < all.length && (zReads.length < 30 || ovReads.length < 20); i++) {
          const el = all[i];
          if (isEditorElement(el)) continue;
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          if (msg.zIndexMap && zReads.length < 30) {
            const z = getComputedStyle(el).zIndex;
            if (z && z !== 'auto' && z !== '0') {
              zReads.push({ el, zIndex: z, rect: r });
            }
          }
          if (msg.overflowAudit && ovReads.length < 20 && el.scrollWidth > el.clientWidth + 2) {
            ovReads.push({
              el,
              overflowX: Math.round(el.scrollWidth - el.clientWidth),
              rect: r,
            });
          }
        }
        // Pass 2 (WRITE): assign data-vre-id attributes cleanly after all reads complete
        for (const item of zReads) {
          zIndices.push({
            vreId: getOrAssignVreId(item.el),
            zIndex: item.zIndex,
            rect: { top: item.rect.top, left: item.rect.left, width: item.rect.width, height: item.rect.height },
          });
        }
        for (const item of ovReads) {
          overflows.push({
            vreId: getOrAssignVreId(item.el),
            componentName: item.el.tagName.toLowerCase(),
            overflowX: item.overflowX,
            rect: { top: item.rect.top, left: item.rect.left, width: item.rect.width, height: item.rect.height },
          });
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
      const el = getElByVreId(msg.vreId);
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
      duplicateElement(msg.vreId, msg.cloneVreId);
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
    case 'UNDO_STRUCTURAL_ACTION':
      undoStructuralAction(msg.action, msg.vreId);
      break;
    case 'REDO_STRUCTURAL_ACTION':
      redoStructuralAction(msg.action, msg.vreId);
      break;
    case 'APPLY_STRUCTURAL_OPS': {
      const existingIdx = structuralBatchSnapshots.findIndex((s) => s.batchId === msg.batchId);
      if (existingIdx >= 0) {
        const prev = structuralBatchSnapshots.splice(existingIdx, 1)[0];
        revertStructuralOpsOnDom(document, prev);
      }
      const snapshot = applyStructuralOpsToDom(document, msg.batchId, msg.ops);
      structuralBatchSnapshots.push(snapshot);
      break;
    }
    case 'REVERT_STRUCTURAL_OPS': {
      if (msg.batchId) {
        const idx = structuralBatchSnapshots.findIndex((s) => s.batchId === msg.batchId);
        if (idx >= 0) {
          const [snap] = structuralBatchSnapshots.splice(idx, 1);
          revertStructuralOpsOnDom(document, snap);
        }
      } else {
        while (structuralBatchSnapshots.length > 0) {
          const snap = structuralBatchSnapshots.pop()!;
          revertStructuralOpsOnDom(document, snap);
        }
      }
      break;
    }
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
    case 'ROUTE_CHANGED':
      pruneDisconnectedVreEntries();
      pruneStructuralBackups();
      break;
    case 'REVERT_ALL':
      while (structuralBatchSnapshots.length > 0) {
        const snap = structuralBatchSnapshots.pop()!;
        revertStructuralOpsOnDom(document, snap);
      }
      revertAll();
      break;
  }
});

function handlePickKeyDown(e: KeyboardEvent): void {
  if (!isActive || !isPickMode || isActionMode || isPaused || !lastHoveredEl) return;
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

const elementFlasher = createElementFlasher({
  durationMs: 240,
  outlineValue: '2px solid rgba(16, 185, 129, 0.85)',
  shouldSkip: (el) => !renderFlashEnabled || el.id === HOST_ELEMENT_ID || Boolean(el.closest(`#${HOST_ELEMENT_ID}`)),
});

function flashElement(el: HTMLElement): void {
  elementFlasher.flash(el);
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
        if (m.type === 'attributes') {
          if (m.attributeName?.startsWith('data-vre-') || m.attributeName === 'data-vre-flashing') {
            continue;
          }
          if (m.attributeName === 'style' && m.target instanceof Element && isElementFlashing(m.target)) {
            continue;
          }
        }
        const target = m.target instanceof HTMLElement ? m.target : m.target.parentElement;
        if (!target || target.id === HOST_ELEMENT_ID || target.closest(`#${HOST_ELEMENT_ID}`)) continue;
        if (m.type === 'attributes' && m.attributeName === 'style' && isElementFlashing(target)) continue;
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
  const el = getElByVreId(vreId);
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

