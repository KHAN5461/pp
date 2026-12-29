import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, CornerDownRight, Minimize2, Sparkles, Trash2 } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import { recordTasteSignal } from '../../utils/tasteMemory';
import type {
  AcceptedCodePlan,
  EditSession,
  FiberNodeInfo,
  LiveDesignPatch,
  SiteDesignDirectorPlan,
  StructuralRedesignCard,
} from '../../types/editor';
import type { MorphAiProvider } from '../../utils/settingsStore';
import type { CopyRewriteCandidate, StyleVariantCandidate } from '../../utils/aiIntentParser';
import type { CompanionFixItem } from '../../utils/companionCritique';
import type { SiteSectionItem, WholeSiteBrief } from '../../utils/siteIntelligence';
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
import { detectReferenceRestyleIntent, type GeminiModelTier } from '../../utils/aiClient';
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
  issueMarkdown?: string;
  showDiffControls?: boolean;
  directorPlan?: SiteDesignDirectorPlan;
  directorAuditScore?: number | null;
  directorBrief?: WholeSiteBrief;
  agentTrace?: string[];
  followUpChips?: CompanionFollowUpChip[];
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
  'Scanning layout…',
  'Checking contrast & targets…',
  'Staging fixes…',
] as const;

const MAX_COMPANION_TURNS = 8;
const PILL_POS_KEY = 'morph_companion_pill_pos';
const PANEL_POS_KEY = 'morph_companion_panel_pos';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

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
  onOpenIssueExport?: (fixItems: CompanionFixItem[]) => void;
  onUndoLast?: () => void;
  onCopyPrompt?: (text: string) => void;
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
  externalDraftTrigger?: { id: number; text: string } | null;
  streamingPreviewText?: string;
}

export const StitchCompanion: React.FC<StitchCompanionProps> = ({
  open,
  onOpen,
  onClose,
  selectedNode,
  activeTool = 'select',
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
  onOpenIssueExport,
  onUndoLast,
  onCopyPrompt,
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
  responsiveOverflowCount = 0,
  onFixMobileOverflows,
  onHighlightSection,
  onSaveScreenshotAsDesignMd,
  onHoverCodePlan,
  autoStageSafeFixes = false,
  externalDraftTrigger = null,
  streamingPreviewText = '',
}) => {
  const [draft, setDraft] = useState('');
  const [geminiTier, setGeminiTier] = useState<GeminiModelTier>('fast');
  const [savingDesignMd, setSavingDesignMd] = useState(false);
  const [turns, setTurns] = useState<CompanionTurn[]>([]);
  const [pinnedCommand, setPinnedCommand] = useState<CompanionCommandId | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [previewingFixId, setPreviewingFixId] = useState<string | null>(null);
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
  const [isFocused, setIsFocused] = useState(false);
  const [pillPos, setPillPos] = useState<FloatingPos | null>(() => loadSavedPos(PILL_POS_KEY));
  const [panelPos, setPanelPos] = useState<FloatingPos | null>(() => loadSavedPos(PANEL_POS_KEY));

  const submitStartedAtRef = useRef(0);
  const requestSeqRef = useRef(0);
  const autoStagedTurnIdsRef = useRef<Set<string>>(new Set());
  const lastExternalDraftIdRef = useRef(0);
  const seenVerifiedIdsRef = useRef<Set<string>>(new Set());
  const lastReviewTriggerRef = useRef(0);
  const lastWholeSiteTriggerRef = useRef(0);
  const pillRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pillDragRef = useRef<{ startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const panelDragRef = useRef<{ startX: number; startY: number; originX: number; originY: number; moved: boolean } | null>(null);
  const suppressPillClickRef = useRef(false);

  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const isDark = theme === 'dark';
  const isThinking = isSubmitting || generating;
  const companionZIndex = isFocused ? Z_LAYERS.FLOATING_WINDOW_FOCUSED : Z_LAYERS.FLOATING_WINDOW;
  const acceptedCodeSet = useMemo(() => acceptedCodePlanIds ?? new Set<string>(), [acceptedCodePlanIds]);
  const mentionItems = useMemo(() => (mentionQuery === null ? [] : filterMentionCommands(mentionQuery)), [mentionQuery]);
  const allFixItems = useMemo(() => turns.flatMap((t) => t.fixItems ?? []), [turns]);

  useEffect(() => {
    const onResize = () => {
      setPillPos((prev) => (prev ? clampPos(prev, pillRef.current) : null));
      setPanelPos((prev) => (prev ? clampPos(prev, panelRef.current) : null));
    };
    const onOutsidePointer = (e: PointerEvent) => {
      const path = e.composedPath?.() ?? [];
      if ((pillRef.current && path.includes(pillRef.current)) || (panelRef.current && path.includes(panelRef.current))) return;
      setIsFocused(false);
    };
    const onPointerMove = (e: PointerEvent) => {
      if (pillDragRef.current) {
        const d = pillDragRef.current;
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        d.moved = true;
        suppressPillClickRef.current = true;
        setPillPos(clampPos({ x: d.originX + dx, y: d.originY + dy }, pillRef.current));
      } else if (panelDragRef.current) {
        const d = panelDragRef.current;
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        d.moved = true;
        setPanelPos(clampPos({ x: d.originX + dx, y: d.originY + dy }, panelRef.current));
      }
    };
    const onPointerUp = () => {
      if (pillDragRef.current) {
        const moved = pillDragRef.current.moved;
        pillDragRef.current = null;
        if (moved) setPillPos((cur) => { if (cur) savePos(PILL_POS_KEY, cur); return cur; });
      }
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
      if (!prefersReducedMotion() && (result.reply || '').split(/\s+/).filter(Boolean).length > 1) {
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
    options?: { forceWholePageReview?: boolean; borrowStyleOnly?: boolean; sectionScope?: SiteSectionItem | null }
  ) => {
    const text = rawText.trim();
    const activeCommand = explicitCommand !== undefined ? explicitCommand : pinnedCommand;
    if (!text && !pendingImage && !activeCommand) return;

    const isRefRestyle =
      Boolean(options?.borrowStyleOnly) ||
      (activeCommand !== 'diff' &&
        activeCommand !== 'review' &&
        activeCommand !== 'issue' &&
        detectReferenceRestyleIntent(text, Boolean(pendingImage), Boolean(selectedNode)));

    const routed = routeCompanionPrompt({
      prompt: text,
      pinnedCommand: isRefRestyle ? null : activeCommand,
      hasPastedImage: isRefRestyle ? false : Boolean(pendingImage),
    });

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
      geminiModelTier: aiProvider === 'gemini' ? geminiTier : undefined,
      forceWholePageReview: options?.forceWholePageReview || undefined,
      sectionScope: options?.sectionScope ?? undefined,
    };

    if (routed.action === 'review' && (submission.forceWholePageReview || !selectedNode)) {
      setAppliedDirectorPatchIds(new Set());
      setDeclinedDirectorIds(new Set());
      setActiveSpotlightId(null);
      onHighlightSection?.();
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
      const result = await onSubmitPartnerTurn(submission);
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
      else if (routed.command === 'issue') setPinnedCommand(null);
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
      setDraft(externalDraftTrigger.text);
      window.requestAnimationFrame(() => textareaRef.current?.focus());
    }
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
  }, [onAcceptCodePlan, onApplyDirectorPatch, onPreviewDirectorPatch]);

  const declineReviewItem = useCallback((item: DirectorReviewItem) => {
    if (item.kind === 'live') onPreviewDirectorPatch?.(null);
    setDeclinedDirectorIds((prev) => new Set(prev).add(item.id));
    setActiveSpotlightId((cur) => (cur === item.id ? null : cur));
    setBlinkOffId(null);
  }, [onPreviewDirectorPatch]);

  const acceptAllReviewItems = (items: DirectorReviewItem[]) => {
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
    onPreviewDirectorPatch?.(null);
    setDeclinedDirectorIds((prev) => {
      const next = new Set(prev);
      for (const item of items) next.add(item.id);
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

  // Auto-stage strictly contrast / 44px tap target / nowrap safe patches when enabled
  useEffect(() => {
    if (!autoStageSafeFixes || !activeDirectorTurn?.directorPlan) return;
    if (autoStagedTurnIdsRef.current.has(activeDirectorTurn.id)) return;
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
  }, [autoStageSafeFixes, activeDirectorTurn?.id]);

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

  const startPillDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !pillRef.current) return;
    setIsFocused(true);
    suppressPillClickRef.current = false;
    const rect = pillRef.current.getBoundingClientRect();
    pillDragRef.current = { startX: e.clientX, startY: e.clientY, originX: rect.left, originY: rect.top, moved: false };
  };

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
      { id: 'opacity', label: 'Opacity' },
      { id: 'split', label: 'Split' },
      { id: 'difference', label: 'Diff' },
    ];
    return (
      <div className="space-y-2.5 rounded-[16px] bg-surface-sc-high p-3" style={{ border: '1px solid var(--morph-hairline)' }}>
        <div className="flex items-center justify-between gap-2">
          <div className="grid flex-1 grid-cols-3 gap-0.5 rounded-[12px] bg-surface-sc p-0.5 text-[11px]">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={designDiff.mode === m.id}
                onClick={() => onUpdateDesignDiff({ mode: m.id })}
                className={`morph-press h-6 rounded-[8px] font-medium ${designDiff.mode === m.id ? 'bg-[#2563EB] text-white' : 'text-ink-muted hover:text-ink'}`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onUpdateDesignDiff(null)}
            aria-label="Clear design diff overlay"
            className="morph-press flex h-7 w-7 items-center justify-center rounded-[12px] text-ink-muted hover:bg-surface-sc hover:text-figma-red"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
          </button>
        </div>
        {designDiff.mode === 'opacity' && (
          <label className="flex items-center gap-2 text-[11px] text-ink-muted">
            <span className="w-9 shrink-0">Alpha</span>
            <input type="range" min={0} max={100} value={designDiff.opacity} onChange={(e) => onUpdateDesignDiff({ opacity: Number(e.target.value) })} className="h-1 flex-1 accent-[#2563EB]" />
            <span className="w-8 text-right font-mono tabular-nums text-ink">{designDiff.opacity}%</span>
          </label>
        )}
        <div className="grid grid-cols-2 gap-3 text-[11px] text-ink-muted">
          <label className="flex items-center gap-2">
            <span className="font-mono text-ink">X</span>
            <input type="range" min={-20} max={20} value={designDiff.offsetX} onChange={(e) => onUpdateDesignDiff({ offsetX: Number(e.target.value) })} className="h-1 flex-1 accent-[#2563EB]" />
            <span className="w-6 text-right font-mono tabular-nums text-ink">{designDiff.offsetX}</span>
          </label>
          <label className="flex items-center gap-2">
            <span className="font-mono text-ink">Y</span>
            <input type="range" min={-20} max={20} value={designDiff.offsetY} onChange={(e) => onUpdateDesignDiff({ offsetY: Number(e.target.value) })} className="h-1 flex-1 accent-[#2563EB]" />
            <span className="w-6 text-right font-mono tabular-nums text-ink">{designDiff.offsetY}</span>
          </label>
        </div>
      </div>
    );
  };

  if (!open) {
    return (
      <button
        ref={pillRef}
        type="button"
        onPointerDown={startPillDrag}
        onClick={() => {
          if (suppressPillClickRef.current) { suppressPillClickRef.current = false; return; }
          onOpen();
        }}
        onDoubleClick={(e) => {
          e.preventDefault();
          setPillPos(null);
          savePos(PILL_POS_KEY, null);
        }}
        aria-label="Ask Morph"
        title="Ask Morph (/) · Drag to move"
        data-morph-ignore="true"
        style={{
          zIndex: companionZIndex,
          ...(pillPos ? { left: pillPos.x, top: pillPos.y, right: 'auto', bottom: 'auto' } : {}),
        }}
        className={`pointer-events-auto morph-enter morph-pill-surface fixed flex h-9 select-none items-center gap-2 rounded-full pl-2 pr-3 text-[12px] font-medium text-ink transition-transform hover:scale-[1.02] active:scale-[0.98] ${
          pillPos ? '' : 'bottom-[68px] left-3 lg:bottom-4 lg:left-4'
        } ${activeTool === 'move' ? 'cursor-grab active:cursor-grabbing ring-1 ring-[#2563EB]/50' : 'cursor-pointer'}`}
      >
        <span className={`flex h-5 w-7 items-center justify-center gap-1 rounded-full ${eyesVerifiedFlash ? 'bg-[#10B981]/20 text-[#10B981]' : 'bg-ink text-surface-sc'}`}>
          {eyesVerifiedFlash ? (
            <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
          ) : (
            <>
              <span className={`h-1.5 w-1.5 rounded-full bg-surface-sc ${generating ? 'morph-eye-generating' : ''}`} />
              <span className={`h-1.5 w-1.5 rounded-full bg-surface-sc ${generating ? 'morph-eye-generating-delay' : ''}`} />
            </>
          )}
        </span>
        <span className="tracking-[-0.01em]">Ask Morph</span>
      </button>
    );
  }

  const starterPills = [
    { id: 'review', label: '@review', run: () => void dispatchPrompt('@review', 'review') },
    { id: 'diff', label: '@diff', run: () => void dispatchPrompt('@diff', 'diff') },
  ];

  const activePlaceholder = pinnedCommand
    ? COMMAND_BY_ID[pinnedCommand].placeholder
    : selectedNode
      ? `Refine <${selectedNode.componentName} /> or type @…`
      : 'Ask Morph or type @…';

  const scrollFollowKey = `${turns.length}-${isThinking ? 1 : 0}-${streamingTurnId ?? ''}-${streamWordCount}-${streamingPreviewText.length}`;

  return (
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
        backgroundColor: isDark ? '#141519' : '#FFFFFF',
        ...(panelPos ? { left: panelPos.x, top: panelPos.y, right: 'auto', bottom: 'auto' } : {}),
      }}
      className={`pointer-events-auto morph-enter morph-island fixed flex max-h-[min(78vh,680px)] w-[368px] max-w-[calc(100vw-24px)] flex-col gap-4 rounded-[20px] p-4 text-ink ${
        panelPos ? '' : 'bottom-[68px] left-3'
      } ${dragOver ? 'ring-2 ring-[#2563EB]' : ''}`}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => { handleImageFile(e.target.files?.[0]); e.target.value = ''; }}
      />

      {/* Calm Header — zero A/B pills */}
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
            className={`flex h-5 w-8 items-center justify-center gap-1.5 rounded-full ${eyesVerifiedFlash ? 'bg-[#10B981]/20 text-[#10B981]' : 'bg-ink text-surface-sc'}`}
          >
            {eyesVerifiedFlash ? (
              <Check className="morph-check-pop h-3.5 w-3.5" strokeWidth={2.25} />
            ) : (
              <>
                <span className={`h-1.5 w-1.5 rounded-full bg-surface-sc ${isThinking ? 'morph-eye-generating' : ''}`} />
                <span className={`h-1.5 w-1.5 rounded-full bg-surface-sc ${isThinking ? 'morph-eye-generating-delay' : ''}`} />
              </>
            )}
          </span>
          <span className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Morph</span>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTurns([]);
                setDismissedFixIds(new Set());
                setAppliedFixIds(new Set());
                setAppliedDirectorPatchIds(new Set());
                setDeclinedDirectorIds(new Set());
                setPreviewingFixId(null);
              }}
              className="morph-press rounded-[8px] px-1.5 py-0.5 text-[11px] font-medium text-ink-subtle hover:bg-surface-sc-high hover:text-ink"
            >
              Clear
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Minimize design partner"
          title="Minimize (Esc)"
          className="morph-press flex h-7 w-7 items-center justify-center rounded-[12px] text-ink-muted hover:bg-surface-sc-high hover:text-ink"
        >
          <Minimize2 className="h-4 w-4" strokeWidth={1.5} />
        </button>
      </div>

      {/* Thread (4-slot turn anatomy) or Calm Empty State */}
      {turns.length > 0 || isThinking ? (
        <MessageScroller followKey={scrollFollowKey} reducedMotion={reducedMotion}>
          {turns.map((turn, idx) => {
            const isLatest = idx === turns.length - 1;
            const isStreamingThis = streamingTurnId === turn.id;
            const visibleFixes = (turn.fixItems ?? []).filter((f) => !dismissedFixIds.has(f.id));
            const todoItems: TodoChecklistItem[] = visibleFixes.map((item) => {
              const hmr = getHmrStatus?.(item.id);
              const done = appliedFixIds.has(item.id) || hmr === 'verified';
              const running = hmr === 'pending-hmr' && !done;
              return {
                id: item.id,
                title: item.title,
                detail: item.rationale,
                status: done ? 'done' : running ? 'running' : 'pending',
                canPreview: Boolean(item.cssOverrides || item.textOverride || item.ariaLabel),
                previewing: previewingFixId === item.id,
                onSelectTitle: () => {
                  setPinnedCommand('review');
                  setDraft(`About "${item.title}": `);
                  window.setTimeout(() => textareaRef.current?.focus(), 0);
                },
                onPreview: () => {
                  if (previewingFixId === item.id) {
                    setPreviewingFixId(null);
                    onPreviewFixItem?.(null);
                  } else {
                    setPreviewingFixId(item.id);
                    onPreviewFixItem?.(item);
                  }
                },
                onApply: () => {
                  setPreviewingFixId(null);
                  setAppliedFixIds((prev) => new Set(prev).add(item.id));
                  onApplyFixItem?.(item);
                },
                onDismiss: () => {
                  setDismissedFixIds((prev) => new Set(prev).add(item.id));
                  if (typeof window !== 'undefined') {
                    void recordTasteSignal(window.location.hostname, { kind: 'dismiss-rule', ruleId: item.id });
                  }
                },
              };
            });

            const acceptedInTurnCount = turn.directorPlan
              ? buildDirectorReviewItems(turn.directorPlan).filter((i) =>
                  i.kind === 'live' ? appliedDirectorPatchIds.has(i.id) : acceptedCodeSet.has(i.id)
                ).length
              : visibleFixes.filter((f) => appliedFixIds.has(f.id) || getHmrStatus?.(f.id) === 'verified').length;

            const showExportHandoff = exportQueueCount > 0 && acceptedInTurnCount > 0;
            const metaLabel = turn.directorPlan
              ? turn.directorPlan.source === 'byok'
                ? `${aiProvider === 'gemini' ? 'Gemini' : aiProvider === 'openai' ? 'OpenAI' : aiProvider === 'anthropic' ? 'Claude' : 'BYOK'} · ${turn.directorPlan.matchedRulesCount ?? 6} rules`
                : `Local · ${turn.directorPlan.matchedRulesCount ?? 6} rules`
              : null;

            return (
              <div key={turn.id} className="space-y-2.5">
                <UserMessageRow>{turn.prompt}</UserMessageRow>
                <AssistantMessageRow>
                  {/* Slot 1: AgentActivity */}
                  <AgentActivity
                    steps={turn.agentTrace ?? []}
                    running={false}
                    durationMs={turn.analysisMs}
                    metaLabel={metaLabel}
                  />

                  {/* Slot 2: StreamingResponse */}
                  <StreamingResponse
                    text={turn.reply}
                    streaming={isStreamingThis}
                    wordCount={isStreamingThis ? streamWordCount : undefined}
                    appliedSummary={turn.appliedSummary}
                    tailwindClasses={turn.tailwindClasses}
                    canUndo={Boolean(isLatest && turn.canUndo && !turn.directorPlan)}
                    onSkipStreaming={() => setStreamingTurnId(null)}
                    onUndo={onUndoLast}
                    issueMarkdown={turn.issueMarkdown}
                    onCopyIssue={turn.issueMarkdown ? (md) => onCopyPrompt?.(md) : undefined}
                    onOpenIssueExport={turn.issueMarkdown && onOpenIssueExport ? () => onOpenIssueExport(allFixItems) : undefined}
                  />

                  {/* Inline style variants / copy rewrites / diff controls */}
                  {turn.styleVariants && turn.styleVariants.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {turn.styleVariants.map((variant) => (
                        <button
                          key={variant.id}
                          type="button"
                          onMouseEnter={() => onPreviewStyleVariant?.(variant)}
                          onFocus={() => onPreviewStyleVariant?.(variant)}
                          onMouseLeave={() => onPreviewStyleVariant?.(null)}
                          onBlur={() => onPreviewStyleVariant?.(null)}
                          onClick={() => { setAppliedVariantId(variant.id); onApplyStyleVariant?.(variant); }}
                          className={`morph-press flex h-8 items-center justify-center rounded-[12px] px-2 text-[12px] font-medium ${
                            appliedVariantId === variant.id ? 'bg-[#2563EB] text-white' : 'bg-surface-sc-high text-ink hover:bg-surface-sc-highest'
                          }`}
                        >
                          {variant.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {turn.copyRewrites && turn.copyRewrites.length > 0 && (
                    <div
                      className="divide-y overflow-hidden rounded-[16px] bg-surface-sc-high"
                      style={{ border: '1px solid var(--morph-hairline)' }}
                    >
                      {turn.copyRewrites.map((rw) => (
                        <div
                          key={rw.id}
                          style={{ borderColor: 'var(--morph-hairline)' }}
                          onMouseEnter={() => onPreviewCopyRewrite?.(rw.text)}
                          onMouseLeave={() => onPreviewCopyRewrite?.(null)}
                          className="flex items-center justify-between gap-2 px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="block text-[11px] text-ink-subtle">{rw.tone}</span>
                            <span className="block break-words text-[12px] font-medium text-ink">{rw.text}</span>
                          </div>
                          <button
                            type="button"
                            onClick={() => { setAppliedCopyId(rw.id); onApplyCopyRewrite?.(rw); }}
                            className={`morph-press shrink-0 rounded-[8px] px-2 py-1 text-[11px] font-medium ${
                              appliedCopyId === rw.id ? 'bg-[#10B981]/15 text-[#10B981]' : 'bg-[#2563EB] text-white hover:opacity-90'
                            }`}
                          >
                            {appliedCopyId === rw.id ? 'Applied' : 'Apply'}
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {turn.showDiffControls && renderDiffControls()}

                  {/* Slot 3: ApprovalDeck or TodoChecklist */}
                  {turn.directorPlan ? (
                    <ApprovalDeck
                      plan={turn.directorPlan}
                      auditScore={turn.directorAuditScore ?? null}
                      acceptedLiveIds={appliedDirectorPatchIds}
                      acceptedCodeIds={acceptedCodeSet}
                      declinedIds={declinedDirectorIds}
                      verificationNotes={directorVerificationNotes}
                      activeSpotlightId={activeSpotlightId}
                      exportQueueCount={exportQueueCount}
                      revisedNotice={revisedTurnNotices[turn.id] ?? null}
                      showExportHandoff={false}
                      onFocusItem={(item) => setActiveSpotlightId(item?.id ?? null)}
                      onPreviewPatch={onPreviewDirectorPatch}
                      onHoverCodePlan={onHoverCodePlan}
                      onAcceptItem={acceptReviewItem}
                      onDeclineItem={declineReviewItem}
                      onAcceptAll={acceptAllReviewItems}
                      onDeclineAll={declineAllReviewItems}
                      onOpenSourceFile={onOpenSourceFile}
                      onOpenExport={onOpenExport}
                    />
                  ) : todoItems.length > 0 ? (
                    <TodoChecklist items={todoItems} />
                  ) : null}

                  {/* Slot 4: Single quiet Export handoff */}
                  {showExportHandoff && (
                    <div className="flex items-center justify-between gap-2 rounded-[12px] bg-[#10B981]/10 px-3 py-2 text-[12px] text-ink">
                      <span className="whitespace-nowrap font-medium tabular-nums">
                        Queued for Export ({exportQueueCount})
                      </span>
                      <button
                        type="button"
                        onClick={onOpenExport}
                        className="morph-press shrink-0 whitespace-nowrap rounded-[12px] bg-[#10B981] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#059669]"
                      >
                        Open Export (⌘E)
                      </button>
                    </div>
                  )}

                  {isLatest && !isThinking && !isStreamingThis && turn.followUpChips && turn.followUpChips.length > 0 && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      {turn.followUpChips.slice(0, 2).map((chip) => (
                        <button
                          key={`${turn.id}-${chip.label}`}
                          type="button"
                          onClick={() => void dispatchPrompt(chip.prompt, chip.command ?? null, { forceWholePageReview: chip.forceWholePageReview })}
                          className="morph-press inline-flex h-7 min-w-0 items-center rounded-[12px] bg-surface-sc-high px-2.5 text-[11px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
                        >
                          <span className="truncate" title={chip.label}>{chip.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </AssistantMessageRow>
              </div>
            );
          })}

          {isThinking && (
            <div className="space-y-2.5">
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
        <div className="space-y-3 py-3">
          <h3 className="text-center text-[13px] font-semibold tracking-[-0.01em] text-ink">
            Ask Morph or run a review
          </h3>
          <div className="flex items-center justify-center gap-2">
            {starterPills.map((pill) => (
              <button
                key={pill.id}
                type="button"
                onClick={pill.run}
                className="morph-press inline-flex h-8 items-center gap-1.5 rounded-[12px] bg-surface-sc-high px-3 font-mono text-[12px] font-medium text-ink hover:bg-surface-sc-highest"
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

      {responsiveOverflowCount > 0 && onFixMobileOverflows && (
        <button
          type="button"
          onClick={onFixMobileOverflows}
          className="morph-press inline-flex h-7 w-fit items-center gap-1.5 rounded-[12px] bg-amber-500/15 px-2.5 text-[11px] font-medium text-amber-500 hover:bg-amber-500/20"
        >
          <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>Fix {responsiveOverflowCount} mobile overflow{responsiveOverflowCount === 1 ? '' : 's'}</span>
        </button>
      )}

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
        aiProvider={aiProvider}
        geminiTier={geminiTier}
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
            draft.trim() || 'Borrow palette, radius, shadow, and mood only without mutating DOM structure',
            null,
            { borrowStyleOnly: true }
          )
        }
        onSaveImageAsDesignMd={() => {
          if (!pendingImage || !onSaveScreenshotAsDesignMd) return;
          const img = pendingImage;
          setSavingDesignMd(true);
          void onSaveScreenshotAsDesignMd(img, geminiTier)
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
        onChangeGeminiTier={setGeminiTier}
      />
    </div>
  );
};
