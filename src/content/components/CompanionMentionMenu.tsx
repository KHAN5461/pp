import React from 'react';
import {
  Accessibility,
  Contrast,
  FileText,
  Layers,
  MessageSquareQuote,
  Palette,
  ScanSearch,
  Sparkles,
  SwatchBook,
  Ticket,
  Type,
} from 'lucide-react';
import type {
  CompanionPartnerId,
  MentionMenuItem,
} from '../../utils/companionMentions';

interface CompanionMentionMenuProps {
  items: MentionMenuItem[];
  activeIndex: number;
  theme: 'dark' | 'light';
  onHoverIndex: (idx: number) => void;
  onSelect: (item: MentionMenuItem) => void;
}

function partnerIcon(id: CompanionPartnerId) {
  switch (id) {
    case 'style':
      return Sparkles;
    case 'critic':
      return MessageSquareQuote;
    case 'copy':
      return Type;
    case 'a11y':
      return Accessibility;
    case 'diff':
      return Contrast;
    case 'brand':
      return SwatchBook;
    case 'issue':
      return Ticket;
  }
}

export const CompanionMentionMenu: React.FC<CompanionMentionMenuProps> = ({
  items,
  activeIndex,
  theme,
  onHoverIndex,
  onSelect,
}) => {
  if (items.length === 0) return null;
  const isDark = theme === 'dark';

  const partnerItems = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.kind === 'partner');
  const scopeItems = items
    .map((item, idx) => ({ item, idx }))
    .filter(({ item }) => item.kind === 'scope');

  const panelClass = isDark
    ? 'border-white/[0.14] bg-[#16181f]/95 text-zinc-100 shadow-[0_14px_38px_rgba(0,0,0,0.58)]'
    : 'border-black/[0.12] bg-white/95 text-zinc-900 shadow-[0_14px_32px_rgba(15,23,42,0.16)]';

  const rowActive = isDark ? 'bg-white/[0.12] text-white' : 'bg-black/[0.08] text-zinc-950';
  const rowIdle = isDark ? 'text-zinc-200 hover:bg-white/[0.07]' : 'text-zinc-800 hover:bg-black/[0.05]';
  const sectionLabel = isDark ? 'text-zinc-400' : 'text-zinc-500';

  return (
    <div
      role="listbox"
      aria-label="Design partner mentions"
      className={`absolute bottom-full left-0 right-0 z-20 mb-2 max-h-[380px] overflow-y-auto rounded-2xl border p-1.5 backdrop-blur-xl ${panelClass}`}
    >
      {partnerItems.length > 0 && (
        <div className="space-y-0.5">
          <div className={`px-2 py-0.5 text-[9.5px] font-semibold uppercase tracking-wider ${sectionLabel}`}>
            Partners
          </div>
          {partnerItems.map(({ item, idx }) => {
            if (item.kind !== 'partner') return null;
            const Icon = partnerIcon(item.def.id);
            const active = idx === activeIndex;
            return (
              <button
                key={item.def.id}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => onHoverIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(item);
                }}
                className={`flex w-full items-start gap-2 rounded-xl px-2 py-1 text-left transition-colors ${
                  active ? rowActive : rowIdle
                }`}
              >
                <Icon className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <span className="font-mono text-[11px] font-semibold">{item.def.handle}</span>
                    <span className="text-[10px] opacity-60">{item.def.label}</span>
                  </span>
                  <span className="block truncate text-[10px] opacity-65">
                    {item.def.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}

      {scopeItems.length > 0 && (
        <div className={`space-y-0.5 ${partnerItems.length > 0 ? 'mt-1.5 border-t border-white/10 pt-1.5' : ''}`}>
          <div className={`px-2 py-1 text-[9.5px] font-semibold uppercase tracking-wider ${sectionLabel}`}>
            Scope
          </div>
          {scopeItems.map(({ item, idx }) => {
            if (item.kind !== 'scope') return null;
            const active = idx === activeIndex;
            const Icon =
              item.def.id === 'selected'
                ? ScanSearch
                : item.def.id === 'parent'
                  ? Layers
                  : item.def.id === 'page'
                    ? FileText
                    : Palette;
            return (
              <button
                key={item.def.id}
                type="button"
                role="option"
                aria-selected={active}
                onMouseEnter={() => onHoverIndex(idx)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  onSelect(item);
                }}
                className={`flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left transition-colors ${
                  active ? rowActive : rowIdle
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0 opacity-75" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-mono text-[10.5px] font-semibold">
                    {item.def.handle}
                  </span>
                  <span className="block truncate text-[9.5px] opacity-60">
                    {item.def.description}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
