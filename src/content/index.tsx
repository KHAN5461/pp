import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import shadowCss from './styles.css?inline';
import type {
  ComputedBox,
  ContentToPageMessage,
  DesignToken,
  ExtensionMessage,
  FiberNodeInfo,
  KeyframeStop,
  PageToContentMessage,
  QuickActionKind,
  StudioMode,
  VisualAuditIssue,
  VisualScanSnapshot,
} from '../types/editor';
import {
  CVD_SVG_MATRICES,
  THEME_REMIX_OPTIONS,
  VISION_FILTERS,
  compileLiveOverridesCss,
  type IdeatedLayoutConcept,
  type MotionChoreographyItem,
  type ThemeRemixOption,
  type VisionFilterOption,
} from '../utils/visualAnalyzer';
import {
  buildDeterministicSelector,
  buildFallbackHierarchy,
  computeElementSiblingGuides,
  createUndoStack,
  pushUndoState,
  stepRedo,
  stepUndo,
  type PersistedStyleEntry,
  type UndoRedoStack,
} from '../utils/domHelpers';
import {
  extractCleanElementHtml,
  inferSemanticComponentName,
  resolveEffectiveBackground,
  rgbTupleToHex,
  runUniversalVisualScan,
} from '../utils/domScanner';

import { areOverrideRulesEqual } from '../utils/overrideDiff';
import { collectDeepScanReport, computeScanScore, type DeepScanReport } from '../utils/deepScan';
import { MorphLensBar } from './components/MorphLensBar';
import { StudioWorkspace } from './components/StudioWorkspace';
import { VisualScanOverlay } from './components/VisualScanOverlay';
import { VisualIntelligenceModal } from './components/VisualIntelligenceModal';
import { Code2, Eye, GitCompare, RotateCcw, Sparkles } from 'lucide-react';

const HOST_ID = 'visual-react-editor-root';
const OVERRIDE_STYLE_ID = 'vre-live-overrides';
const GLOBAL_PREVIEW_STYLE_ID = 'vre-global-preview';
const VIEWPORT_STYLE_ID = 'vre-viewport';
const CVD_SVG_ID = 'morph-cvd-svg-defs';
const ROUTE_OVERRIDE_PREFIX = 'morph_route_overrides:';

let fallbackIdCounter = 0;

function assignFallbackVreId(el: HTMLElement): string {
  const existing = el.getAttribute('data-vre-id');
  if (existing) return existing;
  fallbackIdCounter += 1;
  const id = `vre-c-${fallbackIdCounter}`;
  el.setAttribute('data-vre-id', id);
  return id;
}

function buildFallbackComputedBox(el: HTMLElement): ComputedBox {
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

function inspectElementFallback(el: HTMLElement): FiberNodeInfo {
  const vreId = assignFallbackVreId(el);
  const componentName = inferSemanticComponentName(el, null);
  const rawText = el.children.length === 0 ? (el.textContent ?? '').trim() : null;
  const fallbackSelector = buildDeterministicSelector(el);
  const hierarchy = buildFallbackHierarchy(el, inferSemanticComponentName, assignFallbackVreId);
  const siblingGuides = computeElementSiblingGuides(el);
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
    siblingGuides,
  };
}

function getRouteStorageKey(): string {
  return `${ROUTE_OVERRIDE_PREFIX}${window.location.origin}${window.location.pathname}`;
}

function syncCvdSvgFilter(visionId: VisionFilterOption['id']): void {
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

function harvestTokensFallback(): DesignToken[] {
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

function applyOverridesDirect(rules: Array<{ vreId: string; styles: Record<string, string> }>): void {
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

function applyGlobalCssDirect(css: string): void {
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

function applyViewportDirect(width: number | null): void {
  const existing = document.getElementById(VIEWPORT_STYLE_ID);
  if (!width) {
    existing?.remove();
    return;
  }
  const styleEl = existing || document.createElement('style');
  styleEl.id = VIEWPORT_STYLE_ID;
  styleEl.textContent = `body { max-width: ${width}px !important; margin-left: auto !important; margin-right: auto !important; box-shadow: 0 0 0 1px rgba(13, 153, 255, 0.45) !important; min-height: 100vh !important; }`;
  if (!existing) document.head.appendChild(styleEl);
}

function playAnimationDirect(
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

function postToBridge(msg: ContentToPageMessage): void {
  window.postMessage(msg, '*');
}

function safeSendMessage<T = unknown>(msg: ExtensionMessage, cb?: (res: T) => void): void {
  try {
    if (!chrome.runtime?.id) return;
    if (cb) {
      chrome.runtime.sendMessage(msg, (res) => {
        if (chrome.runtime.lastError) return;
        cb(res as T);
      });
    } else {
      chrome.runtime.sendMessage(msg, () => {
        void chrome.runtime?.lastError;
      });
    }
  } catch {
    // Ignore extension reload context
  }
}

class StudioErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { error: Error | null; resetKey: number }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { error: null, resetKey: 0 };
  }

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[Morph Lens] Caught render error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="pointer-events-auto fixed bottom-4 right-4 z-[2147483647] flex max-w-xs items-center gap-2 rounded-xl border border-rose-500/40 bg-surface px-3 py-2 text-[11px] text-ink shadow-2xl">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-rose-400">Morph Lens recovered</p>
            <p className="truncate text-[10px] text-ink-muted">{this.state.error.message}</p>
          </div>
          <button
            type="button"
            onClick={() => this.setState((s) => ({ error: null, resetKey: s.resetKey + 1 }))}
            className="shrink-0 rounded-md bg-blue-600 px-2 py-1 text-[10px] font-semibold text-white"
          >
            Reset
          </button>
        </div>
      );
    }
    return <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>;
  }
}

const EditorApp: React.FC = () => {
  const [active, setActive] = useState(false);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    try {
      return localStorage.getItem('morph_studio_theme') === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  });

  const [snapshot, setSnapshot] = useState<VisualScanSnapshot | null>(null);
  const [deepScanReport, setDeepScanReport] = useState<DeepScanReport | null>(null);
  const [scanScore, setScanScore] = useState<number | null>(null);
  const [scanScoreDelta, setScanScoreDelta] = useState<number | null>(null);
  const [scanSynced, setScanSynced] = useState(false);
  const snapshotRef = useRef<VisualScanSnapshot | null>(null);
  snapshotRef.current = snapshot;

  const [designTokens, setDesignTokens] = useState<DesignToken[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanStageIndex, setScanStageIndex] = useState(0);
  const [scanProgress, setScanProgress] = useState(0);
  const [revealedCount, setRevealedCount] = useState(0);

  const [activeAction, setActiveAction] = useState<QuickActionKind>('design-md');
  const activeActionRef = useRef<QuickActionKind>('design-md');
  activeActionRef.current = activeAction;

  const [spotlightOpen, setSpotlightOpen] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [hoveredNode, setHoveredNode] = useState<FiberNodeInfo | null>(null);
  const [grabbedNode, setGrabbedNode] = useState<FiberNodeInfo | null>(null);

  const [activePreviewId, setActivePreviewId] = useState<string | null>(null);
  const [activePreviewTitle, setActivePreviewTitle] = useState<string | null>(null);
  const [activeThemeRemixId, setActiveThemeRemixId] = useState<string | null>(null);
  const [activeVisionFilterId, setActiveVisionFilterId] = useState<VisionFilterOption['id']>('none');
  const [viewportMode, setViewportMode] = useState<'full' | 'tablet' | 'mobile'>('full');
  const [emulationMode, setEmulationMode] = useState<'css' | 'debugger'>('css');
  const [overrideStack, setOverrideStack] = useState<
    UndoRedoStack<Array<{ vreId: string; styles: Record<string, string> }>>
  >(() => createUndoStack([]));
  const previewOverrides = overrideStack.present;
  const canUndo = overrideStack.past.length > 0;
  const [appliedFixIds, setAppliedFixIds] = useState<string[]>([]);
  const [activeAuditIssueId, setActiveAuditIssueId] = useState<string | null>(null);
  const [showTabOrder, setShowTabOrder] = useState(false);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const [workspaceMode, setWorkspaceMode] = useState<'lens' | 'studio'>('studio');
  const [studioInitialMode, setStudioInitialMode] = useState<StudioMode>('design');
  const [studioExportTrigger, setStudioExportTrigger] = useState(0);
  const [motionPlaybackBanner, setMotionPlaybackBanner] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [bridgeConnected, setBridgeConnected] = useState(false);
  const bridgeConnectedRef = useRef(false);
  const scanResolvedRef = useRef(false);
  const scanTimersRef = useRef<number[]>([]);
  const pendingActionAfterScanRef = useRef<QuickActionKind>('design-md');
  const toastTimerRef = useRef<number | null>(null);
  const textOriginalsRef = useRef<Map<string, string>>(new Map());
  const lastFallbackHoverElRef = useRef<HTMLElement | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  const persistScanSummary = useCallback((snap: VisualScanSnapshot) => {
    const deep = collectDeepScanReport(document, window);
    const score = computeScanScore(snap, deep);
    try {
      chrome.storage?.local?.set({
        morph_last_scan: {
          url: snap.url,
          title: snap.title,
          score,
          componentsCount: snap.componentsCount,
          colorCount: snap.palette.length,
          contrastPassCount: snap.contrastPassCount,
          contrastTotalCount: snap.contrastTotalCount,
          h1BodyRatio: snap.h1BodyRatio,
          auditCount: snap.auditIssues.length,
          paletteHexes: snap.palette.slice(0, 6).map((p) => p.hex),
          deep,
          scannedAt: snap.scannedAt,
        },
      });
    } catch {
      // Ignore storage error
    }
    return { deep, score };
  }, []);

  const syncScanToBackend = useCallback(
    async (snap: VisualScanSnapshot, deep: DeepScanReport, score: number) => {
      setDeepScanReport(deep);
      setScanScore(score);
      setScanSynced(false);
      setScanScoreDelta(null);

      // Standalone Web Sandbox has no local MCP server — avoid noisy ERR_CONNECTION_REFUSED
      if (typeof chrome !== 'undefined' && chrome.runtime?.id === 'morph-web-studio') {
        return `Local scan · Score ${score}/100`;
      }

      let statusMsg = `Local scan · Score ${score}/100`;
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        try {
          const savedToken = localStorage.getItem('morph_mcp_token');
          if (savedToken) headers['X-Morph-Token'] = savedToken;
        } catch {
          // Ignore storage error
        }
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 900);
        const res = await fetch('http://127.0.0.1:4567/api/scan', {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify({
            url: snap.url,
            title: snap.title,
            score,
            componentsCount: snap.componentsCount,
            contrastPassCount: snap.contrastPassCount,
            contrastTotalCount: snap.contrastTotalCount,
            overflowCount: snap.overflowCount,
            h1BodyRatio: snap.h1BodyRatio,
            auditIssues: snap.auditIssues,
            deep,
            scannedAt: snap.scannedAt,
          }),
        });
        window.clearTimeout(timer);
        if (res.ok) {
          const data = (await res.json()) as {
            diff?: { scoreDelta?: number } | null;
          };
          const delta = data?.diff?.scoreDelta;
          setScanSynced(true);
          if (typeof delta === 'number') setScanScoreDelta(delta);
          statusMsg =
            typeof delta === 'number' && delta !== 0
              ? `Saved to MCP · Score ${score}/100 (${delta > 0 ? '+' : ''}${delta})`
              : `Saved to MCP · Score ${score}/100`;
        } else {
          statusMsg = `Local scan · Score ${score}/100 (MCP ${res.status})`;
        }
      } catch {
        statusMsg = `Local scan · Score ${score}/100 (MCP offline)`;
      }
      return statusMsg;
    },
    []
  );

  const clearScanTimers = useCallback(() => {
    for (const id of scanTimersRef.current) {
      window.clearTimeout(id);
      window.clearInterval(id);
    }
    scanTimersRef.current = [];
  }, []);

  const finishScanSequence = useCallback(() => {
    clearScanTimers();
    setScanProgress(100);
    setScanning(false);
    const target = pendingActionAfterScanRef.current;
    setActiveAction(target);
    if (target === 'grab-component') {
      setSpotlightOpen(false);
      setPickMode(true);
      showToast('Target Lens ready — click any element on the page');
    } else {
      setPickMode(false);
      setSpotlightOpen(true);
    }
  }, [clearScanTimers, showToast]);

  const completeRealScan = useCallback(
    (snap: VisualScanSnapshot) => {
      const { deep, score } = persistScanSummary(snap);
      setSnapshot(snap);
      setDeepScanReport(deep);
      setScanScore(score);
      setScanProgress(92);
      setScanStageIndex(2);
      setRevealedCount(snap.regions.length);
      finishScanSequence();
      showToast(`Scan complete · Score ${score}/100`);
      void syncScanToBackend(snap, deep, score).then((statusMsg) => {
        if (statusMsg.startsWith('Saved to MCP')) {
          showToast(statusMsg);
        }
      });
    },
    [finishScanSequence, persistScanSummary, showToast, syncScanToBackend]
  );

  const startVisualScan = useCallback(
    (targetAction: QuickActionKind) => {
      clearScanTimers();
      scanResolvedRef.current = false;
      pendingActionAfterScanRef.current = targetAction;
      setActiveAction(targetAction);
      setActive(true);
      setPickMode(false);
      setSpotlightOpen(false);
      setMotionPlaybackBanner(false);
      setRevealedCount(0);
      setScanStageIndex(0);
      setScanProgress(12);
      setScanning(true);

      postToBridge({ source: 'morph-content-script', type: 'REQUEST_DESIGN_TOKENS' });
      setScanProgress(38);
      postToBridge({ source: 'morph-content-script', type: 'RUN_VISUAL_SCAN' });

      // Isolated-world fallback if MAIN bridge cannot execute on strict-CSP origins
      const cspFallbackTimer = window.setTimeout(() => {
        if (!scanResolvedRef.current) {
          scanResolvedRef.current = true;
          const fallbackTokens = harvestTokensFallback();
          const fallbackSnapshot = runUniversalVisualScan({ getOrAssignVreId: assignFallbackVreId });
          setDesignTokens(fallbackTokens);
          completeRealScan(fallbackSnapshot);
        }
      }, 240);

      // Hard safety ceiling so scan UI never hangs if a tab/script is throttled
      const safetyTimer = window.setTimeout(() => {
        if (!scanResolvedRef.current) {
          scanResolvedRef.current = true;
          finishScanSequence();
        }
      }, 2500);

      scanTimersRef.current.push(cspFallbackTimer, safetyTimer);
    },
    [clearScanTimers, completeRealScan, finishScanSequence]
  );

  const handleSelectAction = useCallback(
    (action: QuickActionKind, forceRescan = false) => {
      setActive(true);
      setMotionPlaybackBanner(false);

      if (forceRescan || !snapshotRef.current) {
        startVisualScan(action);
        return;
      }

      setActiveAction(action);
      if (action === 'grab-component') {
        if (grabbedNode && spotlightOpen && activeActionRef.current !== 'grab-component') {
          setPickMode(false);
          setSpotlightOpen(true);
        } else {
          setSpotlightOpen(false);
          setPickMode(true);
        }
        return;
      }

      setPickMode(false);
      setSpotlightOpen(true);
    },
    [grabbedNode, spotlightOpen, startVisualScan]
  );

  // Sync active, pick mode, live overrides, global CSS, and responsive viewport
  useEffect(() => {
    postToBridge({ source: 'morph-content-script', type: 'SET_ACTIVE', active });
  }, [active]);

  useEffect(() => {
    if (workspaceMode !== 'lens') return;
    postToBridge({ source: 'morph-content-script', type: 'SET_PICK_MODE', enabled: active && pickMode });
    if (!pickMode) {
      setHoveredNode(null);
    }
  }, [active, pickMode, workspaceMode]);

  const setPreviewOverrides = useCallback(
    (
      updater:
        | Array<{ vreId: string; styles: Record<string, string> }>
        | ((
            prev: Array<{ vreId: string; styles: Record<string, string> }>
          ) => Array<{ vreId: string; styles: Record<string, string> }>)
    ) => {
      setOverrideStack((prev) => {
        const next = typeof updater === 'function' ? updater(prev.present) : updater;
        return pushUndoState(prev, next);
      });
    },
    []
  );

  // Restore route-persisted live overrides on mount (if any saved for this route)
  useEffect(() => {
    const key = getRouteStorageKey();
    const hydrateEntries = (entries: PersistedStyleEntry[] | undefined) => {
      if (!Array.isArray(entries) || entries.length === 0) return;
      const restored: Array<{ vreId: string; styles: Record<string, string> }> = [];
      for (const entry of entries) {
        try {
          const el = document.querySelector<HTMLElement>(entry.selector);
          if (!el) continue;
          const vreId = assignFallbackVreId(el);
          if (entry.styles && Object.keys(entry.styles).length > 0) {
            restored.push({ vreId, styles: entry.styles });
          }
        } catch {
          // Ignore malformed selector
        }
      }
      if (restored.length > 0) {
        setOverrideStack(createUndoStack(restored));
        setActivePreviewTitle('Saved Route Edits');
      }
    };

    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        hydrateEntries(JSON.parse(raw) as PersistedStyleEntry[]);
      } else if (chrome.storage?.local) {
        chrome.storage.local.get(key, (data) => {
          hydrateEntries(data?.[key] as PersistedStyleEntry[] | undefined);
        });
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    const activeRules = compareOriginal ? [] : previewOverrides;
    postToBridge({ source: 'morph-content-script', type: 'APPLY_OVERRIDES', rules: activeRules });
    if (!bridgeConnectedRef.current) {
      applyOverridesDirect(activeRules);
    }

    // Persist deterministic selector map for route-reload resilience
    try {
      const key = getRouteStorageKey();
      const persisted: PersistedStyleEntry[] = [];
      for (const rule of previewOverrides) {
        if (!rule.styles || Object.keys(rule.styles).length === 0) continue;
        const el = document.querySelector<HTMLElement>(`[data-vre-id="${rule.vreId}"]`);
        if (!el) continue;
        persisted.push({
          selector: buildDeterministicSelector(el),
          styles: rule.styles,
        });
      }
      if (persisted.length > 0) {
        localStorage.setItem(key, JSON.stringify(persisted));
        chrome.storage?.local?.set({ [key]: persisted });
      } else {
        localStorage.removeItem(key);
        chrome.storage?.local?.remove(key);
      }
    } catch {
      // Ignore storage quota errors
    }
  }, [compareOriginal, previewOverrides]);

  useEffect(() => {
    syncCvdSvgFilter(compareOriginal ? 'none' : activeVisionFilterId);
    const themeCss = THEME_REMIX_OPTIONS.find((o) => o.id === activeThemeRemixId)?.globalCss ?? '';
    const visionCss = VISION_FILTERS.find((v) => v.id === activeVisionFilterId)?.bodyFilterCss ?? '';
    const combinedCss = compareOriginal ? '' : [themeCss.trim(), visionCss.trim()].filter(Boolean).join('\n');
    postToBridge({ source: 'morph-content-script', type: 'APPLY_GLOBAL_CSS', css: combinedCss });
    if (!bridgeConnectedRef.current) {
      applyGlobalCssDirect(combinedCss);
    }
  }, [activeThemeRemixId, activeVisionFilterId, compareOriginal]);

  useEffect(() => {
    const width = viewportMode === 'tablet' ? 768 : viewportMode === 'mobile' ? 390 : null;
    if (emulationMode === 'debugger' && width !== null) {
      applyViewportDirect(null);
      postToBridge({ source: 'morph-content-script', type: 'SET_VIEWPORT', width: null });
      safeSendMessage(
        {
          type: 'SET_DEVICE_VIEWPORT',
          width,
          height: viewportMode === 'mobile' ? 844 : 1024,
          mobile: viewportMode === 'mobile',
        },
        (res?: { ok?: boolean }) => {
          if (!res?.ok) {
            setEmulationMode('css');
            postToBridge({ source: 'morph-content-script', type: 'SET_VIEWPORT', width });
            if (!bridgeConnectedRef.current) {
              applyViewportDirect(width);
            }
            showToast('True Emulation unavailable — using CSS Frame');
          }
        }
      );
      return;
    }

    safeSendMessage({ type: 'SET_DEVICE_VIEWPORT', width: null });
    postToBridge({ source: 'morph-content-script', type: 'SET_VIEWPORT', width });
    if (!bridgeConnectedRef.current) {
      applyViewportDirect(width);
    }
  }, [viewportMode, emulationMode]);

  // Isolated-world Target Lens fallback listener for strict-CSP sites where MAIN bridge couldn't inject
  useEffect(() => {
    if (!active || workspaceMode !== 'lens' || !pickMode || bridgeConnectedRef.current) return;

    const isIgnored = (target: EventTarget | null) => {
      if (!(target instanceof Node)) return true;
      const host = document.getElementById(HOST_ID);
      if (host && (target === host || host.contains(target))) return true;
      const el = target instanceof Element ? target : target.parentElement;
      return Boolean(el?.closest('[data-morph-ignore="true"]'));
    };

    const onHover = (e: MouseEvent) => {
      if (isIgnored(e.target)) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el || el === document.body || el === document.documentElement) return;
      lastFallbackHoverElRef.current = el;
      setHoveredNode(inspectElementFallback(el));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowUp' && lastFallbackHoverElRef.current) {
        const parent = lastFallbackHoverElRef.current.parentElement;
        if (!parent || parent === document.body || parent === document.documentElement || isIgnored(parent)) {
          return;
        }
        e.preventDefault();
        e.stopPropagation();
        lastFallbackHoverElRef.current = parent;
        setHoveredNode(inspectElementFallback(parent));
      }
    };

    const onClick = (e: MouseEvent) => {
      if (isIgnored(e.target)) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el || el === document.body || el === document.documentElement) return;
      e.preventDefault();
      e.stopPropagation();
      const node = inspectElementFallback(el);
      setGrabbedNode(node);
      setPickMode(false);
      setActiveAction('grab-component');
      setSpotlightOpen(true);
      showToast(`Grabbed <${node.componentName} />`);
    };

    document.addEventListener('mouseover', onHover, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('keydown', onKeyDown, true);
    return () => {
      lastFallbackHoverElRef.current = null;
      document.removeEventListener('mouseover', onHover, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('keydown', onKeyDown, true);
    };
  }, [active, pickMode, showToast]);

  // Listen to background / extension popup messages
  useEffect(() => {
    safeSendMessage<{ active?: boolean }>({ type: 'GET_TAB_STATE' }, (res) => {
      if (res?.active) setActive(true);
    });

    const listener = (msg: ExtensionMessage) => {
      if (msg.type === 'EDITOR_STATE_CHANGED') {
        setActive(msg.active);
        if (!msg.active) {
          clearScanTimers();
          setScanning(false);
          setPickMode(false);
          setSpotlightOpen(false);
          setMotionPlaybackBanner(false);
          setViewportMode('full');
        }
      } else if (msg.type === 'ROUTE_CHANGED') {
        setSnapshot(null);
        setGrabbedNode(null);
        setActivePreviewId(null);
        setActivePreviewTitle(null);
        setActiveThemeRemixId(null);
        setActiveVisionFilterId('none');
        setViewportMode('full');
        setPreviewOverrides([]);
        setAppliedFixIds([]);
        setCompareOriginal(false);
        setSpotlightOpen(false);
        setPickMode(false);
      } else if (msg.type === 'RUN_QUICK_ACTION') {
        if (msg.theme) setTheme(msg.theme);
        setWorkspaceMode('lens');
        if (!snapshotRef.current) {
          startVisualScan(msg.quickAction);
        } else if (msg.quickAction === 'grab-component') {
          setActive(true);
          setActiveAction('grab-component');
          setSpotlightOpen(false);
          setPickMode(true);
        } else {
          startVisualScan(msg.quickAction);
        }
      } else if (msg.type === 'SET_STUDIO_MODE') {
        if (msg.theme) setTheme(msg.theme);
        if (msg.action === 'revert') {
          setPreviewOverrides([]);
          setActivePreviewId(null);
          setActivePreviewTitle(null);
          setActiveThemeRemixId(null);
          setActiveVisionFilterId('none');
          setViewportMode('full');
          setAppliedFixIds([]);
          setCompareOriginal(false);
          postToBridge({ source: 'morph-content-script', type: 'REVERT_ALL' });
          if (!bridgeConnectedRef.current) {
            document.getElementById(OVERRIDE_STYLE_ID)?.remove();
            document.getElementById(GLOBAL_PREVIEW_STYLE_ID)?.remove();
            document.getElementById(VIEWPORT_STYLE_ID)?.remove();
          }
          showToast('Restored original page styles');
          return;
        }
        if (msg.action === 'theme') {
          return;
        }
        if (msg.action === 'design-md' || msg.action === 'audit') {
          setWorkspaceMode('lens');
          startVisualScan(msg.action === 'audit' ? 'page-audit' : 'design-md');
          return;
        }
        // Open full Editor Studio workspace
        clearScanTimers();
        setScanning(false);
        setPickMode(false);
        setSpotlightOpen(false);
        setActive(true);
        setStudioInitialMode(msg.mode || 'design');
        setWorkspaceMode('studio');
        if (msg.action === 'export') {
          setStudioExportTrigger((t) => t + 1);
        }
      }
    };

    try {
      chrome.runtime.onMessage.addListener(listener);
    } catch {
      return;
    }
    return () => {
      try {
        chrome.runtime?.onMessage?.removeListener(listener);
      } catch {
        // Ignore
      }
    };
  }, [clearScanTimers, showToast, startVisualScan]);

  // Listen to MAIN world page-bridge messages
  useEffect(() => {
    const onMessage = (event: MessageEvent<PageToContentMessage>) => {
      if (event.source !== window || !event.data || event.data.source !== 'morph-page-bridge') {
        return;
      }
      bridgeConnectedRef.current = true;
      setBridgeConnected(true);
      const msg = event.data;
      switch (msg.type) {
        case 'BRIDGE_READY':
          postToBridge({ source: 'morph-content-script', type: 'SET_ACTIVE', active });
          postToBridge({ source: 'morph-content-script', type: 'SET_PICK_MODE', enabled: active && pickMode });
          postToBridge({ source: 'morph-content-script', type: 'REQUEST_DESIGN_TOKENS' });
          break;
        case 'DESIGN_TOKENS':
          setDesignTokens(msg.tokens);
          break;
        case 'VISUAL_SCAN_RESULT':
          scanResolvedRef.current = true;
          completeRealScan(msg.snapshot);
          break;
        case 'HOVER_NODE':
          setHoveredNode(msg.payload);
          break;
        case 'SELECT_NODE':
          if (msg.payload) {
            setGrabbedNode(msg.payload);
            setPickMode(false);
            setActiveAction('grab-component');
            setSpotlightOpen(true);
            showToast(`Grabbed <${msg.payload.componentName} />`);
          }
          break;
        case 'ASSET_EXTRACT_RESULT':
          if (msg.content) {
            navigator.clipboard.writeText(msg.content);
            showToast(msg.kind === 'svg' ? 'Copied inline <svg> markup' : 'Copied image URL');
          } else {
            showToast('No inline SVG or image found inside component');
          }
          break;
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [active, completeRealScan, pickMode, showToast]);

  const handleUndo = useCallback(() => {
    setOverrideStack((prev) => {
      if (prev.past.length === 0) return prev;
      return stepUndo(prev);
    });
    showToast('Undid last live edit');
  }, [showToast]);

  const handleRedo = useCallback(() => {
    setOverrideStack((prev) => {
      if (prev.future.length === 0) return prev;
      return stepRedo(prev);
    });
    showToast('Redid live edit');
  }, [showToast]);

  // Global Escape, Cmd/Ctrl+Z (Undo/Redo), & Alt+M shortcuts + target-preset reset listener
  useEffect(() => {
    const onTargetChanged = () => {
      setSnapshot(null);
      setGrabbedNode(null);
      setOverrideStack(createUndoStack([]));
      setActivePreviewId(null);
      setActivePreviewTitle(null);
      setActiveThemeRemixId(null);
      setActiveVisionFilterId('none');
      setViewportMode('full');
      setAppliedFixIds([]);
      setActiveAuditIssueId(null);
      setShowTabOrder(false);
      setCompareOriginal(false);
      setSpotlightOpen(false);
      setPickMode(false);
      textOriginalsRef.current.clear();
      try {
        localStorage.removeItem(getRouteStorageKey());
        chrome.storage?.local?.remove(getRouteStorageKey());
      } catch {
        // Ignore
      }
      postToBridge({ source: 'morph-content-script', type: 'REVERT_ALL' });
      if (!bridgeConnectedRef.current) {
        document.getElementById(OVERRIDE_STYLE_ID)?.remove();
        document.getElementById(GLOBAL_PREVIEW_STYLE_ID)?.remove();
        document.getElementById(VIEWPORT_STYLE_ID)?.remove();
        document.getElementById(CVD_SVG_ID)?.remove();
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.altKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        if (!active) {
          startVisualScan(activeActionRef.current);
        } else {
          clearScanTimers();
          setScanning(false);
          setPickMode(false);
          setSpotlightOpen(false);
          setActive(false);
          safeSendMessage({ type: 'TOGGLE_EDITOR', active: false });
        }
        return;
      }
      if (workspaceMode !== 'lens') return;
      if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z') && active) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
          return;
        }
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if (e.key !== 'Escape' || !active) return;
      if (scanning) {
        finishScanSequence();
      } else if (pickMode) {
        setPickMode(false);
        setSpotlightOpen(true);
      } else if (spotlightOpen) {
        setSpotlightOpen(false);
      }
    };

    window.addEventListener('morph-target-changed', onTargetChanged);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('morph-target-changed', onTargetChanged);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active, clearScanTimers, finishScanSequence, handleRedo, handleUndo, pickMode, scanning, spotlightOpen, startVisualScan, workspaceMode]);

  const handleCopyText = useCallback(
    async (text: string, label: string) => {
      try {
        await navigator.clipboard.writeText(text);
        showToast(label);
      } catch {
        showToast('Clipboard permission unavailable');
      }
    },
    [showToast]
  );

  const handleLocateElement = useCallback((vreId: string) => {
    if (!vreId) return;
    if (bridgeConnectedRef.current) {
      postToBridge({ source: 'morph-content-script', type: 'SCROLL_TO_VRE_ID', vreId });
    } else {
      const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        const prev = el.style.outline;
        el.style.outline = '2px solid #3b82f6';
        window.setTimeout(() => {
          el.style.outline = prev;
        }, 1600);
      }
    }
  }, []);

  const handleTweakElementStyle = useCallback(
    (vreId: string, styles: Record<string, string>) => {
      setCompareOriginal(false);
      setPreviewOverrides((prev) => {
        const idx = prev.findIndex((r) => r.vreId === vreId);
        if (idx >= 0) {
          const next = prev.slice();
          next[idx] = { vreId, styles: { ...next[idx].styles, ...styles } };
          return next;
        }
        return [...prev, { vreId, styles }];
      });
      if (!activePreviewTitle) {
        setActivePreviewTitle('Custom Element Tweaks');
      }
      showToast('Updated style live');
    },
    [activePreviewTitle, setPreviewOverrides, showToast]
  );

  const handleApplyElementText = useCallback(
    (vreId: string, nextText: string) => {
      const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
      if (el && !textOriginalsRef.current.has(vreId)) {
        textOriginalsRef.current.set(vreId, el.textContent ?? '');
      }
      if (bridgeConnectedRef.current) {
        postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId, text: nextText });
      } else if (el) {
        el.textContent = nextText;
      }
      setGrabbedNode((prev) => (prev && prev.vreId === vreId ? { ...prev, textContent: nextText } : prev));
      showToast('Updated element copy live');
    },
    [showToast]
  );

  const handleResetElement = useCallback(
    (vreId: string) => {
      setPreviewOverrides((prev) => prev.filter((r) => r.vreId !== vreId));
      const orig = textOriginalsRef.current.get(vreId);
      if (orig !== undefined) {
        if (bridgeConnectedRef.current) {
          postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId, text: orig });
        } else {
          const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
          if (el) el.textContent = orig;
        }
        setGrabbedNode((prev) => (prev && prev.vreId === vreId ? { ...prev, textContent: orig } : prev));
        textOriginalsRef.current.delete(vreId);
      }
      showToast('Restored element styles & copy');
    },
    [showToast]
  );

  const handleClearPreview = useCallback(() => {
    setOverrideStack(createUndoStack([]));
    setActivePreviewId(null);
    setActivePreviewTitle(null);
    setActiveThemeRemixId(null);
    setActiveVisionFilterId('none');
    setViewportMode('full');
    setAppliedFixIds([]);
    setShowTabOrder(false);
    setCompareOriginal(false);
    try {
      localStorage.removeItem(getRouteStorageKey());
      chrome.storage?.local?.remove(getRouteStorageKey());
    } catch {
      // Ignore
    }
    for (const [vreId, orig] of textOriginalsRef.current.entries()) {
      if (bridgeConnectedRef.current) {
        postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId, text: orig });
      } else {
        const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
        if (el) el.textContent = orig;
      }
    }
    textOriginalsRef.current.clear();
    showToast('Restored original page appearance');
  }, [showToast]);

  const handlePreviewLayout = useCallback(
    (concept: IdeatedLayoutConcept) => {
      setCompareOriginal(false);
      setActivePreviewId(concept.id);
      setActiveThemeRemixId(null);
      setActivePreviewTitle(concept.title);
      setPreviewOverrides(concept.livePreviewPatches);
      setSpotlightOpen(false);
      showToast(`Previewing "${concept.title}" live on page`);
    },
    [setPreviewOverrides, showToast]
  );

  const handleApplyThemeRemix = useCallback(
    (option: ThemeRemixOption) => {
      if (!snapshot) return;
      if (option.id === 'remix-original') {
        handleClearPreview();
        setActiveThemeRemixId('remix-original');
        return;
      }
      const patches = option.buildPatches(snapshot);
      setCompareOriginal(false);
      setActiveThemeRemixId(option.id);
      setActivePreviewId(null);
      setActivePreviewTitle(`${option.name} Theme`);
      setPreviewOverrides(patches);
      setSpotlightOpen(false);
      showToast(`Previewing ${option.name}`);
    },
    [handleClearPreview, setPreviewOverrides, snapshot, showToast]
  );

  const handleSelectVisionFilter = useCallback(
    (visionId: VisionFilterOption['id']) => {
      setCompareOriginal(false);
      setActiveVisionFilterId(visionId);
      const found = VISION_FILTERS.find((v) => v.id === visionId);
      if (visionId === 'none') {
        if (!activeThemeRemixId && !activePreviewId) {
          setActivePreviewTitle(null);
        }
        showToast('Vision Filter: Normal');
      } else {
        setActivePreviewTitle(found?.label || 'Vision Simulation');
        showToast(`Simulating ${found?.label}`);
      }
    },
    [activePreviewId, activeThemeRemixId, showToast]
  );

  const handleLocateIssue = useCallback(
    (issue: VisualAuditIssue) => {
      setActiveAuditIssueId(issue.id);
      if (issue.vreId) {
        handleLocateElement(issue.vreId);
      }
    },
    [handleLocateElement]
  );

  const handleApplyAuditFix = useCallback(
    (issue: VisualAuditIssue) => {
      if (!issue.vreId || !issue.quickFix) return;
      setCompareOriginal(false);
      setAppliedFixIds((prev) => (prev.includes(issue.id) ? prev : [...prev, issue.id]));
      setPreviewOverrides((prev) => [...prev, { vreId: issue.vreId!, styles: issue.quickFix! }]);
      setActivePreviewTitle('Audit Live Fixes');
      showToast(`Applied live fix to <${issue.componentName || 'element'} />`);
    },
    [setPreviewOverrides, showToast]
  );

  const handleFixAllAuditIssues = useCallback(
    (issues: VisualAuditIssue[]) => {
      const fixable = issues.filter((i) => i.vreId && i.quickFix && !appliedFixIds.includes(i.id));
      if (fixable.length === 0) return;
      setCompareOriginal(false);
      setAppliedFixIds((prev) => [...prev, ...fixable.map((i) => i.id)]);
      setPreviewOverrides((prev) => [
        ...prev,
        ...fixable.map((i) => ({ vreId: i.vreId!, styles: i.quickFix! })),
      ]);
      setActivePreviewTitle(`Audit Auto-Fix (${fixable.length})`);
      showToast(`Fixed ${fixable.length} audit issues live`);
    },
    [appliedFixIds, setPreviewOverrides, showToast]
  );

  const handlePlayMotion = useCallback(
    (item: MotionChoreographyItem) => {
      setSpotlightOpen(false);
      setMotionPlaybackBanner(true);
      postToBridge({ source: 'morph-content-script', type: 'SCROLL_TO_VRE_ID', vreId: item.vreId });
      window.setTimeout(() => {
        if (bridgeConnectedRef.current) {
          postToBridge({
            source: 'morph-content-script',
            type: 'PREVIEW_ANIMATION',
            vreId: item.vreId,
            keyframes: item.keyframes,
            duration: item.durationMs,
            delay: 0,
            easing: item.easing,
          });
        } else {
          playAnimationDirect(item.vreId, item.keyframes, item.durationMs, 0, item.easing);
        }
      }, 120);
      showToast(`Playing ${item.roleLabel}`);
    },
    [showToast]
  );

  const handlePlayAllMotion = useCallback(
    (items: MotionChoreographyItem[]) => {
      setSpotlightOpen(false);
      setMotionPlaybackBanner(true);
      items.forEach((item, idx) => {
        if (bridgeConnectedRef.current) {
          postToBridge({
            source: 'morph-content-script',
            type: 'PREVIEW_ANIMATION',
            vreId: item.vreId,
            keyframes: item.keyframes,
            duration: item.durationMs,
            delay: idx * 140,
            easing: item.easing,
          });
        } else {
          playAnimationDirect(item.vreId, item.keyframes, item.durationMs, idx * 140, item.easing);
        }
      });
      showToast(`Playing ${items.length}-part Motion Flow choreography`);
    },
    [showToast]
  );

  const handleOpenEditorStudio = useCallback(() => {
    clearScanTimers();
    setScanning(false);
    setPickMode(false);
    setSpotlightOpen(false);
    setMotionPlaybackBanner(false);
    setWorkspaceMode('studio');
    showToast('Opened Morph Editor Studio');
  }, [clearScanTimers, showToast]);

  const handleEditInStudio = useCallback(
    (vreId: string, quickFix?: Record<string, string>, label?: string) => {
      clearScanTimers();
      setScanning(false);
      setPickMode(false);
      setSpotlightOpen(false);
      setMotionPlaybackBanner(false);
      if (quickFix && Object.keys(quickFix).length > 0) {
        setPreviewOverrides((prev) => {
          const idx = prev.findIndex((r) => r.vreId === vreId);
          if (idx >= 0) {
            const copy = [...prev];
            copy[idx] = { vreId, styles: { ...copy[idx].styles, ...quickFix } };
            return copy;
          }
          return [...prev, { vreId, styles: quickFix }];
        });
      }
      const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        const node = inspectElementFallback(el);
        setGrabbedNode(node);
      }
      if (bridgeConnectedRef.current) {
        postToBridge({ source: 'morph-content-script', type: 'SCROLL_TO_VRE_ID', vreId });
        postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId });
      }
      setStudioInitialMode('design');
      setWorkspaceMode('studio');
      showToast(label ? `Editing "${label}" in Studio` : 'Selected in Studio');
    },
    [clearScanTimers, setPreviewOverrides, showToast]
  );

  const handleToggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    chrome.storage?.local?.set({ morph_studio_theme: next });
  }, [theme]);

  const handleSyncStudioOverrides = useCallback(
    (rules: Array<{ vreId: string; styles: Record<string, string> }>) => {
      setOverrideStack((prev) => {
        if (areOverrideRulesEqual(prev.present, rules)) return prev;
        return pushUndoState(prev, rules);
      });
    },
    []
  );

  if (!active) return null;

  const activeThemeGlobalCss = THEME_REMIX_OPTIONS.find((o) => o.id === activeThemeRemixId)?.globalCss ?? '';
  const liveCssDiff = compileLiveOverridesCss(previewOverrides, activeThemeGlobalCss);

  return (
    <div data-theme={theme}>
      {workspaceMode === 'studio' ? (
        <StudioWorkspace
          active={active && workspaceMode === 'studio'}
          theme={theme}
          bridgeConnected={bridgeConnected}
          designTokens={designTokens}
          initialNode={grabbedNode}
          initialOverrideRules={previewOverrides}
          viewportMode={viewportMode}
          emulationMode={emulationMode}
          compareActive={compareOriginal}
          initialMode={studioInitialMode}
          openExportTrigger={studioExportTrigger}
          inspectElementFallback={inspectElementFallback}
          postToBridge={postToBridge}
          onSyncOverrideRules={handleSyncStudioOverrides}
          onSetViewportMode={setViewportMode}
          onToggleEmulationMode={() => {
            setEmulationMode((m) => {
              const next = m === 'css' ? 'debugger' : 'css';
              showToast(next === 'debugger' ? 'True Emulation enabled (chrome.debugger)' : 'CSS Frame enabled (no infobar)');
              return next;
            });
          }}
          onSetCompare={setCompareOriginal}
          onToggleTheme={handleToggleTheme}
          onCopyText={handleCopyText}
          onSwitchToLens={() => {
            setWorkspaceMode('lens');
            showToast('Switched to Visual Lens');
          }}
          onCloseWorkspace={() => {
            setWorkspaceMode('lens');
            setActive(false);
            safeSendMessage({ type: 'TOGGLE_EDITOR', active: false });
          }}
          onToast={showToast}
        />
      ) : (
        <>
          <VisualScanOverlay
            scanning={scanning}
            scanStageIndex={scanStageIndex}
            scanProgress={scanProgress}
            discoveredRegions={snapshot?.regions ?? []}
            revealedCount={revealedCount}
            onSkipScan={finishScanSequence}
            pickMode={pickMode}
            hoveredNode={hoveredNode}
            onCancelPick={() => {
              setPickMode(false);
              if (snapshot) setSpotlightOpen(true);
            }}
            showAuditPins={activeAction === 'page-audit' && Boolean(snapshot)}
            auditIssues={snapshot?.auditIssues ?? []}
            activeAuditIssueId={activeAuditIssueId}
            onSelectAuditPin={(issue) => {
              handleLocateIssue(issue);
              setActiveAction('page-audit');
              setSpotlightOpen(true);
            }}
            showTabOrder={activeAction === 'page-audit' && showTabOrder && Boolean(snapshot)}
            focusableElements={snapshot?.focusableElements ?? []}
          />

          {/* Slim top banner when previewing layout/theme/viewport or playing motion unobstructed */}
          {!spotlightOpen &&
            !scanning &&
            !pickMode &&
            (activePreviewTitle || motionPlaybackBanner || viewportMode !== 'full') && (
              <div
                data-morph-ignore="true"
                className="pointer-events-auto morph-surface morph-enter fixed inset-x-3 top-16 z-[2147483644] mx-auto flex w-fit max-w-[calc(100vw-24px)] flex-wrap items-center justify-center gap-2 rounded-xl border border-blue-500/40 bg-surface/95 px-3 py-1.5 text-[11px] text-ink backdrop-blur-md"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <span className="truncate font-medium">
                  {motionPlaybackBanner
                    ? 'Motion Flow Live Preview'
                    : activePreviewTitle
                    ? `Live Preview: ${activePreviewTitle}`
                    : `Viewport: ${viewportMode === 'tablet' ? '768px' : '390px'} (${emulationMode === 'debugger' ? 'Emulated' : 'CSS Frame'})`}
                </span>
                {emulationMode === 'debugger' && viewportMode !== 'full' && (
                  <button
                    type="button"
                    onClick={() => {
                      setEmulationMode('css');
                      safeSendMessage({ type: 'SET_DEVICE_VIEWPORT', width: null });
                      showToast('Detached debugger — switched to CSS Frame');
                    }}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300 whitespace-nowrap hover:bg-amber-500/25"
                  >
                    Detach
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setMotionPlaybackBanner(false);
                    setSpotlightOpen(true);
                  }}
                  className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-0.5 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-blue-500"
                >
                  <Eye className="h-3 w-3" />
                  <span>Back to Spotlight</span>
                </button>
                {liveCssDiff.trim().length > 0 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setCompareOriginal((v) => !v)}
                      className={`inline-flex shrink-0 items-center gap-1 rounded-lg border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                        compareOriginal
                          ? 'border-amber-500/50 bg-amber-500/20 text-amber-300'
                          : 'border-surface-border bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink'
                      }`}
                    >
                      <GitCompare className="h-3 w-3" />
                      <span>{compareOriginal ? 'Viewing Original' : 'Compare'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleCopyText(liveCssDiff, 'Copied live CSS diff')}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300 whitespace-nowrap hover:bg-emerald-500/25"
                    >
                      <Code2 className="h-3 w-3" />
                      <span>Copy CSS</span>
                    </button>
                  </>
                )}
                {(activePreviewTitle || viewportMode !== 'full') && (
                  <button
                    type="button"
                    onClick={handleClearPreview}
                    className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-surface-border bg-surface-input px-2 py-0.5 text-[11px] text-ink-muted whitespace-nowrap hover:bg-surface-hover hover:text-ink"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Restore</span>
                  </button>
                )}
              </div>
            )}

          {spotlightOpen && snapshot && !scanning && (
            <VisualIntelligenceModal
              activeAction={activeAction}
              snapshot={snapshot}
              deepScan={deepScanReport}
              scanScore={scanScore}
              scanScoreDelta={scanScoreDelta}
              scanSynced={scanSynced}
              designTokens={designTokens}
              grabbedNode={grabbedNode}
              liveCssDiff={liveCssDiff}
              activePreviewId={activePreviewId}
              activeThemeRemixId={activeThemeRemixId}
              activeVisionFilterId={activeVisionFilterId}
              viewportMode={viewportMode}
              appliedFixIds={appliedFixIds}
              activeAuditIssueId={activeAuditIssueId}
              canUndo={canUndo}
              showTabOrder={showTabOrder}
              compareOriginal={compareOriginal}
              onUndo={handleUndo}
              onToggleTabOrder={() => setShowTabOrder((v) => !v)}
              onToggleCompare={() => setCompareOriginal((v) => !v)}
              onSelectTab={(nextAction) => {
                setActiveAction(nextAction);
                setMotionPlaybackBanner(false);
              }}
              onStartPickMode={() => {
                setSpotlightOpen(false);
                setPickMode(true);
              }}
              onGrabLandmark={(vreId) => {
                if (bridgeConnectedRef.current) {
                  postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId });
                } else {
                  const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
                  if (el) {
                    const node = inspectElementFallback(el);
                    setGrabbedNode(node);
                    setPickMode(false);
                    setActiveAction('grab-component');
                    setSpotlightOpen(true);
                    showToast(`Grabbed <${node.componentName} />`);
                  }
                }
              }}
              onLocateElement={handleLocateElement}
              onTweakElementStyle={handleTweakElementStyle}
              onApplyElementText={handleApplyElementText}
              onResetElement={handleResetElement}
              onExtractSvgAsset={(vreId) => {
                if (bridgeConnectedRef.current) {
                  postToBridge({ source: 'morph-content-script', type: 'EXTRACT_ASSET', vreId });
                } else {
                  const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
                  const svg = el?.tagName.toLowerCase() === 'svg' ? el : el?.querySelector('svg');
                  const img = el?.tagName.toLowerCase() === 'img' ? (el as HTMLImageElement) : el?.querySelector('img');
                  if (svg) handleCopyText(svg.outerHTML, 'Copied inline <svg> markup');
                  else if (img?.src) handleCopyText(img.src, 'Copied image URL');
                  else showToast('No inline SVG or image found inside component');
                }
              }}
              onPreviewLayout={handlePreviewLayout}
              onSetViewportMode={setViewportMode}
              onClearPreview={handleClearPreview}
              onLocateIssue={handleLocateIssue}
              onApplyAuditFix={handleApplyAuditFix}
              onFixAllAuditIssues={handleFixAllAuditIssues}
              onPlayMotion={handlePlayMotion}
              onPlayAllMotion={handlePlayAllMotion}
              onApplyThemeRemix={handleApplyThemeRemix}
              onSelectVisionFilter={handleSelectVisionFilter}
              onRescan={() => startVisualScan(activeAction)}
              onOpenStudio={handleOpenEditorStudio}
              onEditInStudio={handleEditInStudio}
              onCopyText={handleCopyText}
              onClose={() => setSpotlightOpen(false)}
            />
          )}

          <MorphLensBar
            activeAction={activeAction}
            spotlightOpen={spotlightOpen}
            pickMode={pickMode}
            scanning={scanning}
            theme={theme}
            hasSnapshot={Boolean(snapshot)}
            onSelectAction={(action) => handleSelectAction(action, false)}
            onRescan={() => startVisualScan(activeAction)}
            onOpenStudio={handleOpenEditorStudio}
            onToggleTheme={handleToggleTheme}
            onCloseStudio={() => {
              clearScanTimers();
              setScanning(false);
              setPickMode(false);
              setSpotlightOpen(false);
              setViewportMode('full');
              setActive(false);
              safeSendMessage({ type: 'TOGGLE_EDITOR', active: false });
            }}
          />
        </>
      )}

      {toast && (
        <div
          role="status"
          className="pointer-events-none morph-enter fixed inset-x-3 bottom-16 z-[2147483647] mx-auto w-fit max-w-[calc(100vw-24px)] truncate rounded-full border border-surface-border bg-surface/95 px-3.5 py-1.5 text-[11px] font-medium text-ink shadow-xl backdrop-blur-md"
        >
          {toast}
        </div>
      )}
    </div>
  );
};

function mountShadowEditor() {
  if (document.getElementById(HOST_ID)) return;

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.zIndex = '2147483647';
  host.style.pointerEvents = 'none';

  const shadowRoot = host.attachShadow({ mode: 'open' });

  const styleEl = document.createElement('style');
  styleEl.textContent = shadowCss;
  shadowRoot.appendChild(styleEl);

  const appContainer = document.createElement('div');
  appContainer.style.position = 'relative';
  appContainer.style.width = '100%';
  appContainer.style.height = '100%';
  shadowRoot.appendChild(appContainer);

  document.documentElement.appendChild(host);

  createRoot(appContainer).render(
    <StudioErrorBoundary>
      <EditorApp />
    </StudioErrorBoundary>
  );
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', mountShadowEditor);
} else {
  mountShadowEditor();
}
