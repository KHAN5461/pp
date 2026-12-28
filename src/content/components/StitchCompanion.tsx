import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import { recordTasteSignal } from '../../utils/tasteMemory';
import {
  AtSign,
  Check,
  ChevronDown,
  Copy,
  CornerDownRight,
  Eye,
  Image as ImageIcon,
  Loader2,
  Mic,
  Minimize2,
  ScanSearch,
  Send,
  Sparkles,
  Square,
  Ticket,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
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
import type {
  RedesignPromptOptions,
  SiteSectionItem,
  WholeSiteBrief,
} from '../../utils/siteIntelligence';
import {
  DirectorPlanCards,
  buildDirectorReviewItems,
  toAcceptedCodePlan,
  type DirectorReviewItem,
} from './DirectorPlanCards';
import {
  COMMAND_BY_ID,
  VIBE_QUICK_CHIPS,
  detectMentionTrigger,
  filterMentionCommands,
  routeCompanionPrompt,
  type CompanionCommandDef,
  type CompanionCommandId,
  type CompanionFollowUpChip,
  type CompanionRouteAction,
} from '../../utils/companionMentions';
import {
  detectReferenceRestyleIntent,
  type GeminiModelTier,
} from '../../utils/aiClient';
import { CompanionMentionMenu } from './CompanionMentionMenu';
import type { DesignDiffMode, DesignDiffState } from './DesignDiffOverlay';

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

interface CompanionTurn extends CompanionTurnPayload {
  id: string;
  prompt: string;
  analysisMs?: number;
}

const ANALYZER_STEPS = [
  'Reading DOM & DESIGN.md',
  'Matching UX & polish rules',
  'Verifying safe CSS patches',
] as const;

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface SavedLiveSnapshot {
  id: 'A' | 'B';
  label: string;
  edits: EditSession[];
  timestamp: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  0?: { transcript?: string };
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionInstance {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionInstance;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

const MAX_COMPANION_TURNS = 8;
const DEFAULT_VISIBLE_FIXES = 3;
const PILL_POS_KEY = 'morph_companion_pill_pos';
const PANEL_POS_KEY = 'morph_companion_panel_pos';

interface FloatingPos {
  x: number;
  y: number;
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
    x: Math.max(8, Math.min(vw - w - 8, Math.round(pos.x))),
    y: Math.max(8, Math.min(vh - h - 8, Math.round(pos.y))),
  };
}

interface StitchCompanionProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  selectedNode: FiberNodeInfo | null;
  activeEditCount?: number;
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
  onCopyRedesignPrompt?: (
    card: StructuralRedesignCard,
    brief: WholeSiteBrief,
    options: RedesignPromptOptions
  ) => void;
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
  activeEditCount = 0,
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
  onCopyRedesignPrompt: _onCopyRedesignPrompt,
  onRegenerateBlueprint,
  exportQueueCount = 0,
  acceptedCodePlanIds,
  onAcceptCodePlan,
  onStageReviewFocus,
  onOpenSourceFile,
  responsiveOverflowCount = 0,
  onFixMobileOverflows,
  savedSnapshots = [],
  activeSnapshotId = null,
  onSaveSnapshot,
  onSelectSnapshot,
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
  const autoStagedTurnIdsRef = useRef<Set<string>>(new Set());
  const lastExternalDraftIdRef = useRef(0);
  const [turns, setTurns] = useState<CompanionTurn[]>([]);
  const [pinnedCommand, setPinnedCommand] = useState<CompanionCommandId | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const [previewingFixId, setPreviewingFixId] = useState<string | null>(null);
  const [appliedVariantId, setAppliedVariantId] = useState<string | null>(null);
  const [appliedCopyId, setAppliedCopyId] = useState<string | null>(null);
  const [dismissedFixIds, setDismissedFixIds] = useState<Set<string>>(() => new Set());
  const [appliedFixIds, setAppliedFixIds] = useState<Set<string>>(() => new Set());
  const [appliedDirectorPatchIds, setAppliedDirectorPatchIds] = useState<Set<string>>(() => new Set());
  const [declinedDirectorIds, setDeclinedDirectorIds] = useState<Set<string>>(() => new Set());
  const [activeSpotlightId, setActiveSpotlightId] = useState<string | null>(null);
  const [revisedTurnNotices, setRevisedTurnNotices] = useState<Record<string, string>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [thinkingKind, setThinkingKind] = useState<'review' | 'style'>('style');
  const [thinkingStep, setThinkingStep] = useState(0);
  const [pendingPrompt, setPendingPrompt] = useState<string | null>(null);
  const [streamingTurnId, setStreamingTurnId] = useState<string | null>(null);
  const [streamWordCount, setStreamWordCount] = useState(0);
  const [liveStatusText, setLiveStatusText] = useState('');
  const submitStartedAtRef = useRef(0);
  const pendingBubbleRef = useRef<HTMLDivElement | null>(null);
  const latestUserBubbleRef = useRef<HTMLDivElement | null>(null);
  const [expandedFixTurnIds, setExpandedFixTurnIds] = useState<Set<string>>(() => new Set());
  const [expandedTraceTurnIds, setExpandedTraceTurnIds] = useState<Set<string>>(() => new Set());
  const [pendingImage, setPendingImage] = useState<{ dataUrl: string; fileName?: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [eyesVerifiedFlash, setEyesVerifiedFlash] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [pillPos, setPillPos] = useState<FloatingPos | null>(() => loadSavedPos(PILL_POS_KEY));
  const [panelPos, setPanelPos] = useState<FloatingPos | null>(() => loadSavedPos(PANEL_POS_KEY));
  const speechCtor = useMemo(() => getSpeechRecognitionCtor(), []);
  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const voiceBaseDraftRef = useRef('');

  const pillRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const pillDragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const panelDragRef = useRef<{
    startX: number;
    startY: number;
    originX: number;
    originY: number;
    moved: boolean;
  } | null>(null);
  const suppressPillClickRef = useRef(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);
  const seenVerifiedIdsRef = useRef<Set<string>>(new Set());
  const lastReviewTriggerRef = useRef(0);
  const lastWholeSiteTriggerRef = useRef(0);

  // Keep dragged pill / panel inside viewport on resize and drop focus when clicking outside
  useEffect(() => {
    const onResize = () => {
      setPillPos((prev) => (prev ? clampPos(prev, pillRef.current) : null));
      setPanelPos((prev) => (prev ? clampPos(prev, panelRef.current) : null));
    };
    const onOutsidePointer = (e: PointerEvent) => {
      const path = e.composedPath?.() ?? [];
      if (
        (pillRef.current && path.includes(pillRef.current)) ||
        (panelRef.current && path.includes(panelRef.current))
      ) {
        return;
      }
      setIsFocused(false);
    };
    window.addEventListener('resize', onResize, { passive: true });
    window.addEventListener('pointerdown', onOutsidePointer, true);
    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointerdown', onOutsidePointer, true);
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore cleanup error
      }
      recognitionRef.current = null;
    };
  }, []);

  // Drag handlers for collapsed pill & expanded floating companion
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (pillDragRef.current) {
        const d = pillDragRef.current;
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        d.moved = true;
        suppressPillClickRef.current = true;
        const next = clampPos({ x: d.originX + dx, y: d.originY + dy }, pillRef.current);
        setPillPos(next);
      } else if (panelDragRef.current) {
        const d = panelDragRef.current;
        const dx = e.clientX - d.startX;
        const dy = e.clientY - d.startY;
        if (!d.moved && Math.hypot(dx, dy) < 4) return;
        d.moved = true;
        const next = clampPos({ x: d.originX + dx, y: d.originY + dy }, panelRef.current);
        setPanelPos(next);
      }
    };
    const onPointerUp = () => {
      if (pillDragRef.current) {
        const moved = pillDragRef.current.moved;
        pillDragRef.current = null;
        if (moved) {
          setPillPos((cur) => {
            if (cur) savePos(PILL_POS_KEY, cur);
            return cur;
          });
        }
      }
      if (panelDragRef.current) {
        const moved = panelDragRef.current.moved;
        panelDragRef.current = null;
        if (moved) {
          setPanelPos((cur) => {
            if (cur) savePos(PANEL_POS_KEY, cur);
            return cur;
          });
        }
      }
    };
    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const startPillDrag = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0 || !pillRef.current) return;
    setIsFocused(true);
    suppressPillClickRef.current = false;
    const rect = pillRef.current.getBoundingClientRect();
    pillDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
  };

  const startPanelDrag = (e: React.PointerEvent) => {
    if (e.button !== 0 || !panelRef.current) return;
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, input, textarea, select, a, [role="slider"]')) return;
    setIsFocused(true);
    const rect = panelRef.current.getBoundingClientRect();
    panelDragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
      moved: false,
    };
  };

  const companionZIndex = isFocused
    ? Z_LAYERS.FLOATING_WINDOW_FOCUSED
    : Z_LAYERS.FLOATING_WINDOW;

  const isDark = theme === 'dark';
  const eyePillClass = eyesVerifiedFlash
    ? 'bg-emerald-500/20 text-emerald-500'
    : isDark
      ? 'bg-ink text-surface-sc-lowest'
      : 'bg-ink text-surface-sc-lowest';
  const dotClass = 'bg-surface-sc-lowest';

  const mentionItems = useMemo(
    () => (mentionQuery === null ? [] : filterMentionCommands(mentionQuery)),
    [mentionQuery]
  );

  const activePlaceholder = useMemo(() => {
    if (pinnedCommand) return COMMAND_BY_ID[pinnedCommand].placeholder;
    return selectedNode
      ? `Refine <${selectedNode.componentName} /> or type @…`
      : 'Describe a tweak or type @…';
  }, [pinnedCommand, selectedNode]);

  const starterChips = useMemo(() => {
    if (selectedNode) {
      return [
        {
          id: 'refine',
          label: `Refine <${selectedNode.componentName} />`,
          run: () => void dispatchPrompt('Refine spacing, radius, and contrast'),
        },
        {
          id: 'review',
          label: '@review Top 3 fixes',
          run: () => void dispatchPrompt('@review', 'review'),
        },
      ];
    }
    return [
      {
        id: 'review-page',
        label: '@review Audit visible page',
        run: () => void dispatchPrompt('@review', 'review'),
      },
      {
        id: 'diff-mode',
        label: '@diff Compare a screenshot',
        run: () => void dispatchPrompt('@diff', 'diff'),
      },
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode]);

  const isThinking = isSubmitting || generating;
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);

  useEffect(() => {
    if (!isThinking) {
      setThinkingStep(0);
      return;
    }
    if (reducedMotion) {
      setThinkingStep(ANALYZER_STEPS.length - 1);
      setLiveStatusText(ANALYZER_STEPS[ANALYZER_STEPS.length - 1]);
      return;
    }
    setThinkingStep(0);
    setLiveStatusText(ANALYZER_STEPS[0]);
    if (thinkingKind === 'review') onHighlightSection?.();
    const id = window.setInterval(() => {
      setThinkingStep((prev) => {
        if (prev >= ANALYZER_STEPS.length - 1) return prev;
        const next = prev + 1;
        setLiveStatusText(ANALYZER_STEPS[next]);
        if (thinkingKind === 'review' && next === 1) onHighlightSection?.();
        return next;
      });
    }, 310);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isThinking, thinkingKind, reducedMotion]);

  // Layered word-by-word lead sentence reveal (~30ms per chunk) with click/Escape skip
  useEffect(() => {
    if (!streamingTurnId) return;
    const turn = turns.find((t) => t.id === streamingTurnId);
    if (!turn) {
      setStreamingTurnId(null);
      return;
    }
    const words = turn.reply.split(/\s+/).filter(Boolean);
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
    const onEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setStreamingTurnId(null);
      }
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('keydown', onEscape);
    };
  }, [streamingTurnId, turns, reducedMotion]);

  // Prompt-pinned smooth scroll: anchor user's prompt near top while stepper/reply unfold
  useEffect(() => {
    if (turns.length === 0 && !isThinking) return;
    const behavior: ScrollBehavior = reducedMotion ? 'auto' : 'smooth';
    const raf = window.requestAnimationFrame(() => {
      if (isThinking && pendingBubbleRef.current) {
        pendingBubbleRef.current.scrollIntoView({ behavior, block: 'start' });
      } else if (latestUserBubbleRef.current) {
        latestUserBubbleRef.current.scrollIntoView({ behavior, block: 'start' });
      } else {
        threadEndRef.current?.scrollIntoView({ behavior, block: 'end' });
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [turns.length, isThinking, reducedMotion]);

  const allFixItems = useMemo(
    () => turns.flatMap((t) => t.fixItems ?? []),
    [turns]
  );

  // Brief emerald check flash on Morph Eyes pill when HMR confirms a fix
  useEffect(() => {
    if (!getHmrStatus || allFixItems.length === 0) return;
    let foundNewVerified = false;
    for (const item of allFixItems) {
      if (getHmrStatus(item.id) === 'verified' && !seenVerifiedIdsRef.current.has(item.id)) {
        seenVerifiedIdsRef.current.add(item.id);
        foundNewVerified = true;
      }
    }
    if (!foundNewVerified) return;
    setEyesVerifiedFlash(true);
    const timer = window.setTimeout(() => setEyesVerifiedFlash(false), 1800);
    return () => window.clearTimeout(timer);
  }, [allFixItems, getHmrStatus]);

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

  const closeMentionMenu = () => {
    setMentionQuery(null);
    setMentionRange(null);
    setMentionIndex(0);
  };

  const selectMentionItem = (item: CompanionCommandDef) => {
    setPinnedCommand(item.id);
    if (mentionRange) {
      const next = `${draft.slice(0, mentionRange.start)}${draft.slice(mentionRange.end)}`.replace(/^\s+/, '');
      setDraft(next);
    }
    closeMentionMenu();
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const dispatchPrompt = async (
    rawText: string,
    explicitCommand?: CompanionCommandId | null,
    options?: {
      forceWholePageReview?: boolean;
      borrowStyleOnly?: boolean;
      tierOverride?: GeminiModelTier;
    }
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

    const effectiveTier: GeminiModelTier =
      options?.tierOverride ??
      (routed.action === 'review' && (options?.forceWholePageReview || !selectedNode)
        ? geminiTier
        : geminiTier);

    const submission: CompanionSubmission = {
      rawPrompt:
        text ||
        (isRefRestyle
          ? 'Borrow style tokens from reference screenshot'
          : pendingImage
            ? 'Compare reference screenshot'
            : routed.command
              ? `@${routed.command}`
              : 'Refine selection'),
      cleanedPrompt: routed.cleanedPrompt,
      action: isRefRestyle ? 'style' : routed.action,
      command: isRefRestyle ? null : routed.command,
      pastedImage: pendingImage ?? undefined,
      referenceRestyle: isRefRestyle || undefined,
      borrowStyleOnly: options?.borrowStyleOnly || undefined,
      geminiModelTier: aiProvider === 'gemini' ? effectiveTier : undefined,
      forceWholePageReview: options?.forceWholePageReview || undefined,
    };

    const isWholeSiteReview =
      routed.action === 'review' && (submission.forceWholePageReview || !selectedNode);
    if (isWholeSiteReview) {
      setAppliedDirectorPatchIds(new Set());
      setDeclinedDirectorIds(new Set());
      setActiveSpotlightId(null);
    }

    // Natural steering: replying after declining revises the staged Code proposal in place
    const latestTurn = turns[turns.length - 1];
    const hasExplicitCommand = Boolean(explicitCommand || text.startsWith('@'));
    if (
      !hasExplicitCommand &&
      latestTurn?.directorPlan &&
      latestTurn.directorBrief &&
      onRegenerateBlueprint
    ) {
      const latestCodeCards = latestTurn.directorPlan.redesignBlueprints;
      const targetCard =
        latestCodeCards.find((c) => declinedDirectorIds.has(c.id)) ??
        (activeSpotlightId
          ? latestCodeCards.find((c) => c.id === activeSpotlightId)
          : undefined);
      const isSteeringPhrase =
        declinedDirectorIds.size > 0 ||
        /\b(minimal|simpler|cleaner|bolder|softer|tighter|spacious|editorial|less clutter|revise|instead|prefer|try again|different)\b/i.test(
          text
        );
      if (targetCard && isSteeringPhrase) {
        const steerText = text;
        setThinkingKind('review');
        setThinkingStep(0);
        setPendingPrompt(steerText);
        setIsSubmitting(true);
        submitStartedAtRef.current = Date.now();
        try {
          const revised = await onRegenerateBlueprint(
            targetCard,
            latestTurn.directorBrief,
            steerText
          );
          if (revised) {
            setTurns((prev) =>
              prev.map((t) => {
                if (t.id !== latestTurn.id || !t.directorPlan) return t;
                return {
                  ...t,
                  directorPlan: {
                    ...t.directorPlan,
                    redesignBlueprints: t.directorPlan.redesignBlueprints.map((c) =>
                      c.id === targetCard.id ? { ...revised, id: targetCard.id } : c
                    ),
                  },
                };
              })
            );
            setDeclinedDirectorIds((prev) => {
              const next = new Set(prev);
              next.delete(targetCard.id);
              return next;
            });
            setRevisedTurnNotices((prev) => ({ ...prev, [latestTurn.id]: 'Revised in place' }));
            setActiveSpotlightId(targetCard.id);
            setLiveStatusText(`Revised "${targetCard.title}" to match "${steerText}"`);
            setDraft('');
            setPendingImage(null);
            closeMentionMenu();
            return;
          }
        } finally {
          setPendingPrompt(null);
          setIsSubmitting(false);
        }
      }
    }

    const isReasoningTurn =
      routed.action === 'review' ||
      routed.action === 'diff' ||
      (aiProvider !== 'none' && (routed.action === 'style' || routed.action === 'copy'));
    const minHoldMs = prefersReducedMotion() ? 0 : isReasoningTurn ? 950 : 180;

    setThinkingKind(isReasoningTurn ? 'review' : 'style');
    setThinkingStep(0);
    setPendingPrompt(submission.rawPrompt);
    setIsSubmitting(true);
    submitStartedAtRef.current = Date.now();

    try {
      const result = await onSubmitPartnerTurn(submission);
      const elapsed = Date.now() - submitStartedAtRef.current;
      if (elapsed < minHoldMs) {
        await new Promise<void>((resolve) => window.setTimeout(resolve, minHoldMs - elapsed));
      }
      const analysisMs = Math.max(0, Date.now() - submitStartedAtRef.current);
      const turnId = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      const turn: CompanionTurn = {
        id: turnId,
        prompt: submission.rawPrompt,
        analysisMs,
        ...result,
      };
      setTurns((prev) => [...prev.slice(-(MAX_COMPANION_TURNS - 1)), turn]);
      if (!prefersReducedMotion() && (result.reply || '').split(/\s+/).filter(Boolean).length > 1) {
        setStreamWordCount(1);
        setStreamingTurnId(turnId);
      } else {
        setStreamingTurnId(null);
      }
      setLiveStatusText(result.reply || 'Response ready');
      setDraft('');
      setPendingImage(null);
      closeMentionMenu();
      if (routed.command === 'review') {
        setPinnedCommand('review');
      } else if (routed.command === 'issue') {
        setPinnedCommand(null);
      }
    } finally {
      setPendingPrompt(null);
      setIsSubmitting(false);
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
    if (
      wholeSiteReviewTrigger &&
      wholeSiteReviewTrigger.id > lastWholeSiteTriggerRef.current
    ) {
      lastWholeSiteTriggerRef.current = wholeSiteReviewTrigger.id;
      setPinnedCommand('review');
      setAppliedDirectorPatchIds(new Set());
      const scope = wholeSiteReviewTrigger.sectionScope ?? null;
      const promptLabel = scope ? `@review ${scope.label}` : '@review whole page';
      const minHoldMs = prefersReducedMotion() ? 0 : 950;
      setThinkingKind('review');
      setThinkingStep(0);
      setPendingPrompt(promptLabel);
      setIsSubmitting(true);
      submitStartedAtRef.current = Date.now();
      void (async () => {
        try {
          const result = await onSubmitPartnerTurn({
            rawPrompt: promptLabel,
            cleanedPrompt: scope ? `Review section: ${scope.label}` : '',
            action: 'review',
            command: 'review',
            forceWholePageReview: true,
            sectionScope: scope,
          });
          const elapsed = Date.now() - submitStartedAtRef.current;
          if (elapsed < minHoldMs) {
            await new Promise<void>((resolve) => window.setTimeout(resolve, minHoldMs - elapsed));
          }
          const analysisMs = Math.max(0, Date.now() - submitStartedAtRef.current);
          const turnId = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const turn: CompanionTurn = {
            id: turnId,
            prompt: promptLabel,
            analysisMs,
            ...result,
          };
          setTurns((prev) => [...prev.slice(-(MAX_COMPANION_TURNS - 1)), turn]);
          if (!prefersReducedMotion() && (result.reply || '').split(/\s+/).filter(Boolean).length > 1) {
            setStreamWordCount(1);
            setStreamingTurnId(turnId);
          } else {
            setStreamingTurnId(null);
          }
          setLiveStatusText(result.reply || 'Design review ready');
        } finally {
          setPendingPrompt(null);
          setIsSubmitting(false);
        }
      })();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wholeSiteReviewTrigger]);

  const handleCopyText = (turnId: string, text: string) => {
    onCopyPrompt?.(text);
    setCopiedTurnId(turnId);
    window.setTimeout(() => setCopiedTurnId((cur) => (cur === turnId ? null : cur)), 1400);
  };

  const acceptedCodeSet = useMemo(
    () => acceptedCodePlanIds ?? new Set<string>(),
    [acceptedCodePlanIds]
  );

  const acceptReviewItem = (item: DirectorReviewItem) => {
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
  };

  const declineReviewItem = (item: DirectorReviewItem) => {
    if (item.kind === 'live') {
      onPreviewDirectorPatch?.(null);
    }
    setDeclinedDirectorIds((prev) => new Set(prev).add(item.id));
    setActiveSpotlightId((cur) => (cur === item.id ? null : cur));
  };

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
          for (const id of batchIds) {
            if (!keptSet.has(id)) next.delete(id);
          }
          return next;
        });
      });
    }
    for (const card of codeCards) {
      onAcceptCodePlan?.(toAcceptedCodePlan(card));
    }
    setActiveSpotlightId(null);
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
  };

  const activeDirectorTurn = useMemo(() => {
    for (let i = turns.length - 1; i >= 0; i--) {
      if (turns[i].directorPlan) return turns[i];
    }
    return null;
  }, [turns]);

  const activePendingReviewItems = useMemo(() => {
    if (!activeDirectorTurn?.directorPlan) return [] as DirectorReviewItem[];
    return buildDirectorReviewItems(activeDirectorTurn.directorPlan).filter((item) => {
      const isAcc =
        item.kind === 'live'
          ? appliedDirectorPatchIds.has(item.id)
          : acceptedCodeSet.has(item.id);
      return !isAcc && !declinedDirectorIds.has(item.id);
    });
  }, [activeDirectorTurn, appliedDirectorPatchIds, acceptedCodeSet, declinedDirectorIds]);

  // Optional low-risk auto-stage: strictly contrast, 44px tap targets & whitespace-nowrap only
  useEffect(() => {
    if (!autoStageSafeFixes || !activeDirectorTurn?.directorPlan) return;
    if (autoStagedTurnIdsRef.current.has(activeDirectorTurn.id)) return;
    autoStagedTurnIdsRef.current.add(activeDirectorTurn.id);

    const lowRiskPatches = activeDirectorTurn.directorPlan.livePatches.filter((patch) => {
      if (patch.needsTarget) return false;
      const text = `${patch.id} ${patch.title} ${patch.lawBadge} ${patch.rationale}`.toLowerCase();
      const props = Object.keys(patch.cssOverrides).map((k) => k.toLowerCase());
      const hasContrast = /contrast|wcag|\baa\b/.test(text);
      const hasTapTarget =
        /44px|tap|touch/.test(text) || props.includes('minheight') || props.includes('minwidth');
      const hasNowrap =
        props.includes('whitespace') && patch.cssOverrides.whiteSpace === 'nowrap';
      return hasContrast || hasTapTarget || hasNowrap;
    });
    if (lowRiskPatches.length === 0) return;

    const batchIds = lowRiskPatches.map((p) => p.id);
    setAppliedDirectorPatchIds((prev) => {
      const next = new Set(prev);
      for (const id of batchIds) next.add(id);
      return next;
    });
    void Promise.resolve(onApplyAllDirectorPatches?.(lowRiskPatches)).then((keptIds) => {
      if (!Array.isArray(keptIds)) return;
      const keptSet = new Set(keptIds);
      setAppliedDirectorPatchIds((prev) => {
        const next = new Set(prev);
        for (const id of batchIds) {
          if (!keptSet.has(id)) next.delete(id);
        }
        return next;
      });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoStageSafeFixes, activeDirectorTurn?.id]);

  // Clear ghost preview slot whenever companion closes
  useEffect(() => {
    if (!open) {
      onHoverCodePlan?.(null);
    }
  }, [open, onHoverCodePlan]);

  // Sync spotlighted review item with CanvasOverlay floating pill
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
    if (targetVreId) {
      onHighlightSection?.(targetVreId);
    }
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

  // Keyboard review shortcuts when a review turn is open and focus is NOT inside a text input
  useEffect(() => {
    if (!open || activePendingReviewItems.length === 0) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toUpperCase();
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const curIdx = activePendingReviewItems.findIndex((i) => i.id === activeSpotlightId);
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        const nextIdx =
          curIdx === -1
            ? delta === 1
              ? 0
              : activePendingReviewItems.length - 1
            : (curIdx + delta + activePendingReviewItems.length) % activePendingReviewItems.length;
        const nextItem = activePendingReviewItems[nextIdx];
        setActiveSpotlightId(nextItem.id);
        if (nextItem.kind === 'live' && nextItem.patch) {
          onPreviewDirectorPatch?.(nextItem.patch);
        } else {
          onPreviewDirectorPatch?.(null);
        }
        return;
      }
      if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault();
        acceptAllReviewItems(activePendingReviewItems);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Backspace') {
        const cur =
          activePendingReviewItems.find((i) => i.id === activeSpotlightId) ??
          activePendingReviewItems[0];
        if (!cur) return;
        e.preventDefault();
        if (e.key === 'Enter') acceptReviewItem(cur);
        else declineReviewItem(cur);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activePendingReviewItems, activeSpotlightId]);

  const handleTextareaChange = (val: string, cursor: number) => {
    setDraft(val);
    const match = detectMentionTrigger(val, cursor);
    if (match) {
      setMentionQuery(match.query);
      setMentionRange({ start: match.start, end: match.end });
      setMentionIndex(0);
    } else {
      closeMentionMenu();
    }
  };

  const stopVoiceInput = () => {
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore stop errors
    }
    recognitionRef.current = null;
    setIsListening(false);
  };

  const toggleVoiceInput = () => {
    if (isListening) {
      stopVoiceInput();
      setLiveStatusText('Voice input stopped');
      return;
    }
    if (!speechCtor) return;
    try {
      const recognition = new speechCtor();
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.lang =
        typeof navigator !== 'undefined' && navigator.language ? navigator.language : 'en-US';
      voiceBaseDraftRef.current = draft.trim();
      recognition.onresult = (event) => {
        let finalText = '';
        let interimText = '';
        for (let i = 0; i < event.results.length; i++) {
          const result = event.results[i];
          const transcript = result?.[0]?.transcript ?? '';
          if (result.isFinal) finalText += transcript;
          else interimText += transcript;
        }
        const combined = [voiceBaseDraftRef.current, finalText.trim(), interimText.trim()]
          .filter(Boolean)
          .join(' ')
          .replace(/\s{2,}/g, ' ');
        setDraft(combined);
      };
      recognition.onerror = () => {
        stopVoiceInput();
        setLiveStatusText('Voice input unavailable');
      };
      recognition.onend = () => {
        recognitionRef.current = null;
        setIsListening(false);
      };
      recognitionRef.current = recognition;
      setIsListening(true);
      setLiveStatusText('Listening for voice input');
      recognition.start();
    } catch {
      stopVoiceInput();
    }
  };

  const toggleMentionButton = () => {
    if (mentionQuery !== null) {
      closeMentionMenu();
      return;
    }
    const cursor = textareaRef.current?.selectionStart ?? draft.length;
    setMentionQuery('');
    setMentionRange({ start: cursor, end: cursor });
    setMentionIndex(0);
    textareaRef.current?.focus();
  };

  const renderDiffControls = () => {
    if (!designDiff) return null;
    const modes: Array<{ id: DesignDiffMode; label: string }> = [
      { id: 'opacity', label: 'Opacity' },
      { id: 'split', label: 'Split' },
      { id: 'difference', label: 'Difference' },
    ];
    return (
      <div className="morph-card-tonal space-y-3 p-3">
        <div className="flex items-center justify-between gap-2">
          <div className="grid flex-1 grid-cols-3 gap-0.5 rounded-full bg-surface-sc-high p-0.5 text-[11px]">
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={designDiff.mode === m.id}
                onClick={() => onUpdateDesignDiff({ mode: m.id })}
                className={`morph-press h-7 rounded-full px-2 font-medium ${
                  designDiff.mode === m.id
                    ? 'morph-pill-active font-semibold'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => onUpdateDesignDiff(null)}
            aria-label="Clear design diff overlay"
            title="Clear overlay"
            className="morph-press flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-sc-high hover:text-figma-red"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>

        {designDiff.mode === 'opacity' && (
          <label className="flex items-center gap-2 text-[11px] text-ink-muted">
            <span className="w-10 shrink-0">Alpha</span>
            <input
              type="range"
              min={0}
              max={100}
              value={designDiff.opacity}
              onChange={(e) => onUpdateDesignDiff({ opacity: Number(e.target.value) })}
              className="h-1 flex-1 accent-primary"
            />
            <span className="w-8 text-right font-mono text-ink tabular-nums">{designDiff.opacity}%</span>
          </label>
        )}

        <div className="grid grid-cols-2 gap-3 text-[11px] text-ink-muted">
          <label className="flex items-center gap-2">
            <span className="font-mono text-ink">X</span>
            <input
              type="range"
              min={-20}
              max={20}
              value={designDiff.offsetX}
              onChange={(e) => onUpdateDesignDiff({ offsetX: Number(e.target.value) })}
              className="h-1 flex-1 accent-primary"
            />
            <span className="w-6 text-right font-mono text-ink tabular-nums">{designDiff.offsetX}</span>
          </label>
          <label className="flex items-center gap-2">
            <span className="font-mono text-ink">Y</span>
            <input
              type="range"
              min={-20}
              max={20}
              value={designDiff.offsetY}
              onChange={(e) => onUpdateDesignDiff({ offsetY: Number(e.target.value) })}
              className="h-1 flex-1 accent-primary"
            />
            <span className="w-6 text-right font-mono text-ink tabular-nums">{designDiff.offsetY}</span>
          </label>
        </div>

        <button
          type="button"
          onClick={() => {
            setPinnedCommand(null);
            void dispatchPrompt('Match the reference screenshot style, spacing, and surface', null);
          }}
          className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-full bg-surface-sc-high text-[12px] font-medium text-ink transition-colors hover:bg-surface-hover"
        >
          <Sparkles className="h-3.5 w-3.5 text-primary" />
          <span>Match Style</span>
        </button>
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
          if (suppressPillClickRef.current) {
            suppressPillClickRef.current = false;
            return;
          }
          onOpen();
        }}
        onDoubleClick={(e) => {
          e.preventDefault();
          setPillPos(null);
          savePos(PILL_POS_KEY, null);
        }}
        aria-label="Ask Morph"
        title="Ask Morph (/) · Drag to move · Double-click to reset"
        data-morph-ignore="true"
        style={{
          zIndex: companionZIndex,
          ...(pillPos ? { left: pillPos.x, top: pillPos.y, right: 'auto', bottom: 'auto' } : {}),
        }}
        className={`pointer-events-auto morph-enter morph-pill-surface fixed flex h-9 select-none items-center gap-2 rounded-full pl-2 pr-3 text-[12px] font-medium text-ink transition-transform hover:scale-[1.02] active:scale-[0.98] ${
          pillPos ? '' : 'bottom-[64px] left-3 lg:bottom-4 lg:left-4'
        } ${activeTool === 'move' ? 'cursor-grab active:cursor-grabbing ring-1 ring-primary/50' : 'cursor-pointer'}`}
      >
        <span className={`flex h-5 w-7 items-center justify-center gap-1 rounded-full transition-colors morph-ease ${eyePillClass}`}>
          {eyesVerifiedFlash ? (
            <Check className="h-3.5 w-3.5" strokeWidth={2.25} />
          ) : (
            <>
              <span className={`h-1.5 w-1.5 rounded-full ${dotClass} ${generating ? 'morph-eye-generating' : ''}`} />
              <span className={`h-1.5 w-1.5 rounded-full ${dotClass} ${generating ? 'morph-eye-generating-delay' : ''}`} />
            </>
          )}
        </span>
        <span className="tracking-[-0.01em]">Ask Morph</span>
        <kbd className="rounded-md bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] leading-none text-ink-muted">
          /
        </kbd>
      </button>
    );
  }

  const hasSingleContextRow = Boolean(selectedNode || pinnedCommand || pendingImage);

  return (
    <div
      ref={panelRef}
      data-morph-ignore="true"
      onPointerDown={(e) => {
        setIsFocused(true);
        if (activeTool === 'move') startPanelDrag(e);
      }}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files?.[0];
        if (file) handleImageFile(file);
      }}
      style={{
        zIndex: companionZIndex,
        backgroundColor: isDark ? '#18191F' : '#F0F1F4',
        ...(panelPos ? { left: panelPos.x, top: panelPos.y, right: 'auto', bottom: 'auto' } : {}),
      }}
      className={`pointer-events-auto morph-enter fixed flex max-h-[min(76vh,680px)] w-[368px] max-w-[calc(100vw-24px)] flex-col gap-3 rounded-[24px] bg-surface-sc p-4 text-ink shadow-2xl ring-1 ring-outline-variant ${
        panelPos ? '' : 'bottom-[68px] left-3 sm:bottom-16 sm:left-4'
      } ${dragOver ? 'ring-2 ring-primary' : ''} ${
        activeTool === 'move' ? 'cursor-grab active:cursor-grabbing select-none' : ''
      }`}
    >
      {/* Screen-reader live status announcement */}
      <span className="sr-only" aria-live="polite" aria-atomic="true">
        {liveStatusText}
      </span>

      {/* Hidden image upload input for @diff */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        onChange={(e) => {
          handleImageFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Calm Header — drag to move, double-click to reset */}
      <div
        onPointerDown={startPanelDrag}
        onDoubleClick={(e) => {
          const target = e.target as HTMLElement | null;
          if (target?.closest('button')) return;
          setPanelPos(null);
          savePos(PANEL_POS_KEY, null);
        }}
        title="Drag to move AI Companion · Double-click to reset position"
        className="flex cursor-grab select-none items-center justify-between gap-2 active:cursor-grabbing"
      >
        <div className="flex items-center gap-2">
          <span
            aria-label={eyesVerifiedFlash ? 'HMR verified' : isThinking ? 'Generating' : 'Morph ready'}
            className={`flex h-5 w-8 items-center justify-center gap-1.5 rounded-full transition-colors morph-ease ${eyePillClass}`}
          >
            {eyesVerifiedFlash ? (
              <Check className="morph-check-pop h-3.5 w-3.5" strokeWidth={2.25} />
            ) : (
              <>
                <span className={`h-1.5 w-1.5 rounded-full ${dotClass} ${isThinking ? 'morph-eye-generating' : ''}`} />
                <span className={`h-1.5 w-1.5 rounded-full ${dotClass} ${isThinking ? 'morph-eye-generating-delay' : ''}`} />
              </>
            )}
          </span>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTurns([]);
                setDismissedFixIds(new Set());
                setAppliedFixIds(new Set());
                setAppliedDirectorPatchIds(new Set());
                setExpandedFixTurnIds(new Set());
                setExpandedTraceTurnIds(new Set());
                setPreviewingFixId(null);
                setLiveStatusText('Conversation cleared');
              }}
              className="morph-press rounded-full px-2 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-surface-sc-high hover:text-ink"
              title="Clear thread"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {(savedSnapshots.length > 0 || (activeEditCount > 0 && onSaveSnapshot)) && (
            <div
              role="group"
              aria-label="Live A/B snapshots"
              className="inline-flex items-center gap-0.5 rounded-full bg-surface-sc-high p-0.5"
            >
              {(['A', 'B'] as const).map((slot) => {
                const saved = savedSnapshots.find((s) => s.id === slot);
                const isActive = activeSnapshotId === slot && Boolean(saved);
                return (
                  <button
                    key={slot}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      if (saved) onSelectSnapshot?.(slot);
                      else onSaveSnapshot?.(slot);
                    }}
                    onContextMenu={(e) => {
                      if (!onSaveSnapshot) return;
                      e.preventDefault();
                      onSaveSnapshot(slot);
                    }}
                    title={
                      saved
                        ? `Switch to Snapshot ${slot} (${saved.edits.filter((e) => e.enabled).length} edits) · Right-click to overwrite`
                        : `Save current edits to Snapshot ${slot}`
                    }
                    className={`morph-press inline-flex h-5 items-center gap-1 rounded-full px-2 text-[10px] font-semibold ${
                      isActive
                        ? 'bg-[#2563EB] text-white'
                        : saved
                          ? 'bg-surface-sc-highest text-ink hover:text-[#2563EB]'
                          : 'text-ink-subtle hover:bg-surface-sc-highest hover:text-ink'
                    }`}
                  >
                    <span>{slot}</span>
                    {saved && !isActive && (
                      <span className="h-1.5 w-1.5 rounded-full bg-[#10B981]" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Minimize design partner"
            title="Minimize (Esc)"
            className="morph-press flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-surface-sc-high hover:text-ink"
          >
            <Minimize2 className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>
      </div>

      {/* Multi-turn Conversation Thread or Calm Empty State */}
      {turns.length > 0 || isThinking ? (
        <div className="morph-thread-mask min-h-0 flex-1 max-h-[min(54vh,490px)] space-y-3 overflow-y-auto pr-0.5">
          {turns.map((turn, idx) => {
            const isLatest = idx === turns.length - 1;
            const copied = copiedTurnId === turn.id;
            const allVisibleFixes = (turn.fixItems ?? []).filter((f) => !dismissedFixIds.has(f.id));
            const isExpanded = expandedFixTurnIds.has(turn.id);
            const shownFixes = isExpanded
              ? allVisibleFixes
              : allVisibleFixes.slice(0, DEFAULT_VISIBLE_FIXES);
            const hiddenCount = Math.max(0, allVisibleFixes.length - shownFixes.length);

            const traceItems = turn.agentTrace ?? [];
            const isTraceOpen = expandedTraceTurnIds.has(turn.id);
            const followUpChips = turn.followUpChips ?? [];
            const isStreamingThisTurn = streamingTurnId === turn.id;
            const replyWords = turn.reply.split(/\s+/).filter(Boolean);
            const visibleReply = isStreamingThisTurn
              ? replyWords.slice(0, streamWordCount).join(' ')
              : turn.reply;
            const receiptSeconds =
              typeof turn.analysisMs === 'number' && turn.analysisMs >= 300
                ? (turn.analysisMs / 1000).toFixed(1)
                : null;
            const providerLabel =
              turn.directorPlan?.source === 'byok'
                ? aiProvider === 'gemini'
                  ? 'Gemini'
                  : aiProvider === 'openai'
                    ? 'OpenAI'
                    : aiProvider === 'anthropic'
                      ? 'Claude'
                      : 'BYOK'
                : 'Local';
            const rulesMatched = turn.directorPlan?.matchedRulesCount ?? 6;
            const hasCloudVision =
              turn.directorPlan?.source === 'byok' &&
              (aiProvider === 'gemini' || aiProvider === 'openai' || aiProvider === 'anthropic');

            return (
              <div key={turn.id} className="space-y-2.5">
                <div
                  ref={isLatest && !isThinking ? latestUserBubbleRef : undefined}
                  className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-tr-md bg-surface-sc-high px-3 py-1.5 text-[12px] leading-snug text-ink"
                >
                  {turn.prompt}
                </div>
                <div
                  onClick={() => {
                    if (isStreamingThisTurn) setStreamingTurnId(null);
                  }}
                  title={isStreamingThisTurn ? 'Click to reveal immediately' : undefined}
                  className={`morph-card-tonal morph-card-rise mr-auto max-w-[98%] space-y-2.5 rounded-tl-[8px] p-3 text-[12px] leading-relaxed text-ink ${
                    isStreamingThisTurn ? 'cursor-pointer' : ''
                  }`}
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    {turn.appliedSummary && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          isDark
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-emerald-100 text-emerald-800'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                        <span>Applied</span>
                      </span>
                    )}
                    {turn.action !== 'style' && (
                      <span className="morph-pill-active rounded-full px-2 py-0.5 font-mono text-[11px] font-medium">
                        @{turn.action}
                      </span>
                    )}
                    {traceItems.length > 0 && (
                      <button
                        type="button"
                        aria-expanded={isTraceOpen}
                        onClick={(e) => {
                          e.stopPropagation();
                          setExpandedTraceTurnIds((prev) => {
                            const next = new Set(prev);
                            if (next.has(turn.id)) next.delete(turn.id);
                            else next.add(turn.id);
                            return next;
                          });
                        }}
                        className="morph-press inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2 py-0.5 text-[10.5px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
                      >
                        <span>
                          {receiptSeconds
                            ? `Analyzed in ${receiptSeconds}s · ${traceItems.length} step${traceItems.length === 1 ? '' : 's'}`
                            : `Agent log (${traceItems.length})`}
                        </span>
                        <ChevronDown
                          data-open={isTraceOpen ? 'true' : 'false'}
                          className="morph-chevron h-3 w-3"
                          strokeWidth={1.75}
                        />
                      </button>
                    )}
                  </div>

                  {traceItems.length > 0 && (
                    <div
                      className="morph-collapse"
                      data-open={isTraceOpen ? 'true' : 'false'}
                      aria-hidden={!isTraceOpen}
                    >
                      <div className="morph-collapse-inner">
                        <ol className="space-y-1 rounded-[12px] bg-surface-sc-high px-2.5 py-2 text-[10.5px] leading-snug text-ink-muted">
                          {traceItems.map((line, tIdx) => (
                            <li key={`${turn.id}-trace-${tIdx}`} className="flex items-baseline gap-1.5">
                              <span className="w-3.5 shrink-0 font-mono text-[10px] font-semibold text-[#2563EB]">
                                {tIdx + 1}.
                              </span>
                              <span className="text-ink-muted">{line}</span>
                            </li>
                          ))}
                        </ol>
                      </div>
                    </div>
                  )}

                  {turn.directorPlan && (
                    <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-ink-subtle">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                          turn.directorPlan.source === 'byok' ? 'bg-[#2563EB]' : 'bg-[#10B981]'
                        }`}
                      />
                      <span>
                        {providerLabel} ·{' '}
                        {hasCloudVision
                          ? `Vision + ${rulesMatched} rules`
                          : `${rulesMatched} rule${rulesMatched === 1 ? '' : 's'} matched`}
                      </span>
                    </div>
                  )}

                  {turn.appliedSummary && (
                    <p className="text-[11px] leading-snug text-ink-muted">{turn.appliedSummary}</p>
                  )}

                  <p className="text-[12px] leading-snug text-ink">
                    {visibleReply}
                    {isStreamingThisTurn && (
                      <span
                        aria-hidden="true"
                        className="morph-caret-blink ml-0.5 inline-block h-[13px] w-[2px] align-middle bg-[#2563EB]"
                      />
                    )}
                  </p>

                  {turn.tailwindClasses && turn.tailwindClasses.length > 0 && (
                    <code className="block break-words rounded-[12px] bg-surface-sc-high px-2.5 py-1.5 font-mono text-[11px] leading-snug text-primary">
                      {turn.tailwindClasses.join(' ')}
                    </code>
                  )}

                  {/* Live 3-Variant Strip (Crisp · Editorial · Compact) — Borderless Tonal */}
                  {turn.styleVariants && turn.styleVariants.length > 0 && (
                    <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                      {turn.styleVariants.map((variant, vIdx) => {
                        const isApplied = appliedVariantId === variant.id;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            style={{ '--morph-stagger': Math.min(vIdx, 3) } as React.CSSProperties}
                            onMouseEnter={() => onPreviewStyleVariant?.(variant)}
                            onFocus={() => onPreviewStyleVariant?.(variant)}
                            onMouseLeave={() => onPreviewStyleVariant?.(null)}
                            onBlur={() => onPreviewStyleVariant?.(null)}
                            onClick={() => {
                              setAppliedVariantId(variant.id);
                              onApplyStyleVariant?.(variant);
                            }}
                            title={
                              variant.healedReasons && variant.healedReasons.length > 0
                                ? `${variant.summary} · Auto-fixed: ${variant.healedReasons.join(', ')}`
                                : variant.summary
                            }
                            className={`morph-card-rise morph-press flex h-9 flex-col items-center justify-center rounded-[14px] px-2 text-[11px] font-semibold ${
                              isApplied
                                ? 'morph-pill-active'
                                : 'bg-surface-sc-high text-ink hover:bg-surface-sc-highest'
                            }`}
                          >
                            <span>{variant.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Microcopy Rewrite Chips — Borderless Tonal */}
                  {turn.copyRewrites && turn.copyRewrites.length > 0 && (
                    <div className="space-y-1.5 pt-0.5">
                      {turn.copyRewrites.map((rw, rIdx) => {
                        const isApplied = appliedCopyId === rw.id;
                        return (
                          <div
                            key={rw.id}
                            style={{ '--morph-stagger': Math.min(rIdx, 3) } as React.CSSProperties}
                            onMouseEnter={() => onPreviewCopyRewrite?.(rw.text)}
                            onFocus={() => onPreviewCopyRewrite?.(rw.text)}
                            onMouseLeave={() => onPreviewCopyRewrite?.(null)}
                            onBlur={() => onPreviewCopyRewrite?.(null)}
                            className="morph-card-rise flex items-center justify-between gap-2 rounded-[14px] bg-surface-sc-high px-3 py-2"
                          >
                            <div className="min-w-0 flex-1">
                              <span className="block text-[11px] font-medium text-ink-muted">
                                {rw.tone}
                              </span>
                              <span className="block break-words text-[12px] font-medium leading-snug text-ink">
                                {rw.text}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setAppliedCopyId(rw.id);
                                onApplyCopyRewrite?.(rw);
                              }}
                              className={`morph-press inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-semibold ${
                                isApplied
                                  ? 'bg-[#10B981]/15 text-[#10B981]'
                                  : 'morph-pill-active hover:opacity-90'
                              }`}
                            >
                              <Check
                                className={`h-3.5 w-3.5 ${isApplied ? 'morph-check-pop' : ''}`}
                                strokeWidth={2}
                              />
                              <span>{isApplied ? 'Applied' : 'Apply'}</span>
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Clean 2-Button Borderless Tonal Fix Cards (@review) */}
                  {shownFixes.length > 0 && (
                    <div className="space-y-2 pt-0.5">
                      {shownFixes.map((item, fIdx) => {
                        const hmr = getHmrStatus?.(item.id);
                        const applied =
                          appliedFixIds.has(item.id) ||
                          hmr === 'pending-hmr' ||
                          hmr === 'verified';
                        const previewing = previewingFixId === item.id;
                        const canPreviewOrApply = Boolean(
                          item.cssOverrides || item.textOverride || item.ariaLabel
                        );

                        return (
                          <div
                            key={item.id}
                            style={{ '--morph-stagger': Math.min(fIdx, 4) } as React.CSSProperties}
                            className="morph-card-rise group relative space-y-1.5 rounded-[16px] bg-surface-sc-high p-2.5"
                          >
                            {/* Subtle hover-only dismiss X */}
                            <button
                              type="button"
                              aria-label="Dismiss fix"
                              onClick={() => {
                                setDismissedFixIds((prev) => new Set(prev).add(item.id));
                                if (typeof window !== 'undefined') {
                                  void recordTasteSignal(window.location.hostname, {
                                    kind: 'dismiss-rule',
                                    ruleId: item.id,
                                  });
                                }
                              }}
                              className="morph-press absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full text-ink-subtle opacity-0 transition-opacity hover:bg-surface-sc-highest hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
                            >
                              <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>

                            {/* Clicking title/body pre-fills composer to refine/push back */}
                            <button
                              type="button"
                              onClick={() => {
                                setPinnedCommand('review');
                                setDraft(`About "${item.title}": `);
                                window.setTimeout(() => textareaRef.current?.focus(), 0);
                              }}
                              title="Click to refine or push back on this item"
                              className="block w-full pr-5 text-left"
                            >
                              <div className="flex items-center gap-1.5">
                                {hmr === 'verified' ? (
                                  <span
                                    title="Verified live after HMR"
                                    className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-500"
                                  >
                                    <Check className="h-3 w-3" strokeWidth={2} />
                                  </span>
                                ) : applied ? (
                                  <span
                                    title="Pending HMR"
                                    className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400"
                                  />
                                ) : null}
                                <span className="truncate text-[12px] font-semibold leading-tight text-ink">
                                  {item.title}
                                </span>
                              </div>
                              <p className="mt-0.5 truncate text-[11px] leading-snug text-ink-muted">
                                {item.rationale}
                              </p>
                            </button>

                            {canPreviewOrApply && (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (previewing) {
                                      setPreviewingFixId(null);
                                      onPreviewFixItem?.(null);
                                    } else {
                                      setPreviewingFixId(item.id);
                                      onPreviewFixItem?.(item);
                                    }
                                  }}
                                  className={`morph-press inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11px] font-medium ${
                                    previewing
                                      ? 'morph-pill-active font-semibold'
                                      : 'bg-surface-sc-highest text-ink hover:opacity-90'
                                  }`}
                                >
                                  <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                                  <span>{previewing ? 'Previewing' : 'Preview'}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={applied}
                                  onClick={() => {
                                    setPreviewingFixId(null);
                                    setAppliedFixIds((prev) => new Set(prev).add(item.id));
                                    onApplyFixItem?.(item);
                                  }}
                                  className={`morph-press inline-flex h-7 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold disabled:opacity-60 ${
                                    applied
                                      ? 'bg-[#10B981]/15 text-[#10B981]'
                                      : 'morph-pill-active hover:opacity-90'
                                  }`}
                                >
                                  <Check
                                    className={`h-3.5 w-3.5 ${applied ? 'morph-check-pop' : ''}`}
                                    strokeWidth={2}
                                  />
                                  <span>{applied ? 'Applied' : 'Apply'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {hiddenCount > 0 && (
                        <button
                          type="button"
                          onClick={() =>
                            setExpandedFixTurnIds((prev) => new Set(prev).add(turn.id))
                          }
                          className="text-[11px] font-medium text-ink-muted transition-colors hover:text-ink"
                        >
                          Show all ({allVisibleFixes.length})
                        </button>
                      )}
                    </div>
                  )}

                  {/* Whole-Site / Section Design Director Plan (Stage → Review → Accept/Decline → Unified Export) */}
                  {turn.directorPlan && (
                    <DirectorPlanCards
                      plan={turn.directorPlan}
                      auditScore={turn.directorAuditScore ?? null}
                      acceptedLiveIds={appliedDirectorPatchIds}
                      acceptedCodeIds={acceptedCodeSet}
                      declinedIds={declinedDirectorIds}
                      verificationNotes={directorVerificationNotes}
                      activeSpotlightId={activeSpotlightId}
                      exportQueueCount={exportQueueCount}
                      revisedNotice={revisedTurnNotices[turn.id] ?? null}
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
                  )}

                  {/* Subtle 1-click switch to Whole-Page Design Director review when viewing an element-scoped @review */}
                  {turn.action === 'review' && !turn.directorPlan && selectedNode && (
                    <div className="pt-0.5">
                      <button
                        type="button"
                        onClick={() => {
                          setAppliedDirectorPatchIds(new Set());
                          const minHoldMs = prefersReducedMotion() ? 0 : 950;
                          setThinkingKind('review');
                          setThinkingStep(0);
                          setPendingPrompt('@review whole page');
                          setIsSubmitting(true);
                          submitStartedAtRef.current = Date.now();
                          void (async () => {
                            try {
                              const result = await onSubmitPartnerTurn({
                                rawPrompt: '@review whole page',
                                cleanedPrompt: '',
                                action: 'review',
                                command: 'review',
                                forceWholePageReview: true,
                                sectionScope: null,
                              });
                              const elapsed = Date.now() - submitStartedAtRef.current;
                              if (elapsed < minHoldMs) {
                                await new Promise<void>((resolve) =>
                                  window.setTimeout(resolve, minHoldMs - elapsed)
                                );
                              }
                              const analysisMs = Math.max(0, Date.now() - submitStartedAtRef.current);
                              const nextId = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                              const nextTurn: CompanionTurn = {
                                id: nextId,
                                prompt: '@review whole page',
                                analysisMs,
                                ...result,
                              };
                              setTurns((prev) => [...prev.slice(-(MAX_COMPANION_TURNS - 1)), nextTurn]);
                              if (
                                !prefersReducedMotion() &&
                                (result.reply || '').split(/\s+/).filter(Boolean).length > 1
                              ) {
                                setStreamWordCount(1);
                                setStreamingTurnId(nextId);
                              } else {
                                setStreamingTurnId(null);
                              }
                              setLiveStatusText(result.reply || 'Whole-site review ready');
                            } finally {
                              setPendingPrompt(null);
                              setIsSubmitting(false);
                            }
                          })();
                        }}
                        className="morph-press inline-flex h-6 items-center gap-1 rounded-full bg-surface-sc-high px-2.5 text-[10.5px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-[#2563EB]"
                      >
                        <ScanSearch className="h-3 w-3" strokeWidth={1.75} />
                        <span>Review whole page</span>
                      </button>
                    </div>
                  )}

                  {/* @diff Inline Controls */}
                  {turn.showDiffControls && renderDiffControls()}

                  {/* @issue Action Row */}
                  {turn.issueMarkdown && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleCopyText(turn.id, turn.issueMarkdown!)}
                        className={`morph-press inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[11px] font-semibold ${
                          copied ? 'bg-[#10B981]/15 text-[#10B981]' : 'morph-pill-active'
                        }`}
                      >
                        {copied ? (
                          <Check className="morph-check-pop h-3.5 w-3.5" strokeWidth={2.25} />
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
                        )}
                        <span>{copied ? 'Copied' : 'Copy Ticket'}</span>
                      </button>
                      {onOpenIssueExport && (
                        <button
                          type="button"
                          onClick={() => onOpenIssueExport(allFixItems)}
                          className="morph-press inline-flex h-8 items-center gap-1.5 rounded-full bg-surface-sc-high px-3 text-[11px] font-medium text-ink hover:bg-surface-sc-highest"
                        >
                          <Ticket className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Open Issue</span>
                        </button>
                      )}
                    </div>
                  )}

                  {/* Single Quiet Micro-action on Latest Turn Only (hidden on Director review turns — zero Copy buttons in review) */}
                  {isLatest && !turn.issueMarkdown && !turn.directorPlan && (
                    <div className="flex items-center pt-0.5">
                      {turn.canUndo && onUndoLast ? (
                        <button
                          type="button"
                          onClick={onUndoLast}
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted transition-colors hover:text-ink"
                        >
                          <Undo2 className="h-3 w-3" />
                          <span>Undo</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() =>
                            handleCopyText(
                              turn.id,
                              turn.copyPrompt ||
                                (selectedNode
                                  ? `${turn.prompt}\nTarget: <${selectedNode.componentName} />`
                                  : turn.prompt)
                            )
                          }
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-ink-muted transition-colors hover:text-ink"
                        >
                          {copied ? (
                            <Check className="morph-check-pop h-3 w-3 text-[#10B981]" strokeWidth={2.25} />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                          <span>{copied ? 'Copied' : 'Copy'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Contextual 1-Click Next-Step Chips (+120ms cascade delay) */}
                {isLatest && !isThinking && streamingTurnId !== turn.id && followUpChips.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pl-0.5">
                    {followUpChips.map((chip, cIdx) => (
                      <button
                        key={`${turn.id}-next-${chip.label}`}
                        type="button"
                        style={
                          {
                            animationDelay: `${120 + Math.min(cIdx, 3) * 55}ms`,
                          } as React.CSSProperties
                        }
                        onClick={() =>
                          void dispatchPrompt(chip.prompt, chip.command ?? null, {
                            forceWholePageReview: chip.forceWholePageReview,
                          })
                        }
                        className="morph-card-rise morph-press inline-flex h-7 items-center gap-1 rounded-full bg-surface-sc-high px-2.5 text-[11px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
                      >
                        <span>{chip.label}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            );
          })}

          {/* Pending User Prompt + Live 3-Step Analyzer Stepper */}
          {isThinking && (
            <div className="space-y-2.5">
              {pendingPrompt && (
                <div
                  ref={pendingBubbleRef}
                  className="ml-auto w-fit max-w-[90%] rounded-2xl rounded-tr-md bg-surface-sc-high px-3 py-1.5 text-[12px] leading-snug text-ink"
                >
                  {pendingPrompt}
                </div>
              )}
              <div className="morph-card-rise mr-auto w-[92%] space-y-2 rounded-[16px] rounded-tl-[8px] bg-surface-sc-high p-3">
                <div className="space-y-1.5">
                  {ANALYZER_STEPS.map((label, sIdx) => {
                    const done = sIdx < thinkingStep;
                    const active = sIdx === thinkingStep;
                    return (
                      <div key={label} className="flex items-center gap-2 text-[11.5px] leading-snug">
                        {done ? (
                          <span className="morph-step-check inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#10B981]/20 text-[#10B981]">
                            <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
                          </span>
                        ) : active ? (
                          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
                            <span className="morph-preview-dot h-2 w-2 rounded-full bg-[#2563EB]" />
                          </span>
                        ) : (
                          <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
                            <span className="h-1.5 w-1.5 rounded-full bg-ink-subtle/40" />
                          </span>
                        )}
                        <span
                          className={
                            done
                              ? 'font-medium text-[#10B981]'
                              : active
                                ? 'font-medium text-ink'
                                : 'text-ink-subtle'
                          }
                        >
                          {label}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {streamingPreviewText.trim() ? (
                  <p className="rounded-[12px] bg-surface-sc-lowest px-2.5 py-1.5 text-[11px] leading-snug text-ink-muted">
                    {streamingPreviewText}
                    <span
                      aria-hidden="true"
                      className="morph-caret-blink ml-0.5 inline-block h-[11px] w-[2px] align-middle bg-[#2563EB]"
                    />
                  </p>
                ) : (
                  <div className="morph-shimmer-bar h-1.5 w-[72%] rounded-full" />
                )}
              </div>
            </div>
          )}

          <div ref={threadEndRef} />
        </div>
      ) : (
        <div className="space-y-3 py-2">
          <h3 className="text-center text-[15px] font-semibold leading-snug tracking-tight text-ink">
            What should we refine?
          </h3>
          <div className="space-y-1.5">
            {starterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.run}
                className="flex h-8 w-full items-center gap-2 rounded-full bg-surface-sc-low px-3 text-left text-[12px] font-medium text-ink transition-colors hover:bg-surface-hover"
              >
                <CornerDownRight className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
                <span className="truncate">{chip.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Active Diff controls when overlay is visible outside the latest turn */}
      {designDiff && !turns[turns.length - 1]?.showDiffControls && renderDiffControls()}

      {/* One-click Mobile Overflow Fix chip (only when responsive viewport finds issues) */}
      {responsiveOverflowCount > 0 && onFixMobileOverflows && (
        <div className="flex items-center">
          <button
            type="button"
            onClick={onFixMobileOverflows}
            className="morph-press inline-flex h-7 items-center gap-1.5 rounded-full bg-primary-container px-3 text-[11px] font-semibold text-on-primary-container hover:opacity-90"
          >
            <Sparkles className="h-3 w-3" strokeWidth={1.75} />
            <span>
              Fix {responsiveOverflowCount} mobile overflow{responsiveOverflowCount === 1 ? '' : 's'}
            </span>
          </button>
        </div>
      )}

      {/* Quiet Intent-First Vibe Quick Chips (empty composer + element selected + clean state) */}
      {selectedNode &&
        turns.length === 0 &&
        !isThinking &&
        !draft.trim() &&
        !pendingImage &&
        !pinnedCommand && (
          <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {VIBE_QUICK_CHIPS.map((vibe, vIdx) => (
              <button
                key={vibe.id}
                type="button"
                style={{ '--morph-stagger': Math.min(vIdx, 3) } as React.CSSProperties}
                onClick={() => void dispatchPrompt(vibe.prompt, null)}
                title={vibe.prompt}
                className="morph-card-rise morph-press h-7 shrink-0 rounded-full bg-surface-sc-low px-3 text-[11px] font-medium text-ink-muted hover:bg-surface-sc-high hover:text-ink"
              >
                {vibe.label}
              </button>
            ))}
          </div>
        )}

      {/* Calm Composer with AT MOST 1 Context Pill Row Above Textarea */}
      <div className="morph-composer-pill relative flex flex-col gap-2 rounded-2xl bg-surface-sc-high p-3">
        {mentionQuery !== null && (
          <CompanionMentionMenu
            items={mentionItems}
            activeIndex={Math.min(mentionIndex, Math.max(0, mentionItems.length - 1))}
            theme={theme}
            onHoverIndex={setMentionIndex}
            onSelect={selectMentionItem}
          />
        )}

        {hasSingleContextRow && (
          <div className="flex items-center gap-1.5 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            {selectedNode && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-0.5 font-mono text-[11px] font-medium text-ink">
                <ScanSearch className="h-3 w-3 shrink-0 text-primary" />
                <span className="max-w-[140px] truncate">&lt;{selectedNode.componentName} /&gt;</span>
                {onClearSelection && (
                  <button
                    type="button"
                    onClick={onClearSelection}
                    aria-label="Detach selected component"
                    className="rounded-full text-ink-muted hover:text-ink"
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </span>
            )}
            {pinnedCommand && (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-primary-container px-2.5 py-0.5 font-mono text-[11px] font-semibold text-on-primary-container">
                @{pinnedCommand}
                <button
                  type="button"
                  aria-label={`Remove @${pinnedCommand} command`}
                  onClick={() => setPinnedCommand(null)}
                  className="rounded-full hover:opacity-75"
                >
                  <X className="h-3 w-3" />
                </button>
              </span>
            )}
                {pendingImage && (
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-0.5 text-[11px] font-medium text-ink">
                    <ImageIcon className="h-3 w-3 shrink-0 text-primary" />
                    <span className="max-w-[96px] truncate">{pendingImage.fileName || 'screenshot'}</span>
                    <button
                      type="button"
                      aria-label="Remove pasted image"
                      onClick={() => setPendingImage(null)}
                      className="rounded-full text-ink-muted hover:text-ink"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                )}
              </div>
            )}

        {/* Reference Screenshot Style-vs-Layout Decoupling: thumbnail + 2 explicit intent chips */}
        {pendingImage && (
          <div className="space-y-1.5 rounded-[12px] bg-surface-sc-low p-2">
            <div className="flex items-center gap-2">
              <img
                src={pendingImage.dataUrl}
                alt={pendingImage.fileName || 'Reference screenshot'}
                className="h-10 w-14 shrink-0 rounded-[8px] border border-outline-variant/50 object-cover"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[11px] font-semibold text-ink">
                  {pendingImage.fileName || 'Reference screenshot'}
                </p>
                <p className="text-[10px] leading-snug text-ink-subtle">
                  Borrow style only — layout structure stays intact.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={generating || savingDesignMd}
                onClick={() =>
                  void dispatchPrompt(
                    draft.trim() ||
                      'Borrow palette, radius, shadow, and mood only without mutating DOM structure',
                    null,
                    { borrowStyleOnly: true }
                  )
                }
                className="morph-press inline-flex h-6 items-center gap-1 rounded-full bg-[#2563EB] px-2.5 text-[10.5px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                <Sparkles className="h-3 w-3" strokeWidth={2} />
                <span>Borrow Style → Apply to selected</span>
              </button>
              {onSaveScreenshotAsDesignMd && (
                <button
                  type="button"
                  disabled={savingDesignMd}
                  onClick={() => {
                    const img = pendingImage;
                    setSavingDesignMd(true);
                    void onSaveScreenshotAsDesignMd(img, geminiTier)
                      .then((res) => {
                        if (!res) return;
                        const turnId = `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                        setTurns((prev) => [
                          ...prev.slice(-(MAX_COMPANION_TURNS - 1)),
                          {
                            id: turnId,
                            prompt: `Save ${img.fileName || 'screenshot'} as DESIGN.md`,
                            action: 'review',
                            reply: `Saved ${res.fileName} to Imported System (${res.colorCount} color${res.colorCount === 1 ? '' : 's'} · ${res.fontCount} font${res.fontCount === 1 ? '' : 's'}). Open System → DESIGN.md to preview or export.`,
                          },
                        ]);
                        setPendingImage(null);
                      })
                      .finally(() => setSavingDesignMd(false));
                  }}
                  className="morph-press inline-flex h-6 items-center gap-1 rounded-full bg-surface-sc-high px-2.5 text-[10.5px] font-semibold text-ink hover:bg-surface-sc-highest disabled:opacity-50"
                >
                  {savingDesignMd ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <Check className="h-3 w-3 text-[#10B981]" strokeWidth={2.5} />
                  )}
                  <span>Save as DESIGN.md</span>
                </button>
              )}
            </div>
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={2}
          value={draft}
          onChange={(e) =>
            handleTextareaChange(e.target.value, e.target.selectionStart ?? e.target.value.length)
          }
          onPaste={(e) => {
            const items = e.clipboardData?.items;
            if (!items) return;
            for (const item of Array.from(items)) {
              if (item.type.startsWith('image/')) {
                e.preventDefault();
                handleImageFile(item.getAsFile());
                return;
              }
            }
          }}
          onKeyDown={(e) => {
            if (mentionQuery !== null && mentionItems.length > 0) {
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                setMentionIndex((i) => (i + 1) % mentionItems.length);
                return;
              }
              if (e.key === 'ArrowUp') {
                e.preventDefault();
                setMentionIndex((i) => (i - 1 + mentionItems.length) % mentionItems.length);
                return;
              }
              if (e.key === 'Enter' || e.key === 'Tab') {
                e.preventDefault();
                selectMentionItem(mentionItems[mentionIndex] ?? mentionItems[0]);
                return;
              }
              if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeMentionMenu();
                return;
              }
            }
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void dispatchPrompt(draft);
            }
          }}
          placeholder={activePlaceholder}
          className="morph-composer-textarea w-full resize-none bg-transparent text-[13px] leading-snug text-ink outline-none placeholder:text-ink-subtle"
        />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              aria-label="Attach reference screenshot"
              title="Attach image for @diff"
              className="flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
            >
              <ImageIcon className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={toggleMentionButton}
              aria-label="Open @ command menu"
              title="Commands (@review, @diff, @issue)"
              className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                mentionQuery !== null
                  ? 'bg-primary-container text-on-primary-container'
                  : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              <AtSign className="h-4 w-4" />
            </button>
            {aiProvider === 'gemini' ? (
              <div
                role="group"
                aria-label="Gemini model tier"
                className="ml-1 inline-flex items-center rounded-full bg-surface-sc-low p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={geminiTier === 'fast'}
                  onClick={() => setGeminiTier('fast')}
                  title="Fast · gemini-2.5-flash (<1.5s element edits & micro-polish)"
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                    geminiTier === 'fast'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Fast
                </button>
                <button
                  type="button"
                  aria-pressed={geminiTier === 'deep'}
                  onClick={() => setGeminiTier('deep')}
                  title="Deep · gemini-2.5-pro (whole-site @review, Code Plans & DESIGN.md)"
                  className={`rounded-full px-2 py-0.5 text-[10.5px] font-semibold transition-colors ${
                    geminiTier === 'deep'
                      ? 'bg-[#2563EB] text-white'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  Deep
                </button>
              </div>
            ) : aiProvider !== 'none' ? (
              <span className="ml-1 rounded-full bg-surface-sc-high px-2 py-0.5 font-mono text-[11px] font-medium uppercase text-ink-muted">
                {aiProvider === 'anthropic' ? 'claude' : aiProvider}
              </span>
            ) : null}
          </div>
          <div className="flex items-center gap-1.5">
            {speechCtor && (
              <button
                type="button"
                aria-pressed={isListening}
                aria-label={isListening ? 'Stop voice input' : 'Start voice input'}
                title={isListening ? 'Stop listening' : 'Dictate prompt (review before sending)'}
                onClick={toggleVoiceInput}
                className={`morph-press flex h-8 w-8 items-center justify-center rounded-full transition-colors ${
                  isListening
                    ? 'morph-mic-pulse bg-[#2563EB] text-white'
                    : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                }`}
              >
                {isListening ? (
                  <Square className="h-3 w-3 fill-current" strokeWidth={1.75} />
                ) : (
                  <Mic className="h-4 w-4" strokeWidth={1.75} />
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                if (isListening) stopVoiceInput();
                void dispatchPrompt(draft);
              }}
              disabled={(!draft.trim() && !pendingImage && !pinnedCommand) || generating}
              aria-label="Send design intent"
              className="morph-press flex h-8 w-8 items-center justify-center rounded-full bg-primary text-white hover:bg-primary-hover disabled:opacity-35"
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.75} />
              ) : (
                <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
