import React from 'react';
import { Check, Diamond, History, Trash2 } from 'lucide-react';
import type { EditSession } from '../../../../types/editor';
import { MorphEmptyState } from '../../ui/MorphEmptyState';

interface EditsQueueSectionProps {
  stackEdits: EditSession[];
  onToggleEditEnabled: (id: string) => void;
  onSelectEdit: (vreId: string) => void;
  onRemoveEdit: (id: string) => void;
  onClearAllEdits: () => void;
}

function buildEditChips(ed: EditSession): string[] {
  const chips: string[] = [];
  if (ed.deleted) chips.push('hidden');
  if (ed.duplicated) chips.push('duplicate');
  if (ed.textDelta) chips.push('text');
  for (const d of ed.styleDeltas.slice(0, 3)) {
    chips.push(d.tailwindSuggestion || d.property);
  }
  if (ed.styleDeltas.length > 3) {
    chips.push(`+${ed.styleDeltas.length - 3}`);
  }
  if (ed.motionSpec) chips.push('motion');
  if (ed.layoutReorder) chips.push('reorder');
  if (ed.structuralIntents && ed.structuralIntents.length > 0) {
    chips.push(...ed.structuralIntents.slice(0, 2).map((si) => si.type));
  }
  return chips;
}

export const EditsQueueSection: React.FC<EditsQueueSectionProps> = ({
  stackEdits,
  onToggleEditEnabled,
  onSelectEdit,
  onRemoveEdit,
  onClearAllEdits,
}) => {
  const enabledCount = stackEdits.filter((e) => e.enabled).length;
  const totalStyles = stackEdits.reduce((sum, e) => sum + (e.enabled ? e.styleDeltas.length : 0), 0);

  return (
    <div className="space-y-2.5 p-3">
      {stackEdits.length > 0 && (
        <div className="flex items-center justify-between gap-2 px-1">
          <div className="flex min-w-0 items-center gap-1.5 text-[10.5px] text-ink-subtle tabular-nums">
            <span className="font-semibold text-ink">Edits</span>
            <span className="rounded-full bg-surface-sc-high px-1.5 py-0.5 font-mono text-[9.5px] text-ink-muted">
              {enabledCount}/{stackEdits.length}
            </span>
            {totalStyles > 0 && (
              <span className="truncate font-mono text-[9.5px]">
                · {totalStyles} style{totalStyles === 1 ? '' : 's'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={onClearAllEdits}
            className="morph-press shrink-0 rounded-full px-2 py-0.5 text-[10.5px] font-medium text-figma-red/90 transition-colors hover:bg-figma-red/15 hover:text-figma-red"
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
        <div className="space-y-1.5">
          {stackEdits.map((ed, idx) => {
            const chips = buildEditChips(ed);
            return (
              <div
                key={ed.id}
                className={`group flex items-start gap-2.5 rounded-2xl p-2.5 ring-1 transition-all ${
                  ed.enabled
                    ? 'bg-surface-sc-low ring-outline-variant/65 hover:bg-surface-sc-high/80'
                    : 'bg-surface-sc-low/45 opacity-55 ring-outline-variant/35'
                }`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={ed.enabled}
                  aria-label={`Include ${ed.target.component_name} in export`}
                  onClick={() => onToggleEditEnabled(ed.id)}
                  className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition-colors ${
                    ed.enabled
                      ? 'border-primary bg-primary text-white'
                      : 'border-outline-variant bg-transparent text-transparent hover:border-ink-muted'
                  }`}
                >
                  <Check className="h-2.5 w-2.5" strokeWidth={2.75} />
                </button>

                <button
                  type="button"
                  onClick={() => onSelectEdit(ed.vreId)}
                  className="min-w-0 flex-1 text-left focus-visible:outline-none"
                >
                  <div className="flex items-center gap-1.5">
                    <Diamond
                      className="h-2.5 w-2.5 shrink-0 fill-figma-violet text-figma-violet"
                      strokeWidth={1.75}
                    />
                    <span className="truncate font-mono text-[11px] font-semibold text-ink group-hover:text-figma-violet">
                      {ed.target.component_name}
                    </span>
                    {idx === 0 && (
                      <span className="shrink-0 rounded-full bg-primary-container/60 px-1.5 py-0.5 font-mono text-[9px] font-semibold leading-none text-on-primary-container">
                        Latest
                      </span>
                    )}
                  </div>

                  {chips.length > 0 && (
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {chips.map((chip, cIdx) => (
                        <span
                          key={`${ed.id}-c-${cIdx}`}
                          className="rounded-full bg-surface-sc-high px-1.5 py-0.5 font-mono text-[9.5px] leading-none text-ink-muted"
                        >
                          {chip}
                        </span>
                      ))}
                    </div>
                  )}

                  {ed.userIntentNote && (
                    <p className="mt-1.5 line-clamp-1 text-[10.5px] italic text-ink-subtle">
                      &ldquo;{ed.userIntentNote}&rdquo;
                    </p>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => onRemoveEdit(ed.id)}
                  title="Remove this edit"
                  aria-label={`Remove ${ed.target.component_name} edit`}
                  className="morph-press flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-subtle opacity-60 transition-colors hover:bg-figma-red/15 hover:text-figma-red hover:opacity-100 group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
