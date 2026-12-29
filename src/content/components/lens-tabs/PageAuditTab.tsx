import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  FileJson2,
  Flame,
  ListOrdered,
  LocateFixed,
  SlidersHorizontal,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { VisualAuditIssue, VisualScanSnapshot } from '../../../types/editor';
import { computeScanScore, type DeepScanReport } from '../../../utils/deepScan';
import {
  buildAiUxJsonPrompt,
  scanComponentInventory,
  scanUxStructure,
} from '../../../utils/uxTaxonomy';
import { buildAuditMarkdown } from '../../../core/tokens/visualAnalyzer';
import { UxStructurePanel } from './UxStructurePanel';
import { AUDIT_SUBTAB_ICONS } from '../../icons';
import type { HoverHighlightTarget } from '../../../utils/hoverHighlight';
import type { AttentionHeatmapResult, VonRestorffFinding } from '../../../core/audit/attentionHeatmap';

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
  showAttentionHeatmap?: boolean;
  attentionHeatmap?: AttentionHeatmapResult | null;
  onToggleAttentionHeatmap?: () => void;
  onFixAttentionFocus?: (finding: VonRestorffFinding) => void;
  onLocateIssue: (issue: VisualAuditIssue) => void;
  onLocateElement?: (vreId: string) => void;
  onHoverElement?: (target: HoverHighlightTarget | null) => void;
  onApplyAuditFix: (issue: VisualAuditIssue) => void;
  onFixAllAuditIssues: (issues: VisualAuditIssue[]) => void;
  onEditInStudio?: (vreId: string, quickFix?: Record<string, string>, title?: string) => void;
  onRunAiDesignReview?: () => void;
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
  showAttentionHeatmap = false,
  attentionHeatmap = null,
  onToggleAttentionHeatmap,
  onFixAttentionFocus,
  onLocateIssue,
  onLocateElement,
  onHoverElement,
  onApplyAuditFix,
  onFixAllAuditIssues,
  onEditInStudio,
  onRunAiDesignReview,
  onCopyText,
}) => {
  const [auditView, setAuditView] = useState<'issues' | 'structure'>('issues');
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

  return (
  <div className="min-w-0 space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-1.5">
      <div
        role="tablist"
        aria-label="Audit view mode"
        className="inline-flex shrink-0 gap-1 rounded-full bg-surface-sc-high p-0.5 text-[11px]"
      >
        {(
          [
            ['issues', `Issues (${remainingIssues.length})`],
            ['structure', 'IA & Flow'],
          ] as const
        ).map(([id, label]) => {
          const SubIcon = AUDIT_SUBTAB_ICONS[id];
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={auditView === id}
              onClick={() => setAuditView(id)}
              className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium whitespace-nowrap transition-colors ${
                auditView === id ? 'bg-surface-sc-lowest text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <SubIcon className="h-3 w-3 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>
      <span className="truncate text-[11px] text-ink-subtle">
        {auditView === 'structure'
          ? 'Landmarks, headings & flow'
          : 'Contrast, layout & a11y'}
      </span>
    </div>

    {auditView === 'structure' ? (
      <UxStructurePanel
        snapshot={snapshot}
        deepScan={deepScan}
        scanScore={liveScore}
        onLocateElement={(vreId) => {
          if (onLocateElement) onLocateElement(vreId);
        }}
        onHoverElement={onHoverElement}
        onCopyText={onCopyText}
      />
    ) : (
    <>
    <div className="space-y-2.5 rounded-2xl bg-surface-sc-low p-3 ring-1 ring-outline-variant/65">
      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[11px] tabular-nums">
        <div className="flex flex-wrap items-center gap-1.5">
        {liveScore !== null && (
          <span
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-[11px] font-bold ${
              typeof displayDelta === 'number' && displayDelta > 0
                ? 'bg-[#10B981]/15 text-[#10B981]'
                : 'bg-surface-sc-high'
            }`}
          >
            {scanScore !== null && liveScore !== scanScore && (
              <>
                <span className="text-[11px] font-medium text-ink-subtle">{scanScore}</span>
                <span className="text-[11px] text-ink-subtle">→</span>
              </>
            )}
            <span
              className={
                liveScore >= 85
                  ? 'text-[#10B981]'
                  : liveScore >= 65
                  ? 'text-amber-400'
                  : 'text-rose-400'
              }
            >
              {liveScore}/100
            </span>
            {typeof displayDelta === 'number' && displayDelta !== 0 && (
              <span className={displayDelta > 0 ? 'text-[11px] text-[#10B981]' : 'text-[11px] text-rose-300'}>
                ({displayDelta > 0 ? `+${displayDelta}` : displayDelta})
              </span>
            )}
          </span>
        )}
        <span className="rounded-full bg-surface-sc-high px-2 py-0.5">
          <strong className="font-mono text-emerald-400">
            {Math.min(snapshot.contrastTotalCount, snapshot.contrastPassCount + fixedContrastCount)}/{snapshot.contrastTotalCount}
          </strong>{' '}
          AA
        </span>
        <span className="rounded-full bg-surface-sc-high px-2 py-0.5">
          <strong className="font-mono text-sky-400">{snapshot.h1BodyRatio}×</strong> H1/Body
        </span>
        <span className="rounded-full bg-surface-sc-high px-2 py-0.5">
          <strong className="font-mono text-amber-400">{Math.max(0, snapshot.overflowCount - fixedOverflowCount)}</strong> Overflow
        </span>
        </div>
        {liveScore !== null && (
          <span className="shrink-0 rounded-full bg-surface-sc-high px-2 py-0.5 font-mono text-[11px] text-ink-subtle">
            {scanSynced ? 'MCP' : 'Local'}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-1.5 border-t border-outline-variant/50 pt-2">
        {focusableCount > 0 && (
          <button
            type="button"
            onClick={onToggleTabOrder}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
              showTabOrder
                ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-500/40'
                : 'bg-surface-sc-high text-ink hover:bg-surface-sc-highest'
            }`}
          >
            <ListOrdered className="h-3 w-3 text-sky-400" />
            <span>Tab ({focusableCount})</span>
          </button>
        )}
        {onToggleAttentionHeatmap && (
          <button
            type="button"
            aria-pressed={showAttentionHeatmap}
            onClick={onToggleAttentionHeatmap}
            className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
              showAttentionHeatmap
                ? 'bg-rose-500/20 text-rose-300 ring-1 ring-rose-500/40'
                : 'bg-surface-sc-high text-ink hover:bg-surface-sc-highest'
            }`}
          >
            <Flame className="h-3 w-3 text-amber-400" />
            <span>Attention Check</span>
          </button>
        )}
        {unfixedAutoIssues.length > 0 && (
          <button
            type="button"
            onClick={() => onFixAllAuditIssues(snapshot.auditIssues)}
            className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap transition-colors hover:bg-primary-hover"
          >
            <Wand2 className="h-3 w-3" />
            <span>Fix All ({unfixedAutoIssues.length})</span>
          </button>
        )}
        {onRunAiDesignReview && (
          <button
            type="button"
            onClick={onRunAiDesignReview}
            aria-label="Open audit findings in Ask Morph"
            className="inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-1 text-[11px] font-medium text-ink ring-1 ring-outline-variant/60 whitespace-nowrap transition-colors hover:bg-surface-sc-highest"
          >
            <Sparkles className="h-3 w-3 text-[#2563EB]" />
            <span>Open in Ask Morph</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => {
            try {
              const inventory = scanComponentInventory(document);
              const structure = scanUxStructure(document);
              const payload = buildAiUxJsonPrompt({
                url: snapshot.url,
                title: snapshot.title,
                viewport: { width: window.innerWidth, height: window.innerHeight },
                healthScore: scanScore,
                contrastPass: snapshot.contrastPassCount,
                contrastTotal: snapshot.contrastTotalCount,
                overflowCount: snapshot.overflowCount,
                h1BodyRatio: snapshot.h1BodyRatio,
                auditIssues: snapshot.auditIssues,
                deepScan: deepScan
                  ? {
                      domNodeCount: deepScan.domNodeCount,
                      fontsLoaded: deepScan.fonts.loaded,
                      images: deepScan.images,
                      links: deepScan.links,
                      duplicateIds: deepScan.duplicateIds,
                      seo: {
                        lang: deepScan.seo.lang,
                        hasDescription: deepScan.seo.hasDescription,
                        hasCanonical: deepScan.seo.hasCanonical,
                        hasOgTitle: deepScan.seo.hasOgTitle,
                        hasOgImage: deepScan.seo.hasOgImage,
                      },
                      vitals: {
                        ttfbMs: deepScan.vitals.ttfbMs,
                        fcpMs: deepScan.vitals.fcpMs,
                        lcpMs: deepScan.vitals.lcpMs,
                        jsKb: deepScan.vitals.jsKb,
                        cssKb: deepScan.vitals.cssKb,
                      },
                    }
                  : null,
                inventory,
                structure,
              });
              onCopyText(JSON.stringify(payload, null, 2), 'Copied AI-ready UX JSON prompt');
            } catch {
              onCopyText('{"error":"Failed to build UX JSON"}', 'Could not export JSON');
            }
          }}
          className="inline-flex items-center gap-1 rounded-full bg-primary-container/55 px-2.5 py-1 text-[11px] font-medium text-on-primary-container whitespace-nowrap transition-colors hover:bg-primary-container/80"
        >
          <FileJson2 className="h-3 w-3" />
          <span>AI JSON</span>
        </button>
        <button
          type="button"
          onClick={() => onCopyText(buildAuditMarkdown(snapshot), 'Copied Page Audit Report')}
          className="inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap transition-colors hover:bg-surface-sc-highest"
        >
          <Copy className="h-3 w-3" />
          <span>Report</span>
        </button>
      </div>
    </div>

    {showAttentionHeatmap && attentionHeatmap && (
      <div
        className={`rounded-2xl p-3 text-[11px] ring-1 ${
          attentionHeatmap.finding.detected
            ? 'bg-amber-500/10 ring-amber-500/35'
            : 'bg-emerald-500/10 ring-emerald-500/35'
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 font-semibold text-ink">
              <Flame
                className={`h-3.5 w-3.5 shrink-0 ${
                  attentionHeatmap.finding.detected ? 'text-amber-400' : 'text-[#10B981]'
                }`}
              />
              <span>{attentionHeatmap.finding.title}</span>
              <span className="rounded-full bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
                {attentionHeatmap.elapsedMs}ms
              </span>
            </div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
              {attentionHeatmap.finding.detail}
            </p>
          </div>
          {attentionHeatmap.finding.detected &&
            attentionHeatmap.finding.suggestedFix &&
            onFixAttentionFocus && (
              <button
                type="button"
                onClick={() => onFixAttentionFocus(attentionHeatmap.finding)}
                className="shrink-0 inline-flex items-center gap-1 rounded-full bg-[#10B981] px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap transition-colors hover:bg-[#059669]"
              >
                <Wand2 className="h-3 w-3" />
                <span>Fix Focus</span>
              </button>
            )}
        </div>
      </div>
    )}

    {deepScan && (
      <div className="grid grid-cols-2 gap-2 rounded-2xl bg-surface-sc-low p-2.5 text-[11px] ring-1 ring-outline-variant/65">
        <div className="rounded-lg bg-surface-input px-2.5 py-1.5">
          <div className="text-ink-subtle">Web Vitals</div>
          <div className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
            {deepScan.vitals.fcpMs !== null ? `FCP ${deepScan.vitals.fcpMs}ms` : 'FCP —'} ·{' '}
            {deepScan.vitals.lcpMs !== null ? `LCP ${deepScan.vitals.lcpMs}ms` : 'LCP —'}
          </div>
          <div className="font-mono text-[11px] text-ink-muted tabular-nums">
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
          <div className="font-mono text-[11px] text-ink-muted tabular-nums">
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
          <div className="font-mono text-[11px] text-ink-muted">
            desc:{deepScan.seo.hasDescription ? 'ok' : 'no'} · og:{deepScan.seo.hasOgImage ? 'ok' : 'no'}
          </div>
        </div>
        <div className="rounded-lg bg-surface-input px-2.5 py-1.5">
          <div className="text-ink-subtle">DOM & Links</div>
          <div className="mt-0.5 font-mono font-semibold text-ink tabular-nums">
            {deepScan.domNodeCount} nodes
          </div>
          <div className="font-mono text-[11px] text-ink-muted tabular-nums">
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
      <div onMouseLeave={() => onHoverElement?.(null)} className="space-y-2">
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
              className={`flex flex-col gap-2.5 rounded-2xl p-3 transition-colors ring-1 ${
                isSelected
                  ? 'bg-primary-container/25 ring-primary/60'
                  : 'bg-surface-sc-low ring-outline-variant/65 hover:ring-primary/40'
              }`}
            >
              <div className="flex min-w-0 items-start gap-2.5">
                <span
                  className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-bold text-white ${
                    issue.severity === 'high'
                      ? 'bg-rose-500'
                      : issue.severity === 'medium'
                      ? 'bg-amber-500'
                      : 'bg-sky-600'
                  }`}
                >
                  {idx + 1}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-semibold leading-snug text-ink">{issue.title}</span>
                    {issue.componentName && (
                      <span className="rounded-full bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                        &lt;{issue.componentName} /&gt;
                      </span>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">{issue.detail}</p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 border-t border-outline-variant/50 pt-2">
                {issue.vreId && (
                  <button
                    type="button"
                    onClick={() => onLocateIssue(issue)}
                    className="inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap transition-colors hover:bg-surface-sc-highest"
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
                    className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                      isFixed
                        ? 'bg-emerald-500/20 text-emerald-400'
                        : 'bg-primary text-white hover:bg-primary-hover'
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
                    className="ml-auto inline-flex items-center gap-1 rounded-full bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-300 whitespace-nowrap transition-colors hover:bg-violet-500/25"
                  >
                    <SlidersHorizontal className="h-3 w-3" />
                    <span>Edit</span>
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    )}
    </>
    )}
  </div>
  );
};
