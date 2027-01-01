import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Code2, CornerDownRight, LayoutGrid, Sparkles, User, Wand2, X } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import { parseIdentitySeed, type IdentitySeed } from '../../core/ai/structuralMorph';
import { parseContextMentions } from '../../core/ai/mentionParser';
import { formatReadyHandoffLabel, formatSettledReviewSummary } from '../../utils/companionProse';
import { recordTasteSignal } from '../../utils/tasteMemory';
import type {
  AcceptedCodePlan,
  EditSession,
  FiberNodeInfo,
  LiveDesignPatch,
  SiteDesignDirectorPlan,
  StructuralRedesignCard,
} from '../../types/editor';
import type { MorphAiAutonomyMode, MorphAiProvider } from '../../utils/settingsStore';
import type { CopyRewriteCandidate, StyleVariantCandidate } from '../../core/ai/aiIntentParser';
import type { CompanionFixItem } from '../../utils/companionCritique';
import type { SiteSectionItem, WholeSiteBrief } from '../../core/audit/siteIntelligence';
import {
  COMMAND_BY_ID,
  detectMentionTrigger,
  filterMentionCommands,
  routeCompanionPrompt,
  type CompanionCommandDef,
  type CompanionCommandId,
  type CompanionFollowUpChip,
  type CompanionRouteAction,
} from '../../utils/companionMentions';
import { detectReferenceRestyleIntent, type GeminiModelTier } from '../../core/ai/aiClient';
import type { DesignDiffMode, DesignDiffState } from './DesignDiffOverlay';
import { MessageScroller } from './companion/MessageScroller';
import { AssistantMessageRow, UserMessageRow } from './companion/MessageRow';
import { ThinkingShimmer } from './companion/ThinkingShimmer';
import { AgentActivity } from './companion/AgentActivity';
import { StreamingResponse } from './companion/StreamingResponse';
import {
  ApprovalDeck,
  buildDirectorReviewItems,
  toAcceptedCodePlan,
  type DirectorReviewItem,
} from './companion/ApprovalDeck';
import { TodoChecklist, type TodoChecklistItem } from './companion/TodoChecklist';
import { PromptComposer } from './companion/PromptComposer';
import { QuickGeminiKeySetup } from './ui/QuickGeminiKeySetup';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import type { AiResultSource } from '../../core/ai/providers';
import {
  deleteCustomSkill,
  getActiveSkills,
  getAllSkills,
  loadSkillsState,
  suggestSkillsForContext,
  toggleActiveSkill,
  upsertCustomSkill,
  type MorphAgentSkill,
  type MorphSkillsState,
} from '../../core/ai/skillsStore';

export interface CompanionSubmission {
  rawPrompt: string;
  cleanedPrompt: string;
  action: CompanionRouteAction;
  command: CompanionCommandId | null;
  pastedImage?: { dataUrl: string; fileName?: string };
  referenceRestyle?: boolean;
  borrowStyleOnly?: boolean;
  geminiModelTier?: GeminiModelTier;
  forceWholePageReview?: boolean;
  sectionScope?: SiteSectionItem | null;
  identitySeed?: IdentitySeed;
}

export interface CompanionTurnPayload {
  reply: string;
  action: CompanionRouteAction;
  appliedSummary?: string;
  tailwindClasses?: string[];
  copyPrompt?: string;
  canUndo?: boolean;
  styleVariants?: StyleVariantCandidate[];
  copyRewrites?: CopyRewriteCandidate[];
  fixItems?: CompanionFixItem[];
  showDiffControls?: boolean;
  directorPlan?: SiteDesignDirectorPlan;
  directorAuditScore?: number | null;
  directorBrief?: WholeSiteBrief;
  agentTrace?: string[];
  followUpChips?: CompanionFollowUpChip[];
  aiSource?: AiResultSource;
  fallbackReason?: string;
}

export interface SavedLiveSnapshot {
  id: 'A' | 'B';
  label: string;
  edits: EditSession[];
  timestamp: number;
}

interface CompanionTurn extends CompanionTurnPayload {
  id: string;
  prompt: string;
  analysisMs?: number;
}

interface FloatingPos {
  x: number;
  y: number;
}

const THINKING_PHASES = [
  'Reading layout…',
  'Checking contrast & targets…',
  'Staging updates…',
] as const;

const MAX_COMPANION_TURNS = 8;
const PANEL_POS_KEY = 'morph_companion_panel_pos';

function loadSavedPos(key: string): FloatingPos | null {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { x?: unknown; y?: unknown };
    if (typeof parsed.x === 'number' && typeof parsed.y === 'number') {
      return { x: parsed.x, y: parsed.y };
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function savePos(key: string, pos: FloatingPos | null): void {
  try {
    if (pos === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, JSON.stringify(pos));
  } catch {
    // ignore storage errors
  }
}

function clampPos(pos: FloatingPos, el: HTMLElement | null): FloatingPos {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const w = el?.offsetWidth || 160;
  const h = el?.offsetHeight || 44;
  return {
    x: Math.max(12, Math.min(vw - w - 12, Math.round(pos.x))),
    y: Math.max(12, Math.min(vh - h - 12, Math.round(pos.y))),
  };
}

interface StitchCompanionProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  selectedNode: FiberNodeInfo | null;
  activeTool?: 'select' | 'move' | 'text' | 'comment';
  dockSide?: 'left' | 'right' | 'center';
  theme: 'dark' | 'light';
  aiProvider?: MorphAiProvider;
  generating?: boolean;
  designDiff: DesignDiffState | null;
  getHmrStatus?: (id: string) => 'pending-hmr' | 'verified' | undefined;
  onSubmitPartnerTurn: (submission: CompanionSubmission) => Promise<CompanionTurnPayload> | CompanionTurnPayload;
  onPreviewStyleVariant?: (variant: StyleVariantCandidate | null) => void;
  onApplyStyleVariant?: (variant: StyleVariantCandidate) => void;
  onPreviewCopyRewrite?: (text: string | null) => void;
  onApplyCopyRewrite?: (rewrite: CopyRewriteCandidate) => void;
  onPreviewFixItem?: (item: CompanionFixItem | null) => void;
  onApplyFixItem?: (item: CompanionFixItem) => void;
  onUpdateDesignDiff: (patch: Partial<DesignDiffState> | null) => void;
  onUndoLast?: () => void;
  onOpenExport: () => void;
  onClearSelection?: () => void;
  openReviewTrigger?: number;
  wholeSiteReviewTrigger?: { id: number; sectionScope?: SiteSectionItem | null } | null;
  directorVerificationNotes?: Readonly<Record<string, string>>;
  onPreviewDirectorPatch?: (patch: LiveDesignPatch | null) => void;
  onApplyDirectorPatch?: (patch: LiveDesignPatch) => boolean | void | Promise<boolean>;
  onApplyAllDirectorPatches?: (patches: LiveDesignPatch[]) => string[] | void | Promise<string[]>;
  onRegenerateBlueprint?: (
    card: StructuralRedesignCard,
    brief: WholeSiteBrief,
    customNote: string
  ) => Promise<StructuralRedesignCard | null>;
  exportQueueCount?: number;
  acceptedCodePlanIds?: ReadonlySet<string>;
  onAcceptCodePlan?: (plan: AcceptedCodePlan) => void;
  onStageReviewFocus?: (
    focus: {
      itemId: string;
      kind: 'live' | 'code';
      title: string;
      targetVreId?: string;
      patch?: LiveDesignPatch;
      card?: StructuralRedesignCard;
      onAccept: () => void;
      onDecline: () => void;
    } | null
  ) => void;
  onOpenSourceFile?: (filePath: string) => void;
  responsiveOverflowCount?: number;
  onFixMobileOverflows?: () => void;
  savedSnapshots?: SavedLiveSnapshot[];
  activeSnapshotId?: 'A' | 'B' | null;
  onSaveSnapshot?: (slot: 'A' | 'B') => void;
  onSelectSnapshot?: (slot: 'A' | 'B') => void;
  onHighlightSection?: (vreId?: string) => void;
  onSaveScreenshotAsDesignMd?: (
    image: { dataUrl: string; fileName?: string },
    tier: GeminiModelTier
  ) => Promise<{ fileName: string; colorCount: number; fontCount: number; source: 'gemini' | 'local' } | null>;
  onHoverCodePlan?: (card: StructuralRedesignCard | null) => void;
  autoStageSafeFixes?: boolean;
  aiAutonomyMode?: MorphAiAutonomyMode;
  onChangeAiAutonomyMode?: (mode: MorphAiAutonomyMode) => void;
  onStartAutopilotPlan?: (
    plan: SiteDesignDirectorPlan,
    opts?: { onlySafeLive?: boolean; includeCodePlans?: boolean }
  ) => void;
  choreographerAppliedIds?: ReadonlySet<string>;
  externalDraftTrigger?: { id: number; text: string; autoSubmit?: boolean } | null;
  streamingPreviewText?: string;
  regressionNotice?: { count: number; summary: string; prompt: string; vreId?: string } | null;
  onFixRegression?: (prompt: string) => void;
  onDismissRegression?: () => void;
  aiPhase?: 'idle' | 'thinking' | 'streaming' | 'applying' | 'partial-success' | 'rate-limited' | 'auth-error' | 'offline' | 'aborted' | 'error';
  aiErrorMessage?: string | null;
  aiRetryAfterMs?: number;
  partialApplyMessage?: string;
  onStopAiRun?: () => void;
  onRetryLastAi?: () => void;
  onOpenApiSettings?: () => void;
  onRevertAiBatch?: () => void;
  onDismissAiState?: () => void;
  aiApiKey?: string;
  onAiApiKeySaved?: (apiKey: string) => void;
  onTryThreeDirections?: () => void;
}

export const StitchCompanion: React.FC<StitchCompanionProps> = React.memo(({
  open,
  onClose,
  selectedNode,
  activeTool = 'select',
  dockSide = 'right',
  theme,
  aiProvider = 'none',
  generating = false,
  designDiff,
  getHmrStatus,
  onSubmitPartnerTurn,
  onPreviewStyleVariant,
  onApplyStyleVariant,
  onPreviewCopyRewrite,
  onApplyCopyRewrite,
  onPreviewFixItem,
  onApplyFixItem,
  onUpdateDesignDiff,
  onUndoLast,
  onOpenExport,
  onClearSelection,
  openReviewTrigger = 0,
  wholeSiteReviewTrigger = null,
  directorVerificationNotes,
  onPreviewDirectorPatch,
  onApplyDirectorPatch,
  onApplyAllDirectorPatches,
  onRegenerateBlueprint,
  exportQueueCount = 0,
  acceptedCodePlanIds,
  onAcceptCodePlan,
  onStageReviewFocus,
  onOpenSourceFile,
  onHighlightSection,
  onSaveScreenshotAsDesignMd,
  onHoverCodePlan,
  autoStageSafeFixes = false,
  aiAutonomyMode = 'autopilot',
  onChangeAiAutonomyMode,
  onStartAutopilotPlan,
  choreographerAppliedIds,
  externalDraftTrigger = null,
  streamingPreviewText = '',
  regressionNotice = null,
  onFixRegression,
  onDismissRegression,
  aiPhase = 'idle',
  aiErrorMessage = null,
  aiRetryAfterMs,
  partialApplyMessage = '',
  onStopAiRun,
  onRetryLastAi,
  onOpenApiSettings,
  onRevertAiBatch,
  onDismissAiState,
  aiApiKey,
  onAiApiKeySaved,
  onTryThreeDirections,
}) => {
  const [retryCountdownSec, setRetryCountdownSec] = useState(0);
  const [pendingKeyRun, setPendingKeyRun] = useState<{
    rawText: string;
    explicitCommand?: CompanionCommandId | null;
    options?: { forceWholePageReview?: boolean; borrowStyleOnly?: boolean; sectionScope?: SiteSectionItem | null };
  } | null>(null);
  useEffect(() => {
    if (aiPhase !== 'rate-limited' || !aiRetryAfterMs || aiRetryAfterMs <= 0) {
      setRetryCountdownSec(0);
      return;
    }
    const targetMs = Date.now() + aiRetryAfterMs;
    const tick = () => {
      const remaining = Math.max(0, Math.ceil((targetMs - Date.now()) / 1000));
      setRetryCountdownSec(remaining);
    };
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [aiPhase, aiRetryAfterMs]);
  const [draft, setDraft] = useState('');
  const [savingDesignMd, setSavingDesignMd] = useState(false);
  const [turns, setTurns] = useState<CompanionTurn[]>([]);
  const [pinnedCommand, setPinnedCommand] = useState<CompanionCommandId | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [appliedVariantId, setAppliedVariantId] = useState<string | null>(null);
  const [appliedCopyId, setAppliedCopyId] = useState<string | null>(null);
  const [dismissedFixIds, setDismissedFixIds] = useState<Set<string>>(() => new Set());
  const [appliedFixIds, setAppliedFixIds] = useState<Set<string>>(() => new Set());
  const [appliedDirectorPatchIds, setAppliedDirectorPatchIds] = useState<Set<string>>(() => new Set());
  const [declinedDirectorIds, setDeclinedDirectorIds] = useState<Set<string>>(() => new Set());
  const [activeSpotlightId, setActiveSpotlightId] = useState<string | null>(null);
  const [blinkOffId, setBlinkOffId] = useState<string | null>(null);
  const [revisedTurnNotices, setRevisedTurnNotices] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [streamingTurnId, setStreamingTurnId] = useState<string | null>(null);
  const [streamWordCount, setStreamWordCount] = useState(0);
  const [pendingImage, setPendingImage] = useState<{ dataUrl: string; fileName?: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [eyesVerifiedFlash, setEyesVerifiedFlash] = useState(false);
  const [scanSweepKey, setScanSweepKey] = useState(0);
  const [openIntentDrawer, setOpenIntentDrawer] = useState<'none' | 'tidy' | 'morph' | 'skill' | 'ship'>('none');
  const [isFocused, setIsFocused] = useState(false);
  const [panelPos, setPanelPos] = useState<FloatingPos | null>(() => loadSavedPos(PANEL_POS_KEY));
  const [skillsState, setSkillsState] = useState<MorphSkillsState>(() => loadSkillsState());
  const [skillsPopoverOpen, setSkillsPopoverOpen] = useState(false);
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<Set<string>>(() => new Set());
  const [identitySeedOpen, setIdentitySeedOpen] = useState(false);
  const [identitySeedText, setIdentitySeedText] = useState('');

  useEffect(() => {
    const syncSkills = () => setSkillsState(loadSkillsState());
    window.addEventListener('morph:skills-updated', syncSkills);
    return () => window.removeEventListener('morph:skills-updated', syncSkills);
  }, []);

  const allSkills = useMemo(() => getAllSkills(skillsState.customSkills), [skillsState.customSkills]);
  const activeSkills = useMemo(() => getActiveSkills(skillsState), [skillsState]);
  const suggestedSkill = useMemo(
    () =>
      suggestSkillsForContext({
        prompt: draft,
        selectedNode,
        activeSkillIds: skillsState.activeSkillIds,
        allSkills,
        dismissedIds: dismissedSuggestionIds,
      }),
    [draft, selectedNode, skillsState.activeSkillIds, allSkills, dismissedSuggestionIds]
  );

  const handleToggleSkill = useCallback((skillId: string) => {
    setSkillsState((prev) => toggleActiveSkill(prev, skillId));
  }, []);
  const handleAddSkill = useCallback((skill: MorphAgentSkill) => {
    setSkillsState((prev) => upsertCustomSkill(prev, skill, true));
  }, []);
  const handleDeleteSkill = useCallback((skillId: string) => {
    setSkillsState((prev) => deleteCustomSkill(prev, skillId));
  }, []);
  const handleDismissSuggestion = useCallback((skillId: string) => {
    setDismissedSuggestionIds((prev) => {
      const next = new Set(prev);
      next.add(skillId);
      return next;
    });
  }, []);

  const submitStartedAtRef = useRef(0);
  const requestSeqRef = useRef(0);
  const autoStagedTurnIdsRef = useRef<Set<string>>(new Set());
  const lastExternalDraftIdRef = useRef(0);
  const seenVerifiedIdsRef = useRef<Set<string>>(new Set());
  const lastReviewTriggerRef = useRef(0);
  const lastWholeSiteTriggerRef = useRef(0);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const panelDragRef = useRef<{ startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);

  const reducedMotion = usePrefersReducedMotion();
  const reducedMotionRef = useRef(reducedMotion);
  reducedMotionRef.current = reducedMotion;
  const isThinking = isSubmitting || generating;
  const companionZIndex = isFocused ? Z_LAYERS.FLOATING_WINDOW_FOCUSED : Z_LAYERS.FLOATING_WINDOW;
  const acceptedCodeSet = useMemo(() => acceptedCodePlanIds ?? new Set<string>(), [acceptedCodePlanIds]);
  const mentionItems = useMemo(() => (mentionQuery === null ? [] : filterMentionCommands(mentionQuery)), [mentionQuery]);
  const allFixItems = useMemo(() => turns.flatMap((t) => t.fixItems ?? []), [turns]);

  useEffect(() => {
    const onResize = () => {
      setPanelPos((prev) => (prev ? clampPos(prev, panelRef.current) : null));
    };
    const onOutsidePointer = (e: PointerEvent) => {
      const path = e.composedPath?.() ?? [];
      if (panelRef.current && path.includes(panelRef.current)) return;
      setIsFocused(false);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (panelDragRef.current) {
        const d = panelDragRef.current;
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        d.moved = true;
        setPanelPos(clampPos({ x: d.originX + dx, y: d.originY + dy }, panelRef.current));
      }
    };
    const onPointerUp = () => {
      if (panelDragRef.current) {
        const moved = panelDragRef.current.moved;
        panelDragRef.current = null;
        if (moved) setPanelPos((cur) => { if (cur) savePos(PANEL_POS_KEY, cur); return cur; });
      }
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointerdown', onOutsidePointer, true);
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerdown', onOutsidePointer, true);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  // Word-by-word reveal timer for StreamingResponse (~30ms/word)
  useEffect(() => {
    if (!streamingTurnId) return;
    const turn = turns.find((t) => t.id === streamingTurnId);
    const words = turn?.reply.split(/\s+/).filter(Boolean) ?? [];
    if (reducedMotion || words.length <= 1) {
      setStreamingTurnId(null);
      return;
    }
    const timer = window.setInterval(() => {
      setStreamWordCount((count) => {
        if (count + 1 >= words.length) {
          window.clearInterval(timer);
          setStreamingTurnId(null);
          return words.length;
        }
        return count + 1;
      });
    }, 30);
    return () => window.clearInterval(timer);
  }, [streamingTurnId, turns, reducedMotion]);

  // Brief emerald check flash on Morph Eyes pill when HMR verifies a fix
  useEffect(() => {
    if (!getHmrStatus || allFixItems.length === 0) return;
    let found = false;
    for (const item of allFixItems) {
      if (getHmrStatus(item.id) === 'verified' && !seenVerifiedIdsRef.current.has(item.id)) {
        seenVerifiedIdsRef.current.add(item.id);
        found = true;
      }
    }
    if (!found) return;
    setEyesVerifiedFlash(true);
    const timer = window.setTimeout(() => setEyesVerifiedFlash(false), 1800);
    return () => window.clearTimeout(timer);
  }, [allFixItems, getHmrStatus]);

  useEffect(() => {
    if (!open) onHoverCodePlan?.(null);
  }, [open, onHoverCodePlan]);

  useEffect(() => {
    if (scanSweepKey === 0) return;
    const timer = window.setTimeout(() => setScanSweepKey(0), 650);
    return () => window.clearTimeout(timer);
  }, [scanSweepKey]);

  const closeMentionMenu = () => {
    setMentionQuery(null);
    setMentionRange(null);
    setMentionIndex(0);
  };

  const selectMentionItem = (item: CompanionCommandDef) => {
    setPinnedCommand(item.id);
    if (mentionRange) {
      setDraft(`${draft.slice(0, mentionRange.start)}${draft.slice(mentionRange.end)}`.replace(/^\s+/, ''));
    }
    closeMentionMenu();
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const handleImageFile = (file: File | null | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setPendingImage({ dataUrl, fileName: file.name || 'reference.png' });
      if (!selectedNode) {
        onUpdateDesignDiff({
          imageDataUrl: dataUrl,
          fileName: file.name || 'reference.png',
          mode: 'opacity',
          opacity: 50,
          splitPercent: 50,
          offsetX: 0,
          offsetY: 0,
        });
        setPinnedCommand('diff');
      } else if (pinnedCommand === 'diff') {
        setPinnedCommand(null);
      }
      textareaRef.current?.focus();
    };
    reader.readAsDataURL(file);
  };

  const commitTurn = useCallback(
    (prompt: string, result: CompanionTurnPayload, analysisMs: number) => {
      const turnId = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      setTurns((prev) => [...prev.slice(-(MAX_COMPANION_TURNS - 1)), { id: turnId, prompt, analysisMs, ...result }]);
      if (!reducedMotionRef.current && (result.reply || '').split(/\s+/).filter(Boolean).length > 1) {
        setStreamWordCount(1);
        setStreamingTurnId(turnId);
      } else {
        setStreamingTurnId(null);
      }
    },
    []
  );

  const dispatchPrompt = async (
    rawText: string,
    explicitCommand?: CompanionCommandId | null,
    options?: { forceWholePageReview?: boolean; borrowStyleOnly?: boolean; sectionScope?: SiteSectionItem | null },
    hasKeyOverride?: boolean
  ) => {
    const text = rawText.trim();
    const activeCommand = explicitCommand !== undefined ? explicitCommand : pinnedCommand;
    if (!text && !pendingImage && !activeCommand) return;

    const needsGeminiKey =
      !hasKeyOverride &&
      aiApiKey !== undefined &&
      !aiApiKey.trim() &&
      aiProvider !== 'custom';
    if (needsGeminiKey) {
      setPendingKeyRun({ rawText, explicitCommand, options });
      return;
    }

    const isRefRestyle =
      Boolean(options?.borrowStyleOnly) ||
      (activeCommand !== 'diff' &&
        activeCommand !== 'review' &&
        detectReferenceRestyleIntent(text, Boolean(pendingImage), Boolean(selectedNode)));

    const routed = routeCompanionPrompt({
      prompt: text,
      pinnedCommand: isRefRestyle ? null : activeCommand,
      hasPastedImage: isRefRestyle ? false : Boolean(pendingImage),
    });

    const isWholePageReview =
      routed.action === 'review' && Boolean(options?.forceWholePageReview || !selectedNode);
    const autoGeminiTier: GeminiModelTier = isWholePageReview ? 'deep' : 'fast';

    const submission: CompanionSubmission = {
      rawPrompt:
        text ||
        (isRefRestyle ? 'Borrow style tokens from reference screenshot' : pendingImage ? 'Compare reference screenshot' : routed.command ? `@${routed.command}` : 'Refine selection'),
      cleanedPrompt: routed.cleanedPrompt,
      action: isRefRestyle ? 'style' : routed.action,
      command: isRefRestyle ? null : routed.command,
      pastedImage: pendingImage ?? undefined,
      referenceRestyle: isRefRestyle || undefined,
      borrowStyleOnly: options?.borrowStyleOnly || undefined,
      geminiModelTier: aiProvider === 'gemini' ? autoGeminiTier : undefined,
      forceWholePageReview: options?.forceWholePageReview || undefined,
      sectionScope: options?.sectionScope ?? undefined,
    };

    if (routed.action === 'review' && (submission.forceWholePageReview || !selectedNode)) {
      setAppliedDirectorPatchIds(new Set());
      setDeclinedDirectorIds(new Set());
      setActiveSpotlightId(null);
      onHighlightSection?.();
      if (!reducedMotion) {
        setScanSweepKey((k) => k + 1);
      }
    }

    // Natural steering after declining revises the staged Code proposal in place
    const latestTurn = turns[turns.length - 1];
    if (!explicitCommand && !text.startsWith('@') && latestTurn?.directorPlan && latestTurn.directorBrief && onRegenerateBlueprint) {
      const targetCard =
        latestTurn.directorPlan.redesignBlueprints.find((c) => declinedDirectorIds.has(c.id)) ??
        (activeSpotlightId ? latestTurn.directorPlan.redesignBlueprints.find((c) => c.id === activeSpotlightId) : undefined);
      const isSteer =
        declinedDirectorIds.size > 0 ||
        /\b(minimal|simpler|cleaner|bolder|softer|tighter|spacious|editorial|less clutter|revise|instead|prefer|try again|different)\b/i.test(text);
      if (targetCard && isSteer) {
        const seq = ++requestSeqRef.current;
        setPendingPrompt(text);
        setIsSubmitting(true);
        submitStartedAtRef.current = Date.now();
        try {
          const revised = await onRegenerateBlueprint(targetCard, latestTurn.directorBrief, text);
          if (seq === requestSeqRef.current && revised) {
            setTurns((prev) =>
              prev.map((t) =>
                t.id === latestTurn.id && t.directorPlan
                  ? {
                      ...t,
                      directorPlan: {
                        ...t.directorPlan,
                        redesignBlueprints: t.directorPlan.redesignBlueprints.map((c) =>
                          c.id === targetCard.id ? { ...revised, id: targetCard.id } : c
                        ),
                      },
                    }
                  : t
              )
            );
            setDeclinedDirectorIds((prev) => {
              const next = new Set(prev);
              next.delete(targetCard.id);
              return next;
            });
            setRevisedTurnNotices((prev) => ({ ...prev, [latestTurn.id]: 'Revised in place' }));
            setActiveSpotlightId(targetCard.id);
            setDraft('');
            setPendingImage(null);
            closeMentionMenu();
            return;
          }
        } finally {
          if (seq === requestSeqRef.current) {
            setPendingPrompt(null);
            setIsSubmitting(false);
          }
        }
      }
    }

    const seq = ++requestSeqRef.current;
    const isReasoning = routed.action === 'review' || routed.action === 'diff' || aiProvider !== 'none';
    const minHoldMs = reducedMotion ? 0 : isReasoning ? 700 : 160;
    setPendingPrompt(submission.rawPrompt);
    setIsSubmitting(true);
    submitStartedAtRef.current = Date.now();

    try {
      const parsedSeed = identitySeedText.trim() ? parseIdentitySeed(identitySeedText) : undefined;
      const result = await onSubmitPartnerTurn(
        parsedSeed && (parsedSeed.name || parsedSeed.role || parsedSeed.projects?.length)
          ? { ...submission, identitySeed: parsedSeed }
          : submission
      );
      const elapsed = Date.now() - submitStartedAtRef.current;
      if (elapsed < minHoldMs) {
        await new Promise<void>((r) => window.setTimeout(r, minHoldMs - elapsed));
      }
      if (seq !== requestSeqRef.current) return;
      commitTurn(submission.rawPrompt, result, Math.max(0, Date.now() - submitStartedAtRef.current));
      setDraft('');
      setPendingImage(null);
      closeMentionMenu();
      if (routed.command === 'review') setPinnedCommand('review');
    } finally {
      if (seq === requestSeqRef.current) {
        setPendingPrompt(null);
        setIsSubmitting(false);
      }
    }
  };

  useEffect(() => {
    if (openReviewTrigger > lastReviewTriggerRef.current) {
      lastReviewTriggerRef.current = openReviewTrigger;
      setPinnedCommand('review');
      void dispatchPrompt('@review', 'review');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openReviewTrigger]);

  useEffect(() => {
    if (externalDraftTrigger && externalDraftTrigger.id > lastExternalDraftIdRef.current) {
      lastExternalDraftIdRef.current = externalDraftTrigger.id;
      setPinnedCommand(null);
      if (externalDraftTrigger.autoSubmit) {
        void dispatchPrompt(externalDraftTrigger.text);
      } else {
        setDraft(externalDraftTrigger.text);
        window.requestAnimationFrame(() => textareaRef.current?.focus());
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalDraftTrigger]);

  useEffect(() => {
    if (wholeSiteReviewTrigger && wholeSiteReviewTrigger.id > lastWholeSiteTriggerRef.current) {
      lastWholeSiteTriggerRef.current = wholeSiteReviewTrigger.id;
      setPinnedCommand('review');
      const scope = wholeSiteReviewTrigger.sectionScope ?? null;
      void dispatchPrompt(scope ? `@review ${scope.label}` : '@review whole page', 'review', {
        forceWholePageReview: true,
        sectionScope: scope,
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wholeSiteReviewTrigger]);

  const acceptReviewItem = useCallback((item: DirectorReviewItem) => {
    if (item.fixItem) {
      const fix = item.fixItem;
      onPreviewFixItem?.(null);
      setDismissedFixIds((prev) => {
        if (!prev.has(fix.id)) return prev;
        const next = new Set(prev);
        next.delete(fix.id);
        return next;
      });
      setAppliedFixIds((prev) => new Set(prev).add(fix.id));
      onApplyFixItem?.(fix);
      setActiveSpotlightId((cur) => (cur === item.id ? null : cur));
      return;
    }
    setDeclinedDirectorIds((prev) => {
      if (!prev.has(item.id)) return prev;
      const next = new Set(prev);
      next.delete(item.id);
      return next;
    });
    if (item.kind === 'live' && item.patch) {
      const patch = item.patch;
      onPreviewDirectorPatch?.(null);
      setAppliedDirectorPatchIds((prev) => new Set(prev).add(patch.id));
      void Promise.resolve(onApplyDirectorPatch?.(patch)).then((ok) => {
        if (ok === false) {
          setAppliedDirectorPatchIds((prev) => {
            const next = new Set(prev);
            next.delete(patch.id);
            return next;
          });
        }
      });
    } else if (item.kind === 'code' && item.card) {
      onAcceptCodePlan?.(toAcceptedCodePlan(item.card));
    }
    setActiveSpotlightId((cur) => (cur === item.id ? null : cur));
    setBlinkOffId(null);
  }, [onAcceptCodePlan, onApplyDirectorPatch, onApplyFixItem, onPreviewDirectorPatch, onPreviewFixItem]);

  const declineReviewItem = useCallback((item: DirectorReviewItem) => {
    if (item.fixItem) {
      const fix = item.fixItem;
      onPreviewFixItem?.(null);
      setDismissedFixIds((prev) => new Set(prev).add(fix.id));
      if (typeof window !== 'undefined') {
        void recordTasteSignal(window.location.hostname, { kind: 'dismiss-rule', ruleId: fix.id });
      }
      setActiveSpotlightId((cur) => (cur === item.id ? null : cur));
      return;
    }
    if (item.kind === 'live') onPreviewDirectorPatch?.(null);
    setDeclinedDirectorIds((prev) => new Set(prev).add(item.id));
    setActiveSpotlightId((cur) => (cur === item.id ? null : cur));
    setBlinkOffId(null);
  }, [onPreviewDirectorPatch, onPreviewFixItem]);

  const acceptAllReviewItems = (items: DirectorReviewItem[]) => {
    const fixList = items.filter((i) => i.fixItem).map((i) => i.fixItem!);
    if (fixList.length > 0) {
      onPreviewFixItem?.(null);
      setAppliedFixIds((prev) => {
        const next = new Set(prev);
        for (const fix of fixList) next.add(fix.id);
        return next;
      });
      for (const fix of fixList) onApplyFixItem?.(fix);
    }
    const livePatches = items.filter((i) => i.kind === 'live' && i.patch).map((i) => i.patch!);
    const codeCards = items.filter((i) => i.kind === 'code' && i.card).map((i) => i.card!);
    if (livePatches.length > 0) {
      const batchIds = livePatches.map((p) => p.id);
      setAppliedDirectorPatchIds((prev) => {
        const next = new Set(prev);
        for (const id of batchIds) next.add(id);
        return next;
      });
      void Promise.resolve(onApplyAllDirectorPatches?.(livePatches)).then((keptIds) => {
        if (!Array.isArray(keptIds)) return;
        const keptSet = new Set(keptIds);
        setAppliedDirectorPatchIds((prev) => {
          const next = new Set(prev);
          for (const id of batchIds) if (!keptSet.has(id)) next.delete(id);
          return next;
        });
      });
    }
    for (const card of codeCards) onAcceptCodePlan?.(toAcceptedCodePlan(card));
    setActiveSpotlightId(null);
    setBlinkOffId(null);
    onPreviewDirectorPatch?.(null);
  };

  const declineAllReviewItems = (items: DirectorReviewItem[]) => {
    const fixList = items.filter((i) => i.fixItem).map((i) => i.fixItem!);
    if (fixList.length > 0) {
      onPreviewFixItem?.(null);
      setDismissedFixIds((prev) => {
        const next = new Set(prev);
        for (const fix of fixList) next.add(fix.id);
        return next;
      });
      if (typeof window !== 'undefined') {
        for (const fix of fixList) {
          void recordTasteSignal(window.location.hostname, { kind: 'dismiss-rule', ruleId: fix.id });
        }
      }
    }
    onPreviewDirectorPatch?.(null);
    setDeclinedDirectorIds((prev) => {
      const next = new Set(prev);
      for (const item of items) {
        if (!item.fixItem) next.add(item.id);
      }
      return next;
    });
    setActiveSpotlightId(null);
    setBlinkOffId(null);
  };

  const activeDirectorTurn = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i--) if (turns[i].directorPlan) return turns[i];
    return null;
  }, [turns]);

  const activePendingReviewItems = useMemo(() => {
    if (!activeDirectorTurn?.directorPlan) return [] as DirectorReviewItem[];
    return buildDirectorReviewItems(activeDirectorTurn.directorPlan).filter((item) => {
      const isAcc = item.kind === 'live' ? appliedDirectorPatchIds.has(item.id) : acceptedCodeSet.has(item.id);
      return !isAcc && !declinedDirectorIds.has(item.id);
    });
  }, [activeDirectorTurn, appliedDirectorPatchIds, acceptedCodeSet, declinedDirectorIds]);

  // Sync live-applied IDs from the embodied choreographer sweep into ApprovalDeck rows
  useEffect(() => {
    if (!choreographerAppliedIds || choreographerAppliedIds.size === 0) return;
    setAppliedDirectorPatchIds((prev) => {
      let changed = false;
      const next = new Set(prev);
      for (const id of choreographerAppliedIds) {
        if (!next.has(id)) {
          next.add(id);
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [choreographerAppliedIds]);

  // Execute embodied Gemini agent sweep automatically in `autopilot` mode, or fall back to safe auto-staging in `review-first` mode
  useEffect(() => {
    if (!activeDirectorTurn?.directorPlan) return;
    if (autoStagedTurnIdsRef.current.has(activeDirectorTurn.id)) return;

    if (aiAutonomyMode === 'autopilot' && onStartAutopilotPlan) {
      autoStagedTurnIdsRef.current.add(activeDirectorTurn.id);
      onStartAutopilotPlan(activeDirectorTurn.directorPlan, {
        onlySafeLive: false,
        includeCodePlans: true,
      });
      return;
    }

    if (!autoStageSafeFixes) return;
    autoStagedTurnIdsRef.current.add(activeDirectorTurn.id);
    const lowRisk = activeDirectorTurn.directorPlan.livePatches.filter((patch) => {
      if (patch.needsTarget) return false;
      const text = `${patch.id} ${patch.title} ${patch.lawBadge} ${patch.rationale}`.toLowerCase();
      const props = Object.keys(patch.cssOverrides).map((k) => k.toLowerCase());
      return /contrast|wcag|\baa\b/.test(text) || /44px|tap|touch/.test(text) || props.includes('minheight') || props.includes('minwidth') || (props.includes('whitespace') && patch.cssOverrides.whiteSpace === 'nowrap');
    });
    if (lowRisk.length === 0) return;
    const ids = lowRisk.map((p) => p.id);
    setAppliedDirectorPatchIds((prev) => new Set([...prev, ...ids]));
    void Promise.resolve(onApplyAllDirectorPatches?.(lowRisk)).then((keptIds) => {
      if (!Array.isArray(keptIds)) return;
      const keptSet = new Set(keptIds);
      setAppliedDirectorPatchIds((prev) => {
        const next = new Set(prev);
        for (const id of ids) if (!keptSet.has(id)) next.delete(id);
        return next;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiAutonomyMode, autoStageSafeFixes, activeDirectorTurn?.id]);

  useEffect(() => {
    if (!onStageReviewFocus) return;
    if (!open || activePendingReviewItems.length === 0) {
      onStageReviewFocus(null);
      return;
    }
    const target = activePendingReviewItems.find((i) => i.id === activeSpotlightId) ?? null;
    if (!target) {
      onStageReviewFocus(null);
      return;
    }
    const targetVreId = target.kind === 'live' ? target.patch?.targetVreId : undefined;
    if (targetVreId) onHighlightSection?.(targetVreId);
    onStageReviewFocus({
      itemId: target.id,
      kind: target.kind,
      title: target.title,
      targetVreId,
      patch: target.patch,
      card: target.card,
      onAccept: () => acceptReviewItem(target),
      onDecline: () => declineReviewItem(target),
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activeSpotlightId, activePendingReviewItems]);

  // Keyboard review shortcuts: ↑/↓ spotlight, A/Enter accept, D/Backspace decline, B blink, Shift+Enter accept all
  useEffect(() => {
    if (!open || activePendingReviewItems.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = (typeof e.composedPath === 'function' ? e.composedPath()[0] : e.target) as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        tag === 'BUTTON' ||
        tag === 'A' ||
        tag === 'SUMMARY' ||
        target?.isContentEditable
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const cur = activePendingReviewItems.find((i) => i.id === activeSpotlightId) ?? activePendingReviewItems[0];
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const curIdx = activePendingReviewItems.findIndex((i) => i.id === activeSpotlightId);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx = curIdx === -1 ? (delta === 1 ? 0 : activePendingReviewItems.length - 1) : (curIdx + delta + activePendingReviewItems.length) % activePendingReviewItems.length;
        const nextItem = activePendingReviewItems[nextIdx];
        setActiveSpotlightId(nextItem.id);
        setBlinkOffId(null);
        onPreviewDirectorPatch?.(nextItem.kind === 'live' ? nextItem.patch ?? null : null);
      } else if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault();
        acceptAllReviewItems(activePendingReviewItems);
      } else if (cur && (e.key === 'Enter' || e.key.toLowerCase() === 'a')) {
        e.preventDefault();
        acceptReviewItem(cur);
      } else if (cur && (e.key === 'Backspace' || e.key.toLowerCase() === 'd')) {
        e.preventDefault();
        declineReviewItem(cur);
      } else if (cur && cur.kind === 'live' && cur.patch && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        if (blinkOffId === cur.id) {
          setBlinkOffId(null);
          onPreviewDirectorPatch?.(cur.patch);
        } else {
          setBlinkOffId(cur.id);
          onPreviewDirectorPatch?.(null);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activePendingReviewItems, activeSpotlightId, blinkOffId]);

  const startPanelDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 || !panelRef.current) return;
    if ((e.target as HTMLElement | null)?.closest('button, input, textarea, select, a, [role="slider"]')) return;
    setIsFocused(true);
    const rect = panelRef.current.getBoundingClientRect();
    panelDragRef.current = { startX: e.clientX, startY: e.clientY, originX: rect.left, originY: rect.top, moved: false };
  };

  const renderDiffControls = () => {
    if (!designDiff) return null;
    const modes: Array<{ id: DesignDiffMode; label: string }> = [
      { id: 'opacity', label: 'Overlay' },
      { id: 'split', label: 'Split' },
    ];
    return (
      <div
        className="space-y-2 rounded-[14px] bg-surface-sc-high p-3"
        style={{ border: '1px solid var(--morph-hairline)' }}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="grid flex-1 grid-cols-2 gap-0.5 rounded-[10px] bg-surface-sc p-0.5 text-[11px]">
            {modes.map((m) => {
              const active =
                designDiff.mode === m.id || (m.id === 'opacity' && designDiff.mode === 'difference');
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdateDesignDiff({ mode: m.id })}
                  className={`morph-press h-6 rounded-[8px] font-medium transition-colors duration-[120ms] ${
                    active ? 'bg-[#2563EB] text-white' : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            onClick={() => onUpdateDesignDiff(null)}
            aria-label="Close design diff overlay"
            title="Close diff"
            className="morph-press flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors duration-[120ms] hover:bg-surface-sc hover:text-ink"
          >
            <X className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
        {designDiff.mode !== 'split' && (
          <label className="flex items-center gap-2 text-[11px] text-ink-muted">
            <span className="shrink-0">Opacity</span>
            <input
              type="range"
              min={0}
              max={100}
              value={designDiff.opacity}
              onChange={(e) => onUpdateDesignDiff({ opacity: Number(e.target.value) })}
              className="h-1 flex-1 accent-[#2563EB]"
            />
            <span className="w-8 text-right font-mono tabular-nums text-ink">{designDiff.opacity}%</span>
          </label>
        )}
      </div>
    );
  };

  if (!open) {
    return null;
  }

  const starterPills = [
    { id: 'review', label: 'Review page', run: () => void dispatchPrompt('@review', 'review') },
    { id: 'diff', label: 'Compare design', run: () => void dispatchPrompt('@diff', 'diff') },
  ];

  const activePlaceholder = pinnedCommand
    ? COMMAND_BY_ID[pinnedCommand].placeholder
    : selectedNode
      ? `Refine <${selectedNode.componentName} /> or type @…`
      : 'Ask Morph or type @…';

  const scrollFollowKey = `${turns.length}-${isThinking ? 1 : 0}-${streamingTurnId ?? ''}-${streamWordCount}-${streamingPreviewText.length}`;

  return (
    <>
      {scanSweepKey > 0 && (
        <div
          key={scanSweepKey}
          aria-hidden="true"
          className="morph-scan-sweep pointer-events-none fixed left-0 right-0 top-0 h-[2px] bg-[#2563EB]"
          style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
        />
      )}
    <div
      ref={panelRef}
      data-morph-ignore="true"
      onPointerDown={(e) => {
        setIsFocused(true);
        if (activeTool === 'move') startPanelDrag(e);
      }}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        handleImageFile(e.dataTransfer.files?.[0]);
      }}
      style={{
        zIndex: companionZIndex,
        ...(panelPos ? { left: panelPos.x, top: panelPos.y, right: 'auto', bottom: 'auto' } : {}),
      }}
      className={`pointer-events-auto morph-enter morph-island fixed flex max-h-[min(calc(100vh-140px),640px)] w-[368px] max-w-[calc(100vw-24px)] flex-col gap-4 rounded-[20px] p-4 text-ink ${
        panelPos ? '' : dockSide === 'left' ? 'bottom-[68px] right-3' : 'bottom-[68px] left-3'
      } ${dragOver ? 'ring-2 ring-[#2563EB]' : ''}`}
    >
      {isThinking && <div aria-hidden="true" className="morph-thinking-rim" />}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => { handleImageFile(e.target.files?.[0]); e.target.value = ''; }}
      />

      {/* Minimal Header: Title · Clear · Close */}
      <div
        onPointerDown={startPanelDrag}
        onDoubleClick={(e) => {
          if ((e.target as HTMLElement | null)?.closest('button')) return;
          setPanelPos(null);
          savePos(PANEL_POS_KEY, null);
        }}
        title="Drag to move · Double-click to reset"
        className="flex shrink-0 cursor-grab select-none items-center justify-between gap-2 active:cursor-grabbing"
      >
        <div className="flex items-center gap-2">
          <span
            aria-label={eyesVerifiedFlash ? 'HMR verified' : isThinking ? 'Generating' : 'Morph ready'}
            className={`flex h-5 w-7 items-center justify-center gap-1 rounded-full ${
              eyesVerifiedFlash ? 'bg-[#10B981]/20 text-[var(--morph-emerald-fg)]' : 'bg-ink text-surface-sc'
            }`}
          >
            {eyesVerifiedFlash ? (
              <Check className="morph-check-pop h-3 w-3" strokeWidth={2.5} />
            ) : (
              <>
                <span className={`h-1.5 w-1.5 rounded-full bg-surface-sc ${isThinking ? 'morph-eye-generating' : ''}`} />
                <span className={`h-1.5 w-1.5 rounded-full bg-surface-sc ${isThinking ? 'morph-eye-generating-delay' : ''}`} />
              </>
            )}
          </span>
          <span className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Morph</span>
        </div>

        <div className="flex items-center gap-1">
          {onChangeAiAutonomyMode && (
            <button
              type="button"
              onClick={() =>
                onChangeAiAutonomyMode(
                  aiAutonomyMode === 'autopilot' ? 'review-first' : 'autopilot'
                )
              }
              aria-pressed={aiAutonomyMode === 'autopilot'}
              title={
                aiAutonomyMode === 'autopilot'
                  ? 'Autopilot on — applies edits live with undo (click for Review first)'
                  : 'Review first — stage proposals before applying (click for Autopilot)'
              }
              className={`morph-press inline-flex h-7 items-center gap-1.5 rounded-full px-2 text-[11px] font-medium transition-colors duration-[120ms] ${
                aiAutonomyMode === 'autopilot'
                  ? 'bg-[#10B981]/14 text-[var(--morph-emerald-fg)] hover:bg-[#10B981]/20'
                  : 'bg-surface-sc-high text-ink-subtle hover:bg-surface-sc-highest hover:text-ink'
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  aiAutonomyMode === 'autopilot' ? 'bg-[#10B981]' : 'bg-ink-subtle'
                }`}
              />
              <span>{aiAutonomyMode === 'autopilot' ? 'Autopilot' : 'Review'}</span>
            </button>
          )}
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTurns([]);
                setDismissedFixIds(new Set());
                setAppliedFixIds(new Set());
                setAppliedDirectorPatchIds(new Set());
                setDeclinedDirectorIds(new Set());
                onPreviewFixItem?.(null);
              }}
              className="morph-press h-7 rounded-[8px] px-2 text-[12px] font-medium text-ink-subtle transition-colors duration-[120ms] hover:bg-surface-sc-high hover:text-ink"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Ask Morph"
            title="Close (Esc)"
            className="morph-press flex h-8 w-8 items-center justify-center rounded-[12px] text-ink-muted transition-colors duration-[120ms] hover:bg-surface-sc-high hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      </div>

      {/* Editorial Thread or Calm Empty State */}
      {turns.length > 0 || isThinking ? (
        <MessageScroller followKey={scrollFollowKey} reducedMotion={reducedMotion}>
          {turns.map((turn, idx) => {
            const isLatest = idx === turns.length - 1;
            const isStreamingThis = streamingTurnId === turn.id;
            const allTurnFixes = turn.fixItems ?? [];
            const hasPendingDirectorItems = turn.directorPlan
              ? buildDirectorReviewItems(turn.directorPlan).some((i) => {
                  const isAcc =
                    i.kind === 'live'
                      ? appliedDirectorPatchIds.has(i.id)
                      : acceptedCodeSet.has(i.id);
                  return !isAcc && !declinedDirectorIds.has(i.id);
                })
              : false;
            const hasPendingElementFixes = allTurnFixes.some(
              (f) => !appliedFixIds.has(f.id) && !dismissedFixIds.has(f.id)
            );
            const hasPendingApproval = hasPendingDirectorItems || hasPendingElementFixes;

            // Read-only Post-HMR Verification checklist strictly for items verifying or verified
            const hmrChecklistItems: TodoChecklistItem[] = [];
            for (const item of allTurnFixes) {
              const hmr = getHmrStatus?.(item.id);
              if (hmr !== 'pending-hmr' && hmr !== 'verified') continue;
              hmrChecklistItems.push({
                id: `hmr-${item.id}`,
                title: item.title,
                detail: hmr === 'verified' ? 'Verified after HMR' : 'Checking after HMR…',
                status: hmr === 'verified' ? 'done' : 'running',
              });
            }

            const metaLabel = turn.directorPlan
              ? turn.directorPlan.source === 'byok'
                ? `${aiProvider === 'gemini' ? 'Gemini' : aiProvider === 'openai' ? 'OpenAI' : aiProvider === 'anthropic' ? 'Claude' : 'BYOK'} · ${turn.directorPlan.matchedRulesCount ?? 6} rules`
                : `Local · ${turn.directorPlan.matchedRulesCount ?? 6} rules`
              : null;

            return (
              <div key={turn.id} className="space-y-3">
                <UserMessageRow>{turn.prompt}</UserMessageRow>
                <AssistantMessageRow>
                  <AgentActivity
                    steps={turn.agentTrace ?? []}
                    running={false}
                    durationMs={turn.analysisMs}
                    metaLabel={metaLabel}
                  />

                  <StreamingResponse
                    text={turn.reply}
                    streaming={isStreamingThis}
                    wordCount={isStreamingThis ? streamWordCount : undefined}
                    appliedSummary={turn.appliedSummary}
                    tailwindClasses={turn.tailwindClasses}
                    canUndo={Boolean(isLatest && turn.canUndo && !turn.directorPlan)}
                    onSkipStreaming={() => setStreamingTurnId(null)}
                    onUndo={onUndoLast}
                  />

                  {turn.fallbackReason && (
                    <div
                      role="status"
                      title={turn.fallbackReason}
                      className="inline-flex max-w-full items-center gap-1.5 rounded-[8px] border border-amber-500/25 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-[var(--morph-warning-fg)]"
                    >
                      <span className="truncate">Local fallback: {turn.fallbackReason}</span>
                    </div>
                  )}

                  {/* Style Variants — capped to 3 on one compact row */}
                  {turn.styleVariants && turn.styleVariants.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {turn.styleVariants.slice(0, 3).map((variant) => (
                        <button
                          key={variant.id}
                          type="button"
                          onMouseEnter={() => onPreviewStyleVariant?.(variant)}
                          onFocus={() => onPreviewStyleVariant?.(variant)}
                          onMouseLeave={() => onPreviewStyleVariant?.(null)}
                          onBlur={() => onPreviewStyleVariant?.(null)}
                          onClick={() => {
                            setAppliedVariantId(variant.id);
                            onApplyStyleVariant?.(variant);
                          }}
                          className={`morph-press flex h-8 items-center justify-center truncate rounded-[12px] px-2 text-[12px] font-medium transition-colors duration-[120ms] ${
                            appliedVariantId === variant.id
                              ? 'bg-[#2563EB] text-white'
                              : 'bg-surface-sc-high text-ink hover:bg-surface-sc-highest'
                          }`}
                        >
                          <span className="truncate">{variant.label}</span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Copy Rewrites — capped to 3 on one compact row */}
                  {turn.copyRewrites && turn.copyRewrites.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {turn.copyRewrites.slice(0, 3).map((rw) => (
                        <button
                          key={rw.id}
                          type="button"
                          title={rw.text}
                          onMouseEnter={() => onPreviewCopyRewrite?.(rw.text)}
                          onFocus={() => onPreviewCopyRewrite?.(rw.text)}
                          onMouseLeave={() => onPreviewCopyRewrite?.(null)}
                          onBlur={() => onPreviewCopyRewrite?.(null)}
                          onClick={() => {
                            setAppliedCopyId(rw.id);
                            onApplyCopyRewrite?.(rw);
                          }}
                          className={`morph-press flex min-w-0 flex-col items-start rounded-[12px] px-2.5 py-2 text-left transition-colors duration-[120ms] ${
                            appliedCopyId === rw.id
                              ? 'bg-[#10B981]/15 text-[var(--morph-emerald-fg)]'
                              : 'bg-surface-sc-high text-ink hover:bg-surface-sc-highest'
                          }`}
                          style={{ border: '1px solid var(--morph-hairline)' }}
                        >
                          <span className="w-full truncate text-[11px] text-ink-subtle">
                            {rw.tone}
                          </span>
                          <span className="w-full truncate text-[12px] font-medium">
                            {rw.text}
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {turn.showDiffControls && renderDiffControls()}

                  {/* Unified ApprovalDeck for BOTH whole-page reviews AND element-scoped @review fixes */}
                  {turn.directorPlan ? (
                    <div className="space-y-1.5">
                      <p className="px-0.5 text-[12px] leading-snug text-ink-muted">
                        {formatSettledReviewSummary(
                          turn.directorPlan.livePatches.length,
                          turn.directorPlan.redesignBlueprints.length
                        )}
                      </p>
                      <ApprovalDeck
                        plan={turn.directorPlan}
                        auditScore={turn.directorAuditScore ?? null}
                        acceptedLiveIds={appliedDirectorPatchIds}
                        acceptedCodeIds={acceptedCodeSet}
                        declinedIds={declinedDirectorIds}
                        verificationNotes={directorVerificationNotes}
                        activeSpotlightId={activeSpotlightId}
                        revisedNotice={revisedTurnNotices[turn.id] ?? null}
                        onFocusItem={(item) => setActiveSpotlightId(item?.id ?? null)}
                        onPreviewPatch={onPreviewDirectorPatch}
                        onHoverCodePlan={onHoverCodePlan}
                        onAcceptItem={acceptReviewItem}
                        onDeclineItem={declineReviewItem}
                        onAcceptAll={acceptAllReviewItems}
                        onDeclineAll={declineAllReviewItems}
                        onOpenSourceFile={onOpenSourceFile}
                      />
                    </div>
                  ) : allTurnFixes.length > 0 ? (
                    <ApprovalDeck
                      fixItems={allTurnFixes}
                      acceptedLiveIds={appliedFixIds}
                      acceptedCodeIds={appliedFixIds}
                      declinedIds={dismissedFixIds}
                      activeSpotlightId={activeSpotlightId}
                      onFocusItem={(item) => setActiveSpotlightId(item?.id ?? null)}
                      onPreviewFixItem={onPreviewFixItem}
                      onAcceptItem={acceptReviewItem}
                      onDeclineItem={declineReviewItem}
                      onAcceptAll={acceptAllReviewItems}
                      onDeclineAll={declineAllReviewItems}
                    />
                  ) : null}

                  {/* Calm read-only Post-HMR Verification checklist */}
                  {hmrChecklistItems.length > 0 && <TodoChecklist items={hmrChecklistItems} />}

                  {/* Follow-up chips hidden when ApprovalDeck has pending items; capped to 2 */}
                  {isLatest &&
                    !isThinking &&
                    !isStreamingThis &&
                    !hasPendingApproval &&
                    turn.followUpChips &&
                    turn.followUpChips.length > 0 && (
                      <div className="flex items-center gap-1.5 pt-0.5">
                        {turn.followUpChips.slice(0, 2).map((chip) => (
                          <button
                            key={`${turn.id}-${chip.label}`}
                            type="button"
                            onClick={() =>
                              void dispatchPrompt(chip.prompt, chip.command ?? null, {
                                forceWholePageReview: chip.forceWholePageReview,
                              })
                            }
                            className="morph-press inline-flex h-7 min-w-0 items-center rounded-full bg-surface-sc-high px-2.5 text-[11px] font-medium text-ink-muted transition-colors duration-[120ms] hover:bg-surface-sc-highest hover:text-ink"
                            style={{ border: '1px solid var(--morph-hairline)' }}
                          >
                            <span className="truncate" title={chip.label}>
                              {chip.label}
                            </span>
                          </button>
                        ))}
                      </div>
                    )}
                </AssistantMessageRow>
              </div>
            );
          })}

          {isThinking && (
            <div className="space-y-3">
              {pendingPrompt && <UserMessageRow>{pendingPrompt}</UserMessageRow>}
              <AssistantMessageRow>
                <ThinkingShimmer
                  phases={THINKING_PHASES}
                  startedAtMs={submitStartedAtRef.current}
                  streamingPreviewText={streamingPreviewText}
                  reducedMotion={reducedMotion}
                />
              </AssistantMessageRow>
            </div>
          )}
        </MessageScroller>
      ) : (
        <div className="space-y-3 py-5">
          <h3 className="text-center text-[13px] font-medium tracking-[-0.01em] text-ink">
            What&apos;s next?
          </h3>
          <div className="space-y-1.5">
            {(
              [
                {
                  id: 'tidy' as const,
                  title: 'Tidy & Polish',
                  desc: 'Spacing, contrast & mobile reflow',
                  Icon: Sparkles,
                  accent: 'text-[var(--morph-primary-fg)]',
                  actions: [
                    {
                      id: 'tidy-cleanup',
                      label: 'Spacing & Contrast Cleanup',
                      run: () =>
                        void dispatchPrompt(
                          'Tidy spacing, sharpen contrast to WCAG AA, and align sibling elements consistently'
                        ),
                    },
                    {
                      id: 'tidy-mobile',
                      label: 'Auto-Reflow Mobile',
                      run: () =>
                        void dispatchPrompt(
                          'Auto-reflow this layout for mobile (390px) with zero horizontal overflow and comfortable tap targets'
                        ),
                    },
                  ],
                },
                {
                  id: 'morph' as const,
                  title: 'Morph Page Structure',
                  desc: 'Portfolio, Bento, Waitlist, Editorial',
                  Icon: LayoutGrid,
                  accent: 'text-[#8B5CF6]',
                  actions: [
                    {
                      id: 'morph-bento',
                      label: 'Bento Grid',
                      run: () =>
                        void dispatchPrompt(
                          'Morph this page into an asymmetric Bento layout with clear visual hierarchy'
                        ),
                    },
                    {
                      id: 'morph-portfolio',
                      label: 'Portfolio Showcase',
                      run: () =>
                        void dispatchPrompt(
                          'Morph this section into a crisp editorial portfolio showcase with bold typography and breathing room'
                        ),
                    },
                    {
                      id: 'morph-waitlist',
                      label: 'Focused Waitlist',
                      run: () =>
                        void dispatchPrompt(
                          'Morph this page into a clean, high-conversion waitlist hero with concise copy and single primary CTA'
                        ),
                    },
                    {
                      id: 'morph-editorial',
                      label: 'Editorial Grid',
                      run: () =>
                        void dispatchPrompt(
                          'Morph this section into a balanced editorial layout with generous whitespace and clear type scale'
                        ),
                    },
                  ],
                },
                {
                  id: 'skill' as const,
                  title: 'Apply Design Skill',
                  desc: 'Quick-pick saved Skills or Lens DESIGN.md',
                  Icon: Wand2,
                  accent: 'text-[#8B5CF6]',
                  actions: [
                    ...allSkills.slice(0, 4).map((skill) => {
                      const isOn = skillsState.activeSkillIds.includes(skill.id);
                      return {
                        id: `skill-${skill.id}`,
                        label: skill.name,
                        badge: isOn ? 'On' : 'Off',
                        active: isOn,
                        run: () => {
                          handleToggleSkill(skill.id);
                        },
                      };
                    }),
                    {
                      id: 'skill-design-md',
                      label: 'Apply Lens DESIGN.md Rules',
                      run: () =>
                        void dispatchPrompt(
                          'Apply the active Agent Skill and Lens DESIGN.md token rules consistently across this section'
                        ),
                    },
                  ],
                },
                {
                  id: 'ship' as const,
                  title: 'Ship to IDE',
                  desc: 'JSX patch, IDE bridge & MCP prompt',
                  Icon: Code2,
                  accent: 'text-[var(--morph-emerald-fg)]',
                  actions: [
                    {
                      id: 'ship-export',
                      label: 'Open Export / Diff / IDE',
                      run: () => onOpenExport(),
                    },
                    {
                      id: 'ship-patch',
                      label: 'Stage JSX Patches for Handoff',
                      run: () =>
                        void dispatchPrompt(
                          'Review and stage export-ready JSX patches for IDE handoff'
                        ),
                    },
                  ],
                },
              ] as Array<{
                id: 'tidy' | 'morph' | 'skill' | 'ship';
                title: string;
                desc: string;
                Icon: React.FC<{ className?: string; strokeWidth?: number }>;
                accent: string;
                actions: Array<{
                  id: string;
                  label: string;
                  badge?: string;
                  active?: boolean;
                  run: () => void;
                }>;
              }>
            ).map((drawer) => {
              const isOpen = openIntentDrawer === drawer.id;
              const DrawerIcon = drawer.Icon;
              return (
                <div
                  key={drawer.id}
                  data-morph-intent-drawer={drawer.id}
                  className="overflow-hidden rounded-[10px] bg-surface-sc-high transition-colors"
                  style={{ border: '1px solid var(--morph-hairline)' }}
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() =>
                      setOpenIntentDrawer((prev) => (prev === drawer.id ? 'none' : drawer.id))
                    }
                    className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left transition-colors hover:bg-surface-sc-highest"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <DrawerIcon className={`h-3.5 w-3.5 shrink-0 ${drawer.accent}`} strokeWidth={1.75} />
                      <span className="min-w-0">
                        <span className="block truncate text-[12px] font-medium text-ink">
                          {drawer.title}
                        </span>
                        <span className="block truncate text-[11px] text-ink-muted">
                          {drawer.desc}
                        </span>
                      </span>
                    </span>
                    <ChevronDown
                      className={`h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-200 morph-ease ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      strokeWidth={1.75}
                    />
                  </button>
                  <div
                    className="morph-collapse"
                    data-open={isOpen ? 'true' : 'false'}
                    {...(!isOpen ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
                  >
                    <div className="morph-collapse-inner">
                      <div className="space-y-1 border-t border-[var(--morph-hairline)] bg-surface-input/60 p-1.5">
                        {drawer.actions.map((act) => (
                          <button
                            key={act.id}
                            type="button"
                            onClick={act.run}
                            className={`flex h-7 w-full items-center justify-between gap-2 rounded-[7px] px-2 text-left text-[11px] font-medium transition-colors hover:bg-surface-sc-highest ${
                              act.active ? 'bg-[#2563EB]/15 text-[var(--morph-pill-active-fg)]' : 'text-ink'
                            }`}
                          >
                            <span className="truncate">{act.label}</span>
                            {act.badge ? (
                              <span className="shrink-0 text-[11px] text-ink-subtle">{act.badge}</span>
                            ) : (
                              <CornerDownRight className="h-3 w-3 shrink-0 text-ink-subtle" strokeWidth={1.75} />
                            )}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <div className="flex items-center justify-center gap-2 pt-1">
            {starterPills.map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={pill.run}
                className="morph-press inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-sc-high px-3.5 text-[12px] font-medium text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
                style={{ border: '1px solid var(--morph-hairline)' }}
              >
                <CornerDownRight className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.5} />
                <span>{pill.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {designDiff && !turns[turns.length - 1]?.showDiffControls && renderDiffControls()}

      {/* Single quiet Export handoff bar anchored above composer */}
      {exportQueueCount > 0 && (
        <div
          className="flex shrink-0 items-center justify-between gap-2 rounded-[12px] bg-[#10B981]/10 px-3 py-2 text-[12px] text-ink"
          style={{ border: '1px solid rgba(16, 185, 129, 0.18)' }}
        >
          <span className="flex min-w-0 items-center gap-1.5 font-medium tabular-nums">
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#10B981]" aria-hidden="true" />
            <span className="truncate">{formatReadyHandoffLabel(exportQueueCount)}</span>
          </span>
          <button
            type="button"
            onClick={onOpenExport}
            className="morph-press shrink-0 whitespace-nowrap rounded-full bg-[var(--morph-emerald-btn)] px-2.5 py-1 text-[11px] font-medium text-white transition-colors duration-[120ms] hover:bg-[var(--morph-emerald-btn-hover)]"
          >
            Export
          </button>
        </div>
      )}

      {/* Stagewise-style post-edit visual micro-check regression chip */}
      {regressionNotice && onFixRegression && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between gap-2 rounded-[12px] bg-amber-500/12 px-3 py-2 text-[12px] text-ink"
          style={{ border: '1px solid rgba(245, 158, 11, 0.3)' }}
        >
          <span className="min-w-0 truncate text-[11px] font-medium text-[var(--morph-warning-fg)]" title={regressionNotice.summary}>
            {regressionNotice.summary}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => onFixRegression(regressionNotice.prompt)}
              className="morph-press whitespace-nowrap rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-amber-400"
            >
              Fix {regressionNotice.count} regression{regressionNotice.count === 1 ? '' : 's'}
            </button>
            {onDismissRegression && (
              <button
                type="button"
                aria-label="Dismiss regression notice"
                onClick={onDismissRegression}
                className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:bg-surface-hover hover:text-ink"
              >
                <X className="h-3 w-3" strokeWidth={1.75} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Explicit AI execution state banner (partial-success, rate-limited, auth-error, offline, aborted, active stop) */}
      {aiPhase !== 'idle' && (
        <div
          role={aiPhase === 'error' || aiPhase === 'auth-error' ? 'alert' : 'status'}
          className={`flex shrink-0 items-center justify-between gap-2 rounded-[12px] border px-3 py-2 text-[11px] text-ink ${
            aiPhase === 'partial-success' || aiPhase === 'rate-limited'
              ? 'border-amber-500/30 bg-amber-500/12'
              : aiPhase === 'auth-error' || aiPhase === 'error' || aiPhase === 'offline'
                ? 'border-rose-500/30 bg-rose-500/12'
                : 'border-[var(--morph-hairline)] bg-surface-sc-high'
          }`}
        >
          <span className="min-w-0 truncate font-medium">
            {aiPhase === 'partial-success'
              ? partialApplyMessage || 'Some changes could not be applied'
              : aiPhase === 'rate-limited'
                ? retryCountdownSec > 0
                  ? `Rate limited — retry in ${retryCountdownSec}s`
                  : 'Rate limited — ready to retry'
                : aiPhase === 'auth-error'
                  ? aiErrorMessage || 'API key missing or rejected'
                  : aiPhase === 'offline'
                    ? aiErrorMessage || 'Offline — check your connection'
                    : aiPhase === 'aborted'
                      ? 'AI run stopped'
                      : aiPhase === 'thinking'
                        ? 'Thinking…'
                        : aiPhase === 'streaming'
                          ? 'Streaming plan…'
                          : aiPhase === 'applying'
                            ? 'Applying changes…'
                            : aiErrorMessage || 'AI request failed'}
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {(aiPhase === 'thinking' || aiPhase === 'streaming' || aiPhase === 'applying') &&
              onStopAiRun && (
                <button
                  type="button"
                  onClick={onStopAiRun}
                  className="morph-press whitespace-nowrap rounded-full bg-surface-hover px-2.5 py-1 text-[11px] font-semibold text-ink hover:opacity-90"
                >
                  Stop
                </button>
              )}
            {aiPhase === 'partial-success' && onRevertAiBatch && (
              <button
                type="button"
                onClick={onRevertAiBatch}
                className="morph-press whitespace-nowrap rounded-full bg-amber-500 px-2.5 py-1 text-[11px] font-semibold text-black hover:bg-amber-400"
              >
                Revert
              </button>
            )}
            {aiPhase === 'auth-error' && onOpenApiSettings && (
              <button
                type="button"
                onClick={onOpenApiSettings}
                className="morph-press whitespace-nowrap rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-primary-hover"
              >
                Open API Settings
              </button>
            )}
            {(aiPhase === 'rate-limited' || aiPhase === 'offline' || aiPhase === 'error') &&
              onRetryLastAi && (
                <button
                  type="button"
                  onClick={onRetryLastAi}
                  className="morph-press whitespace-nowrap rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-primary-hover"
                >
                  Retry now
                </button>
              )}
            {onDismissAiState &&
              aiPhase !== 'thinking' &&
              aiPhase !== 'streaming' &&
              aiPhase !== 'applying' && (
                <button
                  type="button"
                  aria-label="Dismiss AI status"
                  onClick={onDismissAiState}
                  className="inline-flex h-6 w-6 items-center justify-center rounded-full text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-3 w-3" strokeWidth={1.75} />
                </button>
              )}
          </div>
        </div>
      )}

      {pendingKeyRun && (
        <div className="shrink-0">
          <QuickGeminiKeySetup
            onSavedAndRun={(savedKey) => {
              const queued = pendingKeyRun;
              setPendingKeyRun(null);
              onAiApiKeySaved?.(savedKey);
              void dispatchPrompt(queued.rawText, queued.explicitCommand, queued.options, true);
            }}
            onDismiss={() => setPendingKeyRun(null)}
          />
        </div>
      )}

      <div className="shrink-0">
        {identitySeedOpen ? (
          <div
            className="mb-1.5 rounded-[12px] bg-surface-sc-high p-2"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            <div className="mb-1 flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ink">
                <User className="h-3 w-3 text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
                <span>Identity Seed (optional)</span>
              </span>
              <button
                type="button"
                aria-label="Close Identity Seed"
                onClick={() => setIdentitySeedOpen(false)}
                className="flex h-5 w-5 items-center justify-center rounded-[5px] text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
              >
                <X className="h-3 w-3" strokeWidth={1.75} />
              </button>
            </div>
            <textarea
              rows={2}
              value={identitySeedText}
              onChange={(e) => setIdentitySeedText(e.target.value)}
              placeholder={'Alex Rivera · Product Designer\nProjects: Atlas, Pulse, Frame'}
              aria-label="Identity Seed"
              className="w-full resize-none rounded-[8px] bg-surface-input px-2 py-1.5 text-[11px] leading-snug text-ink outline-none placeholder:text-ink-subtle"
              style={{ border: '1px solid var(--morph-hairline)' }}
            />
          </div>
        ) : (
          <div className="mb-1 flex items-center justify-between gap-1.5">
            {selectedNode && onTryThreeDirections ? (
              <button
                type="button"
                onClick={onTryThreeDirections}
                className="inline-flex h-6 items-center gap-1 rounded-full bg-[#2563EB]/12 px-2 text-[11px] font-medium text-[var(--morph-pill-active-fg)] transition-colors hover:bg-[#2563EB]/20"
                style={{ border: '1px solid var(--morph-hairline)' }}
              >
                <Sparkles className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                <span>Try 3 Directions</span>
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              onClick={() => setIdentitySeedOpen(true)}
              className="inline-flex h-6 items-center gap-1 rounded-full bg-surface-sc-high px-2 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-sc-highest hover:text-ink"
              style={{ border: '1px solid var(--morph-hairline)' }}
            >
              <User className="h-3 w-3" strokeWidth={1.6} />
              <span>{identitySeedText.trim() ? 'Identity Seed set' : '+ Identity Seed'}</span>
            </button>
          </div>
        )}
      </div>

      {(() => {
        const mentions = parseContextMentions(draft);
        if (mentions.length === 0) return null;
        return (
          <div className="flex shrink-0 flex-wrap items-center gap-1 pb-1">
            {mentions.slice(0, 4).map((m) => (
              <button
                key={`mention-chip-${m}`}
                type="button"
                aria-label={`Remove @${m} mention`}
                onClick={() =>
                  setDraft((prev) =>
                    prev.replace(new RegExp(`@${m}\\b`, 'gi'), '').replace(/\s{2,}/g, ' ').trimStart()
                  )
                }
                className="inline-flex h-5 items-center gap-1 rounded-[6px] bg-[#2563EB]/12 px-1.5 font-mono text-[11px] font-medium text-[var(--morph-pill-active-fg)] hover:bg-[#2563EB]/20"
              >
                <span>@{m}</span>
                <X className="h-2.5 w-2.5" strokeWidth={2} />
              </button>
            ))}
          </div>
        );
      })()}

      <PromptComposer
        draft={draft}
        placeholder={activePlaceholder}
        theme={theme}
        textareaRef={textareaRef}
        fileInputRef={fileInputRef}
        selectedNode={selectedNode}
        pinnedCommand={pinnedCommand}
        pendingImage={pendingImage}
        mentionQuery={mentionQuery}
        mentionItems={mentionItems}
        mentionIndex={mentionIndex}
        isBusy={isThinking}
        savingDesignMd={savingDesignMd}
        canSaveDesignMd={Boolean(onSaveScreenshotAsDesignMd)}
        onDraftChange={(val, cursor) => {
          setDraft(val);
          const match = detectMentionTrigger(val, cursor);
          if (match) {
            setMentionQuery(match.query);
            setMentionRange({ start: match.start, end: match.end });
            setMentionIndex(0);
          } else {
            closeMentionMenu();
          }
        }}
        onSubmit={() => void dispatchPrompt(draft)}
        onStop={() => {
          requestSeqRef.current += 1;
          setIsSubmitting(false);
          setPendingPrompt(null);
          setStreamingTurnId(null);
        }}
        onClearSelection={onClearSelection}
        onClearCommand={() => setPinnedCommand(null)}
        onClearImage={() => setPendingImage(null)}
        onImageFile={handleImageFile}
        onBorrowStyleFromImage={() =>
          void dispatchPrompt(
            draft.trim() ||
              'Match this vibe: extract layout geometry, spacing rhythm, border radius, and surface contrast from the reference image while strictly preserving all existing copy and real data.',
            null,
            { borrowStyleOnly: true }
          )
        }
        onSaveImageAsDesignMd={() => {
          if (!pendingImage || !onSaveScreenshotAsDesignMd) return;
          const img = pendingImage;
          setSavingDesignMd(true);
          void onSaveScreenshotAsDesignMd(img, 'deep')
            .then((res) => {
              if (!res) return;
              commitTurn(
                `Save ${img.fileName || 'screenshot'} as DESIGN.md`,
                {
                  action: 'review',
                  reply: `Saved ${res.fileName} (${res.colorCount} color${res.colorCount === 1 ? '' : 's'} · ${res.fontCount} font${res.fontCount === 1 ? '' : 's'}). Open System → DESIGN.md to preview or export.`,
                },
                0
              );
              setPendingImage(null);
            })
            .finally(() => setSavingDesignMd(false));
        }}
        onToggleMentionMenu={() => {
          if (mentionQuery !== null) {
            closeMentionMenu();
            return;
          }
          const cursor = textareaRef.current?.selectionStart ?? draft.length;
          setMentionQuery('');
          setMentionRange({ start: cursor, end: cursor });
          setMentionIndex(0);
          textareaRef.current?.focus();
        }}
        onCloseMentionMenu={closeMentionMenu}
        onHoverMentionIndex={setMentionIndex}
        onSelectMentionItem={selectMentionItem}
        allSkills={allSkills}
        activeSkills={activeSkills}
        skillsPopoverOpen={skillsPopoverOpen}
        suggestedSkill={suggestedSkill}
        onToggleSkillsPopover={() => setSkillsPopoverOpen((v) => !v)}
        onCloseSkillsPopover={() => setSkillsPopoverOpen(false)}
        onToggleSkill={handleToggleSkill}
        onAddSkill={handleAddSkill}
        onDeleteSkill={handleDeleteSkill}
        onAcceptSuggestion={handleToggleSkill}
        onDismissSuggestion={handleDismissSuggestion}
      />
    </div>
    </>
  );
});
