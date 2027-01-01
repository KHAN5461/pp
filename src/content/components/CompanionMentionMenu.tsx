import React from 'react';
import { ScanEye, SplitSquareHorizontal } from 'lucide-react';
import type { CompanionCommandDef, CompanionCommandId } from '../../utils/companionMentions';

interface CompanionMentionMenuProps {
  items: CompanionCommandDef[];
  activeIndex: number;
  theme: 'dark' | 'light';
  onHoverIndex: (idx: number) => void;
  onSelect: (item: CompanionCommandDef) => void;
}

function commandIcon(id: CompanionCommandId) {
  switch (id) {
    case 'review':
      return ScanEye;
    case 'diff':
      return SplitSquareHorizontal;
  }
}

export const CompanionMentionMenu: React.FC<CompanionMentionMenuProps> = ({
  items,
  activeIndex,
  onHoverIndex,
  onSelect,
}) => {
  if (items.length === 0) return null;

  return (
    <div
      role="listbox"
      aria-label="Companion commands"
      className="absolute bottom-full left-0 right-0 z-20 mb-2 space-y-0.5 overflow-hidden rounded-[20px] border border-[var(--morph-hairline)] bg-surface-sc p-1.5 text-ink shadow-2xl"
    >
      {items.map((item, idx) => {
        const Icon = commandIcon(item.id);
        const active = idx === activeIndex;
        return (
          <button
            key={item.id}
            type="button"
            role="option"
            aria-selected={active}
            onMouseEnter={() => onHoverIndex(idx)}
            onMouseDown={(e) => {
              e.preventDefault();
              onSelect(item);
            }}
            className={`morph-press flex h-10 w-full items-center gap-2.5 rounded-2xl px-2 text-left ${
              active
                ? 'bg-surface-sc-high text-ink'
                : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
            }`}
          >
            <span
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition-colors morph-ease ${
                active
                  ? 'morph-pill-active'
                  : 'bg-surface-sc-highest text-[var(--morph-primary-fg)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
            </span>
            <span className="shrink-0 font-mono text-[11px] font-semibold text-ink">
              {item.handle}
            </span>
            <span className="min-w-0 flex-1 truncate text-[11px] text-ink-muted">
              {item.label}
            </span>
          </button>
        );
      })}
    </div>
  );
};
