import React from 'react';
import { Check, Eye, Palette, RotateCcw } from 'lucide-react';
import {
  THEME_REMIX_OPTIONS,
  VISION_FILTERS,
  type ThemeRemixOption,
  type VisionFilterOption,
} from '../../../utils/visualAnalyzer';

interface ThemeRemixTabProps {
  activeThemeRemixId: string | null;
  activeVisionFilterId: VisionFilterOption['id'];
  onSelectVisionFilter: (id: VisionFilterOption['id']) => void;
  onApplyThemeRemix: (option: ThemeRemixOption) => void;
  onClearPreview: () => void;
}

export const ThemeRemixTab: React.FC<ThemeRemixTabProps> = ({
  activeThemeRemixId,
  activeVisionFilterId,
  onSelectVisionFilter,
  onApplyThemeRemix,
  onClearPreview,
}) => (
  <div className="space-y-3.5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-[11px] text-ink-muted">
        Preview palette remixes or simulate accessibility vision filters.
      </p>
      {((activeThemeRemixId && activeThemeRemixId !== 'remix-original') || activeVisionFilterId !== 'none') && (
        <button
          type="button"
          onClick={onClearPreview}
          className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[10.5px] font-medium text-amber-400 whitespace-nowrap hover:bg-amber-500/25"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset</span>
        </button>
      )}
    </div>

    <section className="rounded-2xl bg-surface-sc-low p-3 ring-1 ring-outline-variant/60">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink">
          <Eye className="h-3.5 w-3.5 text-primary" />
          <span>Vision Simulator</span>
        </h3>
        <span className="text-[10px] text-ink-subtle">Target site only</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {VISION_FILTERS.map((vf) => {
          const selected = activeVisionFilterId === vf.id;
          return (
            <button
              key={vf.id}
              type="button"
              onClick={() => onSelectVisionFilter(vf.id)}
              aria-pressed={selected}
              className={`rounded-xl px-2.5 py-1.5 text-left transition-colors last:col-span-2 ${
                selected
                  ? 'bg-primary-container/60 text-ink ring-1 ring-primary/50'
                  : 'bg-surface-sc-high text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
              }`}
            >
              <p className="truncate text-[11px] font-semibold">{vf.label}</p>
              <p className="truncate text-[10px] text-ink-subtle">{vf.detail}</p>
            </button>
          );
        })}
      </div>
    </section>

    <div className="space-y-2.5">
      {THEME_REMIX_OPTIONS.map((opt) => {
        const isSelected = activeThemeRemixId === opt.id;
        return (
          <article
            key={opt.id}
            className={`flex flex-col gap-3 rounded-2xl p-3.5 transition-colors ring-1 ${
              isSelected
                ? 'bg-primary-container/25 ring-primary/60'
                : 'bg-surface-sc-low ring-outline-variant/60 hover:ring-outline/50'
            }`}
          >
            <div className="space-y-2">
              <div className="flex items-center gap-1.5">
                {opt.swatches.map((hex, idx) => (
                  <span
                    key={`${opt.id}-${idx}`}
                    className="h-6 flex-1 rounded-lg ring-1 ring-white/10"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div>
                <h3 className="text-[12px] font-semibold tracking-[-0.01em] text-ink">{opt.name}</h3>
                <p className="mt-0.5 text-[11px] leading-relaxed text-ink-muted">{opt.summary}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onApplyThemeRemix(opt)}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                isSelected
                  ? 'bg-emerald-600 text-white'
                  : 'bg-primary text-white hover:bg-primary-hover'
              }`}
            >
              {isSelected ? <Check className="h-3.5 w-3.5" /> : <Palette className="h-3.5 w-3.5" />}
              <span>{isSelected ? 'Active on Page' : 'Preview Theme'}</span>
            </button>
          </article>
        );
      })}
    </div>
  </div>
);
