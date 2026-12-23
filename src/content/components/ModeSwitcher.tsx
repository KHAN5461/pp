import React from 'react';
import { Code2, Paintbrush } from 'lucide-react';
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
];

export const ModeSwitcher: React.FC<ModeSwitcherProps> = ({ mode, onChangeMode, compact = false }) => {
  return (
    <div
      role="tablist"
      aria-label="Studio workspace modes"
      className={
        compact
          ? 'grid w-full grid-cols-2 items-center gap-0.5 rounded-xl bg-surface-elevated p-0.5'
          : 'morph-surface morph-enter pointer-events-auto fixed top-3 inset-x-0 z-[2147483646] mx-auto hidden w-fit items-center gap-0.5 rounded-full border border-surface-border bg-surface/95 p-1 text-ink backdrop-blur-md sm:flex'
      }
    >
      {MODES.map(({ id, label, shortcut, Icon }) => {
        const active = mode === id || (id === 'design' && mode !== 'dev');
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={active}
            aria-label={label}
            onClick={() => onChangeMode(id)}
            title={shortcut ? `${label} Mode (${shortcut})` : `${label} Mode`}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2.5 py-1 text-[10.5px] font-medium whitespace-nowrap transition-colors ${
              active
                ? 'bg-surface-input text-ink shadow-sm ring-1 ring-surface-border'
                : 'text-ink-muted hover:bg-surface-hover/60 hover:text-ink'
            }`}
          >
            <Icon className={`h-3 w-3 shrink-0 ${active ? (id === 'dev' ? 'text-emerald-400' : 'text-figma-blue') : ''}`} />
            <span>{label}</span>
          </button>
        );
      })}
    </div>
  );
};
