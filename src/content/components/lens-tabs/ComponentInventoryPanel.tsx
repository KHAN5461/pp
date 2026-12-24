import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Boxes,
  Check,
  CheckCheck,
  Copy,
  LocateFixed,
  RefreshCw,
} from 'lucide-react';
import { MorphEmptyState } from '../ui/MorphEmptyState';
import {
  buildUxChecklistMarkdown,
  scanComponentInventory,
  scanUxStructure,
  type UxComponentCategory,
  type UxComponentItem,
} from '../../../utils/uxTaxonomy';
import type { HoverHighlightTarget } from '../../../utils/hoverHighlight';

interface ComponentInventoryPanelProps {
  onLocateElement: (vreId: string) => void;
  onHoverElement?: (target: HoverHighlightTarget | null) => void;
  onTweakElementStyle: (vreId: string, styles: Record<string, string>) => void;
  onCopyText: (text: string, label: string) => void;
}

export const ComponentInventoryPanel: React.FC<ComponentInventoryPanelProps> = ({
  onLocateElement,
  onHoverElement,
  onTweakElementStyle,
  onCopyText,
}) => {
  const [scanTick, setScanTick] = useState(0);
  const [activeCategory, setActiveCategory] = useState<UxComponentCategory | 'all'>('all');
  const [fixedIds, setFixedIds] = useState<string[]>([]);

  const inventory = useMemo(() => {
    if (typeof document === 'undefined') return [];
    return scanComponentInventory(document);
  }, [scanTick]);

  const totalCount = inventory.reduce((sum, c) => sum + c.count, 0);
  const totalIssues = inventory.reduce((sum, c) => sum + c.issuesCount, 0);
  const fixableItems = inventory.flatMap((c) => c.items.filter((i) => i.quickFix));

  const visibleCategories =
    activeCategory === 'all'
      ? inventory
      : inventory.filter((c) => c.category === activeCategory);

  const handleApplyFix = (item: UxComponentItem) => {
    if (!item.quickFix) return;
    onTweakElementStyle(item.vreId, item.quickFix);
    setFixedIds((prev) => (prev.includes(item.vreId) ? prev : [...prev, item.vreId]));
  };

  const handleStandardizeAll = () => {
    const pending = fixableItems.filter((i) => !fixedIds.includes(i.vreId));
    for (const item of pending) {
      if (item.quickFix) onTweakElementStyle(item.vreId, item.quickFix);
    }
    setFixedIds((prev) => Array.from(new Set([...prev, ...pending.map((i) => i.vreId)])));
  };

  const handleCopyChecklist = () => {
    const structure = scanUxStructure(document);
    const md = buildUxChecklistMarkdown(inventory, structure, window.location.href);
    onCopyText(md, 'Copied UI/UX Component Checklist');
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-surface-sc-low p-3 ring-1 ring-outline-variant/60">
        <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
          <span>
            <strong className="font-mono text-primary">{totalCount}</strong> components
          </span>
          <span>
            <strong className={`font-mono ${totalIssues > 0 ? 'text-amber-400' : 'text-emerald-400'}`}>
              {totalIssues}
            </strong>{' '}
            notes
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {fixableItems.length > 0 && (
            <button
              type="button"
              onClick={handleStandardizeAll}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[10.5px] font-semibold text-white whitespace-nowrap transition-colors hover:bg-primary-hover"
            >
              <CheckCheck className="h-3 w-3" />
              <span>Standardize ({fixableItems.length})</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleCopyChecklist}
            className="inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-1 text-[10.5px] font-medium text-ink whitespace-nowrap transition-colors hover:bg-surface-sc-highest"
          >
            <Copy className="h-3 w-3" />
            <span>Checklist</span>
          </button>
          <button
            type="button"
            onClick={() => setScanTick((t) => t + 1)}
            aria-label="Rescan components"
            title="Rescan live DOM"
            className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-surface-sc-high text-ink-muted transition-colors hover:bg-surface-sc-highest hover:text-ink"
          >
            <RefreshCw className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Compact category filter chips */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setActiveCategory('all')}
          className={`rounded-full px-2.5 py-1 text-[10.5px] font-medium transition-colors ${
            activeCategory === 'all'
              ? 'bg-ink text-surface-elevated'
              : 'bg-surface-sc-high text-ink-muted hover:text-ink'
          }`}
        >
          All ({totalCount})
        </button>
        {inventory.map((cat) => (
          <button
            key={cat.category}
            type="button"
            onClick={() => setActiveCategory(cat.category)}
            className={`rounded-full px-2.5 py-1 text-[10.5px] font-medium transition-colors ${
              activeCategory === cat.category
                ? 'bg-ink text-surface-elevated'
                : 'bg-surface-sc-high text-ink-muted hover:text-ink'
            }`}
          >
            {cat.label} ({cat.count})
          </button>
        ))}
      </div>

      <div className="space-y-2.5">
        {visibleCategories.length === 0 ? (
          <MorphEmptyState
            compact
            icon={Boxes}
            title="No components mapped"
            description="Rescan the live DOM to inventory navigation, buttons, forms, and cards."
            action={{ label: 'Rescan DOM', icon: RefreshCw, variant: 'tonal', onClick: () => setScanTick((t) => t + 1) }}
          />
        ) : (
        visibleCategories.map((cat) => (
          <div
            key={cat.category}
            className="rounded-2xl bg-surface-sc-low p-3 ring-1 ring-outline-variant/65"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="text-[12px] font-semibold text-ink">{cat.label}</h4>
                <p className="text-[10.5px] text-ink-muted">{cat.description}</p>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded px-2 py-0.5 text-[10px] font-medium ${
                  cat.issuesCount > 0
                    ? 'bg-amber-500/15 text-amber-300'
                    : 'bg-emerald-500/15 text-emerald-300'
                }`}
              >
                {cat.issuesCount > 0 ? (
                  <AlertTriangle className="h-2.5 w-2.5" />
                ) : (
                  <Check className="h-2.5 w-2.5" />
                )}
                <span>{cat.consistencyNote}</span>
              </span>
            </div>

            {cat.items.length > 0 && (
              <div
                onMouseLeave={() => onHoverElement?.(null)}
                className="mt-2.5 divide-y divide-surface-border rounded-lg border border-surface-border bg-surface"
              >
                {cat.items.slice(0, 6).map((item) => {
                  const isFixed = fixedIds.includes(item.vreId);
                  return (
                    <div
                      key={item.vreId}
                      onMouseEnter={() =>
                        onHoverElement?.({
                          vreId: item.vreId,
                          label: item.label,
                          meta: `${item.subtype} · ${item.width}×${item.height}`,
                        })
                      }
                      className="flex items-center justify-between gap-2 px-2.5 py-2 text-[11px] transition-colors hover:bg-indigo-500/[0.06]"
                    >
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-medium text-ink">{item.label}</span>
                          <span className="shrink-0 rounded bg-surface-input px-1.5 py-0.5 font-mono text-[9.5px] text-ink-muted">
                            {item.subtype}
                          </span>
                          <span className="shrink-0 font-mono text-[9.5px] text-ink-subtle tabular-nums">
                            {item.width}×{item.height}
                          </span>
                        </div>
                        {item.issue && (
                          <p className="mt-0.5 text-[10px] text-amber-300">{item.issue}</p>
                        )}
                      </div>
                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onLocateElement(item.vreId)}
                          title="Locate on page"
                          className="rounded-md border border-surface-border bg-surface-input p-1 text-ink-muted hover:bg-surface-hover hover:text-ink"
                        >
                          <LocateFixed className="h-3 w-3 text-sky-400" />
                        </button>
                        {item.quickFix && (
                          <button
                            type="button"
                            onClick={() => handleApplyFix(item)}
                            disabled={isFixed}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${
                              isFixed
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-indigo-600 text-white hover:bg-indigo-500'
                            }`}
                          >
                            {isFixed ? <Check className="h-2.5 w-2.5" /> : null}
                            <span>{isFixed ? 'Fixed' : 'Fix'}</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
                {cat.items.length > 6 && (
                  <div className="px-2.5 py-1.5 text-[10px] text-ink-subtle">
                    +{cat.items.length - 6} more mapped in checklist export
                  </div>
                )}
              </div>
            )}
          </div>
        ))
        )}
      </div>
    </div>
  );
};
