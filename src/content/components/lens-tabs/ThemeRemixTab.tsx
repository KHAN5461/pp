import React from 'react';
import { Check, Palette, RotateCcw } from 'lucide-react';
import type { VisualScanSnapshot } from '../../../types/editor';
import { THEME_REMIX_OPTIONS } from '../../../utils/visualAnalyzer';

interface ThemeRemixTabProps {
  snapshot: VisualScanSnapshot;
  activeRemixId: string | null;
  onApplyRemix: (id: string, name: string, globalCss: string, patches: Array<{ vreId: string; styles: Record<string, string> }>) => void;
  onCopyText: (text: string, label: string) => void;
}

export const ThemeRemixTab: React.FC<ThemeRemixTabProps> = ({
  snapshot,
  activeRemixId,
  onApplyRemix,
  onCopyText,
}) => {
  const effectiveActive = activeRemixId ?? 'remix-original';

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
          <Palette className="h-3.5 w-3.5 text-primary" />
          <span>Live Theme Remix</span>
        </div>
        {effectiveActive !== 'remix-original' && (
          <button
            type="button"
            onClick={() => onApplyRemix('remix-original', 'Original Site Palette', '', [])}
            className="inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2 py-0.5 text-[10px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            <RotateCcw className="h-2.5 w-2.5" />
            <span>Reset</span>
          </button>
        )}
      </div>

      <p className="text-[10.5px] leading-relaxed text-ink-muted">
        Preview cohesive surface &amp; ink palettes across the live page without modifying source files.
      </p>

      <div className="space-y-2">
        {THEME_REMIX_OPTIONS.map((opt) => {
          const isActive = effectiveActive === opt.id;
          return (
            <div
              key={opt.id}
              data-active={isActive ? 'true' : 'false'}
              className={`rounded-2xl border p-3 transition-colors ${
                isActive
                  ? 'border-primary bg-surface-sc-high ring-1 ring-primary/50'
                  : 'border-surface-border bg-surface-sc-low hover:border-outline-variant'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[11.5px] font-semibold text-ink">
                      {opt.name}
                    </span>
                    {isActive && (
                      <Check className="h-3.5 w-3.5 shrink-0 text-primary" />
                    )}
                  </div>
                  <p className="mt-0.5 text-[10px] leading-relaxed text-ink-muted">
                    {opt.summary}
                  </p>
                </div>
              </div>

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5" aria-label={`${opt.name} swatches`}>
                  {opt.swatches.map((hex) => (
                    <span
                      key={hex}
                      title={hex}
                      style={{ backgroundColor: hex }}
                      className="h-4 w-4 rounded-full ring-1 ring-black/20 dark:ring-white/20"
                    />
                  ))}
                </div>

                <div className="flex items-center gap-1.5">
                  {opt.globalCss.trim().length > 0 && (
                    <button
                      type="button"
                      onClick={() => onCopyText(opt.globalCss.trim(), `Copied ${opt.name} CSS`)}
                      className={`rounded-full px-2 py-1 text-[10px] font-medium whitespace-nowrap hover:bg-surface-sc-highest hover:text-ink ${
                        isActive
                          ? 'bg-surface-sc-highest text-ink ring-1 ring-outline-variant/60'
                          : 'bg-surface-sc-high text-ink-muted'
                      }`}
                    >
                      Copy CSS
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      onApplyRemix(opt.id, opt.name, opt.globalCss, opt.buildPatches(snapshot))
                    }
                    className={`rounded-full px-2.5 py-1 text-[10px] font-semibold whitespace-nowrap transition-colors ${
                      isActive
                        ? 'bg-primary text-white'
                        : 'bg-ink text-surface-elevated hover:opacity-90'
                    }`}
                  >
                    {isActive ? 'Active' : opt.id === 'remix-original' ? 'Restore' : 'Preview'}
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
