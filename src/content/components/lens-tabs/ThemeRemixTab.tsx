import React from 'react';
import { Palette, RotateCcw } from 'lucide-react';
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
  <div className="space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-[11px] text-ink-muted">
        Remix any site’s surface palette globally or test accessibility with live vision filters.
      </p>
      {((activeThemeRemixId && activeThemeRemixId !== 'remix-original') || activeVisionFilterId !== 'none') && (
        <button
          type="button"
          onClick={onClearPreview}
          className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-300 whitespace-nowrap"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset Palette</span>
        </button>
      )}
    </div>

    <section className="rounded-xl border border-surface-border bg-surface-elevated p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <h3 className="text-[11px] font-semibold">Accessibility Vision Simulator</h3>
        <span className="font-mono text-[10px] text-ink-subtle">Applies only to target site</span>
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
        {VISION_FILTERS.map((vf) => {
          const selected = activeVisionFilterId === vf.id;
          return (
            <button
              key={vf.id}
              type="button"
              onClick={() => onSelectVisionFilter(vf.id)}
              className={`rounded-lg border px-2.5 py-1.5 text-left transition-colors last:col-span-2 sm:last:col-span-1 ${
                selected
                  ? 'border-blue-500 bg-blue-500/15 text-ink'
                  : 'border-surface-border bg-surface-input text-ink-muted hover:text-ink'
              }`}
            >
              <p className="truncate text-[11px] font-semibold">{vf.label}</p>
              <p className="truncate text-[10px] text-ink-subtle">{vf.detail}</p>
            </button>
          );
        })}
      </div>
    </section>

    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      {THEME_REMIX_OPTIONS.map((opt) => {
        const isSelected = activeThemeRemixId === opt.id;
        return (
          <article
            key={opt.id}
            className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
              isSelected
                ? 'border-cyan-500 bg-cyan-500/10'
                : 'border-surface-border bg-surface-elevated'
            }`}
          >
            <div className="space-y-2.5">
              <div className="flex items-center gap-1.5">
                {opt.swatches.map((hex, idx) => (
                  <span
                    key={`${opt.id}-${idx}`}
                    className="h-6 flex-1 rounded-md border border-white/15"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <div>
                <h3 className="text-[12px] font-semibold">{opt.name}</h3>
                <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{opt.summary}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onApplyThemeRemix(opt)}
              className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap transition ${
                isSelected
                  ? 'bg-emerald-600 text-white'
                  : 'bg-blue-600 text-white hover:bg-blue-500'
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              <span>{isSelected ? 'Active on Page' : 'Preview Theme'}</span>
            </button>
          </article>
        );
      })}
    </div>
  </div>
);
