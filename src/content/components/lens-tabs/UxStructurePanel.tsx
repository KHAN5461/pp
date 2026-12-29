import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Copy,
  Download,
  FileJson2,
  GitBranch,
  List,
  LocateFixed,
  Network,
  RefreshCw,
} from 'lucide-react';
import type { VisualScanSnapshot } from '../../../types/editor';
import type { DeepScanReport } from '../../../utils/deepScan';
import { downloadFile } from '../../../utils/download';
import {
  buildAiUxJsonPrompt,
  buildUxChecklistMarkdown,
  scanComponentInventory,
  scanUxStructure,
} from '../../../utils/uxTaxonomy';
import { Landmark, ListTree } from 'lucide-react';
import { MorphEmptyState } from '../ui/MorphEmptyState';
import type { HoverHighlightTarget } from '../../../utils/hoverHighlight';
import { IaTreeMapView } from './IaTreeMapView';

interface UxStructurePanelProps {
  snapshot?: VisualScanSnapshot;
  deepScan?: DeepScanReport | null;
  scanScore?: number | null;
  onLocateElement: (vreId: string) => void;
  onHoverElement?: (target: HoverHighlightTarget | null) => void;
  onCopyText: (text: string, label: string) => void;
}

export const UxStructurePanel: React.FC<UxStructurePanelProps> = ({
  snapshot,
  deepScan = null,
  scanScore = null,
  onLocateElement,
  onHoverElement,
  onCopyText,
}) => {
  const [scanTick, setScanTick] = useState(0);
  const [viewMode, setViewMode] = useState<'list' | 'treemap'>('treemap');

  const structure = useMemo(() => {
    if (typeof document === 'undefined') {
      return {
        iaNodes: [],
        headings: [],
        headingWarnings: [],
        flowSteps: [],
        landmarkCount: 0,
        navLinkCount: 0,
      };
    }
    return scanUxStructure(document);
  }, [scanTick]);

  const handleCopyChecklist = () => {
    const inventory = scanComponentInventory(document);
    const md = buildUxChecklistMarkdown(inventory, structure, window.location.href);
    onCopyText(md, 'Copied UX Structure & IA Checklist');
  };

  const buildJsonPayload = () => {
    const inventory = scanComponentInventory(document);
    const payload = buildAiUxJsonPrompt({
      url: snapshot?.url || window.location.href,
      title: snapshot?.title || document.title || 'Untitled Page',
      viewport: { width: window.innerWidth, height: window.innerHeight },
      healthScore: scanScore,
      contrastPass: snapshot?.contrastPassCount ?? 0,
      contrastTotal: snapshot?.contrastTotalCount ?? 0,
      overflowCount: snapshot?.overflowCount ?? 0,
      h1BodyRatio: snapshot?.h1BodyRatio ?? 0,
      auditIssues: snapshot?.auditIssues ?? [],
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
    return JSON.stringify(payload, null, 2);
  };

  const handleCopyAiJson = () => {
    try {
      const json = buildJsonPayload();
      onCopyText(json, 'Copied AI-ready UX JSON prompt');
    } catch {
      onCopyText('{"error":"Failed to serialize UX analysis"}', 'Could not export JSON');
    }
  };

  const handleDownloadAiJson = () => {
    try {
      const json = buildJsonPayload();
      downloadFile('morph-ux-analysis.json', json, 'application/json');
      onCopyText(json, 'Downloaded morph-ux-analysis.json');
    } catch {
      onCopyText('{"error":"Failed to export UX analysis"}', 'Could not download JSON');
    }
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 rounded-2xl bg-surface-sc-low p-3 ring-1 ring-outline-variant/65">
        <div className="flex flex-wrap items-center gap-2 text-[11px] tabular-nums text-ink-muted">
          <span className="rounded-full bg-surface-sc-high/80 px-2 py-0.5">
            <strong className="font-mono text-ink">{structure.landmarkCount}</strong> landmarks
          </span>
          <span className="rounded-full bg-surface-sc-high/80 px-2 py-0.5">
            <strong className="font-mono text-ink">{structure.navLinkCount}</strong> links
          </span>
          <span className="rounded-full bg-surface-sc-high/80 px-2 py-0.5">
            <strong
              className={`font-mono ${
                structure.headingWarnings.length > 0 ? 'text-amber-400' : 'text-emerald-400'
              }`}
            >
              {structure.headings.length}
            </strong>{' '}
            headings
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 border-t border-outline-variant/50 pt-2">
          {/* Compact List vs IA Tree Map switcher */}
          <div
            role="tablist"
            aria-label="IA visualization mode"
            className="inline-flex rounded-full bg-surface-sc-high/85 p-0.5 text-[11px]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'treemap'}
              onClick={() => setViewMode('treemap')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium whitespace-nowrap transition-colors ${
                viewMode === 'treemap' ? 'bg-surface-sc-lowest text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Network className="h-3 w-3" />
              <span>Tree</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'list'}
              onClick={() => setViewMode('list')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium whitespace-nowrap transition-colors ${
                viewMode === 'list' ? 'bg-surface-sc-lowest text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <List className="h-3 w-3" />
              <span>List</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleCopyAiJson}
            className="ml-auto inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap transition-colors hover:bg-primary-hover"
          >
            <FileJson2 className="h-3 w-3" />
            <span>AI JSON</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadAiJson}
            aria-label="Download UX analysis JSON"
            title="Download morph-ux-analysis.json"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface-sc-high text-ink-muted transition-colors hover:bg-surface-sc-highest hover:text-ink"
          >
            <Download className="h-3 w-3" />
          </button>

          <button
            type="button"
            onClick={handleCopyChecklist}
            title="Copy Markdown UX checklist"
            className="inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap transition-colors hover:bg-surface-sc-highest"
          >
            <Copy className="h-3 w-3" />
            <span>MD</span>
          </button>

          <button
            type="button"
            onClick={() => setScanTick((t) => t + 1)}
            aria-label="Rescan UX structure"
            title="Rescan page IA & flow"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface-sc-high text-ink-muted transition-colors hover:bg-surface-sc-highest hover:text-ink"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {viewMode === 'treemap' ? (
        <IaTreeMapView
          tree={structure.tree ?? []}
          flowSteps={structure.flowSteps}
          onLocateElement={onLocateElement}
          onHoverElement={onHoverElement}
        />
      ) : (
        <>

      {/* Inferred Primary User Flow */}
      <div className="space-y-2 rounded-xl border border-surface-border bg-surface-elevated p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
          <ArrowRight className="h-3.5 w-3.5 text-indigo-400" />
          <span>Primary User Flow</span>
        </div>
        <div
          onMouseLeave={() => onHoverElement?.(null)}
          className="grid grid-cols-1 gap-2 sm:grid-cols-2"
        >
          {structure.flowSteps.map((step) => (
            <div
              key={`${step.order}-${step.stage}`}
              onMouseEnter={() => {
                if (step.vreId) {
                  onHoverElement?.({
                    vreId: step.vreId,
                    label: `${step.stage}: ${step.title}`,
                    meta: `0${step.order}`,
                  });
                }
              }}
              className={`flex items-start justify-between gap-2 rounded-lg border p-2.5 transition-colors ${
                step.status === 'warn'
                  ? 'border-amber-500/35 bg-amber-500/10 hover:border-amber-400/70'
                  : 'border-surface-border bg-surface hover:border-indigo-500/45'
              }`}
            >
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px]">
                  <span className="font-mono font-bold text-indigo-400">0{step.order}</span>
                  <span className="font-semibold uppercase tracking-wide text-ink-muted">
                    {step.stage}
                  </span>
                  {step.status === 'warn' ? (
                    <AlertTriangle className="h-3 w-3 text-amber-400" />
                  ) : (
                    <CheckCircle2 className="h-3 w-3 text-emerald-400" />
                  )}
                </div>
                <p className="mt-1 text-[11px] font-medium text-ink">{step.title}</p>
                <p className="mt-0.5 text-[11px] text-ink-muted">{step.detail}</p>
              </div>
              {step.vreId && (
                <button
                  type="button"
                  onClick={() => onLocateElement(step.vreId!)}
                  title="Locate step element"
                  aria-label={`Locate step ${step.title}`}
                  className="flex h-7 w-7 min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-md border border-surface-border bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <LocateFixed className="h-3 w-3 text-sky-400" />
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* IA Landmark Tree */}
      <div className="space-y-2 rounded-xl border border-surface-border bg-surface-elevated p-3">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
          <GitBranch className="h-3.5 w-3.5 text-sky-400" />
          <span>Information Architecture (Landmarks)</span>
        </div>
        {structure.iaNodes.length === 0 ? (
          <MorphEmptyState
            compact
            icon={Landmark}
            title="No semantic landmarks yet"
            description="Use header, nav, main, section, or footer landmarks to map information architecture."
          />
        ) : (
          <div onMouseLeave={() => onHoverElement?.(null)} className="space-y-1.5">
            {structure.iaNodes.map((node) => (
              <div
                key={node.vreId}
                onMouseEnter={() =>
                  onHoverElement?.({
                    vreId: node.vreId,
                    label: `<${node.landmark}> ${node.label}`,
                    meta: node.linksCount > 0 ? `${node.linksCount} links` : undefined,
                  })
                }
                className="rounded-lg border border-surface-border bg-surface p-2.5 transition-colors hover:border-indigo-500/45"
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="rounded bg-indigo-500/15 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-indigo-400">
                      &lt;{node.landmark}&gt;
                    </span>
                    <span className="font-medium text-ink">{node.label}</span>
                    {node.linksCount > 0 && (
                      <span className="font-mono text-[11px] text-ink-subtle">
                        {node.linksCount} link{node.linksCount === 1 ? '' : 's'}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => onLocateElement(node.vreId)}
                    title="Locate landmark"
                    aria-label={`Locate ${node.landmark} ${node.label}`}
                    className="flex h-7 w-7 min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-md border border-surface-border bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink"
                  >
                    <LocateFixed className="h-3 w-3 text-sky-400" />
                  </button>
                </div>
                {node.children.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1.5 pl-2">
                    {node.children.map((link, idx) => (
                      <span
                        key={`${node.vreId}-${idx}`}
                        className="rounded bg-surface-input px-1.5 py-0.5 text-[11px] text-ink-muted"
                      >
                        {link.label}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Heading Outline */}
      <div className="space-y-2 rounded-xl border border-surface-border bg-surface-elevated p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] font-semibold text-ink">Heading Hierarchy (H1–H6)</span>
          {structure.headingWarnings.length > 0 ? (
            <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-2 py-0.5 text-[11px] font-medium text-amber-300">
              <AlertTriangle className="h-2.5 w-2.5" />
              <span>{structure.headingWarnings.length} hierarchy warning(s)</span>
            </span>
          ) : (
            <span className="rounded bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
              Clean hierarchy
            </span>
          )}
        </div>
        {structure.headingWarnings.map((w) => (
          <p key={w} className="text-[11px] text-amber-300">
            • {w}
          </p>
        ))}
        <div
          onMouseLeave={() => onHoverElement?.(null)}
          className="max-h-56 space-y-1 overflow-y-auto rounded-lg border border-surface-border bg-surface p-2"
        >
          {structure.headings.length === 0 ? (
            <MorphEmptyState
              compact
              icon={ListTree}
              title="No headings detected"
              description="Add H1–H6 headings to verify hierarchy and scanning order."
            />
          ) : (
            structure.headings.map((h, idx) => (
              <div
                key={`${h.vreId || idx}-${h.level}`}
                onMouseEnter={() => {
                  if (h.vreId) {
                    onHoverElement?.({
                      vreId: h.vreId,
                      label: h.text,
                      meta: `H${h.level}`,
                    });
                  }
                }}
                style={{ paddingLeft: `${Math.max(0, h.level - 1) * 14}px` }}
                className="flex items-center justify-between gap-2 rounded py-0.5 pr-1 text-[11px] transition-colors hover:bg-indigo-500/[0.06]"
              >
                <div className="flex min-w-0 items-center gap-1.5">
                  <span
                    className={`shrink-0 rounded px-1 py-0.5 font-mono text-[11px] font-bold ${
                      h.skippedFrom
                        ? 'bg-amber-500/20 text-amber-300'
                        : 'bg-surface-input text-indigo-400'
                    }`}
                  >
                    H{h.level}
                  </span>
                  <span className="truncate text-ink">{h.text}</span>
                </div>
                {h.vreId && (
                  <button
                    type="button"
                    onClick={() => onLocateElement(h.vreId!)}
                    className="flex h-7 w-7 min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-md text-ink-subtle hover:bg-surface-hover hover:text-ink"
                    title="Locate heading"
                    aria-label={`Locate H${h.level} ${h.text}`}
                  >
                    <LocateFixed className="h-3 w-3 text-sky-400" />
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </div>
        </>
      )}
    </div>
  );
};
