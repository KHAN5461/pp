import React from 'react';
import { Palette, Pipette, Square } from 'lucide-react';
import type { DesignToken } from '../../../../types/editor';
import { ScrubLabel, cssColorToHex, type NumericKeyDownHandler } from './shared';

interface ContrastBadge {
  ratio: number;
  label: string;
}

interface FillStrokeSectionProps {
  designTokens: DesignToken[];
  contrast: ContrastBadge | null;
  hasEyeDropper: boolean;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
  onEyedropper: (prop: string) => void;
  onNumericKeyDown: NumericKeyDownHandler;
}

export const FillStrokeSection: React.FC<FillStrokeSectionProps> = ({
  designTokens,
  contrast,
  hasEyeDropper,
  getVal,
  onStyleChange,
  onEyedropper,
  onNumericKeyDown,
}) => {
  const colorTokens = designTokens.filter((t) => t.category === 'color');

  return (
    <section className="morph-card-tonal space-y-2.5 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
          <Palette className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
          <span>Fill &amp; Stroke</span>
        </div>
        {contrast && (
          <span
            title={`WCAG contrast ratio: ${contrast.ratio}:1`}
            className={`rounded-full bg-surface-sc-high px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
              contrast.label === 'Fail' ? 'text-figma-red' : 'text-figma-green'
            }`}
          >
            {contrast.ratio}:1 · {contrast.label}
          </span>
        )}
      </div>

      {[
        { label: 'Fill', prop: 'backgroundColor' },
        { label: 'Text', prop: 'color' },
      ].map(({ label, prop }) => {
        const val = getVal(prop);
        return (
          <div key={prop} className="flex items-center gap-2">
            <span className="w-8 shrink-0 text-[11px] font-medium text-ink-subtle">{label}</span>
            <div className="morph-field-tonal flex h-8 min-w-0 flex-1 items-center gap-2 px-2">
              <label className="relative h-5 w-5 shrink-0 cursor-pointer overflow-hidden rounded-full ring-1 ring-inset ring-black/15">
                <input
                  type="color"
                  value={cssColorToHex(val)}
                  onChange={(e) => onStyleChange(prop, e.target.value)}
                  className="absolute -inset-1 h-7 w-7 cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
              <input
                type="text"
                value={val}
                onChange={(e) => onStyleChange(prop, e.target.value)}
                className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none"
              />
              {hasEyeDropper && (
                <button
                  type="button"
                  onClick={() => onEyedropper(prop)}
                  title="Pick color from page"
                  className="morph-press flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-subtle hover:bg-surface-sc-highest hover:text-primary"
                >
                  <Pipette className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>
        );
      })}

      <div className="flex items-center gap-2">
        <span className="w-8 shrink-0 text-[11px] font-medium text-ink-subtle">Border</span>
        <label
          title="Border Width (drag icon or ↑/↓)"
          className="morph-field-tonal flex h-8 flex-1 items-center gap-1.5 px-2.5"
        >
          <ScrubLabel
            label={<Square className="h-3.5 w-3.5" strokeWidth={1.75} />}
            value={getVal('borderWidth', '0px')}
            onChange={(v) => onStyleChange('borderWidth', v)}
            title="Drag horizontally to scrub border width (Shift for 10px)"
          />
          <input
            type="text"
            value={getVal('borderWidth', '0px')}
            onChange={(e) => onStyleChange('borderWidth', e.target.value)}
            onKeyDown={(e) => onNumericKeyDown('borderWidth', getVal('borderWidth', '0px'), e)}
            className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none"
          />
        </label>
      </div>

      {colorTokens.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center justify-between text-[11px] font-medium text-ink-subtle">
            <span>Tokens</span>
            <span className="text-[11px]">Click: Fill · Shift: Text</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {colorTokens.slice(0, 12).map((tok) => (
              <button
                key={tok.name}
                type="button"
                title={`${tok.name}: ${tok.value}`}
                onClick={(e) =>
                  onStyleChange(e.shiftKey ? 'color' : 'backgroundColor', `var(${tok.name})`)
                }
                className="morph-press h-5 w-5 rounded-full ring-1 ring-inset ring-black/15 transition-transform hover:scale-110"
                style={{ background: tok.value }}
              />
            ))}
          </div>
        </div>
      )}
    </section>
  );
};
