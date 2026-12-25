import React from 'react';
import { Diamond, History, Trash2 } from 'lucide-react';
import type { EditSession } from '../../../../types/editor';
import { MorphEmptyState } from '../../ui/MorphEmptyState';

interface EditsQueueSectionProps {
  stackEdits: EditSession[];
  onToggleEditEnabled: (id: string) => void;
  onSelectEdit: (vreId: string) => void;
  onRemoveEdit: (id: string) => void;
  onClearAllEdits: () => void;
}

export const EditsQueueSection: React.FC<EditsQueueSectionProps> = ({
  stackEdits,
  onToggleEditEnabled,
  onSelectEdit,
  onRemoveEdit,
  onClearAllEdits,
}) => (
  <div className="space-y-2 p-3">
    {stackEdits.length > 0 && (
      <div className="flex items-center justify-between px-1 text-[11px] text-ink-subtle">
        <span>Edit Stack (Latest First)</span>
        <button
          type="button"
          onClick={onClearAllEdits}
          className="morph-press rounded-full px-2 py-0.5 text-[11px] font-medium text-figma-red hover:bg-figma-red/15"
        >
          Clear All
        </button>
      </div>
    )}
    {stackEdits.length === 0 ? (
      <MorphEmptyState
        compact
        icon={History}
        title="No edits recorded yet"
        description="Tweak styles, copy, or layout on any element to build your exportable diff queue."
      />
    ) : (
      stackEdits.map((ed, idx) => (
        <div
          key={ed.id}
          className="morph-card-tonal flex items-start justify-between gap-2 p-2.5 transition-colors hover:bg-surface-sc-high"
        >
          <div className="flex min-w-0 items-start gap-2">
            <input
              type="checkbox"
              checked={ed.enabled}
              onChange={() => onToggleEditEnabled(ed.id)}
              aria-label={`Toggle ${ed.target.component_name}`}
              className="mt-0.5 accent-primary"
            />
            <button
              type="button"
              onClick={() => onSelectEdit(ed.vreId)}
              className="min-w-0 text-left focus-visible:outline-none focus-visible:underline"
            >
              <div className="flex items-center gap-1.5 truncate font-mono text-[11px] font-semibold text-figma-violet">
                <Diamond className="h-3 w-3 shrink-0 fill-current" strokeWidth={1.75} />
                <span className="truncate">{ed.target.component_name}</span>
                {idx === 0 && (
                  <span className="morph-pill-active rounded-full px-1.5 py-0.5 text-[10px] leading-none font-bold">
                    TOP
                  </span>
                )}
              </div>
              <div className="truncate text-[11px] text-ink-muted">
                {ed.deleted ? 'Deleted · ' : ''}
                {ed.textDelta ? 'Text · ' : ''}
                {ed.styleDeltas.length} style{ed.styleDeltas.length === 1 ? '' : 's'}
                {ed.motionSpec ? ' · Motion' : ''}
                {ed.layoutReorder ? ' · Reorder' : ''}
              </div>
              {ed.userIntentNote && (
                <div className="mt-0.5 line-clamp-1 text-[11px] italic text-ink-subtle">
                  &ldquo;{ed.userIntentNote}&rdquo;
                </div>
              )}
            </button>
          </div>
          <button
            type="button"
            onClick={() => onRemoveEdit(ed.id)}
            title="Delete this edit"
            className="morph-press flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-subtle hover:bg-figma-red/15 hover:text-figma-red"
          >
            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      ))
    )}
  </div>
);
