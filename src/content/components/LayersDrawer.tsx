import React from 'react';
import {
  ChevronRight,
  Diamond,
  Eye,
  EyeOff,
  GitFork,
  Layers,
  Lock,
  MessageSquare,
  Unlock,
  X,
} from 'lucide-react';
import type { EditSession, FiberNodeInfo } from '../../types/editor';
import { MorphEmptyState } from './ui/MorphEmptyState';
import { Z_LAYERS } from '../zLayers';

export interface LayerNodeEntry {
  vreId: string;
  componentName: string;
}

interface LayersDrawerProps {
  selectedNode: FiberNodeInfo | null;
  edits: EditSession[];
  lockedNodes?: LayerNodeEntry[];
  hiddenNodes?: LayerNodeEntry[];
  onSelectVreId: (vreId: string) => void;
  onToggleLockVreId?: (vreId: string, componentName: string) => void;
  onToggleHideVreId?: (vreId: string, componentName: string) => void;
  onUnlockAll?: () => void;
  onShowAll?: () => void;
  onClose: () => void;
}

export const LayersDrawer: React.FC<LayersDrawerProps> = React.memo(({
  selectedNode,
  edits,
  lockedNodes = [],
  hiddenNodes = [],
  onSelectVreId,
  onToggleLockVreId,
  onToggleHideVreId,
  onUnlockAll,
  onShowAll,
  onClose,
}) => {
  const lockedIds = new Set(lockedNodes.map((n) => n.vreId));
  const hiddenIds = new Set(hiddenNodes.map((n) => n.vreId));
  const recoveryCount = lockedNodes.length + hiddenNodes.length;
  const children = selectedNode?.children ?? [];

  const renderRowActions = (vreId: string, componentName: string) => {
    const isLocked = lockedIds.has(vreId);
    const isHidden = hiddenIds.has(vreId);
    if (!onToggleHideVreId && !onToggleLockVreId) return null;
    return (
      <span
        className={`ml-1 flex shrink-0 items-center gap-0.5 transition-opacity ${
          isLocked || isHidden ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
        }`}
      >
        {onToggleHideVreId && (
          <button
            type="button"
            title={isHidden ? `Show <${componentName} />` : `Hide <${componentName} />`}
            aria-label={isHidden ? `Show ${componentName}` : `Hide ${componentName}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleHideVreId(vreId, componentName);
            }}
            className="rounded p-0.5 hover:bg-surface-sc-highest"
          >
            {isHidden ? <EyeOff className="h-2.5 w-2.5" /> : <Eye className="h-2.5 w-2.5" />}
          </button>
        )}
        {onToggleLockVreId && (
          <button
            type="button"
            title={isLocked ? `Unlock <${componentName} />` : `Lock <${componentName} />`}
            aria-label={isLocked ? `Unlock ${componentName}` : `Lock ${componentName}`}
            onClick={(e) => {
              e.stopPropagation();
              onToggleLockVreId(vreId, componentName);
            }}
            className="rounded p-0.5 hover:bg-surface-sc-highest"
          >
            {isLocked ? <Lock className="h-2.5 w-2.5" /> : <Unlock className="h-2.5 w-2.5" />}
          </button>
        )}
      </span>
    );
  };

  return (
    <div
      data-morph-ignore="true"
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
      className="morph-surface morph-glass morph-enter pointer-events-auto fixed left-3 top-16 flex max-h-[calc(100vh-140px)] w-60 flex-col overflow-hidden rounded-2xl text-ink"
    >
      <div className="flex items-center justify-between border-b border-surface-border px-3 py-2">
        <div className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />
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
        {/* Pinned Locked / Hidden Recovery Section */}
        {recoveryCount > 0 && (
          <div className="space-y-1.5 rounded-lg border border-amber-500/35 bg-amber-500/[0.08] p-2">
            <div className="flex items-center justify-between gap-1">
              <span className="text-[11px] font-semibold text-amber-400 tabular-nums">
                Locked / Hidden ({recoveryCount})
              </span>
              <div className="flex items-center gap-1">
                {lockedNodes.length > 0 && onUnlockAll && (
                  <button
                    type="button"
                    onClick={onUnlockAll}
                    className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/30"
                  >
                    Unlock All
                  </button>
                )}
                {hiddenNodes.length > 0 && onShowAll && (
                  <button
                    type="button"
                    onClick={onShowAll}
                    className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/30"
                  >
                    Show All
                  </button>
                )}
              </div>
            </div>

            <div className="space-y-0.5">
              {lockedNodes.map((item) => (
                <div
                  key={`locked-${item.vreId}`}
                  className="flex items-center justify-between gap-1 rounded-md px-1.5 py-1 text-[11px] text-ink-muted hover:bg-surface-hover"
                >
                  <button
                    type="button"
                    onClick={() => onSelectVreId(item.vreId)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-mono"
                  >
                    <Lock className="h-2.5 w-2.5 shrink-0 text-amber-400" />
                    <span className="truncate">{item.componentName}</span>
                  </button>
                  {onToggleLockVreId && (
                    <button
                      type="button"
                      onClick={() => onToggleLockVreId(item.vreId, item.componentName)}
                      className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-amber-500/20"
                    >
                      Unlock
                    </button>
                  )}
                </div>
              ))}
              {hiddenNodes.map((item) => (
                <div
                  key={`hidden-${item.vreId}`}
                  className="flex items-center justify-between gap-1 rounded-md px-1.5 py-1 text-[11px] text-ink-muted hover:bg-surface-hover"
                >
                  <button
                    type="button"
                    onClick={() => onSelectVreId(item.vreId)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left font-mono"
                  >
                    <EyeOff className="h-2.5 w-2.5 shrink-0 text-rose-400" />
                    <span className="truncate">{item.componentName}</span>
                  </button>
                  {onToggleHideVreId && (
                    <button
                      type="button"
                      onClick={() => onToggleHideVreId(item.vreId, item.componentName)}
                      className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20"
                    >
                      Unhide
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Selected Element Ancestor Hierarchy + Direct Children */}
        <div className="space-y-1">
          <div className="text-[11px] font-semibold text-ink-muted">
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
              {(() => {
                const items = selectedNode.hierarchy.slice();
                if (!items.some((n) => n.vreId === selectedNode.vreId)) {
                  items.push({
                    componentName: selectedNode.componentName,
                    vreId: selectedNode.vreId,
                    sourceLocation: selectedNode.sourceLocation,
                    fallbackSelector: selectedNode.fallbackSelector,
                  });
                }
                return items.map((node, idx) => {
                  const isCurrent = idx === items.length - 1;
                return (
                  <div
                    key={`${node.vreId}-${idx}`}
                    style={{ paddingLeft: `${6 + idx * 9}px` }}
                    className={`group flex w-full items-center justify-between rounded-md py-1 pr-1.5 font-mono text-[11px] transition ${
                      isCurrent
                        ? 'bg-figma-blue text-white font-semibold'
                        : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSelectVreId(node.vreId)}
                      className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                    >
                      <Diamond className="h-2.5 w-2.5 shrink-0 fill-current" />
                      <span className="truncate">{node.componentName}</span>
                    </button>
                    {renderRowActions(node.vreId, node.componentName)}
                  </div>
                );
                });
              })()}

              {/* Direct semantic children indented beneath active node */}
              {children.length > 0 && (
                <div className="mt-1 space-y-0.5 border-l border-surface-border/80 ml-2 pl-1.5">
                  {children.map((child, idx) => (
                    <div
                      key={`${child.vreId}-${idx}`}
                      className="group flex w-full items-center justify-between rounded-md px-1.5 py-0.5 font-mono text-[11px] text-ink-muted transition hover:bg-surface-hover hover:text-ink"
                    >
                      <button
                        type="button"
                        onClick={() => onSelectVreId(child.vreId)}
                        className="flex min-w-0 flex-1 items-center gap-1 text-left"
                      >
                        <ChevronRight className="h-2.5 w-2.5 shrink-0 opacity-60" />
                        <span className="truncate">{child.componentName}</span>
                      </button>
                      {renderRowActions(child.vreId, child.componentName)}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Modified Components */}
        {edits.length > 0 && (
          <div className="space-y-1 border-t border-surface-border pt-2">
            <div className="text-[11px] font-semibold text-ink-muted tabular-nums">
              Edited Layers ({edits.length})
            </div>
            <div className="space-y-0.5">
              {edits.map((ed) => (
                <div
                  key={ed.id}
                  className={`group flex w-full items-center justify-between rounded-md px-2 py-1 font-mono text-[11px] transition ${
                    selectedNode?.vreId === ed.vreId
                      ? 'bg-figma-blue/20 text-[var(--morph-primary-fg)]'
                      : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onSelectVreId(ed.vreId)}
                    className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
                  >
                    <Diamond className="h-2.5 w-2.5 shrink-0 fill-indigo-400 text-indigo-400" />
                    <span className="truncate">{ed.target.component_name}</span>
                  </button>
                  <div className="flex shrink-0 items-center gap-1">
                    {ed.comments && ed.comments.length > 0 && (
                      <span className="flex items-center gap-0.5 text-[11px] text-[var(--morph-primary-fg)]">
                        <MessageSquare className="h-2.5 w-2.5" />
                        {ed.comments.length}
                      </span>
                    )}
                    {renderRowActions(ed.vreId, ed.target.component_name)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
});
