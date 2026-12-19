import React from 'react';
import { Code2, MessageSquarePlus, Paintbrush, Sparkles, Wand2 } from 'lucide-react';
import type { StudioMode } from '../../types/editor';

interface ModeSwitcherProps {
  mode: StudioMode;
  onChangeMode: (mode: StudioMode) => void;
  compact?: boolean;
}

const MODES: Array<{
  id: StudioMode;
  label: string;
  shortLabel: string;
  shortcut?: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'design', label: 'Design', shortLabel: 'Design', shortcut: 'V', Icon: Paintbrush },
  { id: 'dev', label: 'Dev', shortLabel: 'Dev', shortcut: '⇧D', Icon: Code2 },
  { id: 'annotate', label: 'Annotate', shortLabel: 'Pin', shortcut: 'C', Icon: MessageSquarePlus },
  { id: 'motion', label: 'Motion', shortLabel: 'Motion', shortcut: 'M', Icon: Sparkles },
  { id: 'ai', label: 'AI Layout', shortLabel: 'AI', Icon: Wand2 },
];

export const ModeSwitcher: React.FC<ModeSwitcherProps> = ({ mode, onChangeMode, compact = false }) => {
  return (
    <div
      role="tablist"
      aria-label="Studio workspace modes"
      className={
        compact
          ? 'grid w-full grid-cols-5 items-center gap-0.5 rounded-lg bg-surface-elevated p-0.5'
          : 'morph-surface morph-enter pointer-events-auto fixed top-3 inset-x-0 z-[2147483646] mx-auto hidden w-fit items-center gap-0.5 rounded-xl border border-surface-border bg-surface/95 p-1 text-ink backdrop-blur-md sm:flex'
      }
    >
      {MODES.map(({ id, label, shortLabel, shortcut, Icon }) => {
        const active = mode === id;
        const activeAccent =
          id === 'dev'
            ? 'text-emerald-400'
            : id === 'annotate'
            ? 'text-amber-400'
            : id === 'motion' || id === 'ai'
            ? 'text-figma-violet'
            : 'text-figma-blue';

        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={label}
            onClick={() => onChangeMode(id)}
            title={shortcut ? `${label} Mode (${shortcut})` : `${label} Mode`}
            className={`flex items-center justify-center gap-1 rounded-md px-2 py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
              active
                ? 'bg-surface-input text-ink shadow-sm ring-1 ring-surface-border'
                : 'text-ink-muted hover:bg-surface-hover/60 hover:text-ink'
            }`}
          >
            <Icon className={`h-3 w-3 shrink-0 ${active ? activeAccent : ''}`} />
            <span className={compact ? 'hidden sm:inline text-[10px]' : 'text-[11px]'}>
              {compact ? shortLabel : label}
            </span>
          </button>
        );
      })}
    </div>
  );
};
