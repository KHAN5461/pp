import React, { useMemo, useState } from 'react';
import { ArrowRight, Check, ChevronDown, FileCode2, X } from 'lucide-react';
import type {
  AcceptedCodePlan,
  LiveDesignPatch,
  SiteDesignDirectorPlan,
  StructuralRedesignCard,
} from '../../../types/editor';
import type { CompanionFixItem } from '../../../utils/companionCritique';
import { extractContrastTransition } from '../../../utils/companionProse';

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
  fixItem?: CompanionFixItem;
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
  const shortProp = prop.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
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

export function buildElementFixReviewItems(fixItems: CompanionFixItem[]): DirectorReviewItem[] {
  return fixItems.map((fix) => {
    const hasLiveCss = Boolean(
      (fix.cssOverrides && Object.keys(fix.cssOverrides).length > 0) ||
        fix.textOverride ||
        fix.ariaLabel
    );
    const deltaSummary =
      fix.cssOverrides && Object.keys(fix.cssOverrides).length > 0
        ? formatLiveDeltaSummary(fix.cssOverrides)
        : fix.ariaLabel
          ? `aria-label: "${fix.ariaLabel}"`
          : fix.textOverride
            ? `Copy update`
            : fix.componentName
              ? `<${fix.componentName} />`
              : fix.lens;

    return {
      id: fix.id,
      kind: hasLiveCss ? 'live' : 'code',
      title: fix.title,
      targetLabel: fix.componentName ? `<${fix.componentName} />` : fix.lens,
      deltaSummary,
      lawBadge: fix.lens,
      rationale: fix.rationale,
      fixItem: fix,
    };
  });
}

interface ApprovalDeckProps {
  plan?: SiteDesignDirectorPlan;
  fixItems?: CompanionFixItem[];
  auditScore?: number | null;
  acceptedLiveIds: ReadonlySet<string>;
  acceptedCodeIds: ReadonlySet<string>;
  declinedIds: ReadonlySet<string>;
  verificationNotes?: Readonly<Record<string, string>>;
  activeSpotlightId?: string | null;
  revisedNotice?: string | null;
  onFocusItem?: (item: DirectorReviewItem | null) => void;
  onPreviewPatch?: (patch: LiveDesignPatch | null) => void;
  onPreviewFixItem?: (item: CompanionFixItem | null) => void;
  onHoverCodePlan?: (card: StructuralRedesignCard | null) => void;
  onAcceptItem: (item: DirectorReviewItem) => void;
  onDeclineItem: (item: DirectorReviewItem) => void;
  onAcceptAll: (items: DirectorReviewItem[]) => void;
  onDeclineAll: (items: DirectorReviewItem[]) => void;
  onOpenSourceFile?: (filePath: string) => void;
}

/**
 * Unified Stitch spec sheet for both whole-page reviews and element-scoped @review fixes.
 * Matte #1C1D22 / #F1F0EC surface, rounded-[14px], 1px hairline row dividers, Live/Code dots,
 * ghost Decline text, solid Accept pill -> Emerald ✓ Queued / ✓ Applied, single Decline all | Accept all footer.
 */
export const ApprovalDeck: React.FC<ApprovalDeckProps> = ({
  plan,
  fixItems,
  auditScore = null,
  acceptedLiveIds,
  acceptedCodeIds,
  declinedIds,
  verificationNotes,
  activeSpotlightId = null,
  revisedNotice = null,
  onFocusItem,
  onPreviewPatch,
  onPreviewFixItem,
  onHoverCodePlan,
  onAcceptItem,
  onDeclineItem,
  onAcceptAll,
  onDeclineAll,
  onOpenSourceFile,
}) => {
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const items = useMemo(() => {
    if (plan) return buildDirectorReviewItems(plan);
    if (fixItems && fixItems.length > 0) return buildElementFixReviewItems(fixItems);
    return [] as DirectorReviewItem[];
  }, [plan, fixItems]);

  const pendingItems = useMemo(
    () =>
      items.filter((item) => {
        const isAccepted =
          item.kind === 'live' ? acceptedLiveIds.has(item.id) : acceptedCodeIds.has(item.id);
        return !isAccepted && !declinedIds.has(item.id);
      }),
    [items, acceptedLiveIds, acceptedCodeIds, declinedIds]
  );

  const anyDeclined = useMemo(
    () => items.some((item) => declinedIds.has(item.id)),
    [items, declinedIds]
  );

  if (items.length === 0) return null;

  return (
    <div className="space-y-2 pt-0.5">
      {/* Quiet meta line */}
      {plan && (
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
              <span className="font-mono tabular-nums text-[var(--morph-emerald-fg)]">
                {plan.estimatedScoreLift}
              </span>
            </>
          )}
          {revisedNotice && (
            <>
              <span>·</span>
              <span className="text-[var(--morph-primary-fg)]">{revisedNotice}</span>
            </>
          )}
        </div>
      )}

      {/* Single quiet Stitch spec sheet */}
      <div
        className="divide-y overflow-hidden rounded-[14px] bg-surface-sc-high"
        style={{ border: '1px solid var(--morph-hairline)' }}
      >
        {items.map((item, idx) => {
          const isAccepted =
            item.kind === 'live' ? acceptedLiveIds.has(item.id) : acceptedCodeIds.has(item.id);
          const isDeclined = declinedIds.has(item.id);
          const isSpotlight = activeSpotlightId === item.id;
          const isExpanded = expandedId === item.id || (isSpotlight && !isAccepted && !isDeclined);
          const verifyNote = item.kind === 'live' ? verificationNotes?.[item.id] : undefined;
          const contrastTransition = extractContrastTransition(
            `${item.title} ${item.rationale} ${item.deltaSummary}`
          );

          const startHoverPreview = () => {
            if (isDeclined) return;
            if (item.fixItem && !isAccepted) {
              onPreviewFixItem?.(item.fixItem);
            } else if (item.kind === 'live' && item.patch && !isAccepted) {
              onPreviewPatch?.(item.patch);
            } else if (item.kind === 'code' && item.card) {
              onHoverCodePlan?.(item.card);
            }
            if (!isAccepted) onFocusItem?.(item);
          };

          const endHoverPreview = () => {
            if (item.fixItem) {
              onPreviewFixItem?.(null);
            } else if (item.kind === 'live') {
              onPreviewPatch?.(null);
            } else if (item.kind === 'code') {
              onHoverCodePlan?.(null);
            }
          };

          return (
            <div
              key={item.id}
              style={
                {
                  '--morph-stagger': Math.min(idx, 6),
                  borderColor: 'var(--morph-hairline)',
                } as React.CSSProperties
              }
              onMouseEnter={startHoverPreview}
              onFocus={startHoverPreview}
              onMouseLeave={endHoverPreview}
              onBlur={(e) => {
                if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                  endHoverPreview();
                }
              }}
              className={`group morph-card-rise transition-colors duration-[120ms] ${
                isDeclined
                  ? 'opacity-50'
                  : isAccepted
                    ? 'bg-surface-sc'
                    : isSpotlight
                      ? 'bg-surface-sc-highest'
                      : 'hover:bg-surface-sc-highest'
              }`}
            >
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
                    title={item.kind === 'live' ? 'Live CSS polish' : 'Code plan'}
                    aria-label={item.kind === 'live' ? 'Live' : 'Code'}
                    className={`h-[6px] w-[6px] shrink-0 rounded-full ${
                      item.kind === 'live' ? 'bg-[#10B981]' : 'bg-[#2563EB]'
                    }`}
                  />
                  <span
                    className={`min-w-0 flex-1 truncate text-[13px] font-medium leading-snug ${
                      isDeclined ? 'text-ink-subtle line-through' : 'text-ink'
                    }`}
                    title={item.title}
                  >
                    {item.title}
                  </span>
                  {contrastTransition && (
                    <span
                      title={`Contrast ratio ${contrastTransition.from} to ${contrastTransition.to}`}
                      className="inline-flex shrink-0 items-center gap-1 rounded-[6px] bg-surface-sc px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-ink-muted"
                      style={{ border: '1px solid var(--morph-hairline)' }}
                    >
                      <span>{contrastTransition.from}</span>
                      <span aria-hidden="true" className="text-ink-subtle">→</span>
                      <span className="text-[var(--morph-emerald-fg)]">{contrastTransition.to}</span>
                    </span>
                  )}
                  <ChevronDown
                    className={`h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-[120ms] ${
                      isExpanded ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.5}
                  />
                </button>

                <div className="flex items-center justify-between gap-2 pl-[14px]">
                  <span
                    className="min-w-0 truncate font-mono text-[11px] tabular-nums text-ink-subtle"
                    title={item.blastRadiusLabel || item.deltaSummary || item.targetLabel}
                  >
                    {item.blastRadiusLabel || item.deltaSummary || item.targetLabel}
                  </span>

                  {isAccepted ? (
                    <span className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-[#10B981]/12 px-2 text-[11px] font-medium tabular-nums text-[var(--morph-emerald-fg)]">
                      <Check className="h-3 w-3" strokeWidth={2.25} />
                      <span>{item.kind === 'live' ? 'Applied' : 'Queued'}</span>
                    </span>
                  ) : isDeclined ? (
                    <span className="inline-flex h-6 shrink-0 items-center gap-1 px-1.5 text-[11px] font-medium text-ink-subtle">
                      <X className="h-3 w-3" strokeWidth={1.5} />
                      <span>Declined</span>
                    </span>
                  ) : (
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeclineItem(item);
                        }}
                        className="morph-press inline-flex h-6 items-center rounded-full px-2 text-[12px] font-medium text-ink-subtle transition-colors duration-[120ms] hover:text-ink"
                      >
                        Decline
                      </button>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onAcceptItem(item);
                        }}
                        className="morph-press inline-flex h-6 items-center gap-1 rounded-full bg-[#2563EB] px-2.5 text-[12px] font-medium text-white transition-colors duration-[120ms] hover:opacity-90"
                      >
                        <span>Accept</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>

              <div
                className="morph-collapse"
                data-open={isExpanded ? 'true' : 'false'}
                {...(!isExpanded ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
              >
                <div className="morph-collapse-inner">
                  <div
                    className="space-y-2 border-t px-3 pb-3 pt-2.5"
                    style={{ borderColor: 'var(--morph-hairline)' }}
                  >
                    <p className="text-[12px] leading-relaxed text-ink-muted">{item.rationale}</p>

                    {item.kind === 'live' && (item.patch?.cssOverrides || item.fixItem?.cssOverrides) && (
                      <div className="space-y-1.5 rounded-[10px] bg-surface-sc px-2.5 py-2 font-mono text-[11px] tabular-nums text-ink-muted">
                        <div className="flex flex-wrap items-center gap-1">
                          {Object.entries(
                            item.patch?.cssOverrides ?? item.fixItem?.cssOverrides ?? {}
                          ).map(([k, v]) => (
                            <span
                              key={k}
                              className="rounded-[6px] bg-surface-sc-high px-1.5 py-0.5 text-ink"
                            >
                              {k}: {v}
                            </span>
                          ))}
                        </div>
                        {verifyNote && (
                          <div className="flex items-center gap-1 text-[11px] font-medium text-[var(--morph-emerald-fg)]">
                            <Check className="h-3 w-3" strokeWidth={2} />
                            <span>{verifyNote}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {item.kind === 'code' && item.card && (
                      <div className="space-y-1.5 rounded-[10px] bg-surface-sc px-2.5 py-2 text-[12px] leading-snug">
                        <div className="flex items-start gap-1.5 text-ink-muted">
                          <span className="shrink-0 font-mono text-[11px] font-medium uppercase text-ink-subtle">
                            Before
                          </span>
                          <span>{item.card.beforeStructure}</span>
                        </div>
                        <div className="flex items-start gap-1.5 text-ink">
                          <ArrowRight
                            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--morph-primary-fg)]"
                            strokeWidth={1.5}
                          />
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
                                className="inline-flex items-center gap-1 rounded-[6px] bg-surface-sc-high px-2 py-0.5 font-mono text-[11px] text-ink-muted hover:text-[var(--morph-primary-fg)]"
                              >
                                <FileCode2 className="h-3 w-3" strokeWidth={1.5} />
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

        {/* Single Decline all | Accept all (N) footer inside the spec sheet */}
        {pendingItems.length > 0 && (
          <div
            title="Keyboard: ↑/↓ spotlight · A accept · D decline · B blink · Shift+Enter accept all"
            className="flex items-center justify-between gap-2 bg-surface-sc-high px-3 py-2"
            style={{ borderColor: 'var(--morph-hairline)' }}
          >
            <button
              type="button"
              onClick={() => onDeclineAll(pendingItems)}
              className="morph-press inline-flex h-7 items-center rounded-full px-2.5 text-[12px] font-medium text-ink-subtle transition-colors duration-[120ms] hover:bg-surface-sc-highest hover:text-ink"
            >
              Decline all
            </button>
            <button
              type="button"
              onClick={() => onAcceptAll(pendingItems)}
              className="morph-press inline-flex h-7 items-center gap-1 rounded-full bg-[#2563EB] px-3 text-[12px] font-medium text-white transition-colors duration-[120ms] hover:opacity-90"
            >
              <Check className="h-3.5 w-3.5" strokeWidth={2} />
              <span>Accept all ({pendingItems.length})</span>
            </button>
          </div>
        )}
      </div>

      {anyDeclined && plan && (
        <p className="px-0.5 text-[11px] text-ink-subtle">
          Reply below (e.g. &ldquo;keep it minimal&rdquo;) to revise in place.
        </p>
      )}
    </div>
  );
};
