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
  shortcut?: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'design', label: 'Design', shortcut: 'V', Icon: Paintbrush },
  { id: 'dev', label: 'Dev', shortcut: '⇧D', Icon: Code2 },
  { id: 'annotate', label: 'Annotate', shortcut: 'C', Icon: MessageSquarePlus },
  { id: 'motion', label: 'Motion', shortcut: 'M', Icon: Sparkles },
  { id: 'ai', label: 'AI Layout', Icon: Wand2 },
];

export const ModeSwitcher: React.FC<ModeSwitcherProps> = ({ mode, onChangeMode, compact = false }) => {
  return (
    <div
      className={
        compact
          ? 'flex items-center gap-0.5 rounded-lg bg-surface-input p-0.5'
          : 'morph-surface morph-enter pointer-events-auto fixed top-3 inset-x-0 z-[2147483646] mx-auto hidden w-fit items-center gap-0.5 rounded-2xl border border-surface-border bg-surface/95 p-1 text-ink backdrop-blur-md sm:flex'
      }
    >
      {MODES.map(({ id, label, shortcut, Icon }) => {
        const active = mode === id;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onChangeMode(id)}
            title={shortcut ? `${label} Mode (${shortcut})` : `${label} Mode`}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1 text-[11px] font-medium transition-colors ${
              active
                ? id === 'dev'
                  ? 'bg-emerald-600 text-white'
                  : id === 'annotate'
                  ? 'bg-amber-500 text-white'
                  : id === 'motion' || id === 'ai'
                  ? 'bg-figma-violet text-white'
                  : 'bg-figma-blue text-white'
                : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" />
            {!compact && <span>{label}</span>}
          </button>
        );
      })}
    </div>
  );
};
