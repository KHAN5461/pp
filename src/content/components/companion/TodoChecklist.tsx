import React from 'react';
import { Eye, RotateCcw, X } from 'lucide-react';

export type TodoItemStatus = 'pending' | 'running' | 'done' | 'rolled-back';

export interface TodoChecklistItem {
  id: string;
  title: string;
  detail?: string;
  status: TodoItemStatus;
  canPreview?: boolean;
  previewing?: boolean;
  onSelectTitle?: () => void;
  onPreview?: () => void;
  onApply?: () => void;
  onDismiss?: () => void;
}

interface TodoChecklistProps {
  items: TodoChecklistItem[];
  footerAction?: React.ReactNode;
}

const StatusGlyph: React.FC<{ status: TodoItemStatus }> = ({ status }) => {
  if (status === 'done') {
    return (
      <span
        aria-label="Done"
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[#10B981]/15 text-[#10B981]"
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
        aria-label="Running"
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
        className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500/15 text-amber-500"
      >
        <RotateCcw className="h-2.5 w-2.5" strokeWidth={2} />
      </span>
    );
  }
  return (
    <span
      aria-label="Pending"
      className="inline-flex h-4 w-4 shrink-0 items-center justify-center"
    >
      <span className="h-2.5 w-2.5 rounded-full border border-ink-subtle/60" />
    </span>
  );
};

/**
 * Compact checklist inspired by @beui/todo-list with smooth SVG checkmark morphing
 * for live multi-step fixes and Post-HMR verification items.
 */
export const TodoChecklist: React.FC<TodoChecklistProps> = ({ items, footerAction }) => {
  if (items.length === 0) return null;

  return (
    <div className="space-y-1.5">
      <div
        className="divide-y overflow-hidden rounded-[16px] bg-surface-sc-high"
        style={{ border: '1px solid var(--morph-hairline)' }}
      >
        {items.map((item) => (
          <div
            key={item.id}
            style={{ borderColor: 'var(--morph-hairline)' }}
            className="group px-3 py-2 transition-colors duration-[120ms] hover:bg-surface-sc-highest"
          >
            <div className="flex items-start gap-2">
              <div className="mt-0.5">
                <StatusGlyph status={item.status} />
              </div>

              <div className="min-w-0 flex-1">
                {item.onSelectTitle ? (
                  <button
                    type="button"
                    onClick={item.onSelectTitle}
                    className="block w-full text-left"
                  >
                    <span className="block truncate text-[12px] font-medium leading-snug text-ink">
                      {item.title}
                    </span>
                    {item.detail && (
                      <span className="mt-0.5 block truncate text-[11px] leading-snug text-ink-muted">
                        {item.detail}
                      </span>
                    )}
                  </button>
                ) : (
                  <>
                    <span className="block truncate text-[12px] font-medium leading-snug text-ink">
                      {item.title}
                    </span>
                    {item.detail && (
                      <span className="mt-0.5 block truncate text-[11px] leading-snug text-ink-muted">
                        {item.detail}
                      </span>
                    )}
                  </>
                )}
              </div>

              {item.onDismiss && (
                <button
                  type="button"
                  aria-label="Dismiss item"
                  onClick={item.onDismiss}
                  className="morph-press flex h-7 w-7 min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-[12px] text-ink-subtle opacity-0 transition-opacity hover:bg-surface-sc hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                </button>
              )}
            </div>

            {item.canPreview && (item.onPreview || item.onApply) && (
              <div className="mt-1.5 flex items-center gap-1.5 pl-6">
                {item.onPreview && (
                  <button
                    type="button"
                    onClick={item.onPreview}
                    className={`morph-press inline-flex h-6 items-center gap-1 rounded-[8px] px-2 text-[11px] font-medium ${
                      item.previewing
                        ? 'bg-[#2563EB]/15 text-[#2563EB]'
                        : 'bg-surface-sc text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Eye className="h-3 w-3" strokeWidth={1.5} />
                    <span>{item.previewing ? 'Previewing' : 'Preview'}</span>
                  </button>
                )}
                {item.onApply && (
                  <button
                    type="button"
                    disabled={item.status === 'done'}
                    onClick={item.onApply}
                    className={`morph-press inline-flex h-6 items-center gap-1 rounded-[8px] px-2 text-[11px] font-medium disabled:opacity-65 ${
                      item.status === 'done'
                        ? 'bg-[#10B981]/15 text-[#10B981]'
                        : 'bg-[#2563EB] text-white hover:opacity-90'
                    }`}
                  >
                    <span>{item.status === 'done' ? 'Applied' : 'Apply'}</span>
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </div>
      {footerAction}
    </div>
  );
};
