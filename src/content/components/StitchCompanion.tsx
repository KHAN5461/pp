import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  AtSign,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  CornerDownRight,
  Eye,
  Image as ImageIcon,
  Loader2,
  Minimize2,
  Paperclip,
  Reply,
  ScanSearch,
  Send,
  Sparkles,
  Ticket,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import type { FiberNodeInfo } from '../../types/editor';
import type { MorphAiProvider } from '../../utils/settingsStore';
import type { CopyRewriteCandidate, StyleVariantCandidate } from '../../utils/aiIntentParser';
import type { CompanionFixItem } from '../../utils/companionCritique';
import {
  PARTNER_BY_ID,
  detectMentionTrigger,
  filterMentionItems,
  routeCompanionPrompt,
  type CompanionPartnerId,
  type CompanionScopeId,
  type MentionMenuItem,
} from '../../utils/companionMentions';
import { CompanionMentionMenu } from './CompanionMentionMenu';
import type { DesignDiffMode, DesignDiffState } from './DesignDiffOverlay';

export interface CompanionSubmission {
  rawPrompt: string;
  cleanedPrompt: string;
  partners: CompanionPartnerId[];
  scope: CompanionScopeId;
  pastedImage?: { dataUrl: string; fileName?: string };
}

export interface CompanionTurnPayload {
  reply: string;
  partners: CompanionPartnerId[];
  appliedSummary?: string;
  tailwindClasses?: string[];
  copyPrompt?: string;
  canUndo?: boolean;
  styleVariants?: StyleVariantCandidate[];
  copyRewrites?: CopyRewriteCandidate[];
  fixItems?: CompanionFixItem[];
  issueMarkdown?: string;
  showDiffControls?: boolean;
}

interface CompanionTurn extends CompanionTurnPayload {
  id: string;
  prompt: string;
}

const MAX_COMPANION_TURNS = 8;

interface StitchCompanionProps {
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  selectedNode: FiberNodeInfo | null;
  activeEditCount: number;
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
  onQuickAction: (kind: 'audit' | 'layout' | 'design-md') => void;
  onOpenExport: () => void;
  onClearSelection?: () => void;
}

export const StitchCompanion: React.FC<StitchCompanionProps> = ({
  open,
  onOpen,
  onClose,
  selectedNode,
  activeEditCount,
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
  onQuickAction,
  onOpenExport,
  onClearSelection,
}) => {
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<CompanionTurn[]>([]);
  const [pinnedPartners, setPinnedPartners] = useState<CompanionPartnerId[]>([]);
  const [pinnedScope, setPinnedScope] = useState<CompanionScopeId | null>(null);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [mentionRange, setMentionRange] = useState<{ start: number; end: number } | null>(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
  const [previewingFixId, setPreviewingFixId] = useState<string | null>(null);
  const [appliedVariantId, setAppliedVariantId] = useState<string | null>(null);
  const [appliedCopyId, setAppliedCopyId] = useState<string | null>(null);
  const [dismissedFixIds, setDismissedFixIds] = useState<Set<string>>(() => new Set());
  const [appliedFixIds, setAppliedFixIds] = useState<Set<string>>(() => new Set());
  const [pendingImage, setPendingImage] = useState<{ dataUrl: string; fileName?: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const threadEndRef = useRef<HTMLDivElement | null>(null);

  const isDark = theme === 'dark';
  const surfaceClass = isDark
    ? 'border-white/[0.12] text-zinc-100 shadow-[0_16px_44px_rgba(0,0,0,0.52)]'
    : 'border-black/[0.1] text-[#18181b] shadow-[0_16px_38px_rgba(15,23,42,0.14)]';
  const chipClass = isDark
    ? 'bg-white/[0.06] text-zinc-200 hover:bg-white/[0.11]'
    : 'bg-black/[0.06] text-zinc-800 hover:bg-black/[0.1]';
  const replyClass = isDark
    ? 'bg-white/[0.04] border border-white/[0.07] text-zinc-200'
    : 'bg-black/[0.03] border border-black/[0.07] text-zinc-800';
  const eyePillClass = isDark ? 'bg-zinc-100 text-zinc-900' : 'bg-[#18181b] text-white';
  const dotClass = isDark ? 'bg-zinc-900' : 'bg-white';

  const mentionItems = useMemo(
    () => (mentionQuery === null ? [] : filterMentionItems(mentionQuery, selectedNode)),
    [mentionQuery, selectedNode]
  );

  const activePlaceholder = useMemo(() => {
    const first = pinnedPartners[0];
    if (first) return PARTNER_BY_ID[first].placeholder;
    return 'Type @ for partners, or ask anything…';
  }, [pinnedPartners]);

  const starterChips = useMemo(() => {
    const chips: Array<{ id: string; label: string; run: () => void }> = [
      {
        id: 'style',
        label: selectedNode
          ? `@style Refine <${selectedNode.componentName} />`
          : '@style Tighten spacing & hierarchy',
        run: () => void dispatchPrompt('@style refine spacing and visual polish'),
      },
      {
        id: 'critic',
        label: '@critic 3-lens usability, copy & a11y',
        run: () => void dispatchPrompt('@critic review this element'),
      },
      {
        id: 'copy',
        label: '@copy Sharpen headline or CTA',
        run: () => void dispatchPrompt('@copy tighten wording'),
      },
    ];
    return chips;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedNode]);

  useEffect(() => {
    if (turns.length > 0) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [turns.length]);

  const allFixItems = useMemo(
    () => turns.flatMap((t) => t.fixItems ?? []),
    [turns]
  );

  const handleImageFile = (file: File | null | undefined) => {
    if (!file || !file.type.startsWith('image/')) return;
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setPendingImage({ dataUrl, fileName: file.name || 'reference.png' });
      onUpdateDesignDiff({
        imageDataUrl: dataUrl,
        fileName: file.name || 'reference.png',
        mode: 'opacity',
        opacity: 50,
        splitPercent: 50,
        offsetX: 0,
        offsetY: 0,
      });
      setPinnedPartners((prev) => (prev.includes('diff') ? prev : ['diff']));
      textareaRef.current?.focus();
    };
    reader.readAsDataURL(file);
  };

  const closeMentionMenu = () => {
    setMentionQuery(null);
    setMentionRange(null);
    setMentionIndex(0);
  };

  const selectMentionItem = (item: MentionMenuItem) => {
    if (item.kind === 'partner') {
      setPinnedPartners((prev) =>
        prev.includes(item.def.id) ? prev : [...prev.slice(-2), item.def.id]
      );
    } else {
      setPinnedScope(item.def.id);
    }

    if (mentionRange) {
      const next = `${draft.slice(0, mentionRange.start)}${draft.slice(mentionRange.end)}`.replace(/^\s+/, '');
      setDraft(next);
    }
    closeMentionMenu();
    window.setTimeout(() => textareaRef.current?.focus(), 0);
  };

  const dispatchPrompt = async (rawText: string, explicitPartners?: CompanionPartnerId[]) => {
    const text = rawText.trim();
    const activePinned = explicitPartners ?? pinnedPartners;
    if (!text && !pendingImage && activePinned.length === 0) return;

    const routed = routeCompanionPrompt({
      prompt: text,
      pinnedPartners: activePinned,
      pinnedScope,
      hasPastedImage: Boolean(pendingImage),
      selectedComponentName: selectedNode?.componentName,
    });

    const submission: CompanionSubmission = {
      rawPrompt:
        text ||
        (pendingImage
          ? 'Compare pasted reference screenshot'
          : routed.partners.map((id) => `@${id}`).join(' ')),
      cleanedPrompt: routed.cleanedPrompt,
      partners: routed.partners,
      scope: routed.scope,
      pastedImage: pendingImage ?? undefined,
    };

    const result = await onSubmitPartnerTurn(submission);
    const turn: CompanionTurn = {
      id: `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prompt: submission.rawPrompt,
      ...result,
    };
    setTurns((prev) => [...prev.slice(-(MAX_COMPANION_TURNS - 1)), turn]);
    setDraft('');
    setPendingImage(null);
    closeMentionMenu();
    if (routed.partners.includes('critic') || routed.partners.includes('a11y') || routed.partners.includes('brand')) {
      setPinnedPartners((prev) => (prev.length > 0 ? prev : [routed.partners[0]]));
    }
  };

  const handleCopyText = (turnId: string, text: string) => {
    onCopyPrompt?.(text);
    setCopiedTurnId(turnId);
    window.setTimeout(() => setCopiedTurnId((cur) => (cur === turnId ? null : cur)), 1400);
  };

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

  const renderDiffControls = (compact = false) => {
    if (!designDiff) return null;
    const modes: Array<{ id: DesignDiffMode; label: string }> = [
      { id: 'opacity', label: 'Opacity' },
      { id: 'split', label: 'Split' },
      { id: 'difference', label: 'Difference' },
    ];
    return (
      <div className={`space-y-2 rounded-xl border p-2 ${isDark ? 'border-white/10 bg-black/30' : 'border-black/10 bg-black/[0.03]'}`}>
        <div className="flex items-center justify-between gap-1.5">
          <div className={`grid flex-1 grid-cols-3 gap-0.5 rounded-full p-0.5 text-[9.5px] ${isDark ? 'bg-white/[0.06]' : 'bg-black/[0.06]'}`}>
            {modes.map((m) => (
              <button
                key={m.id}
                type="button"
                aria-pressed={designDiff.mode === m.id}
                onClick={() => onUpdateDesignDiff({ mode: m.id })}
                className={`rounded-full px-1.5 py-0.5 font-medium transition ${
                  designDiff.mode === m.id ? 'bg-primary text-white' : 'opacity-70 hover:opacity-100'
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
            className="rounded-full p-1 opacity-60 hover:bg-rose-500/20 hover:text-rose-400 hover:opacity-100"
          >
            <Trash2 className="h-3 w-3" />
          </button>
        </div>

        {designDiff.mode === 'opacity' && (
          <label className="flex items-center gap-2 text-[9.5px] opacity-80">
            <span className="w-10 shrink-0">Alpha</span>
            <input
              type="range"
              min={0}
              max={100}
              value={designDiff.opacity}
              onChange={(e) => onUpdateDesignDiff({ opacity: Number(e.target.value) })}
              className="h-1 flex-1 accent-primary"
            />
            <span className="w-7 text-right font-mono tabular-nums">{designDiff.opacity}%</span>
          </label>
        )}

        <div className="grid grid-cols-2 gap-1.5 text-[9.5px] opacity-80">
          <label className="flex items-center gap-1.5">
            <span className="font-mono">X</span>
            <input
              type="range"
              min={-20}
              max={20}
              value={designDiff.offsetX}
              onChange={(e) => onUpdateDesignDiff({ offsetX: Number(e.target.value) })}
              className="h-1 flex-1 accent-primary"
            />
            <span className="w-6 text-right font-mono tabular-nums">{designDiff.offsetX}</span>
          </label>
          <label className="flex items-center gap-1.5">
            <span className="font-mono">Y</span>
            <input
              type="range"
              min={-20}
              max={20}
              value={designDiff.offsetY}
              onChange={(e) => onUpdateDesignDiff({ offsetY: Number(e.target.value) })}
              className="h-1 flex-1 accent-primary"
            />
            <span className="w-6 text-right font-mono tabular-nums">{designDiff.offsetY}</span>
          </label>
        </div>

        {!compact && (
          <button
            type="button"
            onClick={() => {
              setPinnedPartners(['style']);
              void dispatchPrompt('@style match the reference screenshot style, spacing, and surface', ['style']);
            }}
            className={`inline-flex w-full items-center justify-center gap-1 rounded-full py-1 text-[10px] font-semibold transition ${
              isDark
                ? 'bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/35 hover:bg-violet-500/30'
                : 'bg-violet-100 text-violet-800 ring-1 ring-violet-300 hover:bg-violet-200'
            }`}
          >
            <Sparkles className="h-3 w-3" />
            <span>Match Style</span>
          </button>
        )}
      </div>
    );
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label="Ask Morph"
        title="Ask Morph (/)"
        data-morph-ignore="true"
        style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
        className={`pointer-events-auto morph-enter morph-glass fixed bottom-[64px] left-3 flex h-9 items-center gap-2 rounded-full border pl-2 pr-2.5 text-[11.5px] font-medium transition-transform hover:scale-[1.02] active:scale-[0.98] sm:bottom-4 sm:left-4 ${surfaceClass}`}
      >
        <span className={`flex h-5 w-7 items-center justify-center gap-1 rounded-full ${eyePillClass}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
          <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
        </span>
        <span className="tracking-[-0.01em]">Ask Morph</span>
        <kbd
          className={`rounded-md px-1.5 py-0.5 font-mono text-[9.5px] leading-none ${
            isDark ? 'bg-white/10 text-zinc-300' : 'bg-black/[0.06] text-zinc-600'
          }`}
        >
          /
        </kbd>
      </button>
    );
  }

  return (
    <div
      data-morph-ignore="true"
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
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
      className={`pointer-events-auto morph-enter morph-glass fixed bottom-[68px] left-3 flex w-[324px] max-w-[calc(100vw-24px)] flex-col gap-2.5 rounded-[24px] border p-3.5 sm:bottom-16 sm:left-4 ${surfaceClass} ${
        dragOver ? 'ring-2 ring-primary' : ''
      }`}
    >
      {/* Calm Header — ZERO top mode tabs */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`flex h-5 w-8 items-center justify-center gap-1.5 rounded-full ${eyePillClass}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
            <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
          </span>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setTurns([]);
                setDismissedFixIds(new Set());
                setAppliedFixIds(new Set());
                setPreviewingFixId(null);
              }}
              className="rounded-full px-1.5 py-0.5 text-[10px] opacity-55 transition hover:bg-black/10 hover:opacity-100"
              title="Clear thread"
            >
              Clear
            </button>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          {activeEditCount > 0 && (
            <button
              type="button"
              onClick={onOpenExport}
              className="rounded-full bg-primary px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-primary-hover"
            >
              Export · {activeEditCount}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Minimize design partner"
            title="Minimize (Esc)"
            className="flex h-7 w-7 items-center justify-center rounded-full text-current/60 transition-colors hover:bg-black/10 hover:text-current"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Multi-turn Conversation Thread or Calm Starter */}
      {turns.length > 0 ? (
        <div className="max-h-[280px] space-y-2.5 overflow-y-auto pr-0.5">
          {turns.map((turn, idx) => {
            const isLatest = idx === turns.length - 1;
            const copied = copiedTurnId === turn.id;
            const visibleFixes = (turn.fixItems ?? []).filter((f) => !dismissedFixIds.has(f.id));
            return (
              <div key={turn.id} className="space-y-1.5">
                <div className={`ml-auto w-fit max-w-[90%] rounded-2xl rounded-tr-md px-3 py-1.5 text-[11px] leading-snug ${chipClass}`}>
                  {turn.prompt}
                </div>
                <div className={`mr-auto max-w-[98%] space-y-2 rounded-2xl rounded-tl-md px-3 py-2 text-[11px] leading-relaxed ${replyClass}`}>
                  <div className="flex flex-wrap items-center gap-1">
                    {turn.partners.map((pid) => (
                      <span
                        key={pid}
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[9px] font-semibold ${
                          isDark ? 'bg-primary/20 text-sky-300' : 'bg-primary/10 text-primary'
                        }`}
                      >
                        @{pid}
                      </span>
                    ))}
                    {turn.appliedSummary && (
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
                          isDark
                            ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                            : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/25'
                        }`}
                      >
                        <Check className="h-2.5 w-2.5 shrink-0" />
                        <span>Live Preview Applied</span>
                      </span>
                    )}
                  </div>

                  {turn.appliedSummary && (
                    <p className="text-[10px] leading-snug opacity-75">{turn.appliedSummary}</p>
                  )}

                  <p className="opacity-90">{turn.reply}</p>

                  {turn.tailwindClasses && turn.tailwindClasses.length > 0 && (
                    <code
                      className={`block break-words rounded-md px-1.5 py-1 font-mono text-[9.5px] leading-snug ${
                        isDark ? 'bg-black/35 text-sky-300' : 'bg-black/[0.05] text-sky-700'
                      }`}
                    >
                      {turn.tailwindClasses.join(' ')}
                    </code>
                  )}

                  {/* @style 3-Variant Strip (Crisp · Editorial · Compact) */}
                  {turn.styleVariants && turn.styleVariants.length > 0 && (
                    <div className="grid grid-cols-3 gap-1 pt-0.5">
                      {turn.styleVariants.map((variant) => {
                        const isApplied = appliedVariantId === variant.id;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            onMouseEnter={() => onPreviewStyleVariant?.(variant)}
                            onMouseLeave={() => onPreviewStyleVariant?.(null)}
                            onClick={() => {
                              setAppliedVariantId(variant.id);
                              onApplyStyleVariant?.(variant);
                            }}
                            title={variant.summary}
                            className={`flex flex-col items-center gap-0.5 rounded-xl border px-1.5 py-1.5 text-[10px] font-medium transition ${
                              isApplied
                                ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                                : isDark
                                  ? 'border-white/10 bg-white/[0.04] hover:border-primary/50 hover:bg-primary/15'
                                  : 'border-black/10 bg-white/70 hover:border-primary/50 hover:bg-primary/10'
                            }`}
                          >
                            <span className="font-semibold">{variant.label}</span>
                            <span className="text-[8.5px] opacity-60">{isApplied ? 'Applied' : 'Preview'}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* @copy Microcopy Rewrite Chips */}
                  {turn.copyRewrites && turn.copyRewrites.length > 0 && (
                    <div className="space-y-1 pt-0.5">
                      {turn.copyRewrites.map((rw) => {
                        const isApplied = appliedCopyId === rw.id;
                        return (
                          <div
                            key={rw.id}
                            onMouseEnter={() => onPreviewCopyRewrite?.(rw.text)}
                            onMouseLeave={() => onPreviewCopyRewrite?.(null)}
                            className={`flex items-center justify-between gap-2 rounded-xl border px-2 py-1.5 ${
                              isDark ? 'border-white/10 bg-black/25' : 'border-black/10 bg-white/70'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <span className="block text-[9px] font-semibold uppercase tracking-wide opacity-55">
                                {rw.tone}
                              </span>
                              <span className="block break-words text-[10.5px] font-medium leading-snug">
                                {rw.text}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setAppliedCopyId(rw.id);
                                onApplyCopyRewrite?.(rw);
                              }}
                              className={`shrink-0 rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
                                isApplied
                                  ? 'bg-emerald-500/20 text-emerald-300'
                                  : 'bg-primary text-white hover:bg-primary-hover'
                              }`}
                            >
                              {isApplied ? 'Applied' : 'Apply'}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* @critic / @a11y / @brand Interactive Fix List */}
                  {visibleFixes.length > 0 && (
                    <div className="space-y-1.5 pt-0.5">
                      {visibleFixes.map((item) => {
                        const hmr = getHmrStatus?.(item.id);
                        const applied = appliedFixIds.has(item.id) || hmr === 'pending-hmr' || hmr === 'verified';
                        const previewing = previewingFixId === item.id;
                        return (
                          <div
                            key={item.id}
                            className={`space-y-1 rounded-xl border p-2 ${
                              isDark ? 'border-white/10 bg-black/25' : 'border-black/10 bg-white/75'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-1.5">
                              <span className="text-[10.5px] font-semibold leading-tight">{item.title}</span>
                              {hmr === 'verified' ? (
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[8.5px] font-semibold text-emerald-300">
                                  <CheckCircle2 className="h-2.5 w-2.5" />
                                  Verified
                                </span>
                              ) : applied ? (
                                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-amber-500/20 px-1.5 py-0.5 text-[8.5px] font-semibold text-amber-300">
                                  <Clock className="h-2.5 w-2.5" />
                                  Pending HMR
                                </span>
                              ) : (
                                <span className="shrink-0 rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[8.5px] uppercase opacity-70">
                                  {item.lens}
                                </span>
                              )}
                            </div>
                            <p className="text-[9.5px] leading-snug opacity-70">{item.rationale}</p>
                            <div className="flex flex-wrap items-center gap-1 pt-0.5">
                              {(item.cssOverrides || item.textOverride || item.ariaLabel) && (
                                <>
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
                                    className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-medium ${
                                      previewing ? 'bg-sky-500/25 text-sky-200' : chipClass
                                    }`}
                                  >
                                    <Eye className="h-2.5 w-2.5" />
                                    {previewing ? 'Previewing' : 'Preview'}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={applied}
                                    onClick={() => {
                                      setPreviewingFixId(null);
                                      setAppliedFixIds((prev) => new Set(prev).add(item.id));
                                      onApplyFixItem?.(item);
                                    }}
                                    className="rounded-full bg-primary px-2 py-0.5 text-[9.5px] font-semibold text-white hover:bg-primary-hover disabled:opacity-50"
                                  >
                                    {applied ? 'Applied' : 'Apply'}
                                  </button>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const targetPartner =
                                    item.lens === 'brand'
                                      ? 'brand'
                                      : item.lens === 'a11y'
                                        ? 'a11y'
                                        : 'critic';
                                  setPinnedPartners([targetPartner]);
                                  setDraft(`About "${item.title}": `);
                                  window.setTimeout(() => textareaRef.current?.focus(), 0);
                                }}
                                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-medium ${chipClass}`}
                              >
                                <Reply className="h-2.5 w-2.5" />
                                Push Back
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  setDismissedFixIds((prev) => new Set(prev).add(item.id))
                                }
                                className="rounded-full px-1.5 py-0.5 text-[9.5px] opacity-55 hover:opacity-100"
                              >
                                Dismiss
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* @diff Inline Controls */}
                  {turn.showDiffControls && renderDiffControls(false)}

                  {/* @issue Action Row */}
                  {turn.issueMarkdown && (
                    <div className="flex items-center gap-1.5 pt-0.5">
                      <button
                        type="button"
                        onClick={() => handleCopyText(turn.id, turn.issueMarkdown!)}
                        className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-0.5 text-[9.5px] font-semibold text-white hover:bg-primary-hover"
                      >
                        <Copy className="h-2.5 w-2.5" />
                        {copied ? 'Copied Ticket' : 'Copy Ticket'}
                      </button>
                      {onOpenIssueExport && (
                        <button
                          type="button"
                          onClick={() => onOpenIssueExport(allFixItems)}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[9.5px] font-medium ${chipClass}`}
                        >
                          <Ticket className="h-2.5 w-2.5" />
                          Open Issue Tab
                        </button>
                      )}
                    </div>
                  )}

                  {/* Footer micro-actions */}
                  <div className="flex items-center gap-1.5 pt-0.5">
                    {turn.canUndo && isLatest && onUndoLast && (
                      <button
                        type="button"
                        onClick={onUndoLast}
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-medium transition ${chipClass}`}
                      >
                        <Undo2 className="h-2.5 w-2.5" />
                        <span>Undo</span>
                      </button>
                    )}
                    {!turn.issueMarkdown && (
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
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-medium transition ${chipClass}`}
                      >
                        {copied ? (
                          <Check className="h-2.5 w-2.5 text-emerald-500" />
                        ) : (
                          <Copy className="h-2.5 w-2.5" />
                        )}
                        <span>{copied ? 'Copied' : 'Copy Prompt'}</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={threadEndRef} />
        </div>
      ) : (
        <div className="space-y-2.5 py-1">
          <h3 className="text-center text-[14.5px] font-medium leading-snug tracking-tight opacity-75">
            Hi, I&apos;m your design partner.
            <br />
            <span className="text-[11.5px] font-normal opacity-75">
              Type <kbd className="rounded bg-white/10 px-1 py-px font-mono text-[10px]">@</kbd> for Style, Critic, Copy, A11y, Diff, Brand, or Issue
            </span>
          </h3>
          <div className="space-y-1">
            {starterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={chip.run}
                className={`flex w-full items-center gap-2 rounded-full px-3 py-1.5 text-left text-[11px] font-medium transition-colors ${chipClass}`}
              >
                <CornerDownRight className="h-3 w-3 shrink-0 opacity-60" />
                <span className="truncate">{chip.label}</span>
              </button>
            ))}
          </div>
          <div className="flex justify-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => onQuickAction('audit')}
              className="text-[9.5px] opacity-55 hover:opacity-100"
            >
              Page Audit
            </button>
            <span className="text-[9.5px] opacity-30">·</span>
            <button
              type="button"
              onClick={() => onQuickAction('design-md')}
              className="text-[9.5px] opacity-55 hover:opacity-100"
            >
              Extract design.md
            </button>
          </div>
        </div>
      )}

      {/* Active Diff controls when overlay is visible outside the latest turn */}
      {designDiff && !turns[turns.length - 1]?.showDiffControls && renderDiffControls(false)}

      {/* Attached Selection Pill */}
      {selectedNode && (
        <div className={`flex items-center justify-between gap-2 rounded-full px-2.5 py-1 text-[10.5px] font-medium ${chipClass}`}>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <ScanSearch className="h-3 w-3 shrink-0 text-primary" />
            <span className="truncate font-mono">&lt;{selectedNode.componentName} /&gt;</span>
          </span>
          <div className="flex shrink-0 items-center gap-1">
            {aiProvider !== 'none' && (
              <span className="rounded-full bg-violet-500/20 px-1.5 py-px font-mono text-[8.5px] font-semibold uppercase text-violet-300">
                {aiProvider === 'anthropic' ? 'claude' : aiProvider}
              </span>
            )}
            {onClearSelection && (
              <button
                type="button"
                onClick={onClearSelection}
                aria-label="Detach selected component"
                className="rounded-full p-0.5 opacity-60 hover:opacity-100"
              >
                <X className="h-3 w-3" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Calm Stitch Composer with @mention Popover & Sticky Chips */}
      <div
        className={`relative flex flex-col gap-1.5 rounded-2xl border p-2.5 ${
          isDark ? 'border-white/10 bg-black/25' : 'border-black/[0.08] bg-white/60'
        }`}
      >
        {mentionQuery !== null && (
          <CompanionMentionMenu
            items={mentionItems}
            activeIndex={Math.min(mentionIndex, Math.max(0, mentionItems.length - 1))}
            theme={theme}
            onHoverIndex={setMentionIndex}
            onSelect={selectMentionItem}
          />
        )}

        {(pinnedPartners.length > 0 || pinnedScope || pendingImage) && (
          <div className="flex flex-wrap items-center gap-1">
            {pinnedPartners.map((pid) => (
              <span
                key={pid}
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9.5px] font-semibold ${
                  isDark ? 'bg-primary/25 text-sky-200' : 'bg-primary/15 text-primary'
                }`}
              >
                @{pid}
                <button
                  type="button"
                  aria-label={`Remove @${pid} partner`}
                  onClick={() => setPinnedPartners((prev) => prev.filter((id) => id !== pid))}
                  className="rounded-full hover:opacity-70"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
            {pinnedScope && (
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 font-mono text-[9.5px] ${chipClass}`}>
                @{pinnedScope === 'selected' ? selectedNode?.componentName || 'selected' : pinnedScope}
                <button
                  type="button"
                  aria-label="Remove scope chip"
                  onClick={() => setPinnedScope(null)}
                  className="rounded-full hover:opacity-70"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            )}
            {pendingImage && (
              <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] ${chipClass}`}>
                <ImageIcon className="h-2.5 w-2.5" />
                <span className="max-w-[100px] truncate">{pendingImage.fileName || 'screenshot'}</span>
                <button
                  type="button"
                  aria-label="Remove pasted image"
                  onClick={() => setPendingImage(null)}
                  className="rounded-full hover:opacity-70"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            )}
          </div>
        )}

        <textarea
          ref={textareaRef}
          rows={2}
          value={draft}
          onChange={(e) => handleTextareaChange(e.target.value, e.target.selectionStart ?? e.target.value.length)}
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
          className="w-full resize-none bg-transparent text-[12px] leading-snug outline-none placeholder:opacity-45"
        />

        <div className="flex items-center justify-between">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={onOpenExport}
              aria-label="Open export options"
              title="Export & Issue ticket"
              className="flex h-7 w-7 items-center justify-center rounded-full opacity-60 transition-colors hover:bg-black/10 hover:opacity-100"
            >
              <Paperclip className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={toggleMentionButton}
              aria-label="Insert @mention partner"
              title="Choose partner (@)"
              className={`flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
                mentionQuery !== null
                  ? 'bg-primary/20 text-primary opacity-100'
                  : 'opacity-60 hover:bg-black/10 hover:opacity-100'
              }`}
            >
              <AtSign className="h-3.5 w-3.5" />
            </button>
          </div>
          <button
            type="button"
            onClick={() => void dispatchPrompt(draft)}
            disabled={(!draft.trim() && !pendingImage && pinnedPartners.length === 0) || generating}
            aria-label="Send design intent"
            className={`flex h-7 w-7 items-center justify-center rounded-full transition-all disabled:opacity-30 ${eyePillClass}`}
          >
            {generating ? <Loader2 className="h-3 w-3 animate-spin" /> : <Send className="h-3 w-3" />}
          </button>
        </div>
      </div>
    </div>
  );
};
