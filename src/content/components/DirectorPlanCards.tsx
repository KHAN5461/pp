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
} from '../../types/editor';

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

interface DirectorPlanCardsProps {
  plan: SiteDesignDirectorPlan;
  auditScore?: number | null;
  acceptedLiveIds: ReadonlySet<string>;
  acceptedCodeIds: ReadonlySet<string>;
  declinedIds: ReadonlySet<string>;
  verificationNotes?: Readonly<Record<string, string>>;
  activeSpotlightId?: string | null;
  exportQueueCount: number;
  revisedNotice?: string | null;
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

export const DirectorPlanCards: React.FC<DirectorPlanCardsProps> = ({
  plan,
  auditScore = null,
  acceptedLiveIds,
  acceptedCodeIds,
  declinedIds,
  verificationNotes,
  activeSpotlightId = null,
  exportQueueCount,
  revisedNotice = null,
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

  const acceptedCodeInPlanCount = useMemo(
    () => items.filter((item) => item.kind === 'code' && acceptedCodeIds.has(item.id)).length,
    [items, acceptedCodeIds]
  );

  const anyDeclined = useMemo(
    () => items.some((item) => declinedIds.has(item.id)),
    [items, declinedIds]
  );

  return (
    <div className="space-y-2 pt-0.5">
      {/* Quiet meta line */}
      <div className="flex flex-wrap items-center gap-1.5 px-0.5 text-[10.5px] font-medium text-ink-subtle">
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

      {/* Compact 1-line proposal rows (Live + Code) */}
      <div className="space-y-1.5">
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
              style={{ '--morph-stagger': Math.min(idx, 6) } as React.CSSProperties}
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
              onMouseLeave={() => {
                if (item.kind === 'live') {
                  onPreviewPatch?.(null);
                } else if (item.kind === 'code') {
                  onHoverCodePlan?.(null);
                }
              }}
              className={`morph-card-rise rounded-[14px] transition-colors ${
                isDeclined
                  ? 'bg-surface-sc-low opacity-60'
                  : isAccepted
                    ? 'bg-surface-sc-low'
                    : isSpotlight
                      ? 'bg-surface-sc-highest ring-1 ring-[#2563EB]'
                      : 'bg-surface-sc-high hover:bg-surface-sc-highest'
              }`}
            >
              {/* Spacious stacked layout suited for narrow companion panels */}
              <div className="space-y-1.5 px-2.5 py-2">
                <button
                  type="button"
                  onClick={() => {
                    setExpandedId((prev) => (prev === item.id ? null : item.id));
                    if (!isAccepted && !isDeclined) onFocusItem?.(item);
                  }}
                  aria-expanded={isExpanded}
                  className="flex w-full items-start gap-2 text-left"
                >
                  <span
                    className={`mt-0.5 shrink-0 rounded-full px-1.5 py-0.5 font-mono text-[9.5px] font-semibold uppercase tracking-wide ${
                      item.kind === 'live'
                        ? 'bg-[#10B981]/15 text-[#10B981]'
                        : 'bg-[#2563EB]/15 text-[#60A5FA]'
                    }`}
                  >
                    {item.kind === 'live' ? 'Live' : 'Code'}
                  </span>
                  <div className="min-w-0 flex-1">
                    <span
                      className={`block text-[11.5px] font-semibold leading-snug ${
                        isDeclined ? 'text-ink-subtle line-through' : 'text-ink'
                      }`}
                    >
                      {item.title}
                    </span>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[10px] leading-snug text-ink-muted">
                      <span className="font-mono">{item.targetLabel}</span>
                      {item.deltaSummary && item.deltaSummary !== item.targetLabel && (
                        <>
                          <span className="text-ink-subtle">·</span>
                          <span>{item.deltaSummary}</span>
                        </>
                      )}
                      {item.lawBadge && (
                        <>
                          <span className="text-ink-subtle">·</span>
                          <span className="font-medium text-ink-subtle">{item.lawBadge}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <ChevronDown
                    className={`mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.75}
                  />
                </button>

                {/* Crisp row footer: blast-radius hint on left + Decline/Accept pills on right */}
                <div className="flex items-center justify-between gap-2 pl-0.5">
                  <span className="truncate font-mono text-[9.5px] text-ink-subtle">
                    {item.blastRadiusLabel || ''}
                  </span>
                  {isAccepted ? (
                    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-[#10B981]/15 px-2 text-[10px] font-semibold text-[#10B981]">
                      <Check className="morph-check-pop h-3 w-3" strokeWidth={2.5} />
                      <span>{item.kind === 'live' ? 'Applied' : 'Queued'}</span>
                    </span>
                  ) : isDeclined ? (
                    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-surface-sc-high px-2 text-[10px] font-medium text-ink-subtle">
                      <X className="h-3 w-3" strokeWidth={2} />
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
                        className="morph-press inline-flex h-6 items-center rounded-full bg-surface-sc-lowest px-2.5 text-[10.5px] font-medium text-ink-muted hover:text-ink"
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAcceptItem(item);
                        }}
                        className={`morph-press inline-flex h-6 items-center gap-0.5 rounded-full px-2.5 text-[10.5px] font-semibold text-white hover:opacity-90 ${
                          item.kind === 'live' ? 'bg-[#10B981]' : 'bg-[#2563EB]'
                        }`}
                      >
                        <Check className="h-3 w-3" strokeWidth={2.5} />
                        <span>Accept</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              {/* Smoothly expandable 1-sentence rationale + Before → Proposed diff */}
              <div className={`morph-collapse ${isExpanded ? 'is-open' : ''}`}>
                <div className="morph-collapse-inner">
                  <div className="space-y-1.5 border-t border-outline-variant/40 px-2.5 pb-2.5 pt-2">
                    <p className="text-[11px] leading-relaxed text-ink-muted">{item.rationale}</p>

                    {item.kind === 'live' && item.patch && (
                      <div className="space-y-1 rounded-[10px] bg-surface-sc-lowest px-2.5 py-2 font-mono text-[10px] text-ink-muted">
                        <div className="flex flex-wrap items-center gap-1">
                          <span className="text-ink-subtle">Proposed:</span>
                          {Object.entries(item.patch.cssOverrides).map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded bg-surface-sc-high px-1.5 py-0.5 text-ink"
                            >
                              {k}: {v}
                            </span>
                          ))}
                        </div>
                        {verifyNote && (
                          <div className="flex items-center gap-1 text-[10px] font-medium text-[#10B981]">
                            <Check className="h-3 w-3" strokeWidth={2.5} />
                            <span>{verifyNote}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {item.kind === 'code' && item.card && (
                      <div className="space-y-1.5 rounded-[10px] bg-surface-sc-lowest px-2.5 py-2 text-[10.5px] leading-snug">
                        <div className="flex items-start gap-1.5 text-ink-muted">
                          <span className="shrink-0 font-mono text-[9.5px] font-semibold uppercase text-ink-subtle">
                            Before
                          </span>
                          <span>{item.card.beforeStructure}</span>
                        </div>
                        <div className="flex items-start gap-1.5 text-ink">
                          <ArrowRight className="mt-0.5 h-3 w-3 shrink-0 text-[#2563EB]" strokeWidth={2} />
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
                                className="inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2 py-0.5 font-mono text-[9.5px] text-ink-muted hover:text-[#2563EB]"
                              >
                                <FileCode2 className="h-2.5 w-2.5" strokeWidth={1.75} />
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

      {/* Single quiet footer bar: Decline all · Accept all (N) */}
      {pendingItems.length > 0 && (
        <div
          title="Keyboard: ↑/↓ spotlight · Enter accept · Backspace decline · Shift+Enter accept all"
          className="flex items-center justify-between gap-2 rounded-full bg-surface-sc-low px-3 py-1.5"
        >
          <span className="text-[10.5px] text-ink-subtle">
            {pendingItems.length} staged
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onDeclineAll(pendingItems)}
              className="morph-press inline-flex h-6 items-center rounded-full px-2.5 text-[10.5px] font-medium text-ink-muted hover:bg-surface-sc-high hover:text-ink"
            >
              Decline all
            </button>
            <button
              type="button"
              onClick={() => onAcceptAll(pendingItems)}
              className="morph-press inline-flex h-6 items-center gap-1 rounded-full bg-[#2563EB] px-2.5 text-[10.5px] font-semibold text-white hover:opacity-90"
            >
              <Check className="h-3 w-3" strokeWidth={2.5} />
              <span>Accept all ({pendingItems.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Confirmation strip once a Code plan is queued in Export */}
      {acceptedCodeInPlanCount > 0 && (
        <div className="flex items-center justify-between gap-2 rounded-[12px] bg-[#10B981]/10 px-2.5 py-1.5 text-[11px] text-ink">
          <span className="truncate">
            Added to Export ({exportQueueCount} item{exportQueueCount === 1 ? '' : 's'}). Open
            Export (⌘E) when ready.
          </span>
          <button
            type="button"
            onClick={onOpenExport}
            className="morph-press shrink-0 rounded-full bg-[#10B981] px-2.5 py-0.5 text-[10.5px] font-semibold text-white hover:bg-[#059669]"
          >
            Open Export (⌘E)
          </button>
        </div>
      )}

      {/* Natural steering hint after declining any proposal */}
      {anyDeclined && (
        <p className="px-1 text-[10.5px] text-ink-subtle">
          Want a different direction? Reply below (e.g. &ldquo;keep it minimal&rdquo;) to revise in
          place.
        </p>
      )}
    </div>
  );
};
