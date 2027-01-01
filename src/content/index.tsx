import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import shadowCss from './styles.css?inline';
import { Z_LAYERS } from './zLayers';
import { useCanvasUiState } from './hooks/useCanvasUiState';
import type {
  ActiveSurface,
  ContentToPageMessage,
  DesignToken,
  ExtensionMessage,
  FiberNodeInfo,
  LeftDrawerSlot,
  PageToContentMessage,
  QuickActionKind,
  RightDrawerSlot,
  StudioMode,
  ToastActionPayload,
  ToastInput,
  VisualAuditIssue,
  VisualScanSnapshot,
} from '../types/editor';
import {
  computeScanDiff,
  type ScanDiffSummary,
  type ScanMetricsSnapshot,
} from '../utils/scanDiff';
import {
  buildGrabbedComponentSpec,
  compileLiveOverridesCss,
} from '../core/tokens/visualAnalyzer';
import { parseDesignIntentToCss } from '../core/ai/aiIntentParser';
import { findMarqueeLcaIndex, type MarqueeRect } from '../core/dom/geometry';
import {
  mergeImportedDesignTokens,
  type ParsedDesignMdTokens,
} from '../core/tokens/designMdParser';
import type { SiteSectionItem } from '../core/audit/siteIntelligence';
import {
  buildDeterministicSelector,
  createUndoStack,
  pushUndoState,
  safeQueryVreElement,
  stepRedo,
  stepUndo,
  type PersistedStyleEntry,
  type UndoRedoStack,
} from '../core/dom/domHelpers';
import {
  inferSemanticComponentName,
  runUniversalVisualScan,
} from '../core/dom/domScanner';
import type { LiveOverrideRule } from '../core/export/studioBridge';
import {
  CVD_SVG_ID,
  GLOBAL_PREVIEW_STYLE_ID,
  HOST_ID,
  OVERRIDE_STYLE_ID,
  VIEWPORT_STYLE_ID,
  applyGlobalCssDirect,
  applyOverridesDirect,
  applyViewportDirect,
  assignFallbackVreId,
  getRouteStorageKey,
  harvestTokensFallback,
  inspectElementFallback,
  postToBridge as rawPostToBridge,
  safeSendMessage,
  syncCvdSvgFilter,
} from './domFallback';
import { safeChromeStorageSet, safeLocalStorageSet } from '../utils/safeStorage';
import type { HoverHighlightTarget } from '../utils/hoverHighlight';

import { areOverrideRulesEqual } from '../core/export/overrideDiff';
import {
  computeAttentionHeatmap,
  type AttentionHeatmapResult,
  type VonRestorffFinding,
} from '../core/audit/attentionHeatmap';
import { collectDeepScanReport, computeScanScore, type DeepScanReport } from '../utils/deepScan';
import {
  SCAN_REDUCED_DURATION_MS,
  getRevealedRegionCount,
  getScanProgress,
  getScanStageIndex,
} from '../utils/scanTiming';
import { VisualScanOverlay, type LensActionCardData } from './components/VisualScanOverlay';
import { CommandPalette } from './components/CommandPalette';
import { SurfaceErrorBoundary } from './components/ui/SurfaceErrorBoundary';
import { Code2, Eye, GitCompare, RotateCcw, X } from 'lucide-react';
import { MorphLogo } from '../components/MorphLogo';
import { TASTE_PRESETS, loadTasteProfile, saveTasteProfile } from '../core/audit/antiSlop';
import {
  applyViewportMediaShim,
  restoreViewportMediaShim,
} from '../utils/viewportMediaShim';
import {
  DEFAULT_MORPH_SETTINGS,
  loadMorphSettings,
  resolveEffectiveTheme,
  saveMorphSettings,
  subscribeMorphSettings,
  type MorphSettings,
} from '../utils/settingsStore';
import { captureCleanElementSnapshot } from './utils/snapshot';
import { useVisualScanSync } from './hooks/useVisualScan';

const StudioWorkspace = React.lazy(() =>
  import('./components/StudioWorkspace').then((m) => ({ default: m.StudioWorkspace }))
);
const VisualIntelligenceModal = React.lazy(() =>
  import('./components/VisualIntelligenceModal').then((m) => ({ default: m.VisualIntelligenceModal }))
);

const MORPH_BOOT_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function createMorphSessionNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `morph-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

const MORPH_SESSION_NONCE = createMorphSessionNonce();
const POST_SCAN_AUTO_CLEAR_MS = 4200;
const OVERRIDE_ORIGINS_KEY = 'morph_override_origins';

function updateOverrideOriginsIndex(origin: string, hasOverrides: boolean): void {
  try {
    if (typeof chrome === 'undefined' || !chrome.storage?.local) return;
    chrome.storage.local.get(OVERRIDE_ORIGINS_KEY, (data) => {
      if (chrome.runtime?.lastError) return;
      const existing = Array.isArray(data?.[OVERRIDE_ORIGINS_KEY])
        ? (data[OVERRIDE_ORIGINS_KEY] as unknown[]).filter((v): v is string => typeof v === 'string')
        : [];
      const set = new Set(existing);
      const had = set.has(origin);
      if (hasOverrides) {
        if (had) return;
        set.add(origin);
      } else {
        if (!had) return;
        set.delete(origin);
      }
      void safeChromeStorageSet({ [OVERRIDE_ORIGINS_KEY]: Array.from(set) });
    });
  } catch {
    // Ignore storage errors
  }
}

let getEditorPingState: (() => { editsCount: number; hasSnapshot: boolean }) | null = null;
let editorMessageHandler: ((msg: ExtensionMessage) => void) | null = null;
let isMounted = false;
const pendingMessages: ExtensionMessage[] = [];
let lastContextPoint: { x: number; y: number } | null = null;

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
          style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
          className="pointer-events-auto fixed bottom-4 right-4 flex max-w-sm items-center gap-2.5 rounded-xl border border-rose-500/40 bg-surface px-3 py-2.5 text-[11px] text-ink shadow-2xl"
        >
          <MorphLogo size={18} variant="wireframe" title="Morph Studio" />
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-rose-400">Morph Lens recovered</p>
            <p className="truncate text-[11px] text-ink-muted" title={msg}>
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
            className="shrink-0 rounded-md border border-surface-border bg-surface-input px-2 py-1 text-[11px] font-medium text-ink-muted hover:text-ink"
          >
            Copy
          </button>
          <button
            type="button"
            onClick={() => this.setState((s) => ({ error: null, resetKey: s.resetKey + 1 }))}
            className="shrink-0 rounded-md bg-blue-600 px-2 py-1 text-[11px] font-semibold text-white hover:bg-blue-500"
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
  const [repoDesignTokens, setRepoDesignTokens] = useState<DesignToken[]>([]);
  const [importedDesignMd, setImportedDesignMd] = useState<{
    fileName: string;
    rawMarkdown: string;
    parsed: ParsedDesignMdTokens;
  } | null>(null);
  const effectiveDesignTokens = useMemo(() => {
    const mergedByName = new Map<string, DesignToken>();
    for (const tok of designTokens) mergedByName.set(tok.name, tok);
    for (const tok of repoDesignTokens) mergedByName.set(tok.name, tok);
    const base = Array.from(mergedByName.values());
    return importedDesignMd
      ? mergeImportedDesignTokens(importedDesignMd.parsed, base)
      : base;
  }, [importedDesignMd, designTokens, repoDesignTokens]);
  const postToBridge = useCallback((msg: ContentToPageMessage) => {
    rawPostToBridge({ ...msg, nonce: msg.nonce ?? MORPH_SESSION_NONCE });
  }, []);
  const handshakeConfirmedRef = useRef(false);
  const handshakeSentRef = useRef(false);

  const [scanning, setScanning] = useState(false);
  const [postScanHighlights, setPostScanHighlights] = useState(false);
  const [postScanHighlightPaused, setPostScanHighlightPaused] = useState(false);
  useEffect(() => {
    if (!postScanHighlights || postScanHighlightPaused) return;
    const timer = window.setTimeout(() => {
      setPostScanHighlights(false);
    }, POST_SCAN_AUTO_CLEAR_MS);
    return () => window.clearTimeout(timer);
  }, [postScanHighlights, postScanHighlightPaused]);
  const [scanStageIndex, setScanStageIndex] = useState(0);
  const [scanProgress, setScanProgress] = useState(0);
  const [revealedCount, setRevealedCount] = useState(0);

  const [activeAction, setActiveAction] = useState<QuickActionKind>('design-md');
  const activeActionRef = useRef<QuickActionKind>('design-md');
  activeActionRef.current = activeAction;

  // Unified authoritative shell drawer state: max 1 right drawer & max 1 left drawer open at a time
  const [rightDrawer, setRightDrawer] = useState<RightDrawerSlot>('none');
  const [leftDrawer, setLeftDrawer] = useState<LeftDrawerSlot>('none');
  const rightDrawerRef = useRef<RightDrawerSlot>('none');
  rightDrawerRef.current = rightDrawer;
  const [peekMode, setPeekMode] = useState(false);
  const [overridePeek, setOverridePeek] = useState(false);
  const [savedEditsBannerCount, setSavedEditsBannerCount] = useState(0);

  const spotlightOpen = rightDrawer === 'system';

  const setSpotlightOpen = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    setRightDrawer((cur) => {
      const open = typeof next === 'function' ? next(cur === 'system') : next;
      if (open) return 'system';
      return cur === 'system' ? 'none' : cur;
    });
  }, []);

  const [showLensPalette, setShowLensPalette] = useState(false);
  const [pickMode, setPickMode] = useState(false);
  const [hoveredNode, setHoveredNode] = useState<FiberNodeInfo | null>(null);
  const [grabbedNode, setGrabbedNode] = useState<FiberNodeInfo | null>(null);
  const [waveOrigin, setWaveOrigin] = useState<{ x: number; y: number } | null>(null);
  const [lensActionCard, setLensActionCard] = useState<LensActionCardData | null>(null);

  const [activePreviewTitle, setActivePreviewTitle] = useState<string | null>(null);
  const [viewportMode, setViewportMode] = useState<'full' | 'tablet' | 'mobile'>('full');
  const [overrideStack, setOverrideStack] = useState<UndoRedoStack<LiveOverrideRule[]>>(() =>
    createUndoStack([])
  );
  const overrideStackRef = useRef(overrideStack);
  overrideStackRef.current = overrideStack;
  const previewOverrides = overrideStack.present;
  const previewOverridesRef = useRef(previewOverrides);
  previewOverridesRef.current = previewOverrides;
  const canUndo = overrideStack.past.length > 0;
  const canRedo = overrideStack.future.length > 0;
  const [externalOverrideRev, setExternalOverrideRev] = useState(0);
  const externalOverrideRevRef = useRef(0);
  externalOverrideRevRef.current = externalOverrideRev;
  const snapshotOverrideRevRef = useRef(-1);
  const snapshotDirtyRef = useRef(false);
  const bumpExternalRev = useCallback(() => {
    externalOverrideRevRef.current += 1;
    setExternalOverrideRev((r) => r + 1);
  }, []);
  const [appliedFixIds, setAppliedFixIds] = useState<string[]>([]);
  const [activeAuditIssueId, setActiveAuditIssueId] = useState<string | null>(null);
  const [showTabOrder, setShowTabOrder] = useState(false);
  const [showAttentionHeatmap, setShowAttentionHeatmap] = useState(false);
  const [attentionHeatmap, setAttentionHeatmap] = useState<AttentionHeatmapResult | null>(null);
  const [compareOriginal, setCompareOriginal] = useState(false);
  const suppressOverridesRef = useRef(false);
  suppressOverridesRef.current = compareOriginal || overridePeek;
  // Default to Calm Canvas (unified 3-zone workspace)
  const [workspaceMode, setWorkspaceMode] = useState<'lens' | 'studio'>('studio');
  const workspaceModeRef = useRef<'lens' | 'studio'>('studio');
  workspaceModeRef.current = workspaceMode;
  const pickFromDrawerRef = useRef(false);
  const [hoverTarget, setHoverTarget] = useState<HoverHighlightTarget | null>(null);
  const [studioInitialMode, setStudioInitialMode] = useState<StudioMode>('design');
  const [studioExportTrigger, setStudioExportTrigger] = useState(0);
  const [studioReviewTrigger, setStudioReviewTrigger] = useState(0);
  const [wholeSiteReviewTrigger, setWholeSiteReviewTrigger] = useState<{
    id: number;
    sectionScope?: SiteSectionItem | null;
  } | null>(null);
  const [toast, setToast] = useState<ToastActionPayload | null>(null);
  const { safeArea: canvasSafeArea } = useCanvasUiState();

  const [bridgeConnected, setBridgeConnected] = useState(false);
  const bridgeConnectedRef = useRef(false);
  const scanResolvedRef = useRef(false);
  const pendingActionAfterScanRef = useRef<QuickActionKind>('design-md');
  const toastTimerRef = useRef<number | null>(null);
  const hasHydratedRouteOverridesRef = useRef(false);
  const pendingRestoredCountRef = useRef(0);
  const studioEditsCountRef = useRef<number | null>(null);
  const textOriginalsRef = useRef<Map<string, string>>(new Map());
  const lastFallbackHoverElRef = useRef<HTMLElement | null>(null);

  const showToast = useCallback((input: ToastInput) => {
    const payload: ToastActionPayload =
      typeof input === 'string' ? { message: input } : input;
    setToast(payload);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    const ms = payload.durationMs ?? (payload.actionLabel ? 5000 : 2200);
    toastTimerRef.current = window.setTimeout(() => setToast(null), ms);
  }, []);

  // Expose live ping state to the single authoritative top-level PING_CONTENT listener
  useEffect(() => {
    getEditorPingState = () => {
      const overrideCount = previewOverridesRef.current.filter(
        (r) => r.styles && Object.keys(r.styles).length > 0
      ).length;
      const editsCount =
        activeSurfaceRef.current === 'studio' && studioEditsCountRef.current !== null
          ? studioEditsCountRef.current
          : overrideCount;
      return {
        editsCount,
        hasSnapshot: Boolean(snapshotRef.current),
      };
    };
    return () => {
      getEditorPingState = null;
    };
  }, []);

  // Surface a single actionable reload toast when the extension is reloaded mid-tab
  useEffect(() => {
    const onInvalidated = () => {
      showToast({
        message: 'Morph updated — reload this tab to reconnect',
        tone: 'warning',
        actionLabel: 'Reload',
        onAction: () => window.location.reload(),
      });
    };
    window.addEventListener('morph:context-invalidated', onInvalidated);
    return () => window.removeEventListener('morph:context-invalidated', onInvalidated);
  }, [showToast]);

  const openLensActionCardForNode = useCallback(async (node: FiberNodeInfo) => {
    setGrabbedNode(node);
    setPickMode(false);
    setPostScanHighlights(false);
    const spec = buildGrabbedComponentSpec(node);
    const sourceLabel = node.sourceLocation?.fileName
      ? `${node.sourceLocation.fileName.split('/').pop()}:${node.sourceLocation.lineNumber}`
      : null;
    const baseCard: LensActionCardData = {
      vreId: node.vreId,
      label: node.componentName || node.fallbackSelector || 'Element',
      sourceLabel,
      rect: node.computedBox.rect,
      thumbnailUrl: null,
      reactTailwindSnippet: spec.aiPrompt,
    };
    setLensActionCard(baseCard);
    try {
      const snap = await captureCleanElementSnapshot(node.computedBox.rect);
      if (snap.dataUrl) {
        setLensActionCard((cur) =>
          cur && cur.vreId === node.vreId ? { ...cur, thumbnailUrl: snap.dataUrl } : cur
        );
      }
    } catch {
      // Optional thumbnail capture
    }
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

  const ensureSnapshotForSystem = useCallback((force = false): VisualScanSnapshot => {
    if (
      !force &&
      !snapshotDirtyRef.current &&
      snapshotRef.current &&
      snapshotOverrideRevRef.current === externalOverrideRevRef.current
    ) {
      return snapshotRef.current;
    }
    const snap = runUniversalVisualScan({
      getOrAssignVreId: assignFallbackVreId,
      getFiberComponent: (el) => ({
        reactName: inferSemanticComponentName(el),
        isComponentRoot: false,
      }),
    });
    snapshotOverrideRevRef.current = externalOverrideRevRef.current;
    snapshotDirtyRef.current = false;
    const { deep, score } = persistScanSummary(snap);
    setSnapshot(snap);
    setDeepScanReport(deep);
    setScanScore(score);
    return snap;
  }, [persistScanSummary]);

  const handleToggleSystemDrawer = useCallback(() => {
    setRightDrawer((prev) => {
      if (prev === 'system') {
        setHoverTarget(null);
        return 'none';
      }
      ensureSnapshotForSystem(true);
      setPostScanHighlights(false);
      setPickMode(false);
      setLeftDrawer((l) => (l === 'companion' ? 'none' : l));
      return 'system';
    });
  }, [ensureSnapshotForSystem]);

  const handleOpenSystemTab = useCallback(
    (action: QuickActionKind) => {
      ensureSnapshotForSystem(true);
      setActiveAction(action);
      setPostScanHighlights(false);
      setPickMode(false);
      setLeftDrawer((l) => (l === 'companion' ? 'none' : l));
      setRightDrawer('system');
    },
    [ensureSnapshotForSystem]
  );

  const { scanTimersRef, clearScanTimers, syncScanToBackend } = useVisualScanSync({
    getSettings: () => morphSettingsRef.current,
    onSetDeepScanReport: setDeepScanReport,
    onSetScanScore: setScanScore,
    onSetScanSynced: setScanSynced,
    onSetScanScoreDelta: setScanScoreDelta,
  });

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
      clearScanTimers();

      const prefersReduced =
        typeof window !== 'undefined' &&
        window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      // Crisp WaveReveal scan sweep (0.12s gather + 0.8s wave + 0.22s linger)
      const totalMs = prefersReduced ? SCAN_REDUCED_DURATION_MS : 820;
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
        setScanStageIndex(getScanStageIndex(elapsed, totalMs));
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
      setLensActionCard(null);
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
    [clearScanTimers, completeRealScan, finishScanSequence, showToast]
  );

  const handleSelectAction = useCallback(
    (action: QuickActionKind, forceRescan = false) => {
      setActive(true);
      setPostScanHighlights(false);
      setLensActionCard(null);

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
      const prev = overrideStackRef.current;
      const nextRules = typeof updater === 'function' ? updater(prev.present) : updater;
      if (areOverrideRulesEqual(prev.present, nextRules)) return;
      const next = pushUndoState(prev, nextRules);
      overrideStackRef.current = next;
      previewOverridesRef.current = next.present;
      setOverrideStack(next);
      bumpExternalRev();
    },
    [bumpExternalRev]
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
        const next = createUndoStack(restored);
        overrideStackRef.current = next;
        previewOverridesRef.current = next.present;
        setOverrideStack(next);
        bumpExternalRev();
        setActivePreviewTitle('Saved Route Edits');
        setSavedEditsBannerCount(restored.length);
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
    const activeRules = compareOriginal || overridePeek ? [] : previewOverrides;
    postToBridge({ source: 'morph-content-script', type: 'APPLY_OVERRIDES', rules: activeRules });
    if (!bridgeConnectedRef.current) {
      applyOverridesDirect(activeRules);
    }
    if (overridePeek) return;

    // Do not overwrite/clear persisted overrides before initial hydration commits
    if (!hasHydratedRouteOverridesRef.current) {
      if (pendingRestoredCountRef.current > 0 && previewOverrides.length > 0) {
        hasHydratedRouteOverridesRef.current = true;
        pendingRestoredCountRef.current = 0;
      } else {
        return;
      }
    }

    // Persist deterministic selector map for route-reload resilience (debounced 300ms)
    const timer = window.setTimeout(() => {
      try {
        const key = getRouteStorageKey();
        const persisted: PersistedStyleEntry[] = [];
        for (const rule of previewOverrides) {
          if (rule.pseudoState && rule.pseudoState !== 'default') continue;
          if (!rule.styles || Object.keys(rule.styles).length === 0) continue;
          const el = safeQueryVreElement(rule.vreId);
          if (!el) continue;
          persisted.push({
            selector: buildDeterministicSelector(el),
            styles: rule.styles,
          });
        }
        if (persisted.length > 0) {
          safeLocalStorageSet(key, JSON.stringify(persisted));
          void safeChromeStorageSet({ [key]: persisted });
          updateOverrideOriginsIndex(window.location.origin, true);
        } else {
          localStorage.removeItem(key);
          chrome.storage?.local?.remove(key);
          updateOverrideOriginsIndex(window.location.origin, false);
          setSavedEditsBannerCount(0);
        }
      } catch {
        // Ignore storage quota errors
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [compareOriginal, overridePeek, postToBridge, previewOverrides]);

  const handleResetSavedOverrides = useCallback(() => {
    const empty = createUndoStack<Array<{ vreId: string; styles: Record<string, string> }>>([]);
    overrideStackRef.current = empty;
    previewOverridesRef.current = [];
    setOverrideStack(empty);
    bumpExternalRev();
    setSavedEditsBannerCount(0);
    setActivePreviewTitle(null);
    postToBridge({ source: 'morph-content-script', type: 'APPLY_OVERRIDES', rules: [] });
    if (!bridgeConnectedRef.current) {
      applyOverridesDirect([]);
    }
    try {
      const key = getRouteStorageKey();
      localStorage.removeItem(key);
      chrome.storage?.local?.remove(key);
      updateOverrideOriginsIndex(window.location.origin, false);
    } catch {
      // Ignore storage errors
    }
    showToast('Reset saved route edits');
  }, [bumpExternalRev, postToBridge, showToast]);

  useEffect(() => {
    syncCvdSvgFilter('none');
    postToBridge({ source: 'morph-content-script', type: 'APPLY_GLOBAL_CSS', css: '' });
    if (!bridgeConnectedRef.current) {
      applyGlobalCssDirect('');
    }
  }, [compareOriginal]);

  useEffect(() => {
    const width = viewportMode === 'tablet' ? 768 : viewportMode === 'mobile' ? 390 : null;
    applyViewportMediaShim(width);
    applyViewportDirect(width);
    postToBridge({ source: 'morph-content-script', type: 'SET_VIEWPORT', width });

    return () => {
      if (width !== null) {
        restoreViewportMediaShim();
      }
    };
  }, [viewportMode]);

  // Isolated-world Target Lens listener (strict-CSP fallback OR drawer-initiated Pick Element)
  useEffect(() => {
    if (!active || !pickMode || (bridgeConnectedRef.current && !pickFromDrawerRef.current)) return;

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
      e.stopImmediatePropagation();
      const node = inspectElementFallback(el);
      const fromDrawer = pickFromDrawerRef.current;
      pickFromDrawerRef.current = false;
      if (!fromDrawer && activeSurfaceRef.current === 'lens' && rightDrawerRef.current === 'none') {
        void openLensActionCardForNode(node);
      } else {
        setGrabbedNode(node);
        setPickMode(false);
        setPostScanHighlights(false);
        setActiveAction('grab-component');
        setRightDrawer('system');
        showToast(`Grabbed <${node.componentName} />`);
      }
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
  }, [active, openLensActionCardForNode, pickMode, showToast]);

  // Hydrate initial tab active state once on mount
  useEffect(() => {
    safeSendMessage<{ active?: boolean }>({ type: 'GET_TAB_STATE' }, (res) => {
      if (res?.active) setActive(true);
    });
  }, [setActive]);

  // Register inner message handler with the single top-level chrome.runtime.onMessage listener
  useEffect(() => {
    const listener = (msg: ExtensionMessage) => {
      if (msg.type === 'LAUNCH_MORPH_LENS_FROM_CONTEXT') {
        const origin = lastContextPoint ?? {
          x: Math.round(window.innerWidth / 2),
          y: Math.round(window.innerHeight / 2),
        };
        setWaveOrigin(origin);
        setLensActionCard(null);
        clearScanTimers();
        if (msg.action === 'studio') {
          setScanning(false);
          setPickMode(false);
          setPostScanHighlights(false);
          setRightDrawer('none');
          setWorkspaceMode('studio');
          setActiveSurface('studio');
          return;
        }
        setWorkspaceMode('lens');
        setActiveSurface('lens');
        if (msg.action === 'grab-component') {
          setScanning(false);
          setPostScanHighlights(false);
          setRightDrawer('none');
          setActiveAction('grab-component');
          setPickMode(true);
          showToast('Drag a box or click any element');
          return;
        }
        startVisualScan(msg.action);
        return;
      }
      if (msg.type === 'OPEN_SURFACE') {
        const nextSurface = msg.surface;
        clearScanTimers();
        setScanning(false);
        setPickMode(false);
        setPostScanHighlights(false);
        setShowLensPalette(false);
        setLensActionCard(null);
        setHoverTarget(null);

        if (nextSurface === 'none') {
          setRightDrawer('none');
          setViewportMode('full');
          setActiveSurface('none');
          return;
        }
        if (nextSurface === 'lens') {
          ensureSnapshotForSystem(true);
          setActiveAction('design-md');
          setRightDrawer('system');
          setActiveSurface('lens');
          return;
        }
        // 'studio'
        setWorkspaceMode('studio');
        setRightDrawer('none');
        setActiveSurface('studio');
        if (msg.companionCommand === 'review') {
          setLeftDrawer('companion');
          setStudioReviewTrigger((t) => t + 1);
        }
        if (msg.vreId) {
          const el = safeQueryVreElement(msg.vreId);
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
          setLensActionCard(null);
          setViewportMode('full');
          setActiveSurface('none');
        } else if (activeSurfaceRef.current === 'none') {
          const prefDrawer = morphSettingsRef.current.defaultOpenDrawer;
          if (prefDrawer === 'system') {
            ensureSnapshotForSystem();
            setRightDrawer('system');
            setActiveSurface('lens');
          } else {
            setRightDrawer('none');
            setActiveSurface('studio');
          }
        }
      } else if (msg.type === 'CLEAR_SITE_OVERRIDES') {
        try {
          localStorage.removeItem(getRouteStorageKey());
          chrome.storage?.local?.remove(getRouteStorageKey());
        } catch {
          // Ignore storage errors
        }
        setPreviewOverrides([]);
        setActivePreviewTitle(null);
        setViewportMode('full');
        setAppliedFixIds([]);
        setCompareOriginal(false);
        postToBridge({ source: 'morph-content-script', type: 'REVERT_ALL' });
        document.getElementById(OVERRIDE_STYLE_ID)?.remove();
        document.getElementById(GLOBAL_PREVIEW_STYLE_ID)?.remove();
        document.getElementById(VIEWPORT_STYLE_ID)?.remove();
        showToast('Cleared site overrides');
      } else if (msg.type === 'ROUTE_CHANGED') {
        postToBridge({ source: 'morph-content-script', type: 'ROUTE_CHANGED' });
        previousMetricsRef.current = null;
        setScanDiff(null);
        setScanScoreDelta(null);
        setSnapshot(null);
        setGrabbedNode(null);
        setLensActionCard(null);
        setActivePreviewTitle(null);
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
          setActivePreviewTitle(null);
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

    editorMessageHandler = listener;
    if (pendingMessages.length > 0) {
      const queued = pendingMessages.splice(0, pendingMessages.length);
      for (const queuedMsg of queued) {
        listener(queuedMsg);
      }
    }
    return () => {
      if (editorMessageHandler === listener) {
        editorMessageHandler = null;
      }
    };
  }, [clearScanTimers, ensureSnapshotForSystem, setActive, setPreviewOverrides, setSpotlightOpen, showToast, startVisualScan]);

  // Listen to MAIN world page-bridge messages (with session nonce handshake)
  useEffect(() => {
    if (!handshakeSentRef.current) {
      handshakeSentRef.current = true;
      rawPostToBridge({
        source: 'morph-content-script',
        type: 'MORPH_HANDSHAKE',
        nonce: MORPH_SESSION_NONCE,
      });
    }

    const onMessage = (event: MessageEvent<PageToContentMessage>) => {
      if (event.source !== window || !event.data || event.data.source !== 'morph-page-bridge') {
        return;
      }
      const msg = event.data;
      if (msg.type === 'BRIDGE_READY') {
        if (typeof msg.nonce === 'string' && msg.nonce.length > 0) {
          if (msg.nonce !== MORPH_SESSION_NONCE) {
            return;
          }
          handshakeConfirmedRef.current = true;
          bridgeConnectedRef.current = true;
          setBridgeConnected(true);
          postToBridge({ source: 'morph-content-script', type: 'SET_ACTIVE', active });
          postToBridge({ source: 'morph-content-script', type: 'SET_PICK_MODE', enabled: active && pickMode });
          postToBridge({
            source: 'morph-content-script',
            type: 'APPLY_OVERRIDES',
            rules: suppressOverridesRef.current ? [] : previewOverridesRef.current,
          });
          postToBridge({ source: 'morph-content-script', type: 'REQUEST_DESIGN_TOKENS' });
          return;
        }
        // Un-nonced initial BRIDGE_READY from freshly injected bridge: send handshake once
        if (handshakeConfirmedRef.current) return;
        handshakeSentRef.current = true;
        rawPostToBridge({
          source: 'morph-content-script',
          type: 'MORPH_HANDSHAKE',
          nonce: MORPH_SESSION_NONCE,
        });
        return;
      }
      if (msg.nonce !== MORPH_SESSION_NONCE) {
        return;
      }
      bridgeConnectedRef.current = true;
      setBridgeConnected(true);
      switch (msg.type) {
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
          if (
            workspaceModeRef.current !== 'lens' &&
            rightDrawerRef.current !== 'system' &&
            !pickFromDrawerRef.current
          ) {
            break;
          }
          if (msg.payload) {
            const fromDrawer = pickFromDrawerRef.current;
            pickFromDrawerRef.current = false;
            if (!fromDrawer && activeSurfaceRef.current === 'lens' && rightDrawerRef.current === 'none') {
              void openLensActionCardForNode(msg.payload);
            } else {
              setGrabbedNode(msg.payload);
              setPickMode(false);
              setPostScanHighlights(false);
              setActiveAction('grab-component');
              setRightDrawer('system');
              showToast(`Grabbed <${msg.payload.componentName} />`);
            }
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
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [active, completeRealScan, openLensActionCardForNode, pickMode, showToast]);

  const handleUndo = useCallback((): boolean => {
    const prev = overrideStackRef.current;
    if (prev.past.length === 0) return false;
    const next = stepUndo(prev);
    overrideStackRef.current = next;
    previewOverridesRef.current = next.present;
    setOverrideStack(next);
    bumpExternalRev();
    showToast('Undid last live edit');
    return true;
  }, [bumpExternalRev, showToast]);

  const handleRedo = useCallback((): boolean => {
    const prev = overrideStackRef.current;
    if (prev.future.length === 0) return false;
    const next = stepRedo(prev);
    overrideStackRef.current = next;
    previewOverridesRef.current = next.present;
    setOverrideStack(next);
    bumpExternalRev();
    showToast('Redid live edit');
    return true;
  }, [bumpExternalRev, showToast]);

  // Global Escape, Cmd/Ctrl+Z (Undo/Redo), & Alt+M shortcuts + target-preset reset listener
  useEffect(() => {
    const onTargetChanged = () => {
      setSnapshot(null);
      setGrabbedNode(null);
      const next = createUndoStack([]);
      overrideStackRef.current = next;
      previewOverridesRef.current = next.present;
      setOverrideStack(next);
      bumpExternalRev();
      setActivePreviewTitle(null);
      setLensActionCard(null);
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
        updateOverrideOriginsIndex(window.location.origin, false);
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
        if (activeSurfaceRef.current !== 'studio') {
          clearScanTimers();
          setScanning(false);
          setPickMode(false);
          setPostScanHighlights(false);
          setShowLensPalette(false);
          setLensActionCard(null);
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
          setLensActionCard(null);
          setActiveSurface('none');
          safeSendMessage({ type: 'TOGGLE_EDITOR', active: false });
        }
        return;
      }
      if (activeSurfaceRef.current !== 'lens' && workspaceMode !== 'lens') return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && active) {
        const target = (typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target) as HTMLElement | null;
        if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) {
          return;
        }
        e.preventDefault();
        setShowLensPalette((v) => !v);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && (e.key === 'z' || e.key === 'Z') && active) {
        const target = (typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target) as HTMLElement | null;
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
      } else if (lensActionCard) {
        setLensActionCard(null);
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
  }, [active, clearScanTimers, finishScanSequence, handleRedo, handleUndo, lensActionCard, pickMode, postScanHighlights, scanning, showLensPalette, showToast, spotlightOpen, startVisualScan, workspaceMode]);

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
      const el = safeQueryVreElement(vreId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
        const prev = el.style.outline;
        el.style.outline = '2px solid #3b82f6';
        window.setTimeout(() => {
          el.style.outline = prev;
        }, 1600);
      }
    }
  }, [postToBridge]);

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
      const el = safeQueryVreElement(vreId);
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
    [postToBridge, showToast]
  );

  const handleResetElement = useCallback(
    (vreId: string) => {
      setPreviewOverrides((prev) => prev.filter((r) => r.vreId !== vreId));
      const orig = textOriginalsRef.current.get(vreId);
      if (orig !== undefined) {
        if (bridgeConnectedRef.current) {
          postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId, text: orig });
        } else {
          const el = safeQueryVreElement(vreId);
          if (el) el.textContent = orig;
        }
        setGrabbedNode((prev) => (prev && prev.vreId === vreId ? { ...prev, textContent: orig } : prev));
        textOriginalsRef.current.delete(vreId);
      }
      showToast('Restored element styles & copy');
    },
    [postToBridge, showToast]
  );

  const handleClearPreview = useCallback(() => {
    const next = createUndoStack([]);
    overrideStackRef.current = next;
    previewOverridesRef.current = next.present;
    setOverrideStack(next);
    bumpExternalRev();
    setActivePreviewTitle(null);
    setViewportMode('full');
    setAppliedFixIds([]);
    setShowTabOrder(false);
    setCompareOriginal(false);
    postToBridge({ source: 'morph-content-script', type: 'APPLY_GLOBAL_CSS', css: '' });
    if (!bridgeConnectedRef.current) {
      applyGlobalCssDirect('');
    }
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
        const el = safeQueryVreElement(vreId);
        if (el) el.textContent = orig;
      }
    }
    textOriginalsRef.current.clear();
    showToast('Restored original page appearance');
  }, [bumpExternalRev, postToBridge, showToast]);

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
      const targetEl = safeQueryVreElement(issue.vreId);
      const styles = { ...issue.quickFix };
      if (
        targetEl &&
        styles.minHeight &&
        window.getComputedStyle(targetEl).display === 'inline' &&
        !styles.display
      ) {
        styles.display = 'inline-flex';
        if (!styles.alignItems) styles.alignItems = 'center';
      }
      setCompareOriginal(false);
      setAppliedFixIds((prev) => (prev.includes(issue.id) ? prev : [...prev, issue.id]));
      setPreviewOverrides((prev) => [...prev, { vreId: issue.vreId!, styles }]);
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

  const handleMarqueeSelect = useCallback(
    (marquee: MarqueeRect) => {
      const host = document.getElementById(HOST_ID);
      const measured: Array<{ el: HTMLElement; rect: DOMRect }> = [];
      const nodes = document.querySelectorAll<HTMLElement>('body *');
      for (let i = 0; i < nodes.length; i += 1) {
        const el = nodes[i];
        if (host && (el === host || host.contains(el))) continue;
        if (el.closest('[data-morph-ignore="true"]')) continue;
        const r = el.getBoundingClientRect();
        if (r.width >= 4 && r.height >= 4) {
          measured.push({ el, rect: r });
        }
      }
      const indexMap = new Map<HTMLElement, number>();
      measured.forEach((item, i) => indexMap.set(item.el, i));
      const candidates = measured.map(({ el, rect: r }) => {
        const parentIdx = el.parentElement ? (indexMap.get(el.parentElement) ?? -1) : -1;
        let depth = 0;
        let cur: HTMLElement | null = el.parentElement;
        while (cur) {
          depth++;
          cur = cur.parentElement;
        }
        return {
          rect: {
            top: r.top,
            left: r.left,
            right: r.right,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
          },
          parentIndex: parentIdx,
          depth,
        };
      });
      const bestIdx = findMarqueeLcaIndex(marquee, candidates);
      const targetEl = bestIdx >= 0 ? measured[bestIdx].el : null;
      if (!targetEl) {
        showToast('No visible element inside selection box');
        return;
      }
      const node = inspectElementFallback(targetEl);
      void openLensActionCardForNode(node);
    },
    [openLensActionCardForNode, showToast]
  );

  const handleOpenEditorStudio = useCallback(() => {
    clearScanTimers();
    setScanning(false);
    setPickMode(false);
    setSpotlightOpen(false);
    setPostScanHighlights(false);
    setLensActionCard(null);
    setHoverTarget(null);
    setShowLensPalette(false);
    setWorkspaceMode('studio');
    setActiveSurface('studio');
    showToast('Opened Morph Editor Studio');
  }, [clearScanTimers, showToast]);

  const handleLaunchDesignDirectorReview = useCallback(
    (sectionScope: SiteSectionItem | null = null) => {
      clearScanTimers();
      setScanning(false);
      setPickMode(false);
      setSpotlightOpen(false);
      setPostScanHighlights(false);
      setLensActionCard(null);
      setHoverTarget(null);
      setShowLensPalette(false);
      ensureSnapshotForSystem(true);
      setRightDrawer('none');
      setLeftDrawer('companion');
      setWorkspaceMode('studio');
      setActiveSurface('studio');
      setWholeSiteReviewTrigger((prev) => ({
        id: (prev?.id ?? 0) + 1,
        sectionScope,
      }));
      showToast(
        sectionScope
          ? `Reviewing "${sectionScope.label}" with Design Director`
          : 'Running Whole-Site AI Design Review'
      );
    },
    [clearScanTimers, ensureSnapshotForSystem, showToast]
  );

  const handleEditInStudio = useCallback(
    (vreId: string, quickFix?: Record<string, string>, label?: string) => {
      clearScanTimers();
      setScanning(false);
      setPickMode(false);
      setSpotlightOpen(false);
      setPostScanHighlights(false);
      setLensActionCard(null);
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
      const el = safeQueryVreElement(vreId);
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

  const handleToggleTheme = useCallback(() => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    void saveMorphSettings({ theme: next });
  }, [theme]);

  const handleToggleWindowMode = useCallback(() => {
    const nextMode: MorphSettings['panelWindowMode'] =
      morphSettingsRef.current.panelWindowMode === 'floating' ? 'side' : 'floating';
    const nextSettings: MorphSettings = { ...morphSettingsRef.current, panelWindowMode: nextMode };
    morphSettingsRef.current = nextSettings;
    setMorphSettings(nextSettings);
    void saveMorphSettings({ panelWindowMode: nextMode });
  }, []);

  const handleSaveFloatingBounds = useCallback(
    (bounds: NonNullable<MorphSettings['floatingBounds']>) => {
      const nextSettings = { ...morphSettingsRef.current, floatingBounds: bounds };
      morphSettingsRef.current = nextSettings;
      setMorphSettings(nextSettings);
      void saveMorphSettings({ floatingBounds: bounds });
    },
    []
  );

  const handleDismissOnboarding = useCallback(() => {
    const nextSettings = { ...morphSettingsRef.current, hasSeenOnboarding: true };
    morphSettingsRef.current = nextSettings;
    setMorphSettings(nextSettings);
    void saveMorphSettings({ hasSeenOnboarding: true });
  }, []);

  const handlePushUndoSnapshot = useCallback(() => {
    const prev = overrideStackRef.current;
    const lastPast = prev.past[prev.past.length - 1];
    if (lastPast && areOverrideRulesEqual(lastPast, prev.present)) return;
    const next = {
      past: [...prev.past.slice(-49), prev.present],
      present: prev.present,
      future: [],
    };
    overrideStackRef.current = next;
    setOverrideStack(next);
  }, []);

  const handleSyncStudioOverrides = useCallback(
    (
      rules: Array<{ vreId: string; styles: Record<string, string> }>,
      meta?: { transient?: boolean }
    ) => {
      const prev = overrideStackRef.current;
      if (areOverrideRulesEqual(prev.present, rules)) return;
      const next = meta?.transient ? { ...prev, present: rules } : pushUndoState(prev, rules);
      overrideStackRef.current = next;
      previewOverridesRef.current = next.present;
      snapshotDirtyRef.current = true;
      setOverrideStack(next);
    },
    []
  );

  useEffect(() => {
    if (!showAttentionHeatmap) {
      return;
    }
    const raf = window.requestAnimationFrame(() => {
      setAttentionHeatmap(computeAttentionHeatmap(document));
    });
    const onResizeOrScroll = () => {
      setAttentionHeatmap(computeAttentionHeatmap(document));
    };
    window.addEventListener('resize', onResizeOrScroll, { passive: true });
    return () => {
      window.cancelAnimationFrame(raf);
      window.removeEventListener('resize', onResizeOrScroll);
    };
  }, [showAttentionHeatmap, snapshot, externalOverrideRev, overrideStack.present]);

  const handleFixAttentionFocus = useCallback(
    (finding: VonRestorffFinding) => {
      if (!finding.suggestedFix) return;
      const { vreId, cssOverrides, label } = finding.suggestedFix;
      handleTweakElementStyle(vreId, cssOverrides);
      showToast(`Applied live focus fix: ${label}`);
      window.requestAnimationFrame(() => {
        setAttentionHeatmap(computeAttentionHeatmap(document));
      });
    },
    [handleTweakElementStyle, showToast]
  );

  if (activeSurface === 'none') return null;

  const liveCssDiff = compileLiveOverridesCss(previewOverrides, '');

  return (
    <div data-theme={theme}>
      {activeSurface === 'studio' && (
        <React.Suspense fallback={null}>
          <StudioWorkspace
            active={active}
            theme={theme}
            bridgeConnected={bridgeConnected}
            designTokens={effectiveDesignTokens}
            onRepoDesignTokens={(tokens) => setRepoDesignTokens(tokens)}
            importedDesignMd={importedDesignMd?.rawMarkdown ?? null}
            onImportDesignMd={(payload) => {
              setImportedDesignMd(payload);
              const c = payload.parsed.colors.length;
              const f = payload.parsed.fonts.length;
              showToast(
                `Saved ${payload.fileName} (${c} color${c === 1 ? '' : 's'} · ${f} font${f === 1 ? '' : 's'})`
              );
            }}
            initialNode={grabbedNode}
            initialOverrideRules={previewOverrides}
            externalOverrideRev={externalOverrideRev}
            sharedCanUndo={canUndo}
            sharedCanRedo={canRedo}
            sharedPastLen={overrideStack.past.length}
            viewportMode={viewportMode}
            initialMode={studioInitialMode}
            openExportTrigger={studioExportTrigger}
            openReviewTrigger={studioReviewTrigger}
            wholeSiteReviewTrigger={wholeSiteReviewTrigger}
            latestSnapshot={snapshot}
            latestScanScore={scanScore}
            onRequestFreshSnapshot={() => ensureSnapshotForSystem(true)}
            inspectElementFallback={inspectElementFallback}
            postToBridge={postToBridge}
            onSyncOverrideRules={handleSyncStudioOverrides}
            onActiveEditCountChange={(count) => {
              studioEditsCountRef.current = count;
            }}
            onUndoOverride={handleUndo}
            onRedoOverride={handleRedo}
            onPushUndoSnapshot={handlePushUndoSnapshot}
            onSetViewportMode={setViewportMode}
            onToggleTheme={handleToggleTheme}
            onCopyText={handleCopyText}
            onSwitchToLens={handleToggleSystemDrawer}
            rightDrawer={rightDrawer}
            onChangeRightDrawer={(slot) => {
              setHoverTarget(null);
              if (slot === 'system') {
                setLeftDrawer((l) => (l === 'companion' ? 'none' : l));
              }
              setRightDrawer(slot);
            }}
            leftDrawer={leftDrawer}
            onChangeLeftDrawer={setLeftDrawer}
            mcpEnabled={Boolean(morphSettings.mcpEnabled)}
            mcpPort={morphSettings.mcpPort}
            mcpToken={morphSettings.mcpToken}
            aiProvider={morphSettings.aiProvider}
            aiApiKey={morphSettings.aiApiKey}
            aiModel={morphSettings.aiModel}
            aiBaseUrl={morphSettings.aiBaseUrl}
            autoStageSafeFixes={Boolean(morphSettings.autoStageSafeFixes)}
            aiAutonomyMode={morphSettings.aiAutonomyMode}
            onChangeAiAutonomyMode={(mode) => {
              void saveMorphSettings({ aiAutonomyMode: mode });
            }}
            panelWindowMode={morphSettings.panelWindowMode}
            floatingBounds={morphSettings.floatingBounds}
            hasSeenOnboarding={Boolean(morphSettings.hasSeenOnboarding)}
            onToggleWindowMode={handleToggleWindowMode}
            onSaveFloatingBounds={handleSaveFloatingBounds}
            onDismissOnboarding={handleDismissOnboarding}
            onOpenSystemTab={handleOpenSystemTab}
            ideProtocol={morphSettings.ideProtocol}
            repoPath={morphSettings.repoPath}
            peekMode={peekMode}
            overridePeek={overridePeek}
            onPeekChange={setPeekMode}
            onOverridePeekChange={setOverridePeek}
            onCloseWorkspace={() => {
              setRightDrawer('none');
              setLeftDrawer('none');
              setPeekMode(false);
              setOverridePeek(false);
              setViewportMode('full');
              applyViewportMediaShim(null);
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
          waveOrigin={waveOrigin}
          scanStageIndex={scanStageIndex}
          scanProgress={scanProgress}
          discoveredRegions={snapshot?.regions ?? []}
          revealedCount={revealedCount}
          postScanHighlights={postScanHighlights && rightDrawer === 'none'}
          onHighlightPauseChange={setPostScanHighlightPaused}
          onGrabRegion={(vreId) => {
            setPostScanHighlights(false);
            if (bridgeConnectedRef.current) {
              postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId });
            } else {
              const el = safeQueryVreElement(vreId);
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
          marqueeEnabled={activeSurface === 'lens' && pickMode}
          onMarqueeSelect={handleMarqueeSelect}
          lensActionCard={lensActionCard}
          onDismissActionCard={() => setLensActionCard(null)}
          onLensCopyReact={(data) => {
            const text = data.reactTailwindSnippet || `<${data.label} />`;
            void handleCopyText(text, `Copied <${data.label} /> prompt`);
          }}
          onLensExtractTokens={(data) => {
            setLensActionCard(null);
            ensureSnapshotForSystem();
            setActiveAction('design-md');
            setRightDrawer('system');
            if (data.vreId) handleLocateElement(data.vreId);
          }}
          onLensAuditSection={(data) => {
            setLensActionCard(null);
            ensureSnapshotForSystem();
            setActiveAction('page-audit');
            setRightDrawer('system');
            if (data.vreId) handleLocateElement(data.vreId);
          }}
          onLensReviewSection={(data) => {
            const labelLower = data.label.toLowerCase();
            const role: SiteSectionItem['role'] = /nav|header/.test(labelLower)
              ? 'navbar'
              : /hero/.test(labelLower)
                ? 'hero'
                : /pric/.test(labelLower)
                  ? 'pricing'
                  : /project|work|portfolio/.test(labelLower)
                    ? 'projects'
                    : /feature|benefit/.test(labelLower)
                      ? 'features'
                      : /testimonial|review/.test(labelLower)
                        ? 'testimonials'
                        : /faq/.test(labelLower)
                          ? 'faq'
                          : /footer/.test(labelLower)
                            ? 'footer'
                            : 'content';
            const cleanSource = data.sourceLabel ? data.sourceLabel.split(':')[0] : null;
            handleLaunchDesignDirectorReview({
              vreId: data.vreId,
              role,
              label: data.label,
              componentName: data.label,
              sourceFile: cleanSource,
              rect: { width: data.rect.width, height: data.rect.height },
            });
          }}
          onLensTweakInStudio={(data) => {
            setLensActionCard(null);
            if (data.vreId) handleEditInStudio(data.vreId, undefined, data.label);
            else handleOpenEditorStudio();
          }}
          onLensAskPrompt={(prompt, data) => {
            const context = data.sourceLabel ? `${data.label} (${data.sourceLabel})` : data.label;
            const targetEl = data.vreId
              ? safeQueryVreElement(data.vreId)
              : null;
            const targetNode = targetEl ? inspectElementFallback(targetEl) : grabbedNode;
            const parsed = parseDesignIntentToCss(prompt, targetNode);

            if (data.vreId && parsed.confidence !== 'none') {
              setPreviewOverrides((prev) => {
                const idx = prev.findIndex((r) => r.vreId === data.vreId);
                if (idx >= 0) {
                  const next = prev.slice();
                  next[idx] = {
                    ...next[idx],
                    styles: { ...next[idx].styles, ...parsed.cssOverrides },
                  };
                  return next;
                }
                return [...prev, { vreId: data.vreId!, styles: parsed.cssOverrides }];
              });
              setActivePreviewTitle(parsed.summary);
            }

            const twLine =
              parsed.tailwindClasses.length > 0
                ? `\nTailwind: ${parsed.tailwindClasses.join(' ')}`
                : '';
            const label =
              data.vreId && parsed.confidence !== 'none'
                ? `Live preview applied · ${parsed.summary}`
                : 'Copied prompt for agent';
            void handleCopyText(`${prompt}\n\nTarget: <${context} />${twLine}`, label);
          }}
          hoveredNode={hoveredNode}
          onCancelPick={() => {
            setPickMode(false);
            setLensActionCard(null);
            if (activeSurface === 'lens' && rightDrawer === 'none') {
              setActiveSurface('none');
              safeSendMessage({ type: 'OPEN_SURFACE', surface: 'none' });
            }
          }}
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
          showAttentionHeatmap={rightDrawer === 'system' && activeAction === 'page-audit' && showAttentionHeatmap}
          attentionHeatmap={attentionHeatmap}
          hoverTarget={hoverTarget}
        />

        {/* Slim top banner when previewing live CSS fixes unobstructed */}
        {rightDrawer === 'none' &&
          !scanning &&
          !pickMode &&
          !lensActionCard &&
          activePreviewTitle && (
            <div
              data-morph-ignore="true"
              style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
              className="pointer-events-auto morph-enter fixed inset-x-3 top-16 mx-auto flex w-fit max-w-[calc(100vw-24px)] flex-wrap items-center justify-center gap-2 rounded-full bg-surface-sc px-3.5 py-1.5 text-[11px] text-ink shadow-2xl ring-1 ring-outline-variant"
            >
              <MorphLogo size={16} variant="dual" title="Morph Studio" />
              <span className="truncate font-medium">
                {`Live Preview: ${activePreviewTitle}`}
              </span>
              <button
                type="button"
                onClick={() => {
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
        {rightDrawer === 'system' && (scanning || Boolean(snapshot)) && (
          <SurfaceErrorBoundary
            name="Morph System Drawer"
            onReset={() => {
              setHoverTarget(null);
              setRightDrawer('none');
            }}
          >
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
              scanning={scanning}
              scanStageIndex={scanStageIndex}
              scanProgress={scanProgress}
              designTokens={effectiveDesignTokens}
              importedDesignMd={
                importedDesignMd
                  ? { fileName: importedDesignMd.fileName, parsed: importedDesignMd.parsed }
                  : null
              }
              onImportDesignMd={(payload) => {
                setImportedDesignMd(payload);
                const c = payload.parsed.colors.length;
                const f = payload.parsed.fonts.length;
                showToast(
                  `Imported ${payload.fileName} (${c} color${c === 1 ? '' : 's'} · ${f} font${f === 1 ? '' : 's'})`
                );
              }}
              onClearImportedDesignMd={() => {
                setImportedDesignMd(null);
                showToast('Cleared imported DESIGN.md');
              }}
              grabbedNode={grabbedNode}
              liveCssDiff={liveCssDiff}
              appliedFixIds={appliedFixIds}
              activeAuditIssueId={activeAuditIssueId}
              canUndo={canUndo}
              showTabOrder={showTabOrder}
              showAttentionHeatmap={showAttentionHeatmap}
              attentionHeatmap={attentionHeatmap}
              compareOriginal={compareOriginal}
              theme={theme}
              onUndo={handleUndo}
              onToggleTabOrder={() => setShowTabOrder((v) => !v)}
              onToggleAttentionHeatmap={() => {
                setShowAttentionHeatmap((prev) => {
                  const next = !prev;
                  if (next) setAttentionHeatmap(computeAttentionHeatmap(document));
                  return next;
                });
              }}
              onFixAttentionFocus={handleFixAttentionFocus}
              onToggleCompare={() => setCompareOriginal((v) => !v)}
              onSelectTab={(nextAction) => {
                setActiveAction(nextAction);
              }}
              onStartPickMode={() => {
                pickFromDrawerRef.current = true;
                setRightDrawer('none');
                setPickMode(true);
                showToast('Click any element on the page to grab it');
              }}
              onGrabLandmark={(vreId) => {
                const el = safeQueryVreElement(vreId);
                if (el) {
                  const node = inspectElementFallback(el);
                  setGrabbedNode(node);
                  setPickMode(false);
                  setActiveAction('grab-component');
                  setRightDrawer('system');
                  showToast(`Grabbed <${node.componentName} />`);
                }
                if (bridgeConnectedRef.current) {
                  postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId });
                }
              }}
              onLocateElement={handleLocateElement}
              onHoverElement={setHoverTarget}
              onTweakElementStyle={handleTweakElementStyle}
              onApplyElementText={handleApplyElementText}
              onResetElement={handleResetElement}
              onLocateIssue={handleLocateIssue}
              onApplyAuditFix={handleApplyAuditFix}
              onFixAllAuditIssues={handleFixAllAuditIssues}
              onRescan={() => startVisualScan(activeAction)}
              onRunAiDesignReview={() => handleLaunchDesignDirectorReview(null)}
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
          </SurfaceErrorBoundary>
        )}
      </div>

      {showLensPalette && (
        <CommandPalette
          mode="lens"
          theme={theme}
          hasEdits={liveCssDiff.trim().length > 0}
          compareOriginal={compareOriginal}
          onSelectAction={(action) => handleSelectAction(action, false)}
          onRescan={() => startVisualScan(activeAction)}
          onOpenStudio={handleOpenEditorStudio}
          onToggleTheme={handleToggleTheme}
          onToggleCompare={() => setCompareOriginal((v) => !v)}
          onClose={() => setShowLensPalette(false)}
        />
      )}

      {/* Unified non-overlapping bottom notification rail above dock (overridePeek > toast > savedEdits) */}
      {!peekMode && (overridePeek || toast || savedEditsBannerCount > 0) && (() => {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const hasDockedReserve =
          activeSurface === 'studio' &&
          (canvasSafeArea.left > 12 || canvasSafeArea.right < vw - 12);
        const railStyle: React.CSSProperties = hasDockedReserve
          ? {
              zIndex: Z_LAYERS.OVERLAY_MENUS,
              left: canvasSafeArea.left,
              width: Math.max(160, canvasSafeArea.width),
            }
          : { zIndex: Z_LAYERS.OVERLAY_MENUS };
        return (
        <div
          data-morph-notification-rail="true"
          style={railStyle}
          className={`pointer-events-none fixed bottom-[76px] flex flex-col items-center gap-2 ${
            hasDockedReserve ? '' : 'inset-x-3'
          }`}
        >
          {overridePeek && (
            <div
              role="status"
              className="morph-enter morph-pill-surface pointer-events-none flex w-fit items-center gap-1.5 rounded-full px-3 py-1 font-mono text-[11px] font-medium text-ink shadow-xl ring-1 ring-primary/50"
            >
              <span className="h-[5px] w-[5px] rounded-full bg-primary" />
              <span>Original CSS · release \ to restore</span>
            </div>
          )}

          {toast && (
            <div
              role="status"
              aria-live="polite"
              aria-atomic="true"
              className={`morph-enter morph-pill-surface flex w-fit max-w-[calc(100vw-24px)] items-center gap-2 rounded-[16px] px-3.5 py-2 text-[12px] font-medium text-ink ${
                toast.actionLabel ? 'pointer-events-auto' : 'pointer-events-none'
              } ${toast.tone === 'warning' ? 'ring-1 ring-amber-400/50' : ''}`}
            >
              <span className="truncate">{toast.message}</span>
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    const fn = toast.onAction;
                    setToast(null);
                    fn?.();
                  }}
                  className="morph-press shrink-0 rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-primary-hover"
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
          )}

          {savedEditsBannerCount > 0 && (
            <div
              role="status"
              data-morph-saved-edits-pill="true"
              className="morph-enter morph-glass pointer-events-auto flex w-fit items-center gap-2 rounded-full px-3 py-1 text-[11px] font-medium text-ink shadow-lg"
            >
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" />
              <span className="whitespace-nowrap tabular-nums">
                {savedEditsBannerCount} saved edit{savedEditsBannerCount === 1 ? '' : 's'} active
              </span>
              <button
                type="button"
                onClick={handleResetSavedOverrides}
                className="morph-press rounded-full bg-surface-sc-high px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-surface-hover"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={() => setSavedEditsBannerCount(0)}
                aria-label="Dismiss saved edits indicator"
                className="morph-press flex h-4 w-4 items-center justify-center rounded-full text-ink-muted hover:text-ink"
              >
                <X className="h-3 w-3" strokeWidth={2} />
              </button>
            </div>
          )}
        </div>
        );
      })()}
    </div>
  );
};

function dispatchOrQueue(msg: ExtensionMessage) {
  if (editorMessageHandler) {
    editorMessageHandler(msg);
  } else {
    pendingMessages.push(msg);
  }
}

function isActivationMessage(msg: ExtensionMessage): boolean {
  switch (msg.type) {
    case 'LAUNCH_MORPH_LENS_FROM_CONTEXT':
    case 'OPEN_SURFACE':
    case 'RUN_QUICK_ACTION':
    case 'SET_STUDIO_MODE':
    case 'CLEAR_SITE_OVERRIDES':
      return true;
    case 'EDITOR_STATE_CHANGED':
      return Boolean(msg.active);
    default:
      return false;
  }
}

function mountShadowEditor() {
  const existing = document.getElementById(HOST_ID);
  if (existing) {
    if (existing.dataset.morphBootId === MORPH_BOOT_ID) {
      isMounted = true;
      return;
    }
    // Clean up stale zombie host left by a previous extension reload/injection
    existing.remove();
  }

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.dataset.morphRuntimeId =
    (typeof chrome !== 'undefined' && chrome.runtime?.id) || 'local';
  host.dataset.morphBootId = MORPH_BOOT_ID;
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.zIndex = '2147483647';
  host.style.isolation = 'isolate';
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
  isMounted = true;

  createRoot(appContainer).render(
    <StudioErrorBoundary>
      <EditorApp />
    </StudioErrorBoundary>
  );
}

function ensureMounted() {
  if (isMounted && document.getElementById(HOST_ID)?.dataset.morphBootId === MORPH_BOOT_ID) {
    return;
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mountShadowEditor, { once: true });
    return;
  }
  mountShadowEditor();
}

// Track last right-click point globally so the very first Lens scan originates from the click coordinates
window.addEventListener(
  'contextmenu',
  (e: MouseEvent) => {
    lastContextPoint = { x: e.clientX, y: e.clientY };
  },
  { capture: true, passive: true }
);

// Lightweight lazy-mount trigger for Alt+M (Studio) and Alt+L (Lens) prior to first mount
window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (isMounted) return;
  if (!e.altKey || e.metaKey || e.ctrlKey || e.shiftKey) return;
  const key = e.key.toLowerCase();
  if (key !== 'm' && key !== 'l') return;
  e.preventDefault();
  ensureMounted();
  dispatchOrQueue({
    type: 'OPEN_SURFACE',
    surface: key === 'm' ? 'studio' : 'lens',
  });
});

// Single authoritative top-level listener: responds immediately to PING_CONTENT without mounting React,
// and lazy-mounts the Shadow DOM editor on the first activation message.
try {
  if (typeof chrome !== 'undefined' && chrome.runtime?.id && chrome.runtime.onMessage) {
    chrome.runtime.onMessage.addListener((msg: ExtensionMessage, _sender, sendResponse) => {
      if (msg?.type === 'PING_CONTENT') {
        const state = getEditorPingState?.() ?? { editsCount: 0, hasSnapshot: false };
        sendResponse({
          ok: true,
          pong: true,
          connected: true,
          bootId: MORPH_BOOT_ID,
          url: window.location.href,
          hasSnapshot: state.hasSnapshot,
          editsCount: state.editsCount,
        });
        return false;
      }

      if (!msg?.type) return false;

      if (msg.type === 'OPEN_SURFACE' && msg.surface === 'none' && !isMounted) {
        return false;
      }

      if (isActivationMessage(msg)) {
        ensureMounted();
        dispatchOrQueue(msg);
      } else if (isMounted) {
        dispatchOrQueue(msg);
      }
      return false;
    });
  }
} catch {
  // Ignore when running inside standalone web sandbox
}

// Lightweight lazy-mount bootstrap: keep idle tabs at 0 KB, but automatically restore
// tabs where Morph is already active or routes/origins with saved site overrides.
(function bootstrapRestore() {
  if (isMounted) return;
  try {
    const routeKey = getRouteStorageKey();
    const rawLocal = localStorage.getItem(routeKey);
    if (rawLocal) {
      const parsed = JSON.parse(rawLocal);
      if (Array.isArray(parsed) && parsed.length > 0) {
        ensureMounted();
        return;
      }
    }
  } catch {
    // Ignore storage/parse errors
  }

  try {
    if (typeof chrome !== 'undefined' && chrome.runtime?.id) {
      chrome.runtime.sendMessage({ type: 'GET_EDITOR_STATE' }, (res?: { active?: boolean }) => {
        if (!chrome.runtime?.lastError && res?.active === true) {
          ensureMounted();
          dispatchOrQueue({ type: 'EDITOR_STATE_CHANGED', active: true });
        }
      });

      if (chrome.storage?.local) {
        const currentOrigin = window.location.origin;
        const routeKey = getRouteStorageKey();
        chrome.storage.local.get([routeKey, OVERRIDE_ORIGINS_KEY], (data) => {
          try {
            if (chrome.runtime?.lastError) return;
            const entries = data?.[routeKey];
            if (Array.isArray(entries) && entries.length > 0) {
              ensureMounted();
              return;
            }
            const origins = data?.[OVERRIDE_ORIGINS_KEY];
            if (Array.isArray(origins) && origins.includes(currentOrigin)) {
              ensureMounted();
            }
          } catch {
            // Ignore storage errors
          }
        });
      }
    }
  } catch {
    // Ignore runtime errors outside extension context
  }
})();
