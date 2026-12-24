import React, { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AgentQuestionState,
  AgentStatusState,
  AgentVariantOption,
  AgentVariantProposal,
  CommentCategory,
  ContentToPageMessage,
  DesignBugReport,
  DesignToken,
  ExtensionMessage,
  FiberNodeInfo,
  KeyframeStop,
  LayoutProposal,
  LayoutReorder,
  MotionSpec,
  OverflowCulprit,
  PageSkeleton,
  PageToContentMessage,
  PointerEffect,
  QuickActionKind,
  RightDrawerSlot,
  RuntimeErrorEntry,
  SketchStroke,
  StackedLayerItem,
  StaggerConfig,
  StructuralIntentType,
  StudioMode,
  ZIndexBadge,
} from '../../types/editor';
import { extractComputedTailwind } from '../../utils/tailwindMapper';
import { createStructuralIntent, extractCopyableStyles } from '../../utils/canvasMath';
import {
  buildSlopRemediationPatch,
  buildTrainedAiInstruction,
  generateLocalProposals,
  loadTasteProfile,
  saveTasteProfile,
  scanLiveDomSlop,
  type AiTasteProfile,
  type SlopIssue,
} from '../../utils/antiSlop';
import { buildGrabbedComponentSpec } from '../../utils/visualAnalyzer';
import {
  buildOverrideRulesFromSessions,
  buildStudioCommentsMarkdown,
  convertOverridesToEditSessions,
  scanLayoutDebugFallback,
  upsertSessionStyle,
  type LiveOverrideRule,
} from '../../utils/studioBridge';
import { useEditHistory } from '../hooks/useEditHistory';
import { useShortcuts } from '../hooks/useShortcuts';
import { captureCleanElementSnapshot, captureHudFreeTab } from '../utils/snapshot';
import { CanvasOverlay } from './CanvasOverlay';
import { InspectorDock } from './InspectorDock';
import { LayersDrawer } from './LayersDrawer';
import { SketchLayer } from './SketchLayer';
import { ContextMenu } from './ContextMenu';
import { CommandPalette } from './CommandPalette';
import { EdgeLauncher } from './EdgeLauncher';
import { AgentCanvasWidgets } from './AgentCanvasWidgets';
import { StitchCompanion } from './StitchCompanion';
import { StitchToolRail } from './StitchToolRail';
import { SelectionMiniToolbar } from './SelectionMiniToolbar';
import { buildMcpEndpoints, loadMorphSettings, subscribeMorphSettings } from '../../utils/settingsStore';

const KeyframeDrawer = React.lazy(() =>
  import('./KeyframeDrawer').then((m) => ({ default: m.KeyframeDrawer }))
);
const ExportModal = React.lazy(() =>
  import('./ExportModal').then((m) => ({ default: m.ExportModal }))
);

interface StudioWorkspaceProps {
  active: boolean;
  theme: 'dark' | 'light';
  bridgeConnected: boolean;
  designTokens: DesignToken[];
  initialNode: FiberNodeInfo | null;
  initialOverrideRules: LiveOverrideRule[];
  viewportMode: 'full' | 'tablet' | 'mobile';
  emulationMode?: 'css' | 'debugger';
  compareActive: boolean;
  initialMode?: StudioMode;
  openExportTrigger?: number;
  inspectElementFallback: (el: HTMLElement) => FiberNodeInfo;
  postToBridge: (msg: ContentToPageMessage) => void;
  onSyncOverrideRules: (rules: LiveOverrideRule[]) => void;
  onSetViewportMode: (mode: 'full' | 'tablet' | 'mobile') => void;
  onToggleEmulationMode?: () => void;
  onSetCompare: (active: boolean) => void;
  onToggleTheme: () => void;
  onCopyText: (text: string, label: string) => void;
  onSwitchToLens: () => void;
  rightDrawer?: RightDrawerSlot;
  onChangeRightDrawer?: (slot: RightDrawerSlot) => void;
  onOpenSystemTab?: (action: QuickActionKind) => void;
  peekMode?: boolean;
  onPeekChange?: (peeking: boolean) => void;
  bugBotReport?: DesignBugReport | null;
  onRunBugBotForMcp?: () => DesignBugReport;
  onCloseWorkspace: () => void;
  onToast: (msg: string) => void;
}

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = ({
  active,
  theme,
  bridgeConnected,
  designTokens,
  initialNode,
  initialOverrideRules,
  viewportMode,
  emulationMode: _emulationMode = 'css',
  compareActive: _compareActive,
  initialMode = 'design',
  openExportTrigger = 0,
  inspectElementFallback,
  postToBridge,
  onSyncOverrideRules,
  onSetViewportMode,
  onToggleEmulationMode: _onToggleEmulationMode,
  onSetCompare: _onSetCompare,
  onToggleTheme,
  onCopyText,
  onSwitchToLens,
  rightDrawer = 'none',
  onChangeRightDrawer,
  onOpenSystemTab,
  peekMode = false,
  onPeekChange,
  bugBotReport = null,
  onRunBugBotForMcp,
  onCloseWorkspace,
  onToast,
}) => {
  const [studioMode, setStudioMode] = useState<StudioMode>(initialMode);
  const [minimized, setMinimized] = useState(false);
  const [edgeSide, setEdgeSide] = useState<'left' | 'right'>('right');
  const [dockSide, setDockSide] = useState<'left' | 'center' | 'right'>('right');
  const [compactMode, setCompactMode] = useState(false);
  const [pushCanvas, setPushCanvas] = useState(false);
  const [snapToScale, setSnapToScale] = useState(true);
  const [activeTool, setActiveTool] = useState<'select' | 'text'>('select');
  const [wireframe, setWireframe] = useState(false);
  const [showLayers, setShowLayers] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [partnerOpen, setPartnerOpen] = useState(false);
  const [commentPinMode, setCommentPinMode] = useState(false);
  const [openCommentTrigger, setOpenCommentTrigger] = useState(0);

  // Dev & Annotate diagnostics
  const [zIndexMap, setZIndexMap] = useState(false);
  const [overflowAudit, setOverflowAudit] = useState(false);
  const [renderFlash, setRenderFlash] = useState(false);
  const [sketchMode, setSketchMode] = useState(false);
  const [sketches, setSketches] = useState<SketchStroke[]>([]);
  const [zIndices, setZIndices] = useState<ZIndexBadge[]>([]);
  const [overflows, setOverflows] = useState<OverflowCulprit[]>([]);
  const [runtimeErrors, setRuntimeErrors] = useState<RuntimeErrorEntry[]>([]);

  // Selection & hover
  const [hoveredNode, setHoveredNode] = useState<FiberNodeInfo | null>(null);
  const [selectedNode, setSelectedNode] = useState<FiberNodeInfo | null>(initialNode);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; node: FiberNodeInfo } | null>(null);
  const [savedVibe, setSavedVibe] = useState<Record<string, string> | null>(null);
  const [copiedStyle, setCopiedStyle] = useState<Record<string, string> | null>(null);
  const [multiSelectedVreIds, setMultiSelectedVreIds] = useState<string[]>([]);
  const [stackedLayers, setStackedLayers] = useState<StackedLayerItem[]>([]);
  const [editScope, setEditScope] = useState<'instance' | 'all-instances'>('instance');

  // Motion Timeline state
  const [playhead, setPlayhead] = useState(0);
  const [isRecording, setIsRecording] = useState(false);
  const [liveScrollPreview, setLiveScrollPreview] = useState(false);

  // AI Layout panel state inside Studio
  const [pageSkeleton, setPageSkeleton] = useState<PageSkeleton | null>(null);
  const [layoutProposals, setLayoutProposals] = useState<LayoutProposal[]>([]);
  const [slopIssues, setSlopIssues] = useState<SlopIssue[]>([]);
  const [appliedSlopIds, setAppliedSlopIds] = useState<string[]>([]);
  const [activeProposalId, setActiveProposalId] = useState<string | null>(null);
  const [analyzingLayout, setAnalyzingLayout] = useState(false);
  const [mcpConnected, setMcpConnected] = useState(false);
  const [tasteProfile, setTasteProfile] = useState<AiTasteProfile>(() =>
    loadTasteProfile(typeof window !== 'undefined' ? window.location.origin : undefined)
  );

  const handleChangeTaste = useCallback((next: AiTasteProfile) => {
    setTasteProfile(next);
    saveTasteProfile(next, typeof window !== 'undefined' ? window.location.origin : undefined);
  }, []);

  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (inInput || target?.isContentEditable) return;
      if (e.shiftKey && (e.key === 'E' || e.key === 'e')) {
        e.preventDefault();
        onSwitchToLens();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active, onSwitchToLens]);

  useEffect(() => {
    if (!active) return;
    if (initialNode) {
      setSelectedNode(initialNode);
    }
  }, [active, initialNode]);

  // Clear stale selection overlay when host route/environment changes OR selected DOM node unmounts
  useEffect(() => {
    const clearStale = () => {
      setSelectedNode(null);
      setContextMenu(null);
      setMultiSelectedVreIds([]);
    };
    window.addEventListener('hashchange', clearStale);
    window.addEventListener('popstate', clearStale);
    const mo = new MutationObserver(() => {
      const cur = selectedNodeRef.current;
      if (!cur) return;
      const el = document.querySelector<HTMLElement>(`[data-vre-id="${cur.vreId}"]`);
      if (!el || !el.isConnected) {
        clearStale();
      }
    });
    mo.observe(document.body, { childList: true, subtree: true });
    return () => {
      window.removeEventListener('hashchange', clearStale);
      window.removeEventListener('popstate', clearStale);
      mo.disconnect();
    };
  }, []);

  // Keep selected bounding box synced with live DOM during scroll & resize
  useEffect(() => {
    if (!active || !selectedNode?.vreId) return;
    const vreId = selectedNode.vreId;
    let rafId = 0;
    const remeasure = () => {
      rafId = 0;
      const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
      if (!el) return;
      const r = el.getBoundingClientRect();
      setSelectedNode((prev) => {
        if (!prev || prev.vreId !== vreId) return prev;
        const old = prev.computedBox.rect;
        if (
          Math.abs(old.top - r.top) < 0.5 &&
          Math.abs(old.left - r.left) < 0.5 &&
          Math.abs(old.width - r.width) < 0.5 &&
          Math.abs(old.height - r.height) < 0.5
        ) {
          return prev;
        }
        return {
          ...prev,
          computedBox: {
            ...prev.computedBox,
            rect: {
              top: r.top,
              left: r.left,
              width: r.width,
              height: r.height,
              right: r.right,
              bottom: r.bottom,
            },
          },
        };
      });
    };
    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(remeasure);
    };
    // Re-measure after viewportMode transitions (100% / 768px / 390px)
    schedule();
    const t1 = window.setTimeout(remeasure, 60);
    const t2 = window.setTimeout(remeasure, 240);
    window.addEventListener('scroll', schedule, { capture: true, passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.clearTimeout(t1);
      window.clearTimeout(t2);
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [active, selectedNode?.vreId, viewportMode]);

  useEffect(() => {
    if (!active) return;
    const probe = () => {
      try {
        if (!chrome.runtime?.id || chrome.runtime.id === 'morph-web-studio') return;
        chrome.runtime.sendMessage({ type: 'CHECK_MCP_HEALTH' }, (res?: { ok?: boolean }) => {
          if (chrome.runtime.lastError) return;
          setMcpConnected(Boolean(res?.ok));
        });
      } catch {
        // ignore
      }
    };
    probe();
    const timer = window.setInterval(probe, 10000);
    return () => window.clearInterval(timer);
  }, [active]);

  // Agent collaboration overlays & bidirectional MCP WebSocket channel
  const [agentStatus, setAgentStatus] = useState<AgentStatusState | null>(null);
  const [agentQuestion, setAgentQuestion] = useState<AgentQuestionState | null>(null);
  const [agentVariants, setAgentVariants] = useState<AgentVariantProposal | null>(null);
  const [activeVariantId, setActiveVariantId] = useState<string | null>(null);
  const [hmrPrompt, setHmrPrompt] = useState(false);
  const studioPortRef = useRef<chrome.runtime.Port | null>(null);
  const designTokensRef = useRef(designTokens);
  designTokensRef.current = designTokens;
  const runtimeErrorsRef = useRef<RuntimeErrorEntry[]>([]);
  const pageSkeletonRef = useRef<PageSkeleton | null>(null);
  pageSkeletonRef.current = pageSkeleton;

  const {
    edits,
    setEdits,
    canUndo,
    canRedo,
    commitEdits,
    pushGestureSnapshot,
    popUndo,
    popRedo,
  } = useEditHistory();

  runtimeErrorsRef.current = runtimeErrors;
  const onRunBugBotForMcpRef = useRef(onRunBugBotForMcp);
  onRunBugBotForMcpRef.current = onRunBugBotForMcp;

  // Connect bidirectional MCP studio channel (Agent Ghost Halo, Spatial Questions, Variants, HMR Sync)
  useEffect(() => {
    if (!active || !chrome.runtime?.id || typeof chrome.runtime.connect !== 'function') return;
    let port: chrome.runtime.Port | null = null;
    try {
      port = chrome.runtime.connect({ name: 'morph-studio-channel' });
    } catch {
      return;
    }
    studioPortRef.current = port;

    const connectStudio = () => {
      if (!port) return;
      void loadMorphSettings().then((settings) => {
        if (!port || studioPortRef.current !== port) return;
        const { wsUrl } = buildMcpEndpoints(settings.mcpPort);
        try {
          port.postMessage({
            type: 'WS_CONNECT_STUDIO',
            wsUrl,
            pageKey: `${window.location.origin}${window.location.pathname}`,
            token: settings.mcpToken.trim() || undefined,
          } satisfies ExtensionMessage);
        } catch {
          // Port disconnected
        }
      });
    };

    connectStudio();
    window.addEventListener('morph-mcp-connected', connectStudio);
    const unsubSettings = subscribeMorphSettings((next, prev) => {
      if (next.mcpPort !== prev.mcpPort || next.mcpToken !== prev.mcpToken) {
        connectStudio();
      }
    });

    port.onMessage.addListener((msg: ExtensionMessage) => {
      if (msg.type === 'WS_STUDIO_STATUS') {
        setMcpConnected(msg.connected);
      } else if (msg.type === 'AGENT_STATUS') {
        setAgentStatus(msg.payload);
        if (msg.payload.state === 'done') {
          window.setTimeout(() => {
            setAgentStatus((cur) => (cur?.updatedAt === msg.payload.updatedAt ? null : cur));
          }, 4000);
        }
      } else if (msg.type === 'AGENT_ASK_USER') {
        setAgentQuestion(msg.payload);
      } else if (msg.type === 'AGENT_PROPOSE_VARIANTS') {
        setAgentVariants(msg.payload);
        setActiveVariantId(null);
      } else if (msg.type === 'AGENT_HMR_CLEARED') {
        setHmrPrompt(true);
      } else if (msg.type === 'PROPOSE_LAYOUT_UPGRADES') {
        setLayoutProposals(msg.proposals);
        setStudioMode('ai');
        onToast(`Received ${msg.proposals.length} AI layout proposal(s)`);
      } else if (msg.type === 'SYNC_TASTE_PROFILE') {
        handleChangeTaste(msg.profile);
        setStudioMode('ai');
        onToast(`Synced Train AI taste (${msg.profile.preset})`);
      } else if (msg.type === 'GET_DESIGN_TOKENS_REQ') {
        try {
          port?.postMessage({
            type: 'DESIGN_TOKENS_RESULT',
            requestId: msg.requestId,
            tokens: designTokensRef.current,
          } satisfies ExtensionMessage);
        } catch {
          // ignore
        }
      } else if (msg.type === 'GET_RUNTIME_ERRORS_REQ') {
        try {
          port?.postMessage({
            type: 'RUNTIME_ERRORS_RESULT',
            requestId: msg.requestId,
            errors: runtimeErrorsRef.current,
          } satisfies ExtensionMessage);
        } catch {
          // ignore
        }
      } else if (msg.type === 'RUN_DESIGN_BUG_BOT_REQ') {
        try {
          const report = onRunBugBotForMcpRef.current?.() ?? null;
          port?.postMessage({
            type: 'DESIGN_BUG_BOT_RESULT',
            requestId: msg.requestId,
            report,
          } satisfies ExtensionMessage);
        } catch {
          // ignore
        }
      } else if (msg.type === 'GET_PAGE_SKELETON_REQ') {
        const existingSkeleton = pageSkeletonRef.current;
        if (existingSkeleton) {
          captureHudFreeTab().then((cap) => {
            try {
              port?.postMessage({
                type: 'PAGE_SKELETON_RESULT',
                requestId: msg.requestId,
                skeleton: existingSkeleton,
                screenshot: cap.dataUrl,
              } satisfies ExtensionMessage);
            } catch {
              // ignore
            }
          });
        } else {
          postToBridge({ source: 'morph-content-script', type: 'EXTRACT_PAGE_SKELETON', requestId: msg.requestId });
        }
      } else if (msg.type === 'INSPECT_LIVE_ELEMENT_REQ') {
        postToBridge({
          source: 'morph-content-script',
          type: 'REQUEST_LIVE_INSPECT',
          requestId: msg.requestId,
          vreId: msg.vreId,
        });
      } else if (msg.type === 'CAPTURE_ELEMENT_SNAPSHOT_REQ') {
        const el = document.querySelector<HTMLElement>(`[data-vre-id="${msg.vreId}"]`);
        if (!el) {
          try {
            port?.postMessage({
              type: 'SNAPSHOT_RESULT',
              requestId: msg.requestId,
              dataUrl: null,
              error: 'Element not found',
            } satisfies ExtensionMessage);
          } catch {
            // ignore
          }
          return;
        }
        const rect = el.getBoundingClientRect();
        captureCleanElementSnapshot({
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
          right: rect.right,
          bottom: rect.bottom,
        }).then((res) => {
          try {
            port?.postMessage({
              type: 'SNAPSHOT_RESULT',
              requestId: msg.requestId,
              dataUrl: res.dataUrl,
              error: res.error,
            } satisfies ExtensionMessage);
          } catch {
            // ignore
          }
        });
      }
    });

    return () => {
      window.removeEventListener('morph-mcp-connected', connectStudio);
      unsubSettings();
      studioPortRef.current = null;
      try {
        port?.disconnect();
      } catch {
        // ignore
      }
    };
  }, [active, onToast, postToBridge]);

  const editsRef = useRef(edits);
  editsRef.current = edits;
  const selectedNodeRef = useRef(selectedNode);
  selectedNodeRef.current = selectedNode;
  const onSyncOverrideRulesRef = useRef(onSyncOverrideRules);
  onSyncOverrideRulesRef.current = onSyncOverrideRules;
  const hydratedLensRulesRef = useRef(false);
  const studioSyncReadyRef = useRef(false);

  useEffect(() => {
    setStudioMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (openExportTrigger > 0) {
      setShowExport(true);
    }
  }, [openExportTrigger]);

  // Seed initial selected node & live Lens overrides into Studio sessions once upon entering Studio
  useEffect(() => {
    if (!active) {
      hydratedLensRulesRef.current = false;
      studioSyncReadyRef.current = false;
      return;
    }
    if (initialNode && !selectedNodeRef.current) {
      setSelectedNode(initialNode);
    }
    if (!hydratedLensRulesRef.current) {
      hydratedLensRulesRef.current = true;
      if (initialOverrideRules.length === 0) {
        studioSyncReadyRef.current = true;
        return;
      }
      const seeded = convertOverridesToEditSessions(
        initialOverrideRules,
        (vreId) => {
          if (initialNode && initialNode.vreId === vreId) return initialNode;
          const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
          return el ? inspectElementFallback(el) : null;
        },
        editsRef.current,
        viewportMode,
        snapToScale
      );
      if (seeded.length > 0) {
        setEdits(seeded);
      } else {
        // Keep parent Lens overrides untouched if seeded DOM nodes were detached
        studioSyncReadyRef.current = false;
      }
    }
  }, [active, initialNode, initialOverrideRules, inspectElementFallback, setEdits, snapToScale, viewportMode]);

  // Sync Studio edits back out to shared live CSS injector only after seed hydration settles
  useEffect(() => {
    if (!active) return;
    if (!studioSyncReadyRef.current) {
      if (edits.length > 0) {
        studioSyncReadyRef.current = true;
      } else {
        return;
      }
    }
    const rules = buildOverrideRulesFromSessions(edits);
    onSyncOverrideRulesRef.current(rules);
  }, [active, edits]);

  // Enable MAIN-world page-bridge hover/click/contextmenu picking while Studio is active
  useEffect(() => {
    if (!active) return;
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_PICK_MODE',
      enabled: !minimized && !sketchMode && !showExport && !showCommandPalette,
    });
  }, [active, minimized, postToBridge, showCommandPalette, showExport, sketchMode]);

  // Sync wireframe & layout debug flags with page-bridge or isolated fallback
  useEffect(() => {
    if (!active) return;
    postToBridge({ source: 'morph-content-script', type: 'SET_WIREFRAME', enabled: wireframe });
    if (!bridgeConnected) {
      const id = 'vre-wireframe';
      const existing = document.getElementById(id);
      if (!wireframe) {
        existing?.remove();
      } else {
        const st = existing || document.createElement('style');
        st.id = id;
        st.textContent = '*:not(#visual-react-editor-root):not(#visual-react-editor-root *) { outline: 1px dashed rgba(59,130,246,0.28) !important; }';
        if (!existing) document.head.appendChild(st);
      }
    }
  }, [active, bridgeConnected, postToBridge, wireframe]);

  useEffect(() => {
    if (!active) return;
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_LAYOUT_DEBUG',
      zIndexMap,
      overflowAudit,
      renderFlash,
    });
    if (!bridgeConnected && (zIndexMap || overflowAudit)) {
      const res = scanLayoutDebugFallback((el) => {
        const ex = el.getAttribute('data-vre-id');
        if (ex) return ex;
        const id = `vre-dbg-${Math.random().toString(36).slice(2, 7)}`;
        el.setAttribute('data-vre-id', id);
        return id;
      });
      setZIndices(zIndexMap ? res.zIndices : []);
      setOverflows(overflowAudit ? res.overflows : []);
    } else if (!zIndexMap && !overflowAudit) {
      setZIndices([]);
      setOverflows([]);
    }
  }, [active, bridgeConnected, overflowAudit, postToBridge, renderFlash, zIndexMap]);

  useEffect(() => {
    if (!active) return;
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_PUSH_CANVAS',
      enabled: pushCanvas && !minimized,
      side: dockSide,
      widthPx: compactMode ? 280 : 320,
    });
    return () => {
      postToBridge({ source: 'morph-content-script', type: 'SET_PUSH_CANVAS', enabled: false, side: dockSide, widthPx: 0 });
    };
  }, [active, compactMode, dockSide, minimized, postToBridge, pushCanvas]);

  // Listen to MAIN-world page-bridge messages relevant to Studio
  useEffect(() => {
    if (!active) return;
    const onMessage = (event: MessageEvent<PageToContentMessage>) => {
      if (event.source !== window || !event.data || event.data.source !== 'morph-page-bridge') return;
      const msg = event.data;
      if (msg.type === 'HOVER_NODE') {
        setHoveredNode(msg.payload);
      } else if (msg.type === 'SELECT_NODE') {
        if (msg.payload) {
          setSelectedNode(msg.payload);
          setContextMenu(null);
          if (commentPinMode) {
            setOpenCommentTrigger((t) => t + 1);
            setCommentPinMode(false);
          }
        }
      } else if (msg.type === 'CONTEXT_SELECT_NODE') {
        setSelectedNode(msg.payload);
        setContextMenu({ x: msg.x, y: msg.y, node: msg.payload });
        setStackedLayers([]);
        postToBridge({ source: 'morph-content-script', type: 'QUERY_LAYERS_AT_POINT', x: msg.x, y: msg.y });
      } else if (msg.type === 'LAYERS_AT_POINT_RESULT') {
        setStackedLayers(msg.layers);
      } else if (msg.type === 'REFRESH_BOX') {
        setSelectedNode((prev) =>
          prev && prev.vreId === msg.payload.vreId
            ? { ...prev, computedBox: msg.payload.computedBox, siblingGuides: msg.payload.siblingGuides }
            : prev
        );
      } else if (msg.type === 'INLINE_EDIT_COMMIT') {
        const node = selectedNodeRef.current;
        if (node && node.vreId === msg.vreId) {
          const prevText = node.textContent ?? '';
          setSelectedNode({ ...node, textContent: msg.text });
          commitEdits((prev) => {
            const idx = prev.findIndex((e) => e.vreId === msg.vreId);
            if (idx >= 0) {
              const next = prev.slice();
              next[idx] = {
                ...next[idx],
                enabled: true,
                textDelta: { before: next[idx].textDelta?.before ?? prevText, after: msg.text },
                updatedAt: Date.now(),
              };
              return next;
            }
            return [
              ...prev,
              {
                id: `session_${msg.vreId}_${Date.now()}`,
                vreId: msg.vreId,
                enabled: true,
                viewportContext: viewportMode,
                target: {
                  component_name: node.componentName,
                  source_file: node.sourceLocation?.fileName ?? null,
                  source_line: node.sourceLocation?.lineNumber ?? null,
                  fallback_selector: node.fallbackSelector,
                  props_context: node.propsSnapshot,
                },
                userIntentNote: '',
                textDelta: { before: prevText, after: msg.text },
                styleDeltas: [],
                layoutReorder: null,
                motionSpec: null,
                overrides: {},
                baselineBox: node.computedBox,
                updatedAt: Date.now(),
              },
            ];
          });
        }
      } else if (msg.type === 'LAYOUT_DEBUG_OVERLAYS') {
        setZIndices(msg.zIndices);
        setOverflows(msg.overflows);
      } else if (msg.type === 'RUNTIME_ERRORS') {
        setRuntimeErrors(msg.errors);
      } else if (msg.type === 'PAGE_SKELETON') {
        setPageSkeleton(msg.skeleton);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [active, commentPinMode, commitEdits, viewportMode]);

  // Strict-CSP isolated-world fallback interaction listeners inside Studio
  useEffect(() => {
    if (!active || bridgeConnected || minimized || sketchMode) return;

    const isIgnored = (target: EventTarget | null) => {
      if (!(target instanceof Node)) return true;
      const host = document.getElementById('visual-react-editor-root');
      if (host && (target === host || host.contains(target))) return true;
      const el = target instanceof Element ? target : target.parentElement;
      return Boolean(el?.closest('[data-morph-ignore="true"]'));
    };

    const onHover = (e: MouseEvent) => {
      if (isIgnored(e.target)) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el || el === document.body || el === document.documentElement) return;
      setHoveredNode(inspectElementFallback(el));
    };

    const onClick = (e: MouseEvent) => {
      if (isIgnored(e.target)) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el || el === document.body || el === document.documentElement) return;
      e.preventDefault();
      e.stopPropagation();
      const node = inspectElementFallback(el);
      setSelectedNode(node);
      setContextMenu(null);
      if (commentPinMode) {
        setOpenCommentTrigger((t) => t + 1);
        setCommentPinMode(false);
      }
      if (activeTool === 'text' && node.textContent !== null) {
        el.contentEditable = 'true';
        el.focus();
        const finish = () => {
          el.contentEditable = 'false';
          el.removeEventListener('blur', finish);
          const nextTxt = el.textContent ?? '';
          setSelectedNode((prev) => (prev && prev.vreId === node.vreId ? { ...prev, textContent: nextTxt } : prev));
        };
        el.addEventListener('blur', finish);
      }
    };

    const onContext = (e: MouseEvent) => {
      if (isIgnored(e.target)) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el || el === document.body || el === document.documentElement) return;
      e.preventDefault();
      e.stopPropagation();
      const node = inspectElementFallback(el);
      setSelectedNode(node);
      setContextMenu({ x: e.clientX, y: e.clientY, node });
    };

    document.addEventListener('mouseover', onHover, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('contextmenu', onContext, true);
    return () => {
      document.removeEventListener('mouseover', onHover, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('contextmenu', onContext, true);
    };
  }, [active, activeTool, bridgeConnected, commentPinMode, inspectElementFallback, minimized, sketchMode]);

  const activeEdit = selectedNode ? edits.find((e) => e.vreId === selectedNode.vreId) ?? null : null;

  const handleStyleChange = useCallback(
    (property: string, value: string, transient = false) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      commitEdits(
        (prev) => upsertSessionStyle(prev, node, property, value, viewportMode, snapToScale),
        transient
      );
      if (bridgeConnected) {
        postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: node.vreId });
      }
    },
    [bridgeConnected, commitEdits, postToBridge, snapToScale, viewportMode]
  );

  const handleTextChange = useCallback(
    (nextText: string) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      const prevText = node.textContent ?? '';
      if (bridgeConnected) {
        postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId: node.vreId, text: nextText });
      } else {
        const el = document.querySelector<HTMLElement>(`[data-vre-id="${node.vreId}"]`);
        if (el) el.textContent = nextText;
      }
      setSelectedNode({ ...node, textContent: nextText });
      commitEdits((prev) => {
        const idx = prev.findIndex((e) => e.vreId === node.vreId);
        if (idx >= 0) {
          const next = prev.slice();
          next[idx] = {
            ...next[idx],
            enabled: true,
            textDelta: { before: next[idx].textDelta?.before ?? prevText, after: nextText },
            updatedAt: Date.now(),
          };
          return next;
        }
        return [
          ...prev,
          {
            id: `session_${node.vreId}_${Date.now()}`,
            vreId: node.vreId,
            enabled: true,
            viewportContext: viewportMode,
            target: {
              component_name: node.componentName,
              source_file: node.sourceLocation?.fileName ?? null,
              source_line: node.sourceLocation?.lineNumber ?? null,
              fallback_selector: node.fallbackSelector,
              props_context: node.propsSnapshot,
            },
            userIntentNote: '',
            textDelta: { before: prevText, after: nextText },
            styleDeltas: [],
            layoutReorder: null,
            motionSpec: null,
            overrides: {},
            baselineBox: node.computedBox,
            updatedAt: Date.now(),
          },
        ];
      });
    },
    [bridgeConnected, commitEdits, postToBridge, viewportMode]
  );

  const handleAddCategorizedComment = useCallback(
    (text: string, category: CommentCategory = 'Polish') => {
      const node = selectedNodeRef.current;
      if (!node) return;
      const nextPin =
        editsRef.current.reduce((acc, ed) => acc + (ed.comments?.length ?? 0), 0) + 1;
      const entry = {
        id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        text,
        category,
        pinNumber: nextPin,
        createdAt: Date.now(),
      };
      commitEdits((prev) => {
        const idx = prev.findIndex((e) => e.vreId === node.vreId);
        if (idx >= 0) {
          const next = prev.slice();
          next[idx] = {
            ...next[idx],
            enabled: true,
            comments: [...(next[idx].comments ?? []), entry],
            updatedAt: Date.now(),
          };
          return next;
        }
        return [
          ...prev,
          {
            id: `session_${node.vreId}_${Date.now()}`,
            vreId: node.vreId,
            enabled: true,
            viewportContext: viewportMode,
            target: {
              component_name: node.componentName,
              source_file: node.sourceLocation?.fileName ?? null,
              source_line: node.sourceLocation?.lineNumber ?? null,
              fallback_selector: node.fallbackSelector,
              props_context: node.propsSnapshot,
            },
            userIntentNote: '',
            comments: [entry],
            styleDeltas: [],
            layoutReorder: null,
            motionSpec: null,
            overrides: {},
            baselineBox: node.computedBox,
            updatedAt: Date.now(),
          },
        ];
      });
      onToast(`Pinned #${nextPin} comment`);
    },
    [commitEdits, onToast, viewportMode]
  );

  const handleSelectVreId = useCallback(
    (vreId: string) => {
      if (bridgeConnected) {
        postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId });
      } else {
        const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
        if (el) {
          setSelectedNode(inspectElementFallback(el));
        }
      }
    },
    [bridgeConnected, inspectElementFallback, postToBridge]
  );

  const handleMoveOffset = useCallback(
    (tx: number, ty: number, transient = false) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      commitEdits((prev) => {
        const updated = upsertSessionStyle(
          prev,
          node,
          'transform',
          tx === 0 && ty === 0 ? '' : `translate(${tx}px, ${ty}px)`,
          viewportMode,
          snapToScale
        );
        return updated.map((e) =>
          e.vreId === node.vreId
            ? { ...e, layoutReorder: { mode: 'transform', translateX: tx, translateY: ty } }
            : e
        );
      }, transient);
    },
    [commitEdits, snapToScale, viewportMode]
  );

  // Ctrl+Arrow transform nudge for selected component (Shift for 10px step)
  useEffect(() => {
    if (!active || !selectedNode) return;
    const onArrow = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const target = e.target as HTMLElement | null;
      const inInput = target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
      if (inInput || target?.isContentEditable) return;
      e.preventDefault();
      const step = e.shiftKey ? 10 : 4;
      const current = edits.find((ed) => ed.vreId === selectedNode.vreId)?.overrides?.transform || '';
      const match = current.match(/translate\((-?\d+(?:\.\d+)?)px,\s*(-?\d+(?:\.\d+)?)px\)/);
      let x = match ? parseFloat(match[1]) : 0;
      let y = match ? parseFloat(match[2]) : 0;
      if (e.key === 'ArrowLeft') x -= step;
      if (e.key === 'ArrowRight') x += step;
      if (e.key === 'ArrowUp') y -= step;
      if (e.key === 'ArrowDown') y += step;
      handleMoveOffset(x, y, false);
    };
    window.addEventListener('keydown', onArrow);
    return () => window.removeEventListener('keydown', onArrow);
  }, [active, edits, handleMoveOffset, selectedNode]);

  const handleFlexReorder = useCallback(
    (reorder: LayoutReorder, orderCss: string) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      commitEdits((prev) => {
        const updated = upsertSessionStyle(prev, node, 'order', orderCss, viewportMode, snapToScale);
        return updated.map((e) => (e.vreId === node.vreId ? { ...e, layoutReorder: reorder } : e));
      });
    },
    [commitEdits, snapToScale, viewportMode]
  );

  const handleResize = useCallback(
    (width: string, height: string, transient = false) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      commitEdits((prev) => {
        let next = upsertSessionStyle(prev, node, 'width', width, viewportMode, snapToScale);
        next = upsertSessionStyle(next, node, 'height', height, viewportMode, snapToScale);
        return next;
      }, transient);
    },
    [commitEdits, snapToScale, viewportMode]
  );

  const handleDeleteSelected = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    commitEdits((prev) => {
      const idx = prev.findIndex((e) => e.vreId === node.vreId);
      if (idx >= 0) {
        const next = prev.slice();
        next[idx] = { ...next[idx], enabled: true, deleted: true, updatedAt: Date.now() };
        return next;
      }
      return [
        ...prev,
        {
          id: `session_${node.vreId}_${Date.now()}`,
          vreId: node.vreId,
          enabled: true,
          deleted: true,
          viewportContext: viewportMode,
          target: {
            component_name: node.componentName,
            source_file: node.sourceLocation?.fileName ?? null,
            source_line: node.sourceLocation?.lineNumber ?? null,
            fallback_selector: node.fallbackSelector,
            props_context: node.propsSnapshot,
          },
          userIntentNote: '',
          styleDeltas: [],
          layoutReorder: null,
          motionSpec: null,
          overrides: { display: 'none' },
          baselineBox: node.computedBox,
          updatedAt: Date.now(),
        },
      ];
    });
    setSelectedNode(null);
    onToast(`Hidden <${node.componentName} />`);
  }, [commitEdits, onToast, viewportMode]);

  const handleAnalyzePage = useCallback(
    (intent: 'analyze' | 'remove-slop' | 'relayout' = 'analyze') => {
      setAnalyzingLayout(true);
      if (bridgeConnected) {
        postToBridge({ source: 'morph-content-script', type: 'EXTRACT_PAGE_SKELETON' });
      }
      window.setTimeout(() => {
        const els = Array.from(document.querySelectorAll<HTMLElement>('section, article, nav, main, [data-vre-id]'))
          .filter((el) => !el.closest('#visual-react-editor-root') && !el.closest('[data-morph-ignore="true"]'))
          .slice(0, 18);
        const skeleton: PageSkeleton = pageSkeleton ?? {
          url: window.location.href,
          viewport: { width: window.innerWidth, height: window.innerHeight },
          h1BodyRatio: 2.4,
          overflowCount: overflows.length,
          nodes: els.map((el, i) => {
            const r = el.getBoundingClientRect();
            const cs = getComputedStyle(el);
            const vreId = el.getAttribute('data-vre-id') || `vre-skel-${i + 1}`;
            el.setAttribute('data-vre-id', vreId);
            return {
              vreId,
              tag: el.tagName.toLowerCase(),
              componentName: el.tagName.toLowerCase() === 'section' ? 'Section' : 'Container',
              display: cs.display,
              childCount: el.children.length,
              fontSize: cs.fontSize,
              rect: { top: r.top, left: r.left, width: r.width, height: r.height },
            };
          }),
        };
        const detectedSlop = scanLiveDomSlop(document, tasteProfile);
        setSlopIssues(detectedSlop);
        setAppliedSlopIds([]);
        setPageSkeleton(skeleton);
        setLayoutProposals(
          generateLocalProposals(
            skeleton,
            intent === 'remove-slop' ? 'remove-slop' : 'relayout',
            tasteProfile,
            detectedSlop
          )
        );
        setAnalyzingLayout(false);
      }, 220);
    },
    [bridgeConnected, overflows.length, pageSkeleton, postToBridge, tasteProfile]
  );

  const handleApplySlopIssue = useCallback(
    (issue: SlopIssue) => {
      const patches = buildSlopRemediationPatch([issue]);
      if (patches.length === 0) return;
      commitEdits((prev) =>
        convertOverridesToEditSessions(
          patches,
          (id) => {
            const el = document.querySelector<HTMLElement>(`[data-vre-id="${id}"]`);
            return el ? inspectElementFallback(el) : null;
          },
          prev,
          viewportMode,
          snapToScale
        )
      );
      setAppliedSlopIds((prev) => (prev.includes(issue.id) ? prev : [...prev, issue.id]));
      onToast(`Applied anti-slop fix: ${issue.label}`);
    },
    [commitEdits, inspectElementFallback, onToast, snapToScale, viewportMode]
  );

  const handleFixAllSlop = useCallback(
    (issues: SlopIssue[]) => {
      const fixable = issues.filter((i) => i.vreId && i.quickFix);
      const patches = buildSlopRemediationPatch(fixable);
      if (patches.length === 0) {
        onToast('No automated CSS slop fixes to apply');
        return;
      }
      commitEdits((prev) =>
        convertOverridesToEditSessions(
          patches,
          (id) => {
            const el = document.querySelector<HTMLElement>(`[data-vre-id="${id}"]`);
            return el ? inspectElementFallback(el) : null;
          },
          prev,
          viewportMode,
          snapToScale
        )
      );
      setAppliedSlopIds((prev) => Array.from(new Set([...prev, ...fixable.map((i) => i.id)])));
      onToast(`Removed ${fixable.length} AI slop issue${fixable.length === 1 ? '' : 's'}`);
    },
    [commitEdits, inspectElementFallback, onToast, snapToScale, viewportMode]
  );

  const handleUndo = useCallback(() => {
    const res = popUndo();
    if (res) onToast('Undid Studio change');
  }, [onToast, popUndo]);

  const handleRedo = useCallback(() => {
    const res = popRedo();
    if (res) onToast('Redid Studio change');
  }, [onToast, popRedo]);

  const recordStructuralIntent = useCallback(
    (
      node: FiberNodeInfo,
      type: StructuralIntentType,
      targetVreIds: string[],
      instruction: string,
      meta?: Record<string, string | number | boolean>
    ) => {
      const intent = createStructuralIntent(type, targetVreIds, instruction, meta);
      commitEdits((prev) => {
        const idx = prev.findIndex((e) => e.vreId === node.vreId);
        if (idx >= 0) {
          const next = prev.slice();
          next[idx] = {
            ...next[idx],
            enabled: true,
            ...(type === 'detach-instance' ? { isDetached: true, applyScope: 'single' } : {}),
            structuralIntents: [...(next[idx].structuralIntents ?? []), intent],
            updatedAt: Date.now(),
          };
          return next;
        }
        return [
          ...prev,
          {
            id: `ed_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            vreId: node.vreId,
            enabled: true,
            ...(type === 'detach-instance' ? { isDetached: true, applyScope: 'single' } : {}),
            structuralIntents: [intent],
            target: {
              component_name: node.componentName,
              source_file: node.sourceLocation?.fileName ?? null,
              source_line: node.sourceLocation?.lineNumber ?? null,
              fallback_selector: node.fallbackSelector,
              props_context: node.propsSnapshot,
            },
            userIntentNote: '',
            styleDeltas: [],
            layoutReorder: null,
            motionSpec: null,
            overrides: {},
            baselineBox: node.computedBox,
            updatedAt: Date.now(),
          },
        ];
      });
    },
    [commitEdits]
  );

  const handleSelectAncestor = useCallback(
    (vreId: string) => {
      postToBridge({ source: 'morph-content-script', type: 'SELECT_ANCESTOR', vreId });
    },
    [postToBridge]
  );

  const handleToggleEditScope = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    const nextScope = editScope === 'instance' ? 'all-instances' : 'instance';
    setEditScope(nextScope);
    postToBridge({ source: 'morph-content-script', type: 'SET_EDIT_SCOPE', vreId: node.vreId, scope: nextScope });
    onToast(nextScope === 'all-instances' ? `Editing all ${node.instanceCount ?? 1} instances` : 'Editing single instance');
  }, [editScope, onToast, postToBridge]);

  const handleDetachInstance = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    setEditScope('instance');
    postToBridge({ source: 'morph-content-script', type: 'DETACH_INSTANCE', vreId: node.vreId });
    recordStructuralIntent(
      node,
      'detach-instance',
      [node.vreId],
      `Detach <${node.componentName} /> instance so edits apply only to this occurrence.`
    );
    onToast(`Detached <${node.componentName} />`);
  }, [onToast, postToBridge, recordStructuralIntent]);

  const handleUngroupWrapper = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    recordStructuralIntent(
      node,
      'ungroup-wrapper',
      [node.vreId],
      `Unwrap <${node.componentName} /> and promote its children to its parent.`
    );
    postToBridge({ source: 'morph-content-script', type: 'UNGROUP_WRAPPER', vreId: node.vreId });
    onToast(`Unwrapped <${node.componentName} />`);
  }, [onToast, postToBridge, recordStructuralIntent]);

  const handleGroupInFlex = useCallback(
    (direction: 'row' | 'col' = 'row') => {
      const node = selectedNodeRef.current;
      const ids = multiSelectedVreIds.length >= 2 ? multiSelectedVreIds : node ? [node.vreId] : [];
      if (ids.length < 2) {
        onToast('Shift+Click 2+ sibling elements to group in Flex');
        return;
      }
      if (node) {
        recordStructuralIntent(
          node,
          'group-flex',
          ids,
          `Wrap ${ids.length} sibling elements in a flex (${direction}) container with gap-3.`,
          { direction }
        );
      }
      postToBridge({ source: 'morph-content-script', type: 'GROUP_IN_FLEX', vreIds: ids, direction });
      setMultiSelectedVreIds([]);
      onToast(`Grouped ${ids.length} elements in flex-${direction}`);
    },
    [multiSelectedVreIds, onToast, postToBridge, recordStructuralIntent]
  );

  const handleCopyStyle = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    const styles = extractCopyableStyles(node.computedBox);
    setCopiedStyle(styles);
    onToast(`Copied style from <${node.componentName} /> (⌥⌘V to paste)`);
  }, [onToast]);

  const handlePasteStyle = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node || !copiedStyle) return;
    postToBridge({ source: 'morph-content-script', type: 'APPLY_STYLE_SNAPSHOT', vreId: node.vreId, styles: copiedStyle });
    commitEdits((prev) => {
      let next = prev;
      for (const [k, v] of Object.entries(copiedStyle)) {
        next = upsertSessionStyle(next, node, k, v, viewportMode, snapToScale);
      }
      return next;
    });
    onToast(`Pasted style onto <${node.componentName} />`);
  }, [commitEdits, copiedStyle, onToast, postToBridge, snapToScale, viewportMode]);

  const handleZOrder = useCallback(
    (direction: 'forward' | 'backward') => {
      const node = selectedNodeRef.current;
      if (!node) return;
      const curZ = parseInt(getComputedStyle(document.querySelector(`[data-vre-id="${node.vreId}"]`) || document.body).zIndex, 10) || 0;
      const nextZ = direction === 'forward' ? curZ + 10 : Math.max(0, curZ - 10);
      handleStyleChange('position', 'relative');
      handleStyleChange('zIndex', String(nextZ));
      recordStructuralIntent(node, 'z-order', [node.vreId], `Move <${node.componentName} /> ${direction} (z-index: ${nextZ}).`, { direction, zIndex: nextZ });
    },
    [handleStyleChange, recordStructuralIntent]
  );

  const handleAlign = useCallback(
    (align: 'left' | 'center' | 'right') => {
      const justify = align === 'left' ? 'flex-start' : align === 'center' ? 'center' : 'flex-end';
      const textAlign = align;
      handleStyleChange('textAlign', textAlign);
      handleStyleChange('justifyContent', justify);
      onToast(`Aligned ${align}`);
    },
    [handleStyleChange, onToast]
  );

  const handleTidyUp = useCallback(
    (gapPx = 12) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      postToBridge({ source: 'morph-content-script', type: 'TIDY_UP_SIBLINGS', vreId: node.vreId, gapPx });
      recordStructuralIntent(node, 'tidy-up', [node.vreId], `Normalize sibling gap to ${gapPx}px (4px Tailwind scale).`, { gapPx });
      onToast(`Tidied spacing to ${gapPx}px`);
    },
    [onToast, postToBridge, recordStructuralIntent]
  );

  const handleToggleLock = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    const nextLocked = !node.isLocked;
    setSelectedNode((prev) => (prev && prev.vreId === node.vreId ? { ...prev, isLocked: nextLocked } : prev));
    postToBridge({ source: 'morph-content-script', type: 'SET_LAYER_LOCK', vreId: node.vreId, locked: nextLocked });
    onToast(nextLocked ? `Locked <${node.componentName} />` : `Unlocked <${node.componentName} />`);
  }, [onToast, postToBridge]);

  const handleToggleHide = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    const nextHidden = !node.isHidden;
    setSelectedNode((prev) => (prev && prev.vreId === node.vreId ? { ...prev, isHidden: nextHidden } : prev));
    postToBridge({ source: 'morph-content-script', type: 'SET_LAYER_VISIBILITY', vreId: node.vreId, hidden: nextHidden });
    onToast(nextHidden ? `Hidden <${node.componentName} />` : `Shown <${node.componentName} />`);
  }, [onToast, postToBridge]);

  useShortcuts({
    active,
    minimized,
    showCommandPalette,
    showExport,
    showTimeline,
    showLayers,
    companionOpen: partnerOpen,
    rightDrawerOpen: rightDrawer !== 'none',
    hasContextMenu: Boolean(contextMenu),
    selectedNode,
    activeEdit,
    postToBridge,
    onToggleMinimized: () => setMinimized((m) => !m),
    onToggleCommandPalette: () => setShowCommandPalette((p) => !p),
    onCloseCommandPalette: () => setShowCommandPalette(false),
    onCloseContextMenu: () => setContextMenu(null),
    onCloseExport: () => setShowExport(false),
    onCloseTimeline: () => setShowTimeline(false),
    onCloseLayers: () => setShowLayers(false),
    onCloseCompanion: () => setPartnerOpen(false),
    onCloseRightDrawer: () => onChangeRightDrawer?.('none'),
    onDeselect: () => setSelectedNode(null),
    onToggleExport: () => setShowExport((e) => !e),
    onToggleTimeline: () => {
      setShowTimeline((t) => {
        const next = !t;
        if (next) setShowLayers(false);
        return next;
      });
    },
    onToggleLayers: () => {
      setShowLayers((l) => {
        const next = !l;
        if (next) setShowTimeline(false);
        return next;
      });
    },
    onToggleWireframe: () => setWireframe((w) => !w),
    onToggleCompanion: () => setPartnerOpen((o) => !o),
    onToggleCommentPin: () => {
      setCommentPinMode((m) => {
        const next = !m;
        onToast(next ? 'Click any element to pin comment' : 'Comment Pin off');
        return next;
      });
    },
    onPeekChange,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onDeleteSelected: handleDeleteSelected,
    onMoveOffset: (x, y) => handleMoveOffset(x, y, false),
    onSetTool: setActiveTool,
    onToggleDevMode: () => {
      setStudioMode((m) => (m === 'dev' ? 'design' : 'dev'));
      onChangeRightDrawer?.('inspector');
    },
    onToggleSketch: () => setSketchMode((s) => !s),
    onDetachInstance: handleDetachInstance,
    onUngroup: handleUngroupWrapper,
    onGroupInFlex: () => handleGroupInFlex('row'),
    onCopyStyle: handleCopyStyle,
    onPasteStyle: handlePasteStyle,
    onToggleLock: handleToggleLock,
    onToggleHide: handleToggleHide,
    onDuplicate: () => {
      if (selectedNode) postToBridge({ source: 'morph-content-script', type: 'DUPLICATE_ELEMENT', vreId: selectedNode.vreId });
    },
    onToast,
  });

  if (!active) return null;

  const allPins = edits.flatMap((ed) => {
    const el = document.querySelector<HTMLElement>(`[data-vre-id="${ed.vreId}"]`);
    if (!el || !ed.comments?.length) return [];
    const r = el.getBoundingClientRect();
    return ed.comments.map((c, idx) => ({
      vreId: ed.vreId,
      pinNumber: c.pinNumber ?? idx + 1,
      text: c.text,
      top: r.top + 6,
      left: r.left + 6 + idx * 18,
    }));
  });

  const openBugCount = bugBotReport
    ? bugBotReport.findings.filter((f) => f.status !== 'dismissed').length
    : 0;
  const showMiniToolbar =
    !minimized &&
    Boolean(selectedNode) &&
    rightDrawer === 'none' &&
    !showExport &&
    !showCommandPalette &&
    !contextMenu;

  const startInlineEditOnSelected = () => {
    if (!selectedNode) return;
    if (bridgeConnected) {
      postToBridge({ source: 'morph-content-script', type: 'START_INLINE_EDIT', vreId: selectedNode.vreId, mode: 'cursor' });
    } else {
      const el = document.querySelector<HTMLElement>(`[data-vre-id="${selectedNode.vreId}"]`);
      if (el) {
        el.contentEditable = 'true';
        el.focus();
      }
    }
  };

  return (
    <div
      data-morph-ignore="true"
      className={`transition-opacity duration-150 ${peekMode ? 'pointer-events-none opacity-0' : 'opacity-100'}`}
    >
      {/* Floating top Canvas/System pill removed — integrated directly into StitchToolRail dock */}

      {!minimized && (
        <CanvasOverlay
          studioMode={studioMode}
          hoveredNode={hoveredNode}
          selectedNode={selectedNode}
          comments={activeEdit?.comments ?? []}
          zIndices={zIndices}
          overflows={overflows}
          allPins={allPins}
          editedVreIds={edits.filter((e) => e.enabled).map((e) => e.vreId)}
          editedMeta={edits
            .filter((e) => e.enabled)
            .map((e) => ({
              vreId: e.vreId,
              label: `<${e.target.component_name} /> · ${e.styleDeltas.length} style edit(s)${
                e.motionSpec ? ' + motion' : ''
              } (click to select)`,
            }))}
          hasTailwindDeltas={Boolean(activeEdit?.styleDeltas.length)}
          openCommentTrigger={openCommentTrigger}
          showTimeline={showTimeline}
          motionKeyframes={activeEdit?.motionSpec?.keyframes ?? []}
          hideActionBar={showMiniToolbar}
          onSelectBreadcrumb={handleSelectVreId}
          onResize={handleResize}
          onMoveOffset={handleMoveOffset}
          onFlexReorder={handleFlexReorder}
          onAdjustRadius={(px, _token, transient) =>
            handleStyleChange('borderRadius', px >= 9999 ? '9999px' : `${px}px`, transient)
          }
          onAdjustGap={(px, _token, transient) =>
            handleStyleChange('gap', `${px}px`, transient)
          }
          onStartInlineEdit={startInlineEditOnSelected}
          onAddComment={(txt) => handleAddCategorizedComment(txt, 'Polish')}
          onCopyTailwind={() => {
            const cls = activeEdit?.styleDeltas.map((d) => d.tailwindSuggestion).join(' ') ?? '';
            if (cls) onCopyText(cls, 'Copied Tailwind deltas');
          }}
          onDeleteSelected={handleDeleteSelected}
          onGestureStart={pushGestureSnapshot}
        />
      )}

      {/* Zone 5: Inline Floating Mini-Toolbar above selected element */}
      {showMiniToolbar && selectedNode && (
        <SelectionMiniToolbar
          selectedNode={selectedNode}
          multiSelectedCount={multiSelectedVreIds.length}
          hasCopiedStyle={Boolean(copiedStyle)}
          inspectorOpen={false}
          editScope={editScope}
          onEditText={startInlineEditOnSelected}
          onApplyQuickStyle={handleStyleChange}
          onSelectAncestor={handleSelectAncestor}
          onToggleEditScope={handleToggleEditScope}
          onDetachInstance={handleDetachInstance}
          onCopyStyle={handleCopyStyle}
          onPasteStyle={handlePasteStyle}
          onBringForward={() => handleZOrder('forward')}
          onSendBackward={() => handleZOrder('backward')}
          onAlign={handleAlign}
          onTidyUp={handleTidyUp}
          onToggleLock={handleToggleLock}
          onToggleHide={handleToggleHide}
          onDuplicate={() =>
            postToBridge({ source: 'morph-content-script', type: 'DUPLICATE_ELEMENT', vreId: selectedNode.vreId })
          }
          onUngroup={handleUngroupWrapper}
          onGroupInFlex={handleGroupInFlex}
          onDelete={handleDeleteSelected}
          onAskAgent={() => setPartnerOpen(true)}
          onOpenInspector={() => {
            setStudioMode('design');
            onChangeRightDrawer?.('inspector');
          }}
        />
      )}

      <SketchLayer
        active={!minimized && sketchMode}
        strokes={sketches}
        onAddStroke={(s) => setSketches((prev) => [...prev, s])}
      />

      {/* Zone 2: Right Contextual Drawer — Inspector slot (mutually exclusive with Bug Bot & System) */}
      {!minimized && rightDrawer === 'inspector' && (
        <InspectorDock
          studioMode={studioMode}
          onChangeStudioMode={setStudioMode}
          onClose={() => onChangeRightDrawer?.('none')}
          selectedNode={selectedNode}
          activeEdit={activeEdit}
          edits={edits}
          designTokens={designTokens}
          dockSide={dockSide}
          compactMode={compactMode}
          pushCanvas={pushCanvas}
          snapToScale={snapToScale}
          zIndexMap={zIndexMap}
          overflowAudit={overflowAudit}
          renderFlash={renderFlash}
          sketchMode={sketchMode}
          runtimeErrors={runtimeErrors}
          onTogglePushCanvas={() => setPushCanvas((p) => !p)}
          partnerOpen={partnerOpen}
          onTogglePartner={() => setPartnerOpen((o) => !o)}
          onToggleZIndexMap={() => setZIndexMap((z) => !z)}
          onToggleOverflowAudit={() => setOverflowAudit((o) => !o)}
          onToggleRenderFlash={() => setRenderFlash((r) => !r)}
          onExtractAsset={() => {
            if (!selectedNode) return;
            const el = document.querySelector<HTMLElement>(`[data-vre-id="${selectedNode.vreId}"]`);
            const svg = el?.tagName.toLowerCase() === 'svg' ? el : el?.querySelector('svg');
            if (svg) onCopyText(svg.outerHTML, 'Copied inline <svg>');
            else onToast('No SVG found inside selection');
          }}
          onCopyText={(label, txt) => onCopyText(txt, `Copied ${label}`)}
          onToggleSketchMode={() => setSketchMode((s) => !s)}
          onClearSketches={() => setSketches([])}
          onAddCategorizedComment={handleAddCategorizedComment}
          onRemoveAnyComment={(vreId, commentId) => {
            commitEdits((prev) =>
              prev.map((ed) =>
                ed.vreId === vreId
                  ? { ...ed, comments: (ed.comments ?? []).filter((c) => c.id !== commentId) }
                  : ed
              )
            );
          }}
          onCopyMarkdownBundle={() => {
            const md = buildStudioCommentsMarkdown(edits, window.location.href);
            onCopyText(md, 'Copied Markdown review bundle');
          }}
          pageSkeleton={pageSkeleton}
          layoutProposals={layoutProposals}
          slopIssues={slopIssues}
          appliedSlopIds={appliedSlopIds}
          activeProposalId={activeProposalId}
          analyzingLayout={analyzingLayout}
          tasteProfile={tasteProfile}
          onChangeTaste={handleChangeTaste}
          onAnalyzePage={handleAnalyzePage}
          onApplySlopIssue={handleApplySlopIssue}
          onFixAllSlop={handleFixAllSlop}
          onPreviewProposal={(p) => {
            setActiveProposalId(p.id);
            onSyncOverrideRules(p.livePreviewPatches);
            onToast(`Previewing "${p.title}"`);
          }}
          onResetProposalPreview={() => {
            setActiveProposalId(null);
            onSyncOverrideRules(buildOverrideRulesFromSessions(edits));
          }}
          onApplyProposal={(p) => {
            setActiveProposalId(p.id);
            const merged = convertOverridesToEditSessions(
              p.livePreviewPatches,
              (id) => {
                const el = document.querySelector<HTMLElement>(`[data-vre-id="${id}"]`);
                return el ? inspectElementFallback(el) : null;
              },
              edits,
              viewportMode,
              snapToScale
            );
            commitEdits(() => merged);
            onToast(`Committed "${p.title}" to Edit Queue`);
          }}
          onOpenExport={() => setShowExport(true)}
          onSwitchToLens={onSwitchToLens}
          onChangeDockSide={setDockSide}
          onStyleChange={(prop, val) => handleStyleChange(prop, val, false)}
          onLoadFont={(family) => postToBridge({ source: 'morph-content-script', type: 'LOAD_FONT', fontFamily: family })}
          onTextChange={handleTextChange}
          onAddComment={(txt) => handleAddCategorizedComment(txt, 'Polish')}
          onRemoveComment={(cid) => {
            if (!selectedNode) return;
            commitEdits((prev) =>
              prev.map((ed) =>
                ed.vreId === selectedNode.vreId
                  ? { ...ed, comments: (ed.comments ?? []).filter((c) => c.id !== cid) }
                  : ed
              )
            );
          }}
          onStartInlineEdit={() => {
            if (!selectedNode) return;
            postToBridge({ source: 'morph-content-script', type: 'START_INLINE_EDIT', vreId: selectedNode.vreId, mode: 'cursor' });
          }}
          onSelectParent={() => {
            if (!selectedNode || selectedNode.hierarchy.length < 2) return;
            const parent = selectedNode.hierarchy[selectedNode.hierarchy.length - 2];
            handleSelectVreId(parent.vreId);
          }}
          onOpenMotion={() => setShowTimeline(true)}
          onCopyTailwind={() => {
            const cls = activeEdit?.styleDeltas.map((d) => d.tailwindSuggestion).join(' ') ?? '';
            if (cls) onCopyText(cls, 'Copied Tailwind deltas');
          }}
          onResetSelected={() => {
            if (!selectedNode) return;
            commitEdits((prev) => prev.filter((e) => e.vreId !== selectedNode.vreId));
            onToast('Reset component overrides');
          }}
          onDeleteSelected={handleDeleteSelected}
          onNoteChange={(note) => {
            if (!selectedNode) return;
            commitEdits((prev) => {
              const idx = prev.findIndex((e) => e.vreId === selectedNode.vreId);
              if (idx >= 0) {
                const next = prev.slice();
                next[idx] = { ...next[idx], userIntentNote: note, updatedAt: Date.now() };
                return next;
              }
              return [
                ...prev,
                {
                  id: `session_${selectedNode.vreId}_${Date.now()}`,
                  vreId: selectedNode.vreId,
                  enabled: true,
                  viewportContext: viewportMode,
                  target: {
                    component_name: selectedNode.componentName,
                    source_file: selectedNode.sourceLocation?.fileName ?? null,
                    source_line: selectedNode.sourceLocation?.lineNumber ?? null,
                    fallback_selector: selectedNode.fallbackSelector,
                    props_context: selectedNode.propsSnapshot,
                  },
                  userIntentNote: note,
                  styleDeltas: [],
                  layoutReorder: null,
                  motionSpec: null,
                  overrides: {},
                  baselineBox: selectedNode.computedBox,
                  updatedAt: Date.now(),
                },
              ];
            });
          }}
          onToggleEditEnabled={(id) =>
            commitEdits((prev) => prev.map((e) => (e.id === id ? { ...e, enabled: !e.enabled } : e)))
          }
          onRemoveEdit={(id) => commitEdits((prev) => prev.filter((e) => e.id !== id))}
          onClearAllEdits={() => {
            commitEdits(() => []);
            onSyncOverrideRules([]);
            onToast('Cleared all Studio edits');
          }}
          onSelectEdit={handleSelectVreId}
        />
      )}

      {!minimized && showLayers && (
        <LayersDrawer
          selectedNode={selectedNode}
          edits={edits}
          onSelectVreId={handleSelectVreId}
          onClose={() => setShowLayers(false)}
        />
      )}

      {!minimized && showTimeline && selectedNode && (
        <React.Suspense fallback={null}>
        <KeyframeDrawer
          componentName={selectedNode.componentName}
          dockSide={dockSide}
          showLayers={showLayers}
          compactMode={compactMode}
          motionSpec={activeEdit?.motionSpec ?? null}
          playhead={playhead}
          isRecording={isRecording}
          liveScrollPreview={liveScrollPreview}
          onPlayheadChange={setPlayhead}
          onToggleRecord={() => setIsRecording((r) => !r)}
          onToggleLiveScroll={() => setLiveScrollPreview((s) => !s)}
          onSetPointerEffect={(effect: PointerEffect) => {
            postToBridge({ source: 'morph-content-script', type: 'SET_POINTER_EFFECT', vreId: selectedNode.vreId, effect });
          }}
          onPreviewStagger={(stagger: StaggerConfig, spec: MotionSpec) => {
            postToBridge({
              source: 'morph-content-script',
              type: 'PREVIEW_STAGGER',
              vreId: selectedNode.vreId,
              delayMs: stagger.delayMs,
              direction: stagger.direction,
              keyframes: spec.keyframes,
              duration: spec.duration_ms,
              easing: spec.easing,
            });
          }}
          onChange={(spec: MotionSpec) => {
            commitEdits((prev) => {
              const idx = prev.findIndex((e) => e.vreId === selectedNode.vreId);
              if (idx >= 0) {
                const next = prev.slice();
                next[idx] = { ...next[idx], enabled: true, motionSpec: spec, updatedAt: Date.now() };
                return next;
              }
              return [
                ...prev,
                {
                  id: `session_${selectedNode.vreId}_${Date.now()}`,
                  vreId: selectedNode.vreId,
                  enabled: true,
                  viewportContext: viewportMode,
                  target: {
                    component_name: selectedNode.componentName,
                    source_file: selectedNode.sourceLocation?.fileName ?? null,
                    source_line: selectedNode.sourceLocation?.lineNumber ?? null,
                    fallback_selector: selectedNode.fallbackSelector,
                    props_context: selectedNode.propsSnapshot,
                  },
                  userIntentNote: '',
                  styleDeltas: [],
                  layoutReorder: null,
                  motionSpec: spec,
                  overrides: {},
                  baselineBox: selectedNode.computedBox,
                  updatedAt: Date.now(),
                },
              ];
            });
          }}
          onPreview={(spec: MotionSpec) => {
            const el = document.querySelector<HTMLElement>(`[data-vre-id="${selectedNode.vreId}"]`);
            if (bridgeConnected) {
              postToBridge({
                source: 'morph-content-script',
                type: 'PREVIEW_ANIMATION',
                vreId: selectedNode.vreId,
                keyframes: spec.keyframes,
                duration: spec.duration_ms,
                delay: spec.delay_ms,
                easing: spec.easing,
              });
            } else if (el && spec.keyframes.length >= 2) {
              el.animate(
                spec.keyframes.map((k: KeyframeStop) => ({
                  offset: k.offset,
                  transform: `translate(${k.translateX}px, ${k.translateY}px) scale(${k.scale}) rotate(${k.rotate}deg)`,
                  opacity: k.opacity,
                })),
                { duration: spec.duration_ms, delay: spec.delay_ms, easing: spec.easing }
              );
            }
          }}
          onScrub={(spec: MotionSpec, progress: number | null) => {
            postToBridge({
              source: 'morph-content-script',
              type: 'SCRUB_ANIMATION',
              vreId: selectedNode.vreId,
              keyframes: spec.keyframes,
              easing: spec.easing,
              progress,
            });
          }}
          onClose={() => setShowTimeline(false)}
        />
        </React.Suspense>
      )}

      {!minimized && (
        <>
          {/* Zone 4: Quiet Left AI Companion (collapsed pill by default) */}
          <StitchCompanion
            open={partnerOpen}
            onOpen={() => setPartnerOpen(true)}
            onClose={() => setPartnerOpen(false)}
            selectedNode={selectedNode}
            activeEditCount={edits.filter((e) => e.enabled).length}
            openBugCount={openBugCount}
            theme={theme}
            onSubmitIntent={(prompt) => {
              if (!selectedNode) {
                onOpenSystemTab?.('ai-layout');
                onToast('Select an element to attach your note');
                return;
              }
              commitEdits((prev) => {
                const idx = prev.findIndex((e) => e.vreId === selectedNode.vreId);
                if (idx >= 0) {
                  const next = prev.slice();
                  next[idx] = { ...next[idx], enabled: true, userIntentNote: prompt, updatedAt: Date.now() };
                  return next;
                }
                return [
                  ...prev,
                  {
                    id: `session_${selectedNode.vreId}_${Date.now()}`,
                    vreId: selectedNode.vreId,
                    enabled: true,
                    viewportContext: viewportMode,
                    target: {
                      component_name: selectedNode.componentName,
                      source_file: selectedNode.sourceLocation?.fileName ?? null,
                      source_line: selectedNode.sourceLocation?.lineNumber ?? null,
                      fallback_selector: selectedNode.fallbackSelector,
                      props_context: selectedNode.propsSnapshot,
                    },
                    userIntentNote: prompt,
                    styleDeltas: [],
                    layoutReorder: null,
                    motionSpec: null,
                    overrides: {},
                    baselineBox: selectedNode.computedBox,
                    updatedAt: Date.now(),
                  },
                ];
              });
              onToast(`Saved partner intent on <${selectedNode.componentName} />`);
            }}
            onQuickAction={(kind) => {
              if (kind === 'bugbot') {
                try {
                  chrome.runtime?.sendMessage({ type: 'OPEN_SURFACE', surface: 'bugbot' } satisfies ExtensionMessage);
                } catch {
                  // Extension context unavailable
                }
              } else if (kind === 'layout') {
                setStudioMode('ai');
                onChangeRightDrawer?.('inspector');
                void handleAnalyzePage();
              } else if (kind === 'audit') {
                onOpenSystemTab ? onOpenSystemTab('page-audit') : onSwitchToLens();
              } else {
                onOpenSystemTab ? onOpenSystemTab('design-md') : onSwitchToLens();
              }
            }}
            onOpenExport={() => setShowExport(true)}
            onClearSelection={() => setSelectedNode(null)}
          />

          {/* Zone 3: Slim Bottom Dock (Select, Text, Comment, System, Viewport, Undo/Redo, Export) */}
          <StitchToolRail
            theme={theme}
            activeTool={activeTool}
            commentPinMode={commentPinMode}
            canUndo={canUndo}
            canRedo={canRedo}
            viewportMode={viewportMode}
            systemActive={rightDrawer === 'system'}
            activeCount={edits.filter((e) => e.enabled).length}
            mcpConnected={mcpConnected}
            onSelectTool={setActiveTool}
            onToggleCommentPin={() => {
              setCommentPinMode((m) => !m);
              onToast(commentPinMode ? 'Comment Pin off' : 'Click any element to pin comment');
            }}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onSetViewportMode={onSetViewportMode}
            onToggleSystem={onSwitchToLens}
            onOpenExport={() => setShowExport(true)}
          />
        </>
      )}

      {minimized && (
        <EdgeLauncher
          side={edgeSide}
          theme={theme}
          editCount={edits.filter((e) => e.enabled).length}
          onExpand={() => setMinimized(false)}
          onQuickExport={() => setShowExport(true)}
          onToggleTheme={onToggleTheme}
          onRevertAll={() => {
            commitEdits(() => []);
            onSyncOverrideRules([]);
            postToBridge({ source: 'morph-content-script', type: 'REVERT_ALL' });
            onToast('Reverted all live edits');
          }}
          onChangeSide={setEdgeSide}
        />
      )}

      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          node={contextMenu.node}
          hasEdits={Boolean(edits.find((e) => e.vreId === contextMenu.node.vreId))}
          hasDeltas={Boolean(edits.find((e) => e.vreId === contextMenu.node.vreId)?.styleDeltas.length)}
          hasSavedVibe={Boolean(savedVibe)}
          stackedLayers={stackedLayers}
          hasCopiedStyle={Boolean(copiedStyle)}
          multiSelectedCount={multiSelectedVreIds.length}
          onSelectLayer={handleSelectAncestor}
          onGroupInFlex={() => handleGroupInFlex('row')}
          onUngroup={handleUngroupWrapper}
          onDetachInstance={handleDetachInstance}
          onCopyStyle={handleCopyStyle}
          onPasteStyle={handlePasteStyle}
          onBringForward={() => handleZOrder('forward')}
          onSendBackward={() => handleZOrder('backward')}
          onTidyUp={() => handleTidyUp(12)}
          onToggleLock={handleToggleLock}
          onToggleHide={handleToggleHide}
          onEditText={() => {
            const el = document.querySelector<HTMLElement>(`[data-vre-id="${contextMenu.node.vreId}"]`);
            if (bridgeConnected) {
              postToBridge({ source: 'morph-content-script', type: 'START_INLINE_EDIT', vreId: contextMenu.node.vreId, mode: 'cursor' });
            } else if (el) {
              el.contentEditable = 'true';
              el.focus();
            }
          }}
          onSelectParent={() => {
            if (contextMenu.node.hierarchy.length >= 2) {
              handleSelectVreId(contextMenu.node.hierarchy[contextMenu.node.hierarchy.length - 2].vreId);
            }
          }}
          onOpenMotion={() => setShowTimeline(true)}
          onDuplicate={() => postToBridge({ source: 'morph-content-script', type: 'DUPLICATE_ELEMENT', vreId: contextMenu.node.vreId })}
          onFocusComment={() => setOpenCommentTrigger((t) => t + 1)}
          onStealVibe={() => {
            const box = contextMenu.node.computedBox;
            setSavedVibe({
              backgroundColor: box.backgroundColor,
              color: box.color,
              borderRadius: box.borderRadius,
              borderColor: box.borderColor,
              boxShadow: box.boxShadow,
            });
            onToast(`Stole style vibe from <${contextMenu.node.componentName} />`);
          }}
          onApplyVibe={() => {
            if (!savedVibe) return;
            commitEdits((prev) => {
              let next = prev;
              for (const [k, v] of Object.entries(savedVibe)) {
                next = upsertSessionStyle(next, contextMenu.node, k, v, viewportMode, snapToScale);
              }
              return next;
            });
            onToast(`Applied vibe to <${contextMenu.node.componentName} />`);
          }}
          onCopyTailwindDeltas={() => {
            const ed = edits.find((e) => e.vreId === contextMenu.node.vreId);
            if (ed) onCopyText(ed.styleDeltas.map((d) => d.tailwindSuggestion).join(' '), 'Copied Tailwind deltas');
          }}
          onCopyComputedTailwind={() => onCopyText(extractComputedTailwind(contextMenu.node.computedBox, snapToScale), 'Copied computed Tailwind')}
          onCopyDesignPrompt={() => onCopyText(buildGrabbedComponentSpec(contextMenu.node).aiPrompt, 'Copied AI component prompt')}
          onCopySelector={() => onCopyText(contextMenu.node.fallbackSelector, 'Copied selector')}
          onCopyComponentInfo={() => onCopyText(`<${contextMenu.node.componentName} /> (${contextMenu.node.fallbackSelector})`, 'Copied component info')}
          onResetElement={() => commitEdits((prev) => prev.filter((e) => e.vreId !== contextMenu.node.vreId))}
          onDeleteElement={handleDeleteSelected}
          onClose={() => setContextMenu(null)}
        />
      )}

      {showCommandPalette && (
        <CommandPalette
          mode="studio"
          theme={theme}
          systemOpen={rightDrawer === 'system'}
          onToggleSystem={onSwitchToLens}
          sketchMode={sketchMode}
          onToggleSketch={() => setSketchMode((s) => !s)}
          showTimeline={showTimeline}
          onToggleTimeline={() => {
            setShowTimeline((t) => {
              const next = !t;
              if (next) setShowLayers(false);
              return next;
            });
          }}
          onOpenExport={() => setShowExport(true)}
          compactMode={compactMode}
          wireframe={wireframe}
          showLayers={showLayers}
          viewportMode={viewportMode}
          snapToScale={snapToScale}
          dockSide={dockSide}
          canUndo={canUndo}
          canRedo={canRedo}
          onToggleWireframe={() => setWireframe((w) => !w)}
          onToggleLayers={() => {
            setShowLayers((l) => {
              const next = !l;
              if (next) setShowTimeline(false);
              return next;
            });
          }}
          onSetViewport={onSetViewportMode}
          onToggleSnap={() => setSnapToScale((s) => !s)}
          onToggleTheme={onToggleTheme}
          onToggleCompact={() => setCompactMode((c) => !c)}
          onChangeDockSide={setDockSide}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onMinimize={() => setMinimized(true)}
          onCloseEditor={onCloseWorkspace}
          onClose={() => setShowCommandPalette(false)}
        />
      )}

      {showExport && (
        <React.Suspense fallback={null}>
        <ExportModal
          edits={edits}
          extraInstruction={buildTrainedAiInstruction(tasteProfile)}
          tasteProfile={tasteProfile}
          onToggleEditEnabled={(id) => {
            commitEdits((prev) =>
              prev.map((ed) => (ed.id === id ? { ...ed, enabled: !ed.enabled } : ed))
            );
          }}
          onImportSession={(imported) => {
            setEdits(imported);
            onToast(`Imported ${imported.length} edit(s)`);
          }}
          onRevertAll={() => {
            commitEdits(() => []);
            onSyncOverrideRules([]);
            onToast('Reverted all live overrides');
          }}
          onClose={() => setShowExport(false)}
        />
        </React.Suspense>
      )}

      {hmrPrompt && (
        <div className="pointer-events-auto morph-surface fixed left-1/2 top-4 z-[2147483647] flex -translate-x-1/2 items-center gap-2 rounded-full border border-emerald-500/40 bg-surface/95 px-3 py-1.5 text-[11px] text-ink shadow-xl backdrop-blur-md">
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
          <span>Agent edits cleared — clear temporary overrides?</span>
          <button
            type="button"
            onClick={() => {
              commitEdits(() => []);
              onSyncOverrideRules([]);
              setHmrPrompt(false);
              onToast('Cleared temporary overrides');
            }}
            className="rounded-md bg-emerald-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-emerald-500"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => setHmrPrompt(false)}
            className="text-[10px] text-ink-muted hover:text-ink"
          >
            Keep
          </button>
        </div>
      )}

      <AgentCanvasWidgets
        agentStatus={agentStatus}
        agentQuestion={agentQuestion}
        agentVariants={agentVariants}
        activeVariantId={activeVariantId}
        onReplyQuestion={(requestId, answer) => {
          try {
            studioPortRef.current?.postMessage({
              type: 'USER_REPLY_TO_AGENT',
              requestId,
              answer,
            } satisfies ExtensionMessage);
          } catch {
            // ignore
          }
          setAgentQuestion(null);
          onToast('Sent reply to agent');
        }}
        onPreviewVariant={(variant: AgentVariantOption) => {
          setActiveVariantId(variant.id);
          if (agentVariants) {
            onSyncOverrideRules([{ vreId: agentVariants.vreId, styles: variant.styles }]);
          } else if (selectedNode) {
            onSyncOverrideRules([{ vreId: selectedNode.vreId, styles: variant.styles }]);
          }
        }}
        onAcceptVariant={(requestId, variant) => {
          setActiveVariantId(variant.id);
          try {
            studioPortRef.current?.postMessage({
              type: 'USER_ACCEPT_VARIANT',
              requestId,
              variantId: variant.id,
              variant,
            } satisfies ExtensionMessage);
          } catch {
            // ignore
          }
          setAgentVariants(null);
          onToast(`Accepted variant "${variant.label}"`);
        }}
        onDismissVariants={(requestId) => {
          try {
            studioPortRef.current?.postMessage({
              type: 'USER_ACCEPT_VARIANT',
              requestId,
              variantId: null,
              variant: null,
            } satisfies ExtensionMessage);
          } catch {
            // ignore
          }
          setAgentVariants(null);
        }}
      />
    </div>
  );
};
