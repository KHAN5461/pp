import type {
  ComputedBox,
  ContentToPageMessage,
  DesignToken,
  ExtensionMessage,
  FiberNodeInfo,
  KeyframeStop,
} from '../types/editor';
import {
  CVD_SVG_MATRICES,
  type VisionFilterOption,
} from '../utils/visualAnalyzer';
import {
  buildDeterministicSelector,
  buildFallbackHierarchy,
  computeElementSiblingGuides,
} from '../utils/domHelpers';
import {
  extractCleanElementHtml,
  inferSemanticComponentName,
  resolveEffectiveBackground,
  rgbTupleToHex,
} from '../utils/domScanner';

export const HOST_ID = 'visual-react-editor-root';
export const OVERRIDE_STYLE_ID = 'vre-live-overrides';
export const GLOBAL_PREVIEW_STYLE_ID = 'vre-global-preview';
export const VIEWPORT_STYLE_ID = 'vre-viewport';
export const CVD_SVG_ID = 'morph-cvd-svg-defs';
export const ROUTE_OVERRIDE_PREFIX = 'morph_route_overrides:';

let fallbackIdCounter = 0;

export function assignFallbackVreId(el: HTMLElement): string {
  const existing = el.getAttribute('data-vre-id');
  if (existing) return existing;
  fallbackIdCounter += 1;
  const id = `vre-c-${fallbackIdCounter}`;
  el.setAttribute('data-vre-id', id);
  return id;
}

export function buildFallbackComputedBox(el: HTMLElement): ComputedBox {
  const rect = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const parent = el.parentElement;
  const parentCs = parent ? getComputedStyle(parent) : null;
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
    margin: { top: cs.marginTop, right: cs.marginRight, bottom: cs.marginBottom, left: cs.marginLeft },
    padding: { top: cs.paddingTop, right: cs.paddingRight, bottom: cs.paddingBottom, left: cs.paddingLeft },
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

export function inspectElementFallback(el: HTMLElement): FiberNodeInfo {
  const vreId = assignFallbackVreId(el);
  const componentName = inferSemanticComponentName(el, null);
  const rawText = el.children.length === 0 ? (el.textContent ?? '').trim() : null;
  const fallbackSelector = buildDeterministicSelector(el);
  const hierarchy = buildFallbackHierarchy(el, inferSemanticComponentName, assignFallbackVreId);
  const siblingGuides = computeElementSiblingGuides(el);
  const children: Array<{ vreId: string; componentName: string; tagName: string }> = [];
  const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'meta', 'link', 'template', 'br', 'wbr']);
  for (let i = 0; i < el.children.length && children.length < 12; i++) {
    const ch = el.children[i];
    if (!(ch instanceof HTMLElement)) continue;
    if (ch.id === 'morph-visual-editor-root' || ch.hasAttribute('data-morph-ignore')) continue;
    const tag = ch.tagName.toLowerCase();
    if (SKIP_TAGS.has(tag)) continue;
    children.push({
      vreId: assignFallbackVreId(ch),
      componentName: inferSemanticComponentName(ch, null),
      tagName: tag,
    });
  }
  return {
    vreId,
    componentName,
    sourceLocation: null,
    fallbackSelector,
    propsSnapshot: {
      __cleanHtml: extractCleanElementHtml(el),
      __effectiveBg: rgbTupleToHex(resolveEffectiveBackground(el)),
    },
    textContent: rawText && rawText.length <= 300 ? rawText : null,
    computedBox: buildFallbackComputedBox(el),
    hierarchy,
    children,
    siblingGuides,
  };
}

export function getRouteStorageKey(): string {
  return `${ROUTE_OVERRIDE_PREFIX}${window.location.origin}${window.location.pathname}`;
}

export function syncCvdSvgFilter(visionId: VisionFilterOption['id']): void {
  const existing = document.getElementById(CVD_SVG_ID);
  if (visionId !== 'protanopia' && visionId !== 'deuteranopia' && visionId !== 'tritanopia') {
    existing?.remove();
    return;
  }
  const matrix = CVD_SVG_MATRICES[visionId];
  const filterId = `morph-cvd-${visionId}`;
  const svg = existing || document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.id = CVD_SVG_ID;
  svg.setAttribute('width', '0');
  svg.setAttribute('height', '0');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.position = 'absolute';
  svg.style.width = '0';
  svg.style.height = '0';
  svg.style.pointerEvents = 'none';
  svg.innerHTML = `<defs><filter id="${filterId}" color-interpolation-filters="linearRGB"><feColorMatrix type="matrix" values="${matrix}" /></filter></defs>`;
  if (!existing) {
    document.documentElement.appendChild(svg);
  }
}

export function harvestTokensFallback(): DesignToken[] {
  const seen = new Set<string>();
  const tokens: DesignToken[] = [];
  try {
    for (let i = 0; i < document.styleSheets.length; i++) {
      let rules: CSSRuleList;
      try {
        rules = document.styleSheets[i].cssRules;
      } catch {
        continue;
      }
      for (let j = 0; j < rules.length; j++) {
        const rule = rules[j];
        if (rule instanceof CSSStyleRule && rule.selectorText.includes(':root')) {
          for (let k = 0; k < rule.style.length; k++) {
            const name = rule.style[k];
            if (!name.startsWith('--') || name.startsWith('--morph-') || seen.has(name)) continue;
            const value = rule.style.getPropertyValue(name).trim();
            if (!value) continue;
            seen.add(name);
            tokens.push({
              name,
              value,
              category: name.includes('radius') ? 'radius' : name.includes('space') ? 'spacing' : 'color',
            });
          }
        }
      }
    }
  } catch {
    // Ignore cross-origin styles
  }
  return tokens.slice(0, 48);
}

export function applyOverridesDirect(rules: Array<{ vreId: string; styles: Record<string, string> }>): void {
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
      .map(([prop, val]) => `  ${prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}: ${val} !important;`)
      .join('\n');
    cssBlocks.push(`[data-vre-id="${rule.vreId}"] {\n${decls}\n}`);
  }
  styleEl.textContent = cssBlocks.join('\n');
}

export function applyGlobalCssDirect(css: string): void {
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

export function applyViewportDirect(width: number | null): void {
  const existing = document.getElementById(VIEWPORT_STYLE_ID);
  if (!width) {
    existing?.remove();
    return;
  }
  const styleEl = existing || document.createElement('style');
  styleEl.id = VIEWPORT_STYLE_ID;
  styleEl.textContent = `
html {
  background-color: #0b0c0f !important;
  background-image: radial-gradient(rgba(148, 163, 184, 0.16) 1px, transparent 1px) !important;
  background-size: 16px 16px !important;
  min-height: 100vh !important;
}
body {
  max-width: ${width}px !important;
  width: 100% !important;
  margin-left: auto !important;
  margin-right: auto !important;
  position: relative !important;
  transform: translateZ(0) !important;
  overflow-x: hidden !important;
  min-height: 100vh !important;
  border-left: 1px solid rgba(148, 163, 184, 0.28) !important;
  border-right: 1px solid rgba(148, 163, 184, 0.28) !important;
  box-shadow: 0 24px 64px rgba(0, 0, 0, 0.55) !important;
}`;
  if (!existing) document.head.appendChild(styleEl);
}

export function playAnimationDirect(
  vreId: string,
  keyframes: KeyframeStop[],
  duration: number,
  delay: number,
  easing: string
): void {
  const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
  if (!el || keyframes.length < 2) return;
  el.animate(
    keyframes
      .slice()
      .sort((a, b) => a.offset - b.offset)
      .map((kf) => ({
        offset: kf.offset,
        transform: `translate(${kf.translateX}px, ${kf.translateY}px) scale(${kf.scale}) rotate(${kf.rotate}deg)`,
        opacity: kf.opacity,
      })),
    { duration, delay, easing, fill: 'none' }
  );
}

export function postToBridge(msg: ContentToPageMessage): void {
  window.postMessage(msg, '*');
}

let contextInvalidatedDispatched = false;

function notifyContextInvalidated(): void {
  if (contextInvalidatedDispatched || typeof window === 'undefined') return;
  contextInvalidatedDispatched = true;
  window.dispatchEvent(new CustomEvent('morph:context-invalidated'));
}

export function safeSendMessage<T = unknown>(msg: ExtensionMessage, cb?: (res: T) => void): void {
  try {
    if (!chrome.runtime?.id) {
      notifyContextInvalidated();
      return;
    }
    if (cb) {
      chrome.runtime.sendMessage(msg, (res) => {
        const lastErr = chrome.runtime?.lastError;
        if (lastErr) {
          if (/context invalidated/i.test(lastErr.message || '')) notifyContextInvalidated();
          return;
        }
        cb(res as T);
      });
    } else {
      chrome.runtime.sendMessage(msg, () => {
        const lastErr = chrome.runtime?.lastError;
        if (lastErr && /context invalidated/i.test(lastErr.message || '')) {
          notifyContextInvalidated();
        }
      });
    }
  } catch (err) {
    const msgText = err instanceof Error ? err.message : String(err ?? '');
    if (/context invalidated/i.test(msgText)) notifyContextInvalidated();
  }
}
