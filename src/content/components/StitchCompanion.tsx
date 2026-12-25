import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  Check,
  Copy,
  CornerDownRight,
  Loader2,
  Minimize2,
  Paperclip,
  ScanSearch,
  Send,
  Sparkles,
  Undo2,
  X,
} from 'lucide-react';
import type { FiberNodeInfo } from '../../types/editor';
import type { MorphAiProvider } from '../../utils/settingsStore';

export interface CompanionIntentOutcome {
  appliedSummary?: string;
  tailwindClasses?: string[];
  reply: string;
  copyPrompt?: string;
  canUndo?: boolean;
}

interface CompanionTurn {
  id: string;
  prompt: string;
  reply: string;
  appliedSummary?: string;
  tailwindClasses?: string[];
  copyPrompt?: string;
  canUndo?: boolean;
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
  generatingVariants?: boolean;
  onSubmitIntent: (prompt: string) => CompanionIntentOutcome | void;
  onGenerateVariants?: (prompt: string) => void;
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
  aiProvider = 'local',
  generatingVariants = false,
  onSubmitIntent,
  onGenerateVariants,
  onUndoLast,
  onCopyPrompt,
  onQuickAction,
  onOpenExport,
  onClearSelection,
}) => {
  const [draft, setDraft] = useState('');
  const [turns, setTurns] = useState<CompanionTurn[]>([]);
  const [copiedTurnId, setCopiedTurnId] = useState<string | null>(null);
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

  const starterChips = useMemo(() => {
    const chips: Array<{ id: 'audit' | 'layout' | 'design-md'; label: string }> = [];
    if (selectedNode) {
      chips.push({
        id: 'layout',
        label: `Tighten <${selectedNode.componentName} /> spacing & layout`,
      });
    } else {
      chips.push({ id: 'layout', label: 'Tighten spacing & align layout' });
    }
    chips.push({ id: 'audit', label: 'Audit page contrast & hierarchy' });
    chips.push({ id: 'design-md', label: 'Extract design.md & tokens' });
    return chips.slice(0, 3);
  }, [selectedNode]);

  useEffect(() => {
    if (turns.length > 0) {
      threadEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [turns.length]);

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    const outcome = onSubmitIntent(text);
    const turn: CompanionTurn = {
      id: `turn_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      prompt: text,
      reply:
        outcome?.reply ??
        (selectedNode
          ? `Saved intent on <${selectedNode.componentName} />. Ready to tweak more or export.`
          : 'Select an element on the page to apply live previews or attach notes.'),
      appliedSummary: outcome?.appliedSummary,
      tailwindClasses: outcome?.tailwindClasses,
      copyPrompt: outcome?.copyPrompt,
      canUndo: outcome?.canUndo,
    };
    setTurns((prev) => [...prev.slice(-(MAX_COMPANION_TURNS - 1)), turn]);
    setDraft('');
  };

  const handleCopyTurn = (turn: CompanionTurn) => {
    const text =
      turn.copyPrompt ||
      (selectedNode ? `${turn.prompt}\nTarget: <${selectedNode.componentName} />` : turn.prompt);
    onCopyPrompt?.(text);
    setCopiedTurnId(turn.id);
    window.setTimeout(() => setCopiedTurnId((cur) => (cur === turn.id ? null : cur)), 1400);
  };

  const lastPromptText = draft.trim() || turns[turns.length - 1]?.prompt || '';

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
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
      className={`pointer-events-auto morph-enter morph-glass fixed bottom-[68px] left-3 flex w-[320px] max-w-[calc(100vw-24px)] flex-col gap-3 rounded-[24px] border p-4 sm:bottom-16 sm:left-4 ${surfaceClass}`}
    >
      {/* Top Partner Row */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className={`flex h-5 w-8 items-center justify-center gap-1.5 rounded-full ${eyePillClass}`}>
            <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
            <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
          </span>
          {turns.length > 0 && (
            <button
              type="button"
              onClick={() => setTurns([])}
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

      {/* Multi-turn Conversation Thread or Greeting */}
      {turns.length > 0 ? (
        <div className="max-h-[230px] space-y-2.5 overflow-y-auto pr-0.5">
          {turns.map((turn, idx) => {
            const isLatest = idx === turns.length - 1;
            const copied = copiedTurnId === turn.id;
            return (
              <div key={turn.id} className="space-y-1.5">
                <div className={`ml-auto w-fit max-w-[88%] rounded-2xl rounded-tr-md px-3 py-1.5 text-[11.5px] leading-snug ${chipClass}`}>
                  {turn.prompt}
                </div>
                <div className={`mr-auto max-w-[94%] space-y-1.5 rounded-2xl rounded-tl-md px-3 py-2 text-[11px] leading-relaxed ${replyClass}`}>
                  {turn.appliedSummary && (
                    <div className="space-y-1">
                      <div
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-semibold ${
                          isDark
                            ? 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/30'
                            : 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/25'
                        }`}
                      >
                        <Check className="h-2.5 w-2.5 shrink-0" />
                        <span>Live Preview Applied</span>
                      </div>
                      <p className="text-[10px] leading-snug opacity-75">{turn.appliedSummary}</p>
                    </div>
                  )}
                  <p className="opacity-85">{turn.reply}</p>
                  {turn.tailwindClasses && turn.tailwindClasses.length > 0 && (
                    <code
                      className={`block break-words rounded-md px-1.5 py-1 font-mono text-[9.5px] leading-snug ${
                        isDark ? 'bg-black/35 text-sky-300' : 'bg-black/[0.05] text-sky-700'
                      }`}
                    >
                      {turn.tailwindClasses.join(' ')}
                    </code>
                  )}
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
                    <button
                      type="button"
                      onClick={() => handleCopyTurn(turn)}
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[9.5px] font-medium transition ${chipClass}`}
                    >
                      {copied ? (
                        <Check className="h-2.5 w-2.5 text-emerald-500" />
                      ) : (
                        <Copy className="h-2.5 w-2.5" />
                      )}
                      <span>{copied ? 'Copied' : 'Copy Prompt'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
          <div ref={threadEndRef} />
        </div>
      ) : (
        <div className="space-y-3 py-1.5">
          <h3 className="text-center text-[15px] font-medium leading-snug tracking-tight opacity-75">
            Hi,
            <br />
            I&apos;m your design partner
            <br />
            here to help
          </h3>
          <div className="space-y-1.5">
            {starterChips.map((chip) => (
              <button
                key={chip.id}
                type="button"
                onClick={() => onQuickAction(chip.id)}
                className={`flex w-full items-center gap-2 rounded-full px-3 py-2 text-left text-[11px] font-medium transition-colors ${chipClass}`}
              >
                <CornerDownRight className="h-3 w-3 shrink-0 opacity-60" />
                <span className="truncate">{chip.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Attached Selection Pill + BYOK 3-Variant Trigger */}
      {selectedNode && (
        <div className="flex flex-wrap items-center gap-1.5">
          <div className={`flex min-w-0 flex-1 items-center justify-between gap-2 rounded-full px-2.5 py-1 text-[10.5px] font-medium ${chipClass}`}>
            <span className="inline-flex min-w-0 items-center gap-1.5">
              <ScanSearch className="h-3 w-3 shrink-0 text-primary" />
              <span className="truncate font-mono">&lt;{selectedNode.componentName} /&gt;</span>
            </span>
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
          {aiProvider !== 'local' && onGenerateVariants && (
            <button
              type="button"
              disabled={generatingVariants}
              onClick={() => onGenerateVariants(lastPromptText || 'refine spacing, surface, and hierarchy')}
              title={`Compare 3 live A/B/C variants via ${aiProvider}`}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10px] font-semibold transition disabled:opacity-50 ${
                isDark
                  ? 'bg-violet-500/20 text-violet-200 ring-1 ring-violet-400/35 hover:bg-violet-500/30'
                  : 'bg-violet-100 text-violet-800 ring-1 ring-violet-300 hover:bg-violet-200'
              }`}
            >
              {generatingVariants ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <Sparkles className="h-3 w-3" />
              )}
              <span>{generatingVariants ? 'Generating…' : 'Generate 3 Variants'}</span>
            </button>
          )}
        </div>
      )}

      {/* Calm Stitch Composer */}
      <div
        className={`flex flex-col gap-2 rounded-2xl border p-2.5 ${
          isDark ? 'border-white/10 bg-black/25' : 'border-black/[0.08] bg-white/60'
        }`}
      >
        <textarea
          rows={2}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          placeholder="Try “more padding, pill shape, glass card”…"
          className="w-full resize-none bg-transparent text-[12px] leading-snug outline-none placeholder:opacity-45"
        />
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={onOpenExport}
            aria-label="Open export options"
            title="Export & MCP context"
            className="flex h-7 w-7 items-center justify-center rounded-full opacity-60 transition-colors hover:bg-black/10 hover:opacity-100"
          >
            <Paperclip className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={!draft.trim()}
            aria-label="Send design intent"
            className={`flex h-7 w-7 items-center justify-center rounded-full transition-all disabled:opacity-30 ${eyePillClass}`}
          >
            <Send className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
