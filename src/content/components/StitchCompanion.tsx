import React, { useState } from 'react';
import {
  CornerDownRight,
  Minimize2,
  Paperclip,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import type { FiberNodeInfo } from '../../types/editor';

interface StitchCompanionProps {
  selectedNode: FiberNodeInfo | null;
  activeEditCount: number;
  theme: 'dark' | 'light';
  onSubmitIntent: (prompt: string) => void;
  onQuickAction: (kind: 'audit' | 'layout' | 'design-md') => void;
  onOpenExport: () => void;
  onClearSelection?: () => void;
}

const PARTNER_CHIPS: Array<{
  id: 'audit' | 'layout' | 'design-md';
  label: string;
}> = [
  { id: 'audit', label: 'Audit this page & fix contrast' },
  { id: 'layout', label: 'Tighten spacing & align layout' },
  { id: 'design-md', label: 'Extract design.md & tokens' },
];

export const StitchCompanion: React.FC<StitchCompanionProps> = ({
  selectedNode,
  activeEditCount,
  theme,
  onSubmitIntent,
  onQuickAction,
  onOpenExport,
  onClearSelection,
}) => {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [lastPrompt, setLastPrompt] = useState<string | null>(null);

  const isDark = theme === 'dark';
  const surfaceClass = isDark
    ? 'border-white/10 bg-[#1e1e22]/95 text-zinc-100 shadow-[0_12px_40px_rgba(0,0,0,0.45)]'
    : 'border-black/[0.08] bg-[#ececef]/95 text-[#18181b] shadow-[0_12px_36px_rgba(0,0,0,0.12)]';
  const pillClass = isDark
    ? 'border-white/10 bg-[#27272c]/95 text-zinc-100 shadow-lg hover:bg-[#303036]'
    : 'border-black/[0.08] bg-[#ececef]/95 text-[#18181b] shadow-[0_4px_18px_rgba(0,0,0,0.08)] hover:bg-[#e3e3e7]';
  const chipClass = isDark
    ? 'bg-white/[0.06] text-zinc-200 hover:bg-white/[0.11]'
    : 'bg-black/[0.06] text-zinc-800 hover:bg-black/[0.1]';
  const eyePillClass = isDark
    ? 'bg-zinc-100 text-zinc-900'
    : 'bg-[#18181b] text-white';
  const dotClass = isDark ? 'bg-zinc-900' : 'bg-white';

  const submit = () => {
    const text = draft.trim();
    if (!text) return;
    setLastPrompt(text);
    onSubmitIntent(text);
    setDraft('');
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Open Morph design partner"
        title="Open Morph Design Partner"
        className={`pointer-events-auto fixed left-4 top-16 z-[2147483645] flex h-11 w-11 items-center justify-center rounded-2xl border backdrop-blur-md transition-all hover:scale-[1.03] active:scale-[0.98] ${pillClass}`}
      >
        <span className={`flex h-5 w-8 items-center justify-center gap-1.5 rounded-full ${eyePillClass}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
          <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
        </span>
      </button>
    );
  }

  return (
    <div
      className={`pointer-events-auto morph-enter fixed left-[72px] top-16 z-[2147483646] flex w-[304px] max-w-[calc(100vw-88px)] flex-col gap-3 rounded-[24px] border p-4 backdrop-blur-xl ${surfaceClass}`}
    >
      {/* Top Partner Row */}
      <div className="flex items-center justify-between">
        <span className={`flex h-5 w-8 items-center justify-center gap-1.5 rounded-full ${eyePillClass}`}>
          <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
          <span className={`h-1.5 w-1.5 rounded-full ${dotClass}`} />
        </span>
        <div className="flex items-center gap-1.5">
          {activeEditCount > 0 && (
            <button
              type="button"
              onClick={onOpenExport}
              className="rounded-full bg-[#2563eb] px-2.5 py-0.5 text-[10px] font-semibold text-white hover:bg-[#1d4ed8]"
            >
              Export · {activeEditCount}
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Minimize design partner"
            title="Minimize"
            className="flex h-7 w-7 items-center justify-center rounded-full text-current/60 transition-colors hover:bg-black/10 hover:text-current"
          >
            <Minimize2 className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Greeting & Last Prompt */}
      {lastPrompt ? (
        <div className="space-y-2 py-1">
          <div className={`ml-auto max-w-[88%] rounded-2xl px-3 py-2 text-[12px] leading-snug ${chipClass}`}>
            {lastPrompt}
          </div>
          <p className="text-[11.5px] leading-relaxed opacity-75">
            {selectedNode
              ? `Saved intent on <${selectedNode.componentName} />. Ready to tweak more or export to your agent.`
              : 'Select any element on the page to attach this instruction, or run a quick scan below.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3 py-2">
          <h3 className="text-center text-[15px] font-medium leading-snug tracking-tight opacity-75">
            Hi,
            <br />
            I&apos;m your design partner
            <br />
            here to help
          </h3>
          <div className="space-y-1.5">
            {PARTNER_CHIPS.map((chip) => (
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

      {/* Attached Selection Pill */}
      {selectedNode && (
        <div className={`flex items-center justify-between gap-2 rounded-full px-2.5 py-1 text-[10.5px] font-medium ${chipClass}`}>
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Sparkles className="h-3 w-3 shrink-0 text-[#2563eb]" />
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
          placeholder="What would you like to change or create?"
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
