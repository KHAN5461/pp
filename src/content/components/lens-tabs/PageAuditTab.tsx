import React from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ListOrdered,
  LocateFixed,
  SlidersHorizontal,
  Wand2,
} from 'lucide-react';
import type { VisualAuditIssue, VisualScanSnapshot } from '../../../types/editor';
import type { DeepScanReport } from '../../../utils/deepScan';
import { buildAuditMarkdown } from '../../../utils/visualAnalyzer';

interface PageAuditTabProps {
  snapshot: VisualScanSnapshot;
  deepScan?: DeepScanReport | null;
  scanScore?: number | null;
  scanScoreDelta?: number | null;
  scanSynced?: boolean;
  focusableCount: number;
  unfixedAutoIssues: VisualAuditIssue[];
  appliedFixIds: string[];
  activeAuditIssueId: string | null;
  showTabOrder: boolean;
  onToggleTabOrder: () => void;
  onLocateIssue: (issue: VisualAuditIssue) => void;
  onApplyAuditFix: (issue: VisualAuditIssue) => void;
  onFixAllAuditIssues: (issues: VisualAuditIssue[]) => void;
  onEditInStudio?: (vreId: string, quickFix?: Record<string, string>, title?: string) => void;
  onCopyText: (text: string, label: string) => void;
}

export const PageAuditTab: React.FC<PageAuditTabProps> = ({
  snapshot,
  deepScan = null,
  scanScore = null,
  scanScoreDelta = null,
  scanSynced = false,
  focusableCount,
  unfixedAutoIssues,
  appliedFixIds,
  activeAuditIssueId,
  showTabOrder,
  onToggleTabOrder,
  onLocateIssue,
  onApplyAuditFix,
  onFixAllAuditIssues,
  onEditInStudio,
  onCopyText,
}) => (
  <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-surface-border bg-surface-elevated p-3">
      <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
        {scanScore !== null && (
          <span className="inline-flex items-center gap-1 rounded-md bg-surface-input px-2 py-0.5 font-mono text-[11px] font-bold">
            <span
              className={
                scanScore >= 85
                  ? 'text-emerald-400'
                  : scanScore >= 65
                  ? 'text-amber-400'
                  : 'text-rose-400'
              }
            >
              {scanScore}/100
            </span>
            {typeof scanScoreDelta === 'number' && scanScoreDelta !== 0 && (
              <span className={scanScoreDelta > 0 ? 'text-[10px] text-emerald-300' : 'text-[10px] text-rose-300'}>
                ({scanScoreDelta > 0 ? `+${scanScoreDelta}` : scanScoreDelta})
              </span>
            )}
          </span>
        )}
        <span>
          <strong className="font-mono text-emerald-400">
            {snapshot.contrastPassCount}/{snapshot.contrastTotalCount}
          </strong>{' '}
          WCAG AA
        </span>
        <span>
          <strong className="font-mono text-sky-400">{snapshot.h1BodyRatio}×</strong> H1/Body
        </span>
        <span>
          <strong className="font-mono text-amber-400">{snapshot.overflowCount}</strong> Overflows
        </span>
        {scanScore !== null && (
          <span className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[9.5px] text-ink-subtle">
            {scanSynced ? 'MCP Synced' : 'Local Scan'}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {focusableCount > 0 && (
          <button
            type="button"
            onClick={onToggleTabOrder}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
              showTabOrder
                ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                : 'border-surface-border bg-surface-input text-ink hover:bg-surface-hover'
            }`}
          >
            <ListOrdered className="h-3 w-3 text-sky-400" />
            <span>Tab Order ({focusableCount})</span>
          </button>
        )}
        {unfixedAutoIssues.length > 0 && (
          <button
            type="button"
            onClick={() => onFixAllAuditIssues(snapshot.auditIssues)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-blue-500"
          >
            <Wand2 className="h-3 w-3" />
            <span>Fix All ({unfixedAutoIssues.length})</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => onCopyText(buildAuditMarkdown(snapshot), 'Copied Page Audit Report')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap hover:bg-surface-hover"
        >
          <Copy className="h-3 w-3" />
          <span>Copy Report</span>
        </button>
      </div>
    </div>

    {deepScan && (
      <div className="grid grid-cols-2 gap-2 rounded-xl border border-surface-border bg-surface-elevated p-2.5 text-[10px] sm:grid-cols-4">
        <div className="rounded-lg bg-surface-input px-2.5 py-1.5">
          <div className="text-ink-subtle">Web Vitals</div>
          <div className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
            {deepScan.vitals.fcpMs !== null ? `FCP ${deepScan.vitals.fcpMs}ms` : 'FCP —'} ·{' '}
            {deepScan.vitals.lcpMs !== null ? `LCP ${deepScan.vitals.lcpMs}ms` : 'LCP —'}
          </div>
          <div className="font-mono text-[9.5px] text-ink-muted tabular-nums">
            JS {deepScan.vitals.jsKb}KB · CSS {deepScan.vitals.cssKb}KB
          </div>
        </div>
        <div className="rounded-lg bg-surface-input px-2.5 py-1.5">
          <div className="text-ink-subtle">Images ({deepScan.images.total})</div>
          <div className="mt-0.5 font-mono font-semibold tabular-nums">
            <span className={deepScan.images.broken > 0 ? 'text-rose-400' : 'text-emerald-400'}>
              {deepScan.images.broken} broken
            </span>
            {' · '}
            <span className={deepScan.images.missingAlt > 0 ? 'text-amber-400' : 'text-ink-muted'}>
              {deepScan.images.missingAlt} no alt
            </span>
          </div>
          <div className="font-mono text-[9.5px] text-ink-muted tabular-nums">
            {deepScan.images.unsized} unsized
          </div>
        </div>
        <div className="rounded-lg bg-surface-input px-2.5 py-1.5">
          <div className="text-ink-subtle">SEO & Meta</div>
          <div className="mt-0.5 font-mono font-semibold tabular-nums">
            <span className={deepScan.seo.lang ? 'text-emerald-400' : 'text-amber-400'}>
              lang:{deepScan.seo.lang || 'missing'}
            </span>
          </div>
          <div className="font-mono text-[9.5px] text-ink-muted">
            desc:{deepScan.seo.hasDescription ? 'ok' : 'no'} · og:{deepScan.seo.hasOgImage ? 'ok' : 'no'}
          </div>
        </div>
        <div className="rounded-lg bg-surface-input px-2.5 py-1.5">
          <div className="text-ink-subtle">DOM & Links</div>
          <div className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
            {deepScan.domNodeCount} nodes
          </div>
          <div className="font-mono text-[9.5px] text-ink-muted tabular-nums">
            {deepScan.links.deadHash} dead # · {deepScan.duplicateIds.length} dup IDs
          </div>
        </div>
      </div>
    )}

    {snapshot.auditIssues.length === 0 ? (
      <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-5 text-center">
        <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-400" />
        <p className="mt-2 text-[12px] font-semibold">All automated contrast, overflow, and tap-target checks passed.</p>
      </div>
    ) : (
      <div className="space-y-2">
        {snapshot.auditIssues.map((issue, idx) => {
          const isFixed = appliedFixIds.includes(issue.id);
          const isSelected = activeAuditIssueId === issue.id;
          return (
            <div
              key={issue.id}
              className={`flex flex-col gap-2.5 rounded-xl border p-3 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                isSelected
                  ? 'border-blue-500 bg-blue-500/10'
                  : 'border-surface-border bg-surface-elevated'
              }`}
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white ${
                    issue.severity === 'high'
                      ? 'bg-rose-500'
                      : issue.severity === 'medium'
                      ? 'bg-amber-500'
                      : 'bg-sky-600'
                  }`}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[12px] font-semibold">{issue.title}</span>
                    {issue.componentName && (
                      <span className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                        &lt;{issue.componentName} /&gt;
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] text-ink-muted">{issue.detail}</p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-1.5">
                {issue.vreId && (
                  <button
                    type="button"
                    onClick={() => onLocateIssue(issue)}
                    className="inline-flex items-center gap-1 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap hover:bg-surface-hover"
                  >
                    <LocateFixed className="h-3 w-3 text-sky-400" />
                    <span>Locate</span>
                  </button>
                )}
                {issue.quickFix && issue.vreId && (
                  <button
                    type="button"
                    onClick={() => onApplyAuditFix(issue)}
                    disabled={isFixed}
                    className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                      isFixed
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-blue-600 text-white hover:bg-blue-500'
                    }`}
                  >
                    <Check className="h-3 w-3" />
                    <span>{isFixed ? 'Fixed Live' : 'Preview Fix'}</span>
                  </button>
                )}
                {issue.vreId && onEditInStudio && (
                  <button
                    type="button"
                    onClick={() => onEditInStudio(issue.vreId!, issue.quickFix, issue.title)}
                    className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-300 whitespace-nowrap hover:bg-violet-500/25"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span>Edit in Studio</span>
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
