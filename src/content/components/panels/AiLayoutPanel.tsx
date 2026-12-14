import React from 'react';
import { Check, Eye, RotateCcw, ScanSearch, Sparkles, Wand2 } from 'lucide-react';
import type { LayoutProposal, PageSkeleton } from '../../../types/editor';

interface AiLayoutPanelProps {
  skeleton: PageSkeleton | null;
  proposals: LayoutProposal[];
  activeProposalId: string | null;
  analyzing: boolean;
  onAnalyzePage: () => void;
  onPreviewProposal: (proposal: LayoutProposal) => void;
  onResetPreview: () => void;
  onApplyProposal: (proposal: LayoutProposal) => void;
  onOpenExport: () => void;
}

export const AiLayoutPanel: React.FC<AiLayoutPanelProps> = ({
  skeleton,
  proposals,
  activeProposalId,
  analyzing,
  onAnalyzePage,
  onPreviewProposal,
  onResetPreview,
  onApplyProposal,
  onOpenExport,
}) => {
  return (
    <div className="divide-y divide-surface-border">
      <div className="space-y-2.5 p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
            <Wand2 className="h-3 w-3 text-figma-violet" />
            <span>AI Page Analyzer</span>
          </span>
          {activeProposalId && (
            <button
              type="button"
              onClick={onResetPreview}
              className="flex items-center gap-1 rounded bg-surface-input px-1.5 py-0.5 text-[9px] text-ink-muted hover:text-ink"
            >
              <RotateCcw className="h-2.5 w-2.5" />
              <span>Original</span>
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={onAnalyzePage}
          disabled={analyzing}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-figma-violet py-2 text-[11px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          <ScanSearch className="h-3.5 w-3.5" />
          <span>{analyzing ? 'Extracting Skeleton...' : 'Analyze Page Layout'}</span>
        </button>

        {skeleton && (
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-surface-border bg-surface-elevated p-2 text-center text-[9px]">
            <div>
              <div className="font-mono text-[11px] font-bold text-ink">{skeleton.nodes.length}</div>
              <div className="text-ink-subtle">Landmarks</div>
            </div>
            <div>
              <div className="font-mono text-[11px] font-bold text-ink">{skeleton.h1BodyRatio}×</div>
              <div className="text-ink-subtle">H1/Body</div>
            </div>
            <div>
              <div
                className={`font-mono text-[11px] font-bold ${
                  skeleton.overflowCount > 0 ? 'text-figma-red' : 'text-figma-green'
                }`}
              >
                {skeleton.overflowCount}
              </div>
              <div className="text-ink-subtle">Overflows</div>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2 p-3">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
          Layout Proposals ({proposals.length})
        </div>
        {proposals.length === 0 ? (
          <div className="space-y-2 rounded-lg border border-surface-border bg-surface-elevated p-2.5 text-[10px] text-ink-muted">
            <p>
              Click <strong>Analyze Page Layout</strong>, then ask your IDE agent to inspect{' '}
              <code className="font-mono text-ink">get_page_skeleton</code> and call{' '}
              <code className="font-mono text-ink">propose_layout_upgrades</code>.
            </p>
            <button
              type="button"
              onClick={onOpenExport}
              className="flex w-full items-center justify-center gap-1 rounded-md bg-surface-input py-1.5 text-[10px] font-medium text-ink hover:bg-surface-hover"
            >
              <Sparkles className="h-3 w-3 text-figma-blue" />
              <span>Open MCP Bridge</span>
            </button>
          </div>
        ) : (
          proposals.map((p) => {
            const isActive = activeProposalId === p.id;
            return (
              <div
                key={p.id}
                className={`space-y-2 rounded-lg border p-2.5 transition ${
                  isActive ? 'border-figma-violet bg-figma-violet/10' : 'border-surface-border bg-surface-elevated'
                }`}
              >
                <div className="text-[11px] font-semibold text-ink">{p.title}</div>
                <p className="text-[10px] leading-snug text-ink-muted">{p.rationale}</p>
                {p.impactTags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {p.impactTags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-surface-input px-1.5 py-0.5 text-[8px] font-medium text-ink-muted"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onPreviewProposal(p)}
                    className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1 text-[10px] font-medium ${
                      isActive ? 'bg-figma-violet text-white' : 'bg-surface-input text-ink hover:bg-surface-hover'
                    }`}
                  >
                    <Eye className="h-3 w-3" />
                    <span>{isActive ? 'Previewing' : 'Preview Live'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyProposal(p)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-md bg-figma-blue py-1 text-[10px] font-semibold text-white hover:bg-figma-blueHover"
                  >
                    <Check className="h-3 w-3" />
                    <span>Apply</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
