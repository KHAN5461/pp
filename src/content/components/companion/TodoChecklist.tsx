import React from 'react';
import { RotateCcw } from 'lucide-react';

export type TodoItemStatus = 'pending' | 'running' | 'done' | 'rolled-back';

export interface TodoChecklistItem {
  id: string;
  title: string;
  detail?: string;
  status: TodoItemStatus;
}

interface TodoChecklistProps {
  items: TodoChecklistItem[];
}

const StatusGlyph: React.FC<{ status: TodoItemStatus }> = ({ status }) => {
  if (status === 'done') {
    return (
      <span
        aria-label="Verified"
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#10B981]/15 text-[var(--morph-emerald-fg)]"
      >
        <svg viewBox="0 0 16 16" className="h-3 w-3" fill="none" aria-hidden="true">
          <path
            d="M3.5 8.5L6.5 11.5L12.5 5"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="morph-check-draw"
          />
        </svg>
      </span>
    );
  }
  if (status === 'running') {
    return (
      <span
        aria-label="Checking"
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#2563EB]/15"
      >
        <span className="morph-preview-dot h-2 w-2 rounded-full bg-[#2563EB]" />
      </span>
    );
  }
  if (status === 'rolled-back') {
    return (
      <span
        aria-label="Rolled back"
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-[var(--morph-warning-fg)]"
      >
        <RotateCcw className="h-2.5 w-2.5" strokeWidth={2} />
      </span>
    );
  }
  return (
    <span aria-label="Pending" className="inline-flex h-4 w-4 shrink-0 items-center justify-center">
      <span className="h-2.5 w-2.5 rounded-full border border-ink-subtle/60" />
    </span>
  );
};

/**
 * Calm, read-only Post-HMR Verification checklist ([✓] Contrast, [✓] Tap targets).
 * All interactive review fixes live inside ApprovalDeck.
 */
export const TodoChecklist: React.FC<TodoChecklistProps> = ({ items }) => {
  if (items.length === 0) return null;

  return (
    <ul
      className="divide-y overflow-hidden rounded-[14px] bg-surface-sc-high"
      style={{ border: '1px solid var(--morph-hairline)' }}
    >
      {items.map((item) => (
        <li
          key={item.id}
          style={{ borderColor: 'var(--morph-hairline)' }}
          className="flex items-center gap-2 px-3 py-2 text-[12px]"
        >
          <StatusGlyph status={item.status} />
          <div className="min-w-0 flex-1">
            <span className="block truncate font-medium leading-snug text-ink">{item.title}</span>
            {item.detail && (
              <span className="block truncate text-[11px] leading-snug text-ink-subtle">
                {item.detail}
              </span>
            )}
          </div>
        </li>
      ))}
    </ul>
  );
};
