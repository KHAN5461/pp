import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, Loader2 } from 'lucide-react';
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
  LayoutReorder,
  LeftDrawerSlot,
  OverflowCulprit,
  PageSkeleton,
  PageToContentMessage,
  PseudoStateMode,
  QuickActionKind,
  RightDrawerSlot,
  RuntimeErrorEntry,
  StructuralIntentType,
  StudioMode,
  ToastInput,
  ZIndexBadge,
} from '../../types/editor';
import { Z_LAYERS } from '../zLayers';
import { computeStyleDeltas } from '../../core/tokens/tailwindMapper';
import { createStructuralIntent, extractCopyableStyles } from '../../core/dom/canvasMath';
import {
  buildTrainedAiInstruction,
  loadTasteProfile,
  saveTasteProfile,
  type AiTasteProfile,
} from '../../core/audit/antiSlop';
import {
  buildOverrideRulesFromSessions,
  convertOverridesToEditSessions,
  reconcileSessionsWithOverrides,
  resetSessionProperty,
  scanLayoutDebugFallback,
  upsertSessionStyle,
  type LiveOverrideRule,
} from '../../core/export/studioBridge';
import type { SafeViewportBounds, SimpleRect } from '../../core/dom/geometry';
import {
  computeViewportSafeArea,
  getStickyHeaderBottom,
} from '../../core/dom/floatingLayout';
import {
  consolidateInstancePatch,
  discoverDomComponentInstances,
} from '../../core/dom/instanceSync';
import {
  buildMatchStylesPlan,
  computeEqualizedGap,
  toggleMultiSelectId,
} from '../../core/dom/multiSelect';
import { computePreExportGuardrails } from '../../core/export/preExportGuardrails';
import { buildReviewSnapshotHtml } from '../../core/export/reviewSnapshot';
import {
  setGlobalActivePopover,
  setGlobalInteractionMode,
  setGlobalSafeArea,
  useCanvasUiState,
  type DockMode,
  type DockSlotId,
  type DockSubToolId,
} from '../hooks/useCanvasUiState';
import { isEventTyping } from '../hooks/useShortcuts';
import {
  buildIdeOpenUrl,
  formatIdeLabel,
  type IdeProtocol,
} from '../../utils/ideLinks';
import { classifyElementKind } from '../../utils/quickStyle';
import { safeQuerySelector, safeQueryVreElement } from '../../core/dom/domHelpers';
import { useStudioHistory } from '../hooks/useStudioHistory';
import { useStudioState } from '../hooks/useStudioState';
import { useStudioDrawers } from '../hooks/useStudioDrawers';
import { useIdeBridgeActions } from '../hooks/useIdeBridgeActions';
import { useParallelAgentQueue } from '../hooks/useParallelAgentQueue';
import { checkNodeStaleness } from '../hooks/useStudioSelection';
import { isExtensionContextValid } from '../../utils/morphErrors';
import { useResponsiveAudit } from '../hooks/useResponsiveAudit';
import { useSessionRecovery } from '../hooks/useSessionRecovery';
import { useCanvasShortcuts } from '../hooks/useCanvasShortcuts';
import { useCompanionDirector } from '../hooks/useCompanionDirector';
import { useAgentChoreographer } from '../hooks/useAgentChoreographer';
import { formatMicroDeltaBadge } from '../../utils/agentChoreographer';
import {
  formatDirectPromptScopeBadge,
  type DirectPromptState,
} from '../../utils/directPrompt';
import { useExportQueue } from '../hooks/useExportQueue';
import { useTreeNavigation } from '../hooks/useTreeNavigation';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import { SessionProvider } from '../../state/SessionStore';
import { SurfaceProvider, useSurface } from '../../state/SurfaceStore';
import { SelectionProvider, useSelection } from '../../state/SelectionStore';
import {
  captureCleanElementSnapshot,
  captureHudFreeTab,
  captureViewportThumbnail,
} from '../utils/snapshot';
import { CanvasOverlay } from './CanvasOverlay';
import { InspectorDock } from './InspectorDock';
import { LayersDrawer, type LayerNodeEntry } from './LayersDrawer';
import { CanvasContextMenu } from './CanvasContextMenu';
import {
  extractStyleClipboard,
  loadStyleClipboard,
  saveStyleClipboard,
  styleClipboardToPatch,
} from '../../core/dom/styleClipboard';
import { extractSectionDna, saveSectionDna } from '../../core/dom/sectionDna';
import { CommandPalette } from './CommandPalette';
import { EdgeLauncher } from './EdgeLauncher';
import {
  AgentCanvasWidgets,
  type AiTouchedCssDelta,
  type AiTouchedElementItem,
  type MicroDeltaBadge,
} from './AgentCanvasWidgets';
import {
  StitchCompanion,
  type CompanionSubmission,
  type CompanionTurnPayload,
} from './StitchCompanion';
import { toAcceptedCodePlan } from './companion/ApprovalDeck';
import { DesignDiffOverlay, type DesignDiffState } from './DesignDiffOverlay';
import { useHmrVerifier } from '../hooks/useHmrVerifier';
import { StitchToolRail } from './StitchToolRail';
import { resolveDockShortcut, type AiSkillsFlyoutItem } from './dockConfig';
import { SketchOverlay, type SketchToolKind } from './SketchOverlay';
import { PromptCommentPinsOverlay } from './PromptCommentPinsOverlay';
import type { SmartExportActionId } from './SmartExportSplitButton';
import {
  addGlobalPromptComment,
  getCanvasUiStateSnapshot,
  setGlobalActiveTool,
  setGlobalDrawSubTool,
} from '../hooks/useCanvasUiState';
import { FirstLaunchHint } from './FirstLaunchHint';
import { ShortcutsModal } from './ShortcutsModal';
import { SelectionMiniToolbar } from './SelectionMiniToolbar';
import { SplitResponsivePreview } from './SplitResponsivePreview';
import { VariantStripOverlay } from './VariantStripOverlay';
import {
  applyVariantStylesToElement,
  captureBaselineStyles,
  discardVariantExploration,
  getActiveVariant,
  keepWinningVariant,
  startVariantExploration,
  switchVariantDirection,
  type VariantExplorationState,
  type VariantIndex,
} from '../../core/ai/variantExplorer';
import { SurfaceErrorBoundary } from './ui/SurfaceErrorBoundary';
import { compileAgentJson } from '../../core/export/jsonCompiler';
import {
  buildAgentPrompt,
  detectFramework,
} from '../../core/export/promptBuilder';
import { copyToClipboardSafe } from '../../utils/download';
import {
  ADAPTIVE_TIP_COPY,
  isInteractiveMenuTrigger,
  loadChecklistState,
  loadSeenTips,
  markTipSeen,
  saveChecklistState,
  type AdaptiveTipId,
  type FirstRunChecklistKey,
  type FirstRunChecklistState,
  type ShortcutActionKey,
} from '../../utils/discoveryState';
import { formatShortcut } from '../../utils/shortcuts';
import {
  DEFAULT_AI_MODELS,
  DEFAULT_CUSTOM_AI_BASE_URL,
  buildMcpEndpoints,
  type FloatingBounds,
  type MorphAiAutonomyMode,
  type MorphAiProvider,
  type MorphPanelWindowMode,
} from '../../utils/settingsStore';
import {
  buildLocalStyleVariants,
  parseDesignIntentToCss,
  type CopyRewriteCandidate,
  type StyleVariantCandidate,
} from '../../core/ai/aiIntentParser';
import {
  buildCompanionFollowUpChips,
  buildWholeSiteAgentTrace,
} from '../../utils/companionMentions';
import {
  extractDesignMdFromScreenshot,
  generateByokCritiqueFixes,
  generateCopyRewrites,
  generateLiveStyleVariants,
  generateWholeSiteReview,
  regenerateBlueprintCard,
  resolveGeminiModelForTier,
  streamGeminiText,
  type GeminiModelTier,
} from '../../core/ai/aiClient';
import type { AiResultSource } from '../../core/ai/providers';
import {
  parseDesignMdTokens,
  type ParsedDesignMdTokens,
} from '../../core/tokens/designMdParser';
import {
  buildWholeSiteBrief,
  type SiteSectionItem,
  type WholeSiteBrief,
} from '../../core/audit/siteIntelligence';
import { runUniversalVisualScan } from '../../core/dom/domScanner';
import type {
  LiveDesignPatch,
  SiteDesignDirectorPlan,
  StructuralRedesignCard,
  VisualScanSnapshot,
} from '../../types/editor';
import {
  buildCompactDesignContext,
  detectBatchScopeIntent,
  findMatchingSiblings,
} from '../../core/ai/aiDesignContext';
import {
  formatActiveSkillsPrompt,
  getActiveSkills,
  loadSkillsState,
  parseMorphSkillMarkdown,
  saveSkillsState,
  upsertCustomSkill,
} from '../../core/ai/skillsStore';
import {
  SECTION_DNA_UPDATED_EVENT,
  buildSectionDnaOps,
  loadSectionDna,
  type SectionDnaBlueprint,
} from '../../core/dom/sectionDna';
import { buildMobileReflowPlan } from '../../core/audit/responsiveAudit';
import { isTopLevelLandmark } from '../../core/dom/canvasChrome';
import { LandmarkQuickSwapBar } from './LandmarkQuickSwapBar';
import { SectionMiniMapRail } from './SectionMiniMapRail';
import { SpecXRayOverlay } from './SpecXRayOverlay';
import { autoHealCssOverrides } from '../../core/ai/aiAutoHeal';
import {
  measureDirectorPatchBaseline,
  verifyAppliedLivePatch,
  type DirectorPatchBaseline,
} from '../../core/audit/directorVerify';
import {
  describeRejectedStylePattern,
  formatTastePrompt,
  loadTasteProfile as loadPassiveTasteProfile,
  recordTasteSignal,
} from '../../utils/tasteMemory';
import {
  runCompanionCritiqueOnDom,
  type CompanionFixItem,
} from '../../utils/companionCritique';

const ExportModal = React.lazy(() =>
  import('./ExportModal').then((m) => ({ default: m.ExportModal }))
);

interface StudioWorkspaceProps {
  active: boolean;
  theme: 'dark' | 'light';
  bridgeConnected: boolean;
  designTokens: DesignToken[];
  onRepoDesignTokens?: (tokens: DesignToken[]) => void;
  importedDesignMd?: string | null;
  onImportDesignMd?: (payload: {
    fileName: string;
    rawMarkdown: string;
    parsed: ParsedDesignMdTokens;
  }) => void;
  initialNode: FiberNodeInfo | null;
  initialOverrideRules: LiveOverrideRule[];
  externalOverrideRev?: number;
  sharedCanUndo?: boolean;
  sharedCanRedo?: boolean;
  sharedPastLen?: number;
  viewportMode: 'full' | 'tablet' | 'mobile';
  initialMode?: StudioMode;
  openExportTrigger?: number;
  openReviewTrigger?: number;
  wholeSiteReviewTrigger?: { id: number; sectionScope?: SiteSectionItem | null } | null;
  latestSnapshot?: VisualScanSnapshot | null;
  latestScanScore?: number | null;
  onRequestFreshSnapshot?: () => VisualScanSnapshot;
  inspectElementFallback: (el: HTMLElement) => FiberNodeInfo;
  postToBridge: (msg: ContentToPageMessage) => void;
  onSyncOverrideRules: (rules: LiveOverrideRule[], meta?: { transient?: boolean }) => void;
  onUndoOverride?: () => boolean;
  onRedoOverride?: () => boolean;
  onPushUndoSnapshot?: () => void;
  onSetViewportMode: (mode: 'full' | 'tablet' | 'mobile') => void;
  onToggleTheme: () => void;
  onCopyText: (text: string, label: string) => void;
  onSwitchToLens: () => void;
  rightDrawer?: RightDrawerSlot;
  onChangeRightDrawer?: (slot: RightDrawerSlot) => void;
  leftDrawer?: LeftDrawerSlot;
  onChangeLeftDrawer?: (slot: LeftDrawerSlot) => void;
  mcpEnabled?: boolean;
  mcpPort?: number;
  mcpToken?: string;
  aiProvider?: MorphAiProvider;
  aiApiKey?: string;
  aiModel?: string;
  aiBaseUrl?: string;
  autoStageSafeFixes?: boolean;
  aiAutonomyMode?: MorphAiAutonomyMode;
  onChangeAiAutonomyMode?: (mode: MorphAiAutonomyMode) => void;
  panelWindowMode?: MorphPanelWindowMode;
  floatingBounds?: FloatingBounds;
  hasSeenOnboarding?: boolean;
  onToggleWindowMode?: () => void;
  onSaveFloatingBounds?: (bounds: FloatingBounds) => void;
  onDismissOnboarding?: () => void;
  onOpenSystemTab?: (action: QuickActionKind) => void;
  ideProtocol?: IdeProtocol;
  repoPath?: string;
  peekMode?: boolean;
  overridePeek?: boolean;
  onPeekChange?: (peeking: boolean) => void;
  onOverridePeekChange?: (peeking: boolean) => void;
  onCloseWorkspace: () => void;
  onActiveEditCountChange?: (count: number) => void;
  onToast: (msg: ToastInput) => void;
}

const StudioWorkspaceInner: React.FC<StudioWorkspaceProps> = ({
  active,
  theme,
  bridgeConnected,
  designTokens,
  onRepoDesignTokens,
  importedDesignMd = null,
  onImportDesignMd,
  initialNode,
  initialOverrideRules,
  externalOverrideRev = 0,
  sharedCanUndo,
  sharedCanRedo,
  sharedPastLen = 0,
  viewportMode,
  initialMode = 'design',
  openExportTrigger = 0,
  openReviewTrigger = 0,
  wholeSiteReviewTrigger = null,
  latestSnapshot = null,
  latestScanScore = null,
  onRequestFreshSnapshot,
  inspectElementFallback,
  postToBridge,
  onSyncOverrideRules,
  onUndoOverride,
  onRedoOverride,
  onPushUndoSnapshot,
  onSetViewportMode,
  onToggleTheme,
  onCopyText,
  onSwitchToLens,
  rightDrawer = 'none',
  onChangeRightDrawer,
  leftDrawer = 'none',
  onChangeLeftDrawer,
  mcpEnabled = false,
  mcpPort = 4567,
  mcpToken = '',
  aiProvider = 'none',
  aiApiKey = '',
  aiModel = DEFAULT_AI_MODELS.gemini,
  aiBaseUrl = DEFAULT_CUSTOM_AI_BASE_URL,
  autoStageSafeFixes = false,
  aiAutonomyMode = 'autopilot',
  onChangeAiAutonomyMode,
  panelWindowMode = 'side',
  floatingBounds,
  hasSeenOnboarding: _hasSeenOnboarding = true,
  onToggleWindowMode,
  onSaveFloatingBounds,
  onDismissOnboarding,
  onOpenSystemTab,
  ideProtocol = 'cursor',
  repoPath = '',
  peekMode = false,
  overridePeek = false,
  onPeekChange,
  onOverridePeekChange,
  onCloseWorkspace,
  onActiveEditCountChange,
  onToast,
}) => {
  const [studioMode, setStudioMode] = useState<StudioMode>(initialMode);
  const [minimized, setMinimized] = useState(false);
  const [dockSide, setDockSide] = useState<'left' | 'center' | 'right'>('right');
  const edgeSide: 'left' | 'right' = dockSide === 'left' ? 'left' : 'right';
  const compactMode = false;
  const pushCanvas = false;
  const [snapToScale, setSnapToScale] = useState(true);
  const [activeTool, setActiveTool] = useState<'select' | 'move' | 'text' | 'comment'>('select');
  const [wireframe, setWireframe] = useState(false);
  const [freezeAnimations] = useState(true);

  // Calm Live Canvas: freeze distracting host animations/transitions while Studio is active
  // Holding Space (peekMode) temporarily unfreezes them so the user can interact naturally
  useEffect(() => {
    const STYLE_ID = 'morph-freeze-noise-style';
    const shouldFreeze = active && freezeAnimations && !peekMode;
    const existing = document.getElementById(STYLE_ID) as HTMLStyleElement | null;
    if (!shouldFreeze) {
      existing?.remove();
      return;
    }
    const el = existing || document.createElement('style');
    el.id = STYLE_ID;
    el.textContent = `
*:not(#visual-react-editor-root):not(#visual-react-editor-root *),
*:not(#visual-react-editor-root):not(#visual-react-editor-root *)::before,
*:not(#visual-react-editor-root):not(#visual-react-editor-root *)::after {
  animation-play-state: paused !important;
  transition-duration: 0.001ms !important;
  scroll-behavior: auto !important;
}`;
    if (!existing) document.head.appendChild(el);
    return () => {
      document.getElementById(STYLE_ID)?.remove();
    };
  }, [active, freezeAnimations, peekMode]);
  const {
    state: studioUiState,
    setInteractionMode,
    toggleInteractionMode,
    setBridgeStatus,
    setStaleNodeReason,
    setContextInvalidated,
    setCrossOriginIframeNotice,
  } = useStudioState({
    initialLeftDrawer: leftDrawer,
    initialRightDrawer: rightDrawer,
    initialViewportMode: viewportMode,
    initialCompactMode: compactMode,
    initialDockSide: dockSide === 'center' ? 'right' : dockSide,
  });
  const interactionMode = studioUiState.interactionMode;
  const bridgeStatus = studioUiState.bridgeStatus;
  const staleNodeReason = studioUiState.staleNodeReason;
  const contextInvalidated = studioUiState.contextInvalidated;
  const crossOriginIframeNotice = studioUiState.crossOriginIframeNotice;
  const [sectionDna, setSectionDna] = useState<SectionDnaBlueprint | null>(() => loadSectionDna());
  const [specModeOpen, setSpecModeOpen] = useState(false);
  const [isInlineEditing, setIsInlineEditing] = useState(false);
  const [splitPreview390, setSplitPreview390] = useState(false);
  const [variantState, setVariantState] = useState<VariantExplorationState | null>(null);
  const [viewportMetrics, setViewportMetrics] = useState(() => {
    const w = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const h = typeof window !== 'undefined' ? window.innerHeight : 800;
    return { vw: w, vh: h, stickyHeaderBottom: getStickyHeaderBottom(h, 12) };
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const refresh = () => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      setViewportMetrics((prev) => {
        const sticky = getStickyHeaderBottom(h, 12);
        if (prev.vw === w && prev.vh === h && prev.stickyHeaderBottom === sticky) return prev;
        return { vw: w, vh: h, stickyHeaderBottom: sticky };
      });
    };
    window.addEventListener('resize', refresh, { passive: true });
    return () => window.removeEventListener('resize', refresh);
  }, []);

  useEffect(() => {
    if (!isInlineEditing) return;
    const onFocusOut = () => {
      window.setTimeout(() => {
        const activeEl = document.activeElement;
        if (!(activeEl instanceof HTMLElement) || !activeEl.isContentEditable) {
          setIsInlineEditing(false);
        }
      }, 0);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsInlineEditing(false);
      }
    };
    document.addEventListener('focusout', onFocusOut, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      document.removeEventListener('focusout', onFocusOut, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [isInlineEditing]);
  useEffect(() => {
    const syncDna = () => setSectionDna(loadSectionDna());
    const onSpecKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
      if (e.key.toLowerCase() !== 'd') return;
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) return;
      setSpecModeOpen((prev) => !prev);
    };
    window.addEventListener(SECTION_DNA_UPDATED_EVENT, syncDna);
    window.addEventListener('keydown', onSpecKey);
    return () => {
      window.removeEventListener(SECTION_DNA_UPDATED_EVENT, syncDna);
      window.removeEventListener('keydown', onSpecKey);
    };
  }, []);

  const {
    showExport,
    setShowExport,
    exportInitialMode,
    setExportInitialMode,
    showCommandPalette,
    setShowCommandPalette,
    showShortcutSheet,
    setShowShortcutSheet,
    closeToolbarPopoverTrigger,
    contextMenu,
    setContextMenu,
    closeOtherFloatingSurfaces: closeBaseFloatingSurfaces,
  } = useStudioDrawers();

  const [instanceRects, setInstanceRects] = useState<
    Array<{ vreId?: string; top: number; left: number; width: number; height: number }>
  >([]);
  const [highlightInstances, setHighlightInstances] = useState(false);
  const [selectedToolbarBounds, setSelectedToolbarBounds] = useState<SimpleRect | null>(null);

  const [designDiff, setDesignDiff] = useState<DesignDiffState | null>(null);
  const [externalDraftTrigger, setExternalDraftTrigger] = useState<{
    id: number;
    text: string;
    autoSubmit?: boolean;
  } | null>(null);
  const externalDraftSeqRef = useRef(0);
  const [seenTips, setSeenTips] = useState<AdaptiveTipId[]>(() => loadSeenTips());
  const seenTipsRef = useRef(seenTips);
  seenTipsRef.current = seenTips;
  const firstEditReassuranceSentRef = useRef(false);
  const stepBeforeCssRef = useRef<Record<string, Record<string, string>>>({});
  const [checklist, setChecklist] = useState<FirstRunChecklistState>(() => loadChecklistState());

  const [directPromptNode, setDirectPromptNode] = useState<FiberNodeInfo | null>(null);
  const [directPromptState, setDirectPromptState] = useState<DirectPromptState>({
    phase: 'idle',
    appliedCount: 0,
    errorMessage: null,
  });
  const directPromptAbortRef = useRef<AbortController | null>(null);
  const directPromptAltTargetRef = useRef<string | null>(null);
  const keepDirectPromptOnNextUndoRef = useRef(false);
  const [inlineStatus, setInlineStatus] = useState<{
    phase: 'working' | 'applied';
    text: string;
  } | null>(null);
  const [mutatedGlowVreId, setMutatedGlowVreId] = useState<string | null>(null);
  const inlineStatusTimerRef = useRef<number | null>(null);

  const flashAppliedStatus = useCallback((text: string, glowVreId?: string) => {
    if (inlineStatusTimerRef.current !== null) {
      window.clearTimeout(inlineStatusTimerRef.current);
      inlineStatusTimerRef.current = null;
    }
    setInlineStatus({ phase: 'applied', text });
    if (glowVreId) {
      setMutatedGlowVreId(glowVreId);
    }
    inlineStatusTimerRef.current = window.setTimeout(() => {
      inlineStatusTimerRef.current = null;
      setInlineStatus(null);
      setMutatedGlowVreId(null);
    }, 2000);
  }, []);

  useEffect(() => {
    return () => {
      if (inlineStatusTimerRef.current !== null) {
        window.clearTimeout(inlineStatusTimerRef.current);
        inlineStatusTimerRef.current = null;
      }
    };
  }, []);

  const closeDirectPrompt = useCallback(() => {
    directPromptAbortRef.current?.abort();
    directPromptAbortRef.current = null;
    directPromptAltTargetRef.current = null;
    setDirectPromptNode(null);
    setDirectPromptState({ phase: 'idle', appliedCount: 0, errorMessage: null });
  }, []);

  const closeOtherFloatingSurfaces = useCallback(
    (keep: 'context' | 'palette' | 'shortcuts' | 'export' | 'toolbar' | 'directPrompt' | 'none') => {
      closeBaseFloatingSurfaces(keep);
      if (keep === 'context') {
        setGlobalActivePopover('context-menu');
      } else if (keep !== 'toolbar') {
        setGlobalActivePopover('none');
      }
      if (keep !== 'directPrompt') {
        closeDirectPrompt();
      }
      if (keep === 'export' && leftDrawer === 'companion') {
        onChangeLeftDrawer?.('none');
      }
    },
    [closeBaseFloatingSurfaces, closeDirectPrompt, leftDrawer, onChangeLeftDrawer]
  );

  useEffect(() => {
    if (showExport && leftDrawer === 'companion') {
      onChangeLeftDrawer?.('none');
    }
  }, [leftDrawer, onChangeLeftDrawer, showExport]);

  const retireTip = useCallback((tipId: AdaptiveTipId) => {
    setSeenTips((prev) => (prev.includes(tipId) ? prev : markTipSeen(prev, tipId)));
  }, []);

  const markChecklistStep = useCallback((key: FirstRunChecklistKey) => {
    setChecklist((prev) => {
      if (prev[key] || prev.dismissed) return prev;
      return saveChecklistState({ ...prev, [key]: true });
    });
  }, []);

  const dismissChecklist = useCallback(() => {
    setChecklist((prev) => {
      if (prev.dismissed) return prev;
      return saveChecklistState({ ...prev, dismissed: true });
    });
    onDismissOnboarding?.();
  }, [onDismissOnboarding]);

  useEffect(() => {
    if (!active) return;
    const onAltDown = (e: KeyboardEvent) => {
      if (e.key === 'Alt' && !e.repeat) {
        retireTip('tree-nav');
        markChecklistStep('measuredOrMoved');
      }
    };
    window.addEventListener('keydown', onAltDown, true);
    return () => window.removeEventListener('keydown', onAltDown, true);
  }, [active, markChecklistStep, retireTip]);
  const [lockedNodes, setLockedNodes] = useState<LayerNodeEntry[]>([]);
  const [hiddenNodes, setHiddenNodes] = useState<LayerNodeEntry[]>([]);
  const [openCommentTrigger, setOpenCommentTrigger] = useState(0);
  const [closeCommentTrigger, setCloseCommentTrigger] = useState(0);
  const [commentPopoverOpen, setCommentPopoverOpen] = useState(false);
  const inspectorPinned = false;
  const showLayers = leftDrawer === 'layers';
  const partnerOpen = leftDrawer === 'companion';
  const openCompanionFocus = useCallback(() => {
    setGlobalActivePopover('none');
    closeBaseFloatingSurfaces('none');
    if (rightDrawer === 'inspector' && !inspectorPinned) {
      onChangeRightDrawer?.('none');
    }
    onChangeLeftDrawer?.('companion');
  }, [closeBaseFloatingSurfaces, inspectorPinned, onChangeLeftDrawer, onChangeRightDrawer, rightDrawer]);

  const handleReviewPageWithAi = useCallback(() => {
    openCompanionFocus();
    externalDraftSeqRef.current += 1;
    setExternalDraftTrigger({
      id: externalDraftSeqRef.current,
      text: '@review',
      autoSubmit: true,
    });
  }, [openCompanionFocus]);

  const [localAiApiKey, setLocalAiApiKey] = useState(aiApiKey);
  useEffect(() => {
    setLocalAiApiKey(aiApiKey);
  }, [aiApiKey]);
  const effectiveAiApiKey = localAiApiKey || aiApiKey;

  // Dev & Annotate diagnostics
  const zIndexMap = false;
  const overflowAudit = false;
  const renderFlash = false;
  const [zIndices, setZIndices] = useState<ZIndexBadge[]>([]);
  const [overflows, setOverflows] = useState<OverflowCulprit[]>([]);
  const [runtimeErrors, setRuntimeErrors] = useState<RuntimeErrorEntry[]>([]);

  // Selection & hover
  const [hoveredNode, setHoveredNode] = useState<FiberNodeInfo | null>(null);
  const [selectedNode, setSelectedNode] = useState<FiberNodeInfo | null>(initialNode);
  const [pseudoState, setPseudoState] = useState<PseudoStateMode>('default');
  const pseudoStateRef = useRef<PseudoStateMode>('default');
  pseudoStateRef.current = pseudoState;

  useEffect(() => {
    setPseudoState('default');
  }, [selectedNode?.vreId]);
  const [isManipulating, setIsManipulating] = useState(false);
  const manipulatingTimerRef = useRef<number | null>(null);
  const pulseManipulating = useCallback((ms = 150) => {
    setIsManipulating(true);
    if (manipulatingTimerRef.current !== null) {
      window.clearTimeout(manipulatingTimerRef.current);
    }
    manipulatingTimerRef.current = window.setTimeout(() => {
      manipulatingTimerRef.current = null;
      setIsManipulating(false);
    }, ms);
  }, []);
  useEffect(
    () => () => {
      if (manipulatingTimerRef.current !== null) {
        window.clearTimeout(manipulatingTimerRef.current);
      }
    },
    []
  );
  const [copiedStyle, setCopiedStyle] = useState<Record<string, string> | null>(null);
  const [copiedStyleSource, setCopiedStyleSource] = useState<string | null>(null);
  const [multiSelectedVreIds, setMultiSelectedVreIds] = useState<string[]>([]);
  const [editScope, setEditScope] = useState<'instance' | 'all-instances'>('instance');

  const [pageSkeleton, setPageSkeleton] = useState<PageSkeleton | null>(null);
  const [tasteProfile, setTasteProfile] = useState<AiTasteProfile>(() =>
    loadTasteProfile(typeof window !== 'undefined' ? window.location.origin : undefined)
  );

  const handleChangeTaste = useCallback((next: AiTasteProfile) => {
    setTasteProfile(next);
    saveTasteProfile(next, typeof window !== 'undefined' ? window.location.origin : undefined);
  }, []);

  const { openDrawer: syncSurfaceDrawer, setInspectorPinned: syncSurfacePinned, setTheme: syncSurfaceTheme, setViewportMode: syncSurfaceViewport, setCleanPeek: syncCleanPeek } = useSurface();
  const { setTool: syncSelectionTool, setHoveredNode: syncHoveredNode, setSelectedNode: syncSelectedNode, setPseudoState: syncPseudoState } = useSelection();

  useEffect(() => {
    if (!active) return;
    if (initialNode) {
      setSelectedNode(initialNode);
    }
  }, [active, initialNode]);

  const selectedElRef = useRef<HTMLElement | null>(null);
  const inlineEditElRef = useRef<HTMLElement | null>(null);

  // Clear stale selection overlay when host route/environment changes OR selected DOM node unmounts
  useEffect(() => {
    const clearStale = () => {
      selectedElRef.current = null;
      setSelectedNode(null);
      setContextMenu(null);
      setMultiSelectedVreIds([]);
    };
    window.addEventListener('hashchange', clearStale);
    window.addEventListener('popstate', clearStale);
    const mo = new MutationObserver((mutations) => {
      const hasPageMutation = mutations.some((m) => {
        const target = m.target instanceof Element ? m.target : m.target.parentElement;
        return !target?.closest('[data-morph-ignore="true"], #visual-react-editor-root');
      });
      if (!hasPageMutation) return;
      const cur = selectedNodeRef.current;
      if (!cur) return;
      const el = safeQueryVreElement(cur.vreId);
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

  // Keep selected bounding box & computed spacing/radius synced at 60fps via ResizeObserver + MutationObserver
  useEffect(() => {
    if (!active || !selectedNode?.vreId) {
      selectedElRef.current = null;
      return;
    }
    const vreId = selectedNode.vreId;
    let rafId = 0;

    const resolveSelectedEl = (): HTMLElement | null => {
      const cached = selectedElRef.current;
      if (cached && cached.isConnected && cached.getAttribute('data-vre-id') === vreId) {
        return cached;
      }
      const byVre = safeQueryVreElement(vreId);
      if (byVre) {
        selectedElRef.current = byVre;
        return byVre;
      }
      const sel = selectedNodeRef.current?.fallbackSelector;
      if (sel) {
        const bySel = safeQuerySelector(sel);
        if (bySel) {
          bySel.setAttribute('data-vre-id', vreId);
          selectedElRef.current = bySel;
          return bySel;
        }
      }
      selectedElRef.current = null;
      return null;
    };

    let observedEl: HTMLElement | null = null;
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(schedule) : null;
    const mo =
      typeof MutationObserver !== 'undefined'
        ? new MutationObserver((mutations) => {
            const hasPageChange = mutations.some((m) => {
              const target = m.target instanceof Element ? m.target : m.target.parentElement;
              return !target?.closest('[data-morph-ignore="true"], #visual-react-editor-root');
            });
            if (hasPageChange) schedule();
          })
        : null;

    const bindObservers = (target: HTMLElement | null) => {
      if (observedEl === target) return;
      observedEl?.removeEventListener('transitionend', schedule);
      ro?.disconnect();
      mo?.disconnect();
      observedEl = target;
      if (target) {
        ro?.observe(target);
        if (target.parentElement) ro?.observe(target.parentElement);
        mo?.observe(target, {
          attributes: true,
          attributeFilter: ['style', 'class'],
          characterData: true,
          subtree: true,
        });
        target.addEventListener('transitionend', schedule);
      }
    };

    const remeasure = () => {
      rafId = 0;
      const freshEl = resolveSelectedEl();
      if (!freshEl) return;
      if (freshEl !== observedEl) {
        bindObservers(freshEl);
      }
      const r = freshEl.getBoundingClientRect();
      const cs = window.getComputedStyle(freshEl);
      const nextPad = {
        top: cs.paddingTop,
        right: cs.paddingRight,
        bottom: cs.paddingBottom,
        left: cs.paddingLeft,
      };
      const nextMar = {
        top: cs.marginTop,
        right: cs.marginRight,
        bottom: cs.marginBottom,
        left: cs.marginLeft,
      };
      const nextRadius = cs.borderRadius;
      const nextGap = cs.gap;

      setSelectedNode((prev) => {
        if (!prev || prev.vreId !== vreId) return prev;
        const old = prev.computedBox;
        const rectSame =
          Math.abs(old.rect.top - r.top) < 0.5 &&
          Math.abs(old.rect.left - r.left) < 0.5 &&
          Math.abs(old.rect.width - r.width) < 0.5 &&
          Math.abs(old.rect.height - r.height) < 0.5;
        const padSame =
          old.padding.top === nextPad.top &&
          old.padding.right === nextPad.right &&
          old.padding.bottom === nextPad.bottom &&
          old.padding.left === nextPad.left;
        const marSame =
          old.margin.top === nextMar.top &&
          old.margin.right === nextMar.right &&
          old.margin.bottom === nextMar.bottom &&
          old.margin.left === nextMar.left;
        const radiusSame = old.borderRadius === nextRadius;
        const gapSame = old.gap === nextGap;
        if (rectSame && padSame && marSame && radiusSame && gapSame) {
          return prev;
        }
        return {
          ...prev,
          computedBox: {
            ...old,
            rect: {
              top: r.top,
              left: r.left,
              width: r.width,
              height: r.height,
              right: r.right,
              bottom: r.bottom,
            },
            padding: nextPad,
            margin: nextMar,
            borderRadius: nextRadius,
            gap: nextGap,
          },
        };
      });
    };

    function schedule() {
      if (!rafId) rafId = window.requestAnimationFrame(remeasure);
    }

    bindObservers(resolveSelectedEl());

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
      ro?.disconnect();
      mo?.disconnect();
      observedEl?.removeEventListener('transitionend', schedule);
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [active, selectedNode?.vreId, viewportMode]);

  // Agent collaboration overlays & bidirectional MCP WebSocket channel
  const [agentStatus, setAgentStatus] = useState<AgentStatusState | null>(null);
  const [agentQuestion, setAgentQuestion] = useState<AgentQuestionState | null>(null);
  const [agentVariants, setAgentVariants] = useState<AgentVariantProposal | null>(null);
  const openDirectPrompt = useCallback(
    (node: FiberNodeInfo, viaAltClick = false) => {
      directPromptAbortRef.current?.abort();
      directPromptAbortRef.current = null;
      directPromptAltTargetRef.current = viaAltClick ? node.vreId : null;
      setDirectPromptState({ phase: 'idle', appliedCount: 0, errorMessage: null });
      closeOtherFloatingSurfaces('directPrompt');
      setSelectedNode(node);
      setDirectPromptNode(node);
    },
    [closeOtherFloatingSurfaces]
  );

  // Auto-dismiss inline AI pill when selection changes (except explicit Alt+Click retargeting)
  useEffect(() => {
    if (!directPromptNode) return;
    if (selectedNode?.vreId === directPromptNode.vreId) {
      if (directPromptAltTargetRef.current === directPromptNode.vreId) {
        directPromptAltTargetRef.current = null;
      }
      return;
    }
    if (directPromptAltTargetRef.current === directPromptNode.vreId) {
      return;
    }
    closeDirectPrompt();
  }, [closeDirectPrompt, directPromptNode, selectedNode?.vreId]);

  // Auto-dismiss inline AI pill in Action Mode or when minimized
  useEffect(() => {
    if (!directPromptNode) return;
    if (interactionMode === 'action' || minimized) {
      closeDirectPrompt();
    }
  }, [closeDirectPrompt, directPromptNode, interactionMode, minimized]);

  // Auto-dismiss inline AI pill when target DOM element unmounts
  useEffect(() => {
    if (!directPromptNode) return;
    const targetVreId = directPromptNode.vreId;
    const checkConnected = () => {
      const el = safeQueryVreElement(targetVreId);
      if (!el || !el.isConnected) {
        closeDirectPrompt();
      }
    };
    checkConnected();
    const timer = window.setInterval(checkConnected, 500);
    return () => window.clearInterval(timer);
  }, [closeDirectPrompt, directPromptNode]);

  const [microDeltaBadges, setMicroDeltaBadges] = useState<MicroDeltaBadge[]>([]);
  const [aiTouchedMap, setAiTouchedMap] = useState<Record<string, AiTouchedElementItem>>({});
  const lastAiAppliedStylesRef = useRef<Array<{ vreId: string; label: string; styles: Record<string, string> }>>([]);
  const [generatingVariants, setGeneratingVariants] = useState(false);
  const [activeVariantId, setActiveVariantId] = useState<string | null>(null);
  const [hmrPrompt, setHmrPrompt] = useState(false);
  const previewTextRestoreRef = useRef<{ vreId: string; text: string } | null>(null);
  const { registerExpectation, getStatus: getHmrStatus } = useHmrVerifier((ids) => {
    onToast(`Verified ${ids.length} fix${ids.length === 1 ? '' : 'es'} after HMR`);
  });
  const studioPortRef = useRef<chrome.runtime.Port | null>(null);
  const designTokensRef = useRef(designTokens);
  designTokensRef.current = designTokens;
  const onRepoDesignTokensRef = useRef(onRepoDesignTokens);
  onRepoDesignTokensRef.current = onRepoDesignTokens;
  const runtimeErrorsRef = useRef<RuntimeErrorEntry[]>([]);
  const pageSkeletonRef = useRef<PageSkeleton | null>(null);
  pageSkeletonRef.current = pageSkeleton;

  const {
    edits,
    setEdits,
    canUndo: localCanUndo,
    canRedo: localCanRedo,
    lastUndoLabel,
    lastRedoLabel,
    commitEdits: commitLocalEdits,
    pushGestureSnapshot: pushLocalGestureSnapshot,
    popUndo,
    popRedo,
  } = useStudioHistory();
  const sharedPastLenRef = useRef(sharedPastLen);
  sharedPastLenRef.current = sharedPastLen;
  const [structuralCounts, setStructuralCounts] = useState({ undo: 0, redo: 0 });
  const structuralUndoRef = useRef<
    Array<{
      action: 'ungroup' | 'group' | 'duplicate' | 'landmark-swap' | 'landmark-hide';
      vreId: string;
      overridePastLen: number;
      batchId?: string;
      ops?: Array<
        | { kind: 'hide'; vreId: string; hidden: boolean }
        | { kind: 'layout'; vreId: string; styles: Record<string, string> }
      >;
      fallback?:
        | { kind: 'unwrap-wrapper'; parent: HTMLElement; nextSibling: Node | null; wrapper: HTMLElement; children: Node[] }
        | { kind: 'unwrap-leaf'; target: HTMLElement; originalParent: HTMLElement; originalNextSibling: Node | null }
        | { kind: 'group'; parent: HTMLElement; wrapper: HTMLElement; children: HTMLElement[] }
        | { kind: 'duplicate'; clone: HTMLElement; parent: HTMLElement; nextSibling: Node | null; originalEl: HTMLElement };
    }>
  >([]);
  const structuralRedoRef = useRef<typeof structuralUndoRef.current>([]);
  const textOnlyUndoRef = useRef<number[]>([]);
  const textOnlyRedoRef = useRef<number[]>([]);
  const [textHistoryCounts, setTextHistoryCounts] = useState({ undo: 0, redo: 0 });
  const [showCloseConfirm, setShowCloseConfirm] = useState(false);
  const closeConfirmRef = useRef<HTMLDivElement | null>(null);
  const handleDismissCloseConfirm = useCallback(() => setShowCloseConfirm(false), []);
  useDialogFocusTrap(closeConfirmRef, showCloseConfirm, handleDismissCloseConfirm);
  const [sessionScoreBefore, setSessionScoreBefore] = useState<number | null>(null);
  const verifyStorageKey =
    typeof window !== 'undefined'
      ? `morph_pending_verify_${window.location.origin}`
      : 'morph_pending_verify';

  const {
    streamingPreviewText,
    setStreamingPreviewText,
    directorVerificationNotes,
    setDirectorVerificationNotes,
    stagedReviewFocus,
    setStagedReviewFocus,
    reviewBlinkActive,
    setReviewBlinkActive,
    setHoveredCodePlan,
  } = useCompanionDirector({
    edits,
    onSyncOverrideRules,
  });

  const {
    acceptedCodePlans,
    acceptedCodePlanIds,
    hmrStatuses,
    exportQueueCount,
    exportPulse,
    mcpConnected,
    setMcpConnected,
    handleAcceptCodePlan,
    handleRemoveCodePlan,
    handleExportComplete,
  } = useExportQueue({
    active,
    edits,
    verifyStorageKey,
    onToast,
  });

  useEffect(() => {
    if (!active) return;
    onActiveEditCountChange?.(exportQueueCount);
  }, [active, exportQueueCount, onActiveEditCountChange]);

  useEffect(() => {
    syncSurfaceTheme(theme);
  }, [syncSurfaceTheme, theme]);

  useEffect(() => {
    syncSurfaceViewport(viewportMode);
  }, [syncSurfaceViewport, viewportMode]);

  useEffect(() => {
    syncSurfacePinned(inspectorPinned);
  }, [inspectorPinned, syncSurfacePinned]);

  useEffect(() => {
    syncCleanPeek(Boolean(peekMode));
  }, [peekMode, syncCleanPeek]);

  useEffect(() => {
    syncSurfaceDrawer(
      showExport
        ? 'export'
        : leftDrawer === 'companion'
          ? 'companion'
          : rightDrawer === 'inspector'
            ? 'inspector'
            : 'none'
    );
  }, [leftDrawer, rightDrawer, showExport, syncSurfaceDrawer]);

  useEffect(() => {
    syncSelectionTool(activeTool === 'move' ? 'move' : activeTool === 'comment' ? 'comment' : 'select');
  }, [activeTool, syncSelectionTool]);

  useEffect(() => {
    syncHoveredNode(hoveredNode);
  }, [hoveredNode, syncHoveredNode]);

  useEffect(() => {
    if (rightDrawer === 'system') {
      setHoveredNode(null);
    }
  }, [rightDrawer]);

  useEffect(() => {
    syncSelectedNode(selectedNode);
  }, [selectedNode, syncSelectedNode]);

  useEffect(() => {
    syncPseudoState(pseudoState);
  }, [pseudoState, syncPseudoState]);
  const clearStructuralHistory = useCallback(() => {
    structuralUndoRef.current = [];
    structuralRedoRef.current = [];
    textOnlyUndoRef.current = [];
    textOnlyRedoRef.current = [];
    setStructuralCounts({ undo: 0, redo: 0 });
    setTextHistoryCounts({ undo: 0, redo: 0 });
  }, []);
  const pushStructuralHistory = useCallback(
    (entry: Omit<(typeof structuralUndoRef.current)[number], 'overridePastLen'>) => {
      structuralUndoRef.current.push({ ...entry, overridePastLen: sharedPastLenRef.current });
      structuralRedoRef.current = [];
      setStructuralCounts({ undo: structuralUndoRef.current.length, redo: 0 });
    },
    []
  );
  const pushTextOnlyHistory = useCallback(() => {
    textOnlyUndoRef.current.push(sharedPastLenRef.current);
    textOnlyRedoRef.current = [];
    setTextHistoryCounts({ undo: textOnlyUndoRef.current.length, redo: 0 });
  }, []);
  const restoreChangedTextDeltas = useCallback(
    (prevEdits: EditSession[], nextEdits: EditSession[]) => {
      const prevMap = new Map(prevEdits.map((e) => [e.vreId, e]));
      const nextMap = new Map(nextEdits.map((e) => [e.vreId, e]));
      const allIds = new Set([...prevMap.keys(), ...nextMap.keys()]);
      for (const vreId of allIds) {
        const prevEd = prevMap.get(vreId);
        const nextEd = nextMap.get(vreId);
        const prevText = prevEd?.enabled && prevEd?.textDelta ? prevEd.textDelta.after : null;
        const nextText = nextEd?.enabled && nextEd?.textDelta ? nextEd.textDelta.after : null;
        if (prevText === nextText) continue;
        const targetText = nextText ?? prevEd?.textDelta?.before;
        if (typeof targetText !== 'string') continue;
        if (bridgeConnected) {
          postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId, text: targetText });
        } else {
          const el = safeQueryVreElement(vreId);
          if (el) el.textContent = targetText;
        }
        setSelectedNode((curr) => (curr && curr.vreId === vreId ? { ...curr, textContent: targetText } : curr));
      }
    },
    [bridgeConnected, postToBridge]
  );
  const canUndo = Boolean(
    sharedCanUndo || localCanUndo || structuralCounts.undo > 0 || textHistoryCounts.undo > 0
  );
  const canRedo = Boolean(
    sharedCanRedo || localCanRedo || structuralCounts.redo > 0 || textHistoryCounts.redo > 0
  );
  const handleRequestCloseStudio = useCallback(() => {
    if (editsRef.current.some((e) => e.enabled)) {
      setShowCloseConfirm(true);
      return;
    }
    onCloseWorkspace();
  }, [onCloseWorkspace]);

  runtimeErrorsRef.current = runtimeErrors;

  // Connect bidirectional MCP studio channel only when user opts in (mcpEnabled)
  // Includes exponential-backoff reconnect on port disconnect + focus/online recovery.
  useEffect(() => {
    if (!active || !mcpEnabled || typeof chrome === 'undefined' || !isExtensionContextValid() || typeof chrome.runtime.connect !== 'function') {
      setMcpConnected(false);
      if (!isExtensionContextValid() && typeof chrome !== 'undefined' && Boolean(chrome.runtime)) {
        setContextInvalidated(true);
      }
      return;
    }

    let disposed = false;
    let attempt = 0;
    let reconnectTimer: number | null = null;
    let port: chrome.runtime.Port | null = null;

    const clearReconnectTimer = () => {
      if (reconnectTimer !== null) {
        window.clearTimeout(reconnectTimer);
        reconnectTimer = null;
      }
    };

    const connectStudio = () => {
      if (!port || studioPortRef.current !== port) return;
      const { wsUrl } = buildMcpEndpoints(mcpPort);
      try {
        port.postMessage({
          type: 'WS_CONNECT_STUDIO',
          wsUrl,
          pageKey: `${window.location.origin}${window.location.pathname}`,
          token: mcpToken.trim() || undefined,
        } satisfies ExtensionMessage);
      } catch {
        setBridgeStatus('reconnecting');
      }
    };

    const openPort = () => {
      if (disposed) return;
      if (!isExtensionContextValid()) {
        setContextInvalidated(true);
        setBridgeStatus('disconnected');
        setMcpConnected(false);
        return;
      }
      try {
        port = chrome.runtime.connect({ name: 'morph-studio-channel' });
      } catch {
        setBridgeStatus('reconnecting');
        scheduleReconnect();
        return;
      }
      studioPortRef.current = port;
      connectStudio();

      port.onDisconnect.addListener(() => {
        if (disposed) return;
        studioPortRef.current = null;
        setMcpConnected(false);
        if (!isExtensionContextValid()) {
          setContextInvalidated(true);
          setBridgeStatus('disconnected');
          return;
        }
        setBridgeStatus('reconnecting');
        scheduleReconnect();
      });

      port.onMessage.addListener((msg: ExtensionMessage) => {
        if (msg.type === 'WS_STUDIO_STATUS') {
          setMcpConnected(msg.connected);
          if (msg.connected) {
            attempt = 0;
            setBridgeStatus('connected');
            try {
              const pageKey = window.location.origin + window.location.pathname;
              const pins = editsRef.current.flatMap((ed) =>
                (ed.comments ?? []).map((comment) => ({
                  vreId: ed.vreId,
                  componentName: ed.target.component_name,
                  sourceLocation: ed.target.source_file
                    ? {
                        fileName: ed.target.source_file,
                        lineNumber: ed.target.source_line ?? 1,
                      }
                    : null,
                  fallbackSelector: ed.target.fallback_selector,
                  comment,
                }))
              );
              port?.postMessage({
                type: 'SYNC_COMMENT_PINS',
                pageKey,
                pins,
              } satisfies ExtensionMessage);
              const pendingEdits = editsRef.current
                .filter((ed) => ed.enabled && ed.target.source_file)
                .map((ed) => ({
                  id: ed.id,
                  vreId: ed.vreId,
                  pageKey,
                  componentName: ed.target.component_name,
                  sourceFile: ed.target.source_file!,
                  lineNumber: ed.target.source_line ?? 1,
                  fallbackSelector: ed.target.fallback_selector,
                  addClasses: ed.styleDeltas.map((d) => d.tailwindSuggestion || '').filter(Boolean),
                  removeClasses: [],
                  textDelta: ed.textDelta ?? null,
                  userIntentNote: ed.userIntentNote || undefined,
                  structural: Boolean(ed.layoutReorder || ed.motionSpec),
                  styleDeltas: ed.styleDeltas.map((d) => ({
                    property: d.property,
                    from: d.before,
                    to: d.after,
                    tailwind: d.tailwindSuggestion,
                  })),
                  updatedAt: ed.updatedAt,
                }));
              port?.postMessage({
                type: 'PENDING_EDITS_SYNC',
                pageKey,
                edits: pendingEdits,
              } satisfies ExtensionMessage);
            } catch {
              // Ignore initial sync send failure
            }
          } else {
            setBridgeStatus('reconnecting');
          }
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
          onToast(`Received ${msg.proposals.length} AI layout proposal(s)`);
        } else if (msg.type === 'SYNC_TASTE_PROFILE') {
          handleChangeTaste(msg.profile);
          onToast(`Synced Train AI taste (${msg.profile.preset})`);
        } else if (msg.type === 'SPOTLIGHT_SOURCE_LOCATION') {
          postToBridge({
            source: 'morph-content-script',
            type: 'SPOTLIGHT_SOURCE_LOCATION',
            fileName: msg.fileName,
            lineNumber: msg.lineNumber,
            columnNumber: msg.columnNumber,
            componentName: msg.componentName,
          });
        } else if (msg.type === 'SYNC_REPO_DESIGN_TOKENS') {
          onRepoDesignTokensRef.current?.(msg.tokens);
        } else if (msg.type === 'SYNC_REPO_SKILLS') {
          let state = loadSkillsState();
          let synced = 0;
          for (const entry of msg.skills) {
            const parsed = parseMorphSkillMarkdown(entry.content, {
              name: entry.fileName.replace(/\.md$/i, ''),
              source: 'repo',
            });
            if (parsed) {
              state = upsertCustomSkill(state, { ...parsed, source: 'repo' }, false);
              synced += 1;
            }
          }
          if (synced > 0) {
            onToast(`Synced ${synced} repo skill${synced === 1 ? '' : 's'} from IDE`);
          }
        } else if (msg.type === 'SYNC_CODE_ANCHORS') {
          if (msg.anchors.length > 0) {
            const anchorSkills = new Set(msg.anchors.flatMap((a) => a.skills));
            const lockedCount = msg.anchors.filter((a) => a.lockTokens).length;
            let state = loadSkillsState();
            let activated = 0;
            for (const skill of state.customSkills) {
              if (anchorSkills.has(skill.name) && !state.activeSkillIds.includes(skill.id)) {
                state = {
                  ...state,
                  activeSkillIds: [...state.activeSkillIds, skill.id],
                };
                activated += 1;
              }
            }
            if (activated > 0) {
              saveSkillsState(state);
            }
            if (activated > 0 || lockedCount > 0) {
              const parts: string[] = [];
              if (activated > 0) parts.push(`activated ${activated} skill${activated === 1 ? '' : 's'}`);
              if (lockedCount > 0) parts.push(`${lockedCount} token-locked`);
              onToast(`Code anchors: ${parts.join(' · ')}`);
            }
          }
        } else if (msg.type === 'RESOLVE_COMMENT_PIN') {
          commitEdits((prev) =>
            prev.map((ed) => {
              if (ed.vreId !== msg.vreId) return ed;
              const updated = (ed.comments ?? []).map((c) =>
                c.id === msg.commentId ? { ...c, resolved: msg.resolved } : c
              );
              return { ...ed, comments: updated, updatedAt: Date.now() };
            })
          );
        } else if (msg.type === 'GET_DESIGN_TOKENS_REQ') {
          try {
            port?.postMessage({
              type: 'DESIGN_TOKENS_RESULT',
              requestId: msg.requestId,
              tokens: designTokensRef.current,
            } satisfies ExtensionMessage);
          } catch {
            setBridgeStatus('reconnecting');
          }
        } else if (msg.type === 'GET_RUNTIME_ERRORS_REQ') {
          try {
            port?.postMessage({
              type: 'RUNTIME_ERRORS_RESULT',
              requestId: msg.requestId,
              errors: runtimeErrorsRef.current,
            } satisfies ExtensionMessage);
          } catch {
            setBridgeStatus('reconnecting');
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
                setBridgeStatus('reconnecting');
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
          const el = safeQueryVreElement(msg.vreId);
          if (!el) {
            try {
              port?.postMessage({
                type: 'SNAPSHOT_RESULT',
                requestId: msg.requestId,
                dataUrl: null,
                error: 'Element not found',
              } satisfies ExtensionMessage);
            } catch {
              setBridgeStatus('reconnecting');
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
              setBridgeStatus('reconnecting');
            }
          });
        }
      });
    };

    const scheduleReconnect = () => {
      if (disposed || attempt >= 5) return;
      clearReconnectTimer();
      const delay = Math.min(16_000, 1_000 * 2 ** attempt);
      attempt += 1;
      reconnectTimer = window.setTimeout(() => {
        reconnectTimer = null;
        openPort();
      }, delay);
    };

    const handleResumeSignal = () => {
      if (disposed) return;
      if (!studioPortRef.current) {
        attempt = 0;
        openPort();
      } else {
        connectStudio();
      }
    };

    openPort();
    window.addEventListener('morph-mcp-connected', connectStudio);
    window.addEventListener('online', handleResumeSignal);
    window.addEventListener('focus', handleResumeSignal);

    return () => {
      disposed = true;
      clearReconnectTimer();
      window.removeEventListener('morph-mcp-connected', connectStudio);
      window.removeEventListener('online', handleResumeSignal);
      window.removeEventListener('focus', handleResumeSignal);
      studioPortRef.current = null;
      try {
        port?.disconnect();
      } catch {
        setBridgeStatus('disconnected');
      }
    };
  }, [active, mcpEnabled, mcpPort, mcpToken, onToast, postToBridge, setBridgeStatus, setContextInvalidated]);

  // Keep page-bridge paused while minimized or in Action Mode, and check extension context validity
  useEffect(() => {
    if (!active) return;
    postToBridge({ source: 'morph-content-script', type: 'SET_PAUSED', paused: minimized });
  }, [active, minimized, postToBridge]);

  useEffect(() => {
    if (!active) return;
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_INTERACTION_MODE',
      mode: interactionMode,
    });
  }, [active, interactionMode, postToBridge]);

  useEffect(() => {
    if (!active || !selectedNode?.componentName) {
      setInstanceRects([]);
      setHighlightInstances(false);
      return;
    }
    postToBridge({
      source: 'morph-content-script',
      type: 'HIGHLIGHT_COMPONENT_INSTANCES',
      componentName: selectedNode.componentName,
    });
  }, [active, postToBridge, selectedNode?.componentName, selectedNode?.vreId]);

  useEffect(() => {
    if (!active || !selectedNode?.vreId) {
      setStaleNodeReason(null);
      return;
    }
    const verify = () => {
      const check = checkNodeStaleness(selectedNode.vreId, safeQueryVreElement);
      setStaleNodeReason(check.stale ? check.reason : null);
    };
    const timer = window.setInterval(verify, 1500);
    window.addEventListener('popstate', verify);
    window.addEventListener('hashchange', verify);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('popstate', verify);
      window.removeEventListener('hashchange', verify);
    };
  }, [active, selectedNode?.vreId, setStaleNodeReason]);

  useEffect(() => {
    if (!active) return;
    const checkCtx = () => {
      if (typeof chrome !== 'undefined' && Boolean(chrome.runtime) && !isExtensionContextValid()) {
        setContextInvalidated(true);
      }
    };
    window.addEventListener('focus', checkCtx);
    const id = window.setInterval(checkCtx, 5000);
    return () => {
      window.removeEventListener('focus', checkCtx);
      window.clearInterval(id);
    };
  }, [active, setContextInvalidated]);

  const editsRef = useRef(edits);
  editsRef.current = edits;
  const selectedNodeRef = useRef(selectedNode);
  selectedNodeRef.current = selectedNode;
  const onSyncOverrideRulesRef = useRef(onSyncOverrideRules);
  onSyncOverrideRulesRef.current = onSyncOverrideRules;
  const onUndoOverrideRef = useRef(onUndoOverride);
  onUndoOverrideRef.current = onUndoOverride;
  const onRedoOverrideRef = useRef(onRedoOverride);
  onRedoOverrideRef.current = onRedoOverride;
  const onPushUndoSnapshotRef = useRef(onPushUndoSnapshot);
  onPushUndoSnapshotRef.current = onPushUndoSnapshot;
  const hydratedLensRulesRef = useRef(false);
  const studioSyncReadyRef = useRef(false);
  const lastReconciledRevRef = useRef(externalOverrideRev);
  const lastCommitTransientRef = useRef(false);
  const skipNextSyncRef = useRef(false);

  const commitEdits = useCallback(
    (updater: (prev: EditSession[]) => EditSession[], transient = false, label?: string) => {
      skipNextSyncRef.current = false;
      lastCommitTransientRef.current = transient;
      const shouldCheckReassurance =
        !transient &&
        active &&
        !firstEditReassuranceSentRef.current &&
        !seenTipsRef.current.includes('first-edit-reassurance');
      if (!shouldCheckReassurance) {
        commitLocalEdits(updater, transient, label);
        return;
      }
      let triggered = false;
      commitLocalEdits((prev) => {
        const next = updater(prev);
        if (!triggered && next !== prev && next.length >= prev.length) {
          triggered = true;
          firstEditReassuranceSentRef.current = true;
          queueMicrotask(() => {
            retireTip('first-edit-reassurance');
            onToast({ message: ADAPTIVE_TIP_COPY['first-edit-reassurance'], tone: 'info' });
          });
        }
        return next;
      }, transient, label);
    },
    [active, commitLocalEdits, onToast, retireTip]
  );

  useEffect(() => {
    if (!active || minimized || interactionMode !== 'design') return;
    const onClickCapture = (e: MouseEvent) => {
      if (seenTipsRef.current.includes('action-mode-nudge')) return;
      const target = e.target;
      if (!(target instanceof Node)) return;
      const host = document.getElementById('visual-react-editor-root');
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (host && (path.includes(host) || target === host || host.contains(target))) return;
      const el = target instanceof Element ? target : target.parentElement;
      if (el?.closest('[data-morph-ignore="true"]')) return;
      if (!isInteractiveMenuTrigger(target)) return;
      retireTip('action-mode-nudge');
      onToast({ message: ADAPTIVE_TIP_COPY['action-mode-nudge'], tone: 'info' });
    };
    window.addEventListener('click', onClickCapture, true);
    return () => window.removeEventListener('click', onClickCapture, true);
  }, [active, interactionMode, minimized, onToast, retireTip]);

  const pushGestureSnapshot = useCallback(() => {
    closeDirectPrompt();
    pushLocalGestureSnapshot();
    onPushUndoSnapshotRef.current?.();
  }, [closeDirectPrompt, pushLocalGestureSnapshot]);

  const lastBatchScopeRef = useRef(false);

  const ensureElementVreId = useCallback((el: HTMLElement): string => {
    const existing = el.getAttribute('data-vre-id');
    if (existing) return existing;
    const id = `vre-auto-${Math.random().toString(36).slice(2, 9)}`;
    el.setAttribute('data-vre-id', id);
    return id;
  }, []);

  const { clearRecoverySession } = useSessionRecovery({
    active,
    edits,
    editsRef,
    skipNextSyncRef,
    onSyncOverrideRulesRef,
    setEdits,
    onToast,
  });

  const { responsiveOverflows, handleFixMobileOverflows } = useResponsiveAudit({
    active,
    viewportMode,
    edits,
    snapToScale,
    ensureElementVreId,
    inspectElementFallback,
    commitEdits,
    onToast,
  });

  useEffect(() => {
    setStudioMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (openExportTrigger > 0) {
      closeOtherFloatingSurfaces('export');
      setShowExport(true);
      markChecklistStep('exportedPrompt');
    }
  }, [closeOtherFloatingSurfaces, markChecklistStep, openExportTrigger]);

  const activeToolRef = useRef(activeTool);
  activeToolRef.current = activeTool;

  const switchTool = useCallback(
    (nextTool: 'select' | 'move' | 'text' | 'comment') => {
      const prev = activeToolRef.current;
      setContextMenu(null);
      if (inlineEditElRef.current) {
        inlineEditElRef.current.contentEditable = 'false';
        inlineEditElRef.current.blur();
        inlineEditElRef.current = null;
      }
      if (prev === 'comment' && nextTool !== 'comment') {
        setCloseCommentTrigger((t) => t + 1);
      }
      if (nextTool === 'move') {
        markChecklistStep('measuredOrMoved');
      }
      if (nextTool === 'select' && interactionMode === 'action') {
        setInteractionMode('design');
      }
      setActiveTool(nextTool);
    },
    [interactionMode, markChecklistStep, setInteractionMode]
  );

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
          const el = safeQueryVreElement(vreId);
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

  // Reconcile Studio EditSessions when Lens, Undo/Redo, or Restore updates shared overrides
  useEffect(() => {
    if (!active) return;
    if (!hydratedLensRulesRef.current) return;
    if (externalOverrideRev === lastReconciledRevRef.current) return;
    lastReconciledRevRef.current = externalOverrideRev;
    skipNextSyncRef.current = true;
    studioSyncReadyRef.current = true;
    const nextEdits = reconcileSessionsWithOverrides(
      editsRef.current,
      initialOverrideRules,
      (vreId) => {
        if (selectedNodeRef.current && selectedNodeRef.current.vreId === vreId) {
          return selectedNodeRef.current;
        }
        if (initialNode && initialNode.vreId === vreId) return initialNode;
        const el = safeQueryVreElement(vreId);
        return el ? inspectElementFallback(el) : null;
      },
      viewportMode,
      snapToScale
    );
    setEdits(nextEdits);
  }, [
    active,
    externalOverrideRev,
    initialNode,
    initialOverrideRules,
    inspectElementFallback,
    setEdits,
    snapToScale,
    viewportMode,
  ]);

  // Sync Studio edits back out to shared live CSS injector only after seed hydration settles
  useEffect(() => {
    if (!active) return;
    if (skipNextSyncRef.current) {
      skipNextSyncRef.current = false;
      lastCommitTransientRef.current = false;
      return;
    }
    if (!studioSyncReadyRef.current) {
      if (edits.length > 0) {
        studioSyncReadyRef.current = true;
      } else {
        return;
      }
    }
    const pinnedState =
      selectedNode && pseudoState !== 'default'
        ? { vreId: selectedNode.vreId, pseudoState }
        : null;
    const rules = buildOverrideRulesFromSessions(edits, pinnedState);
    const transient = lastCommitTransientRef.current;
    lastCommitTransientRef.current = false;
    onSyncOverrideRulesRef.current(rules, { transient });
  }, [active, edits, pseudoState, selectedNode?.vreId]);

  // Enable MAIN-world page-bridge hover/click/contextmenu picking while Studio is active
  useEffect(() => {
    if (!active) return;
    postToBridge({
      source: 'morph-content-script',
      type: 'SET_PICK_MODE',
      enabled: !minimized && !showExport && !showCommandPalette && !showShortcutSheet,
    });
  }, [active, minimized, postToBridge, showCommandPalette, showExport, showShortcutSheet]);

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
          if (activeToolRef.current === 'comment') {
            setOpenCommentTrigger((t) => t + 1);
            setActiveTool('select');
          }
          try {
            studioPortRef.current?.postMessage({
              type: 'SELECT_NODE',
              vreId: msg.payload.vreId,
              componentName: msg.payload.componentName,
              sourceLocation: msg.payload.sourceLocation ?? null,
              fallbackSelector: msg.payload.fallbackSelector,
            } satisfies ExtensionMessage);
          } catch {
            // Ignore disconnected port
          }
        }
      } else if (msg.type === 'CONTEXT_SELECT_NODE') {
        closeOtherFloatingSurfaces('context');
        setSelectedNode(msg.payload);
        setContextMenu({ x: msg.x, y: msg.y, node: msg.payload });
      } else if (msg.type === 'REFRESH_BOX') {
        setSelectedNode((prev) =>
          prev && prev.vreId === msg.payload.vreId
            ? { ...prev, computedBox: msg.payload.computedBox, siblingGuides: msg.payload.siblingGuides }
            : prev
        );
      } else if (msg.type === 'INLINE_EDIT_COMMIT') {
        setIsInlineEditing(false);
        closeDirectPrompt();
        const node = selectedNodeRef.current;
        if (node && node.vreId === msg.vreId) {
          const existingSession = editsRef.current.find((e) => e.vreId === msg.vreId);
          const currentText = existingSession?.textDelta?.after ?? node.textContent ?? '';
          if (msg.text === currentText) {
            return;
          }
          const prevText = node.textContent ?? '';
          setSelectedNode({ ...node, textContent: msg.text });
          pushTextOnlyHistory();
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
      } else if (msg.type === 'COMPONENT_INSTANCES_RESULT') {
        setInstanceRects(msg.rects);
      } else if (msg.type === 'CROSS_ORIGIN_IFRAME_CLICK') {
        setCrossOriginIframeNotice(msg.message);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [active, commitEdits, pushTextOnlyHistory, setCrossOriginIframeNotice, viewportMode]);

  // Strict-CSP isolated-world fallback interaction listeners inside Studio
  useEffect(() => {
    if (!active || bridgeConnected || minimized) return;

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
      if (e.altKey) {
        const rect = el.getBoundingClientRect();
        addGlobalPromptComment({
          vreId: node.vreId,
          componentName: node.componentName,
          filePath: node.sourceLocation?.fileName ?? null,
          selector: node.fallbackSelector,
          top: rect.top + 6,
          left: rect.left + 6,
        });
        flashAppliedStatus('Pinned prompt comment — add your instruction');
        return;
      }
      if (activeTool === 'comment') {
        const rect = el.getBoundingClientRect();
        addGlobalPromptComment({
          vreId: node.vreId,
          componentName: node.componentName,
          filePath: node.sourceLocation?.fileName ?? null,
          selector: node.fallbackSelector,
          top: rect.top + 6,
          left: rect.left + 6,
        });
        setActiveTool('select');
        setGlobalActiveTool('select');
        flashAppliedStatus('Pinned prompt comment — add your instruction');
      } else if (activeTool === 'text' && node.textContent !== null) {
        closeDirectPrompt();
        const beforeTxt = el.textContent ?? '';
        inlineEditElRef.current = el;
        el.contentEditable = 'true';
        setIsInlineEditing(true);
        el.focus();
        const finish = () => {
          el.contentEditable = 'false';
          setIsInlineEditing(false);
          if (inlineEditElRef.current === el) inlineEditElRef.current = null;
          el.removeEventListener('blur', finish);
          const nextTxt = el.textContent ?? '';
          if (nextTxt === beforeTxt) return;
          setSelectedNode((prev) => (prev && prev.vreId === node.vreId ? { ...prev, textContent: nextTxt } : prev));
          pushTextOnlyHistory();
          commitEdits((prev) => {
            const idx = prev.findIndex((item) => item.vreId === node.vreId);
            if (idx >= 0) {
              const next = prev.slice();
              next[idx] = {
                ...next[idx],
                enabled: true,
                textDelta: { before: next[idx].textDelta?.before ?? beforeTxt, after: nextTxt },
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
                textDelta: { before: beforeTxt, after: nextTxt },
                styleDeltas: [],
                layoutReorder: null,
                motionSpec: null,
                overrides: {},
                baselineBox: node.computedBox,
                updatedAt: Date.now(),
              },
            ];
          });
        };
        el.addEventListener('blur', finish);
      }
    };

    const onDblClick = (e: MouseEvent) => {
      if (isIgnored(e.target)) return;
      if (activeTool !== 'select' || getCanvasUiStateSnapshot().activeTool === 'draw') return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el || el === document.body || el === document.documentElement) return;
      const node = inspectElementFallback(el);
      if (node.textContent === null || node.textContent.trim().length === 0) return;
      e.preventDefault();
      e.stopPropagation();
      setSelectedNode(node);
      closeDirectPrompt();
      const beforeTxt = el.textContent ?? '';
      inlineEditElRef.current = el;
      el.contentEditable = 'true';
      setIsInlineEditing(true);
      el.focus();
      const finish = () => {
        el.contentEditable = 'false';
        setIsInlineEditing(false);
        if (inlineEditElRef.current === el) inlineEditElRef.current = null;
        el.removeEventListener('blur', finish);
        const nextTxt = el.textContent ?? '';
        if (nextTxt === beforeTxt) return;
        setSelectedNode((prev) => (prev && prev.vreId === node.vreId ? { ...prev, textContent: nextTxt } : prev));
        pushTextOnlyHistory();
        commitEdits((prev) => {
          const idx = prev.findIndex((item) => item.vreId === node.vreId);
          if (idx >= 0) {
            const next = prev.slice();
            next[idx] = {
              ...next[idx],
              enabled: true,
              textDelta: { before: next[idx].textDelta?.before ?? beforeTxt, after: nextTxt },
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
              textDelta: { before: beforeTxt, after: nextTxt },
              styleDeltas: [],
              layoutReorder: null,
              motionSpec: null,
              overrides: {},
              baselineBox: node.computedBox,
              updatedAt: Date.now(),
            },
          ];
        });
      };
      el.addEventListener('blur', finish);
    };

    const onContext = (e: MouseEvent) => {
      if (isIgnored(e.target)) return;
      const el = e.target instanceof HTMLElement ? e.target : null;
      if (!el || el === document.body || el === document.documentElement) return;
      e.preventDefault();
      e.stopPropagation();
      const node = inspectElementFallback(el);
      closeOtherFloatingSurfaces('context');
      setSelectedNode(node);
      setContextMenu({ x: e.clientX, y: e.clientY, node });
    };

    document.addEventListener('mouseover', onHover, true);
    document.addEventListener('click', onClick, true);
    document.addEventListener('dblclick', onDblClick, true);
    document.addEventListener('contextmenu', onContext, true);
    return () => {
      document.removeEventListener('mouseover', onHover, true);
      document.removeEventListener('click', onClick, true);
      document.removeEventListener('dblclick', onDblClick, true);
      document.removeEventListener('contextmenu', onContext, true);
    };
  }, [active, activeTool, bridgeConnected, inspectElementFallback, minimized]);

  // Works in both live React bridge and fallback modes: Alt+Click opens the inline Point & Direct pill,
  // Shift+Click toggles Figma-style multi-selection.
  useEffect(() => {
    if (!active || minimized) return;
    const onModifierClick = (e: MouseEvent) => {
      if (e.metaKey || e.ctrlKey) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (!target || target.closest('#visual-react-editor-root, [data-morph-ignore="true"]')) return;
      if (target === document.body || target === document.documentElement) return;

      if (e.shiftKey && !e.altKey) {
        e.preventDefault();
        e.stopPropagation();
        const node = inspectElementFallback(target);
        setMultiSelectedVreIds((prev) => {
          const result = toggleMultiSelectId(
            prev,
            selectedNodeRef.current?.vreId ?? null,
            node.vreId,
            true
          );
          if (result.primaryId === node.vreId) {
            setSelectedNode(node);
          }
          return result.selectedIds;
        });
        return;
      }

      if (bridgeConnected && e.altKey && !e.shiftKey) {
        e.preventDefault();
        e.stopPropagation();
        const node = inspectElementFallback(target);
        const rect = target.getBoundingClientRect();
        addGlobalPromptComment({
          vreId: node.vreId,
          componentName: node.componentName,
          filePath: node.sourceLocation?.fileName ?? null,
          selector: node.fallbackSelector,
          top: rect.top + 6,
          left: rect.left + 6,
        });
        flashAppliedStatus('Pinned prompt comment — add your instruction');
      }
    };
    document.addEventListener('click', onModifierClick, true);
    return () => document.removeEventListener('click', onModifierClick, true);
  }, [active, bridgeConnected, inspectElementFallback, minimized, openDirectPrompt]);

  const activeEdit = selectedNode ? edits.find((e) => e.vreId === selectedNode.vreId) ?? null : null;

  const handleStyleChange = useCallback(
    (property: string, value: string, transient = false) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      if (
        transient ||
        /^(padding|margin|gap|rowGap|columnGap|borderRadius|width|height|transform)/i.test(property)
      ) {
        pulseManipulating(180);
      }
      const activePseudo = pseudoStateRef.current;
      if (!transient) {
        markChecklistStep('tweakedStyle');
      }
      commitEdits((prev) => {
        let next = upsertSessionStyle(prev, node, property, value, viewportMode, snapToScale, activePseudo);
        if (editScope === 'all-instances' && typeof document !== 'undefined') {
          const primaryEl = safeQueryVreElement(node.vreId);
          const group = discoverDomComponentInstances(document, primaryEl, node.componentName, node.vreId);
          if (group.count >= 2) {
            for (const instId of group.instanceVreIds) {
              if (instId === node.vreId) continue;
              const instEl = safeQueryVreElement(instId);
              if (!instEl) continue;
              const instNode = inspectElementFallback(instEl);
              next = upsertSessionStyle(next, instNode, property, value, viewportMode, snapToScale, activePseudo);
            }
          }
        }
        return next;
      }, transient);
      if (
        !transient &&
        typeof window !== 'undefined' &&
        /^(padding|paddingTop|gap|borderRadius|borderWidth|boxShadow|backgroundColor)$/i.test(property)
      ) {
        void recordTasteSignal(window.location.hostname, {
          kind: 'styles',
          styles: { [property]: value },
        });
      }
      if (bridgeConnected) {
        postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: node.vreId });
      } else if (!transient) {
        requestAnimationFrame(() => {
          const el = safeQueryVreElement(node.vreId);
          if (el && selectedNodeRef.current?.vreId === node.vreId) {
            setSelectedNode(inspectElementFallback(el));
          }
        });
      }
    },
    [bridgeConnected, commitEdits, editScope, inspectElementFallback, markChecklistStep, postToBridge, pulseManipulating, snapToScale, viewportMode]
  );

  const handleResetProperty = useCallback(
    (property: string) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      const activePseudo = pseudoStateRef.current;
      commitEdits((prev) =>
        resetSessionProperty(prev, node.vreId, property, snapToScale, activePseudo)
      );
      if (bridgeConnected) {
        postToBridge({ source: 'morph-content-script', type: 'REQUEST_REFRESH', vreId: node.vreId });
      } else {
        requestAnimationFrame(() => {
          const el = safeQueryVreElement(node.vreId);
          if (el && selectedNodeRef.current?.vreId === node.vreId) {
            setSelectedNode(inspectElementFallback(el));
          }
        });
      }
    },
    [bridgeConnected, commitEdits, inspectElementFallback, postToBridge, snapToScale]
  );

  const handleEyedropper = useCallback(
    async (target: 'auto' | 'color' = 'auto') => {
      const node = selectedNodeRef.current;
      if (!node) return;
      if (typeof window === 'undefined' || !('EyeDropper' in window)) {
        onToast('Eyedropper isn’t supported in this browser — use the color swatch or hex input');
        return;
      }
      try {
        const Dropper = (
          window as unknown as { EyeDropper: new () => { open: () => Promise<{ sRGBHex: string }> } }
        ).EyeDropper;
        const result = await new Dropper().open();
        if (!result?.sRGBHex) return;
        const prop =
          target === 'color' || classifyElementKind(node) === 'text' ? 'color' : 'backgroundColor';
        retireTip('eyedropper');
        handleStyleChange(prop, result.sRGBHex, false);
        onToast(`Sampled ${result.sRGBHex} → ${prop === 'color' ? 'Text' : 'Fill'}`);
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return;
      }
    },
    [handleStyleChange, onToast, retireTip]
  );

  const handleTextChange = useCallback(
    (nextText: string) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      const existingSession = editsRef.current.find((e) => e.vreId === node.vreId);
      const currentText = existingSession?.textDelta?.after ?? node.textContent ?? '';
      if (nextText === currentText) return;
      const prevText = node.textContent ?? '';
      if (bridgeConnected) {
        postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId: node.vreId, text: nextText });
      } else {
        const el = safeQueryVreElement(node.vreId);
        if (el) el.textContent = nextText;
      }
      setSelectedNode({ ...node, textContent: nextText });
      pushTextOnlyHistory();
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
    [bridgeConnected, commitEdits, postToBridge, pushTextOnlyHistory, viewportMode]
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
      pushTextOnlyHistory();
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
      try {
        const pageKey = window.location.origin + window.location.pathname;
        const pins = editsRef.current.flatMap((ed) =>
          (ed.comments ?? []).map((comment) => ({
            vreId: ed.vreId,
            componentName: ed.target.component_name,
            sourceLocation: ed.target.source_file
              ? { fileName: ed.target.source_file, lineNumber: ed.target.source_line ?? 1 }
              : null,
            fallbackSelector: ed.target.fallback_selector,
            comment,
          }))
        );
        if (!pins.some((p) => p.comment.id === entry.id)) {
          pins.push({
            vreId: node.vreId,
            componentName: node.componentName,
            sourceLocation: node.sourceLocation ?? null,
            fallbackSelector: node.fallbackSelector,
            comment: entry,
          });
        }
        studioPortRef.current?.postMessage({
          type: 'SYNC_COMMENT_PINS',
          pageKey,
          pins,
        } satisfies ExtensionMessage);
      } catch {
        // Ignore disconnected port
      }
    },
    [commitEdits, onToast, pushTextOnlyHistory, viewportMode]
  );

  const handleDeleteComment = useCallback(
    (commentId: string) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      pushTextOnlyHistory();
      commitEdits((prev) =>
        prev
          .map((ed) => {
            if (ed.vreId !== node.vreId) return ed;
            const remaining = (ed.comments ?? []).filter((c) => c.id !== commentId);
            return { ...ed, comments: remaining, updatedAt: Date.now() };
          })
          .filter((ed) => {
            const hasAnything =
              ed.styleDeltas.length > 0 ||
              Object.keys(ed.overrides || {}).length > 0 ||
              Boolean(ed.textDelta) ||
              Boolean(ed.layoutReorder) ||
              Boolean(ed.motionSpec) ||
              Boolean(ed.deleted) ||
              (ed.comments?.length ?? 0) > 0;
            return hasAnything;
          })
      );
      onToast('Deleted comment pin (Cmd+Z to undo)');
      try {
        const pageKey = window.location.origin + window.location.pathname;
        const pins = editsRef.current.flatMap((ed) =>
          (ed.comments ?? [])
            .filter((c) => !(ed.vreId === node.vreId && c.id === commentId))
            .map((comment) => ({
              vreId: ed.vreId,
              componentName: ed.target.component_name,
              sourceLocation: ed.target.source_file
                ? { fileName: ed.target.source_file, lineNumber: ed.target.source_line ?? 1 }
                : null,
              fallbackSelector: ed.target.fallback_selector,
              comment,
            }))
        );
        studioPortRef.current?.postMessage({
          type: 'SYNC_COMMENT_PINS',
          pageKey,
          pins,
        } satisfies ExtensionMessage);
      } catch {
        // Ignore disconnected port
      }
    },
    [commitEdits, onToast, pushTextOnlyHistory]
  );

  const handleToggleResolveComment = useCallback(
    (commentId: string) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      pushTextOnlyHistory();
      let nowResolved = false;
      commitEdits((prev) =>
        prev.map((ed) => {
          if (ed.vreId !== node.vreId) return ed;
          const updated = (ed.comments ?? []).map((c) => {
            if (c.id !== commentId) return c;
            nowResolved = !c.resolved;
            return { ...c, resolved: nowResolved };
          });
          return { ...ed, comments: updated, updatedAt: Date.now() };
        })
      );
      onToast(nowResolved ? 'Marked comment resolved (Cmd+Z to undo)' : 'Reopened comment');
      try {
        studioPortRef.current?.postMessage({
          type: 'RESOLVE_COMMENT_PIN',
          vreId: node.vreId,
          commentId,
          resolved: nowResolved,
        } satisfies ExtensionMessage);
      } catch {
        // Ignore disconnected port
      }
    },
    [commitEdits, onToast, pushTextOnlyHistory]
  );

  const handleSelectVreId = useCallback(
    (vreId: string) => {
      if (bridgeConnected) {
        postToBridge({ source: 'morph-content-script', type: 'SELECT_BY_VRE_ID', vreId });
      } else {
        const el = safeQueryVreElement(vreId);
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
      pulseManipulating(180);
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
    [commitEdits, pulseManipulating, snapToScale, viewportMode]
  );

  // Ctrl+Arrow transform nudge for selected component (Shift for 10px step)
  useEffect(() => {
    if (!active || !selectedNode) return;
    const onArrow = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) return;
      const target = (typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target) as HTMLElement | null;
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
      pulseManipulating(180);
      commitEdits((prev) => {
        let next = upsertSessionStyle(prev, node, 'width', width, viewportMode, snapToScale);
        next = upsertSessionStyle(next, node, 'height', height, viewportMode, snapToScale);
        return next;
      }, transient);
    },
    [commitEdits, pulseManipulating, snapToScale, viewportMode]
  );

  const handleDeleteSelected = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    closeDirectPrompt();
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

  const handleUndo = useCallback(() => {
    if (keepDirectPromptOnNextUndoRef.current) {
      keepDirectPromptOnNextUndoRef.current = false;
    } else {
      closeDirectPrompt();
    }
    const structTop = structuralUndoRef.current[structuralUndoRef.current.length - 1];
    if (structTop && structTop.overridePastLen === sharedPastLenRef.current) {
      structuralUndoRef.current.pop();
      structuralRedoRef.current.push(structTop);
      setStructuralCounts({
        undo: structuralUndoRef.current.length,
        redo: structuralRedoRef.current.length,
      });
      if (structTop.batchId) {
        popUndo();
        if (bridgeConnected) {
          postToBridge({
            source: 'morph-content-script',
            type: 'REVERT_STRUCTURAL_OPS',
            batchId: structTop.batchId,
          });
        }
        const refreshEl = safeQueryVreElement(structTop.vreId);
        if (refreshEl) {
          window.requestAnimationFrame(() => setSelectedNode(inspectElementFallback(refreshEl)));
        }
        onToast(structTop.action === 'landmark-hide' ? 'Undid hide section' : 'Undid layout swap');
        return;
      }
      skipNextSyncRef.current = true;
      popUndo();
      if (bridgeConnected) {
        postToBridge({
          source: 'morph-content-script',
          type: 'UNDO_STRUCTURAL_ACTION',
          action: structTop.action as 'ungroup' | 'group' | 'duplicate',
          vreId: structTop.vreId,
        });
      } else if (structTop.fallback) {
        const fb = structTop.fallback;
        if (fb.kind === 'unwrap-wrapper') {
          for (const child of fb.children) fb.wrapper.appendChild(child);
          fb.parent.insertBefore(fb.wrapper, fb.nextSibling);
          setSelectedNode(inspectElementFallback(fb.wrapper));
        } else if (fb.kind === 'unwrap-leaf') {
          fb.originalParent.insertBefore(fb.target, fb.originalNextSibling);
          setSelectedNode(inspectElementFallback(fb.target));
        } else if (fb.kind === 'group') {
          const frag = document.createDocumentFragment();
          for (const child of fb.children) frag.appendChild(child);
          fb.parent.insertBefore(frag, fb.wrapper);
          fb.wrapper.remove();
          if (fb.children[0]) setSelectedNode(inspectElementFallback(fb.children[0]));
        } else if (fb.kind === 'duplicate') {
          if (fb.clone.parentNode) fb.clone.remove();
          setSelectedNode(inspectElementFallback(fb.originalEl));
        }
      }
      onToast(`Undid ${structTop.action}`);
      return;
    }
    const textTop = textOnlyUndoRef.current[textOnlyUndoRef.current.length - 1];
    if (textTop !== undefined && textTop === sharedPastLenRef.current) {
      textOnlyUndoRef.current.pop();
      textOnlyRedoRef.current.push(textTop);
      setTextHistoryCounts({
        undo: textOnlyUndoRef.current.length,
        redo: textOnlyRedoRef.current.length,
      });
      const restored = popUndo();
      if (restored) {
        restoreChangedTextDeltas(restored.current, restored.prev);
        onToast('Undid text edit');
        return;
      }
    }
    const res = popUndo();
    if (res) {
      restoreChangedTextDeltas(res.current, res.prev);
      const currNode = selectedNodeRef.current;
      if (currNode) {
        const el = safeQueryVreElement(currNode.vreId);
        if (el) {
          window.requestAnimationFrame(() => setSelectedNode(inspectElementFallback(el)));
        }
      }
      onToast('Undid Studio change');
      return;
    }
    onUndoOverrideRef.current?.();
  }, [bridgeConnected, inspectElementFallback, onToast, popUndo, postToBridge, restoreChangedTextDeltas]);

  const resolveChoreographerLiveEl = useCallback(
    (patch: LiveDesignPatch): HTMLElement | null => {
      if (typeof document === 'undefined') return null;
      const isTapTargetPatch =
        patch.id === 'patch-tap-target' ||
        /tap-target|tap target|fitts|hit target/i.test(`${patch.id} ${patch.lawBadge} ${patch.title}`);
      const isCtaPatch =
        patch.id === 'patch-optical-rhythm' ||
        isTapTargetPatch ||
        /cta|button/i.test(patch.title);
      const targetVreId = patch.targetVreId || (isCtaPatch ? undefined : selectedNode?.vreId);
      if (targetVreId) {
        const direct = safeQueryVreElement(targetVreId);
        if (direct) return direct;
      }
      return isCtaPatch
        ? document.querySelector<HTMLElement>('main button, main a[href], button')
        : document.querySelector<HTMLElement>('main h1, h1, main section, main');
    },
    [selectedNode?.vreId]
  );

  const resolveChoreographerSectionEl = useCallback((card: StructuralRedesignCard): HTMLElement | null => {
    if (typeof document === 'undefined') return null;
    const hint = `${card.sectionLabel} ${card.title}`.toLowerCase();
    const candidates = Array.from(
      document.querySelectorAll<HTMLElement>('main section, section, header, main > div, [role="region"]')
    ).filter(
      (el) =>
        !el.closest('#visual-react-editor-root, [data-morph-ignore="true"]') &&
        el.getBoundingClientRect().height >= 48
    );
    if (/hero|headline|above the fold|above-the-fold/.test(hint)) {
      const h1 = document.querySelector<HTMLElement>('main h1, h1');
      const wrap = h1?.closest('section, header, main > div') as HTMLElement | null;
      if (wrap) return wrap;
    }
    if (/nav|header|top bar/.test(hint)) {
      const nav = document.querySelector<HTMLElement>('header, nav');
      if (nav) return nav;
    }
    if (/footer/.test(hint)) {
      const footer = document.querySelector<HTMLElement>('footer');
      if (footer) return footer;
    }
    if (/pricing|plan|tier/.test(hint)) {
      const matched = candidates.find((el) => /pricing|plan|tier|month|annual/i.test(el.textContent || ''));
      if (matched) return matched;
    }
    if (/proof|testimonial|logo|trust|customer/.test(hint)) {
      const matched = candidates.find((el) => /trust|customer|logo|review|testimonial|rated/i.test(el.textContent || ''));
      if (matched) return matched;
    }
    if (/bento|feature|grid|metric|stat|kpi/.test(hint)) {
      const matched = candidates.find((el) => /feature|metric|stat|capability|grid|overview/i.test(el.textContent || ''));
      if (matched) return matched;
    }
    return candidates[0] ?? document.querySelector<HTMLElement>('main') ?? null;
  }, []);

  const applyDirectorPatchVerified = useCallback(
    async (
      patch: LiveDesignPatch,
      preResolvedEl?: HTMLElement | null,
      opts?: { silent?: boolean }
    ): Promise<{ ok: boolean; note?: string; reason?: string }> => {
      if (patch.needsTarget) {
        if (!opts?.silent) {
          onToast({ message: `Pick an element first for "${patch.title}"`, tone: 'warning' });
        }
        return { ok: false, reason: 'needs target' };
      }
      const isTapTargetPatch =
        patch.id === 'patch-tap-target' ||
        /tap-target|tap target|fitts|hit target/i.test(`${patch.id} ${patch.lawBadge} ${patch.title}`);
      const targetEl = preResolvedEl ?? resolveChoreographerLiveEl(patch);
      const node =
        selectedNode && patch.targetVreId && selectedNode.vreId === patch.targetVreId
          ? selectedNode
          : targetEl
            ? inspectElementFallback(targetEl)
            : selectedNode;
      if (!node) {
        if (!opts?.silent) {
          onToast({ message: `No live DOM target found for "${patch.title}"`, tone: 'warning' });
        }
        return { ok: false, reason: 'no live DOM target' };
      }
      if (targetEl && !targetEl.getAttribute('data-vre-id')) {
        targetEl.setAttribute('data-vre-id', node.vreId);
      }
      const healed = targetEl
        ? autoHealCssOverrides(patch.cssOverrides, targetEl)
        : { cssOverrides: { ...patch.cssOverrides } };
      const baseline: DirectorPatchBaseline | undefined = targetEl
        ? measureDirectorPatchBaseline(targetEl)
        : undefined;
      const finalOverrides: Record<string, string> = { ...healed.cssOverrides };
      if (isTapTargetPatch) {
        finalOverrides.display = 'inline-flex';
        finalOverrides.alignItems = 'center';
        finalOverrides.minHeight = '44px';
        if (baseline && baseline.heightPx < 44) {
          finalOverrides.height = 'auto';
        }
        if (targetEl && typeof window !== 'undefined') {
          const maxH = parseFloat(window.getComputedStyle(targetEl).maxHeight);
          if (Number.isFinite(maxH) && maxH < 44) {
            finalOverrides.maxHeight = 'none';
          }
        }
      }

      let nextEditsSnapshot: EditSession[] = editsRef.current;
      for (const [k, v] of Object.entries(finalOverrides)) {
        nextEditsSnapshot = upsertSessionStyle(
          nextEditsSnapshot,
          node,
          k,
          v,
          viewportMode,
          snapToScale
        );
      }
      editsRef.current = nextEditsSnapshot;
      commitEdits(() => nextEditsSnapshot);
      onSyncOverrideRules(buildOverrideRulesFromSessions(nextEditsSnapshot), { transient: true });

      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          resolve();
        };
        const timer = window.setTimeout(finish, 100);
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            window.clearTimeout(timer);
            finish();
          })
        );
      });

      const verdict = targetEl
        ? verifyAppliedLivePatch(targetEl, { ...patch, cssOverrides: finalOverrides }, baseline)
        : { ok: true, note: 'Verified · Applied' };

      if (!verdict.ok) {
        const undone = popUndo();
        if (undone) {
          editsRef.current = undone.prev;
          onSyncOverrideRules(buildOverrideRulesFromSessions(undone.prev), { transient: true });
        }
        setDirectorVerificationNotes((prev) => {
          if (!(patch.id in prev)) return prev;
          const next = { ...prev };
          delete next[patch.id];
          return next;
        });
        if (!opts?.silent) {
          onToast({
            message: `Rolled back "${patch.title}" — ${verdict.reason || 'verification check failed'}`,
            tone: 'warning',
          });
        }
        return verdict;
      }

      if (verdict.note) {
        setDirectorVerificationNotes((prev) => ({ ...prev, [patch.id]: verdict.note! }));
      }
      if (!opts?.silent) {
        onToast({
          message: verdict.note
            ? `Applied "${patch.title}" (${verdict.note})`
            : `Applied "${patch.title}" (${patch.lawBadge})`,
          tone: 'success',
        });
      }
      return verdict;
    },
    [
      commitEdits,
      inspectElementFallback,
      onSyncOverrideRules,
      onToast,
      popUndo,
      resolveChoreographerLiveEl,
      selectedNode,
      setDirectorVerificationNotes,
      snapToScale,
      viewportMode,
    ]
  );

  const pushMicroDeltaBadge = useCallback((vreId: string, label: string) => {
    if (!vreId || !label) return;
    const id = `delta_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setMicroDeltaBadges((prev) => [...prev.slice(-4), { id, vreId, label, createdAt: Date.now() }]);
    window.setTimeout(() => {
      setMicroDeltaBadges((prev) => prev.filter((b) => b.id !== id));
    }, 1450);
  }, []);

  const recordRejectedTasteFeedback = useCallback(
    (styles: Record<string, string>, label?: string) => {
      const desc = describeRejectedStylePattern(styles, label);
      if (typeof window !== 'undefined') {
        void recordTasteSignal(window.location.hostname, {
          kind: 'reject-styles',
          styles,
          label: desc.label,
        });
      }
      onToast({
        message: `Noted — won't repeat ${desc.label}`,
        tone: 'info',
      });
    },
    [onToast]
  );

  const handleRevertAiTouched = useCallback(
    (vreId: string) => {
      const touched = aiTouchedMap[vreId];
      if (!touched) return;
      commitEdits((prev) => prev.filter((e) => e.vreId !== vreId));
      const nextEdits = editsRef.current.filter((e) => e.vreId !== vreId);
      editsRef.current = nextEdits;
      onSyncOverrideRules(buildOverrideRulesFromSessions(nextEdits), { transient: true });
      setAiTouchedMap((prev) => {
        if (!(vreId in prev)) return prev;
        const next = { ...prev };
        delete next[vreId];
        return next;
      });
      lastAiAppliedStylesRef.current = lastAiAppliedStylesRef.current.filter((item) => item.vreId !== vreId);
      recordRejectedTasteFeedback(touched.cssOverrides, touched.label);
    },
    [aiTouchedMap, commitEdits, onSyncOverrideRules, recordRejectedTasteFeedback]
  );

  const toKebabProp = (prop: string): string =>
    prop.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();

  const captureBeforeCssMap = (
    el: HTMLElement | null,
    cssOverrides: Record<string, string>
  ): Record<string, string> => {
    const map: Record<string, string> = {};
    if (!el || typeof window === 'undefined') return map;
    const computed = window.getComputedStyle(el);
    for (const prop of Object.keys(cssOverrides)) {
      map[prop] = computed.getPropertyValue(toKebabProp(prop)).trim() || 'auto';
    }
    return map;
  };

  const buildCssDeltas = (
    cssOverrides: Record<string, string>,
    beforeMap: Record<string, string>
  ): AiTouchedCssDelta[] =>
    Object.entries(cssOverrides)
      .slice(0, 3)
      .map(([prop, afterVal]) => ({
        property: toKebabProp(prop),
        before: beforeMap[prop] || 'auto',
        after: String(afterVal).trim(),
      }));

  const mergeCssDeltas = (
    existing: AiTouchedCssDelta[] | undefined,
    incoming: AiTouchedCssDelta[]
  ): AiTouchedCssDelta[] => {
    const byProp = new Map<string, AiTouchedCssDelta>();
    for (const d of existing ?? []) byProp.set(d.property, d);
    for (const d of incoming) byProp.set(d.property, d);
    return Array.from(byProp.values()).slice(0, 3);
  };

  const agentChoreographer = useAgentChoreographer({
    resolveLiveElement: resolveChoreographerLiveEl,
    resolveCodeSectionElement: resolveChoreographerSectionEl,
    applyLivePatch: (patch, el) => {
      stepBeforeCssRef.current[patch.id] = captureBeforeCssMap(el, patch.cssOverrides);
      return applyDirectorPatchVerified(patch, el, { silent: true });
    },
    stageCodePlan: (card) => handleAcceptCodePlan(toAcceptedCodePlan(card)),
    onPreviewCodePlan: setHoveredCodePlan,
    getRuntimeErrors: () => runtimeErrorsRef.current,
    onStepComplete: (step, ok, note) => {
      if (!ok || step.kind !== 'live') return;
      const beforeMap = stepBeforeCssRef.current[step.patch.id] ?? {};
      delete stepBeforeCssRef.current[step.patch.id];
      const targetEl = resolveChoreographerLiveEl(step.patch);
      const vreId = step.patch.targetVreId || targetEl?.getAttribute('data-vre-id') || '';
      if (!vreId) return;
      const badgeLabel = formatMicroDeltaBadge(step.patch.cssOverrides, note);
      const stepDeltas = buildCssDeltas(step.patch.cssOverrides, beforeMap);
      pushMicroDeltaBadge(vreId, badgeLabel);
      setAiTouchedMap((prev) => {
        const existing = prev[vreId];
        return {
          ...prev,
          [vreId]: {
            vreId,
            label: step.label,
            cssOverrides: {
              ...(existing?.cssOverrides ?? {}),
              ...step.patch.cssOverrides,
            },
            cssDeltas: mergeCssDeltas(existing?.cssDeltas, stepDeltas),
          },
        };
      });
      lastAiAppliedStylesRef.current = [
        ...lastAiAppliedStylesRef.current.slice(-11),
        { vreId, label: step.label, styles: step.patch.cssOverrides },
      ];
    },
    onUndoBatch: (appliedLiveCount, planIds) => {
      let lastUndone: { prev: EditSession[]; current: EditSession[] } | null = null;
      for (let i = 0; i < appliedLiveCount; i++) {
        const res = popUndo();
        if (res) lastUndone = res;
      }
      if (lastUndone) {
        editsRef.current = lastUndone.prev;
        onSyncOverrideRules(buildOverrideRulesFromSessions(lastUndone.prev), { transient: true });
      }
      for (const id of planIds) {
        handleRemoveCodePlan(id);
      }
      const revertedEntries = lastAiAppliedStylesRef.current.slice(-appliedLiveCount);
      if (revertedEntries.length > 0) {
        const combinedStyles: Record<string, string> = {};
        const revertedIds = new Set<string>();
        for (const entry of revertedEntries) {
          revertedIds.add(entry.vreId);
          Object.assign(combinedStyles, entry.styles);
        }
        setAiTouchedMap((prev) => {
          const next = { ...prev };
          for (const id of revertedIds) delete next[id];
          return next;
        });
        lastAiAppliedStylesRef.current = lastAiAppliedStylesRef.current.slice(
          0,
          Math.max(0, lastAiAppliedStylesRef.current.length - revertedEntries.length)
        );
        recordRejectedTasteFeedback(combinedStyles, revertedEntries[0].label);
      } else {
        onToast(
          `Reverted ${appliedLiveCount + planIds.length} Morph AI update${
            appliedLiveCount + planIds.length === 1 ? '' : 's'
          }`
        );
      }
    },
    onComplete: ({ appliedCount, rolledBackCount, queuedPlanCount }) => {
      const total = appliedCount + queuedPlanCount;
      if (total > 0) {
        onToast({
          message:
            rolledBackCount > 0
              ? `Morph AI applied ${total} update${total === 1 ? '' : 's'} (${rolledBackCount} rolled back safely)`
              : `Morph AI applied ${total} update${total === 1 ? '' : 's'}`,
          tone: rolledBackCount > 0 ? 'warning' : 'success',
        });
      }
    },
  });

  const handleStopDirectPrompt = useCallback(() => {
    directPromptAbortRef.current?.abort();
    directPromptAbortRef.current = null;
    setDirectPromptState({ phase: 'idle', appliedCount: 0, errorMessage: null });
  }, []);

  const handleSubmitDirectPrompt = useCallback(
    async (node: FiberNodeInfo, prompt: string, apiKeyOverride?: string) => {
      directPromptAbortRef.current?.abort();
      const controller = new AbortController();
      directPromptAbortRef.current = controller;
      setDirectPromptState({ phase: 'thinking', appliedCount: 0, errorMessage: null });
      if (inlineStatusTimerRef.current !== null) {
        window.clearTimeout(inlineStatusTimerRef.current);
        inlineStatusTimerRef.current = null;
      }
      setInlineStatus({
        phase: 'working',
        text: /spac|pad|gap|margin/i.test(prompt)
          ? 'Refining spacing…'
          : `Refining <${node.componentName} />…`,
      });

      const resolvedKey = apiKeyOverride || effectiveAiApiKey;
      const resolvedProvider =
        apiKeyOverride && aiProvider === 'none' ? 'gemini' : aiProvider;
      const targetEl = safeQueryVreElement(node.vreId);
      const activeSettings = {
        aiProvider: resolvedProvider,
        aiApiKey: resolvedKey,
        aiModel,
        aiBaseUrl,
      };
      const activeSkills = getActiveSkills(loadSkillsState());
      const activeSkillsPrompt = formatActiveSkillsPrompt(activeSkills);
      let mergedTaste = buildTrainedAiInstruction(tasteProfile);
      let compactCtx: ReturnType<typeof buildCompactDesignContext> | undefined;
      if (typeof window !== 'undefined') {
        const passiveTaste = await loadPassiveTasteProfile(window.location.hostname);
        if (controller.signal.aborted) return;
        const passiveLine = formatTastePrompt(passiveTaste);
        if (passiveLine) {
          mergedTaste = mergedTaste ? `${mergedTaste}\n${passiveLine}` : passiveLine;
        }
      }
      if (activeSkillsPrompt) {
        mergedTaste = mergedTaste ? `${mergedTaste}\n${activeSkillsPrompt}` : activeSkillsPrompt;
      }
      if (targetEl && resolvedProvider !== 'none') {
        compactCtx = buildCompactDesignContext(targetEl, designTokens, activeSkills);
      }

      let cssOverrides: Record<string, string> = {};
      let patchTitle = prompt.length > 42 ? `${prompt.slice(0, 41)}…` : prompt;

      if (resolvedProvider !== 'none') {
        try {
          const variantRes = await generateLiveStyleVariants({
            prompt,
            node,
            tasteInstruction: mergedTaste,
            designContext: compactCtx?.designContext,
            childSlots: compactCtx?.childSlots,
            signal: controller.signal,
            settings: activeSettings,
          });
          if (controller.signal.aborted) return;
          if (variantRes.fallbackReason) {
            setInlineStatus({
              phase: 'working',
              text: 'Applying local style refinement…',
            });
          }
          const best = variantRes.variants[0];
          if (best && Object.keys(best.cssOverrides || {}).length > 0) {
            const healed = targetEl
              ? autoHealCssOverrides(best.cssOverrides, targetEl)
              : { cssOverrides: best.cssOverrides };
            cssOverrides = healed.cssOverrides;
            patchTitle = best.label || patchTitle;
          }
        } catch (err) {
          if (controller.signal.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
            setInlineStatus(null);
            return;
          }
          setInlineStatus({
            phase: 'working',
            text: 'Applying local style refinement…',
          });
        }
      }

      if (controller.signal.aborted) return;

      if (Object.keys(cssOverrides).length === 0) {
        const localParsed = parseDesignIntentToCss(prompt, node);
        if (Object.keys(localParsed.cssOverrides).length > 0) {
          cssOverrides = localParsed.cssOverrides;
          patchTitle = localParsed.summary || patchTitle;
        }
      }

      const overrideKeys = Object.keys(cssOverrides);
      if (overrideKeys.length === 0) {
        if (directPromptAbortRef.current === controller) directPromptAbortRef.current = null;
        setInlineStatus(null);
        setDirectPromptState({
          phase: 'error',
          appliedCount: 0,
          errorMessage: `Try a more specific style tweak for <${node.componentName} />`,
        });
        return;
      }

      // Push snapshot right before applying so Undo inside the pill cleanly reverts this edit.
      pushLocalGestureSnapshot(`<${node.componentName} /> AI edit`);
      onPushUndoSnapshotRef.current?.();

      const patch: LiveDesignPatch = {
        id: `direct_${Date.now()}`,
        title: patchTitle,
        rationale: prompt,
        lawBadge: 'Direct Edit',
        targetVreId: node.vreId,
        targetLabel: node.componentName,
        cssOverrides,
      };
      const beforeCssMap = captureBeforeCssMap(targetEl, cssOverrides);
      const result = await applyDirectorPatchVerified(patch, targetEl, { silent: true });
      if (directPromptAbortRef.current === controller) directPromptAbortRef.current = null;
      if (controller.signal.aborted) return;

      if (!result.ok) {
        setInlineStatus(null);
        setDirectPromptState({
          phase: 'error',
          appliedCount: 0,
          errorMessage: result.reason || `Couldn't apply changes to <${node.componentName} />`,
        });
        return;
      }

      const badgeLabel = formatMicroDeltaBadge(cssOverrides, result.note);
      const directDeltas = buildCssDeltas(cssOverrides, beforeCssMap);
      pushMicroDeltaBadge(node.vreId, badgeLabel);
      setAiTouchedMap((prev) => {
        const existing = prev[node.vreId];
        return {
          ...prev,
          [node.vreId]: {
            vreId: node.vreId,
            label: node.componentName,
            cssOverrides: {
              ...(existing?.cssOverrides ?? {}),
              ...cssOverrides,
            },
            cssDeltas: mergeCssDeltas(existing?.cssDeltas, directDeltas),
          },
        };
      });
      setDirectPromptState({
        phase: 'applied',
        appliedCount: overrideKeys.length,
        errorMessage: null,
      });
      flashAppliedStatus('Applied', node.vreId);
    },
    [
      effectiveAiApiKey,
      aiBaseUrl,
      aiModel,
      aiProvider,
      applyDirectorPatchVerified,
      designTokens,
      flashAppliedStatus,
      pushLocalGestureSnapshot,
      pushMicroDeltaBadge,
      tasteProfile,
    ]
  );

  const handleUndoDirectPrompt = useCallback(() => {
    keepDirectPromptOnNextUndoRef.current = true;
    handleUndo();
    setDirectPromptState({ phase: 'idle', appliedCount: 0, errorMessage: null });
  }, [handleUndo]);

  const handleQuickCopyPrompt = useCallback(async () => {
    const manifest = compileAgentJson(
      edits,
      window.location.href,
      { width: window.innerWidth, height: window.innerHeight },
      'react-tailwind'
    );
    const currentPromptComments = getCanvasUiStateSnapshot().promptComments;
    const promptText = buildAgentPrompt(
      manifest,
      detectFramework(typeof document !== 'undefined' ? document : null),
      {
        mode: 'compact',
        preamble: 'cursor-claude',
        acceptedCodePlans,
        designMdSummary: importedDesignMd || undefined,
        scoreBefore: sessionScoreBefore ?? latestScanScore ?? null,
        scoreAfter: latestScanScore ?? sessionScoreBefore ?? null,
        promptComments: currentPromptComments,
      }
    );
    const copied = await copyToClipboardSafe(promptText);
    const count =
      (exportQueueCount || edits.filter((e) => e.enabled).length) +
      currentPromptComments.filter((c) => c.text.trim().length > 0).length;
    if (copied) {
      markChecklistStep('exportedPrompt');
      onToast({
        message: `Copied prompt for ${count} item${count === 1 ? '' : 's'} · Paste in Cursor/Claude`,
        tone: 'success',
      });
    } else {
      onToast({
        message: 'Could not copy prompt — opening Export modal',
        tone: 'warning',
      });
      closeOtherFloatingSurfaces('export');
      setExportInitialMode('prompt');
      setShowExport(true);
    }
  }, [
    acceptedCodePlans,
    closeOtherFloatingSurfaces,
    edits,
    exportQueueCount,
    importedDesignMd,
    latestScanScore,
    markChecklistStep,
    onToast,
    sessionScoreBefore,
    setExportInitialMode,
    setShowExport,
  ]);

  const aiTouchedItems = useMemo(
    () => Object.values(aiTouchedMap),
    [aiTouchedMap]
  );

  const choreographerAppliedIdSet = useMemo(
    () => new Set(agentChoreographer.appliedPatchIds),
    [agentChoreographer.appliedPatchIds]
  );

  const handleRedo = useCallback(() => {
    const structTop = structuralRedoRef.current[structuralRedoRef.current.length - 1];
    if (structTop && structTop.overridePastLen === sharedPastLenRef.current) {
      structuralRedoRef.current.pop();
      structuralUndoRef.current.push(structTop);
      setStructuralCounts({
        undo: structuralUndoRef.current.length,
        redo: structuralRedoRef.current.length,
      });
      if (structTop.batchId && structTop.ops) {
        popRedo();
        if (bridgeConnected) {
          postToBridge({
            source: 'morph-content-script',
            type: 'APPLY_STRUCTURAL_OPS',
            batchId: structTop.batchId,
            ops: structTop.ops,
          });
        }
        const refreshEl = safeQueryVreElement(structTop.vreId);
        if (refreshEl) {
          window.requestAnimationFrame(() => setSelectedNode(inspectElementFallback(refreshEl)));
        }
        onToast(structTop.action === 'landmark-hide' ? 'Redid hide section' : 'Redid layout swap');
        return;
      }
      skipNextSyncRef.current = true;
      popRedo();
      if (bridgeConnected) {
        postToBridge({
          source: 'morph-content-script',
          type: 'REDO_STRUCTURAL_ACTION',
          action: structTop.action as 'ungroup' | 'group' | 'duplicate',
          vreId: structTop.vreId,
        });
      } else if (structTop.fallback) {
        const fb = structTop.fallback;
        if (fb.kind === 'unwrap-wrapper') {
          const frag = document.createDocumentFragment();
          for (const child of fb.children) frag.appendChild(child);
          fb.parent.insertBefore(frag, fb.wrapper);
          fb.wrapper.remove();
          const firstEl = fb.children.find((n): n is HTMLElement => n instanceof HTMLElement);
          if (firstEl) setSelectedNode(inspectElementFallback(firstEl));
        } else if (fb.kind === 'unwrap-leaf') {
          const gp = fb.originalParent.parentElement;
          if (gp) {
            gp.insertBefore(fb.target, fb.originalParent.nextSibling);
            setSelectedNode(inspectElementFallback(fb.target));
          }
        } else if (fb.kind === 'group' && fb.children[0]) {
          fb.parent.insertBefore(fb.wrapper, fb.children[0]);
          for (const child of fb.children) fb.wrapper.appendChild(child);
          setSelectedNode(inspectElementFallback(fb.wrapper));
        } else if (fb.kind === 'duplicate') {
          fb.parent.insertBefore(fb.clone, fb.nextSibling);
          setSelectedNode(inspectElementFallback(fb.clone));
        }
      }
      onToast(`Redid ${structTop.action}`);
      return;
    }
    const textRedoTop = textOnlyRedoRef.current[textOnlyRedoRef.current.length - 1];
    if (textRedoTop !== undefined && textRedoTop === sharedPastLenRef.current) {
      textOnlyRedoRef.current.pop();
      textOnlyUndoRef.current.push(textRedoTop);
      setTextHistoryCounts({
        undo: textOnlyUndoRef.current.length,
        redo: textOnlyRedoRef.current.length,
      });
      const restored = popRedo();
      if (restored) {
        restoreChangedTextDeltas(restored.current, restored.next);
        onToast('Redid text edit');
        return;
      }
    }
    const res = popRedo();
    if (res) {
      restoreChangedTextDeltas(res.current, res.next);
      const currNode = selectedNodeRef.current;
      if (currNode) {
        const el = safeQueryVreElement(currNode.vreId);
        if (el) {
          window.requestAnimationFrame(() => setSelectedNode(inspectElementFallback(el)));
        }
      }
      onToast('Redid Studio change');
      return;
    }
    onRedoOverrideRef.current?.();
  }, [bridgeConnected, inspectElementFallback, onToast, popRedo, postToBridge, restoreChangedTextDeltas]);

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

  const handleDuplicate = useCallback(
    (vreIdOverride?: string) => {
      const selected = selectedNodeRef.current;
      const targetId = vreIdOverride || selected?.vreId;
      if (!targetId) return;
      const el = safeQueryVreElement(targetId);
      const targetNode =
        selected && selected.vreId === targetId
          ? selected
          : el
            ? inspectElementFallback(el)
            : selected;
      const cloneVreId = `vre-dup-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      if (targetNode) {
        recordStructuralIntent(
          targetNode,
          'duplicate-element',
          [targetId],
          `Duplicate <${targetNode.componentName} /> as an adjacent sibling.`,
          { cloneVreId }
        );
      }
      if (bridgeConnected) {
        pushStructuralHistory({ action: 'duplicate', vreId: cloneVreId });
        postToBridge({
          source: 'morph-content-script',
          type: 'DUPLICATE_ELEMENT',
          vreId: targetId,
          cloneVreId,
        });
        onToast(`Duplicated <${targetNode?.componentName ?? 'Element'} />`);
        return;
      }
      if (!el || !el.parentElement) return;
      const nextSibling = el.nextSibling;
      const clone = el.cloneNode(true) as HTMLElement;
      clone.removeAttribute('data-vre-id');
      clone.setAttribute('data-vre-clone', 'true');
      clone.setAttribute('data-vre-id', cloneVreId);
      el.parentElement.insertBefore(clone, nextSibling);
      pushStructuralHistory({
        action: 'duplicate',
        vreId: cloneVreId,
        fallback: { kind: 'duplicate', clone, parent: el.parentElement, nextSibling, originalEl: el },
      });
      const cloneNode = inspectElementFallback(clone);
      setSelectedNode(cloneNode);
      onToast(`Duplicated <${cloneNode.componentName} />`);
    },
    [bridgeConnected, inspectElementFallback, onToast, postToBridge, pushStructuralHistory, recordStructuralIntent]
  );

  const handleUngroupWrapper = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    const el = safeQueryVreElement(node.vreId);
    const parent = el?.parentElement;
    if (!el || !parent) {
      onToast('Element is no longer in the DOM');
      return;
    }

    // Case C: direct child of body/html
    if (el.children.length === 0 && (parent === document.body || parent === document.documentElement)) {
      onToast('Already at top level — cannot ungroup');
      return;
    }

    recordStructuralIntent(
      node,
      'ungroup-wrapper',
      [node.vreId],
      el.children.length > 0
        ? `Unwrap <${node.componentName} /> and promote its children to its parent.`
        : `Pop <${node.componentName} /> out of its parent wrapper.`
    );

    if (bridgeConnected) {
      pushStructuralHistory({ action: 'ungroup', vreId: node.vreId });
      postToBridge({ source: 'morph-content-script', type: 'UNGROUP_WRAPPER', vreId: node.vreId });
      onToast(
        el.children.length > 0
          ? `Ungrouped <${node.componentName} />`
          : `Popped <${node.componentName} /> out of group`
      );
      return;
    }

    // Content-script DOM fallback when MAIN bridge is unavailable
    if (el.children.length > 0) {
      const children = Array.from(el.childNodes);
      const nextSibling = el.nextSibling;
      pushStructuralHistory({
        action: 'ungroup',
        vreId: node.vreId,
        fallback: { kind: 'unwrap-wrapper', parent, nextSibling, wrapper: el, children },
      });
      const frag = document.createDocumentFragment();
      for (const child of children) frag.appendChild(child);
      parent.insertBefore(frag, el);
      el.remove();
      const firstEl = children.find((n): n is HTMLElement => n instanceof HTMLElement);
      if (firstEl) setSelectedNode(inspectElementFallback(firstEl));
      onToast(`Ungrouped <${node.componentName} />`);
    } else if (parent.parentElement && parent !== document.body && parent !== document.documentElement) {
      const gp = parent.parentElement;
      if (parent.getAttribute('data-vre-group') === 'true') {
        const children = Array.from(parent.childNodes);
        const nextSibling = parent.nextSibling;
        pushStructuralHistory({
          action: 'ungroup',
          vreId: node.vreId,
          fallback: { kind: 'unwrap-wrapper', parent: gp, nextSibling, wrapper: parent, children },
        });
        const frag = document.createDocumentFragment();
        for (const child of children) frag.appendChild(child);
        gp.insertBefore(frag, parent);
        parent.remove();
      } else {
        pushStructuralHistory({
          action: 'ungroup',
          vreId: node.vreId,
          fallback: { kind: 'unwrap-leaf', target: el, originalParent: parent, originalNextSibling: el.nextSibling },
        });
        gp.insertBefore(el, parent.nextSibling);
      }
      setSelectedNode(inspectElementFallback(el));
      onToast(`Popped <${node.componentName} /> out of group`);
    }
  }, [bridgeConnected, inspectElementFallback, onToast, postToBridge, pushStructuralHistory, recordStructuralIntent]);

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
      if (bridgeConnected) {
        pushStructuralHistory({ action: 'group', vreId: ids[0] });
        postToBridge({ source: 'morph-content-script', type: 'GROUP_IN_FLEX', vreIds: ids, direction });
      } else {
        const els = ids
          .map((id) => safeQueryVreElement(id))
          .filter((e): e is HTMLElement => Boolean(e));
        const parent = els[0]?.parentElement;
        if (els.length >= 2 && parent && els.every((e) => e.parentElement === parent)) {
          const wrapper = document.createElement('div');
          wrapper.setAttribute('data-vre-group', 'true');
          wrapper.style.display = 'flex';
          wrapper.style.flexDirection = direction === 'col' ? 'column' : 'row';
          wrapper.style.alignItems = direction === 'col' ? 'stretch' : 'center';
          wrapper.style.gap = '12px';
          parent.insertBefore(wrapper, els[0]);
          for (const item of els) wrapper.appendChild(item);
          pushStructuralHistory({
            action: 'group',
            vreId: ids[0],
            fallback: { kind: 'group', parent, wrapper, children: els },
          });
          setSelectedNode(inspectElementFallback(wrapper));
        }
      }
      setMultiSelectedVreIds([]);
      onToast(`Grouped ${ids.length} elements in flex-${direction}`);
    },
    [bridgeConnected, inspectElementFallback, multiSelectedVreIds, onToast, postToBridge, pushStructuralHistory, recordStructuralIntent]
  );

  const { lastPushSnapshotId, handleUndoInIde, handleHybridPush } = useIdeBridgeActions({
    edits,
    acceptedCodePlans,
    ideProtocol,
    onToast,
  });

  const parallelQueue = useParallelAgentQueue({
    onAcceptJob: (job) => {
      const el = safeQueryVreElement(job.vreId);
      const targetNode = el ? inspectElementFallback(el) : selectedNodeRef.current;
      if (targetNode && Object.keys(job.cssOverrides).length > 0) {
        commitEdits((prev) => {
          let next = prev;
          for (const [prop, val] of Object.entries(job.cssOverrides)) {
            next = upsertSessionStyle(next, targetNode, prop, val, viewportMode, snapToScale);
          }
          return next;
        }, false, `apply queued edit to <${job.componentName} />`);
      }
      flashAppliedStatus(`Accepted <${job.componentName} />`, job.vreId);
    },
    onDiscardJob: (job) => {
      flashAppliedStatus(`Discarded <${job.componentName} />`);
    },
    onPreviewJob: (job) => {
      if (!job) {
        setMutatedGlowVreId(null);
        return;
      }
      setMutatedGlowVreId(job.vreId);
    },
  });

  const handleCopyStyle = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    const el = safeQueryVreElement(node.vreId);
    const styles = el && typeof window !== 'undefined'
      ? styleClipboardToPatch(
          (() => {
            const clip = extractStyleClipboard(el, node.componentName, window);
            saveStyleClipboard(clip);
            return clip;
          })()
        )
      : extractCopyableStyles(node.computedBox);
    setCopiedStyle(styles);
    setCopiedStyleSource(node.componentName);
    onToast(`Copied styles from <${node.componentName} /> (${formatShortcut('Alt+Mod+V')} to paste)`);
  }, [onToast]);

  const handlePasteStyle = useCallback(() => {
    const node = selectedNodeRef.current;
    const activeClip = loadStyleClipboard();
    const styles = activeClip ? styleClipboardToPatch(activeClip) : copiedStyle;
    if (!node || !styles || Object.keys(styles).length === 0) return;
    // Apply solely through the undoable override stylesheet so Undo never leaves orphaned inline styles.
    commitEdits((prev) => {
      let next = prev;
      for (const [k, v] of Object.entries(styles)) {
        next = upsertSessionStyle(next, node, k, v, viewportMode, snapToScale);
      }
      return next;
    });
    const el = safeQueryVreElement(node.vreId);
    if (el) {
      window.requestAnimationFrame(() => setSelectedNode(inspectElementFallback(el)));
    }
    onToast(`Pasted styles onto <${node.componentName} />`);
  }, [commitEdits, copiedStyle, inspectElementFallback, onToast, snapToScale, viewportMode]);

  const handleAlign = useCallback(
    (align: 'left' | 'center' | 'right') => {
      const node = selectedNodeRef.current;
      if (!node) return;
      const el = safeQueryVreElement(node.vreId);
      const cs = el ? getComputedStyle(el) : null;
      const parentCs = el?.parentElement ? getComputedStyle(el.parentElement) : null;
      const isFlexContainer = Boolean(cs && (cs.display.includes('flex') || cs.display.includes('grid')));
      const inFlexParent = Boolean(parentCs && parentCs.display.includes('flex'));
      const parentIsCol = Boolean(parentCs && parentCs.flexDirection.startsWith('column'));

      if (inFlexParent && parentIsCol) {
        handleStyleChange('alignSelf', align === 'left' ? 'flex-start' : align === 'center' ? 'center' : 'flex-end');
      } else if (inFlexParent && !parentIsCol) {
        handleStyleChange('marginLeft', align === 'left' ? '0px' : 'auto');
        handleStyleChange('marginRight', align === 'right' ? '0px' : 'auto');
      } else if (isFlexContainer) {
        handleStyleChange('justifyContent', align === 'left' ? 'flex-start' : align === 'center' ? 'center' : 'flex-end');
        handleStyleChange('textAlign', align);
      } else {
        handleStyleChange('textAlign', align);
        handleStyleChange('marginLeft', align === 'left' ? '0px' : 'auto');
        handleStyleChange('marginRight', align === 'right' ? '0px' : 'auto');
      }
      if (el) setSelectedNode(inspectElementFallback(el));
      onToast(`Aligned <${node.componentName} /> ${align}`);
    },
    [handleStyleChange, inspectElementFallback, onToast]
  );

  const handleTidyUp = useCallback(
    (gapPx = 12) => {
      const node = selectedNodeRef.current;
      if (!node) return;
      const snapped = Math.max(0, Math.round(gapPx / 4) * 4);
      const el = safeQueryVreElement(node.vreId);
      if (!el) {
        onToast('Could not locate selected element');
        return;
      }
      const cs = getComputedStyle(el);
      const isSelfContainer = cs.display.includes('flex') || cs.display.includes('grid');
      const target = isSelfContainer ? el : el.parentElement;
      if (!target || target === document.body || target === document.documentElement) {
        onToast('Select an item inside a section to tidy spacing');
        return;
      }
      const targetCs = getComputedStyle(target);
      if (bridgeConnected) {
        postToBridge({ source: 'morph-content-script', type: 'TIDY_UP_SIBLINGS', vreId: node.vreId, gapPx: snapped });
      }
      if (!targetCs.display.includes('flex') && !targetCs.display.includes('grid')) {
        target.style.setProperty('display', 'flex');
        target.style.setProperty('flex-direction', 'column');
      }
      target.style.setProperty('gap', `${snapped}px`);
      // Record edits when tidying the selected element itself so Undo/Export capture it
      if (isSelfContainer) {
        if (!targetCs.display.includes('flex') && !targetCs.display.includes('grid')) {
          handleStyleChange('display', 'flex');
          handleStyleChange('flexDirection', 'column');
        }
        handleStyleChange('gap', `${snapped}px`);
      }
      setSelectedNode(inspectElementFallback(el));
      recordStructuralIntent(node, 'tidy-up', [node.vreId], `Normalize sibling gap to ${snapped}px (4px Tailwind scale).`, { gapPx: snapped });
      onToast(`Tidied spacing to ${snapped}px`);
    },
    [bridgeConnected, handleStyleChange, inspectElementFallback, onToast, postToBridge, recordStructuralIntent]
  );

  const handleToggleLockVreId = useCallback(
    (vreId: string, componentName: string) => {
      setLockedNodes((prev) => {
        const isLocked = prev.some((n) => n.vreId === vreId);
        const nextLocked = !isLocked;
        setSelectedNode((cur) => (cur && cur.vreId === vreId ? { ...cur, isLocked: nextLocked } : cur));
        if (bridgeConnected) {
          postToBridge({ source: 'morph-content-script', type: 'SET_LAYER_LOCK', vreId, locked: nextLocked });
        } else {
          const el = safeQueryVreElement(vreId);
          if (el) {
            if (nextLocked) {
              el.setAttribute('data-vre-locked', 'true');
              el.style.setProperty('pointer-events', 'none', 'important');
            } else {
              el.removeAttribute('data-vre-locked');
              el.style.removeProperty('pointer-events');
            }
          }
        }
        onToast(nextLocked ? `Locked <${componentName} />` : `Unlocked <${componentName} />`);
        return nextLocked
          ? [...prev, { vreId, componentName }]
          : prev.filter((n) => n.vreId !== vreId);
      });
    },
    [bridgeConnected, onToast, postToBridge]
  );

  const handleToggleHideVreId = useCallback(
    (vreId: string, componentName: string) => {
      setHiddenNodes((prev) => {
        const isHidden = prev.some((n) => n.vreId === vreId);
        const nextHidden = !isHidden;
        setSelectedNode((cur) => (cur && cur.vreId === vreId ? { ...cur, isHidden: nextHidden } : cur));
        if (bridgeConnected) {
          postToBridge({ source: 'morph-content-script', type: 'SET_LAYER_VISIBILITY', vreId, hidden: nextHidden });
        } else {
          const el = safeQueryVreElement(vreId);
          if (el) {
            if (nextHidden) {
              el.setAttribute('data-vre-hidden', 'true');
              el.style.setProperty('opacity', '0', 'important');
              el.style.setProperty('pointer-events', 'none', 'important');
            } else {
              el.removeAttribute('data-vre-hidden');
              el.style.removeProperty('opacity');
              el.style.removeProperty('pointer-events');
            }
          }
        }
        onToast(nextHidden ? `Hidden <${componentName} />` : `Shown <${componentName} />`);
        return nextHidden
          ? [...prev, { vreId, componentName }]
          : prev.filter((n) => n.vreId !== vreId);
      });
    },
    [bridgeConnected, onToast, postToBridge]
  );

  const handleUnlockAll = useCallback(() => {
    setLockedNodes((prev) => {
      prev.forEach((item) => {
        if (bridgeConnected) {
          postToBridge({ source: 'morph-content-script', type: 'SET_LAYER_LOCK', vreId: item.vreId, locked: false });
        } else {
          const el = safeQueryVreElement(item.vreId);
          if (el) {
            el.removeAttribute('data-vre-locked');
            el.style.removeProperty('pointer-events');
          }
        }
      });
      return [];
    });
    setSelectedNode((cur) => (cur ? { ...cur, isLocked: false } : cur));
    onToast('Unlocked all layers');
  }, [bridgeConnected, onToast, postToBridge]);

  const handleShowAll = useCallback(() => {
    setHiddenNodes((prev) => {
      prev.forEach((item) => {
        if (bridgeConnected) {
          postToBridge({ source: 'morph-content-script', type: 'SET_LAYER_VISIBILITY', vreId: item.vreId, hidden: false });
        } else {
          const el = safeQueryVreElement(item.vreId);
          if (el) {
            el.removeAttribute('data-vre-hidden');
            el.style.removeProperty('opacity');
            el.style.removeProperty('pointer-events');
          }
        }
      });
      return [];
    });
    setSelectedNode((cur) => (cur ? { ...cur, isHidden: false } : cur));
    onToast('Shown all hidden layers');
  }, [bridgeConnected, onToast, postToBridge]);

  const handleToggleLock = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    handleToggleLockVreId(node.vreId, node.componentName);
  }, [handleToggleLockVreId]);

  const handleToggleHide = useCallback(() => {
    const node = selectedNodeRef.current;
    if (!node) return;
    handleToggleHideVreId(node.vreId, node.componentName);
  }, [handleToggleHideVreId]);

  const { handleSelectChild, handleSelectParent, handleSelectSibling } = useTreeNavigation({
    selectedNodeRef,
    ensureElementVreId,
    handleSelectVreId,
  });

  useCanvasShortcuts({
    active,
    showCloseConfirm,
    onDismissCloseConfirm: () => setShowCloseConfirm(false),
    hmrPrompt,
    onDismissHmrPrompt: () => setHmrPrompt(false),
    onSwitchToLens,
    shortcuts: {
    active,
    minimized,
    showCommandPalette,
    showShortcutSheet,
    showExport,
    showLayers,
    companionOpen: partnerOpen,
    rightDrawerOpen: rightDrawer !== 'none',
    activeTool,
    commentPopoverOpen,
    directPromptOpen: Boolean(directPromptNode),
    interactionMode,
    hasContextMenu: Boolean(contextMenu),
    selectedNode,
    activeEdit,
    postToBridge,
    onToggleMinimized: () => setMinimized((m) => !m),
    onToggleCommandPalette: () => {
      setShowCommandPalette((p) => {
        const next = !p;
        if (next) closeOtherFloatingSurfaces('palette');
        return next;
      });
    },
    onCloseCommandPalette: () => setShowCommandPalette(false),
    onToggleShortcutSheet: () => {
      setShowShortcutSheet((p) => {
        const next = !p;
        if (next) closeOtherFloatingSurfaces('shortcuts');
        return next;
      });
    },
    onCloseShortcutSheet: () => setShowShortcutSheet(false),
    onDiscoveryEvent: (event) => {
      if (event === 'tree-nav') retireTip('tree-nav');
      else if (event === 'peek-space' || event === 'peek-override') retireTip('peek-compare');
      else if (event === 'eyedropper') retireTip('eyedropper');
      else if (event === 'alt-redline') {
        retireTip('tree-nav');
        markChecklistStep('measuredOrMoved');
      }
    },
    onCloseContextMenu: () => setContextMenu(null),
    onCloseCommentPopover: () => setCloseCommentTrigger((t) => t + 1),
    onCloseDirectPrompt: closeDirectPrompt,
    onCloseExport: () => setShowExport(false),
    onCloseLayers: () => onChangeLeftDrawer?.('none'),
    onCloseCompanion: () => onChangeLeftDrawer?.('none'),
    onCloseRightDrawer: () => onChangeRightDrawer?.('none'),
    onDeselect: () => setSelectedNode(null),
    onToggleExport: () => {
      setShowExport((e) => {
        const next = !e;
        if (next) {
          closeOtherFloatingSurfaces('export');
          markChecklistStep('exportedPrompt');
        }
        return next;
      });
    },
    onToggleLayers: () => onChangeLeftDrawer?.(leftDrawer === 'layers' ? 'none' : 'layers'),
    onToggleWireframe: () => setWireframe((w) => !w),
    onToggleCompanion: () => {
      if (leftDrawer === 'companion') onChangeLeftDrawer?.('none');
      else openCompanionFocus();
    },
    onToggleCommentPin: () => {
      const next = activeToolRef.current === 'comment' ? 'select' : 'comment';
      switchTool(next);
      onToast(next === 'comment' ? 'Click any element to pin comment' : 'Comment Pin off');
    },
    onPeekChange,
    onOverridePeekChange,
    onSelectChild: handleSelectChild,
    onSelectParent: handleSelectParent,
    onSelectSibling: handleSelectSibling,
    onEyedropper: (target) => {
      void handleEyedropper(target);
    },
    onToggleInteractionMode: toggleInteractionMode,
    onUndo: handleUndo,
    onRedo: handleRedo,
    onDeleteSelected: handleDeleteSelected,
    onMoveOffset: (x, y) => handleMoveOffset(x, y, false),
    onSetTool: switchTool,
    onToggleDevMode: () => {
      setStudioMode((m) => (m === 'dev' ? 'design' : 'dev'));
      onChangeRightDrawer?.('inspector');
    },
    onDetachInstance: handleDetachInstance,
    onUngroup: handleUngroupWrapper,
    onGroupInFlex: () => handleGroupInFlex('row'),
    onCopyStyle: handleCopyStyle,
    onPasteStyle: handlePasteStyle,
    onToggleLock: handleToggleLock,
    onToggleHide: handleToggleHide,
    onDuplicate: () => handleDuplicate(),
    onToast,
    },
  });

  // Live React component instance sync discovery (works with both bridge rects and DOM/Fiber fallback)
  const domInstanceGroup = useMemo(() => {
    if (!selectedNode || typeof document === 'undefined') return null;
    const el = safeQueryVreElement(selectedNode.vreId);
    return discoverDomComponentInstances(document, el, selectedNode.componentName, selectedNode.vreId);
  }, [selectedNode?.vreId, selectedNode?.componentName]);

  const effectiveInstanceRects = useMemo(() => {
    if (instanceRects.length >= 2) return instanceRects;
    if (domInstanceGroup && domInstanceGroup.count >= 2) return domInstanceGroup.rects;
    return instanceRects;
  }, [domInstanceGroup, instanceRects]);

  // Multi-select live bounding boxes for unified union frame
  const multiSelectedRects = useMemo(() => {
    if (multiSelectedVreIds.length < 2 || typeof document === 'undefined') return [];
    const out: Array<{ vreId: string; rect: { top: number; left: number; width: number; height: number } }> = [];
    for (const id of multiSelectedVreIds) {
      const el = safeQueryVreElement(id);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      out.push({ vreId: id, rect: { top: r.top, left: r.left, width: r.width, height: r.height } });
    }
    return out;
  }, [multiSelectedVreIds, selectedNode?.computedBox.rect.top, selectedNode?.computedBox.rect.left]);

  const handleMatchStyles = useCallback(() => {
    const source = selectedNodeRef.current;
    if (!source || multiSelectedVreIds.length < 2) return;
    const el = safeQueryVreElement(source.vreId);
    const rawStyles =
      el && typeof window !== 'undefined'
        ? styleClipboardToPatch(extractStyleClipboard(el, source.componentName, window))
        : extractCopyableStyles(source.computedBox);
    const plan = buildMatchStylesPlan(rawStyles, multiSelectedVreIds, source.vreId);
    if (plan.length === 0) return;
    commitEdits((prev) => {
      let next = prev;
      for (const item of plan) {
        const targetEl = safeQueryVreElement(item.vreId);
        if (!targetEl) continue;
        const targetNode = inspectElementFallback(targetEl);
        for (const [prop, val] of Object.entries(item.styles)) {
          next = upsertSessionStyle(next, targetNode, prop, val, viewportMode, snapToScale);
        }
      }
      return next;
    });
    flashAppliedStatus(`Matched styles across ${plan.length + 1} elements`);
  }, [commitEdits, flashAppliedStatus, inspectElementFallback, multiSelectedVreIds, snapToScale, viewportMode]);

  const handleEqualizeGap = useCallback(() => {
    if (multiSelectedRects.length < 2) {
      handleTidyUp(12);
      return;
    }
    const eq = computeEqualizedGap(multiSelectedRects.map((m) => m.rect));
    handleTidyUp(eq.snappedPx);
    flashAppliedStatus(`Equalized gap to ${eq.snappedPx}px (${eq.tailwindClass})`);
  }, [flashAppliedStatus, handleTidyUp, multiSelectedRects]);

  const handleStartThreeDirections = useCallback(() => {
    if (!selectedNode) {
      onToast('Select a section first to try 3 directions');
      return;
    }
    const el = safeQueryVreElement(selectedNode.vreId);
    if (!el) {
      onToast('Selected element not found in live DOM');
      return;
    }
    // If an exploration is already running, restore its baseline first
    if (variantState) {
      const prevEl = safeQueryVreElement(variantState.targetVreId);
      if (prevEl) {
        const res = discardVariantExploration(variantState);
        applyVariantStylesToElement(prevEl, res.restoreStyles);
      }
    }
    const initial = startVariantExploration(
      { vreId: selectedNode.vreId, componentName: selectedNode.componentName },
      {},
      { isDarkTheme: theme !== 'light' }
    );
    const baseline = captureBaselineStyles(el, initial.variants);
    const nextState: VariantExplorationState = { ...initial, baselineStyles: baseline };
    applyVariantStylesToElement(el, getActiveVariant(nextState).cssOverrides);
    setVariantState(nextState);
    flashAppliedStatus(`Previewing 3 directions for <${selectedNode.componentName} />`, selectedNode.vreId);
  }, [flashAppliedStatus, onToast, selectedNode, theme, variantState]);

  const handleSelectVariantIndex = useCallback((index: VariantIndex) => {
    setVariantState((prev) => {
      if (!prev) return prev;
      const next = switchVariantDirection(prev, index);
      const el = safeQueryVreElement(next.targetVreId);
      if (el) {
        applyVariantStylesToElement(el, prev.baselineStyles);
        applyVariantStylesToElement(el, getActiveVariant(next).cssOverrides);
      }
      return next;
    });
  }, []);

  const handleKeepWinningVariant = useCallback(() => {
    if (!variantState) return;
    const winner = keepWinningVariant(variantState);
    const el = safeQueryVreElement(winner.targetVreId);
    const targetNode = el ? inspectElementFallback(el) : selectedNode;
    if (targetNode) {
      commitEdits((prev) => {
        let next = prev;
        for (const [prop, val] of Object.entries(winner.cssOverrides)) {
          next = upsertSessionStyle(next, targetNode, prop, val, viewportMode, snapToScale);
        }
        return next;
      }, false, `apply ${winner.label} direction to <${winner.componentName} />`);
    }
    setVariantState(null);
    flashAppliedStatus(`Kept ${winner.label} on <${winner.componentName} />`, winner.targetVreId);
  }, [commitEdits, flashAppliedStatus, inspectElementFallback, selectedNode, snapToScale, variantState, viewportMode]);

  const handleDiscardVariantExploration = useCallback(() => {
    if (!variantState) return;
    const res = discardVariantExploration(variantState);
    const el = safeQueryVreElement(res.targetVreId);
    if (el) {
      applyVariantStylesToElement(el, res.restoreStyles);
    }
    setVariantState(null);
    flashAppliedStatus('Discarded variant preview');
  }, [flashAppliedStatus, variantState]);

  const readyGateStats = useMemo(() => {
    const guardrails = computePreExportGuardrails(edits, responsiveOverflows.length, (id) =>
      safeQueryVreElement(id)
    );
    return {
      wcagIssues: guardrails.contrastIssues,
      mobileOverflows: guardrails.overflowIssues,
      snapshotArmed: true,
    };
  }, [edits, responsiveOverflows.length]);

  const { vw, vh, stickyHeaderBottom } = viewportMetrics;
  const isRightDocked = rightDrawer !== 'none' && panelWindowMode !== 'floating';
  const rightDrawerReserve = isRightDocked
    ? rightDrawer === 'system'
      ? 408
      : dockSide === 'left'
        ? 0
        : (compactMode ? 280 : 380) + 28
    : 0;
  const leftDrawerReserve =
    (showLayers ? 276 : 0) +
    (partnerOpen ? 344 : 0) +
    (isRightDocked && rightDrawer === 'inspector' && dockSide === 'left'
      ? (compactMode ? 280 : 380) + 28
      : 0);
  const safeArea = useMemo(
    () =>
      computeViewportSafeArea({
        vw,
        vh,
        stickyHeaderBottom,
        leftReserve: leftDrawerReserve,
        rightReserve: rightDrawerReserve,
        bottomReserve: 72,
      }),
    [leftDrawerReserve, rightDrawerReserve, stickyHeaderBottom, vh, vw]
  );
  const safeBounds: SafeViewportBounds = {
    left: safeArea.left,
    top: safeArea.top,
    right: safeArea.right,
    bottom: safeArea.bottom,
  };

  useEffect(() => {
    setIsInlineEditing(false);
  }, [selectedNode?.vreId]);

  useEffect(() => {
    setGlobalSafeArea(safeArea);
  }, [safeArea]);

  const {
    dockMode,
    activeTool: dockActiveTool,
    activeSubTool,
    promptComments,
    activeCommentId,
    playMode,
    setDockMode,
    setPlayMode,
    setDockFlyout,
    setStagedCount,
    setActiveCommentId,
    updatePromptComment,
    removePromptComment,
  } = useCanvasUiState();
  const [sketchClearVersion, setSketchClearVersion] = useState(0);

  const enabledPromptCommentsCount = useMemo(
    () => promptComments.filter((c) => c.text.trim().length > 0).length,
    [promptComments]
  );

  const affectedFilesCount = useMemo(() => {
    const files = new Set<string>();
    for (const ed of edits) {
      if (ed.enabled && ed.target.source_file) files.add(ed.target.source_file);
    }
    for (const c of promptComments) {
      if (c.text.trim().length > 0 && c.filePath) files.add(c.filePath);
    }
    return files.size;
  }, [edits, promptComments]);

  useEffect(() => {
    const total =
      edits.filter((e) => e.enabled).length +
      enabledPromptCommentsCount +
      acceptedCodePlans.length;
    setStagedCount(total);
  }, [acceptedCodePlans.length, edits, enabledPromptCommentsCount, setStagedCount]);

  const handleDockModeChange = useCallback(
    (nextMode: DockMode) => {
      setDockMode(nextMode);
      setSpecModeOpen(nextMode === 'code');
      if (interactionMode === 'action') {
        setInteractionMode('design');
      }
      if (nextMode === 'sketch') {
        flashAppliedStatus('Sketch mode · Draw annotations');
      } else if (nextMode === 'code') {
        flashAppliedStatus('Code mode · Spec X-Ray active');
      }
    },
    [flashAppliedStatus, interactionMode, setDockMode, setInteractionMode]
  );

  const handlePlayModeChange = useCallback(
    (enabled: boolean) => {
      setPlayMode(enabled);
      setInteractionMode(enabled ? 'action' : 'design');
      if (enabled) {
        setSpecModeOpen(false);
      } else if (dockMode === 'code') {
        setSpecModeOpen(true);
      }
    },
    [dockMode, setInteractionMode, setPlayMode]
  );

  const handleDockSubToolAction = useCallback(
    (_slot: DockSlotId, subTool: DockSubToolId) => {
      switch (subTool) {
        case 'select':
          switchTool('select');
          if (interactionMode === 'action') setInteractionMode('design');
          setPlayMode(false);
          break;
        case 'play':
          handlePlayModeChange(true);
          break;
        case 'multi-select':
          switchTool('select');
          flashAppliedStatus('Shift+Click elements to multi-select');
          break;
        case 'landmark-swap':
          if (selectedNode && isTopLevelLandmark(selectedNode)) {
            flashAppliedStatus(`Swap layout on <${selectedNode.componentName} />`);
          } else {
            flashAppliedStatus('Select a section to swap layout');
          }
          break;
        case 'ghost-blueprint':
          openCompanionFocus();
          flashAppliedStatus('Choose a blueprint in Morph');
          break;
        case 'grab-dna':
          if (onOpenSystemTab) onOpenSystemTab('design-md');
          else onSwitchToLens?.();
          flashAppliedStatus('Grabbed Section DNA in Lens');
          break;
        case 'bento-grid':
        case 'split-60-40':
        case 'minimal-stack': {
          const label =
            subTool === 'bento-grid'
              ? 'Bento Grid'
              : subTool === 'split-60-40'
                ? 'Split 60/40'
                : 'Minimal Stack';
          flashAppliedStatus(`Archetype ready: ${label}`);
          openCompanionFocus();
          break;
        }
        case 'sketch-pen':
        case 'sketch-box':
        case 'sketch-arrow':
          setSpecModeOpen(false);
          break;
        case 'inline-text':
          if (selectedNode && selectedNode.textContent !== null) {
            postToBridge({
              source: 'morph-content-script',
              type: 'START_INLINE_EDIT',
              vreId: selectedNode.vreId,
              mode: 'cursor',
            });
          } else {
            switchTool('text');
            flashAppliedStatus('Text tool active · Click copy to edit');
          }
          break;
        case 'typography-remix':
          onChangeRightDrawer?.('inspector');
          flashAppliedStatus('Typography Remix · Inspector open');
          break;
        case 'push-ide':
          if (mcpConnected) {
            closeOtherFloatingSurfaces('export');
            setExportInitialMode('diff');
            setShowExport(true);
            flashAppliedStatus(`Ready to push to ${formatIdeLabel(ideProtocol)}`);
          } else {
            void handleQuickCopyPrompt();
          }
          break;
        case 'spec-xray':
          setSpecModeOpen(true);
          setDockMode('code');
          flashAppliedStatus('Spec X-Ray enabled');
          break;
        case 'copy-diff': {
          const enabledEdits = edits.filter((e) => e.enabled);
          const diffLines = enabledEdits
            .flatMap((ed) =>
              ed.styleDeltas.map(
                (d) => `<${ed.target.component_name} /> ${d.property}: ${d.before} -> ${d.after} (${d.tailwindSuggestion})`
              )
            )
            .join('\n');
          if (diffLines) {
            void copyToClipboardSafe(diffLines).then((ok) => {
              if (ok) flashAppliedStatus('Copied CSS / Tailwind diff');
              else {
                closeOtherFloatingSurfaces('export');
                setExportInitialMode('diff');
                setShowExport(true);
              }
            });
          } else {
            closeOtherFloatingSurfaces('export');
            setExportInitialMode('diff');
            setShowExport(true);
          }
          break;
        }
        case 'pin-comment':
          switchTool('comment');
          flashAppliedStatus('Click any element to pin @morph comment');
          break;
        case 'review-snapshot': {
          const html = buildReviewSnapshotHtml({
            pageUrl: window.location.href,
            pageTitle: document.title,
            edits,
            acceptedCodePlans,
          });
          const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = `morph-review-snapshot-${Date.now()}.html`;
          a.click();
          URL.revokeObjectURL(url);
          flashAppliedStatus('Downloaded review snapshot (.html)');
          break;
        }
      }
    },
    [
      acceptedCodePlans,
      closeOtherFloatingSurfaces,
      edits,
      flashAppliedStatus,
      handlePlayModeChange,
      handleQuickCopyPrompt,
      ideProtocol,
      interactionMode,
      mcpConnected,
      onChangeRightDrawer,
      onOpenSystemTab,
      onSwitchToLens,
      openCompanionFocus,
      postToBridge,
      selectedNode,
      setDockMode,
      setInteractionMode,
      setPlayMode,
      switchTool,
    ]
  );

  // Keep dock playMode synchronized when keyboard shortcuts toggle interactionMode
  useEffect(() => {
    setPlayMode(interactionMode === 'action');
  }, [interactionMode, setPlayMode]);

  useEffect(() => {
    if (!active || minimized) return;
    const onDockKeyDown = (e: KeyboardEvent) => {
      const action = resolveDockShortcut({
        key: e.key,
        shiftKey: e.shiftKey,
        ctrlKey: e.ctrlKey,
        metaKey: e.metaKey,
        altKey: e.altKey,
        isTyping: isEventTyping(e),
        commentEditing: activeCommentId !== null,
        dockMode,
        activeTool: dockActiveTool,
        playMode: playMode || interactionMode === 'action',
      });
      if (!action) return;
      if (action.type === 'exit-play') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        handlePlayModeChange(false);
        return;
      }
      if (action.type === 'skills') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        setDockFlyout('skills');
        return;
      }
      if (action.type === 'help') {
        // Handled cleanly by StitchToolRail ? flyout / shortcut modal toggle
        return;
      }
      if (action.type === 'clear-sketch') {
        e.preventDefault();
        setSketchClearVersion((v) => v + 1);
        flashAppliedStatus('Cleared sketch canvas');
        return;
      }
      if (action.type === 'tool' && action.tool) {
        if (!e.defaultPrevented) {
          switchTool(action.tool === 'comment' ? 'comment' : action.tool === 'text' ? 'text' : 'select');
        }
        setGlobalActiveTool(action.tool);
        return;
      }
      if (action.type === 'draw-subtool' && action.drawSubTool) {
        e.preventDefault();
        setGlobalDrawSubTool(action.drawSubTool);
        setSpecModeOpen(false);
        return;
      }
      if (action.type === 'play') {
        if (e.defaultPrevented) return;
        e.preventDefault();
        handlePlayModeChange(true);
        return;
      }
      if (action.type === 'spec-xray') {
        e.preventDefault();
        setSpecModeOpen((prev) => !prev);
        return;
      }
      if (action.type === 'push-ide') {
        e.preventDefault();
        handleDockSubToolAction('code', 'push-ide');
        return;
      }
      if (action.type === 'copy-prompt') {
        e.preventDefault();
        void handleQuickCopyPrompt();
        return;
      }
      if (action.type === 'review-snapshot') {
        e.preventDefault();
        handleDockSubToolAction('comment', 'review-snapshot');
      }
    };
    window.addEventListener('keydown', onDockKeyDown);
    return () => window.removeEventListener('keydown', onDockKeyDown);
  }, [
    active,
    activeCommentId,
    dockActiveTool,
    dockMode,
    flashAppliedStatus,
    handleDockSubToolAction,
    handlePlayModeChange,
    handleQuickCopyPrompt,
    interactionMode,
    minimized,
    playMode,
    setDockFlyout,
    switchTool,
  ]);

  useEffect(() => {
    if (minimized || interactionMode === 'action') {
      setGlobalInteractionMode('play');
    } else if (isInlineEditing) {
      setGlobalInteractionMode('editing-text');
    } else if (specModeOpen) {
      setGlobalInteractionMode('spec-xray');
    } else if (selectedNode) {
      setGlobalInteractionMode('selected');
    } else {
      setGlobalInteractionMode('idle');
    }
  }, [interactionMode, isInlineEditing, minimized, selectedNode, specModeOpen]);

  if (!active) return null;

  const allPins = edits.flatMap((ed) => {
    const el = safeQueryVreElement(ed.vreId);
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

  const showMiniToolbar =
    !minimized &&
    interactionMode !== 'action' &&
    !directPromptNode &&
    Boolean(selectedNode) &&
    rightDrawer !== 'system' &&
    !showExport &&
    !showCommandPalette &&
    !showShortcutSheet &&
    !contextMenu;

  const handleShortcutAction = (action: ShortcutActionKey) => {
    switch (action) {
      case 'select-tool':
        switchTool('select');
        break;
      case 'move-tool':
        switchTool('select');
        break;
      case 'comment-tool':
        switchTool('comment');
        onToast('Click any element to pin comment');
        break;
      case 'layers':
        onChangeLeftDrawer?.(leftDrawer === 'layers' ? 'none' : 'layers');
        break;
      case 'group-flex':
        handleGroupInFlex('row');
        break;
      case 'ungroup':
        handleUngroupWrapper();
        break;
      case 'duplicate':
        handleDuplicate();
        break;
      case 'undo':
        handleUndo();
        break;
      case 'redo':
        handleRedo();
        break;
      case 'eyedropper':
        if (!selectedNode) onToast('Select an element first, then press I');
        else void handleEyedropper('auto');
        break;
      case 'eyedropper-color':
        if (!selectedNode) onToast('Select an element first, then press Shift+I');
        else void handleEyedropper('color');
        break;
      case 'delete':
        handleDeleteSelected();
        break;
      case 'pseudo-hover':
        if (!selectedNode) onToast('Select an element to pin :hover');
        else {
          setPseudoState((s) => (s === 'hover' ? 'default' : 'hover'));
          onChangeRightDrawer?.('inspector');
        }
        break;
      case 'pseudo-focus':
        if (!selectedNode) onToast('Select an element to pin :focus');
        else {
          setPseudoState((s) => (s === 'focus' ? 'default' : 'focus'));
          onChangeRightDrawer?.('inspector');
        }
        break;
      case 'override-peek':
        retireTip('peek-compare');
        onOverridePeekChange?.(true);
        window.setTimeout(() => onOverridePeekChange?.(false), 1800);
        onToast('Showing original CSS (hold \\ anytime)');
        break;
      case 'space-peek':
        retireTip('peek-compare');
        onPeekChange?.(true);
        window.setTimeout(() => onPeekChange?.(false), 1800);
        break;
      case 'wireframe':
        setWireframe((w) => !w);
        break;
      case 'viewport-mobile':
        onSetViewportMode('mobile');
        break;
      case 'viewport-tablet':
        onSetViewportMode('tablet');
        break;
      case 'companion':
        openCompanionFocus();
        break;
      case 'system':
        onSwitchToLens();
        break;
      case 'theme-remix':
        onOpenSystemTab?.('theme-remix');
        break;
      case 'dev-mode':
        setStudioMode('dev');
        onChangeRightDrawer?.('inspector');
        break;
      case 'command-palette':
        closeOtherFloatingSurfaces('palette');
        setShowCommandPalette(true);
        break;
      case 'export':
        closeOtherFloatingSurfaces('export');
        setExportInitialMode('prompt');
        setShowExport(true);
        markChecklistStep('exportedPrompt');
        break;
      case 'export-pr-card':
        closeOtherFloatingSurfaces('export');
        setExportInitialMode('prompt');
        setShowExport(true);
        markChecklistStep('exportedPrompt');
        break;
    }
  };

  const startInlineEditOnSelected = () => {
    if (!selectedNode) return;
    closeDirectPrompt();
    setIsInlineEditing(true);
    if (bridgeConnected) {
      postToBridge({ source: 'morph-content-script', type: 'START_INLINE_EDIT', vreId: selectedNode.vreId, mode: 'cursor' });
    } else {
      const el = safeQueryVreElement(selectedNode.vreId);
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

      {/* Non-blocking runtime status banners (extension updated / reconnecting / cross-origin iframe) */}
      {(contextInvalidated || bridgeStatus === 'reconnecting' || crossOriginIframeNotice) && (
        <div
          data-morph-ignore="true"
          className="pointer-events-none fixed left-1/2 top-3 z-[2147483640] flex -translate-x-1/2 flex-col items-center gap-1.5"
        >
          {contextInvalidated && (
            <div
              role="alert"
              className="morph-glass pointer-events-auto flex items-center gap-2.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3.5 py-1.5 text-[11px] font-medium text-ink shadow-lg"
            >
              <span>Morph was updated — Reload tab to reconnect</span>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="morph-press rounded-full bg-amber-500 px-2.5 py-0.5 text-[11px] font-semibold text-black hover:bg-amber-400"
              >
                Reload
              </button>
            </div>
          )}
          {!contextInvalidated && bridgeStatus === 'reconnecting' && (
            <div
              role="status"
              className="morph-glass pointer-events-auto flex items-center gap-2 rounded-full border border-[var(--morph-hairline)] px-3 py-1 text-[11px] font-medium text-ink-muted shadow"
            >
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400" />
              <span>Reconnecting…</span>
            </div>
          )}
          {crossOriginIframeNotice && (
            <div
              role="status"
              className="morph-glass pointer-events-auto flex items-center gap-2 rounded-full border border-[var(--morph-hairline)] px-3.5 py-1.5 text-[11px] font-medium text-ink shadow-lg"
            >
              <span>{crossOriginIframeNotice}</span>
              <button
                type="button"
                aria-label="Dismiss iframe notice"
                onClick={() => setCrossOriginIframeNotice(null)}
                className="rounded-full px-1.5 py-0.5 text-[11px] text-ink-muted hover:text-ink"
              >
                Dismiss
              </button>
            </div>
          )}
        </div>
      )}

      {!minimized && interactionMode !== 'action' && !playMode && (
        <SurfaceErrorBoundary name="Canvas Overlay">
        <CanvasOverlay
          highlightedInstanceRects={
            highlightInstances || editScope === 'all-instances'
              ? effectiveInstanceRects
              : []
          }
          multiSelectedRects={multiSelectedRects}
          selectedToolbarBounds={selectedToolbarBounds}
          studioMode={studioMode}
          viewportMode={viewportMode}
          hoveredNode={hoveredNode}
          selectedNode={selectedNode}
          isManipulating={isManipulating}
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
          activeTool={activeTool}
          openCommentTrigger={openCommentTrigger}
          closeCommentTrigger={closeCommentTrigger}
          onCommentOpenChange={setCommentPopoverOpen}
          hideActionBar={showMiniToolbar || rightDrawer === 'inspector'}
          onSelectBreadcrumb={handleSelectVreId}
          onResize={handleResize}
          onMoveOffset={handleMoveOffset}
          onFlexReorder={handleFlexReorder}
          onGroupedDragWarning={(parentName) =>
            onToast({
              message: `Grouped inside <${parentName} /> — ungroup to move freely`,
              tone: 'warning',
              actionLabel: 'Ungroup',
              onAction: handleUngroupWrapper,
            })
          }
          onAdjustRadius={(px, _token, transient) =>
            handleStyleChange('borderRadius', px >= 9999 ? '9999px' : `${px}px`, transient)
          }
          onAdjustPadding={(px, transient) => {
            const clamped = `${Math.max(0, Math.round(px))}px`;
            handleStyleChange('paddingTop', clamped, transient);
            handleStyleChange('paddingRight', clamped, transient);
            handleStyleChange('paddingBottom', clamped, transient);
            handleStyleChange('paddingLeft', clamped, transient);
          }}
          onAdjustGap={(px, _token, transient) =>
            handleStyleChange('gap', `${px}px`, transient)
          }
          onStartInlineEdit={startInlineEditOnSelected}
          onAddComment={(txt) => handleAddCategorizedComment(txt, 'Polish')}
          onDeleteComment={handleDeleteComment}
          onToggleResolveComment={handleToggleResolveComment}
          onCopyTailwind={() => {
            const cls = activeEdit?.styleDeltas.map((d) => d.tailwindSuggestion).join(' ') ?? '';
            if (cls) onCopyText(cls, 'Copied Tailwind deltas');
          }}
          onDeleteSelected={handleDeleteSelected}
          stagedReviewPill={
            stagedReviewFocus?.targetVreId
              ? {
                  vreId: stagedReviewFocus.targetVreId,
                  label: stagedReviewFocus.title,
                  kind: stagedReviewFocus.kind,
                  blinking: reviewBlinkActive,
                  onAccept: stagedReviewFocus.onAccept,
                  onDecline: stagedReviewFocus.onDecline,
                  onToggleBlink:
                    stagedReviewFocus.kind === 'live'
                      ? () => setReviewBlinkActive((b) => !b)
                      : undefined,
                }
              : null
          }
          safeBounds={safeBounds}
          mutatedGlowVreId={mutatedGlowVreId}
          directPromptNode={directPromptNode}
          directPromptState={directPromptState}
          directPromptScopeBadge={formatDirectPromptScopeBadge(
            multiSelectedVreIds.length,
            editScope,
            instanceRects.length
          )}
          hasAiApiKey={Boolean(effectiveAiApiKey.trim()) || aiProvider === 'custom'}
          onAiApiKeySaved={(key) => setLocalAiApiKey(key)}
          onSubmitDirectPrompt={(node, prompt, apiKeyOverride) => {
            void handleSubmitDirectPrompt(node, prompt, apiKeyOverride);
          }}
          onStopDirectPrompt={handleStopDirectPrompt}
          onUndoDirectPrompt={handleUndoDirectPrompt}
          onResetDirectPromptState={() =>
            setDirectPromptState({ phase: 'idle', appliedCount: 0, errorMessage: null })
          }
          onDismissDirectPrompt={closeDirectPrompt}
          overridePeek={overridePeek}
          onToggleOverridePeek={() => onOverridePeekChange?.(!overridePeek)}
          inlineAiRecallNudgeSeen={seenTips.includes('inline-ai-recall-nudge')}
          onInlineAiRecallNudgeShown={() => retireTip('inline-ai-recall-nudge')}
          onGestureStart={pushGestureSnapshot}
          onJumpToSource={(node) => {
            if (node.sourceLocation?.fileName) {
              setExportInitialMode('diff');
              setShowExport(true);
              onToast(`Opened source view for <${node.componentName} />`);
            } else {
              setExportInitialMode('diff');
              setShowExport(true);
            }
          }}
          onSnapGap={(_vreId, px) => {
            handleStyleChange('gap', `${px}px`);
            onToast(`Snapped gap to ${px}px`);
          }}
        />
        </SurfaceErrorBoundary>
      )}

      {!minimized && interactionMode !== 'action' && (
        <SectionMiniMapRail edits={edits} safeArea={safeArea} />
      )}

      {!minimized && interactionMode !== 'action' && !playMode && specModeOpen && (
        <SpecXRayOverlay
          active={specModeOpen}
          onCopySpec={(text, label) => onCopyText(text, label)}
        />
      )}

      {!minimized && interactionMode !== 'action' && !playMode && (
        <SketchOverlay
          active={dockActiveTool === 'draw' || dockMode === 'sketch'}
          tool={
            activeSubTool === 'sketch-box' || activeSubTool === 'sketch-arrow'
              ? (activeSubTool as SketchToolKind)
              : 'sketch-pen'
          }
          clearVersion={sketchClearVersion}
          onExit={() => handleDockModeChange('design')}
        />
      )}

      {!minimized && interactionMode !== 'action' && !playMode && (
        <PromptCommentPinsOverlay
          comments={promptComments}
          activeCommentId={activeCommentId}
          onSelectComment={setActiveCommentId}
          onSaveComment={(id, text) => {
            updatePromptComment(id, text);
            flashAppliedStatus('Saved prompt comment');
          }}
          onDeleteComment={(id) => {
            removePromptComment(id);
            flashAppliedStatus('Removed prompt comment');
          }}
        />
      )}

      {!minimized && interactionMode !== 'action' && selectedNode && isTopLevelLandmark(selectedNode) && (
        <LandmarkQuickSwapBar
          rect={selectedNode.computedBox.rect}
          toolbarRect={selectedToolbarBounds}
          safeArea={safeArea}
          componentName={selectedNode.componentName}
          onSwapLayout={(preset) => {
            const targetNode = selectedNode;
            if (preset === 'hide') {
              const batchId = `landmark-hide-${targetNode.vreId}-${Date.now()}`;
              const ops: Array<{ kind: 'hide'; vreId: string; hidden: boolean }> = [
                { kind: 'hide', vreId: targetNode.vreId, hidden: true },
              ];
              pushStructuralHistory({
                action: 'landmark-hide',
                vreId: targetNode.vreId,
                batchId,
                ops,
              });
              postToBridge({
                source: 'morph-content-script',
                type: 'APPLY_STRUCTURAL_OPS',
                batchId,
                ops,
              });
              commitEdits((prev) => {
                const updated = upsertSessionStyle(prev, targetNode, 'display', 'none', viewportMode, snapToScale);
                return updated.map((ed) =>
                  ed.vreId === targetNode.vreId ? { ...ed, deleted: true, enabled: true } : ed
                );
              }, false, `hide <${targetNode.componentName} />`);
              onToast(`Hidden <${targetNode.componentName} />`);
              return;
            }
            const styles: Record<string, string> =
              preset === 'bento'
                ? { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: '16px' }
                : preset === 'split-60-40'
                  ? { display: 'grid', gridTemplateColumns: '3fr 2fr', gap: '24px', alignItems: 'center' }
                  : { display: 'flex', flexDirection: 'column', gap: '20px', maxWidth: '720px' };
            const batchId = `landmark-swap-${targetNode.vreId}-${Date.now()}`;
            const ops: Array<{ kind: 'layout'; vreId: string; styles: Record<string, string> }> = [
              { kind: 'layout', vreId: targetNode.vreId, styles },
            ];
            pushStructuralHistory({
              action: 'landmark-swap',
              vreId: targetNode.vreId,
              batchId,
              ops,
            });
            postToBridge({
              source: 'morph-content-script',
              type: 'APPLY_STRUCTURAL_OPS',
              batchId,
              ops,
            });
            const intent = createStructuralIntent(
              'swap-component',
              [targetNode.vreId],
              `Swap <${targetNode.componentName} /> layout to ${preset}`,
              { preset }
            );
            commitEdits((prev) => {
              let next = prev;
              for (const [k, v] of Object.entries(styles)) {
                next = upsertSessionStyle(next, targetNode, k, v, viewportMode, snapToScale);
              }
              return next.map((ed) =>
                ed.vreId === targetNode.vreId
                  ? {
                      ...ed,
                      enabled: true,
                      structuralIntents: [...(ed.structuralIntents ?? []), intent],
                      updatedAt: Date.now(),
                    }
                  : ed
              );
            }, false, `swap <${targetNode.componentName} /> to ${preset}`);
            const el = safeQueryVreElement(targetNode.vreId);
            if (el) {
              window.requestAnimationFrame(() => setSelectedNode(inspectElementFallback(el)));
            }
            onToast(`Swapped <${targetNode.componentName} /> to ${preset}`);
          }}
          onTryThreeDirections={handleStartThreeDirections}
          onSkillChanged={(skill) => onToast(`Toggled skill: ${skill.name}`)}
        />
      )}

      {/* Zone 5: Inline Floating Mini-Toolbar above selected element */}
      {showMiniToolbar && selectedNode && (
        <SelectionMiniToolbar
          onBoundsChange={setSelectedToolbarBounds}
          selectedNode={selectedNode}
          designTokens={designTokens}
          editCount={activeEdit?.styleDeltas.length ?? 0}
          multiSelectedCount={multiSelectedVreIds.length}
          hasCopiedStyle={Boolean(copiedStyle)}
          copiedStyleSource={copiedStyleSource}
          inspectorOpen={rightDrawer === 'inspector'}
          companionOpen={partnerOpen}
          closePopoverTrigger={closeToolbarPopoverTrigger}
          onPopoverOpenChange={(open) => {
            if (open) {
              closeOtherFloatingSurfaces('toolbar');
              if (leftDrawer === 'companion') {
                onChangeLeftDrawer?.('none');
              }
            }
          }}
          editScope={editScope}
          safeBounds={safeBounds}
          ideProtocol={ideProtocol}
          repoPath={repoPath}
          instanceCount={effectiveInstanceRects.length}
          highlightInstances={highlightInstances || editScope === 'all-instances'}
          onToggleHighlightInstances={() => setHighlightInstances((h) => !h)}
          onEditText={startInlineEditOnSelected}
          onApplyQuickStyle={handleStyleChange}
          onResetQuickStyle={() => {
            if (!selectedNode) return;
            commitEdits((prev) => prev.filter((e) => e.vreId !== selectedNode.vreId));
            onToast(`Reset <${selectedNode.componentName} /> styles`);
          }}
          onSelectAncestor={handleSelectAncestor}
          onToggleEditScope={handleToggleEditScope}
          onCopyStyle={handleCopyStyle}
          onPasteStyle={handlePasteStyle}
          onTidyUp={handleTidyUp}
          onMatchStyles={handleMatchStyles}
          onEqualizeGap={handleEqualizeGap}
          onToggleLock={handleToggleLock}
          onToggleHide={handleToggleHide}
          onGroupInFlex={handleGroupInFlex}
          onAddNote={() => setOpenCommentTrigger((t) => t + 1)}
          sectionDnaName={sectionDna?.name ?? null}
          onMorphIntoDna={
            sectionDna && selectedNode
              ? () => {
                  const targetEl = safeQueryVreElement(selectedNode.vreId);
                  if (!targetEl) {
                    onToast('Selected element not found in live DOM');
                    return;
                  }
                  const ops = buildSectionDnaOps(targetEl, selectedNode.vreId, sectionDna);
                  postToBridge({
                    source: 'morph-content-script',
                    type: 'APPLY_STRUCTURAL_OPS',
                    batchId: `dna-${selectedNode.vreId}`,
                    ops,
                  });
                  onToast(`Morphed <${selectedNode.componentName} /> into ${sectionDna.name}`);
                }
              : undefined
          }
          onAskAgent={() => {
            if (selectedNode) openDirectPrompt(selectedNode, false);
          }}
          onOpenInspector={() => {
            setStudioMode('design');
            onChangeRightDrawer?.('inspector');
          }}
        />
      )}

      {/* Zone 2: Right Contextual Drawer — Inspector slot (mutually exclusive with System) */}
      {!minimized && rightDrawer === 'inspector' && (
        <SurfaceErrorBoundary
          name="Inspector Drawer"
          onReset={() => onChangeRightDrawer?.('none')}
        >
        <InspectorDock
          studioMode={studioMode}
          theme={theme}
          onChangeStudioMode={setStudioMode}
          onClose={() => onChangeRightDrawer?.('none')}
          selectedNode={selectedNode}
          activeEdit={activeEdit}
          edits={edits}
          acceptedCodePlans={acceptedCodePlans}
          hmrStatuses={hmrStatuses}
          designTokens={designTokens}
          dockSide={dockSide}
          compactMode={compactMode}
          snapToScale={snapToScale}
          viewportMode={viewportMode}
          onSetViewportMode={onSetViewportMode}
          splitPreview390={splitPreview390}
          onToggleSplitPreview390={() => setSplitPreview390((v) => !v)}
          ideBridgeConnected={mcpConnected}
          ideBridgeName={formatIdeLabel(ideProtocol)}
          lastPushSnapshotId={lastPushSnapshotId}
          onUndoInIde={handleUndoInIde}
          onOpenIdeConnect={() => {
            closeOtherFloatingSurfaces('export');
            setExportInitialMode('setup');
            setShowExport(true);
            onToast('Connect your IDE in Export → Connect IDE');
          }}
          onPushEditsToIde={() => {
            const activeCount = edits.filter((e) => e.enabled).length;
            if (activeCount === 0) {
              onToast('No active edits to push');
              return;
            }
            if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
              void Promise.resolve(
                chrome.runtime.sendMessage({
                  type: 'PUSH_WS_MCP',
                  payload: { type: 'EDITS_PUSH', edits: edits.filter((e) => e.enabled) },
                })
              );
            }
            onToast(`Pushed ${activeCount} edit${activeCount === 1 ? '' : 's'} to IDE`);
          }}
          onAutoReflowMobile={() => {
            const plan = buildMobileReflowPlan(document, window, 16);
            if (plan.length === 0) {
              onToast('No mobile overflow or crushed grids detected');
              return;
            }
            const ops = plan
              .filter((r) => Boolean(r.vreId))
              .map((r) => ({
                kind: 'layout' as const,
                vreId: r.vreId!,
                styles: r.cssOverrides,
              }));
            if (ops.length > 0) {
              postToBridge({
                source: 'morph-content-script',
                type: 'APPLY_STRUCTURAL_OPS',
                batchId: `mobile-reflow-${Date.now().toString(36)}`,
                ops,
              });
            }
            onToast(`Applied ${plan.length} mobile reflow fix${plan.length === 1 ? '' : 'es'}`);
          }}
          pseudoState={pseudoState}
          onChangePseudoState={setPseudoState}
          panelWindowMode={panelWindowMode}
          activeTool={activeTool}
          floatingBounds={floatingBounds}
          ideProtocol={ideProtocol}
          repoPath={repoPath}
          instanceCount={instanceRects.length}
          highlightInstances={highlightInstances}
          onToggleHighlightInstances={() => setHighlightInstances((h) => !h)}
          staleNodeReason={staleNodeReason}
          onClearSelection={() => {
            setSelectedNode(null);
            setStaleNodeReason(null);
          }}
          onUndoLastEdit={handleUndo}
          onToggleWindowMode={() => onToggleWindowMode?.()}
          onRequestFloat={() => {
            if (panelWindowMode !== 'floating') onToggleWindowMode?.();
          }}
          onSaveFloatingBounds={(bounds) => onSaveFloatingBounds?.(bounds)}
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
          onStyleChange={(prop, val) => handleStyleChange(prop, val, false)}
          onResetProperty={handleResetProperty}
          onLoadFont={(family) => postToBridge({ source: 'morph-content-script', type: 'LOAD_FONT', fontFamily: family })}
          onResetSelected={() => {
            if (!selectedNode) return;
            commitEdits((prev) => prev.filter((e) => e.vreId !== selectedNode.vreId));
            onToast('Reset component overrides');
          }}
          onToggleEditEnabled={(id) =>
            commitEdits((prev) => prev.map((e) => (e.id === id ? { ...e, enabled: !e.enabled } : e)))
          }
          onRemoveEdit={(id) => commitEdits((prev) => prev.filter((e) => e.id !== id))}
          onRemoveCodePlan={handleRemoveCodePlan}
          onClearAllEdits={() => {
            const count = editsRef.current.length;
            if (count === 0) return;
            onPushUndoSnapshotRef.current?.();
            commitEdits(() => [], false, `Cleared ${count} edit${count === 1 ? '' : 's'}`);
            onSyncOverrideRules([]);
            onToast({
              message: `Cleared ${count} edit${count === 1 ? '' : 's'} · Undo`,
              tone: 'info',
              actionLabel: 'Undo',
              onAction: () => {
                handleUndo();
              },
              durationMs: 5000,
            });
          }}
          onSelectEdit={handleSelectVreId}
          onReviewPage={handleReviewPageWithAi}
        />
        </SurfaceErrorBoundary>
      )}

      {!minimized && showLayers && (
        <SurfaceErrorBoundary
          name="Layers Drawer"
          onReset={() => onChangeLeftDrawer?.('none')}
        >
        <LayersDrawer
          selectedNode={selectedNode}
          edits={edits}
          lockedNodes={lockedNodes}
          hiddenNodes={hiddenNodes}
          onSelectVreId={handleSelectVreId}
          onToggleLockVreId={handleToggleLockVreId}
          onToggleHideVreId={handleToggleHideVreId}
          onUnlockAll={handleUnlockAll}
          onShowAll={handleShowAll}
          onClose={() => onChangeLeftDrawer?.('none')}
        />
        </SurfaceErrorBoundary>
      )}

      {!minimized && (
        <>
          <DesignDiffOverlay
            diff={designDiff}
            onChangeSplit={(splitPercent) =>
              setDesignDiff((prev) => (prev ? { ...prev, splitPercent } : prev))
            }
          />

          {/* Zone 4: Quiet Left AI Companion (Stitch x Floto @mention Design Partner) */}
          <SurfaceErrorBoundary
            name="AI Companion"
            onReset={() => onChangeLeftDrawer?.('none')}
          >
          <StitchCompanion
            open={partnerOpen}
            onOpen={openCompanionFocus}
            onClose={() => onChangeLeftDrawer?.('none')}
            selectedNode={selectedNode}
            activeTool={activeTool}
            dockSide={dockSide}
            theme={theme}
            aiProvider={aiProvider}
            aiApiKey={effectiveAiApiKey}
            onAiApiKeySaved={(key) => setLocalAiApiKey(key)}
            onTryThreeDirections={handleStartThreeDirections}
            generating={generatingVariants}
            designDiff={designDiff}
            openReviewTrigger={openReviewTrigger}
            wholeSiteReviewTrigger={wholeSiteReviewTrigger}
            externalDraftTrigger={externalDraftTrigger}
            streamingPreviewText={streamingPreviewText}
            onRegenerateBlueprint={async (card, brief, customNote) => {
              const res = await regenerateBlueprintCard({
                card,
                brief,
                customNote,
                settings: { aiProvider, aiApiKey, aiModel, aiBaseUrl },
              });
              onToast({
                message:
                  res.source === 'server'
                    ? 'Blueprint updated with Gemini'
                    : res.error
                      ? `Updated locally (${res.error})`
                      : 'Blueprint refined locally',
                tone: res.source === 'server' ? 'success' : 'info',
              });
              return res.card;
            }}
            responsiveOverflowCount={responsiveOverflows.length}
            onFixMobileOverflows={handleFixMobileOverflows}
            regressionNotice={agentChoreographer.regressionNotice}
            onDismissRegression={agentChoreographer.dismissRegression}
            onFixRegression={(prompt) => {
              agentChoreographer.dismissRegression();
              openCompanionFocus();
              externalDraftSeqRef.current += 1;
              setExternalDraftTrigger({
                id: externalDraftSeqRef.current,
                text: prompt,
                autoSubmit: true,
              });
            }}
            aiPhase={agentChoreographer.aiPhase}
            aiErrorMessage={agentChoreographer.aiError?.userMessage ?? null}
            aiRetryAfterMs={agentChoreographer.aiError?.retryAfterMs}
            partialApplyMessage={agentChoreographer.partialMessage}
            onStopAiRun={agentChoreographer.abortActiveRun}
            onRevertAiBatch={agentChoreographer.undoAll}
            onDismissAiState={agentChoreographer.clearAiExecutionState}
            getHmrStatus={getHmrStatus}
            onSaveScreenshotAsDesignMd={async (image, tier: GeminiModelTier) => {
              const extracted = await extractDesignMdFromScreenshot({
                dataUrl: image.dataUrl,
                fileName: image.fileName,
                settings: { aiProvider, aiApiKey, aiModel, aiBaseUrl },
                tier,
              });
              const parsed = parseDesignMdTokens(extracted.rawMarkdown);
              onImportDesignMd?.({
                fileName: extracted.fileName,
                rawMarkdown: extracted.rawMarkdown,
                parsed,
              });
              return {
                fileName: extracted.fileName,
                colorCount: parsed.colors.length,
                fontCount: parsed.fonts.length,
                source: extracted.source,
              };
            }}
            onHighlightSection={(vreId?: string) => {
              if (typeof document === 'undefined') return;
              const reduced =
                typeof window !== 'undefined' &&
                typeof window.matchMedia === 'function' &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;
              if (reduced) return;
              const target = vreId
                ? safeQueryVreElement(vreId)
                : document.querySelector<HTMLElement>('main, section, header');
              if (!target) return;
              const prevShadow = target.style.boxShadow;
              const prevTransition = target.style.transition;
              target.style.transition = prevTransition
                ? `${prevTransition}, box-shadow 220ms ease`
                : 'box-shadow 220ms ease';
              target.style.boxShadow =
                '0 0 0 2px rgba(37, 99, 235, 0.65), 0 0 0 6px rgba(37, 99, 235, 0.14)';
              window.setTimeout(() => {
                target.style.boxShadow = prevShadow;
                window.setTimeout(() => {
                  target.style.transition = prevTransition;
                }, 220);
              }, 450);
            }}
            onUndoLast={() => {
              const lastAi = lastAiAppliedStylesRef.current.pop();
              handleUndo();
              if (lastAi) {
                setAiTouchedMap((prev) => {
                  if (!(lastAi.vreId in prev)) return prev;
                  const next = { ...prev };
                  delete next[lastAi.vreId];
                  return next;
                });
                recordRejectedTasteFeedback(lastAi.styles, lastAi.label);
              }
            }}
            onPreviewDirectorPatch={(patch: LiveDesignPatch | null) => {
              const baseRules = buildOverrideRulesFromSessions(edits);
              if (!patch) {
                onSyncOverrideRules(baseRules, { transient: true });
                return;
              }
              const isCtaPatch =
                patch.id === 'patch-optical-rhythm' ||
                patch.id === 'patch-tap-target' ||
                /cta|button/i.test(patch.title);
              const fallbackEl = isCtaPatch
                ? document.querySelector<HTMLElement>('main button, main a[href], button')
                : document.querySelector<HTMLElement>('main h1, h1, main button, button');
              const targetVreId =
                patch.targetVreId ||
                selectedNode?.vreId ||
                fallbackEl?.getAttribute('data-vre-id') ||
                undefined;
              if (!targetVreId) return;
              const existingRule = baseRules.find((r) => r.vreId === targetVreId);
              onSyncOverrideRules(
                [
                  ...baseRules.filter((r) => r.vreId !== targetVreId),
                  {
                    vreId: targetVreId,
                    styles: { ...(existingRule?.styles ?? {}), ...patch.cssOverrides },
                  },
                ],
                { transient: true }
              );
            }}
            directorVerificationNotes={directorVerificationNotes}
            exportQueueCount={exportQueueCount}
            acceptedCodePlanIds={acceptedCodePlanIds}
            onAcceptCodePlan={handleAcceptCodePlan}
            onHoverCodePlan={setHoveredCodePlan}
            autoStageSafeFixes={autoStageSafeFixes}
            aiAutonomyMode={aiAutonomyMode}
            onChangeAiAutonomyMode={onChangeAiAutonomyMode}
            onStartAutopilotPlan={agentChoreographer.startPlan}
            choreographerAppliedIds={choreographerAppliedIdSet}
            onStageReviewFocus={setStagedReviewFocus}
            onApplyDirectorPatch={async (patch: LiveDesignPatch): Promise<boolean> => {
              if (patch.needsTarget) {
                onToast({ message: `Pick an element first for "${patch.title}"`, tone: 'warning' });
                return false;
              }
              const isTapTargetPatch =
                patch.id === 'patch-tap-target' ||
                /tap-target|tap target|fitts|hit target/i.test(`${patch.id} ${patch.lawBadge} ${patch.title}`);
              const isCtaPatch =
                patch.id === 'patch-optical-rhythm' ||
                isTapTargetPatch ||
                /cta|button/i.test(patch.title);
              const targetVreId = patch.targetVreId || (isCtaPatch ? undefined : selectedNode?.vreId);
              const fallbackEl = !targetVreId
                ? isCtaPatch
                  ? document.querySelector<HTMLElement>('main button, main a[href], button')
                  : document.querySelector<HTMLElement>('main h1, h1, main section, main')
                : null;
              const targetEl = targetVreId
                ? safeQueryVreElement(targetVreId)
                : fallbackEl;
              const node =
                selectedNode && targetVreId && selectedNode.vreId === targetVreId
                  ? selectedNode
                  : targetEl
                    ? inspectElementFallback(targetEl)
                    : selectedNode;
              if (!node) {
                onToast({ message: `No live DOM target found for "${patch.title}"`, tone: 'warning' });
                return false;
              }
              if (targetEl && !targetEl.getAttribute('data-vre-id')) {
                targetEl.setAttribute('data-vre-id', node.vreId);
              }
              const healed = targetEl
                ? autoHealCssOverrides(patch.cssOverrides, targetEl)
                : { cssOverrides: { ...patch.cssOverrides } };
              const baseline: DirectorPatchBaseline | undefined = targetEl
                ? measureDirectorPatchBaseline(targetEl)
                : undefined;
              const finalOverrides: Record<string, string> = { ...healed.cssOverrides };
              if (isTapTargetPatch) {
                finalOverrides.display = 'inline-flex';
                finalOverrides.alignItems = 'center';
                finalOverrides.minHeight = '44px';
                if (baseline && baseline.heightPx < 44) {
                  finalOverrides.height = 'auto';
                }
                if (targetEl && typeof window !== 'undefined') {
                  const maxH = parseFloat(window.getComputedStyle(targetEl).maxHeight);
                  if (Number.isFinite(maxH) && maxH < 44) {
                    finalOverrides.maxHeight = 'none';
                  }
                }
              }

              let nextEditsSnapshot: EditSession[] = edits;
              for (const [k, v] of Object.entries(finalOverrides)) {
                nextEditsSnapshot = upsertSessionStyle(
                  nextEditsSnapshot,
                  node,
                  k,
                  v,
                  viewportMode,
                  snapToScale
                );
              }
              commitEdits((prev) => {
                let next = prev;
                for (const [k, v] of Object.entries(finalOverrides)) {
                  next = upsertSessionStyle(next, node, k, v, viewportMode, snapToScale);
                }
                return next;
              });
              onSyncOverrideRules(buildOverrideRulesFromSessions(nextEditsSnapshot), { transient: true });

              await new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
              );

              const verdict = targetEl
                ? verifyAppliedLivePatch(targetEl, { ...patch, cssOverrides: finalOverrides }, baseline)
                : { ok: true, note: 'Verified · Applied' };

              if (!verdict.ok) {
                popUndo();
                setDirectorVerificationNotes((prev) => {
                  if (!(patch.id in prev)) return prev;
                  const next = { ...prev };
                  delete next[patch.id];
                  return next;
                });
                onToast({
                  message: `Rolled back "${patch.title}" — ${verdict.reason || 'verification check failed'}`,
                  tone: 'warning',
                });
                return false;
              }

              if (verdict.note) {
                setDirectorVerificationNotes((prev) => ({ ...prev, [patch.id]: verdict.note! }));
              }
              onToast({
                message: verdict.note
                  ? `Applied "${patch.title}" (${verdict.note})`
                  : `Applied "${patch.title}" (${patch.lawBadge})`,
                tone: 'success',
              });
              return true;
            }}
            onApplyAllDirectorPatches={async (patches: LiveDesignPatch[]): Promise<string[]> => {
              const resolved: Array<{
                patch: LiveDesignPatch;
                node: FiberNodeInfo;
                targetEl: HTMLElement | null;
                cssOverrides: Record<string, string>;
                baseline?: DirectorPatchBaseline;
              }> = [];
              for (const patch of patches) {
                if (patch.needsTarget) continue;
                const isTapTargetPatch =
                  patch.id === 'patch-tap-target' ||
                  /tap-target|tap target|fitts|hit target/i.test(`${patch.id} ${patch.lawBadge} ${patch.title}`);
                const isCtaPatch =
                  patch.id === 'patch-optical-rhythm' ||
                  isTapTargetPatch ||
                  /cta|button/i.test(patch.title);
                const targetVreId = patch.targetVreId || (isCtaPatch ? undefined : selectedNode?.vreId);
                const fallbackEl = !targetVreId
                  ? isCtaPatch
                    ? document.querySelector<HTMLElement>('main button, main a[href], button')
                    : document.querySelector<HTMLElement>('main h1, h1, main section, main')
                  : null;
                const targetEl = targetVreId
                  ? safeQueryVreElement(targetVreId)
                  : fallbackEl;
                const node =
                  selectedNode && targetVreId && selectedNode.vreId === targetVreId
                    ? selectedNode
                    : targetEl
                      ? inspectElementFallback(targetEl)
                      : selectedNode;
                if (!node) continue;
                if (targetEl && !targetEl.getAttribute('data-vre-id')) {
                  targetEl.setAttribute('data-vre-id', node.vreId);
                }
                const healed = targetEl
                  ? autoHealCssOverrides(patch.cssOverrides, targetEl)
                  : { cssOverrides: { ...patch.cssOverrides } };
                const baseline = targetEl ? measureDirectorPatchBaseline(targetEl) : undefined;
                const finalOverrides: Record<string, string> = { ...healed.cssOverrides };
                if (isTapTargetPatch) {
                  finalOverrides.display = 'inline-flex';
                  finalOverrides.alignItems = 'center';
                  finalOverrides.minHeight = '44px';
                  if (baseline && baseline.heightPx < 44) {
                    finalOverrides.height = 'auto';
                  }
                  if (targetEl && typeof window !== 'undefined') {
                    const maxH = parseFloat(window.getComputedStyle(targetEl).maxHeight);
                    if (Number.isFinite(maxH) && maxH < 44) {
                      finalOverrides.maxHeight = 'none';
                    }
                  }
                }
                resolved.push({ patch, node, targetEl, cssOverrides: finalOverrides, baseline });
              }
              if (resolved.length === 0) {
                onToast({ message: 'No live DOM targets found for safe fixes', tone: 'warning' });
                return [];
              }
              let nextEditsSnapshot: EditSession[] = edits;
              for (const entry of resolved) {
                for (const [k, v] of Object.entries(entry.cssOverrides)) {
                  nextEditsSnapshot = upsertSessionStyle(
                    nextEditsSnapshot,
                    entry.node,
                    k,
                    v,
                    viewportMode,
                    snapToScale
                  );
                }
              }
              commitEdits((prev) => {
                let next = prev;
                for (const entry of resolved) {
                  for (const [k, v] of Object.entries(entry.cssOverrides)) {
                    next = upsertSessionStyle(next, entry.node, k, v, viewportMode, snapToScale);
                  }
                }
                return next;
              });
              onSyncOverrideRules(buildOverrideRulesFromSessions(nextEditsSnapshot), { transient: true });

              await new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
              );

              const passedEntries: typeof resolved = [];
              const rolledBackEntries: Array<{ title: string; reason: string; id: string }> = [];
              const nextNotes: Record<string, string> = {};

              for (const entry of resolved) {
                const verdict = entry.targetEl
                  ? verifyAppliedLivePatch(
                      entry.targetEl,
                      { ...entry.patch, cssOverrides: entry.cssOverrides },
                      entry.baseline
                    )
                  : { ok: true, note: 'Verified · Applied' };
                if (verdict.ok) {
                  passedEntries.push(entry);
                  if (verdict.note) nextNotes[entry.patch.id] = verdict.note;
                } else {
                  rolledBackEntries.push({
                    id: entry.patch.id,
                    title: entry.patch.title,
                    reason: verdict.reason || 'verification check failed',
                  });
                }
              }

              if (rolledBackEntries.length > 0) {
                popUndo();
                if (passedEntries.length > 0) {
                  commitEdits((prev) => {
                    let next = prev;
                    for (const entry of passedEntries) {
                      for (const [k, v] of Object.entries(entry.cssOverrides)) {
                        next = upsertSessionStyle(next, entry.node, k, v, viewportMode, snapToScale);
                      }
                    }
                    return next;
                  });
                }
                setDirectorVerificationNotes((prev) => {
                  const next = { ...prev, ...nextNotes };
                  for (const rb of rolledBackEntries) delete next[rb.id];
                  return next;
                });
                const firstRb = rolledBackEntries[0];
                const rbSuffix =
                  rolledBackEntries.length > 1
                    ? ` (+${rolledBackEntries.length - 1} more)`
                    : '';
                onToast({
                  message:
                    passedEntries.length > 0
                      ? `Applied ${passedEntries.length} verified fix${passedEntries.length === 1 ? '' : 'es'}; rolled back "${firstRb.title}"${rbSuffix} — ${firstRb.reason}`
                      : `Rolled back "${firstRb.title}"${rbSuffix} — ${firstRb.reason}`,
                  tone: 'warning',
                });
                return passedEntries.map((e) => e.patch.id);
              }

              setDirectorVerificationNotes((prev) => ({ ...prev, ...nextNotes }));
              onToast({
                message: `Verified & applied ${passedEntries.length} safe fix${passedEntries.length === 1 ? '' : 'es'} (Cmd+Z to undo)`,
                tone: 'success',
              });
              return passedEntries.map((e) => e.patch.id);
            }}
            onOpenSourceFile={(filePath: string) => {
              const uri = buildIdeOpenUrl(filePath, null, ideProtocol, repoPath);
              if (uri && typeof document !== 'undefined') {
                const a = document.createElement('a');
                a.href = uri;
                a.style.display = 'none';
                document.body.appendChild(a);
                a.click();
                a.remove();
                onToast({
                  message: `Opening ${filePath} in ${formatIdeLabel(ideProtocol)}`,
                  tone: 'info',
                });
                return;
              }
              onCopyText(filePath, `Copied ${filePath}`);
            }}
            onUpdateDesignDiff={(patch) => {
              if (patch === null) {
                setDesignDiff(null);
                return;
              }
              setDesignDiff((prev) => {
                if (!prev) {
                  if (!patch.imageDataUrl) return null;
                  return {
                    imageDataUrl: patch.imageDataUrl,
                    fileName: patch.fileName,
                    mode: patch.mode ?? 'opacity',
                    opacity: patch.opacity ?? 50,
                    splitPercent: patch.splitPercent ?? 50,
                    offsetX: patch.offsetX ?? 0,
                    offsetY: patch.offsetY ?? 0,
                  };
                }
                return { ...prev, ...patch };
              });
            }}
            onPreviewStyleVariant={(variant: StyleVariantCandidate | null) => {
              if (!selectedNode) return;
              if (!variant) {
                onSyncOverrideRules(buildOverrideRulesFromSessions(edits), { transient: true });
                return;
              }
              const childPatches = variant.childPatches ?? [];
              const affectedIds = new Set<string>([selectedNode.vreId]);
              for (const cp of childPatches) {
                if (cp.vreId && Object.keys(cp.cssOverrides).length > 0) affectedIds.add(cp.vreId);
              }
              const nextRules = buildOverrideRulesFromSessions(edits).filter(
                (r) => !affectedIds.has(r.vreId)
              );
              nextRules.push({ vreId: selectedNode.vreId, styles: variant.cssOverrides });
              for (const cp of childPatches) {
                if (cp.vreId && Object.keys(cp.cssOverrides).length > 0) {
                  nextRules.push({ vreId: cp.vreId, styles: cp.cssOverrides });
                }
              }
              onSyncOverrideRules(nextRules, { transient: true });
            }}
            onApplyStyleVariant={(variant: StyleVariantCandidate) => {
              if (!selectedNode) return;
              const childPatches = variant.childPatches ?? [];
              const targetEl = safeQueryVreElement(selectedNode.vreId);
              const useBatch = lastBatchScopeRef.current || editScope === 'all-instances';
              const siblingEls = useBatch
                ? findMatchingSiblings(targetEl, selectedNode.componentName)
                : [];
              const siblingVreIds = siblingEls.map((el) => ensureElementVreId(el));
              const healedVariant = targetEl
                ? autoHealCssOverrides(variant.cssOverrides, targetEl)
                : { cssOverrides: variant.cssOverrides, healedReasons: [] };
              const finalOverrides = healedVariant.cssOverrides;

              commitEdits((prev) => {
                let next = prev;
                for (const [k, v] of Object.entries(finalOverrides)) {
                  next = upsertSessionStyle(next, selectedNode, k, v, viewportMode, snapToScale);
                }
                if (siblingVreIds.length > 0) {
                  const idx = next.findIndex((e) => e.vreId === selectedNode.vreId);
                  if (idx >= 0) {
                    next = next.slice();
                    next[idx] = {
                      ...next[idx],
                      applyScope: 'all_instances',
                      batchSiblingVreIds: Array.from(
                        new Set([...(next[idx].batchSiblingVreIds ?? []), ...siblingVreIds])
                      ),
                    };
                  }
                }
                for (const cp of childPatches) {
                  if (!cp.vreId) continue;
                  const childEl = safeQueryVreElement(cp.vreId);
                  if (!childEl) continue;
                  const childNode = inspectElementFallback(childEl);
                  for (const [k, v] of Object.entries(cp.cssOverrides)) {
                    next = upsertSessionStyle(next, childNode, k, v, viewportMode, snapToScale);
                  }
                  if (cp.textOverride) {
                    const prevText = childNode.textContent ?? '';
                    const idx = next.findIndex((e) => e.vreId === childNode.vreId);
                    if (idx >= 0) {
                      next = next.slice();
                      next[idx] = {
                        ...next[idx],
                        enabled: true,
                        textDelta: { before: next[idx].textDelta?.before ?? prevText, after: cp.textOverride },
                        updatedAt: Date.now(),
                      };
                    } else {
                      next = [
                        ...next,
                        {
                          id: `ed_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                          vreId: childNode.vreId,
                          enabled: true,
                          target: {
                            component_name: childNode.componentName,
                            source_file: childNode.sourceLocation?.fileName ?? null,
                            source_line: childNode.sourceLocation?.lineNumber ?? null,
                            fallback_selector: childNode.fallbackSelector,
                            props_context: childNode.propsSnapshot,
                          },
                          userIntentNote: `Refined via "${variant.label}" (${cp.slot})`,
                          textDelta: { before: prevText, after: cp.textOverride },
                          styleDeltas: [],
                          layoutReorder: null,
                          motionSpec: null,
                          overrides: {},
                          baselineBox: childNode.computedBox,
                          updatedAt: Date.now(),
                        },
                      ];
                    }
                  }
                }
                return next;
              });
              for (const cp of childPatches) {
                if (cp.vreId && cp.textOverride) {
                  postToBridge({
                    source: 'morph-content-script',
                    type: 'APPLY_TEXT',
                    vreId: cp.vreId,
                    text: cp.textOverride,
                  });
                }
              }
              registerExpectation({
                id: variant.id,
                vreId: selectedNode.vreId,
                selector: selectedNode.fallbackSelector,
                expectedStyles: variant.cssOverrides,
              });
              if (typeof window !== 'undefined') {
                void recordTasteSignal(window.location.hostname, {
                  kind: 'styles',
                  styles: variant.cssOverrides,
                });
              }
              const count = childPatches.length;
              const mergedReasons = Array.from(
                new Set([...(variant.healedReasons ?? []), ...healedVariant.healedReasons])
              );
              const healNote =
                mergedReasons.length > 0
                  ? ` · auto-fixed ${mergedReasons.join(', ')}`
                  : '';
              onToast(
                siblingVreIds.length > 0
                  ? `Updated <${selectedNode.componentName} /> + ${siblingVreIds.length} sibling${siblingVreIds.length === 1 ? '' : 's'}${healNote}`
                  : count > 0
                    ? `Applied "${variant.label}" (+${count} child slot${count === 1 ? '' : 's'})${healNote}`
                    : `Applied "${variant.label}" variant${healNote}`
              );
            }}
            onPreviewCopyRewrite={(text: string | null) => {
              if (!selectedNode) return;
              const el = safeQueryVreElement(selectedNode.vreId);
              if (text === null) {
                const restore = previewTextRestoreRef.current;
                if (restore && restore.vreId === selectedNode.vreId) {
                  if (bridgeConnected) {
                    postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId: restore.vreId, text: restore.text });
                  } else if (el) {
                    el.textContent = restore.text;
                  }
                }
                previewTextRestoreRef.current = null;
                return;
              }
              if (!previewTextRestoreRef.current) {
                previewTextRestoreRef.current = {
                  vreId: selectedNode.vreId,
                  text: el?.textContent ?? selectedNode.textContent ?? '',
                };
              }
              if (bridgeConnected) {
                postToBridge({ source: 'morph-content-script', type: 'APPLY_TEXT', vreId: selectedNode.vreId, text });
              } else if (el) {
                el.textContent = text;
              }
            }}
            onApplyCopyRewrite={(rw: CopyRewriteCandidate) => {
              if (!selectedNode) return;
              previewTextRestoreRef.current = null;
              handleTextChange(rw.text);
              registerExpectation({
                id: rw.id,
                vreId: selectedNode.vreId,
                selector: selectedNode.fallbackSelector,
                expectedText: rw.text,
              });
              onToast(`Applied ${rw.tone} copy`);
            }}
            onPreviewFixItem={(item: CompanionFixItem | null) => {
              if (!item) {
                onSyncOverrideRules(buildOverrideRulesFromSessions(edits), { transient: true });
                const restore = previewTextRestoreRef.current;
                if (restore) {
                  const el = safeQueryVreElement(restore.vreId);
                  if (el) el.textContent = restore.text;
                  previewTextRestoreRef.current = null;
                }
                return;
              }
              const targetVreId = item.vreId || selectedNode?.vreId;
              if (!targetVreId) return;
              if (item.cssOverrides) {
                onSyncOverrideRules(
                  [
                    ...buildOverrideRulesFromSessions(edits).filter((r) => r.vreId !== targetVreId),
                    { vreId: targetVreId, styles: item.cssOverrides },
                  ],
                  { transient: true }
                );
              }
              if (item.textOverride) {
                const el = safeQueryVreElement(targetVreId);
                if (el) {
                  if (!previewTextRestoreRef.current) {
                    previewTextRestoreRef.current = { vreId: targetVreId, text: el.textContent ?? '' };
                  }
                  el.textContent = item.textOverride;
                }
              }
            }}
            onApplyFixItem={(item: CompanionFixItem) => {
              const targetVreId = item.vreId || selectedNode?.vreId;
              const targetEl = targetVreId
                ? safeQueryVreElement(targetVreId)
                : null;
              const node =
                selectedNode && selectedNode.vreId === targetVreId
                  ? selectedNode
                  : targetEl
                    ? inspectElementFallback(targetEl)
                    : selectedNode;
              previewTextRestoreRef.current = null;
              if (item.ariaLabel && targetEl) {
                targetEl.setAttribute('aria-label', item.ariaLabel);
              }
              if (item.textOverride && node) {
                handleTextChange(item.textOverride);
              }
              if (item.cssOverrides && node) {
                commitEdits((prev) => {
                  let next = prev;
                  for (const [k, v] of Object.entries(item.cssOverrides!)) {
                    next = upsertSessionStyle(next, node, k, v, viewportMode, snapToScale);
                  }
                  return next;
                });
              }
              registerExpectation({
                id: item.id,
                vreId: targetVreId,
                selector: node?.fallbackSelector,
                expectedStyles: item.cssOverrides,
                expectedText: item.textOverride,
              });
              onToast(`Applied fix · ${item.title}`);
            }}
            onSubmitPartnerTurn={async (submission: CompanionSubmission): Promise<CompanionTurnPayload> => {
              const { action, cleanedPrompt, pastedImage, referenceRestyle, borrowStyleOnly, geminiModelTier } = submission;
              if (action === 'review' || action === 'diff') {
                retireTip('companion-mentions');
              }
              const isWholeSiteTarget =
                action === 'review' && (submission.forceWholePageReview || !selectedNode);
              const resolvedModel =
                aiProvider === 'gemini'
                  ? resolveGeminiModelForTier(geminiModelTier ?? (isWholeSiteTarget ? 'deep' : 'fast'))
                  : aiModel;
              const activeSettings = { aiProvider, aiApiKey, aiModel: resolvedModel, aiBaseUrl };
              const tasteInstruction = buildTrainedAiInstruction(tasteProfile);
              const targetEl = selectedNode
                ? safeQueryVreElement(selectedNode.vreId)
                : null;
              const isBatchIntent =
                detectBatchScopeIntent(cleanedPrompt) || editScope === 'all-instances';
              lastBatchScopeRef.current = isBatchIntent;

              let reply = '';
              let appliedSummary: string | undefined;
              let tailwindClasses: string[] = [];
              let styleVariants: StyleVariantCandidate[] | undefined;
              let copyRewrites: CopyRewriteCandidate[] | undefined;
              let fixItems: CompanionFixItem[] = [];
              let showDiffControls = false;
              let canUndo = false;
              let directorPlan: SiteDesignDirectorPlan | undefined;
              let directorAuditScore: number | null | undefined;
              let directorBrief: WholeSiteBrief | undefined;
              let agentTrace: string[] = [];
              let isWholeSiteReviewTurn = false;
              let aiSource: AiResultSource | undefined;
              let fallbackReason: string | undefined;

              const needsNetwork =
                aiProvider !== 'none' && (action === 'style' || action === 'copy' || action === 'review');
              if (needsNetwork) setGeneratingVariants(true);

              try {
                if (action === 'style') {
                  let siblingCount = 0;
                  if (selectedNode && !referenceRestyle) {
                    const parsed = parseDesignIntentToCss(cleanedPrompt, selectedNode);
                    if (parsed.confidence !== 'none') {
                      const siblingVreIds = isBatchIntent
                        ? findMatchingSiblings(targetEl, selectedNode.componentName).map((el) =>
                            ensureElementVreId(el)
                          )
                        : [];
                      siblingCount = siblingVreIds.length;
                      commitEdits((prev) => {
                        let next = prev;
                        for (const [prop, val] of Object.entries(parsed.cssOverrides)) {
                          next = upsertSessionStyle(next, selectedNode, prop, val, viewportMode, snapToScale);
                        }
                        if (siblingVreIds.length > 0) {
                          const idx = next.findIndex((e) => e.vreId === selectedNode.vreId);
                          if (idx >= 0) {
                            next = next.slice();
                            next[idx] = {
                              ...next[idx],
                              applyScope: 'all_instances',
                              batchSiblingVreIds: Array.from(
                                new Set([...(next[idx].batchSiblingVreIds ?? []), ...siblingVreIds])
                              ),
                            };
                          }
                        }
                        return next;
                      });
                      appliedSummary =
                        siblingCount > 0
                          ? `Updated <${selectedNode.componentName} /> + ${siblingCount} sibling${siblingCount === 1 ? '' : 's'}`
                          : parsed.summary;
                      tailwindClasses = parsed.tailwindClasses;
                      canUndo = true;
                    }
                  }
                  const activeSkills = getActiveSkills(loadSkillsState());
                  const activeSkillsPrompt = formatActiveSkillsPrompt(activeSkills);
                  let autoShot: string | undefined = pastedImage?.dataUrl || designDiff?.imageDataUrl;
                  let compactCtx: ReturnType<typeof buildCompactDesignContext> | undefined;
                  let mergedTaste = tasteInstruction;
                  if (activeSkillsPrompt) {
                    mergedTaste = mergedTaste ? `${mergedTaste}\n${activeSkillsPrompt}` : activeSkillsPrompt;
                  }
                  if (aiProvider !== 'none' && selectedNode) {
                    compactCtx = buildCompactDesignContext(targetEl, designTokens, activeSkills);
                    const passiveTaste = await loadPassiveTasteProfile(window.location.hostname);
                    const passiveLine = formatTastePrompt(passiveTaste);
                    if (passiveLine) {
                      mergedTaste = mergedTaste ? `${mergedTaste}\n${passiveLine}` : passiveLine;
                    }
                    if (!autoShot) {
                      autoShot = await Promise.race([
                        captureCleanElementSnapshot(selectedNode.computedBox.rect).then((r) => r.dataUrl ?? undefined),
                        new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), 800)),
                      ]);
                    }
                  }
                  const variantRes = await generateLiveStyleVariants({
                    prompt: borrowStyleOnly
                      ? `${cleanedPrompt || 'Match this vibe: extract layout geometry, spacing rhythm, border radius, and surface contrast from the reference image.'} Strictly preserve all existing copy and real data.`
                      : cleanedPrompt ||
                        (referenceRestyle
                          ? 'match the reference screenshot style'
                          : 'refine polish and hierarchy'),
                    node: selectedNode,
                    tasteInstruction: mergedTaste,
                    designContext: compactCtx?.designContext,
                    childSlots: compactCtx?.childSlots,
                    screenshotDataUrl: autoShot,
                    referenceRestyle,
                    settings: activeSettings,
                  });
                  aiSource = variantRes.source;
                  fallbackReason = variantRes.fallbackReason;
                  styleVariants =
                    variantRes.variants.length > 0
                      ? variantRes.variants.map((v) => {
                          const healed = targetEl
                            ? autoHealCssOverrides(v.cssOverrides, targetEl)
                            : { cssOverrides: v.cssOverrides, healedReasons: [] };
                          const reasons = Array.from(
                            new Set([...(v.healedReasons ?? []), ...healed.healedReasons])
                          );
                          return {
                            id: v.id,
                            label: v.label,
                            summary: v.summary,
                            ...(v.diagnosis ? { diagnosis: v.diagnosis } : {}),
                            ...(v.plan ? { plan: v.plan } : {}),
                            ...(reasons.length > 0 ? { healedReasons: reasons } : {}),
                            cssOverrides: healed.cssOverrides,
                            tailwindClasses: v.tailwindClasses,
                            ...(v.childPatches ? { childPatches: v.childPatches } : {}),
                          };
                        })
                      : buildLocalStyleVariants(cleanedPrompt, selectedNode);
                  reply = selectedNode
                    ? referenceRestyle
                      ? `Extracted 3 restyle options from your reference. Hover to preview live on <${selectedNode.componentName} />.`
                      : appliedSummary
                        ? siblingCount > 0
                          ? `Updated <${selectedNode.componentName} /> + ${siblingCount} sibling${siblingCount === 1 ? '' : 's'}. Hover a variant to compare.`
                          : `Applied live on <${selectedNode.componentName} />. Hover a variant to compare.`
                        : `3 style options for <${selectedNode.componentName} />.`
                    : 'Select an element to preview style options live.';
                  if (selectedNode) {
                    agentTrace = [
                      `Read <${selectedNode.componentName} /> styles & tokens`,
                      referenceRestyle
                        ? 'Extracted style signals from reference screenshot'
                        : tailwindClasses.length > 0
                          ? `Parsed intent into ${tailwindClasses.length} utility class${tailwindClasses.length === 1 ? '' : 'es'}`
                          : 'Synthesized intent-first style options',
                      `Built ${styleVariants.length} live variant${styleVariants.length === 1 ? '' : 's'} & verified CSS safety`,
                    ];
                  }
                } else if (action === 'review') {
                  if (submission.forceWholePageReview || !selectedNode) {
                    const snapshot =
                      onRequestFreshSnapshot?.() ??
                      latestSnapshot ??
                      runUniversalVisualScan({
                        getOrAssignVreId: ensureElementVreId,
                      });
                    const pageTextSample =
                      typeof document !== 'undefined' && document.body
                        ? (document.body.textContent || '').slice(0, 800)
                        : '';
                    const brief = buildWholeSiteBrief({
                      snapshot,
                      designMd: importedDesignMd || undefined,
                      auditScore: latestScanScore ?? null,
                      pageTextSample,
                    });
                    let viewportShot: string | undefined;
                    if (
                      activeSettings.aiProvider === 'gemini' ||
                      activeSettings.aiProvider === 'openai' ||
                      activeSettings.aiProvider === 'anthropic'
                    ) {
                      viewportShot = await Promise.race([
                        captureViewportThumbnail({ maxWidth: 768, quality: 0.65 }).then(
                          (r) => r.dataUrl ?? undefined
                        ),
                        new Promise<undefined>((resolve) =>
                          window.setTimeout(() => resolve(undefined), 800)
                        ),
                      ]);
                    }
                    let streamController: AbortController | null = null;
                    if (activeSettings.aiProvider === 'gemini') {
                      streamController = new AbortController();
                      setStreamingPreviewText('');
                      void streamGeminiText({
                        model: activeSettings.aiModel,
                        apiKey: activeSettings.aiApiKey,
                        systemPrompt:
                          'Give a 1-sentence live status insight (<18 words) summarizing the highest-impact design opportunity for this site.',
                        userPrompt: `Archetype: ${brief.archetype}. Score: ${brief.auditScore ?? 'n/a'}. Issues: ${brief.topAuditIssues
                          .slice(0, 3)
                          .map((i) => i.title)
                          .join('; ') || 'none'}. User note: ${cleanedPrompt || 'general review'}.`,
                        signal: streamController.signal,
                        onDelta: (_d, acc) => {
                          setStreamingPreviewText(acc.slice(0, 180));
                        },
                      }).catch(() => {
                        setStreamingPreviewText('');
                      });
                    }
                    const directorSkillsPrompt = formatActiveSkillsPrompt(getActiveSkills(loadSkillsState()));
                    let directorTaste = tasteInstruction;
                    if (directorSkillsPrompt) {
                      directorTaste = directorTaste
                        ? `${directorTaste}\n${directorSkillsPrompt}`
                        : directorSkillsPrompt;
                    }
                    if (typeof window !== 'undefined') {
                      const passiveTaste = await loadPassiveTasteProfile(window.location.hostname);
                      const passiveLine = formatTastePrompt(passiveTaste);
                      if (passiveLine) {
                        directorTaste = directorTaste
                          ? `${directorTaste}\n${passiveLine}`
                          : passiveLine;
                      }
                    }
                    let plan: Awaited<ReturnType<typeof generateWholeSiteReview>>;
                    try {
                      plan = await generateWholeSiteReview({
                        brief,
                        sectionScope: submission.sectionScope ?? null,
                        liveEdits: edits,
                        settings: activeSettings,
                        userNote: cleanedPrompt || undefined,
                        tasteInstruction: directorTaste || undefined,
                        viewportScreenshotDataUrl: viewportShot,
                      });
                    } finally {
                      streamController?.abort();
                      setStreamingPreviewText('');
                    }
                    directorPlan = plan;
                    directorAuditScore = brief.auditScore;
                    directorBrief = brief;
                    if (activeSettings.aiProvider !== 'none' && plan.source === 'local') {
                      aiSource = 'local';
                      fallbackReason = 'AI review unavailable — used local audit heuristics';
                    }
                    if (sessionScoreBefore === null && typeof brief.auditScore === 'number') {
                      setSessionScoreBefore(brief.auditScore);
                    }
                    isWholeSiteReviewTurn = true;
                    agentTrace = buildWholeSiteAgentTrace({
                      paletteCount: brief.paletteHexes.length,
                      fontCount: brief.fontFamilies.length,
                      rulesCount: plan.matchedRulesCount ?? 6,
                      archetype: plan.archetype,
                      blueprintsCount: plan.redesignBlueprints.length,
                      liveCount: plan.livePatches.length,
                    });
                    const liveCount = plan.livePatches.length;
                    const codeCount = plan.redesignBlueprints.length;
                    const scopePhrase = submission.sectionScope
                      ? `"${submission.sectionScope.label}"`
                      : `this ${plan.archetype} page`;
                    const parts: string[] = [];
                    if (liveCount > 0) {
                      parts.push(`${liveCount} safe live CSS fix${liveCount === 1 ? '' : 'es'}`);
                    }
                    if (codeCount > 0) {
                      parts.push(`${codeCount} structural code plan${codeCount === 1 ? '' : 's'}`);
                    }
                    reply = `I reviewed ${scopePhrase} and staged ${parts.join(' and ') || 'targeted polish notes'}. Click any row to inspect the rationale and diff, then accept what you want or decline to steer a new direction. Accepted code plans queue quietly into Export (${formatShortcut('Mod+E')}) as a single brief.`;
                  } else {
                    const localFixes = runCompanionCritiqueOnDom({
                      rootEl: targetEl,
                      scope: 'selected',
                      mode: 'review',
                      tokens: designTokens,
                      componentName: selectedNode.componentName,
                      pushBackNote: cleanedPrompt,
                    });
                    const reviewSkills = getActiveSkills(loadSkillsState());
                    const reviewSkillsPrompt = formatActiveSkillsPrompt(reviewSkills);
                    const reviewTaste = reviewSkillsPrompt
                      ? tasteInstruction
                        ? `${tasteInstruction}\n${reviewSkillsPrompt}`
                        : reviewSkillsPrompt
                      : tasteInstruction;
                    let reviewShot: string | undefined = pastedImage?.dataUrl;
                    let reviewCtx: ReturnType<typeof buildCompactDesignContext> | undefined;
                    if (aiProvider !== 'none') {
                      reviewCtx = buildCompactDesignContext(targetEl, designTokens, reviewSkills);
                      if (!reviewShot) {
                        reviewShot = await Promise.race([
                          captureCleanElementSnapshot(selectedNode.computedBox.rect).then((r) => r.dataUrl ?? undefined),
                          new Promise<undefined>((resolve) => window.setTimeout(() => resolve(undefined), 800)),
                        ]);
                      }
                    }
                    const byokFixes = await generateByokCritiqueFixes({
                      prompt: cleanedPrompt || 'unified UX, copy, a11y, and brand review',
                      node: selectedNode,
                      tasteInstruction: reviewTaste,
                      designContext: reviewCtx?.designContext,
                      childSlots: reviewCtx?.childSlots,
                      screenshotDataUrl: reviewShot,
                      settings: activeSettings,
                    });
                    aiSource = byokFixes.source;
                    fallbackReason = byokFixes.fallbackReason;
                    fixItems = [...localFixes, ...byokFixes].slice(0, 6);
                    agentTrace = [
                      `Audited <${selectedNode.componentName} /> DOM, contrast & tokens`,
                      `Prioritized ${fixItems.length} improvement${fixItems.length === 1 ? '' : 's'}`,
                    ];
                    reply =
                      fixItems.length > 0
                        ? `Found ${fixItems.length} improvement${fixItems.length === 1 ? '' : 's'} — showing the top ${Math.min(3, fixItems.length)}.`
                        : 'Looks clean across usability, copy, a11y, and tokens.';
                  }
                } else if (action === 'copy') {
                  const copyRes = await generateCopyRewrites({
                    prompt: cleanedPrompt,
                    node: selectedNode,
                    tasteInstruction,
                    settings: activeSettings,
                  });
                  copyRewrites = copyRes.rewrites;
                  aiSource = copyRes.source;
                  fallbackReason = copyRes.fallbackReason;
                  if (selectedNode) {
                    agentTrace = [
                      `Analyzed <${selectedNode.componentName} /> copy & voice`,
                      `Generated ${copyRewrites.length} rewrite option${copyRewrites.length === 1 ? '' : 's'}`,
                    ];
                  }
                  reply = selectedNode
                    ? `Hover any rewrite to preview live on <${selectedNode.componentName} />.`
                    : 'Select an element to preview copy rewrites live.';
                } else if (action === 'diff') {
                  showDiffControls = true;
                  if (pastedImage) {
                    setDesignDiff({
                      imageDataUrl: pastedImage.dataUrl,
                      fileName: pastedImage.fileName,
                      mode: 'opacity',
                      opacity: 50,
                      splitPercent: 50,
                      offsetX: 0,
                      offsetY: 0,
                    });
                    reply = 'Reference screenshot loaded. Adjust Opacity, Split, or Difference below.';
                  } else if (designDiff) {
                    reply = 'Diff overlay is active. Adjust mode, opacity, or nudge below.';
                  } else {
                    reply = 'Paste (Cmd+V) or pick a reference screenshot to compare live.';
                  }
                }
              } finally {
                if (needsNetwork) setGeneratingVariants(false);
              }

              if (fallbackReason && aiProvider !== 'none') {
                onToast({
                  message: `Local fallback used: ${fallbackReason}`,
                  tone: 'warning',
                });
              }

              const loc = selectedNode?.sourceLocation
                ? `${selectedNode.sourceLocation.fileName}:${selectedNode.sourceLocation.lineNumber}`
                : selectedNode?.fallbackSelector;
              const copyPrompt = selectedNode
                ? `${cleanedPrompt || submission.rawPrompt}\nTarget: <${selectedNode.componentName} /> (${loc})${tailwindClasses.length ? `\nTailwind: ${tailwindClasses.join(' ')}` : ''}`
                : cleanedPrompt || submission.rawPrompt;

              return {
                action,
                reply,
                appliedSummary,
                tailwindClasses,
                copyPrompt,
                canUndo,
                styleVariants,
                copyRewrites,
                fixItems: fixItems.length > 0 ? fixItems : undefined,
                showDiffControls,
                directorPlan,
                directorAuditScore,
                directorBrief,
                agentTrace: agentTrace.length > 0 ? agentTrace : undefined,
                aiSource,
                fallbackReason,
                followUpChips: buildCompanionFollowUpChips({
                  action,
                  isWholeSiteReview: isWholeSiteReviewTurn,
                }),
              };
            }}
            onOpenExport={() => {
              closeOtherFloatingSurfaces('export');
              setShowExport(true);
            }}
            onClearSelection={() => setSelectedNode(null)}
          />
          </SurfaceErrorBoundary>

          {/* Interactive 3-step live first-run checklist */}
          <FirstLaunchHint checklist={checklist} onDismiss={dismissChecklist} />

          {/* Non-blocking Safe Close confirmation when active edits exist */}
          {showCloseConfirm && (
            <div
              ref={closeConfirmRef}
              role="dialog"
              aria-modal="true"
              aria-label="Close Morph Studio"
              style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
              className="morph-surface morph-enter pointer-events-auto fixed top-16 left-1/2 flex w-fit max-w-[calc(100vw-24px)] -translate-x-1/2 flex-wrap items-center gap-2 rounded-[16px] bg-surface px-3.5 py-2 text-[12px] text-ink shadow-xl"
            >
              <span className="whitespace-nowrap font-medium">
                Keep {edits.filter((e) => e.enabled).length} live edit
                {edits.filter((e) => e.enabled).length === 1 ? '' : 's'} on page?
              </span>
              <button
                type="button"
                onClick={() => {
                  setShowCloseConfirm(false);
                  onCloseWorkspace();
                }}
                className="whitespace-nowrap rounded-full bg-[#2563EB] px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90"
              >
                Keep on page
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowCloseConfirm(false);
                  clearStructuralHistory();
                  clearRecoverySession();
                  commitEdits(() => []);
                  onSyncOverrideRules([]);
                  postToBridge({ source: 'morph-content-script', type: 'REVERT_ALL' });
                  onToast('Reverted all live edits');
                  onCloseWorkspace();
                }}
                className="whitespace-nowrap rounded-full border border-figma-red/35 bg-figma-red/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--morph-danger-fg)] hover:bg-figma-red/20"
              >
                Revert all
              </button>
              <button
                type="button"
                onClick={() => setShowCloseConfirm(false)}
                className="whitespace-nowrap rounded-full px-2 py-1 text-[11px] text-ink-muted hover:text-ink"
              >
                Cancel
              </button>
            </div>
          )}

          {/* Subtle top-right breakpoint reset pill (only visible when non-Full breakpoint is active) */}
          {viewportMode !== 'full' && (
            <div
              style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
              className="pointer-events-auto fixed right-3 top-3"
            >
              <button
                type="button"
                onClick={() => onSetViewportMode('full')}
                title="Reset viewport to Full width"
                className="morph-press morph-pill-surface inline-flex h-8 items-center gap-1.5 rounded-full px-3 font-mono text-[11px] font-medium text-ink tabular-nums"
              >
                <span className="h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
                <span>{viewportMode === 'mobile' ? '390px' : '768px'}</span>
                <span className="font-sans text-ink-muted">· Reset</span>
              </button>
            </div>
          )}

          {/* Side-by-Side 390px Responsive Split Frame */}
          {!minimized && splitPreview390 && selectedNode && (
            <SplitResponsivePreview
              vreId={selectedNode.vreId}
              componentName={selectedNode.componentName}
              syncKey={`${selectedNode.vreId}-${edits.length}-${activeEdit?.updatedAt ?? 0}-${variantState?.activeIndex ?? 0}`}
              onClose={() => setSplitPreview390(false)}
            />
          )}

          {/* 3-Up Variant Exploration Switcher Strip */}
          {!minimized && variantState && (
            <VariantStripOverlay
              state={variantState}
              onSelectIndex={handleSelectVariantIndex}
              onKeepWinner={handleKeepWinningVariant}
              onDiscard={handleDiscardVariantExploration}
            />
          )}

          {/* Calm in-place status pill anchored right above the bottom rail */}
          {inlineStatus && (
            <div
              role="status"
              aria-live="polite"
              data-morph-inline-status="true"
              style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
              className="morph-pill-surface morph-popover-enter pointer-events-none fixed bottom-[76px] left-1/2 flex h-7 -translate-x-1/2 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[11px] font-medium text-ink shadow-lg"
            >
              {inlineStatus.phase === 'working' ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
              ) : (
                <Check className="h-3.5 w-3.5 text-[var(--morph-emerald-fg)]" strokeWidth={1.75} />
              )}
              <span>{inlineStatus.text}</span>
            </div>
          )}

          {/* Zone 3: Figma UI3 3-Zone Bottom Floating Rail */}
          <StitchToolRail
            theme={theme}
            activeTool={activeTool}
            interactionMode={interactionMode}
            onToggleInteractionMode={() => handlePlayModeChange(!playMode && interactionMode !== 'action')}
            onDockModeChange={handleDockModeChange}
            onPlayModeChange={handlePlayModeChange}
            onDockSubToolAction={handleDockSubToolAction}
            onClearSketch={() => {
              setSketchClearVersion((v) => v + 1);
              flashAppliedStatus('Cleared sketch canvas');
            }}
            onOpenSkillsSpotlight={() => setShowCommandPalette(true)}
            onAiSkillAction={(skillAction: AiSkillsFlyoutItem['id']) => {
              if (skillAction === 'try-3-directions') {
                handleStartThreeDirections();
              } else if (skillAction === 'theme-remix') {
                if (onOpenSystemTab) onOpenSystemTab('theme-remix');
                else onSwitchToLens?.();
                flashAppliedStatus('Opened Theme Remix');
              } else if (skillAction === 'spec-xray') {
                setSpecModeOpen((prev) => !prev);
                flashAppliedStatus(specModeOpen ? 'Spec X-Ray off' : 'Spec X-Ray enabled');
              } else if (skillAction === 'paste-screenshot') {
                openCompanionFocus();
                flashAppliedStatus('Press ⌘V / Ctrl+V in Morph to paste screenshot');
              }
            }}
            canUndo={canUndo}
            canRedo={canRedo}
            lastUndoLabel={lastUndoLabel}
            lastRedoLabel={lastRedoLabel}
            systemActive={rightDrawer === 'system'}
            companionOpen={partnerOpen}
            activeCount={exportQueueCount + enabledPromptCommentsCount}
            exportPulse={exportPulse}
            ideName={formatIdeLabel(ideProtocol)}
            directPatchCount={edits.filter((e) => e.enabled).length}
            aiPlanCount={acceptedCodePlans.length}
            affectedFilesCount={affectedFilesCount}
            promptCommentCount={enabledPromptCommentsCount}
            wcagIssues={readyGateStats.wcagIssues}
            mobileOverflows={readyGateStats.mobileOverflows}
            snapshotArmed={readyGateStats.snapshotArmed}
            activeCountTitle={(() => {
              const editCnt = edits.filter((e) => e.enabled).length;
              const commentCnt = edits.reduce((acc, ed) => acc + (ed.comments?.length ?? 0), 0);
              const planCnt = acceptedCodePlans.length;
              if (editCnt === 0 && commentCnt === 0 && planCnt === 0) {
                return 'Export Prompt & Diff';
              }
              const parts: string[] = [];
              if (editCnt > 0) parts.push(`${editCnt} edit${editCnt === 1 ? '' : 's'}`);
              if (commentCnt > 0) parts.push(`${commentCnt} note${commentCnt === 1 ? '' : 's'}`);
              if (planCnt > 0) parts.push(`${planCnt} code plan${planCnt === 1 ? '' : 's'}`);
              return `Export · ${parts.join(', ')}`;
            })()}
            mcpConnected={mcpConnected}
            parallelQueue={{
              jobs: parallelQueue.jobs,
              summary: parallelQueue.summary,
              onPreview: parallelQueue.previewJob,
              onAccept: parallelQueue.acceptJob,
              onDiscard: parallelQueue.discardJob,
            }}
            onSelectTool={(tool) => {
              switchTool(tool);
              if (tool === 'comment') onToast('Click any element to pin note');
            }}
            onUndo={handleUndo}
            onRedo={handleRedo}
            onToggleCompanion={() => {
              if (partnerOpen) {
                onChangeLeftDrawer?.('none');
              } else {
                openCompanionFocus();
              }
            }}
            onToggleSystem={onSwitchToLens}
            onOpenExport={() => {
              closeOtherFloatingSurfaces('export');
              setExportInitialMode('prompt');
              setShowExport(true);
              markChecklistStep('exportedPrompt');
            }}
            onQuickCopyPrompt={() => {
              void handleQuickCopyPrompt();
            }}
            onSmartExportAction={(action: SmartExportActionId) => {
              const enabledEdits = edits.filter((e) => e.enabled);
              if (action === 'copy-prompt') {
                void handleQuickCopyPrompt();
                return;
              }
              if (action === 'copy-diff') {
                const diffLines = enabledEdits
                  .flatMap((ed) =>
                    ed.styleDeltas.map(
                      (d) => `<${ed.target.component_name} /> ${d.property}: ${d.before} -> ${d.after} (${d.tailwindSuggestion})`
                    )
                  )
                  .join('\n');
                if (diffLines) {
                  void copyToClipboardSafe(diffLines).then((ok) => {
                    if (ok) flashAppliedStatus('Copied CSS / Tailwind diff');
                    else {
                      closeOtherFloatingSurfaces('export');
                      setExportInitialMode('diff');
                      setShowExport(true);
                    }
                  });
                } else {
                  closeOtherFloatingSurfaces('export');
                  setExportInitialMode('diff');
                  setShowExport(true);
                }
                return;
              }
              if (action === 'copy-json') {
                const manifest = compileAgentJson(
                  edits,
                  window.location.href,
                  { width: window.innerWidth, height: window.innerHeight },
                  'react-tailwind'
                );
                void copyToClipboardSafe(JSON.stringify(manifest, null, 2)).then((ok) => {
                  if (ok) flashAppliedStatus('Copied Agent JSON patch');
                  else {
                    closeOtherFloatingSurfaces('export');
                    setExportInitialMode('prompt');
                    setShowExport(true);
                  }
                });
                return;
              }
              if (action === 'review-diff') {
                closeOtherFloatingSurfaces('export');
                setExportInitialMode('diff');
                setShowExport(true);
                return;
              }
              if (action === 'connect-ide') {
                closeOtherFloatingSurfaces('export');
                setExportInitialMode('setup');
                setShowExport(true);
                return;
              }
              if (action === 'review-snapshot') {
                handleDockSubToolAction('comment', 'review-snapshot');
                return;
              }
              if (action === 'push-branch') {
                handleHybridPush('smart', 'morph/ui-polish');
                markChecklistStep('exportedPrompt');
                return;
              }
              if (
                mcpConnected &&
                (enabledEdits.length > 0 || promptComments.some((c) => c.text.trim().length > 0)) &&
                typeof chrome !== 'undefined' &&
                chrome.runtime?.sendMessage
              ) {
                const consolidated =
                  editScope === 'all-instances' && selectedNode && domInstanceGroup && domInstanceGroup.count >= 2
                    ? consolidateInstancePatch(enabledEdits, selectedNode.componentName, domInstanceGroup.instanceVreIds)
                    : null;
                const payloadEdits = consolidated ? [consolidated] : enabledEdits;
                const payloadComments = promptComments.filter((c) => c.text.trim().length > 0);
                void Promise.resolve(
                  chrome.runtime.sendMessage({
                    type: 'PUSH_WS_MCP',
                    payload: {
                      type: 'EDITS_PUSH',
                      edits: payloadEdits,
                      promptComments: payloadComments,
                    },
                  })
                );
                flashAppliedStatus(
                  consolidated
                    ? `Pushed 1 synced <${selectedNode?.componentName} /> patch to ${formatIdeLabel(ideProtocol)}`
                    : `Pushed ${payloadEdits.length + payloadComments.length} item${payloadEdits.length + payloadComments.length === 1 ? '' : 's'} to ${formatIdeLabel(ideProtocol)}`
                );
                markChecklistStep('exportedPrompt');
                return;
              }
              if (enabledEdits.length === 0 && acceptedCodePlans.length === 0) {
                closeOtherFloatingSurfaces('export');
                setExportInitialMode('prompt');
                setShowExport(true);
                return;
              }
              void handleQuickCopyPrompt();
            }}
            onCloseStudio={handleRequestCloseStudio}
            reviewContext={
              stagedReviewFocus
                ? {
                    label: stagedReviewFocus.title,
                    blinking: reviewBlinkActive,
                    onDecline: stagedReviewFocus.onDecline,
                    onAccept: stagedReviewFocus.onAccept,
                    onToggleBlink:
                      stagedReviewFocus.kind === 'live'
                        ? () => setReviewBlinkActive((b) => !b)
                        : undefined,
                    onDone: () => {
                      setReviewBlinkActive(false);
                      setStagedReviewFocus(null);
                    },
                  }
                : null
            }
            multiSelectContext={
              multiSelectedVreIds.length >= 2
                ? {
                    count: multiSelectedVreIds.length,
                    onAlignCenter: () => handleAlign('center'),
                    onTidyGap: () => handleTidyUp(12),
                    onGroup: () => handleGroupInFlex('row'),
                    onDone: () => setMultiSelectedVreIds([]),
                  }
                : null
            }
            agentRunContext={
              agentChoreographer.status === 'running' || agentChoreographer.status === 'paused'
                ? {
                    current: Math.max(1, agentChoreographer.currentIndex),
                    total: Math.max(1, agentChoreographer.totalSteps),
                    targetLabel: agentChoreographer.activeStep?.label ?? '',
                    paused: agentChoreographer.paused,
                    onPause: agentChoreographer.pause,
                    onResume: agentChoreographer.resume,
                    onStop: agentChoreographer.stop,
                  }
                : null
            }
            agentSummaryContext={
              agentChoreographer.summaryVisible &&
              (agentChoreographer.status === 'completed' || agentChoreographer.status === 'stopped')
                ? {
                    appliedCount: agentChoreographer.appliedCount,
                    queuedCount: agentChoreographer.queuedPlanCount,
                    blinking: overridePeek,
                    onToggleBlink: () => onOverridePeekChange?.(!overridePeek),
                    onKeepAll: agentChoreographer.keepAll,
                    onUndoAll: agentChoreographer.undoAll,
                    onExport: () => {
                      agentChoreographer.keepAll();
                      closeOtherFloatingSurfaces('export');
                      setExportInitialMode('prompt');
                      setShowExport(true);
                      markChecklistStep('exportedPrompt');
                    },
                  }
                : null
            }
          />
        </>
      )}

      {minimized && (
        <EdgeLauncher
          side={edgeSide}
          theme={theme}
          editCount={edits.filter((e) => e.enabled).length}
          onExpand={() => setMinimized(false)}
        />
      )}

      {contextMenu && (() => {
        const ctxKind = classifyElementKind(contextMenu.node);
        const ctxTagName =
          safeQueryVreElement(contextMenu.node.vreId)?.tagName?.toLowerCase() ?? '';
        const ctxIsReact = Boolean(
          contextMenu.node.sourceLocation?.fileName || /^[A-Z]/.test(contextMenu.node.componentName)
        );
        const ctxIsText =
          ctxKind === 'text' || ctxKind === 'button' || contextMenu.node.textContent !== null;
        const ctxIsContainer =
          ctxKind === 'container' || isTopLevelLandmark(contextMenu.node);
        return (
        <CanvasContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          componentName={contextMenu.node.componentName}
          tagName={ctxTagName}
          isReactComponent={ctxIsReact}
          isTextNode={ctxIsText}
          isContainer={ctxIsContainer}
          safeArea={safeArea}
          hasCopiedStyle={Boolean(loadStyleClipboard() || copiedStyle)}
          onEditText={
            ctxIsText
              ? () => {
                  setSelectedNode(contextMenu.node);
                  selectedNodeRef.current = contextMenu.node;
                  setIsInlineEditing(true);
                  if (bridgeConnected) {
                    postToBridge({
                      source: 'morph-content-script',
                      type: 'START_INLINE_EDIT',
                      vreId: contextMenu.node.vreId,
                      mode: 'cursor',
                    });
                  } else {
                    const el = safeQueryVreElement(contextMenu.node.vreId);
                    if (el) {
                      el.contentEditable = 'true';
                      el.focus();
                    }
                  }
                }
              : undefined
          }
          onSelectParent={() => {
            setSelectedNode(contextMenu.node);
            selectedNodeRef.current = contextMenu.node;
            handleSelectParent();
          }}
          onCopyStyles={() => {
            setSelectedNode(contextMenu.node);
            selectedNodeRef.current = contextMenu.node;
            handleCopyStyle();
          }}
          onPasteStyles={() => {
            setSelectedNode(contextMenu.node);
            selectedNodeRef.current = contextMenu.node;
            handlePasteStyle();
          }}
          onCopySectionDna={() => {
            const el = safeQueryVreElement(contextMenu.node.vreId);
            if (!el) {
              onToast('Element not found in live DOM');
              return;
            }
            const dna = extractSectionDna(el, contextMenu.node.componentName);
            saveSectionDna(dna);
            setSectionDna(dna);
            onToast(`Copied Section DNA from <${contextMenu.node.componentName} />`);
          }}
          onApplySkill={(skill) => {
            setSelectedNode(contextMenu.node);
            selectedNodeRef.current = contextMenu.node;
            openCompanionFocus();
            onToast(`Applied skill "${skill.name}" — ready in Stitch Companion`);
          }}
          onHideSection={() => {
            postToBridge({
              source: 'morph-content-script',
              type: 'APPLY_STRUCTURAL_OPS',
              batchId: `hide-${contextMenu.node.vreId}-${Date.now().toString(36)}`,
              ops: [
                {
                  kind: 'hide',
                  vreId: contextMenu.node.vreId,
                  hidden: true,
                },
              ],
            });
            onToast(`Hidden <${contextMenu.node.componentName} /> (undoable)`);
          }}
          onJumpToIde={() => {
            const srcFile = contextMenu.node.sourceLocation?.fileName;
            if (srcFile) {
              const uri = buildIdeOpenUrl(
                srcFile,
                contextMenu.node.sourceLocation?.lineNumber ?? null,
                ideProtocol,
                repoPath
              );
              if (uri) {
                window.open(uri, '_blank', 'noopener,noreferrer');
                return;
              }
            }
            closeOtherFloatingSurfaces('export');
            setExportInitialMode('diff');
            setShowExport(true);
            onToast(`Opened diff for <${contextMenu.node.componentName} />`);
          }}
          onClose={() => setContextMenu(null)}
        />
        );
      })()}

      {showCommandPalette && (
        <CommandPalette
          mode="studio"
          theme={theme}
          systemOpen={rightDrawer === 'system'}
          companionOpen={partnerOpen}
          hasSelection={Boolean(selectedNode)}
          onMorphIntoDna={
            sectionDna && selectedNode
              ? () => {
                  const targetEl = safeQueryVreElement(selectedNode.vreId);
                  if (!targetEl) {
                    onToast('Selected element not found in live DOM');
                    return;
                  }
                  const ops = buildSectionDnaOps(targetEl, selectedNode.vreId, sectionDna);
                  postToBridge({
                    source: 'morph-content-script',
                    type: 'APPLY_STRUCTURAL_OPS',
                    batchId: `dna-${selectedNode.vreId}`,
                    ops,
                  });
                  onToast(`Morphed <${selectedNode.componentName} /> into ${sectionDna.name}`);
                }
              : undefined
          }
          pseudoState={pseudoState}
          interactionMode={interactionMode}
          onToggleInteractionMode={toggleInteractionMode}
          aiAutonomyMode={aiAutonomyMode}
          onToggleAiAutonomyMode={() =>
            onChangeAiAutonomyMode?.(aiAutonomyMode === 'autopilot' ? 'review-first' : 'autopilot')
          }
          onAskAiPrompt={(prompt) => {
            openCompanionFocus();
            externalDraftSeqRef.current += 1;
            setExternalDraftTrigger({
              id: externalDraftSeqRef.current,
              text: prompt,
              autoSubmit: true,
            });
          }}
          onToggleSystem={onSwitchToLens}
          onToggleCompanion={() => {
            if (leftDrawer === 'companion') onChangeLeftDrawer?.('none');
            else openCompanionFocus();
          }}
          onOpenExport={() => {
            closeOtherFloatingSurfaces('export');
            setExportInitialMode('prompt');
            setShowExport(true);
            markChecklistStep('exportedPrompt');
          }}
          onOpenShortcuts={() => {
            closeOtherFloatingSurfaces('shortcuts');
            setShowShortcutSheet(true);
          }}
          onEyedropper={() => {
            if (!selectedNode) onToast('Select an element first, then press I');
            else void handleEyedropper('auto');
          }}
          onUngroup={handleUngroupWrapper}
          onDuplicate={() => handleDuplicate()}
          onPinPseudoState={(state) => {
            if (!selectedNode) onToast('Select an element to pin pseudo-state');
            else {
              setPseudoState(state);
              onChangeRightDrawer?.('inspector');
            }
          }}
          wireframe={wireframe}
          showLayers={showLayers}
          viewportMode={viewportMode}
          snapToScale={snapToScale}
          dockSide={dockSide}
          canUndo={canUndo}
          canRedo={canRedo}
          onToggleWireframe={() => setWireframe((w) => !w)}
          onToggleLayers={() => onChangeLeftDrawer?.(leftDrawer === 'layers' ? 'none' : 'layers')}
          onSetViewport={onSetViewportMode}
          onToggleSnap={() => setSnapToScale((s) => !s)}
          onToggleTheme={onToggleTheme}
          onChangeDockSide={setDockSide}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onMinimize={() => setMinimized(true)}
          onCloseEditor={handleRequestCloseStudio}
          onClose={() => setShowCommandPalette(false)}
        />
      )}

      {showShortcutSheet && (
        <ShortcutsModal
          onRunAction={handleShortcutAction}
          onShowHint={(msg) => onToast(msg)}
          onClose={() => setShowShortcutSheet(false)}
        />
      )}

      {showExport && (
        <SurfaceErrorBoundary
          name="Export Modal"
          onReset={() => {
            setShowExport(false);
            setExportInitialMode('prompt');
          }}
        >
        <React.Suspense fallback={null}>
        <ExportModal
          theme={theme}
          edits={edits}
          onReviewPage={handleReviewPageWithAi}
          acceptedCodePlans={acceptedCodePlans}
          onRemoveCodePlan={handleRemoveCodePlan}
          onExportComplete={(count) => {
            handleExportComplete(count);
            setAiTouchedMap({});
            lastAiAppliedStylesRef.current = [];
          }}
          designMdSummary={importedDesignMd || undefined}
          scoreBefore={sessionScoreBefore ?? latestScanScore ?? null}
          scoreAfter={latestScanScore ?? sessionScoreBefore ?? null}
          initialViewMode={exportInitialMode}
          mcpConnected={mcpConnected}
          responsiveOverflowCount={responsiveOverflows.length}
          onAutoFixGuardrails={(affectedContrastVreIds) => {
            const fixedContrast = affectedContrastVreIds.length;
            const fixedOverflow = responsiveOverflows.length;
            if (fixedContrast === 0 && fixedOverflow === 0) return;
            const overflowTargets = responsiveOverflows.map((finding) => {
              const vreId = finding.vreId || ensureElementVreId(finding.element);
              const node = inspectElementFallback(finding.element);
              return {
                node: node.vreId === vreId ? node : { ...node, vreId },
                patch: finding.patch,
              };
            });
            commitEdits((prev) => {
              let next = prev;
              if (fixedContrast > 0) {
                const targetSet = new Set(affectedContrastVreIds);
                next = next.map((ed) => {
                  if (!targetSet.has(ed.vreId)) return ed;
                  const el = safeQueryVreElement(ed.vreId);
                  const healed = autoHealCssOverrides(ed.overrides, el);
                  const pseudoDeltas = ed.styleDeltas.filter(
                    (d) => d.pseudoState && d.pseudoState !== 'default'
                  );
                  return {
                    ...ed,
                    overrides: healed.cssOverrides,
                    styleDeltas: [
                      ...computeStyleDeltas(ed.baselineBox, healed.cssOverrides, snapToScale),
                      ...pseudoDeltas,
                    ],
                    updatedAt: Date.now(),
                  };
                });
              }
              for (const { node, patch } of overflowTargets) {
                for (const [prop, val] of Object.entries(patch)) {
                  next = upsertSessionStyle(next, node, prop, val, viewportMode, snapToScale);
                }
              }
              return next;
            });
            if (fixedContrast > 0 && fixedOverflow > 0) {
              onToast(`Auto-fixed ${fixedContrast} contrast and ${fixedOverflow} overflow warning(s)`);
            } else if (fixedOverflow > 0) {
              onToast(`Fixed ${fixedOverflow} mobile overflow${fixedOverflow === 1 ? '' : 's'}`);
            } else {
              onToast(
                `Auto-fixed ${fixedContrast} contrast warning${fixedContrast === 1 ? '' : 's'}`
              );
            }
          }}
          extraInstruction={buildTrainedAiInstruction(tasteProfile)}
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
            clearStructuralHistory();
            clearRecoverySession();
            commitEdits(() => []);
            onSyncOverrideRules([]);
            onToast('Reverted all live overrides');
          }}
          onClose={() => {
            setShowExport(false);
            setExportInitialMode('prompt');
          }}
        />
        </React.Suspense>
        </SurfaceErrorBoundary>
      )}

      {hmrPrompt && (
        <div
          role="status"
          data-morph-hud="hmr-prompt"
          style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
          className={`pointer-events-auto fixed left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-surface-sc px-3 py-1.5 text-[11px] text-ink shadow-xl ring-1 ring-[#10B981]/40 ${
            showCloseConfirm ? 'top-32' : 'top-16'
          }`}
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-[#10B981]" />
          <span>Agent edits cleared — clear temporary overrides?</span>
          <button
            type="button"
            onClick={() => {
              clearStructuralHistory();
              clearRecoverySession();
              commitEdits(() => []);
              onSyncOverrideRules([]);
              setHmrPrompt(false);
              onToast('Cleared temporary overrides');
            }}
            className="rounded-full bg-[var(--morph-emerald-btn)] px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[var(--morph-emerald-btn-hover)]"
          >
            Clear
          </button>
          <button
            type="button"
            onClick={() => setHmrPrompt(false)}
            className="rounded-full px-2 py-1 text-[11px] text-ink-muted hover:text-ink"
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
        safeBounds={safeBounds}
        agentCursor={agentChoreographer.cursor}
        agentHalo={agentChoreographer.halo}
        microDeltaBadges={microDeltaBadges}
        aiTouchedItems={aiTouchedItems}
        onRevertAiTouched={handleRevertAiTouched}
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
        onPreviewVariant={(variant: AgentVariantOption | null) => {
          if (!variant) {
            onSyncOverrideRules(buildOverrideRulesFromSessions(edits), { transient: true });
            setActiveVariantId(null);
            return;
          }
          setActiveVariantId(variant.id);
          if (agentVariants) {
            onSyncOverrideRules([{ vreId: agentVariants.vreId, styles: variant.styles }], { transient: true });
          } else if (selectedNode) {
            onSyncOverrideRules([{ vreId: selectedNode.vreId, styles: variant.styles }], { transient: true });
          }
        }}
        onAcceptVariant={(requestId, variant) => {
          setActiveVariantId(null);
          if (typeof window !== 'undefined') {
            void recordTasteSignal(window.location.hostname, {
              kind: 'styles',
              styles: variant.styles,
            });
          }
          const isStudioAiVariant =
            requestId.startsWith('local-ai-') || requestId.startsWith('byok-ai-');
          if (isStudioAiVariant && selectedNode) {
            commitEdits((prev) => {
              let next = prev;
              for (const [k, v] of Object.entries(variant.styles)) {
                next = upsertSessionStyle(next, selectedNode, k, v, viewportMode, snapToScale);
              }
              return next;
            });
            setAgentVariants(null);
            onToast(`Applied variant "${variant.label}"`);
            return;
          }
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
          const isStudioAiVariant =
            requestId.startsWith('local-ai-') || requestId.startsWith('byok-ai-');
          if (isStudioAiVariant) {
            onSyncOverrideRules(buildOverrideRulesFromSessions(edits), { transient: true });
            setActiveVariantId(null);
            setAgentVariants(null);
            return;
          }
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

export const StudioWorkspace: React.FC<StudioWorkspaceProps> = (props) => (
  <SessionProvider>
    <SurfaceProvider initialState={{ theme: props.theme }}>
      <SelectionProvider>
        <StudioWorkspaceInner {...props} />
      </SelectionProvider>
    </SurfaceProvider>
  </SessionProvider>
);
