import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  Flame,
  ListOrdered,
  LocateFixed,
  MoreHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { VisualAuditIssue, VisualScanSnapshot } from '../../../types/editor';
import { computeScanScore, type DeepScanReport } from '../../../utils/deepScan';
import { buildAuditMarkdown } from '../../../core/tokens/visualAnalyzer';
import type { HoverHighlightTarget } from '../../../utils/hoverHighlight';
import type { AttentionHeatmapResult, VonRestorffFinding } from '../../../core/audit/attentionHeatmap';

interface PageAuditTabProps {
  snapshot: VisualScanSnapshot;
  deepScan?: DeepScanReport | null;
  scanScore?: number | null;
  scanScoreDelta?: number | null;
  focusableCount: number;
  unfixedAutoIssues: VisualAuditIssue[];
  appliedFixIds: string[];
  activeAuditIssueId: string | null;
  showTabOrder: boolean;
  theme?: 'dark' | 'light';
  onToggleTabOrder: () => void;
  showAttentionHeatmap?: boolean;
  attentionHeatmap?: AttentionHeatmapResult | null;
  onToggleAttentionHeatmap?: () => void;
  onFixAttentionFocus?: (finding: VonRestorffFinding) => void;
  onLocateIssue: (issue: VisualAuditIssue) => void;
  onHoverElement?: (target: HoverHighlightTarget | null) => void;
  onApplyAuditFix: (issue: VisualAuditIssue) => void;
  onFixAllAuditIssues: (issues: VisualAuditIssue[]) => void;
  onRunAiDesignReview?: () => void;
  onCopyText: (text: string, label: string) => void;
}

export function getAuditScoreToneClass(score: number | null): string {
  if (score === null) return 'text-ink-muted';
  if (score >= 85) return 'text-[var(--morph-emerald-fg)]';
  if (score >= 65) return 'text-[var(--morph-warning-fg)]';
  return 'text-[var(--morph-danger-fg)]';
}

export const PageAuditTab: React.FC<PageAuditTabProps> = ({
  snapshot,
  deepScan = null,
  scanScore = null,
  scanScoreDelta = null,
  focusableCount,
  unfixedAutoIssues,
  appliedFixIds,
  activeAuditIssueId,
  showTabOrder,
  theme = 'dark',
  onToggleTabOrder,
  showAttentionHeatmap = false,
  attentionHeatmap = null,
  onToggleAttentionHeatmap,
  onFixAttentionFocus,
  onLocateIssue,
  onHoverElement,
  onApplyAuditFix,
  onFixAllAuditIssues,
  onRunAiDesignReview,
  onCopyText,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      const node = menuRef.current;
      if (!node) return;
      const inside =
        typeof e.composedPath === 'function'
          ? e.composedPath().includes(node)
          : e.target instanceof Node && node.contains(e.target);
      if (!inside) setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [menuOpen]);

  const remainingIssues = snapshot.auditIssues.filter((i) => !appliedFixIds.includes(i.id));
  const fixedIssues = snapshot.auditIssues.filter((i) => appliedFixIds.includes(i.id));
  const fixedContrastCount = fixedIssues.filter((i) => i.category === 'contrast').length;
  const fixedOverflowCount = fixedIssues.filter((i) => i.category === 'overflow').length;
  const liveScore =
    scanScore !== null && fixedIssues.length > 0 && deepScan
      ? computeScanScore(
          {
            ...snapshot,
            auditIssues: remainingIssues,
            contrastPassCount: Math.min(
              snapshot.contrastTotalCount,
              snapshot.contrastPassCount + fixedContrastCount
            ),
            overflowCount: Math.max(0, snapshot.overflowCount - fixedOverflowCount),
          },
          deepScan
        )
      : scanScore;
  const displayDelta =
    liveScore !== null && scanScore !== null && liveScore !== scanScore
      ? liveScore - scanScore
      : scanScoreDelta;

  const aaPass = Math.min(
    snapshot.contrastTotalCount,
    snapshot.contrastPassCount + fixedContrastCount
  );
  const overflowLeft = Math.max(0, snapshot.overflowCount - fixedOverflowCount);
  const isLight = theme === 'light';

  const scoreToneClass = getAuditScoreToneClass(liveScore);

  return (
    <div className="min-w-0 space-y-4">
      {/* Top Summary Strip + Single Action Row */}
      <section
        className="rounded-[12px] bg-surface-sc-high"
        style={{ border: '1px solid var(--morph-hairline)' }}
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2.5">
          <div className="flex items-baseline gap-1.5 tabular-nums">
            <span className={`text-[13px] font-semibold tracking-[-0.01em] ${scoreToneClass}`}>
              {liveScore !== null ? `${liveScore}/100` : '—'}
            </span>
            {typeof displayDelta === 'number' && displayDelta !== 0 && (
              <span
                className={`text-[11px] font-medium ${
                  displayDelta > 0
                    ? 'text-[var(--morph-emerald-fg)]'
                    : 'text-[var(--morph-danger-fg)]'
                }`}
              >
                {displayDelta > 0 ? `+${displayDelta}` : displayDelta}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2.5 text-[11px] text-ink-muted tabular-nums">
            <span>
              <strong className="font-semibold text-ink">
                {aaPass}/{snapshot.contrastTotalCount}
              </strong>{' '}
              AA
            </span>
            <span>
              <strong className="font-semibold text-ink">{snapshot.h1BodyRatio}×</strong> H1
            </span>
            <span>
              <strong
                className={`font-semibold ${
                  overflowLeft > 0 ? 'text-[var(--morph-warning-fg)]' : 'text-ink'
                }`}
              >
                {overflowLeft}
              </strong>{' '}
              Ovf
            </span>
          </div>
        </div>

        <div
          className="flex flex-wrap items-center gap-1 px-2 py-2"
          style={{ borderTop: '1px solid var(--morph-hairline)' }}
        >
          {onToggleAttentionHeatmap && (
            <button
              type="button"
              aria-pressed={showAttentionHeatmap}
              onClick={onToggleAttentionHeatmap}
              className={`inline-flex h-8 min-w-0 flex-1 items-center justify-center gap-1 rounded-[8px] px-1.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-[120ms] morph-ease ${
                showAttentionHeatmap
                  ? 'bg-amber-500/15 text-[var(--morph-warning-fg)]'
                  : 'text-ink hover:bg-surface-sc-highest'
              }`}
            >
              <Flame className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span className="truncate">Attention</span>
            </button>
          )}

          {unfixedAutoIssues.length > 0 && (
            <button
              type="button"
              onClick={() => onFixAllAuditIssues(snapshot.auditIssues)}
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-[8px] bg-[#2563EB] px-2 text-[11px] font-medium text-white whitespace-nowrap transition-colors duration-[120ms] morph-ease hover:bg-[#1D4ED8]"
            >
              <Wand2 className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
              <span>Fix All</span>
            </button>
          )}

          {onRunAiDesignReview && (
            <button
              type="button"
              onClick={onRunAiDesignReview}
              title="Open audit findings in Ask Morph"
              aria-label="Open in Ask Morph"
              className="inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-[8px] px-1.5 text-[11px] font-medium text-ink whitespace-nowrap transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest"
            >
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--morph-primary-fg)]" strokeWidth={1.5} />
              <span>Ask Morph</span>
            </button>
          )}

          <div ref={menuRef} className="relative shrink-0">
            <button
              type="button"
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              aria-label="More audit actions"
              onClick={() => setMenuOpen((v) => !v)}
              className="flex h-8 w-7 items-center justify-center rounded-[8px] text-ink-muted transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest hover:text-ink"
            >
              <MoreHorizontal className="h-4 w-4" strokeWidth={1.5} />
            </button>

            {menuOpen && (
                <div
                  role="menu"
                  data-theme={isLight ? 'light' : 'dark'}
                  className="morph-surface morph-popover-enter absolute right-0 top-full z-30 mt-1.5 w-44 overflow-hidden rounded-[12px] py-1 shadow-xl"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onToggleTabOrder();
                    }}
                    className="flex h-8 w-full items-center justify-between gap-2 px-3 text-left text-[12px] text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
                  >
                    <span className="inline-flex items-center gap-2">
                      <ListOrdered className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.5} />
                      <span>Tab Order</span>
                    </span>
                    <span className="text-[11px] tabular-nums text-ink-muted">
                      {showTabOrder ? 'On' : focusableCount}
                    </span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      onCopyText(buildAuditMarkdown(snapshot), 'Copied Audit Markdown');
                    }}
                    className="flex h-8 w-full items-center gap-2 px-3 text-left text-[12px] text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest"
                  >
                    <Copy className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.5} />
                    <span>Copy Audit MD</span>
                  </button>
                </div>
              )}
          </div>
        </div>
      </section>

      {/* Attention Check Result (only visible when active) */}
      {showAttentionHeatmap && attentionHeatmap && (
        <section
          className="flex items-start justify-between gap-3 rounded-[12px] bg-surface-sc-high px-3 py-2.5"
          style={{ border: '1px solid var(--morph-hairline)' }}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[12px] font-medium text-ink">
              <Flame
                className={`h-3.5 w-3.5 shrink-0 ${
                  attentionHeatmap.finding.detected
                    ? 'text-[var(--morph-warning-fg)]'
                    : 'text-[var(--morph-emerald-fg)]'
                }`}
                strokeWidth={1.5}
              />
              <span className="truncate">{attentionHeatmap.finding.title}</span>
            </div>
            <p className="mt-0.5 text-[11px] leading-snug text-ink-muted">
              {attentionHeatmap.finding.detail}
            </p>
          </div>
          {attentionHeatmap.finding.detected &&
            attentionHeatmap.finding.suggestedFix &&
            onFixAttentionFocus && (
              <button
                type="button"
                onClick={() => onFixAttentionFocus(attentionHeatmap.finding)}
                className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[8px] bg-[var(--morph-emerald-btn)] px-2.5 text-[11px] font-medium text-white transition-colors duration-[120ms] hover:bg-[var(--morph-emerald-btn-hover)]"
              >
                <Wand2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                <span>Fix</span>
              </button>
            )}
        </section>
      )}

      {/* Flat Hairline-Separated Issue List */}
      <section className="space-y-2">
        <div className="flex items-center justify-between px-0.5">
          <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Issues</h3>
          <span className="text-[11px] text-ink-muted tabular-nums">
            {remainingIssues.length} open
          </span>
        </div>

        {snapshot.auditIssues.length === 0 ? (
          <div
            className="flex items-center gap-2.5 rounded-[12px] bg-surface-sc-high px-3.5 py-4 text-[12px] text-ink"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--morph-emerald-fg)]" strokeWidth={1.5} />
            <span>Contrast, spacing, and tap-target checks all pass.</span>
          </div>
        ) : (
          <div
            onMouseLeave={() => onHoverElement?.(null)}
            className="overflow-hidden rounded-[12px] bg-surface-sc-high"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            {snapshot.auditIssues.map((issue, idx) => {
              const isFixed = appliedFixIds.includes(issue.id);
              const isSelected = activeAuditIssueId === issue.id;
              return (
                <div
                  key={issue.id}
                  onMouseEnter={() => {
                    if (issue.vreId) {
                      onHoverElement?.({
                        vreId: issue.vreId,
                        label: issue.title,
                        meta: issue.severity,
                      });
                    }
                  }}
                  style={idx > 0 ? { borderTop: '1px solid var(--morph-hairline)' } : undefined}
                  className={`group flex items-center gap-2.5 px-3 py-2.5 transition-colors duration-[120ms] morph-ease ${
                    isSelected ? 'bg-surface-sc-highest' : 'hover:bg-surface-sc-highest'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 shrink-0 rounded-full ${
                      isFixed
                        ? 'bg-[#10B981]'
                        : issue.severity === 'high'
                          ? 'bg-rose-500'
                          : issue.severity === 'medium'
                            ? 'bg-amber-500'
                            : 'bg-ink-subtle'
                    }`}
                  />

                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[12px] font-medium leading-snug text-ink">
                      {issue.title}
                    </div>
                    <div className="truncate text-[11px] leading-snug text-ink-muted">
                      {issue.componentName ? `<${issue.componentName} /> · ` : ''}
                      {issue.detail}
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {issue.vreId && (
                      <button
                        type="button"
                        onClick={() => onLocateIssue(issue)}
                        title="Locate on page"
                        aria-label={`Locate ${issue.title}`}
                        className="flex h-7 w-7 items-center justify-center rounded-[8px] text-ink-muted opacity-0 transition-opacity duration-[120ms] hover:bg-surface-sc hover:text-ink group-hover:opacity-100 focus-visible:opacity-100"
                      >
                        <LocateFixed className="h-3.5 w-3.5" strokeWidth={1.5} />
                      </button>
                    )}

                    {issue.quickFix && issue.vreId && (
                      <button
                        type="button"
                        onClick={() => onApplyAuditFix(issue)}
                        disabled={isFixed}
                        className={`inline-flex h-7 items-center gap-1 rounded-[8px] px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors duration-[120ms] morph-ease ${
                          isFixed
                            ? 'bg-[#10B981]/15 text-[var(--morph-emerald-fg)]'
                            : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
                        }`}
                      >
                        {isFixed ? (
                          <>
                            <Check className="h-3 w-3" strokeWidth={1.75} />
                            <span>Fixed</span>
                          </>
                        ) : (
                          <span>Fix</span>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
