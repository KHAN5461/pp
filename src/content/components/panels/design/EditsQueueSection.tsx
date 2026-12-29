import React, { useMemo, useState } from 'react';
import {
  Check,
  Code2,
  Diamond,
  Eye,
  EyeOff,
  History,
  LocateFixed,
  MessageSquare,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { AcceptedCodePlan, EditSession, ElementComment } from '../../../../types/editor';
import type { HmrVerifyStatus } from '../../../../state/SessionStore';
import { MorphEmptyState } from '../../ui/MorphEmptyState';

export type ChangesFilter = 'all' | 'live' | 'plans' | 'notes';

interface EditsQueueSectionProps {
  stackEdits: EditSession[];
  acceptedCodePlans?: AcceptedCodePlan[];
  hmrStatuses?: Record<string, HmrVerifyStatus>;
  onToggleEditEnabled: (id: string) => void;
  onSelectEdit: (vreId: string) => void;
  onRemoveEdit: (id: string) => void;
  onRemoveCodePlan?: (id: string) => void;
  onRemoveComment?: (vreId: string, commentId: string) => void;
  onClearAllEdits: () => void;
}

type TimelineItem =
  | {
      kind: 'live';
      id: string;
      vreId: string;
      timestamp: number;
      edit: EditSession;
      chips: string[];
      searchText: string;
      status: HmrVerifyStatus;
    }
  | {
      kind: 'plan';
      id: string;
      timestamp: number;
      plan: AcceptedCodePlan;
      searchText: string;
      status: HmrVerifyStatus;
    }
  | {
      kind: 'note';
      id: string;
      vreId: string;
      timestamp: number;
      edit: EditSession;
      comment: ElementComment;
      pinFallback: number;
      searchText: string;
      status: HmrVerifyStatus;
    };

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

const STATUS_BADGE_STYLES: Record<HmrVerifyStatus, { label: string; className: string }> = {
  staged: {
    label: 'Staged',
    className: 'bg-surface-sc-high text-ink-muted',
  },
  sent: {
    label: 'Sent',
    className: 'bg-[#2563EB]/15 text-[#2563EB]',
  },
  verified: {
    label: 'Verified',
    className: 'bg-[#10B981]/15 text-[#10B981]',
  },
};

export const EditsQueueSection: React.FC<EditsQueueSectionProps> = ({
  stackEdits,
  acceptedCodePlans = [],
  hmrStatuses = {},
  onToggleEditEnabled,
  onSelectEdit,
  onRemoveEdit,
  onRemoveCodePlan,
  onRemoveComment,
  onClearAllEdits,
}) => {
  const [filter, setFilter] = useState<ChangesFilter>('all');
  const [query, setQuery] = useState('');

  const allItems = useMemo<TimelineItem[]>(() => {
    const items: TimelineItem[] = [];

    for (const ed of stackEdits) {
      const chips = buildEditChips(ed);
      const hasLiveContent =
        chips.length > 0 ||
        Boolean(ed.userIntentNote) ||
        Object.keys(ed.overrides || {}).length > 0;
      if (hasLiveContent || (ed.comments?.length ?? 0) === 0) {
        items.push({
          kind: 'live',
          id: ed.id,
          vreId: ed.vreId,
          timestamp: ed.updatedAt || 0,
          edit: ed,
          chips,
          searchText: [
            ed.target.component_name,
            ed.target.source_file ?? '',
            ed.userIntentNote ?? '',
            ...chips,
          ]
            .join(' ')
            .toLowerCase(),
          status: hmrStatuses[ed.id] ?? 'staged',
        });
      }

      const comments = ed.comments ?? [];
      comments.forEach((c, cIdx) => {
        items.push({
          kind: 'note',
          id: c.id,
          vreId: ed.vreId,
          timestamp: c.createdAt || ed.updatedAt || 0,
          edit: ed,
          comment: c,
          pinFallback: cIdx + 1,
          searchText: [
            ed.target.component_name,
            c.text,
            c.category ?? '',
            ed.target.source_file ?? '',
          ]
            .join(' ')
            .toLowerCase(),
          status: hmrStatuses[c.id] ?? 'staged',
        });
      });
    }

    for (const plan of acceptedCodePlans) {
      items.push({
        kind: 'plan',
        id: plan.id,
        timestamp: plan.acceptedAt || 0,
        plan,
        searchText: [
          plan.title,
          plan.sectionLabel,
          plan.lawBadge,
          ...plan.targetFiles,
          plan.beforeStructure,
          plan.afterStructure,
        ]
          .join(' ')
          .toLowerCase(),
        status: hmrStatuses[plan.id] ?? 'staged',
      });
    }

    return items.sort((a, b) => b.timestamp - a.timestamp);
  }, [acceptedCodePlans, hmrStatuses, stackEdits]);

  const counts = useMemo(() => {
    let live = 0;
    let plans = 0;
    let notes = 0;
    for (const item of allItems) {
      if (item.kind === 'live') live += 1;
      else if (item.kind === 'plan') plans += 1;
      else notes += 1;
    }
    return { all: allItems.length, live, plans, notes };
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems.filter((item) => {
      if (filter !== 'all' && item.kind !== filter) return false;
      if (q && !item.searchText.includes(q)) return false;
      return true;
    });
  }, [allItems, filter, query]);

  const filterOptions: Array<{ id: ChangesFilter; label: string; count: number }> = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'live', label: 'Live', count: counts.live },
    { id: 'plans', label: 'Plans', count: counts.plans },
    { id: 'notes', label: 'Notes', count: counts.notes },
  ];

  return (
    <div className="space-y-2.5">
      {allItems.length > 0 && (
        <div className="space-y-2 px-0.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5 text-[11px] text-ink-muted tabular-nums">
              <span className="font-semibold text-ink">Timeline</span>
              <span className="rounded-[8px] bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                {counts.all}
              </span>
            </div>
            {stackEdits.length > 0 && (
              <button
                type="button"
                onClick={onClearAllEdits}
                className="morph-press shrink-0 rounded-[8px] px-2 py-0.5 text-[11px] font-medium text-figma-red/90 transition-colors hover:bg-figma-red/15 hover:text-figma-red"
              >
                Clear Edits
              </button>
            )}
          </div>

          {/* Search input */}
          <div className="relative flex items-center">
            <Search
              className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-ink-subtle"
              strokeWidth={1.75}
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Filter components, plans, notes..."
              aria-label="Filter changes timeline"
              className="h-8 w-full rounded-[12px] bg-surface-input pl-8 pr-7 text-[12px] text-ink outline-none ring-1 ring-outline-variant/60 placeholder:text-ink-subtle focus:ring-[#2563EB]"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery('')}
                aria-label="Clear search"
                className="morph-press absolute right-1.5 flex h-6 w-6 items-center justify-center rounded-full text-ink-subtle hover:bg-surface-sc-high hover:text-ink"
              >
                <X className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            )}
          </div>

          {/* Compact filter pills: All | Live | Plans | Notes */}
          <div
            role="group"
            aria-label="Filter timeline items"
            className="grid grid-cols-4 gap-1 rounded-[12px] bg-surface-sc-low p-1"
          >
            {filterOptions.map((opt) => {
              const active = filter === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setFilter(opt.id)}
                  className={`morph-press flex h-7 items-center justify-center gap-1 rounded-[8px] px-1.5 text-[11px] font-medium whitespace-nowrap tabular-nums transition-colors ${
                    active
                      ? 'bg-surface-sc-highest font-semibold text-ink'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <span>{opt.label}</span>
                  {opt.count > 0 && (
                    <span className="font-mono text-[11px] opacity-75">{opt.count}</span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {allItems.length === 0 ? (
        <MorphEmptyState
          compact
          icon={History}
          title="No changes queued yet"
          description="Live style edits, accepted code plans, and pinned review notes will appear together here."
        />
      ) : filteredItems.length === 0 ? (
        <div className="rounded-[12px] bg-surface-sc-low p-4 text-center text-[12px] text-ink-muted ring-1 ring-outline-variant/50">
          No matching changes.
          <button
            type="button"
            onClick={() => {
              setFilter('all');
              setQuery('');
            }}
            className="ml-1.5 font-medium text-[#2563EB] hover:underline"
          >
            Reset
          </button>
        </div>
      ) : (
        <div className="space-y-1.5">
          {filteredItems.map((item) => {
            const statusMeta = STATUS_BADGE_STYLES[item.status];

            if (item.kind === 'live') {
              const { edit: ed, chips } = item;
              return (
                <div
                  key={`live-${ed.id}`}
                  className={`group flex items-start gap-2 rounded-[14px] p-2.5 ring-1 transition-colors ${
                    ed.enabled
                      ? 'bg-surface-sc-low ring-outline-variant/65 hover:bg-surface-sc-high'
                      : 'bg-surface-sc-low opacity-65 ring-outline-variant/35'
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
                        ? 'border-[#2563EB] bg-[#2563EB] text-white'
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
                    <div className="flex flex-wrap items-center gap-1.5">
                      <Diamond
                        className="h-2.5 w-2.5 shrink-0 fill-figma-violet text-figma-violet"
                        strokeWidth={1.75}
                      />
                      <span
                        title={ed.target.component_name}
                        className="max-w-[130px] truncate font-mono text-[11px] font-semibold text-ink"
                      >
                        {ed.target.component_name}
                      </span>
                      <span
                        className={`shrink-0 rounded-[6px] px-1.5 py-0.5 text-[11px] font-medium leading-none ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>

                    {chips.length > 0 && (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {chips.map((chip, cIdx) => (
                          <span
                            key={`${ed.id}-c-${cIdx}`}
                            className="rounded-[6px] bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] leading-none text-ink-muted"
                          >
                            {chip}
                          </span>
                        ))}
                      </div>
                    )}

                    {ed.userIntentNote && (
                      <p className="mt-1.5 line-clamp-1 text-[11px] italic text-ink-subtle">
                        &ldquo;{ed.userIntentNote}&rdquo;
                      </p>
                    )}
                  </button>

                  <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                    <button
                      type="button"
                      onClick={() => onToggleEditEnabled(ed.id)}
                      title={ed.enabled ? 'Disable edit' : 'Enable edit'}
                      aria-label={
                        ed.enabled
                          ? `Disable ${ed.target.component_name} edit`
                          : `Enable ${ed.target.component_name} edit`
                      }
                      className="morph-press flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
                    >
                      {ed.enabled ? (
                        <Eye className="h-3.5 w-3.5" strokeWidth={1.75} />
                      ) : (
                        <EyeOff className="h-3.5 w-3.5" strokeWidth={1.75} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onSelectEdit(ed.vreId)}
                      title="Locate on page"
                      aria-label={`Locate ${ed.target.component_name} on page`}
                      className="morph-press flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
                    >
                      <LocateFixed className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                    <button
                      type="button"
                      onClick={() => onRemoveEdit(ed.id)}
                      title="Remove edit"
                      aria-label={`Remove ${ed.target.component_name} edit`}
                      className="morph-press flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-muted hover:bg-figma-red/15 hover:text-figma-red"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  </div>
                </div>
              );
            }

            if (item.kind === 'plan') {
              const { plan } = item;
              return (
                <div
                  key={`plan-${plan.id}`}
                  className="group flex items-start gap-2 rounded-[14px] bg-surface-sc-low p-2.5 ring-1 ring-outline-variant/65 transition-colors hover:bg-surface-sc-high"
                >
                  <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[6px] bg-[#10B981]/15 text-[#10B981]">
                    <Code2 className="h-3 w-3" strokeWidth={2} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        title={plan.title}
                        className="max-w-[140px] truncate text-[12px] font-semibold text-ink"
                      >
                        {plan.title}
                      </span>
                      <span
                        className={`shrink-0 rounded-[6px] px-1.5 py-0.5 text-[11px] font-medium leading-none ${statusMeta.className}`}
                      >
                        {statusMeta.label}
                      </span>
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[11px] text-ink-muted">
                      <span className="rounded-[6px] bg-surface-sc-high px-1.5 py-0.5 font-mono">
                        {plan.targetFiles[0] || plan.sectionLabel}
                      </span>
                      <span className="rounded-[6px] bg-surface-sc-high px-1.5 py-0.5">
                        Code Plan
                      </span>
                    </div>
                  </div>
                  {onRemoveCodePlan && (
                    <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                      <button
                        type="button"
                        onClick={() => onRemoveCodePlan(plan.id)}
                        title="Remove code plan"
                        aria-label={`Remove ${plan.title} code plan`}
                        className="morph-press flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-muted hover:bg-figma-red/15 hover:text-figma-red"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                      </button>
                    </div>
                  )}
                </div>
              );
            }

            const { edit: ed, comment, pinFallback } = item;
            return (
              <div
                key={`note-${comment.id}`}
                className="group flex items-start gap-2 rounded-[14px] bg-surface-sc-low p-2.5 ring-1 ring-outline-variant/65 transition-colors hover:bg-surface-sc-high"
              >
                <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[11px] font-bold text-white tabular-nums">
                  {comment.pinNumber ?? pinFallback}
                </span>
                <button
                  type="button"
                  onClick={() => onSelectEdit(ed.vreId)}
                  className="min-w-0 flex-1 text-left focus-visible:outline-none"
                >
                  <div className="flex flex-wrap items-center gap-1.5">
                    <MessageSquare className="h-3 w-3 shrink-0 text-amber-400" strokeWidth={1.75} />
                    <span
                      title={ed.target.component_name}
                      className="max-w-[120px] truncate font-mono text-[11px] font-semibold text-ink"
                    >
                      {ed.target.component_name}
                    </span>
                    <span
                      className={`shrink-0 rounded-[6px] px-1.5 py-0.5 text-[11px] font-medium leading-none ${statusMeta.className}`}
                    >
                      {statusMeta.label}
                    </span>
                    {comment.category && (
                      <span className="rounded-[6px] bg-surface-sc-high px-1.5 py-0.5 text-[11px] leading-none text-ink-muted">
                        {comment.category}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 line-clamp-2 text-[11px] leading-relaxed text-ink">
                    {comment.text}
                  </p>
                </button>
                <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
                  <button
                    type="button"
                    onClick={() => onSelectEdit(ed.vreId)}
                    title="Locate pin on page"
                    aria-label={`Locate note on ${ed.target.component_name}`}
                    className="morph-press flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
                  >
                    <LocateFixed className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                  {onRemoveComment && (
                    <button
                      type="button"
                      onClick={() => onRemoveComment(ed.vreId, comment.id)}
                      title="Remove note"
                      aria-label={`Remove note on ${ed.target.component_name}`}
                      className="morph-press flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-muted hover:bg-figma-red/15 hover:text-figma-red"
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
