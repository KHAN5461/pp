import React from 'react';
import { Check, Sparkles, X } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import {
  getActiveVariant,
  type VariantExplorationState,
  type VariantIndex,
} from '../../core/ai/variantExplorer';

interface VariantStripOverlayProps {
  state: VariantExplorationState;
  onSelectIndex: (index: VariantIndex) => void;
  onKeepWinner: () => void;
  onDiscard: () => void;
}

/**
 * Compact floating 3-up variant exploration strip ("1 | 2 | 3").
 * Anchors calmly above the bottom tool rail so users can flip instantaneously
 * between Minimal, High-Contrast, and Bento before committing or discarding.
 */
export const VariantStripOverlay: React.FC<VariantStripOverlayProps> = ({
  state,
  onSelectIndex,
  onKeepWinner,
  onDiscard,
}) => {
  const active = getActiveVariant(state);

  return (
    <div
      data-morph-ignore="true"
      data-morph-variant-strip="true"
      role="region"
      aria-label={`3-up style directions for ${state.componentName}`}
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME + 2, border: '1px solid var(--morph-hairline)' }}
      className="morph-pill-surface morph-popover-enter pointer-events-auto fixed bottom-[76px] left-1/2 flex -translate-x-1/2 flex-wrap items-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] text-ink shadow-2xl"
    >
      <span className="inline-flex items-center gap-1 pl-1 pr-0.5 font-medium text-ink-muted">
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
        <span className="hidden max-w-[112px] truncate sm:inline">&lt;{state.componentName} /&gt;</span>
      </span>

      <span className="h-4 w-px bg-[var(--morph-hairline)]" aria-hidden="true" />

      <div
        role="radiogroup"
        aria-label="Direction variants"
        className="inline-flex items-center gap-0.5 rounded-full bg-surface-sc-high p-0.5"
      >
        {state.variants.map((variant) => {
          const isSelected = variant.index === state.activeIndex;
          return (
            <button
              key={variant.id}
              type="button"
              role="radio"
              aria-checked={isSelected}
              title={variant.summary}
              onClick={() => onSelectIndex(variant.index)}
              className={`morph-press inline-flex h-6 items-center gap-1 rounded-full px-2 font-mono text-[11px] font-medium whitespace-nowrap tabular-nums transition-colors duration-[120ms] ${
                isSelected
                  ? 'bg-[#2563EB] text-white shadow-sm'
                  : 'text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
              }`}
            >
              <span>{variant.index}</span>
              <span className="font-sans">{variant.label}</span>
            </button>
          );
        })}
      </div>

      <span className="hidden max-w-[160px] truncate text-[11px] text-ink-subtle lg:inline" title={active.summary}>
        {active.label}
      </span>

      <span className="h-4 w-px bg-[var(--morph-hairline)]" aria-hidden="true" />

      <button
        type="button"
        onClick={onKeepWinner}
        className="morph-press inline-flex h-7 items-center gap-1 rounded-full bg-[#2563EB] px-2.5 text-[11px] font-medium whitespace-nowrap text-white transition-colors duration-[120ms] hover:bg-[#1D4ED8]"
      >
        <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <span>Keep Winner</span>
      </button>

      <button
        type="button"
        onClick={onDiscard}
        aria-label="Discard variant exploration"
        className="morph-press inline-flex h-7 items-center gap-1 rounded-full bg-surface-sc-high px-2 text-[11px] font-medium whitespace-nowrap text-ink-muted transition-colors duration-[120ms] hover:bg-surface-sc-highest hover:text-ink"
      >
        <X className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <span>Discard</span>
      </button>
    </div>
  );
};
