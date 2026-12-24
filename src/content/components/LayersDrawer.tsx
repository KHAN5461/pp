import React from 'react';
import { Diamond, GitFork, Layers, MessageSquare, X } from 'lucide-react';
import type { EditSession, FiberNodeInfo } from '../../types/editor';
import { MorphEmptyState } from './ui/MorphEmptyState';

interface LayersDrawerProps {
  selectedNode: FiberNodeInfo | null;
  edits: EditSession[];
  onSelectVreId: (vreId: string) => void;
  onClose: () => void;
}

export const LayersDrawer: React.FC<LayersDrawerProps> = ({
  selectedNode,
  edits,
  onSelectVreId,
  onClose,
}) => {
  return (
    <div className="morph-surface morph-enter pointer-events-auto fixed left-3 top-3 z-[2147483645] flex max-h-[calc(100vh-88px)] w-56 flex-col overflow-hidden rounded-xl border border-surface-border bg-surface/95 text-ink backdrop-blur-md">
      <div className="flex items-center justify-between border-b border-surface-border px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-figma-blue" />
          <span className="text-[11px] font-semibold text-ink">Component Tree</span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close component tree"
          className="rounded p-1 text-ink-subtle hover:bg-surface-hover hover:text-ink"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-2.5">
        {/* Selected Element Ancestor Hierarchy */}
        <div className="space-y-1">
          <div className="text-[10px] font-semibold text-ink-muted">
            Active Hierarchy
          </div>
          {!selectedNode ? (
            <MorphEmptyState
              compact
              icon={GitFork}
              title="No element selected"
              description="Click any component on the page to trace its React hierarchy."
            />
          ) : (
            <div className="space-y-0.5">
              {selectedNode.hierarchy.map((node, idx) => {
                const isCurrent = idx === selectedNode.hierarchy.length - 1;
                return (
                  <button
                    key={`${node.vreId}-${idx}`}
                    type="button"
                    onClick={() => onSelectVreId(node.vreId)}
                    style={{ paddingLeft: `${8 + idx * 10}px` }}
                    className={`flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left font-mono text-[10px] transition ${
                      isCurrent
                        ? 'bg-figma-blue text-white font-semibold'
                        : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    <Diamond className="h-2.5 w-2.5 shrink-0 fill-current" />
                    <span className="truncate">{node.componentName}</span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Modified Components */}
        {edits.length > 0 && (
          <div className="space-y-1 border-t border-surface-border pt-2">
            <div className="text-[10px] font-semibold text-ink-muted tabular-nums">
              Edited Layers ({edits.length})
            </div>
            <div className="space-y-0.5">
              {edits.map((ed) => (
                <button
                  key={ed.id}
                  type="button"
                  onClick={() => onSelectVreId(ed.vreId)}
                  className={`flex w-full items-center justify-between rounded-md px-2 py-1 text-left font-mono text-[10px] transition ${
                    selectedNode?.vreId === ed.vreId
                      ? 'bg-figma-blue/20 text-figma-blue'
                      : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <Diamond className="h-2.5 w-2.5 shrink-0 fill-figma-violet text-figma-violet" />
                    <span className="truncate">{ed.target.component_name}</span>
                  </span>
                  {ed.comments && ed.comments.length > 0 && (
                    <span className="ml-1 flex items-center gap-0.5 text-[9px] text-figma-blue">
                      <MessageSquare className="h-2.5 w-2.5" />
                      {ed.comments.length}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
