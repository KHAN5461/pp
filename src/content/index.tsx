import React, { useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import shadowCss from './styles.css?inline';
import type {
  AgentQuestionState,
  AgentStatusState,
  AgentVariantOption,
  AgentVariantProposal,
  CommentCategory,
  ContentToPageMessage,
  DesignToken,
  EditSession,
  ExtensionMessage,
  FiberNodeInfo,
  LayoutProposal,
  LayoutReorder,
  MotionSpec,
  OverflowCulprit,
  PageSkeleton,
  PageToContentMessage,
  PointerEffect,
  RuntimeErrorEntry,
  SketchStroke,
  StaggerConfig,
  StudioMode,
  ZIndexBadge,
} from '../types/editor';
import { computeStyleDeltas, extractComputedTailwind } from '../utils/tailwindMapper';
import {
  DEFAULT_ANTI_SLOP_RULES,
  buildTrainedAiInstruction,
  generateLocalProposals,
  type AiTasteProfile,
} from '../utils/antiSlop';
import { captureCleanElementSnapshot, captureHudFreeTab } from './utils/snapshot';
import { CanvasOverlay } from './components/CanvasOverlay';
import { AgentCanvasWidgets } from './components/AgentCanvasWidgets';
import { SketchLayer } from './components/SketchLayer';
import { InspectorDock } from './components/InspectorDock';
import { KeyframeDrawer } from './components/KeyframeDrawer';
import { ExportModal } from './components/ExportModal';
import { EdgeLauncher } from './components/EdgeLauncher';
import { BottomToolbar } from './components/BottomToolbar';
import { ContextMenu } from './components/ContextMenu';
import { LayersDrawer } from './components/LayersDrawer';
import { CommandPalette } from './components/CommandPalette';
import { useEditHistory } from './hooks/useEditHistory';
import { useShortcuts } from './hooks/useShortcuts';

const HOST_ID = 'visual-react-editor-root';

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
    // Extension context invalidated after reload
  }
}

function getSessionKey(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

function sanitizeNodePayload(node: FiberNodeInfo | null): FiberNodeInfo | null {
  if (!node || !node.computedBox || !node.computedBox.rect) return null;
  return {
    ...node,
    hierarchy: Array.isArray(node.hierarchy) ? node.hierarchy : [],
    siblingGuides: Array.isArray(node.siblingGuides) ? node.siblingGuides : [],
    propsSnapshot: node.propsSnapshot && typeof node.propsSnapshot === 'object' ? node.propsSnapshot : {},
    computedBox: {
      ...node.computedBox,
      margin: node.computedBox.margin ?? { top: '0px', right: '0px', bottom: '0px', left: '0px' },
      padding: node.computedBox.padding ?? { top: '0px', right: '0px', bottom: '0px', left: '0px' },
    },
  };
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
    console.error('[Morph Studio] Caught render error:', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <div className="pointer-events-auto fixed bottom-4 right-4 z-[2147483647] flex max-w-xs items-center gap-2 rounded-xl border border-figma-red/40 bg-surface px-3 py-2 text-[11px] text-ink shadow-2xl">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-figma-red">Morph Studio recovered from an error</p>
            <p className="truncate text-[10px] text-ink-muted" title={this.state.error.message}>
              {this.state.error.message}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              window.postMessage({ source: 'morph-content-script', type: 'SET_ACTIVE', active: true }, '*');
              this.setState((s) => ({ error: null, resetKey: s.resetKey + 1 }));
            }}
            className="shrink-0 rounded-md bg-figma-blue px-2 py-1 text-[10px] font-semibold text-white hover:bg-figma-blueHover"
          >
            Recover
          </button>
        </div>
      );
    }
    return <React.Fragment key={this.state.resetKey}>{this.props.children}</React.Fragment>;
  }
}

const EditorApp: React.FC = () => {
  const [active, setActive] = useState(false);
  const [minimized, setMinimized] = useState(false);
  const [edgeSide, setEdgeSide] = useState<'left' | 'right'>('right');
  const [dockSide, setDockSide] = useState<'left' | 'center' | 'right'>('right');
  const [theme, setTheme] = useState<'dark' | 'light'>('dark');
  const [compactMode, setCompactMode] = useState(() => window.innerWidth < 1024);
  const compactManualRef = useRef(false);
  const [activeTool, setActiveTool] = useState<'select' | 'text'>('select');
  const [wireframe, setWireframe] = useState(false);
  const [showLayers, setShowLayers] = useState(false);
  const [viewportMode, setViewportMode] = useState<'full' | 'tablet' | 'mobile'>('full');
  const [compareActive, setCompareActive] = useState(false);

  const [hoveredNode, setHoveredNode] = useState<FiberNodeInfo | null>(null);
  const [selectedNode, setSelectedNode] = useState<FiberNodeInfo | null>(null);
  const {
    edits,
    setEdits,
    canUndo,
    canRedo,
    commitEdits,
    pushGestureSnapshot: handleGestureStart,
    popUndo,
    popRedo,
  } = useEditHistory();
  const [designTokens, setDesignTokens] = useState<DesignToken[]>([]);
  const designTokensRef = useRef<DesignToken[]>([]);
  designTokensRef.current = designTokens;
  const [snapToScale, setSnapToScale] = useState(true);
  const [showTimeline, setShowTimeline] = useState(false);
  const [showExport, setShowExport] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [studioMode, setStudioMode] = useState<StudioMode>('design');
  const [pushCanvas, setPushCanvas] = useState(false);
  const [zIndexMap, setZIndexMap] = useState(false);
  const [overflowAudit, setOverflowAudit] = useState(false);
  const [renderFlash, setRenderFlash] = useState(false);
  const [sketchMode, setSketchMode] = useState(false);
  const [zIndices, setZIndices] = useState<ZIndexBadge[]>([]);
  const [overflows, setOverflows] = useState<OverflowCulprit[]>([]);
  const [runtimeErrors, setRuntimeErrors] = useState<RuntimeErrorEntry[]>([]);
  const runtimeErrorsRef = useRef<RuntimeErrorEntry[]>([]);
  runtimeErrorsRef.current = runtimeErrors;
  const [pageSkeleton, setPageSkeleton] = useState<PageSkeleton | null>(null);
  const [layoutProposals, setLayoutProposals] = useState<LayoutProposal[]>([]);
  const [activeProposalId, setActiveProposalId] = useState<string | null>(null);
  const [analyzingLayout, setAnalyzingLayout] = useState(false);
  const [tasteProfile, setTasteProfile] = useState<AiTasteProfile>(() => {
    try {
      const raw = localStorage.getItem('morph_ai_taste_profile');
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<AiTasteProfile>;
        return {
          preset: parsed.preset || 'linear-craft',
          antiSlopRules: Array.isArray(parsed.antiSlopRules) ? parsed.antiSlopRules : DEFAULT_ANTI_SLOP_RULES,
          customPrompt: typeof parsed.customPrompt === 'string' ? parsed.customPrompt : '',
        };
      }
    } catch {
      // ignore storage errors
    }
    return {
      preset: 'linear-craft',
      antiSlopRules: DEFAULT_ANTI_SLOP_RULES,
      customPrompt: '',
    };
  });
  const tasteProfileRef = useRef<AiTasteProfile>(tasteProfile);
  tasteProfileRef.current = tasteProfile;
  const pendingAiIntentRef = useRef<'analyze' | 'remove-slop' | 'relayout'>('analyze');
  const handleChangeTaste = useCallback((next: AiTasteProfile) => {
    setTasteProfile(next);
    try {
      localStorage.setItem('morph_ai_taste_profile', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  }, []);
  const [commentPinMode, setCommentPinMode] = useState(false);
  const commentPinModeRef = useRef(false);
  commentPinModeRef.current = commentPinMode;
  const [openCommentTrigger, setOpenCommentTrigger] = useState(0);
  const [agentStatus, setAgentStatus] = useState<AgentStatusState | null>(null);
  const [agentQuestion, setAgentQuestion] = useState<AgentQuestionState | null>(null);
  const [agentVariants, setAgentVariants] = useState<AgentVariantProposal | null>(null);
  const [activeVariantId, setActiveVariantId] = useState<string | null>(null);
  const [hmrPrompt, setHmrPrompt] = useState(false);
  const [autoClearOnHmr, setAutoClearOnHmr] = useState<boolean>(() => {
    try {
      return localStorage.getItem('morph_auto_clear_hmr') === '1';
    } catch {
      return false;
    }
  });
  const studioPortRef = useRef<chrome.runtime.Port | null>(null);
  const beforeSnapshotsRef = useRef<Record<string, string>>({});
  const pendingInspectReqRef = useRef<string | null>(null);
  const [playhead, setPlayhead] = useState(1);
  const [isRecordingKeyframes, setIsRecordingKeyframes] = useState(false);
  const [liveScrollPreview, setLiveScrollPreview] = useState(false);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; node: FiberNodeInfo } | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2000);
  }, []);

  const selectedVreIdRef = useRef<string | null>(null);
  selectedVreIdRef.current = selectedNode?.vreId ?? null;
  const sessionLoadedRef = useRef(false);

  const rehydrateToBridge = useCallback((list: EditSession[]) => {
    if (list.length === 0) return;
    postToBridge({
      source: 'morph-content-script',
      type: 'REHYDRATE_TARGETS',
      targets: list.map((e) => ({
        vreId: e.vreId,
        selector: e.target.fallback_selector,
        ...(e.enabled && e.textDelta ? { text: e.textDelta.after } : {}),
      })),
    });
  }, []);

  // Sync live CSS overrides & persist session whenever edits change
  useEffect(() => {
    if (!active) return;
    const rules = edits
      .filter((e) => e.enabled)
      .map((e) => ({ vreId: e.vreId, styles: e.overrides }));
    postToBridge({ source: 'morph-content-script', type: 'APPLY_OVERRIDES', rules });

    if (sessionLoadedRef.current) {
      safeSendMessage({
        type: 'SAVE_SESSION',
        sessionKey: getSessionKey(),
        edits,
      });
    }
  }, [edits, active]);

  // Pause page hover/click interception while minimized to edge pill
  useEffect(() => {
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_ACTIVE',
      active: active && !minimized,
    });
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_WIREFRAME',
      enabled: active && !minimized && wireframe,
    });
    const vpWidth = !active || minimized ? null : viewportMode === 'mobile' ? 390 : viewportMode === 'tablet' ? 768 : null;
    if (chrome.runtime?.id) {
      safeSendMessage<{ ok?: boolean }>(
        {
          type: 'SET_DEVICE_VIEWPORT',
          width: vpWidth,
          height: viewportMode === 'mobile' ? 844 : 1024,
          mobile: viewportMode === 'mobile',
        },
        (res) => {
          // Fall back to CSS viewport constraint if debugger emulation is unavailable
          postToBridge({
            source: 'morph-content-script',
            type: 'SET_VIEWPORT',
            width: res?.ok ? null : vpWidth,
          });
        }
      );
    } else {
      postToBridge({
        source: 'morph-content-script',
        type: 'SET_VIEWPORT',
        width: vpWidth,
      });
    }
    if (active && !minimized) {
      postToBridge({ source: 'morph-content-script', type: 'REQUEST_DESIGN_TOKENS' });
      postToBridge({ source: 'morph-content-script', type: 'REQUEST_RUNTIME_ERRORS' });
    }
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_PUSH_CANVAS',
      enabled: active && !minimized && pushCanvas && window.innerWidth >= 640,
      side: dockSide,
      widthPx: compactMode ? 228 : window.innerWidth >= 1440 ? 300 : 280,
    });
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_LAYOUT_DEBUG',
      zIndexMap: active && !minimized && zIndexMap,
      overflowAudit: active && !minimized && overflowAudit,
      renderFlash: active && !minimized && renderFlash,
    });
    if (minimized) {
      setHoveredNode(null);
    }
  }, [active, minimized, wireframe, viewportMode, pushCanvas, dockSide, compactMode, zIndexMap, overflowAudit, renderFlash]);

  // Recompute style deltas when snapToScale toggles
  useEffect(() => {
    setEdits((prev) =>
      prev.map((ed) => ({
        ...ed,
        styleDeltas: computeStyleDeltas(ed.baselineBox, ed.overrides, snapToScale),
      }))
    );
  }, [snapToScale]);

  // Listen to background state & initial tab state
  useEffect(() => {
    safeSendMessage<{ active?: boolean }>({ type: 'GET_TAB_STATE' }, (res) => {
      if (res?.active) {
        setActive(true);
      }
    });

    safeSendMessage<{ edits?: EditSession[] }>(
      { type: 'LOAD_SESSION', sessionKey: getSessionKey() },
      (res) => {
        sessionLoadedRef.current = true;
        if (res?.edits && res.edits.length > 0) {
          setEdits(res.edits);
          rehydrateToBridge(res.edits);
        }
      }
    );

    const listener = (msg: ExtensionMessage) => {
      if (msg.type === 'EDITOR_STATE_CHANGED') {
        setActive(msg.active);
        if (msg.active) {
          setMinimized(false);
        } else {
          setHoveredNode(null);
        }
      } else if (msg.type === 'ROUTE_CHANGED') {
        setHoveredNode(null);
        setSelectedNode(null);
        setContextMenu(null);
        safeSendMessage<{ edits?: EditSession[] }>(
          { type: 'LOAD_SESSION', sessionKey: getSessionKey() },
          (res) => {
            const loaded = res?.edits ?? [];
            setEdits(loaded);
            rehydrateToBridge(loaded);
            postToBridge({ source: 'morph-content-script', type: 'REQUEST_DESIGN_TOKENS' });
          }
        );
      } else if (msg.type === 'SET_STUDIO_MODE') {
        setActive(true);
        setMinimized(false);
        setStudioMode(msg.mode);
        if (msg.ideProtocol) {
          try {
            localStorage.setItem('morph_ide_protocol', msg.ideProtocol);
          } catch {
            // Ignore
          }
        }
        if (msg.action === 'export') setShowExport(true);
        if (msg.action === 'audit') setOverflowAudit(true);
        if (msg.action === 'theme' && msg.theme) setTheme(msg.theme);
        if (msg.action === 'revert') {
          handleRevertAll();
          showToast('Cleared session & reverted DOM');
        }
        if (msg.action === 'design-md') {
          const lines = [
            `# DESIGN.md (${window.location.origin})`,
            '',
            '## Harvested CSS Tokens',
            ...designTokens.map((t) => `- \`${t.name}\`: \`${t.value}\` (${t.category})`),
            '',
            `## Active Visual Edits (${edits.length})`,
            ...edits.map(
              (ed) =>
                `- **<${ed.target.component_name} />**: ${ed.styleDeltas.map((d) => d.tailwindSuggestion).join(' ') || ed.userIntentNote || 'Inspected'}`
            ),
          ];
          navigator.clipboard.writeText(lines.join('\n'));
          showToast('Copied DESIGN.md spec to clipboard');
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
        // Extension context invalidated
      }
    };
  }, []);

  // Listen to MAIN world page-bridge messages
  useEffect(() => {
    const onMessage = (event: MessageEvent<PageToContentMessage>) => {
      if (event.source !== window || !event.data || event.data.source !== 'morph-page-bridge') {
        return;
      }
      const msg = event.data;
      switch (msg.type) {
        case 'BRIDGE_READY':
          postToBridge({
            source: 'morph-content-script',
            type: 'SET_ACTIVE',
            active: active && !minimized,
          });
          postToBridge({ source: 'morph-content-script', type: 'REQUEST_DESIGN_TOKENS' });
          rehydrateToBridge(edits);
          break;
        case 'DESIGN_TOKENS':
          setDesignTokens(msg.tokens);
          break;
        case 'LAYOUT_DEBUG_OVERLAYS':
          setZIndices(msg.zIndices);
          setOverflows(msg.overflows);
          break;
        case 'RUNTIME_ERRORS':
          setRuntimeErrors(msg.errors);
          break;
        case 'PAGE_SKELETON': {
          setPageSkeleton(msg.skeleton);
          setAnalyzingLayout(false);
          const intent = pendingAiIntentRef.current;
          pendingAiIntentRef.current = 'analyze';
          if (intent === 'remove-slop' || intent === 'relayout') {
            const generated = generateLocalProposals(msg.skeleton, intent, tasteProfileRef.current);
            setLayoutProposals(generated);
            showToast(
              intent === 'remove-slop'
                ? `Found ${generated.length} anti-slop polish suggestion(s)`
                : `Generated ${generated.length} relayout proposal(s)`
            );
          } else {
            showToast(`Extracted ${msg.skeleton.nodes.length} structural landmarks`);
          }
          captureHudFreeTab().then((cap) => {
            if (msg.requestId) {
              studioPortRef.current?.postMessage({
                type: 'PAGE_SKELETON_RESULT',
                requestId: msg.requestId,
                skeleton: msg.skeleton,
                screenshot: cap.dataUrl,
              } satisfies ExtensionMessage);
            } else {
              studioPortRef.current?.postMessage({
                type: 'PUSH_PAGE_SKELETON',
                pageKey: getSessionKey(),
                skeleton: msg.skeleton,
                screenshot: cap.dataUrl,
              } satisfies ExtensionMessage);
            }
          });
          break;
        }
        case 'ASSET_EXTRACT_RESULT':
          if (msg.content) {
            navigator.clipboard.writeText(msg.content);
            showToast(msg.kind === 'svg' ? 'Copied inline <svg> markup' : 'Copied image URL');
          } else {
            showToast('No SVG or image found in selection');
          }
          break;
        case 'HOVER_NODE':
          setHoveredNode(msg.payload);
          break;
        case 'SELECT_NODE': {
          const safeNode = sanitizeNodePayload(msg.payload);
          setSelectedNode(safeNode);
          setContextMenu(null);
          if (safeNode && commentPinModeRef.current) {
            setCommentPinMode(false);
            setOpenCommentTrigger((c) => c + 1);
          }
          if (safeNode && !beforeSnapshotsRef.current[safeNode.vreId] && chrome.runtime?.id) {
            const targetVreId = safeNode.vreId;
            const targetRect = safeNode.computedBox.rect;
            captureCleanElementSnapshot(targetRect, { hideOverrides: true }).then((res) => {
              if (res.dataUrl) {
                beforeSnapshotsRef.current[targetVreId] = res.dataUrl;
              }
            });
          }
          if (activeTool === 'text' && safeNode && safeNode.textContent !== null) {
            postToBridge({
              source: 'morph-content-script',
              type: 'START_INLINE_EDIT',
              vreId: safeNode.vreId,
              mode: 'cursor',
            });
          }
          break;
        }
        case 'LIVE_INSPECT_RESULT':
          if (pendingInspectReqRef.current === msg.requestId) {
            pendingInspectReqRef.current = null;
          }
          studioPortRef.current?.postMessage({
            type: 'LIVE_INSPECT_RESULT',
            requestId: msg.requestId,
            payload: msg.payload,
          } satisfies ExtensionMessage);
          break;
        case 'CONTEXT_SELECT_NODE': {
          const safeNode = sanitizeNodePayload(msg.payload);
          setSelectedNode(safeNode);
          if (safeNode) {
            setContextMenu({ x: msg.x, y: msg.y, node: safeNode });
          }
          break;
        }
        case 'REFRESH_BOX':
          setSelectedNode((prev) =>
            prev && prev.vreId === msg.payload.vreId
              ? { ...prev, computedBox: msg.payload.computedBox, siblingGuides: msg.payload.siblingGuides }
              : prev
          );
          break;
        case 'INLINE_EDIT_COMMIT':
          commitEdits((prev) => {
            const idx = prev.findIndex((e) => e.vreId === msg.vreId);
            if (idx >= 0) {
              const cur = prev[idx];
              const before = cur.textDelta?.before ?? selectedNode?.textContent ?? msg.text;
              if (before === msg.text && !cur.textDelta) return prev;
              const copy = [...prev];
              copy[idx] = { ...cur, textDelta: { before, after: msg.text }, updatedAt: Date.now() };
              return copy;
            }
            if (!selectedNode || selectedNode.vreId !== msg.vreId) return prev;
            const before = selectedNode.textContent ?? '';
            if (before === msg.text) return prev;
            return [
              ...prev,
              {
                id: `session_${Date.now()}_${msg.vreId}`,
                vreId: msg.vreId,
                enabled: true,
                target: {
                  component_name: selectedNode.componentName,
                  source_file: selectedNode.sourceLocation?.fileName ?? null,
                  source_line: selectedNode.sourceLocation?.lineNumber ?? null,
                  fallback_selector: selectedNode.fallbackSelector,
                  props_context: selectedNode.propsSnapshot,
                },
                userIntentNote: '',
                textDelta: { before, after: msg.text },
                styleDeltas: [],
                layoutReorder: null,
                motionSpec: null,
                overrides: {},
                baselineBox: selectedNode.computedBox,
                updatedAt: Date.now(),
              },
            ];
          });
          setSelectedNode((prev) =>
            prev && prev.vreId === msg.vreId ? { ...prev, textContent: msg.text } : prev
          );
          postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: msg.vreId });
          showToast('Updated text');
          break;
        case 'INLINE_EDIT_CANCEL':
          postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: msg.vreId });
          break;
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [active, minimized, activeTool, selectedNode, showToast]);

  // Sync bounding box on scroll/resize via requestAnimationFrame
  useEffect(() => {
    if (!active || minimized) return;
    let rafId = 0;
    const scheduleRefresh = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        if (selectedVreIdRef.current) {
          postToBridge({
            source: 'morph-content-script',
            type: 'REQUEST_REFRESH',
            vreId: selectedVreIdRef.current,
          });
        }
      });
    };
    const onResize = () => {
      scheduleRefresh();
      if (!compactManualRef.current) {
        setCompactMode(window.innerWidth < 1024);
      }
    };
    window.addEventListener('scroll', scheduleRefresh, true);
    window.addEventListener('resize', onResize);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', scheduleRefresh, true);
      window.removeEventListener('resize', onResize);
    };
  }, [active, minimized]);

  const upsertEditForSelected = useCallback(
    (mutate: (current: EditSession) => EditSession, transient = false) => {
      if (!selectedNode) return;
      commitEdits((prev) => {
        const existingIdx = prev.findIndex((e) => e.vreId === selectedNode.vreId);
        const base: EditSession =
          existingIdx >= 0
            ? prev[existingIdx]
            : {
                id: `session_${Date.now()}_${selectedNode.vreId}`,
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
                motionSpec: null,
                overrides: {},
                baselineBox: selectedNode.computedBox,
                updatedAt: Date.now(),
              };
        const updated = mutate({ ...base, viewportContext: viewportMode, updatedAt: Date.now() });
        updated.styleDeltas = computeStyleDeltas(updated.baselineBox, updated.overrides, snapToScale);

        if (existingIdx >= 0) {
          const copy = [...prev];
          copy[existingIdx] = updated;
          return copy;
        }
        return [...prev, updated];
      }, transient);
      requestAnimationFrame(() => {
        postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: selectedNode.vreId });
      });
    },
    [selectedNode, snapToScale, viewportMode, commitEdits]
  );

  const [hasSavedVibe, setHasSavedVibe] = useState<boolean>(() => {
    try {
      return Boolean(localStorage.getItem('morph_saved_vibe'));
    } catch {
      return false;
    }
  });

  const handleStealVibe = useCallback(
    (node: FiberNodeInfo) => {
      const b = node.computedBox;
      const recipe: Record<string, string> = {
        backgroundColor: b.backgroundColor,
        color: b.color,
        borderRadius: b.borderRadius,
        borderWidth: b.borderWidth,
        borderColor: b.borderColor,
        boxShadow: b.boxShadow,
        fontSize: b.fontSize,
        fontWeight: b.fontWeight,
      };
      try {
        localStorage.setItem('morph_saved_vibe', JSON.stringify(recipe));
        setHasSavedVibe(true);
        showToast(`Stole vibe from <${node.componentName} />`);
      } catch {
        showToast('Could not save vibe');
      }
    },
    [showToast]
  );

  const handleApplyVibe = useCallback(() => {
    try {
      const raw = localStorage.getItem('morph_saved_vibe');
      if (!raw) return;
      const recipe = JSON.parse(raw) as Record<string, string>;
      upsertEditForSelected((cur) => ({
        ...cur,
        overrides: { ...cur.overrides, ...recipe },
      }));
      showToast('Applied saved vibe');
    } catch {
      showToast('Invalid saved vibe');
    }
  }, [upsertEditForSelected, showToast]);

  const handleStyleChange = (property: string, value: string) => {
    upsertEditForSelected((cur) => ({
      ...cur,
      overrides: { ...cur.overrides, [property]: value },
    }));
  };

  const handleTextChange = useCallback(
    (text: string) => {
      if (!selectedNode) return;
      const before = selectedNode.textContent ?? '';
      postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId: selectedNode.vreId, text });
      upsertEditForSelected((cur) => ({
        ...cur,
        textDelta: { before, after: text },
      }));
    },
    [selectedNode, upsertEditForSelected]
  );

  const handleAddComment = useCallback(
    (text: string) => {
      if (!selectedNode) return;
      upsertEditForSelected((cur) => ({
        ...cur,
        comments: [
          ...(cur.comments ?? []),
          { id: `c_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, text, createdAt: Date.now() },
        ],
      }));
      showToast('Comment attached for AI agent');
    },
    [selectedNode, upsertEditForSelected, showToast]
  );

  const handleRemoveComment = useCallback(
    (commentId: string) => {
      if (!selectedNode) return;
      upsertEditForSelected((cur) => ({
        ...cur,
        comments: (cur.comments ?? []).filter((c) => c.id !== commentId),
      }));
    },
    [selectedNode, upsertEditForSelected]
  );

  const handleDuplicate = useCallback(
    (node: FiberNodeInfo) => {
      postToBridge({ source: 'morph-content-script', type: 'DUPLICATE_ELEMENT', vreId: node.vreId });
      upsertEditForSelected((cur) => ({
        ...cur,
        duplicated: true,
      }));
      showToast(`Duplicated <${node.componentName} />`);
    },
    [upsertEditForSelected, showToast]
  );

  const handleDeleteSelected = useCallback(() => {
    if (!selectedNode) return;
    upsertEditForSelected((cur) => ({
      ...cur,
      deleted: true,
      overrides: { ...cur.overrides, display: 'none' },
    }));
    setSelectedNode(null);
    showToast('Element hidden · Ctrl/Cmd+Z to undo');
  }, [selectedNode, upsertEditForSelected, showToast]);

  const handleResetSelected = useCallback(() => {
    if (!selectedNode) return;
    if (selectedNode.textContent !== null) {
      postToBridge({
        source: 'morph-content-script',
        type: 'APPLY_TEXT',
        vreId: selectedNode.vreId,
        text: selectedNode.textContent,
      });
    }
    commitEdits((prev) => prev.filter((e) => e.vreId !== selectedNode.vreId));
    showToast(`Reset <${selectedNode.componentName} /> overrides`);
  }, [selectedNode, commitEdits, showToast]);

  const handleCopyTailwind = useCallback(async () => {
    if (!selectedNode) return;
    const ed = edits.find((e) => e.vreId === selectedNode.vreId);
    const classes = ed?.styleDeltas.map((d) => d.tailwindSuggestion).filter(Boolean) ?? [];
    if (classes.length === 0) {
      showToast('No Tailwind deltas to copy yet');
      return;
    }
    await navigator.clipboard.writeText(classes.join(' '));
    showToast(`Copied ${classes.length} Tailwind class${classes.length === 1 ? '' : 'es'}`);
  }, [selectedNode, edits, showToast]);

  const handleCopyComputedTailwind = useCallback(
    async (node: FiberNodeInfo) => {
      const classes = extractComputedTailwind(node.computedBox, snapToScale);
      if (!classes) {
        showToast('No computed Tailwind utilities');
        return;
      }
      await navigator.clipboard.writeText(classes);
      showToast('Copied computed Tailwind classes');
    },
    [snapToScale, showToast]
  );

  const handleCopySelector = useCallback(
    async (node: FiberNodeInfo) => {
      await navigator.clipboard.writeText(node.fallbackSelector);
      showToast('Copied CSS selector');
    },
    [showToast]
  );

  const handleCopyComponentInfo = useCallback(
    async (node: FiberNodeInfo) => {
      const loc = node.sourceLocation
        ? `${node.sourceLocation.fileName}:${node.sourceLocation.lineNumber}`
        : node.fallbackSelector;
      const info = `<${node.componentName} />\nSource: ${loc}\nProps: ${JSON.stringify(node.propsSnapshot, null, 2)}`;
      await navigator.clipboard.writeText(info);
      showToast(`Copied <${node.componentName} /> info`);
    },
    [showToast]
  );

  const handleCopyDesignPrompt = useCallback(
    async (node: FiberNodeInfo) => {
      const tw = extractComputedTailwind(node.computedBox, snapToScale);
      const b = node.computedBox;
      const prompt = [
        `Recreate this React + Tailwind component (<${node.componentName} />):`,
        `- Size: ${Math.round(b.rect.width)}x${Math.round(b.rect.height)}px`,
        tw ? `- Tailwind utilities: \`${tw}\`` : null,
        `- Colors: bg \`${b.backgroundColor}\`, text \`${b.color}\``,
        node.textContent ? `- Sample text: "${node.textContent}"` : null,
      ]
        .filter(Boolean)
        .join('\n');
      await navigator.clipboard.writeText(prompt);
      showToast('Copied AI Design Prompt');
    },
    [snapToScale, showToast]
  );

  const handleResize = (width: string, height: string, transient = false) => {
    upsertEditForSelected(
      (cur) => ({
        ...cur,
        overrides: { ...cur.overrides, width, height },
      }),
      transient
    );
  };

  const handleMoveOffset = (translateX: number, translateY: number, transient = false) => {
    if (showTimeline && isRecordingKeyframes && selectedNode) {
      upsertEditForSelected(
        (cur) => {
          const existingSpec = cur.motionSpec ?? {
            trigger: 'onScroll' as const,
            duration_ms: 450,
            delay_ms: 0,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            keyframes: [
              { offset: 0, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
              { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
            ],
            framer_motion_hint: '',
          };
          const rounded = Number(playhead.toFixed(2));
          const hasStop = existingSpec.keyframes.some((k) => Math.abs(k.offset - rounded) < 0.02);
          const nextFrames = hasStop
            ? existingSpec.keyframes.map((k) =>
                Math.abs(k.offset - rounded) < 0.02 ? { ...k, translateX, translateY } : k
              )
            : [
                ...existingSpec.keyframes,
                { offset: rounded, translateX, translateY, scale: 1, rotate: 0, opacity: 1, blur: 0 },
              ].sort((a, b) => a.offset - b.offset);
          return {
            ...cur,
            motionSpec: { ...existingSpec, keyframes: nextFrames },
          };
        },
        transient
      );
      return;
    }

    upsertEditForSelected(
      (cur) => ({
        ...cur,
        overrides: { ...cur.overrides, transform: `translate(${translateX}px, ${translateY}px)` },
        layoutReorder: { mode: 'transform', translateX, translateY },
      }),
      transient
    );
  };

  const handleFlexReorder = (reorder: LayoutReorder, orderCss: string) => {
    upsertEditForSelected((cur) => ({
      ...cur,
      overrides: { ...cur.overrides, order: orderCss },
      layoutReorder: reorder,
    }));
  };

  const syncTextDeltasToBridge = useCallback((current: EditSession[], next: EditSession[]) => {
    // Restore text for any edit that was removed or had its textDelta undone
    for (const prevEd of current) {
      if (!prevEd.textDelta) continue;
      const nextEd = next.find((e) => e.vreId === prevEd.vreId);
      if (!nextEd || !nextEd.textDelta || !nextEd.enabled) {
        postToBridge({
          source: 'morph-content-script',
          type: 'APPLY_TEXT',
          vreId: prevEd.vreId,
          text: prevEd.textDelta.before,
        });
      }
    }
    // Apply text for any active edit in next
    for (const nextEd of next) {
      if (nextEd.enabled && nextEd.textDelta) {
        postToBridge({
          source: 'morph-content-script',
          type: 'APPLY_TEXT',
          vreId: nextEd.vreId,
          text: nextEd.textDelta.after,
        });
      }
    }
  }, []);

  const handleUndo = useCallback(() => {
    const res = popUndo();
    if (!res) return;
    syncTextDeltasToBridge(res.current, res.prev);
    if (selectedNode) {
      requestAnimationFrame(() => {
        postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: selectedNode.vreId });
      });
    }
    showToast('Undid last edit');
  }, [popUndo, syncTextDeltasToBridge, selectedNode, showToast]);

  const handleRedo = useCallback(() => {
    const res = popRedo();
    if (!res) return;
    syncTextDeltasToBridge(res.current, res.next);
    if (selectedNode) {
      requestAnimationFrame(() => {
        postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: selectedNode.vreId });
      });
    }
    showToast('Redid edit');
  }, [popRedo, syncTextDeltasToBridge, selectedNode, showToast]);

  const handleRevertAll = () => {
    postToBridge({ source: 'morph-content-script', type: 'REVERT_ALL' });
    commitEdits(() => []);
    setSelectedNode(null);
  };

  // Persistent bidirectional WS studio channel
  useEffect(() => {
    if (!active || !chrome.runtime?.id || typeof chrome.runtime.connect !== 'function') return;
    const port = chrome.runtime.connect({ name: 'morph-studio-channel' });
    studioPortRef.current = port;
    const connectStudio = () => {
      let token: string | undefined;
      try {
        token = localStorage.getItem('morph_mcp_token') || undefined;
      } catch {
        token = undefined;
      }
      port.postMessage({
        type: 'WS_CONNECT_STUDIO',
        wsUrl: 'ws://127.0.0.1:4567',
        pageKey: getSessionKey(),
        token,
      } satisfies ExtensionMessage);
    };
    window.addEventListener('morph-mcp-connected', connectStudio);

    port.onMessage.addListener((msg: ExtensionMessage) => {
      if (msg.type === 'AGENT_STATUS') {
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
        if (autoClearOnHmr) {
          handleRevertAll();
          showToast('HMR landed — cleared temporary overrides');
        } else {
          setHmrPrompt(true);
        }
      } else if (msg.type === 'INSPECT_LIVE_ELEMENT_REQ') {
        pendingInspectReqRef.current = msg.requestId;
        postToBridge({
          source: 'morph-content-script',
          type: 'REQUEST_LIVE_INSPECT',
          requestId: msg.requestId,
          vreId: msg.vreId,
        });
      } else if (msg.type === 'CAPTURE_ELEMENT_SNAPSHOT_REQ') {
        const el = document.querySelector<HTMLElement>(`[data-vre-id="${msg.vreId}"]`);
        if (!el) {
          port.postMessage({
            type: 'SNAPSHOT_RESULT',
            requestId: msg.requestId,
            dataUrl: null,
            error: 'Element not found',
          } satisfies ExtensionMessage);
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
          port.postMessage({
            type: 'SNAPSHOT_RESULT',
            requestId: msg.requestId,
            dataUrl: res.dataUrl,
            error: res.error,
          } satisfies ExtensionMessage);
        });
      } else if (msg.type === 'GET_PAGE_SKELETON_REQ') {
        postToBridge({ source: 'morph-content-script', type: 'EXTRACT_PAGE_SKELETON', requestId: msg.requestId });
      } else if (msg.type === 'GET_DESIGN_TOKENS_REQ') {
        port.postMessage({
          type: 'DESIGN_TOKENS_RESULT',
          requestId: msg.requestId,
          tokens: designTokensRef.current,
        } satisfies ExtensionMessage);
      } else if (msg.type === 'GET_RUNTIME_ERRORS_REQ') {
        port.postMessage({
          type: 'RUNTIME_ERRORS_RESULT',
          requestId: msg.requestId,
          errors: runtimeErrorsRef.current,
        } satisfies ExtensionMessage);
      } else if (msg.type === 'PROPOSE_LAYOUT_UPGRADES') {
        setLayoutProposals(msg.proposals);
        setStudioMode('ai');
        showToast(`Received ${msg.proposals.length} AI layout proposal(s)`);
      }
    });

    return () => {
      window.removeEventListener('morph-mcp-connected', connectStudio);
      studioPortRef.current = null;
      port.disconnect();
    };
  }, [active, autoClearOnHmr]);

  // Dismiss context menu on any outside click
  useEffect(() => {
    if (!contextMenu) return;
    const closeMenu = () => setContextMenu(null);
    window.addEventListener('mousedown', closeMenu);
    return () => window.removeEventListener('mousedown', closeMenu);
  }, [contextMenu]);

  useShortcuts({
    active,
    minimized,
    showCommandPalette,
    showExport,
    showTimeline,
    hasContextMenu: Boolean(contextMenu),
    selectedNode,
    activeEdit: selectedNode ? edits.find((e) => e.vreId === selectedNode.vreId) ?? null : null,
    postToBridge,
    onToggleMinimized: () => setMinimized((m) => !m),
    onToggleCommandPalette: () => setShowCommandPalette((v) => !v),
    onCloseCommandPalette: () => setShowCommandPalette(false),
    onCloseContextMenu: () => setContextMenu(null),
    onCloseExport: () => setShowExport(false),
    onCloseTimeline: () => setShowTimeline(false),
    onDeselect: () => setSelectedNode(null),
    onToggleExport: () => setShowExport((v) => !v),
    onToggleTimeline: () => setShowTimeline((v) => !v),
    onToggleLayers: () => setShowLayers((v) => !v),
    onToggleWireframe: () =>
      setWireframe((w) => {
        showToast(!w ? 'Layout outlines ON' : 'Layout outlines OFF');
        return !w;
      }),
    onUndo: handleUndo,
    onRedo: handleRedo,
    onDeleteSelected: handleDeleteSelected,
    onMoveOffset: handleMoveOffset,
    onSetTool: setActiveTool,
    onToggleDevMode: () => {
      setStudioMode((m) => {
        const next = m === 'dev' ? 'design' : 'dev';
        showToast(next === 'dev' ? 'Dev Mode (Shift+D)' : 'Design Mode');
        return next;
      });
    },
    onToggleSketch: () => {
      setStudioMode('annotate');
      setSketchMode((s) => {
        showToast(!s ? 'Sketch Tool ON (D)' : 'Sketch Tool OFF');
        return !s;
      });
    },
    onToast: showToast,
  });

  if (!active) return null;

  const activeCount = edits.filter((e) => e.enabled).length;
  const activeEdit = selectedNode ? edits.find((e) => e.vreId === selectedNode.vreId) ?? null : null;

  return (
    <div data-theme={theme}>
      {minimized ? (
        <>
          <EdgeLauncher
            side={edgeSide}
            theme={theme}
            editCount={activeCount}
            onExpand={() => setMinimized(false)}
            onQuickExport={() => setShowExport(true)}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onRevertAll={handleRevertAll}
            onChangeSide={setEdgeSide}
          />
          {showExport && (
            <ExportModal
              edits={edits}
              beforeSnapshots={beforeSnapshotsRef.current}
              extraInstruction={buildTrainedAiInstruction(tasteProfile)}
              onImportSession={(imported) => {
                commitEdits(() => imported);
                rehydrateToBridge(imported);
                showToast(`Imported ${imported.length} edit(s)`);
              }}
              onRevertAll={handleRevertAll}
              onClose={() => setShowExport(false)}
            />
          )}

          <AgentCanvasWidgets
            agentStatus={agentStatus}
            agentQuestion={agentQuestion}
            agentVariants={agentVariants}
            activeVariantId={activeVariantId}
            onReplyQuestion={(requestId, answer) => {
              studioPortRef.current?.postMessage({
                type: 'USER_REPLY_TO_AGENT',
                requestId,
                answer,
              } satisfies ExtensionMessage);
              setAgentQuestion(null);
              showToast('Sent reply to agent');
            }}
            onPreviewVariant={(variant: AgentVariantOption) => {
              if (!agentVariants) return;
              setActiveVariantId(variant.id);
              postToBridge({
                source: 'morph-content-script',
                type: 'APPLY_OVERRIDES',
                rules: [{ vreId: agentVariants.vreId, styles: variant.styles }],
              });
            }}
            onAcceptVariant={(requestId, variant) => {
              if (!agentVariants) return;
              studioPortRef.current?.postMessage({
                type: 'USER_ACCEPT_VARIANT',
                requestId,
                variantId: variant.id,
                variant,
              } satisfies ExtensionMessage);
              setAgentVariants(null);
              setActiveVariantId(null);
              showToast(`Applied variant "${variant.label}"`);
            }}
            onDismissVariants={(requestId) => {
              studioPortRef.current?.postMessage({
                type: 'USER_ACCEPT_VARIANT',
                requestId,
                variantId: null,
                variant: null,
              } satisfies ExtensionMessage);
              setAgentVariants(null);
              setActiveVariantId(null);
              rehydrateToBridge(edits);
            }}
          />

          {hmrPrompt && (
            <div className="morph-surface morph-enter pointer-events-auto fixed left-1/2 top-4 z-[2147483647] flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-figma-green/50 bg-surface/95 px-3.5 py-1.5 text-[11px] text-ink shadow-2xl backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-figma-green" />
              <span className="font-medium">Changes landed via HMR — clear temporary overrides?</span>
              <button
                type="button"
                onClick={() => {
                  handleRevertAll();
                  setHmrPrompt(false);
                }}
                className="rounded-full bg-figma-green px-2.5 py-0.5 text-[10px] font-semibold text-white hover:opacity-90"
              >
                Clear
              </button>
              <label className="flex cursor-pointer items-center gap-1 text-[10px] text-ink-muted">
                <input
                  type="checkbox"
                  checked={autoClearOnHmr}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAutoClearOnHmr(next);
                    try {
                      localStorage.setItem('morph_auto_clear_hmr', next ? '1' : '0');
                    } catch {
                      // Ignore
                    }
                  }}
                  className="accent-figma-green"
                />
                Auto
              </label>
              <button
                type="button"
                onClick={() => setHmrPrompt(false)}
                className="text-[10px] text-ink-subtle hover:text-ink"
              >
                Keep
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <SketchLayer
            active={sketchMode}
            strokes={edits.flatMap((e) => e.sketchStrokes ?? [])}
            onAddStroke={(stroke: SketchStroke) => {
              if (selectedNode) {
                upsertEditForSelected((cur) => ({
                  ...cur,
                  sketchStrokes: [...(cur.sketchStrokes ?? []), stroke],
                }));
              }
              showToast('Added sketch annotation');
            }}
          />

          <CanvasOverlay
            studioMode={studioMode}
            hoveredNode={hoveredNode}
            selectedNode={selectedNode}
            comments={activeEdit?.comments ?? []}
            zIndices={zIndices}
            overflows={overflows}
            allPins={edits.flatMap((ed) =>
              (ed.comments ?? []).map((c, idx) => ({
                vreId: ed.vreId,
                pinNumber: c.pinNumber ?? idx + 1,
                text: c.text,
                top: ed.baselineBox.rect.top,
                left: ed.baselineBox.rect.left,
              }))
            )}
            hasTailwindDeltas={Boolean(activeEdit && activeEdit.styleDeltas.length > 0)}
            openCommentTrigger={openCommentTrigger}
            showTimeline={showTimeline}
            motionKeyframes={activeEdit?.motionSpec?.keyframes ?? []}
            onMoveMotionKey={(dx, dy) => {
              if (!selectedNode) return;
              const baseSpec = activeEdit?.motionSpec ?? {
                trigger: 'onScroll' as const,
                duration_ms: 450,
                delay_ms: 0,
                easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
                keyframes: [
                  { offset: 0, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
                  { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
                ],
                scrollConfig: { mode: 'view' as const, startOffset: 'start end', endOffset: 'end start', scrub: true },
                framer_motion_hint: '',
              };
              const sorted = baseSpec.keyframes.slice().sort((a, b) => a.offset - b.offset);
              const targetStop = sorted.reduce((best, cur) =>
                Math.abs(cur.offset - playhead) < Math.abs(best.offset - playhead) ? cur : best
              );
              const nextFrames = baseSpec.keyframes.map((k) =>
                k.offset === targetStop.offset ? { ...k, translateX: dx, translateY: dy } : k
              );
              const nextSpec = { ...baseSpec, keyframes: nextFrames };
              upsertEditForSelected((cur) => ({ ...cur, motionSpec: nextSpec }), true);
              postToBridge({
                source: 'morph-content-script',
                type: 'SCRUB_ANIMATION',
                vreId: selectedNode.vreId,
                keyframes: nextFrames,
                easing: nextSpec.easing,
                progress: targetStop.offset,
              });
            }}
            onSelectBreadcrumb={(vreId) =>
              postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId })
            }
            onResize={handleResize}
            onMoveOffset={handleMoveOffset}
            onFlexReorder={handleFlexReorder}
            onStartInlineEdit={() =>
              selectedNode &&
              postToBridge({
                source: 'morph-content-script',
                type: 'START_INLINE_EDIT',
                vreId: selectedNode.vreId,
                mode: 'cursor',
              })
            }
            onAddComment={handleAddComment}
            onCopyTailwind={handleCopyTailwind}
            onDeleteSelected={handleDeleteSelected}
            onGestureStart={handleGestureStart}
          />

          {showLayers && (
            <LayersDrawer
              selectedNode={selectedNode}
              edits={edits}
              onSelectVreId={(vreId) =>
                postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId })
              }
              onClose={() => setShowLayers(false)}
            />
          )}

          <InspectorDock
            studioMode={studioMode}
            onChangeStudioMode={(m) => {
              setStudioMode(m);
              if (m !== 'annotate') setSketchMode(false);
              if (m === 'motion' && selectedNode) setShowTimeline(true);
            }}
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
            onToggleZIndexMap={() => setZIndexMap((z) => !z)}
            onToggleOverflowAudit={() => setOverflowAudit((o) => !o)}
            onToggleRenderFlash={() => setRenderFlash((r) => !r)}
            onExtractAsset={() => {
              if (!selectedNode) return;
              postToBridge({ source: 'morph-content-script', type: 'EXTRACT_ASSET', vreId: selectedNode.vreId });
            }}
            onCopyText={(label, text) => {
              navigator.clipboard.writeText(text);
              showToast(label);
            }}
            onToggleSketchMode={() => setSketchMode((s) => !s)}
            onClearSketches={() => {
              if (!selectedNode) return;
              upsertEditForSelected((cur) => ({ ...cur, sketchStrokes: [] }));
              showToast('Cleared sketch strokes');
            }}
            onAddCategorizedComment={(text: string, category: CommentCategory) => {
              const totalPins = edits.reduce((s, e) => s + (e.comments?.length ?? 0), 0);
              upsertEditForSelected((cur) => ({
                ...cur,
                comments: [
                  ...(cur.comments ?? []),
                  { id: `c_${Date.now()}`, text, category, pinNumber: totalPins + 1, createdAt: Date.now() },
                ],
              }));
              showToast(`Pinned #${totalPins + 1} (${category})`);
            }}
            onRemoveAnyComment={(vreId: string, commentId: string) => {
              commitEdits((prev) =>
                prev.map((e) =>
                  e.vreId === vreId
                    ? { ...e, comments: (e.comments ?? []).filter((c) => c.id !== commentId) }
                    : e
                )
              );
            }}
            onCopyMarkdownBundle={() => {
              const lines = [
                `## Morph Visual Review (${window.location.href})`,
                ...edits.flatMap((ed) =>
                  (ed.comments ?? []).map(
                    (c, i) =>
                      `- **#${c.pinNumber ?? i + 1} [${c.category ?? 'Note'}]** \`<${ed.target.component_name} />\` (${ed.target.source_file ? `${ed.target.source_file}:${ed.target.source_line}` : ed.target.fallback_selector}): ${c.text}`
                  )
                ),
              ];
              if (runtimeErrors.length > 0) {
                lines.push('', '### Runtime Errors', ...runtimeErrors.map((err) => `- \`${err.message}\``));
              }
              navigator.clipboard.writeText(lines.join('\n'));
              showToast('Copied Markdown PR bundle');
            }}
            pageSkeleton={pageSkeleton}
            layoutProposals={layoutProposals}
            activeProposalId={activeProposalId}
            analyzingLayout={analyzingLayout}
            tasteProfile={tasteProfile}
            onChangeTaste={handleChangeTaste}
            onAnalyzePage={(intent = 'analyze') => {
              pendingAiIntentRef.current = intent;
              setAnalyzingLayout(true);
              postToBridge({ source: 'morph-content-script', type: 'EXTRACT_PAGE_SKELETON' });
            }}
            onPreviewProposal={(proposal) => {
              setActiveProposalId(proposal.id);
              postToBridge({
                source: 'morph-content-script',
                type: 'APPLY_OVERRIDES',
                rules: proposal.livePreviewPatches,
              });
              showToast(`Previewing "${proposal.title}"`);
            }}
            onResetProposalPreview={() => {
              setActiveProposalId(null);
              rehydrateToBridge(edits);
              showToast('Restored original layout');
            }}
            onApplyProposal={(proposal) => {
              setActiveProposalId(null);
              showToast(`Applied "${proposal.title}" — push to IDE to commit`);
              setShowExport(true);
            }}
            onOpenExport={() => setShowExport(true)}
            onChangeDockSide={setDockSide}
            onStyleChange={handleStyleChange}
            onLoadFont={(fontFamily) =>
              postToBridge({ source: 'morph-content-script', type: 'LOAD_FONT', fontFamily })
            }
            onTextChange={handleTextChange}
            onAddComment={handleAddComment}
            onRemoveComment={handleRemoveComment}
            onStartInlineEdit={() =>
              selectedNode &&
              postToBridge({
                source: 'morph-content-script',
                type: 'START_INLINE_EDIT',
                vreId: selectedNode.vreId,
                mode: 'cursor',
              })
            }
            onSelectParent={() => {
              if (!selectedNode) return;
              const h = selectedNode.hierarchy;
              if (h.length > 1) {
                postToBridge({
                  source: 'morph-content-script',
                  type: 'SELECT_BY_VRE_ID',
                  vreId: h[h.length - 2].vreId,
                });
              }
            }}
            onOpenMotion={() => setShowTimeline(true)}
            onCopyTailwind={handleCopyTailwind}
            onResetSelected={handleResetSelected}
            onDeleteSelected={handleDeleteSelected}
            onNoteChange={(note) => upsertEditForSelected((cur) => ({ ...cur, userIntentNote: note }))}
            onToggleEditEnabled={(id) =>
              commitEdits((prev) => {
                const next = prev.map((e) => (e.id === id ? { ...e, enabled: !e.enabled } : e));
                syncTextDeltasToBridge(prev, next);
                return next;
              })
            }
            onRemoveEdit={(id) =>
              commitEdits((prev) => {
                const next = prev.filter((e) => e.id !== id);
                syncTextDeltasToBridge(prev, next);
                return next;
              })
            }
            onClearAllEdits={handleRevertAll}
            onSelectEdit={(vreId) =>
              postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId })
            }
          />

          <BottomToolbar
            theme={theme}
            compactMode={compactMode}
            activeTool={activeTool}
            commentPinMode={commentPinMode}
            wireframe={wireframe}
            showLayers={showLayers}
            viewportMode={viewportMode}
            compareActive={compareActive}
            snapToScale={snapToScale}
            showTimeline={showTimeline}
            hasSelection={Boolean(selectedNode)}
            activeCount={activeCount}
            canUndo={canUndo}
            canRedo={canRedo}
            onSelectTool={(tool) => {
              setActiveTool(tool);
              showToast(tool === 'text' ? 'Text tool (T)' : 'Select tool (V)');
            }}
            onPinComment={() => {
              if (selectedNode) {
                setOpenCommentTrigger((c) => c + 1);
              } else {
                setCommentPinMode((p) => {
                  const next = !p;
                  showToast(next ? 'Click any element to pin a comment' : 'Comment pin mode OFF');
                  return next;
                });
              }
            }}
            onSetCompare={(cmp) => {
              setCompareActive(cmp);
              postToBridge({ source: 'morph-content-script', type: 'SET_COMPARE', active: cmp });
            }}
            onCycleViewport={() =>
              setViewportMode((m) => {
                const next = m === 'full' ? 'tablet' : m === 'tablet' ? 'mobile' : 'full';
                showToast(`Viewport: ${next === 'full' ? 'Full' : next === 'tablet' ? '768px Tablet' : '390px Mobile'}`);
                return next;
              })
            }
            onToggleTimeline={() => setShowTimeline((s) => !s)}
            onOpenExport={() => setShowExport(true)}
            onToggleWireframe={() =>
              setWireframe((w) => {
                showToast(!w ? 'Layout outlines ON' : 'Layout outlines OFF');
                return !w;
              })
            }
            onToggleLayers={() => setShowLayers((l) => !l)}
            onToggleSnap={() => setSnapToScale((s) => !s)}
            onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            onToggleCompact={() => {
              compactManualRef.current = true;
              setCompactMode((c) => {
                showToast(!c ? 'Compact Mode ON' : 'Full Studio Mode');
                return !c;
              });
            }}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onMinimize={() => setMinimized(true)}
            onCloseEditor={() =>
              safeSendMessage({ type: 'TOGGLE_EDITOR', active: false })
            }
          />

          {showCommandPalette && (
            <CommandPalette
              theme={theme}
              compactMode={compactMode}
              wireframe={wireframe}
              showLayers={showLayers}
              viewportMode={viewportMode}
              snapToScale={snapToScale}
              dockSide={dockSide}
              canUndo={canUndo}
              canRedo={canRedo}
              onToggleWireframe={() =>
                setWireframe((w) => {
                  showToast(!w ? 'Layout outlines ON' : 'Layout outlines OFF');
                  return !w;
                })
              }
              onToggleLayers={() => setShowLayers((l) => !l)}
              onSetViewport={(mode) => {
                setViewportMode(mode);
                showToast(`Viewport: ${mode === 'full' ? 'Full' : mode === 'tablet' ? '768px Tablet' : '390px Mobile'}`);
              }}
              onToggleSnap={() => setSnapToScale((s) => !s)}
              onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
              onToggleCompact={() => {
                compactManualRef.current = true;
                setCompactMode((c) => {
                  showToast(!c ? 'Compact Mode ON' : 'Full Studio Mode');
                  return !c;
                });
              }}
              onChangeDockSide={setDockSide}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onMinimize={() => setMinimized(true)}
              onCloseEditor={() =>
                safeSendMessage({ type: 'TOGGLE_EDITOR', active: false })
              }
              onClose={() => setShowCommandPalette(false)}
            />
          )}

          {showTimeline && selectedNode && (
            <KeyframeDrawer
              componentName={selectedNode.componentName}
              dockSide={dockSide}
              showLayers={showLayers}
              compactMode={compactMode}
              motionSpec={activeEdit?.motionSpec ?? null}
              playhead={playhead}
              isRecording={isRecordingKeyframes}
              liveScrollPreview={liveScrollPreview}
              onPlayheadChange={setPlayhead}
              onToggleRecord={() => {
                setIsRecordingKeyframes((r) => !r);
                showToast(!isRecordingKeyframes ? 'Auto-Key Recording ON' : 'Auto-Key Recording OFF');
              }}
              onSetPointerEffect={(effect: PointerEffect) =>
                postToBridge({
                  source: 'morph-content-script',
                  type: 'SET_POINTER_EFFECT',
                  vreId: selectedNode.vreId,
                  effect,
                })
              }
              onPreviewStagger={(stagger: StaggerConfig, spec: MotionSpec) =>
                postToBridge({
                  source: 'morph-content-script',
                  type: 'PREVIEW_STAGGER',
                  vreId: selectedNode.vreId,
                  delayMs: stagger.delayMs,
                  direction: stagger.direction,
                  keyframes: spec.keyframes,
                  duration: spec.duration_ms,
                  easing: spec.easing,
                })
              }
              onToggleLiveScroll={() => {
                const next = !liveScrollPreview;
                setLiveScrollPreview(next);
                const spec = activeEdit?.motionSpec;
                postToBridge({
                  source: 'morph-content-script',
                  type: 'SET_SCROLL_PREVIEW',
                  enabled: next,
                  vreId: selectedNode.vreId,
                  keyframes: spec?.keyframes ?? [],
                  easing: spec?.easing ?? 'linear',
                  mode: spec?.scrollConfig?.mode ?? 'view',
                });
                showToast(next ? 'Live Scroll Preview ON — scroll page' : 'Live Scroll Preview OFF');
              }}
              onChange={(spec: MotionSpec) => {
                upsertEditForSelected((cur) => ({ ...cur, motionSpec: spec }));
                if (liveScrollPreview) {
                  postToBridge({
                    source: 'morph-content-script',
                    type: 'SET_SCROLL_PREVIEW',
                    enabled: true,
                    vreId: selectedNode.vreId,
                    keyframes: spec.keyframes,
                    easing: spec.easing,
                    mode: spec.scrollConfig?.mode ?? 'view',
                  });
                }
              }}
              onPreview={(spec: MotionSpec) => {
                setLiveScrollPreview(false);
                postToBridge({
                  source: 'morph-content-script',
                  type: 'PREVIEW_ANIMATION',
                  vreId: selectedNode.vreId,
                  keyframes: spec.keyframes,
                  duration: spec.duration_ms,
                  delay: spec.delay_ms,
                  easing: spec.easing,
                });
              }}
              onScrub={(spec: MotionSpec, progress: number | null) =>
                postToBridge({
                  source: 'morph-content-script',
                  type: 'SCRUB_ANIMATION',
                  vreId: selectedNode.vreId,
                  keyframes: spec.keyframes,
                  easing: spec.easing,
                  progress,
                })
              }
              onClose={() => {
                setLiveScrollPreview(false);
                setIsRecordingKeyframes(false);
                postToBridge({
                  source: 'morph-content-script',
                  type: 'SET_SCROLL_PREVIEW',
                  enabled: false,
                  vreId: selectedNode.vreId,
                  keyframes: [],
                  easing: 'linear',
                  mode: 'view',
                });
                setShowTimeline(false);
              }}
            />
          )}

          {showExport && (
            <ExportModal
              edits={edits}
              beforeSnapshots={beforeSnapshotsRef.current}
              extraInstruction={buildTrainedAiInstruction(tasteProfile)}
              onImportSession={(imported) => {
                commitEdits(() => imported);
                rehydrateToBridge(imported);
                showToast(`Imported ${imported.length} edit(s)`);
              }}
              onRevertAll={handleRevertAll}
              onClose={() => setShowExport(false)}
            />
          )}

          <AgentCanvasWidgets
            agentStatus={agentStatus}
            agentQuestion={agentQuestion}
            agentVariants={agentVariants}
            activeVariantId={activeVariantId}
            onReplyQuestion={(requestId, answer) => {
              studioPortRef.current?.postMessage({
                type: 'USER_REPLY_TO_AGENT',
                requestId,
                answer,
              } satisfies ExtensionMessage);
              setAgentQuestion(null);
              showToast('Sent reply to agent');
            }}
            onPreviewVariant={(variant: AgentVariantOption) => {
              if (!agentVariants) return;
              setActiveVariantId(variant.id);
              postToBridge({
                source: 'morph-content-script',
                type: 'APPLY_OVERRIDES',
                rules: [{ vreId: agentVariants.vreId, styles: variant.styles }],
              });
            }}
            onAcceptVariant={(requestId, variant) => {
              if (!agentVariants) return;
              studioPortRef.current?.postMessage({
                type: 'USER_ACCEPT_VARIANT',
                requestId,
                variantId: variant.id,
                variant,
              } satisfies ExtensionMessage);
              setAgentVariants(null);
              setActiveVariantId(null);
              showToast(`Applied variant "${variant.label}"`);
            }}
            onDismissVariants={(requestId) => {
              studioPortRef.current?.postMessage({
                type: 'USER_ACCEPT_VARIANT',
                requestId,
                variantId: null,
                variant: null,
              } satisfies ExtensionMessage);
              setAgentVariants(null);
              setActiveVariantId(null);
              rehydrateToBridge(edits);
            }}
          />

          {hmrPrompt && (
            <div className="morph-surface morph-enter pointer-events-auto fixed left-1/2 top-4 z-[2147483647] flex -translate-x-1/2 items-center gap-2.5 rounded-full border border-figma-green/50 bg-surface/95 px-3.5 py-1.5 text-[11px] text-ink shadow-2xl backdrop-blur-md">
              <span className="h-2 w-2 rounded-full bg-figma-green" />
              <span className="font-medium">Changes landed via HMR — clear temporary overrides?</span>
              <button
                type="button"
                onClick={() => {
                  handleRevertAll();
                  setHmrPrompt(false);
                }}
                className="rounded-full bg-figma-green px-2.5 py-0.5 text-[10px] font-semibold text-white hover:opacity-90"
              >
                Clear
              </button>
              <label className="flex cursor-pointer items-center gap-1 text-[10px] text-ink-muted">
                <input
                  type="checkbox"
                  checked={autoClearOnHmr}
                  onChange={(e) => {
                    const next = e.target.checked;
                    setAutoClearOnHmr(next);
                    try {
                      localStorage.setItem('morph_auto_clear_hmr', next ? '1' : '0');
                    } catch {
                      // Ignore
                    }
                  }}
                  className="accent-figma-green"
                />
                Auto
              </label>
              <button
                type="button"
                onClick={() => setHmrPrompt(false)}
                className="text-[10px] text-ink-subtle hover:text-ink"
              >
                Keep
              </button>
            </div>
          )}

          {contextMenu && (
            <ContextMenu
              x={contextMenu.x}
              y={contextMenu.y}
              node={contextMenu.node}
              hasEdits={Boolean(activeEdit)}
              hasDeltas={Boolean(activeEdit && activeEdit.styleDeltas.length > 0)}
              hasSavedVibe={hasSavedVibe}
              onEditText={() =>
                postToBridge({
                  source: 'morph-content-script',
                  type: 'START_INLINE_EDIT',
                  vreId: contextMenu.node.vreId,
                  mode: 'cursor',
                })
              }
              onSelectParent={() => {
                const h = contextMenu.node.hierarchy;
                if (h.length > 1) {
                  postToBridge({
                    source: 'morph-content-script',
                    type: 'SELECT_BY_VRE_ID',
                    vreId: h[h.length - 2].vreId,
                  });
                }
              }}
              onOpenMotion={() => setShowTimeline(true)}
              onDuplicate={() => handleDuplicate(contextMenu.node)}
              onStealVibe={() => handleStealVibe(contextMenu.node)}
              onApplyVibe={handleApplyVibe}
              onFocusComment={() => {
                setOpenCommentTrigger((c) => c + 1);
              }}
              onCopyTailwindDeltas={handleCopyTailwind}
              onCopyComputedTailwind={() => handleCopyComputedTailwind(contextMenu.node)}
              onCopyDesignPrompt={() => handleCopyDesignPrompt(contextMenu.node)}
              onCopySelector={() => handleCopySelector(contextMenu.node)}
              onCopyComponentInfo={() => handleCopyComponentInfo(contextMenu.node)}
              onResetElement={handleResetSelected}
              onDeleteElement={handleDeleteSelected}
              onClose={() => setContextMenu(null)}
            />
          )}

          {toast && (
            <div className="pointer-events-none fixed bottom-16 left-1/2 z-[2147483647] -translate-x-1/2 rounded-full border border-surface-border bg-surface px-3 py-1 text-[11px] font-medium text-ink shadow-xl backdrop-blur-md">
              {toast}
            </div>
          )}
        </>
      )}
    </div>
  );
};

function mountShadowEditor(): void {
  if (document.getElementById(HOST_ID)) return;
  const rootTarget = document.documentElement || document.body;
  if (!rootTarget) return;

  const host = document.createElement('div');
  host.id = HOST_ID;
  host.style.position = 'fixed';
  host.style.inset = '0';
  host.style.zIndex = '2147483647';
  host.style.pointerEvents = 'none';
  rootTarget.appendChild(host);

  const shadowRoot = host.attachShadow({ mode: 'open' });
  const styleEl = document.createElement('style');
  styleEl.textContent = shadowCss;
  shadowRoot.appendChild(styleEl);

  const mountPoint = document.createElement('div');
  shadowRoot.appendChild(mountPoint);

  createRoot(mountPoint).render(
    <StudioErrorBoundary>
      <EditorApp />
    </StudioErrorBoundary>
  );

  // Guard against React/Next.js hydration or SPA frameworks removing #visual-react-editor-root
  const guardObserver = new MutationObserver(() => {
    const target = document.documentElement || document.body;
    if (target && !document.getElementById(HOST_ID)) {
      target.appendChild(host);
    }
  });
  guardObserver.observe(rootTarget, { childList: true });
}

mountShadowEditor();
