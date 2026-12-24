import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import shadowCss from './styles.css?inline';
import type {
  ActiveSurface,
  ComputedBox,
  ContentToPageMessage,
  DesignBugFinding,
  DesignBugReport,
  DesignToken,
  ExtensionMessage,
  FiberNodeInfo,
  KeyframeStop,
  PageToContentMessage,
  QuickActionKind,
  RightDrawerSlot,
  RuntimeErrorEntry,
  StudioMode,
  VisualAuditIssue,
  VisualScanSnapshot,
} from '../types/editor';
import {
  computeScanDiff,
  type ScanDiffSummary,
  type ScanMetricsSnapshot,
} from '../utils/scanDiff';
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
import type { HoverHighlightTarget } from '../utils/hoverHighlight';

import { areOverrideRulesEqual } from '../utils/overrideDiff';
import { collectDeepScanReport, computeScanScore, type DeepScanReport } from '../utils/deepScan';
import {
  SCAN_REDUCED_DURATION_MS,
  getRevealedRegionCount,
  getScanProgress,
  getScanStageIndex,
} from '../utils/scanTiming';
import { VisualScanOverlay } from './components/VisualScanOverlay';
import { BugPinsOverlay } from './components/BugPinsOverlay';
import { CommandPalette } from './components/CommandPalette';
import { Code2, Eye, GitCompare, RotateCcw } from 'lucide-react';
import { MorphLogo } from '../components/MorphLogo';
import {
  buildBugFixAgentPrompt,
  clearDismissedBugIds,
  loadDismissedBugIds,
  normalizePageKey,
  promoteFindingToTasteRule,
  runDesignBugBot,
  saveDismissedBugIds,
} from '../utils/designBugBot';
import { appendScoreHistory, toggleSurface } from '../utils/shellState';
import { TASTE_PRESETS, loadTasteProfile, saveTasteProfile, scanLiveDomSlop, type TastePresetId } from '../utils/antiSlop';
import { extractHostname, loadDomainBaseline } from '../utils/tokenMemory';
import { scanLayoutDebugFallback } from '../utils/studioBridge';
import {
  DEFAULT_MORPH_SETTINGS,
  buildMcpEndpoints,
  loadMorphSettings,
  resolveEffectiveTheme,
  saveMorphSettings,
  subscribeMorphSettings,
  type MorphSettings,
} from '../utils/settingsStore';

const StudioWorkspace = React.lazy(() =>
  import('./components/StudioWorkspace').then((m) => ({ default: m.StudioWorkspace }))
);
const VisualIntelligenceModal = React.lazy(() =>
  import('./components/VisualIntelligenceModal').then((m) => ({ default: m.VisualIntelligenceModal }))
);
const DesignBugBotPanel = React.lazy(() =>
  import('./components/DesignBugBotPanel').then((m) => ({ default: m.DesignBugBotPanel }))
);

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
      const msg = this.state.error.message || 'Unexpected render error';
      return (
        <div
          role="alert"
          className="pointer-events-auto fixed bottom-4 right-4 z-[2147483647] flex max-w-sm items-center gap-2.5 rounded-xl border border-rose-500/40 bg-surface px-3 py-2.5 text-[11px] text-ink shadow-2xl"
        >
          <MorphLogo size={18} variant="wireframe" title="Morph Studio" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-rose-400">Morph Lens recovered</p>
            <p className="truncate text-[10px] text-ink-muted" title={msg}>
              {msg}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              try {
                navigator.clipboard?.writeText(`${msg}\n${this.state.error?.stack || ''}`);
              } catch {
                // Ignore clipboard errors in restricted frames
              }
            }}
            className="shrink-0 rounded-md border border-surface-border bg-surface-input px-2 py-1 text-[10px] font-medium text-ink-muted hover:text-ink"
          >
            Copy
          </button>
          <button
            type="button"
            onClick={() => this.setState((s) => ({ error: null, resetKey: s.resetKey + 1 }))}
            className="shrink-0 rounded-md bg-blue-600 px-2 py-1 text-[10px] font-semibold text-white hover:bg-blue-500"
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
  const [activeSurface, setActiveSurface] = useState<ActiveSurface>('none');
  const activeSurfaceRef = useRef<ActiveSurface>('none');
  activeSurfaceRef.current = activeSurface;
  const active = activeSurface !== 'none';
  const setActive = useCallback((next: boolean) => {
    setActiveSurface((cur) => {
      if (next) return cur === 'none' ? 'studio' : cur;
      return 'none';
    });
  }, []);
  const [morphSettings, setMorphSettings] = useState<MorphSettings>(DEFAULT_MORPH_SETTINGS);
  const morphSettingsRef = useRef<MorphSettings>(DEFAULT_MORPH_SETTINGS);
  morphSettingsRef.current = morphSettings;
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    resolveEffectiveTheme(DEFAULT_MORPH_SETTINGS.theme)
  );

  const [snapshot, setSnapshot] = useState<VisualScanSnapshot | null>(null);
  const [deepScanReport, setDeepScanReport] = useState<DeepScanReport | null>(null);
  const [scanScore, setScanScore] = useState<number | null>(null);
  const [scanScoreDelta, setScanScoreDelta] = useState<number | null>(null);
  const [scanDiff, setScanDiff] = useState<ScanDiffSummary | null>(null);
  const previousMetricsRef = useRef<ScanMetricsSnapshot | null>(null);
  const [scanSynced, setScanSynced] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const snapshotRef = useRef<VisualScanSnapshot | null>(null);
  snapshotRef.current = snapshot;

  const [designTokens, setDesignTokens] = useState<DesignToken[]>([]);
  const [scanning, setScanning] = useState(false);
  const [postScanHighlights, setPostScanHighlights] = useState(false);
  const [scanStageIndex, setScanStageIndex] = useState(0);
  const [scanProgress, setScanProgress] = useState(0);
  const [revealedCount, setRevealedCount] = useState(0);

  const [activeAction, setActiveAction] = useState<QuickActionKind>('design-md');
  const activeActionRef = useRef<QuickActionKind>('design-md');
  activeActionRef.current = activeAction;

  // Unified authoritative shell drawer state: strictly max 1 right drawer open at a time
  const [rightDrawer, setRightDrawer] = useState<RightDrawerSlot>('none');
  const rightDrawerRef = useRef<RightDrawerSlot>('none');
  rightDrawerRef.current = rightDrawer;
  const [peekMode, setPeekMode] = useState(false);

  const spotlightOpen = rightDrawer === 'system';
  const bugBotOpen = rightDrawer === 'bugbot';

  const setSpotlightOpen = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setRightDrawer((cur) => {
      const open = typeof next === 'function' ? next(cur === 'system') : next;
      if (open) return 'system';
      return cur === 'system' ? 'none' : cur;
    });
  }, []);

  const setBugBotOpen = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setRightDrawer((cur) => {
      const open = typeof next === 'function' ? next(cur === 'bugbot') : next;
      if (open) return 'bugbot';
      return cur === 'bugbot' ? 'none' : cur;
    });
  }, []);

  const [showLensPalette, setShowLensPalette] = useState(false);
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
  // Default to Calm Canvas (unified 3-zone workspace)
  const [workspaceMode, setWorkspaceMode] = useState<'lens' | 'studio'>('studio');
  const workspaceModeRef = useRef<'lens' | 'studio'>('studio');
  workspaceModeRef.current = workspaceMode;
  const [hoverTarget, setHoverTarget] = useState<HoverHighlightTarget | null>(null);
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
  const hasHydratedRouteOverridesRef = useRef(false);
  const pendingRestoredCountRef = useRef(0);
  const textOriginalsRef = useRef<Map<string, string>>(new Map());
  const lastFallbackHoverElRef = useRef<HTMLElement | null>(null);

  // Design Bug Bot state
  const currentPageKey = typeof window !== 'undefined' ? normalizePageKey(window.location.href) : 'default';
  const [bugBotRunning, setBugBotRunning] = useState(false);
  const [bugBotReport, setBugBotReport] = useState<DesignBugReport | null>(null);
  const bugBotReportRef = useRef<DesignBugReport | null>(null);
  bugBotReportRef.current = bugBotReport;
  const [previewingBugIds, setPreviewingBugIds] = useState<string[]>([]);
  const previewingBugIdsRef = useRef<string[]>([]);
  previewingBugIdsRef.current = previewingBugIds;
  const [dismissedBugIds, setDismissedBugIds] = useState<string[]>(() => loadDismissedBugIds(currentPageKey));
  const dismissedBugIdsRef = useRef<string[]>(dismissedBugIds);
  dismissedBugIdsRef.current = dismissedBugIds;
  const [autoCheckHmr, setAutoCheckHmr] = useState<boolean>(DEFAULT_MORPH_SETTINGS.bugBotAutoHmr);
  const autoCheckHmrRef = useRef(autoCheckHmr);
  autoCheckHmrRef.current = autoCheckHmr;
  const [lastHmrAt, setLastHmrAt] = useState<number | null>(null);
  const [bugBotMinimized, setBugBotMinimized] = useState(false);
  const [bugBotScoreHistory, setBugBotScoreHistory] = useState<number[]>([]);
  const [focusedBugId, setFocusedBugId] = useState<string | null>(null);
  const bugBotRuntimeErrorsRef = useRef<RuntimeErrorEntry[]>([]);
  const [mcpLive, setMcpLive] = useState(false);
  const fallbackBugPreviewBackupRef = useRef<
    Map<string, Array<{ prop: string; value: string; priority: string }>>
  >(new Map());

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2200);
  }, []);

  const executeDesignBugBot = useCallback(
    (
      overrideSnapshot?: VisualScanSnapshot | null,
      opts?: { isHmr?: boolean; dismissedOverride?: string[]; previewingOverride?: string[] }
    ): DesignBugReport => {
      setBugBotRunning(true);
      const snap =
        overrideSnapshot ??
        snapshotRef.current ??
        runUniversalVisualScan({
          getOrAssignVreId: assignFallbackVreId,
          getFiberComponent: (el) => ({
            reactName: inferSemanticComponentName(el),
            isComponentRoot: false,
          }),
        });
      if (!snapshotRef.current) {
        setSnapshot(snap);
      }
      const deep = collectDeepScanReport(document, window);
      const tasteProfile = loadTasteProfile(typeof window !== 'undefined' ? window.location.origin : undefined);
      const preferredPreset = morphSettingsRef.current.tastePresetId as TastePresetId;
      const effectiveTaste =
        preferredPreset && TASTE_PRESETS.some((p) => p.id === preferredPreset)
          ? { ...tasteProfile, preset: preferredPreset }
          : tasteProfile;
      const slopIssues = scanLiveDomSlop(document, effectiveTaste);
      const domainBaseline = loadDomainBaseline(extractHostname(snap.url || window.location.href));
      const { overflows } = scanLayoutDebugFallback(assignFallbackVreId);
      const report = runDesignBugBot({
        pageKey: normalizePageKey(snap.url || window.location.href),
        snapshot: snap,
        deepScan: deep,
        domainBaseline,
        slopIssues,
        tasteProfile: effectiveTaste,
        runtimeErrors: bugBotRuntimeErrorsRef.current,
        overflows,
        previousReport: bugBotReportRef.current,
        dismissedIds: opts?.dismissedOverride ?? dismissedBugIdsRef.current,
        previewingIds: opts?.previewingOverride ?? previewingBugIdsRef.current,
      });
      setBugBotReport(report);
      bugBotReportRef.current = report;
      setBugBotScoreHistory((prev) => appendScoreHistory(prev, report.score, 6));
      const openFindings = report.findings.filter((f) => f.status !== 'dismissed');
      const openCount = openFindings.length;
      const criticalCount = openFindings.filter((f) => f.severity === 'critical').length;
      safeSendMessage({
        type: 'UPDATE_BUGBOT_BADGE',
        openCount,
        criticalCount,
        score: report.score,
      });
      try {
        chrome.storage?.local?.get('morph_last_scan', (existing) => {
          const prev =
            existing?.morph_last_scan && typeof existing.morph_last_scan === 'object'
              ? (existing.morph_last_scan as Record<string, unknown>)
              : {
                  url: snap.url,
                  title: snap.title,
                  componentsCount: snap.componentsCount,
                  colorCount: snap.palette.length,
                  contrastPassCount: snap.contrastPassCount,
                  contrastTotalCount: snap.contrastTotalCount,
                  h1BodyRatio: snap.h1BodyRatio,
                  auditCount: snap.auditIssues.length,
                  paletteHexes: snap.palette.slice(0, 6).map((p) => p.hex),
                  scannedAt: snap.scannedAt,
                };
          void chrome.storage?.local?.set({
            morph_last_scan: {
              ...prev,
              bugBotScore: report.score,
              bugBotOpenCount: openCount,
            },
          });
        });
      } catch {
        // Ignore storage errors
      }
      if (opts?.isHmr) {
        setLastHmrAt(Date.now());
      }
      setBugBotRunning(false);
      return report;
    },
    []
  );

  // Check MCP server reachability when Bug Bot surface or drawer opens
  const isBugBotVisible = activeSurface === 'bugbot' || bugBotOpen;
  useEffect(() => {
    if (!isBugBotVisible) return;
    if (typeof chrome !== 'undefined' && chrome.runtime?.id === 'morph-web-studio') {
      setMcpLive(false);
      return;
    }
    let cancelled = false;
    const ctrl = new AbortController();
    const timer = window.setTimeout(() => ctrl.abort(), 900);
    const { healthUrl } = buildMcpEndpoints(morphSettings.mcpPort);
    fetch(healthUrl, { method: 'GET', signal: ctrl.signal })
      .then((res) => {
        if (!cancelled) setMcpLive(res.ok);
      })
      .catch(() => {
        if (!cancelled) setMcpLive(false);
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [isBugBotVisible, morphSettings.mcpPort]);

  const applyFallbackBugPreview = useCallback(
    (vreId: string, fixedCss: Record<string, string>, enabled: boolean) => {
      const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
      if (!el) return;
      const toKebab = (p: string) => (p.startsWith('--') ? p : p.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`));
      if (!enabled) {
        const backup = fallbackBugPreviewBackupRef.current.get(vreId);
        if (backup) {
          for (const item of backup) {
            if (item.value) el.style.setProperty(item.prop, item.value, item.priority);
            else el.style.removeProperty(item.prop);
          }
          fallbackBugPreviewBackupRef.current.delete(vreId);
        }
        return;
      }
      if (!fallbackBugPreviewBackupRef.current.has(vreId)) {
        const keys = [...Object.keys(fixedCss).map(toKebab), 'outline', 'outline-offset'];
        fallbackBugPreviewBackupRef.current.set(
          vreId,
          keys.map((prop) => ({
            prop,
            value: el.style.getPropertyValue(prop),
            priority: el.style.getPropertyPriority(prop),
          }))
        );
      }
      for (const [rawProp, val] of Object.entries(fixedCss)) {
        if (val?.trim()) el.style.setProperty(toKebab(rawProp), val, 'important');
      }
      el.style.setProperty('outline', '2px dashed #10b981', 'important');
      el.style.setProperty('outline-offset', '2px', 'important');
    },
    []
  );

  const handleToggleBugPreview = useCallback(
    (finding: DesignBugFinding) => {
      if (!finding.vreId || !finding.fixedCss) return;
      const isActive = previewingBugIdsRef.current.includes(finding.id);
      const nextEnabled = !isActive;
      if (bridgeConnectedRef.current) {
        postToBridge({
          source: 'morph-content-script',
          type: 'PREVIEW_BUG_FIX',
          vreId: finding.vreId,
          fixedCss: finding.fixedCss,
          enabled: nextEnabled,
        });
      } else {
        applyFallbackBugPreview(finding.vreId, finding.fixedCss, nextEnabled);
      }
      const nextIds = nextEnabled
        ? Array.from(new Set([...previewingBugIdsRef.current, finding.id]))
        : previewingBugIdsRef.current.filter((id) => id !== finding.id);
      setPreviewingBugIds(nextIds);
      previewingBugIdsRef.current = nextIds;
      setBugBotReport((prev) =>
        prev
          ? {
              ...prev,
              findings: prev.findings.map((f) =>
                f.id === finding.id
                  ? { ...f, status: f.status === 'dismissed' ? 'dismissed' : nextEnabled ? 'previewing' : 'open' }
                  : f
              ),
            }
          : prev
      );
      showToast(nextEnabled ? 'Previewing Fixed live styles' : 'Restored Current styles');
    },
    [applyFallbackBugPreview, showToast]
  );

  const handleToggleBugDismiss = useCallback(
    (finding: DesignBugFinding) => {
      const pageKey = normalizePageKey(window.location.href);
      const isDismissed = dismissedBugIdsRef.current.includes(finding.id);
      const nextDismissed = isDismissed
        ? dismissedBugIdsRef.current.filter((id) => id !== finding.id)
        : Array.from(new Set([...dismissedBugIdsRef.current, finding.id]));
      setDismissedBugIds(nextDismissed);
      dismissedBugIdsRef.current = nextDismissed;
      saveDismissedBugIds(pageKey, nextDismissed);
      if (!isDismissed && previewingBugIdsRef.current.includes(finding.id) && finding.vreId && finding.fixedCss) {
        handleToggleBugPreview(finding);
      }
      executeDesignBugBot(snapshotRef.current, { dismissedOverride: nextDismissed });
      showToast(isDismissed ? 'Restored finding to QA score' : 'Dismissed exception');
    },
    [executeDesignBugBot, handleToggleBugPreview, showToast]
  );

  const handleSaveBugToTaste = useCallback(
    (finding: DesignBugFinding) => {
      const origin = typeof window !== 'undefined' ? window.location.origin : undefined;
      const taste = loadTasteProfile(origin);
      const result = promoteFindingToTasteRule(finding, taste, { origin, persist: true });
      try {
        navigator.clipboard?.writeText(result.agentsMd).catch(() => {});
      } catch {
        // Ignore clipboard errors
      }
      showToast(`Saved rule to Taste & copied AGENTS.md`);
    },
    [showToast]
  );

  const handleApplyBugToCode = useCallback(
    async (finding: DesignBugFinding) => {
      const promptText = buildBugFixAgentPrompt(finding, window.location.href);
      const canMcpPatch =
        mcpLive &&
        finding.sourceLocation?.fileName &&
        finding.suggestedTailwind &&
        (finding.suggestedTailwind.add.length > 0 || finding.suggestedTailwind.remove.length > 0);
      if (canMcpPatch) {
        try {
          const settings = morphSettingsRef.current;
          const headers: Record<string, string> = { 'Content-Type': 'application/json' };
          if (settings.mcpToken.trim()) headers['X-Morph-Token'] = settings.mcpToken.trim();
          const { mcpCallUrl } = buildMcpEndpoints(settings.mcpPort);
          const res = await fetch(mcpCallUrl, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              name: 'apply_simple_patch',
              arguments: {
                filePath: finding.sourceLocation!.fileName,
                lineNumber: finding.sourceLocation!.lineNumber,
                addTailwindClasses: finding.suggestedTailwind!.add,
                removeTailwindClasses: finding.suggestedTailwind!.remove,
              },
            }),
          });
          if (res.ok) {
            showToast('Applied Tailwind fix via MCP');
            return;
          }
        } catch {
          // Fall through to prompt copy
        }
      }
      navigator.clipboard
        ?.writeText(promptText)
        .then(() => showToast('Copied agent fix prompt'))
        .catch(() => showToast('Clipboard unavailable'));
    },
    [mcpLive, showToast]
  );

  const handleToggleAutoHmr = useCallback(() => {
    setAutoCheckHmr((prev) => {
      const next = !prev;
      autoCheckHmrRef.current = next;
      void saveMorphSettings({ bugBotAutoHmr: next });
      showToast(next ? 'Auto-check on HMR enabled' : 'Auto-check on HMR paused');
      return next;
    });
  }, [showToast]);

  const handlePreviewAllSafeFixes = useCallback(() => {
    const report = bugBotReportRef.current;
    if (!report) return;
    const safeFindings = report.findings.filter(
      (f) => f.status !== 'dismissed' && f.vreId && f.fixedCss && Object.keys(f.fixedCss).length > 0
    );
    if (safeFindings.length === 0) return;

    const currentSet = new Set(previewingBugIdsRef.current);
    const shouldEnable = !safeFindings.every((f) => currentSet.has(f.id));

    for (const f of safeFindings) {
      if (!f.vreId || !f.fixedCss) continue;
      if (bridgeConnectedRef.current) {
        postToBridge({
          source: 'morph-content-script',
          type: 'PREVIEW_BUG_FIX',
          vreId: f.vreId,
          fixedCss: f.fixedCss,
          enabled: shouldEnable,
        });
      } else {
        applyFallbackBugPreview(f.vreId, f.fixedCss, shouldEnable);
      }
      if (shouldEnable) currentSet.add(f.id);
      else currentSet.delete(f.id);
    }

    const nextIds = Array.from(currentSet);
    setPreviewingBugIds(nextIds);
    previewingBugIdsRef.current = nextIds;
    setBugBotReport((prev) =>
      prev
        ? {
            ...prev,
            findings: prev.findings.map((f) => {
              if (f.status === 'dismissed') return f;
              if (!safeFindings.some((sf) => sf.id === f.id)) return f;
              return { ...f, status: shouldEnable ? 'previewing' : 'open' };
            }),
          }
        : prev
    );
    showToast(
      shouldEnable
        ? `Previewing ${safeFindings.length} safe fix${safeFindings.length === 1 ? '' : 'es'}`
        : 'Restored all Current styles'
    );
  }, [applyFallbackBugPreview, showToast]);

  const handleToggleBugBot = useCallback(() => {
    setActiveSurface((prev) => {
      const next = toggleSurface(prev, 'bugbot');
      if (next === 'bugbot') {
        setBugBotMinimized(false);
        setPostScanHighlights(false);
        setPickMode(false);
        setRightDrawer('none');
        if (!bugBotReportRef.current) {
          window.setTimeout(() => {
            executeDesignBugBot(snapshotRef.current);
          }, 0);
        }
        if (bridgeConnectedRef.current) {
          postToBridge({ source: 'morph-content-script', type: 'REQUEST_RUNTIME_ERRORS' });
        }
      }
      return next;
    });
  }, [executeDesignBugBot]);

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

  const ensureSnapshotForSystem = useCallback((): VisualScanSnapshot => {
    if (snapshotRef.current) return snapshotRef.current;
    const snap = runUniversalVisualScan({
      getOrAssignVreId: assignFallbackVreId,
      getFiberComponent: (el) => ({
        reactName: inferSemanticComponentName(el),
        isComponentRoot: false,
      }),
    });
    const { deep, score } = persistScanSummary(snap);
    setSnapshot(snap);
    setDeepScanReport(deep);
    setScanScore(score);
    executeDesignBugBot(snap);
    return snap;
  }, [executeDesignBugBot, persistScanSummary]);

  const handleToggleSystemDrawer = useCallback(() => {
    setRightDrawer((prev) => {
      if (prev === 'system') {
        setHoverTarget(null);
        return 'none';
      }
      ensureSnapshotForSystem();
      setPostScanHighlights(false);
      setPickMode(false);
      return 'system';
    });
  }, [ensureSnapshotForSystem]);

  const handleOpenSystemTab = useCallback(
    (action: QuickActionKind) => {
      ensureSnapshotForSystem();
      setActiveAction(action);
      setPostScanHighlights(false);
      setPickMode(false);
      setRightDrawer('system');
    },
    [ensureSnapshotForSystem]
  );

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
        const settings = morphSettingsRef.current;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (settings.mcpToken.trim()) headers['X-Morph-Token'] = settings.mcpToken.trim();
        const { scanUrl } = buildMcpEndpoints(settings.mcpPort);
        const controller = new AbortController();
        const timer = window.setTimeout(() => controller.abort(), 900);
        const res = await fetch(scanUrl, {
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

  useEffect(() => {
    return () => {
      clearScanTimers();
      if (toastTimerRef.current) {
        window.clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
    };
  }, [clearScanTimers]);

  // Hydrate and live-sync centralized MorphSettings across Popup and all tabs
  useEffect(() => {
    let mounted = true;
    const applySettings = (next: MorphSettings, prev?: MorphSettings) => {
      setMorphSettings(next);
      morphSettingsRef.current = next;
      setTheme(resolveEffectiveTheme(next.theme));
      setAutoCheckHmr(next.bugBotAutoHmr);
      autoCheckHmrRef.current = next.bugBotAutoHmr;

      if (prev && prev.tastePresetId !== next.tastePresetId && typeof window !== 'undefined') {
        const origin = window.location.origin;
        const curTaste = loadTasteProfile(origin);
        const presetMeta = TASTE_PRESETS.find((p) => p.id === next.tastePresetId);
        if (presetMeta) {
          saveTasteProfile(
            {
              ...curTaste,
              preset: presetMeta.id,
              antiSlopRules: presetMeta.suggestedRules.length > 0 ? presetMeta.suggestedRules : curTaste.antiSlopRules,
            },
            origin
          );
        }
      }
    };

    void loadMorphSettings().then((s) => {
      if (mounted) applySettings(s);
    });
    const unsub = subscribeMorphSettings((next, prev) => {
      if (mounted) applySettings(next, prev);
    });

    const mq = typeof window !== 'undefined' ? window.matchMedia?.('(prefers-color-scheme: dark)') : null;
    const onSchemeChange = () => {
      if (mounted && morphSettingsRef.current.theme === 'system') {
        setTheme(resolveEffectiveTheme('system'));
      }
    };
    mq?.addEventListener?.('change', onSchemeChange);

    return () => {
      mounted = false;
      unsub();
      mq?.removeEventListener?.('change', onSchemeChange);
    };
  }, []);

  const finishScanSequence = useCallback(
    (snapOverride?: VisualScanSnapshot) => {
      clearScanTimers();
      setScanProgress(100);
      setScanning(false);
      const target = pendingActionAfterScanRef.current;
      setActiveAction(target);
      const regionsCount = (snapOverride ?? snapshotRef.current)?.regions.length ?? 0;
      if (target === 'grab-component') {
        setSpotlightOpen(false);
        setPostScanHighlights(false);
        setPickMode(true);
        showToast('Target Lens ready — click any element on the page');
      } else if (regionsCount > 0) {
        // Show post-scan highlights unobstructed; clicking a region or tab opens Spotlight, Esc dismisses
        setPickMode(false);
        setSpotlightOpen(false);
        setPostScanHighlights(true);
      } else {
        setPickMode(false);
        setPostScanHighlights(false);
        setSpotlightOpen(true);
      }
    },
    [clearScanTimers, showToast]
  );

  const completeRealScan = useCallback(
    (snap: VisualScanSnapshot) => {
      const { deep, score } = persistScanSummary(snap);
      const nextMetrics: ScanMetricsSnapshot = {
        url: snap.url,
        score,
        issuesCount: snap.auditIssues.length,
        contrastPassCount: snap.contrastPassCount,
        overflowCount: snap.overflowCount,
        scannedAt: snap.scannedAt,
      };
      const diff = computeScanDiff(previousMetricsRef.current, nextMetrics);
      previousMetricsRef.current = nextMetrics;
      setScanDiff(diff);
      setScanScoreDelta(diff ? diff.scoreDelta : null);
      setSnapshot(snap);
      setDeepScanReport(deep);
      setScanScore(score);
      executeDesignBugBot(snap);
      clearScanTimers();

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      // Match @beui/wave-reveal default total duration (0.42s gather + 1.6s sweep + 0.9s linger)
      const totalMs = prefersReduced ? SCAN_REDUCED_DURATION_MS : 2960;
      const startedAt = performance.now();
      let settled = false;

      const finalize = () => {
        if (settled) return;
        settled = true;
        finishScanSequence(snap);
        showToast(
          pendingActionAfterScanRef.current === 'grab-component'
            ? 'Target Lens ready — click any element on the page'
            : snap.regions.length > 0
            ? `Scan complete · Score ${score}/100 — click a highlight or press Esc`
            : `Scan complete · Score ${score}/100`
        );
        void syncScanToBackend(snap, deep, score).then((statusMsg) => {
          if (statusMsg.startsWith('Saved to MCP')) {
            showToast(statusMsg);
          }
        });
      };

      const tick = () => {
        if (settled) return;
        const elapsed = performance.now() - startedAt;
        const pct = getScanProgress(elapsed, totalMs);
        setScanProgress(pct);
        setScanStageIndex(getScanStageIndex(elapsed));
        setRevealedCount(getRevealedRegionCount(elapsed, snap.regions.length, totalMs));
        if (elapsed >= totalMs) {
          finalize();
        }
      };

      tick();
      if (settled) return;
      const intervalId = window.setInterval(tick, 40);
      const doneTimer = window.setTimeout(() => {
        window.clearInterval(intervalId);
        finalize();
      }, totalMs + 30);
      scanTimersRef.current.push(intervalId, doneTimer);
    },
    [clearScanTimers, finishScanSequence, persistScanSummary, showToast, syncScanToBackend]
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
      setPostScanHighlights(false);
      setMotionPlaybackBanner(false);
      setRevealedCount(0);
      setScanStageIndex(0);
      setScanProgress(12);
      setScanError(null);
      setScanning(true);

      try {
        postToBridge({ source: 'morph-content-script', type: 'REQUEST_DESIGN_TOKENS' });
        setScanProgress(38);
        postToBridge({ source: 'morph-content-script', type: 'RUN_VISUAL_SCAN' });
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Bridge unreachable — using local scan';
        setScanError(msg);
      }

      // Isolated-world fallback if MAIN bridge cannot execute on strict-CSP origins (allow 700ms for heavy React trees)
      const cspFallbackTimer = window.setTimeout(() => {
        if (!scanResolvedRef.current) {
          scanResolvedRef.current = true;
          try {
            const fallbackTokens = harvestTokensFallback();
            const fallbackSnapshot = runUniversalVisualScan({ getOrAssignVreId: assignFallbackVreId });
            setDesignTokens(fallbackTokens);
            setScanError(null);
            completeRealScan(fallbackSnapshot);
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Scan hit a page restriction';
            setScanError(msg);
            showToast(`Scan issue: ${msg}`);
            finishScanSequence();
          }
        }
      }, 700);

      // Hard safety ceiling so scan UI never hangs if a tab/script is throttled
      const safetyTimer = window.setTimeout(() => {
        if (!scanResolvedRef.current) {
          scanResolvedRef.current = true;
          setScanError('Scan timed out on this page — tap Retry to rescan.');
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
      setPostScanHighlights(false);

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

      setBugBotOpen(false);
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
        pendingRestoredCountRef.current = restored.length;
        setOverrideStack(createUndoStack(restored));
        setActivePreviewTitle('Saved Route Edits');
        return true;
      }
      return false;
    };

    let waitingAsync = false;
    let restoredSync = false;
    try {
      const raw = localStorage.getItem(key);
      if (raw) {
        restoredSync = Boolean(hydrateEntries(JSON.parse(raw) as PersistedStyleEntry[]));
        if (!restoredSync) {
          hasHydratedRouteOverridesRef.current = true;
        }
      } else if (chrome.storage?.local) {
        waitingAsync = true;
        chrome.storage.local.get(key, (data) => {
          try {
            if (!chrome.runtime?.lastError) {
              const restoredAsync = Boolean(hydrateEntries(data?.[key] as PersistedStyleEntry[] | undefined));
              if (!restoredAsync) {
                hasHydratedRouteOverridesRef.current = true;
              }
            } else {
              hasHydratedRouteOverridesRef.current = true;
            }
          } catch {
            hasHydratedRouteOverridesRef.current = true;
          }
        });
      }
    } catch {
      // Ignore storage errors
    } finally {
      if (!waitingAsync && !restoredSync) {
        hasHydratedRouteOverridesRef.current = true;
      }
    }
  }, []);

  useEffect(() => {
    const activeRules = compareOriginal ? [] : previewOverrides;
    postToBridge({ source: 'morph-content-script', type: 'APPLY_OVERRIDES', rules: activeRules });
    if (!bridgeConnectedRef.current) {
      applyOverridesDirect(activeRules);
    }

    // Do not overwrite/clear persisted overrides before initial hydration commits
    if (!hasHydratedRouteOverridesRef.current) {
      if (pendingRestoredCountRef.current > 0 && previewOverrides.length > 0) {
        hasHydratedRouteOverridesRef.current = true;
        pendingRestoredCountRef.current = 0;
      } else {
        return;
      }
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

    const listener = (
      msg: ExtensionMessage,
      _sender: chrome.runtime.MessageSender,
      sendResponse?: (response?: unknown) => void
    ) => {
      if (msg.type === 'PING_CONTENT') {
        sendResponse?.({
          ok: true,
          pong: true,
          url: window.location.href,
          hasSnapshot: Boolean(snapshotRef.current),
        });
        return;
      }
      if (msg.type === 'OPEN_SURFACE') {
        const nextSurface = msg.surface;
        clearScanTimers();
        setScanning(false);
        setPickMode(false);
        setPostScanHighlights(false);
        setShowLensPalette(false);
        setMotionPlaybackBanner(false);
        setHoverTarget(null);
        setFocusedBugId(null);

        if (nextSurface === 'none') {
          setRightDrawer('none');
          setViewportMode('full');
          setActiveSurface('none');
          return;
        }
        if (nextSurface === 'bugbot') {
          setRightDrawer('none');
          setBugBotMinimized(false);
          setActiveSurface('bugbot');
          if (bridgeConnectedRef.current) {
            postToBridge({ source: 'morph-content-script', type: 'REQUEST_RUNTIME_ERRORS' });
          }
          window.setTimeout(() => executeDesignBugBot(snapshotRef.current), 0);
          showToast('Design Bug Bot ready · Alt+B');
          return;
        }
        if (nextSurface === 'lens') {
          ensureSnapshotForSystem();
          setActiveAction('design-md');
          setRightDrawer('system');
          setActiveSurface('lens');
          return;
        }
        // 'studio'
        setWorkspaceMode('studio');
        setRightDrawer('none');
        setActiveSurface('studio');
        if (msg.vreId) {
          const el = document.querySelector<HTMLElement>(`[data-vre-id="${msg.vreId}"]`);
          if (el) {
            el.scrollIntoView({ behavior: 'smooth', block: 'center' });
            setGrabbedNode(inspectElementFallback(el));
          }
          if (bridgeConnectedRef.current) {
            postToBridge({ source: 'morph-content-script', type: 'SCROLL_TO_VRE_ID', vreId: msg.vreId });
            postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId: msg.vreId });
          }
        }
        return;
      }
      if (msg.type === 'EDITOR_STATE_CHANGED') {
        if (!msg.active) {
          clearScanTimers();
          setScanning(false);
          setPickMode(false);
          setSpotlightOpen(false);
          setPostScanHighlights(false);
          setShowLensPalette(false);
          setMotionPlaybackBanner(false);
          setViewportMode('full');
          setActiveSurface('none');
        } else if (activeSurfaceRef.current === 'none') {
          const prefDrawer = morphSettingsRef.current.defaultOpenDrawer;
          if (prefDrawer === 'bugbot') {
            setBugBotMinimized(false);
            setRightDrawer('none');
            setActiveSurface('bugbot');
            window.setTimeout(() => executeDesignBugBot(snapshotRef.current), 0);
          } else if (prefDrawer === 'system') {
            ensureSnapshotForSystem();
            setRightDrawer('system');
            setActiveSurface('lens');
          } else {
            setRightDrawer('none');
            setActiveSurface('studio');
          }
        }
      } else if (msg.type === 'RESET_DISMISSED_BUGS') {
        clearDismissedBugIds(currentPageKey);
        setDismissedBugIds([]);
        dismissedBugIdsRef.current = [];
        executeDesignBugBot(snapshotRef.current, { dismissedOverride: [] });
        showToast('Reset dismissed findings for this page');
      } else if (msg.type === 'CLEAR_SITE_OVERRIDES') {
        try {
          localStorage.removeItem(getRouteStorageKey());
          chrome.storage?.local?.remove(getRouteStorageKey());
        } catch {
          // Ignore storage errors
        }
        setPreviewOverrides([]);
        setActivePreviewId(null);
        setActivePreviewTitle(null);
        setActiveThemeRemixId(null);
        setActiveVisionFilterId('none');
        setViewportMode('full');
        setAppliedFixIds([]);
        setCompareOriginal(false);
        postToBridge({ source: 'morph-content-script', type: 'REVERT_ALL' });
        document.getElementById(OVERRIDE_STYLE_ID)?.remove();
        document.getElementById(GLOBAL_PREVIEW_STYLE_ID)?.remove();
        document.getElementById(VIEWPORT_STYLE_ID)?.remove();
        showToast('Cleared site overrides');
      } else if (msg.type === 'ROUTE_CHANGED') {
        previousMetricsRef.current = null;
        setScanDiff(null);
        setScanScoreDelta(null);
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
        setPostScanHighlights(false);
        setShowLensPalette(false);
        setPickMode(false);
      } else if (msg.type === 'RUN_QUICK_ACTION') {
        if (msg.theme) setTheme(msg.theme);
        setWorkspaceMode('studio');
        if (msg.quickAction === 'grab-component') {
          clearScanTimers();
          setScanning(false);
          setActive(true);
          setRightDrawer('none');
          setPickMode(false);
          showToast('Calm Canvas ready — click any element');
        } else {
          setActiveAction(msg.quickAction);
          ensureSnapshotForSystem();
          setActive(true);
          setRightDrawer('system');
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
        if (msg.action === 'bugbot') {
          setPostScanHighlights(false);
          setPickMode(false);
          setRightDrawer('none');
          setBugBotMinimized(false);
          setActiveSurface('bugbot');
          window.setTimeout(() => executeDesignBugBot(snapshotRef.current), 0);
          return;
        }
        if (msg.action === 'system' || msg.action === 'design-md' || msg.action === 'audit') {
          setActiveAction(msg.action === 'audit' ? 'page-audit' : 'design-md');
          ensureSnapshotForSystem();
          setRightDrawer('system');
          setActiveSurface('lens');
          return;
        }
        // Open full Editor Studio workspace
        clearScanTimers();
        setScanning(false);
        setPickMode(false);
        setSpotlightOpen(false);
        setActiveSurface('studio');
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
          if (scanResolvedRef.current) break;
          scanResolvedRef.current = true;
          completeRealScan(msg.snapshot);
          break;
        case 'HOVER_NODE':
          if (workspaceModeRef.current !== 'lens') break;
          setHoveredNode(msg.payload);
          break;
        case 'SELECT_NODE':
          if (workspaceModeRef.current !== 'lens') break;
          if (msg.payload) {
            setGrabbedNode(msg.payload);
            setPickMode(false);
            setPostScanHighlights(false);
            setActiveAction('grab-component');
            setSpotlightOpen(true);
            showToast(`Grabbed <${msg.payload.componentName} />`);
          }
          break;
        case 'ASSET_EXTRACT_RESULT':
          if (msg.content) {
            const label = msg.kind === 'svg' ? 'Copied inline <svg> markup' : 'Copied image URL';
            navigator.clipboard
              .writeText(msg.content)
              .then(() => showToast(label))
              .catch(() => showToast('Clipboard permission unavailable'));
          } else {
            showToast('No inline SVG or image found inside component');
          }
          break;
        case 'RUNTIME_ERRORS':
          bugBotRuntimeErrorsRef.current = msg.errors;
          break;
        case 'HMR_SETTLED':
          // Passive Post-HMR QA runs even when no overlay surface is mounted
          if (autoCheckHmrRef.current) {
            postToBridge({ source: 'morph-content-script', type: 'REQUEST_RUNTIME_ERRORS' });
            const nextReport = executeDesignBugBot(null, { isHmr: true });
            if (
              activeSurfaceRef.current !== 'none' &&
              typeof nextReport.delta === 'number' &&
              nextReport.delta !== 0
            ) {
              const sign = nextReport.delta > 0 ? `+${nextReport.delta}` : `${nextReport.delta}`;
              showToast(`HMR settled · Bug Bot ${nextReport.score} (${sign})`);
            }
          }
          break;
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [active, completeRealScan, executeDesignBugBot, pickMode, showToast]);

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
      setPostScanHighlights(false);
      setShowLensPalette(false);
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
      if (e.altKey && (e.key === 'b' || e.key === 'B')) {
        e.preventDefault();
        const next = toggleSurface(activeSurfaceRef.current, 'bugbot');
        clearScanTimers();
        setScanning(false);
        setPickMode(false);
        setPostScanHighlights(false);
        setShowLensPalette(false);
        setRightDrawer('none');
        setActiveSurface(next);
        if (next === 'bugbot') {
          setBugBotMinimized(false);
          if (bridgeConnectedRef.current) {
            postToBridge({ source: 'morph-content-script', type: 'REQUEST_RUNTIME_ERRORS' });
          }
          window.setTimeout(() => executeDesignBugBot(snapshotRef.current), 0);
          safeSendMessage({ type: 'OPEN_SURFACE', surface: 'bugbot' });
        } else {
          safeSendMessage({ type: 'OPEN_SURFACE', surface: 'none' });
        }
        return;
      }
      if (e.altKey && (e.key === 'm' || e.key === 'M')) {
        e.preventDefault();
        if (activeSurfaceRef.current !== 'studio') {
          clearScanTimers();
          setScanning(false);
          setPickMode(false);
          setPostScanHighlights(false);
          setShowLensPalette(false);
          setRightDrawer('none');
          setWorkspaceMode('studio');
          setActiveSurface('studio');
          safeSendMessage({ type: 'OPEN_SURFACE', surface: 'studio' });
        } else {
          clearScanTimers();
          setScanning(false);
          setPickMode(false);
          setSpotlightOpen(false);
          setPostScanHighlights(false);
          setShowLensPalette(false);
          setActiveSurface('none');
          safeSendMessage({ type: 'TOGGLE_EDITOR', active: false });
        }
        return;
      }
      if (e.key === 'Escape' && activeSurfaceRef.current === 'bugbot') {
        e.preventDefault();
        setFocusedBugId(null);
        setActiveSurface('none');
        safeSendMessage({ type: 'OPEN_SURFACE', surface: 'none' });
        return;
      }
      if (activeSurfaceRef.current !== 'lens' && workspaceMode !== 'lens') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && active) {
        const target = e.target as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
          return;
        }
        e.preventDefault();
        setShowLensPalette((v) => !v);
        return;
      }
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
      if (showLensPalette) {
        setShowLensPalette(false);
      } else if (scanning) {
        finishScanSequence();
      } else if (pickMode) {
        setPickMode(false);
        setSpotlightOpen(true);
      } else if (postScanHighlights) {
        setPostScanHighlights(false);
      } else if (spotlightOpen) {
        setSpotlightOpen(false);
        if (activeSurfaceRef.current === 'lens') {
          setActiveSurface('none');
          safeSendMessage({ type: 'OPEN_SURFACE', surface: 'none' });
        }
      }
    };

    const onHmrDiff = () => {
      if (!active || workspaceMode !== 'lens' || scanning) return;
      showToast('Code saved — re-scanning page...');
      startVisualScan(activeActionRef.current);
    };

    window.addEventListener('morph-target-changed', onTargetChanged);
    window.addEventListener('morph-hmr-diff', onHmrDiff);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('morph-target-changed', onTargetChanged);
      window.removeEventListener('morph-hmr-diff', onHmrDiff);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [active, clearScanTimers, finishScanSequence, handleRedo, handleUndo, pickMode, postScanHighlights, scanning, showLensPalette, showToast, spotlightOpen, startVisualScan, workspaceMode]);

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
    setPostScanHighlights(false);
    setHoverTarget(null);
    setShowLensPalette(false);
    setMotionPlaybackBanner(false);
    setWorkspaceMode('studio');
    setActiveSurface('studio');
    showToast('Opened Morph Editor Studio');
  }, [clearScanTimers, showToast]);

  const handleEditInStudio = useCallback(
    (vreId: string, quickFix?: Record<string, string>, label?: string) => {
      clearScanTimers();
      setScanning(false);
      setPickMode(false);
      setSpotlightOpen(false);
      setPostScanHighlights(false);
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
      setRightDrawer('none');
      setActiveSurface('studio');
      showToast(label ? `Editing "${label}" in Studio` : 'Selected in Studio');
    },
    [clearScanTimers, setPreviewOverrides, showToast]
  );

  const handleTweakFindingInStudio = useCallback(
    (finding: DesignBugFinding) => {
      if (!finding.vreId) return;
      setFocusedBugId(null);
      handleEditInStudio(finding.vreId, undefined, finding.componentName || 'element');
    },
    [handleEditInStudio]
  );

  const handleToggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    void saveMorphSettings({ theme: next });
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

  if (activeSurface === 'none') return null;

  const activeThemeGlobalCss = THEME_REMIX_OPTIONS.find((o) => o.id === activeThemeRemixId)?.globalCss ?? '';
  const liveCssDiff = compileLiveOverridesCss(previewOverrides, activeThemeGlobalCss);

  // Standalone Design Bug Bot surface — zero Studio/Lens chrome
  if (activeSurface === 'bugbot') {
    return (
      <div data-theme={theme}>
        <BugPinsOverlay
          findings={bugBotReport?.findings ?? []}
          focusedFindingId={focusedBugId}
          previewingIds={previewingBugIds}
          onSelectFinding={(finding) => {
            setFocusedBugId(finding.id);
            setBugBotMinimized(false);
            if (finding.vreId) handleLocateElement(finding.vreId);
          }}
        />
        <React.Suspense fallback={null}>
          <DesignBugBotPanel
            report={bugBotReport}
            running={bugBotRunning}
            autoCheckHmr={autoCheckHmr}
            lastHmrAt={lastHmrAt}
            previewingIds={previewingBugIds}
            mcpConnected={mcpLive}
            ideProtocol={morphSettings.ideProtocol}
            repoPath={morphSettings.repoPath}
            minimized={bugBotMinimized}
            scoreHistory={bugBotScoreHistory}
            focusedFindingId={focusedBugId}
            onToggleMinimize={() => setBugBotMinimized((v) => !v)}
            onPreviewAllSafeFixes={handlePreviewAllSafeFixes}
            onTweakInStudio={handleTweakFindingInStudio}
            onClose={() => {
              setFocusedBugId(null);
              setActiveSurface('none');
              safeSendMessage({ type: 'OPEN_SURFACE', surface: 'none' });
            }}
            onRerun={() => {
              if (bridgeConnectedRef.current) {
                postToBridge({ source: 'morph-content-script', type: 'REQUEST_RUNTIME_ERRORS' });
              }
              const next = executeDesignBugBot(null);
              showToast(`QA complete · Score ${next.score}/100`);
            }}
            onToggleAutoHmr={handleToggleAutoHmr}
            onTogglePreview={handleToggleBugPreview}
            onLocateElement={handleLocateElement}
            onApplyToCode={handleApplyBugToCode}
            onSaveToTaste={handleSaveBugToTaste}
            onToggleDismiss={handleToggleBugDismiss}
            onCopyText={handleCopyText}
          />
        </React.Suspense>
        {toast && (
          <div
            role="status"
            className="pointer-events-none morph-enter fixed inset-x-3 bottom-6 z-[2147483647] mx-auto w-fit max-w-[calc(100vw-24px)] truncate rounded-full bg-surface-sc/96 px-3.5 py-1.5 text-[11px] font-medium text-ink shadow-xl ring-1 ring-outline-variant/75 backdrop-blur-xl"
          >
            {toast}
          </div>
        )}
      </div>
    );
  }

  return (
    <div data-theme={theme}>
      {activeSurface === 'studio' && (
        <React.Suspense fallback={null}>
          <StudioWorkspace
            active={active}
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
            onSwitchToLens={handleToggleSystemDrawer}
            rightDrawer={rightDrawer}
            onChangeRightDrawer={(slot) => {
              setHoverTarget(null);
              setRightDrawer(slot);
            }}
            onOpenSystemTab={handleOpenSystemTab}
            peekMode={peekMode}
            onPeekChange={setPeekMode}
            bugBotReport={bugBotReport}
            onRunBugBotForMcp={() => executeDesignBugBot(null)}
            onCloseWorkspace={() => {
              setRightDrawer('none');
              setPeekMode(false);
              setActiveSurface('none');
              safeSendMessage({ type: 'TOGGLE_EDITOR', active: false });
            }}
            onToast={showToast}
          />
        </React.Suspense>
      )}

      {/* Lightweight CSS scan sweep & hover highlight overlay (hidden in Peek Mode) */}
      <div className={`transition-opacity duration-150 ${peekMode ? 'pointer-events-none opacity-0' : 'opacity-100'}`}>
        <VisualScanOverlay
          scanning={scanning}
          theme={theme}
          scanStageIndex={scanStageIndex}
          scanProgress={scanProgress}
          discoveredRegions={snapshot?.regions ?? []}
          revealedCount={revealedCount}
          postScanHighlights={postScanHighlights && rightDrawer === 'none'}
          onGrabRegion={(vreId) => {
            setPostScanHighlights(false);
            if (bridgeConnectedRef.current) {
              postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId });
            } else {
              const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
              if (el) {
                const node = inspectElementFallback(el);
                setGrabbedNode(node);
                setPickMode(false);
                setActiveAction('grab-component');
                setRightDrawer('system');
                showToast(`Grabbed <${node.componentName} />`);
              }
            }
          }}
          onSkipScan={() => finishScanSequence()}
          onOpenReport={() => {
            setPostScanHighlights(false);
            setRightDrawer('system');
          }}
          onDismissHighlights={() => setPostScanHighlights(false)}
          pickMode={pickMode}
          hoveredNode={hoveredNode}
          onCancelPick={() => setPickMode(false)}
          showAuditPins={rightDrawer === 'system' && activeAction === 'page-audit' && Boolean(snapshot)}
          auditIssues={snapshot?.auditIssues ?? []}
          activeAuditIssueId={activeAuditIssueId}
          onSelectAuditPin={(issue) => {
            handleLocateIssue(issue);
            setActiveAction('page-audit');
            setRightDrawer('system');
          }}
          showTabOrder={rightDrawer === 'system' && activeAction === 'page-audit' && showTabOrder && Boolean(snapshot)}
          focusableElements={snapshot?.focusableElements ?? []}
          hoverTarget={hoverTarget}
        />

        {/* Slim top banner when previewing layout/theme/motion unobstructed */}
        {rightDrawer === 'none' &&
          !scanning &&
          !pickMode &&
          (activePreviewTitle || motionPlaybackBanner) && (
            <div
              data-morph-ignore="true"
              className="pointer-events-auto morph-surface morph-enter fixed inset-x-3 top-16 z-[2147483644] mx-auto flex w-fit max-w-[calc(100vw-24px)] flex-wrap items-center justify-center gap-2 rounded-full bg-surface-sc/96 px-3.5 py-1.5 text-[11px] text-ink ring-1 ring-outline-variant/75 backdrop-blur-xl"
            >
              <MorphLogo size={16} variant="dual" title="Morph Studio" />
              <span className="truncate font-medium">
                {motionPlaybackBanner ? 'Motion Flow Live Preview' : `Live Preview: ${activePreviewTitle}`}
              </span>
              <button
                type="button"
                onClick={() => {
                  setMotionPlaybackBanner(false);
                  ensureSnapshotForSystem();
                  setRightDrawer('system');
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-primary-hover"
              >
                <Eye className="h-3 w-3" />
                <span>System</span>
              </button>
              {liveCssDiff.trim().length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setCompareOriginal((v) => !v)}
                    className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                      compareOriginal
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-surface-sc-high text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
                    }`}
                  >
                    <GitCompare className="h-3 w-3" />
                    <span>{compareOriginal ? 'Viewing Original' : 'Compare'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyText(liveCssDiff, 'Copied live CSS diff')}
                    className="inline-flex shrink-0 items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 whitespace-nowrap hover:bg-emerald-500/25"
                  >
                    <Code2 className="h-3 w-3" />
                    <span>Copy CSS</span>
                  </button>
                </>
              )}
              {activePreviewTitle && (
                <button
                  type="button"
                  onClick={handleClearPreview}
                  className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-0.5 text-[11px] text-ink-muted whitespace-nowrap hover:bg-surface-sc-highest hover:text-ink"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Restore</span>
                </button>
              )}
            </div>
          )}

        {/* Zone 2: Right Contextual Drawer — System slot (mutually exclusive with Inspector & Bug Bot) */}
        {rightDrawer === 'system' && snapshot && !scanning && (
          <React.Suspense fallback={null}>
            <VisualIntelligenceModal
              docked
              activeAction={activeAction}
              snapshot={snapshot}
              deepScan={deepScanReport}
              scanScore={scanScore}
              scanScoreDelta={scanScoreDelta}
              scanDiff={scanDiff}
              scanSynced={scanSynced}
              scanError={scanError}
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
              theme={theme}
              onToggleTheme={handleToggleTheme}
              onUndo={handleUndo}
              onToggleTabOrder={() => setShowTabOrder((v) => !v)}
              onToggleCompare={() => setCompareOriginal((v) => !v)}
              onSelectTab={(nextAction) => {
                setActiveAction(nextAction);
                setMotionPlaybackBanner(false);
              }}
              onStartPickMode={() => {
                setRightDrawer('none');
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
                    setRightDrawer('system');
                    showToast(`Grabbed <${node.componentName} />`);
                  }
                }
              }}
              onLocateElement={handleLocateElement}
              onHoverElement={setHoverTarget}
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
              onOpenCommandPalette={() => setShowLensPalette(true)}
              onEditInStudio={handleEditInStudio}
              onCopyText={handleCopyText}
              onClose={() => {
                setHoverTarget(null);
                setRightDrawer('none');
                if (activeSurface === 'lens') {
                  setActiveSurface('none');
                  safeSendMessage({ type: 'OPEN_SURFACE', surface: 'none' });
                }
              }}
            />
          </React.Suspense>
        )}
      </div>

      {showLensPalette && (
        <CommandPalette
          mode="lens"
          theme={theme}
          hasEdits={liveCssDiff.trim().length > 0}
          compareOriginal={compareOriginal}
          bugBotOpen={bugBotOpen}
          onToggleBugBot={handleToggleBugBot}
          onSelectAction={(action) => handleSelectAction(action, false)}
          onRescan={() => startVisualScan(activeAction)}
          onOpenStudio={handleOpenEditorStudio}
          onToggleTheme={handleToggleTheme}
          onToggleCompare={() => setCompareOriginal((v) => !v)}
          onClose={() => setShowLensPalette(false)}
        />
      )}

      {toast && !peekMode && (
        <div
          role="status"
          className="pointer-events-none morph-enter fixed inset-x-3 bottom-16 z-[2147483647] mx-auto w-fit max-w-[calc(100vw-24px)] truncate rounded-full bg-surface-sc/96 px-3.5 py-1.5 text-[11px] font-medium text-ink shadow-xl ring-1 ring-outline-variant/75 backdrop-blur-xl"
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
