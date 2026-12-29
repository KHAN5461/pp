import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  LocateFixed,
  Network,
} from 'lucide-react';
import type { UxFlowStep, UxIaTreeNode } from '../../../utils/uxTaxonomy';
import type { HoverHighlightTarget } from '../../../utils/hoverHighlight';
import { MorphEmptyState } from '../ui/MorphEmptyState';

interface IaTreeMapViewProps {
  tree: UxIaTreeNode[];
  flowSteps: UxFlowStep[];
  onLocateElement: (vreId: string) => void;
  onHoverElement?: (target: HoverHighlightTarget | null) => void;
}

const NODE_TONE: Record<UxIaTreeNode['kind'], string> = {
  landmark: 'text-blue-400',
  section: 'text-sky-400',
  heading: 'text-violet-400',
};

const NODE_BLOCK_BORDER: Record<UxIaTreeNode['kind'], string> = {
  landmark: 'border-blue-500/35 bg-blue-500/[0.06] hover:border-blue-400/75',
  section: 'border-sky-500/30 bg-sky-500/[0.05] hover:border-sky-400/70',
  heading: 'border-violet-500/30 bg-violet-500/[0.05] hover:border-violet-400/70',
};

export const IaTreeMapView: React.FC<IaTreeMapViewProps> = ({
  tree,
  flowSteps,
  onLocateElement,
  onHoverElement,
}) => {
  const [collapsedIds, setCollapsedIds] = useState<Record<string, boolean>>({});

  const toggleNode = (id: string) => {
    setCollapsedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  if (tree.length === 0) {
    return (
      <MorphEmptyState
        icon={Network}
        title="No IA sections detected yet"
        description="Add semantic landmarks or headings to visualize the page architecture tree map."
      />
    );
  }

  const totalWeight = tree.reduce((sum, n) => sum + Math.max(1, n.weight), 0);

  const renderTreeNode = (node: UxIaTreeNode, isLast: boolean) => {
    const hasChildren = node.children.length > 0;
    const isCollapsed = Boolean(collapsedIds[node.id]);
    const toneClass = node.status === 'warn' ? 'text-amber-400' : NODE_TONE[node.kind];

    const statsParts: string[] = [];
    if (node.linksCount > 0) statsParts.push(`${node.linksCount} link${node.linksCount === 1 ? '' : 's'}`);
    if (node.buttonsCount > 0) statsParts.push(`${node.buttonsCount} btn`);
    if (node.inputsCount > 0) statsParts.push(`${node.inputsCount} field${node.inputsCount === 1 ? '' : 's'}`);

    return (
      <li key={node.id} className="relative pl-4">
        {/* Crisp hairline branch connectors */}
        <span
          aria-hidden="true"
          className={`absolute left-1.5 top-0 w-px bg-surface-border ${
            isLast ? 'h-4' : 'h-full'
          }`}
        />
        <span
          aria-hidden="true"
          className="absolute left-1.5 top-4 h-px w-2.5 bg-surface-border"
        />

        <div
          onMouseEnter={() => {
            if (!node.vreId) return;
            onHoverElement?.({
              vreId: node.vreId,
              label: `<${node.tag}> ${node.label}`,
              meta:
                node.flowStages.length > 0
                  ? node.flowStages.join(' · ')
                  : statsParts[0] || (node.skippedFrom ? `from H${node.skippedFrom}` : undefined),
            });
          }}
          className={`group flex items-center justify-between gap-2 rounded-lg border border-transparent px-2 py-1.5 transition-colors hover:border-surface-border hover:bg-surface-hover/50`}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {hasChildren ? (
              <button
                type="button"
                aria-expanded={!isCollapsed}
                aria-label={isCollapsed ? `Expand ${node.label}` : `Collapse ${node.label}`}
                onClick={() => toggleNode(node.id)}
                className="flex h-7 w-7 min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-md text-ink-subtle hover:bg-surface-input hover:text-ink"
              >
                {isCollapsed ? (
                  <ChevronRight className="h-3 w-3" />
                ) : (
                  <ChevronDown className="h-3 w-3" />
                )}
              </button>
            ) : (
              <span className="inline-block h-1.5 w-1.5 shrink-0 rounded-full bg-surface-border" />
            )}

            <span className={`shrink-0 font-mono text-[11px] font-semibold ${toneClass}`}>
              {node.kind === 'heading' ? node.tag.toUpperCase() : `<${node.tag}>`}
            </span>

            <span className="truncate text-[11px] font-medium text-ink">{node.label}</span>

            {node.status === 'warn' && (
              <AlertTriangle className="h-3 w-3 shrink-0 text-amber-400" aria-label="Structure warning" />
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2 text-[11px] text-ink-subtle">
            {node.flowStages.length > 0 && (
              <span className="hidden font-medium text-emerald-400 sm:inline">
                {node.flowStages[0]}
              </span>
            )}
            {statsParts.length > 0 && (
              <span className="hidden font-mono tabular-nums md:inline">
                {statsParts.join(' · ')}
              </span>
            )}
            {node.skippedFrom && (
              <span className="font-mono text-amber-400 tabular-nums">
                H{node.skippedFrom}→H{node.headingLevel}
              </span>
            )}
            {node.vreId && (
              <button
                type="button"
                onClick={() => onLocateElement(node.vreId)}
                title={`Locate ${node.label}`}
                aria-label={`Locate ${node.label}`}
                className="flex h-7 w-7 min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-md text-ink-subtle opacity-80 transition hover:bg-surface-input hover:text-ink hover:opacity-100"
              >
                <LocateFixed className="h-3 w-3 text-sky-400" />
              </button>
            )}
          </div>
        </div>

        {hasChildren && !isCollapsed && (
          <ul className="mt-0.5 space-y-0.5">
            {node.children.map((child, idx) =>
              renderTreeNode(child, idx === node.children.length - 1)
            )}
          </ul>
        )}
      </li>
    );
  };

  return (
    <div onMouseLeave={() => onHoverElement?.(null)} className="space-y-3">
      {/* 1. Proportional Section Map */}
      <div className="space-y-2 border-b border-surface-border pb-3">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-ink">Proportional Section Map</span>
          <span className="text-[11px] text-ink-subtle tabular-nums">
            {tree.length} top section{tree.length === 1 ? '' : 's'}
          </span>
        </div>

        <div
          role="list"
          aria-label="Page section treemap"
          className="flex flex-col gap-1.5"
        >
          {tree.map((section) => {
            const pct = Math.max(8, Math.round((Math.max(1, section.weight) / Math.max(1, totalWeight)) * 100));
            const countHeadingsInNode = (n: UxIaTreeNode): number =>
              n.children.reduce(
                (acc, child) => acc + (child.kind === 'heading' ? 1 : countHeadingsInNode(child)),
                0
              );
            const headingsCount = countHeadingsInNode(section);
            const nestedSections = section.children.filter((c) => c.kind !== 'heading');
            return (
              <button
                key={`map-${section.id}`}
                type="button"
                role="listitem"
                onClick={() => section.vreId && onLocateElement(section.vreId)}
                onMouseEnter={() =>
                  section.vreId &&
                  onHoverElement?.({
                    vreId: section.vreId,
                    label: `<${section.tag}> ${section.label}`,
                    meta: `${pct}% area`,
                  })
                }
                className={`w-full rounded-lg border px-2.5 py-2 text-left transition-colors ${
                  section.status === 'warn'
                    ? 'border-amber-500/40 bg-amber-500/[0.06] hover:border-amber-400/75'
                    : NODE_BLOCK_BORDER[section.kind]
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span
                      className={`shrink-0 font-mono text-[11px] font-semibold ${
                        section.status === 'warn' ? 'text-amber-400' : 'text-blue-400'
                      }`}
                    >
                      &lt;{section.tag}&gt;
                    </span>
                    <span className="truncate text-[11px] font-medium text-ink">
                      {section.label}
                    </span>
                  </div>
                  <span className="shrink-0 font-mono text-[11px] text-ink-subtle tabular-nums">
                    {pct}%
                  </span>
                </div>

                {/* Unboxed metadata line + mini proportional nested child blocks */}
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-ink-muted">
                  <span>{headingsCount} heading{headingsCount === 1 ? '' : 's'}</span>
                  <span aria-hidden="true">·</span>
                  <span>{section.linksCount} link{section.linksCount === 1 ? '' : 's'}</span>
                  {section.buttonsCount > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>{section.buttonsCount} action{section.buttonsCount === 1 ? '' : 's'}</span>
                    </>
                  )}
                  {section.flowStages.length > 0 && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="font-medium text-emerald-400">
                        {section.flowStages.join(', ')}
                      </span>
                    </>
                  )}
                </div>

                {nestedSections.length > 0 && (
                  <div className="mt-1.5 flex gap-1">
                    {nestedSections.slice(0, 6).map((sub) => (
                      <div
                        key={`mini-${sub.id}`}
                        style={{ flexGrow: Math.max(1, sub.weight) }}
                        title={`<${sub.tag}> ${sub.label}`}
                        className="h-1.5 min-w-[12px] rounded-sm bg-blue-500/40"
                      />
                    ))}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. User Flow Ribbon */}
      {flowSteps.length > 0 && (
        <div className="space-y-1.5 border-b border-surface-border pb-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
            <ArrowRight className="h-3.5 w-3.5 text-emerald-400" />
            <span>Flow Sequence</span>
          </div>
          <div className="flex flex-wrap items-center gap-1 text-[11px]">
            {flowSteps.map((step, idx) => (
              <React.Fragment key={`ribbon-${step.order}`}>
                <button
                  type="button"
                  onClick={() => step.vreId && onLocateElement(step.vreId)}
                  onMouseEnter={() =>
                    step.vreId &&
                    onHoverElement?.({
                      vreId: step.vreId,
                      label: `${step.stage}: ${step.title}`,
                      meta: `0${step.order}`,
                    })
                  }
                  className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium transition-colors hover:bg-surface-hover ${
                    step.status === 'warn' ? 'text-amber-400' : 'text-emerald-400'
                  }`}
                >
                  <span className="font-mono text-[11px] opacity-80">0{step.order}</span>
                  <span>{step.stage}</span>
                </button>
                {idx < flowSteps.length - 1 && (
                  <span aria-hidden="true" className="text-ink-subtle">
                    →
                  </span>
                )}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}

      {/* 3. Interactive Hierarchy Tree */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-semibold text-ink">Hierarchy Tree</span>
          <span className="text-[11px] text-ink-subtle">Hover to highlight · Click pin to locate</span>
        </div>
        <div className="font-mono text-[11px] text-ink-muted">Document Root</div>
        <ul className="space-y-0.5">
          {tree.map((node, idx) => renderTreeNode(node, idx === tree.length - 1))}
        </ul>
      </div>
    </div>
  );
};
