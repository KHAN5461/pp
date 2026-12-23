import React from 'react';
import { Palette, Pipette } from 'lucide-react';
import type { DesignToken } from '../../../../types/editor';
import { cssColorToHex, type NumericKeyDownHandler } from './shared';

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
    <div className="space-y-2 p-3">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
          <Palette className="h-3 w-3 text-ink-subtle" />
          <span>Fill &amp; Stroke</span>
        </div>
        {contrast && (
          <span
            title={`WCAG contrast ratio: ${contrast.ratio}:1`}
            className={`font-mono text-[10px] font-semibold tabular-nums ${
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
          <div key={prop} className="flex items-center gap-1.5">
            <span className="w-7 shrink-0 text-[10px] text-ink-subtle">{label}</span>
            <div className="flex min-w-0 flex-1 items-center gap-1 rounded-md bg-surface-input px-1.5 py-1 focus-within:ring-1 focus-within:ring-figma-blue">
              <label className="relative h-4 w-4 shrink-0 cursor-pointer overflow-hidden rounded border border-surface-border">
                <input
                  type="color"
                  value={cssColorToHex(val)}
                  onChange={(e) => onStyleChange(prop, e.target.value)}
                  className="absolute -inset-1 h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                />
              </label>
              <input
                type="text"
                value={val}
                onChange={(e) => onStyleChange(prop, e.target.value)}
                className="min-w-0 flex-1 bg-transparent font-mono text-[10px] text-ink outline-none"
              />
              {hasEyeDropper && (
                <button
                  type="button"
                  onClick={() => onEyedropper(prop)}
                  title="Pick color from page"
                  className="shrink-0 rounded p-0.5 text-ink-subtle hover:text-figma-blue"
                >
                  <Pipette className="h-3 w-3" />
                </button>
              )}
            </div>
          </div>
        );
      })}
      <div className="flex items-center gap-1.5">
        <span className="w-8 text-[10px] text-ink-subtle">Border</span>
        <input
          type="text"
          value={getVal('borderWidth', '0px')}
          onChange={(e) => onStyleChange('borderWidth', e.target.value)}
          onKeyDown={(e) => onNumericKeyDown('borderWidth', getVal('borderWidth', '0px'), e)}
          className="flex-1 rounded-md bg-surface-input px-2 py-1 font-mono text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
        />
      </div>
      {colorTokens.length > 0 && (
        <div className="space-y-1 pt-1">
          <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-wider text-ink-subtle">
            <span>Page Tokens</span>
            <span>Click: Fill · Shift: Text</span>
          </div>
          <div className="flex flex-wrap gap-1">
            {colorTokens.slice(0, 12).map((tok) => (
              <button
                key={tok.name}
                type="button"
                title={`${tok.name}: ${tok.value}`}
                onClick={(e) =>
                  onStyleChange(e.shiftKey ? 'color' : 'backgroundColor', `var(${tok.name})`)
                }
                className="h-4 w-4 rounded border border-surface-border transition hover:scale-110"
                style={{ background: tok.value }}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
