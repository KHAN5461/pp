import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  ChevronDown,
  FileCode2,
  X,
} from 'lucide-react';
import type {
  AcceptedCodePlan,
  LiveDesignPatch,
  SiteDesignDirectorPlan,
  StructuralRedesignCard,
} from '../../../types/editor';

export interface DirectorReviewItem {
  id: string;
  kind: 'live' | 'code';
  title: string;
  targetLabel: string;
  deltaSummary: string;
  lawBadge: string;
  rationale: string;
  blastRadiusLabel?: string;
  patch?: LiveDesignPatch;
  card?: StructuralRedesignCard;
}

export function computeBlastRadiusLabel(targetFiles: string[], sectionLabel?: string): string {
  const count = targetFiles.length;
  const looksShared =
    /shared|layout|nav|header|footer|button|card|theme|global|index\.css|tokens/i.test(
      `${targetFiles.join(' ')} ${sectionLabel ?? ''}`
    );
  if (count >= 3) return `${count} files · Shared component`;
  if (count === 2) return looksShared ? '2 files · Shared component' : '2 files · Moderate risk';
  if (count === 1) return looksShared ? '1 file · Shared component' : '1 file · Low risk';
  return '1 file · Low risk';
}

export function formatLiveDeltaSummary(cssOverrides: Record<string, string>): string {
  const entries = Object.entries(cssOverrides);
  if (entries.length === 0) return 'Live style polish';
  const [prop, val] = entries[0];
  const shortProp = prop
    .replace(/([a-z])([A-Z])/g, '$1-$2')
    .toLowerCase();
  return entries.length > 1
    ? `${shortProp}: ${val} (+${entries.length - 1})`
    : `${shortProp}: ${val}`;
}

export function toAcceptedCodePlan(card: StructuralRedesignCard): AcceptedCodePlan {
  return {
    id: card.id,
    title: card.title,
    sectionLabel: card.sectionLabel,
    lawBadge: card.lawBadge,
    beforeStructure: card.beforeStructure,
    afterStructure: card.afterStructure,
    targetFiles: card.targetFiles,
    blastRadiusLabel: computeBlastRadiusLabel(card.targetFiles, card.sectionLabel),
    blueprintId: card.blueprintId,
    tailwindHints: card.tailwindHints,
    acceptedAt: Date.now(),
  };
}

export function buildDirectorReviewItems(plan: SiteDesignDirectorPlan): DirectorReviewItem[] {
  const liveItems: DirectorReviewItem[] = plan.livePatches.map((patch) => ({
    id: patch.id,
    kind: 'live',
    title: patch.title,
    targetLabel: patch.targetLabel,
    deltaSummary: formatLiveDeltaSummary(patch.cssOverrides),
    lawBadge: patch.lawBadge,
    rationale: patch.rationale,
    patch,
  }));

  const codeItems: DirectorReviewItem[] = plan.redesignBlueprints.map((card) => {
    const hasFile = card.targetFiles.length > 0;
    return {
      id: card.id,
      kind: 'code',
      title: card.title,
      targetLabel: hasFile ? card.targetFiles[0] : card.sectionLabel,
      deltaSummary: hasFile ? card.sectionLabel : '',
      lawBadge: card.lawBadge,
      rationale: card.rationale,
      blastRadiusLabel: computeBlastRadiusLabel(card.targetFiles, card.sectionLabel),
      card,
    };
  });

  return [...liveItems, ...codeItems];
}

interface ApprovalDeckProps {
  plan: SiteDesignDirectorPlan;
  auditScore?: number | null;
  acceptedLiveIds: ReadonlySet<string>;
  acceptedCodeIds: ReadonlySet<string>;
  declinedIds: ReadonlySet<string>;
  verificationNotes?: Readonly<Record<string, string>>;
  activeSpotlightId?: string | null;
  exportQueueCount: number;
  revisedNotice?: string | null;
  showExportHandoff?: boolean;
  onFocusItem?: (item: DirectorReviewItem | null) => void;
  onPreviewPatch?: (patch: LiveDesignPatch | null) => void;
  onHoverCodePlan?: (card: StructuralRedesignCard | null) => void;
  onAcceptItem: (item: DirectorReviewItem) => void;
  onDeclineItem: (item: DirectorReviewItem) => void;
  onAcceptAll: (items: DirectorReviewItem[]) => void;
  onDeclineAll: (items: DirectorReviewItem[]) => void;
  onOpenSourceFile?: (filePath: string) => void;
  onOpenExport: () => void;
}

/**
 * Single solid matte approval sheet inspired by @beui/approval-card.
 * Replaces DirectorPlanCards.tsx with zero box-in-box stacking and 2-line rows.
 */
export const ApprovalDeck: React.FC<ApprovalDeckProps> = ({
  plan,
  auditScore = null,
  acceptedLiveIds,
  acceptedCodeIds,
  declinedIds,
  verificationNotes,
  activeSpotlightId = null,
  exportQueueCount,
  revisedNotice = null,
  showExportHandoff = true,
  onFocusItem,
  onPreviewPatch,
  onHoverCodePlan,
  onAcceptItem,
  onDeclineItem,
  onAcceptAll,
  onDeclineAll,
  onOpenSourceFile,
  onOpenExport,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const items = useMemo(() => buildDirectorReviewItems(plan), [plan]);

  const pendingItems = useMemo(
    () =>
      items.filter((item) => {
        const isAccepted =
          item.kind === 'live' ? acceptedLiveIds.has(item.id) : acceptedCodeIds.has(item.id);
        return !isAccepted && !declinedIds.has(item.id);
      }),
    [items, acceptedLiveIds, acceptedCodeIds, declinedIds]
  );

  const acceptedCountInDeck = useMemo(
    () =>
      items.filter((item) =>
        item.kind === 'live' ? acceptedLiveIds.has(item.id) : acceptedCodeIds.has(item.id)
      ).length,
    [items, acceptedLiveIds, acceptedCodeIds]
  );

  const anyDeclined = useMemo(
    () => items.some((item) => declinedIds.has(item.id)),
    [items, declinedIds]
  );

  return (
    <div className="space-y-2 pt-0.5">
      {/* Quiet meta line */}
      <div className="flex flex-wrap items-center gap-1.5 px-0.5 text-[11px] font-medium text-ink-subtle">
        <span className="capitalize">{plan.archetype}</span>
        {typeof auditScore === 'number' && (
          <>
            <span>·</span>
            <span className="font-mono tabular-nums text-ink-muted">{auditScore}/100</span>
          </>
        )}
        {plan.estimatedScoreLift && (
          <>
            <span>·</span>
            <span className="font-mono tabular-nums text-[#10B981]">{plan.estimatedScoreLift}</span>
          </>
        )}
        {revisedNotice && (
          <>
            <span>·</span>
            <span className="text-[#2563EB]">{revisedNotice}</span>
          </>
        )}
      </div>

      {/* Single solid matte sheet divided by 1px hairline rules */}
      <div
        className="divide-y overflow-hidden rounded-[16px] bg-surface-sc-high"
        style={{ border: '1px solid var(--morph-hairline)' }}
      >
        {items.map((item, idx) => {
          const isAccepted =
            item.kind === 'live' ? acceptedLiveIds.has(item.id) : acceptedCodeIds.has(item.id);
          const isDeclined = declinedIds.has(item.id);
          const isSpotlight = activeSpotlightId === item.id;
          const isExpanded = expandedId === item.id || (isSpotlight && !isAccepted && !isDeclined);
          const verifyNote = item.kind === 'live' ? verificationNotes?.[item.id] : undefined;

          return (
            <div
              key={item.id}
              style={
                {
                  '--morph-stagger': Math.min(idx, 6),
                  borderColor: 'var(--morph-hairline)',
                } as React.CSSProperties
              }
              onMouseEnter={() => {
                if (item.kind === 'live' && item.patch && !isAccepted && !isDeclined) {
                  onPreviewPatch?.(item.patch);
                } else if (item.kind === 'code' && item.card && !isDeclined) {
                  onHoverCodePlan?.(item.card);
                }
                if (!isAccepted && !isDeclined) {
                  onFocusItem?.(item);
                }
              }}
              onFocus={() => {
                if (item.kind === 'live' && item.patch && !isAccepted && !isDeclined) {
                  onPreviewPatch?.(item.patch);
                } else if (item.kind === 'code' && item.card && !isDeclined) {
                  onHoverCodePlan?.(item.card);
                }
                if (!isAccepted && !isDeclined) {
                  onFocusItem?.(item);
                }
              }}
              onMouseLeave={() => {
                if (item.kind === 'live') {
                  onPreviewPatch?.(null);
                } else if (item.kind === 'code') {
                  onHoverCodePlan?.(null);
                }
              }}
              className={`group morph-card-rise transition-colors duration-[120ms] ${
                isDeclined
                  ? 'opacity-55'
                  : isAccepted
                    ? 'bg-surface-sc'
                    : isSpotlight
                      ? 'bg-surface-sc-highest'
                      : 'hover:bg-surface-sc-highest'
              }`}
            >
              {/* 2-line proposal row */}
              <div className="space-y-1.5 px-3 py-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setExpandedId((prev) => (prev === item.id ? null : item.id));
                    if (!isAccepted && !isDeclined) onFocusItem?.(item);
                  }}
                  aria-expanded={isExpanded}
                  className="flex w-full items-center gap-2 text-left"
                >
                  <span
                    className={`shrink-0 rounded-[8px] px-1.5 py-0.5 font-mono text-[11px] font-medium leading-none tabular-nums ${
                      item.kind === 'live'
                        ? 'bg-[#10B981]/12 text-[#10B981]'
                        : 'bg-[#2563EB]/12 text-[#2563EB]'
                    }`}
                  >
                    {item.kind === 'live' ? 'Live' : 'Code'}
                  </span>
                  <span
                    className={`min-w-0 flex-1 truncate text-[13px] font-medium leading-snug ${
                      isDeclined ? 'text-ink-subtle line-through' : 'text-ink'
                    }`}
                    title={item.title}
                  >
                    {item.title}
                  </span>
                  {item.kind === 'code' && !isDeclined && (
                    <span
                      title="Hover to preview layout footprint"
                      aria-hidden="true"
                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border border-dashed border-[#2563EB]/60 opacity-45 transition-opacity duration-[120ms] group-hover:opacity-100"
                    />
                  )}
                  <ChevronDown
                    className={`h-4 w-4 shrink-0 text-ink-subtle transition-transform duration-[120ms] ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.5}
                  />
                </button>

                <div className="flex items-center justify-between gap-2">
                  <span
                    className="min-w-0 truncate font-mono text-[11px] tabular-nums text-ink-subtle"
                    title={item.blastRadiusLabel || item.deltaSummary || item.targetLabel}
                  >
                    {item.blastRadiusLabel || item.deltaSummary || item.targetLabel}
                  </span>
                  {isAccepted ? (
                    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-[12px] bg-[#10B981]/12 px-2 text-[11px] font-medium tabular-nums text-[#10B981]">
                      <Check className="h-3.5 w-3.5" strokeWidth={2} />
                      <span>{item.kind === 'live' ? 'Applied' : 'Queued'}</span>
                    </span>
                  ) : isDeclined ? (
                    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-[12px] px-2 text-[11px] font-medium text-ink-subtle">
                      <X className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span>Declined</span>
                    </span>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeclineItem(item);
                        }}
                        className="morph-press inline-flex h-7 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc hover:text-ink"
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAcceptItem(item);
                        }}
                        className={`morph-press inline-flex h-7 items-center gap-1 rounded-[12px] px-2.5 text-[12px] font-medium text-white hover:opacity-90 ${
                          item.kind === 'live' ? 'bg-[#10B981]' : 'bg-[#2563EB]'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" strokeWidth={2} />
                        <span>Accept</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Smoothly expandable rationale + Before → Proposed details */}
              <div className="morph-collapse" data-open={isExpanded ? 'true' : 'false'}>
                <div className="morph-collapse-inner">
                  <div
                    className="space-y-2 border-t px-3 pb-3 pt-2.5"
                    style={{ borderColor: 'var(--morph-hairline)' }}
                  >
                    <p className="text-[12px] leading-relaxed text-ink-muted">{item.rationale}</p>

                    {item.kind === 'live' && item.patch && (
                      <div className="space-y-1.5 rounded-[12px] bg-surface-sc px-2.5 py-2 font-mono text-[11px] tabular-nums text-ink-muted">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-ink-subtle">Proposed:</span>
                          {Object.entries(item.patch.cssOverrides).map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded-[8px] bg-surface-sc-high px-1.5 py-0.5 text-ink"
                            >
                              {k}: {v}
                            </span>
                          ))}
                        </div>
                        {verifyNote && (
                          <div className="flex items-center gap-1 text-[11px] font-medium text-[#10B981]">
                            <Check className="h-3.5 w-3.5" strokeWidth={2} />
                            <span>{verifyNote}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {item.kind === 'code' && item.card && (
                      <div className="space-y-1.5 rounded-[12px] bg-surface-sc px-2.5 py-2 text-[12px] leading-snug">
                        <div className="flex items-start gap-1.5 text-ink-muted">
                          <span className="shrink-0 font-mono text-[11px] font-medium uppercase text-ink-subtle">
                            Before
                          </span>
                          <span>{item.card.beforeStructure}</span>
                        </div>
                        <div className="flex items-start gap-1.5 text-ink">
                          <ArrowRight className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#2563EB]" strokeWidth={1.5} />
                          <span>{item.card.afterStructure}</span>
                        </div>
                        {item.card.targetFiles.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {item.card.targetFiles.map((filePath) => (
                              <button
                                key={filePath}
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenSourceFile?.(filePath);
                                }}
                                className="inline-flex items-center gap-1 rounded-[8px] bg-surface-sc-high px-2 py-0.5 font-mono text-[11px] text-ink-muted hover:text-[#2563EB]"
                              >
                                <FileCode2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                                <span>{filePath}</span>
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Single quiet Decline all / Accept all (N) footer */}
      {pendingItems.length > 0 && (
        <div
          title="Keyboard: ↑/↓ spotlight · A accept · D decline · B blink · Shift+Enter accept all"
          className="flex items-center justify-between gap-2 rounded-[12px] bg-surface-sc-high px-3 py-1.5"
        >
          <span className="text-[11px] tabular-nums text-ink-subtle">
            {pendingItems.length} staged
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onDeclineAll(pendingItems)}
              className="morph-press inline-flex h-7 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
            >
              Decline all
            </button>
            <button
              type="button"
              onClick={() => onAcceptAll(pendingItems)}
              className="morph-press inline-flex h-7 items-center gap-1 rounded-[12px] bg-[#2563EB] px-2.5 text-[12px] font-medium text-white hover:opacity-90"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Accept all ({pendingItems.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Optional standalone Export handoff */}
      {showExportHandoff && acceptedCountInDeck > 0 && exportQueueCount > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-[12px] bg-[#10B981]/10 px-3 py-2 text-[12px] text-ink">
          <span className="whitespace-nowrap font-medium tabular-nums">
            Queued for Export ({exportQueueCount})
          </span>
          <button
            type="button"
            onClick={onOpenExport}
            className="morph-press shrink-0 whitespace-nowrap rounded-[12px] bg-[#10B981] px-2.5 py-1 text-[11px] font-medium text-white hover:bg-[#059669]"
          >
            Open Export (⌘E)
          </button>
        </div>
      )}

      {anyDeclined && (
        <p className="px-1 text-[11px] text-ink-subtle">
          Reply below (e.g. &ldquo;keep it minimal&rdquo;) to revise in place.
        </p>
      )}
    </div>
  );
};
