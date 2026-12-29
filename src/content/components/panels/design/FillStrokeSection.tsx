import React from 'react';
import { ChevronDown, Palette, Pipette, RotateCcw, Square } from 'lucide-react';
import type { DesignToken } from '../../../../types/editor';
import { ScrubLabel, cssColorToHex, type NumericKeyDownHandler } from './shared';

interface ContrastBadge {
  ratio: number;
  label: string;
}

interface FillStrokeSectionProps {
  open?: boolean;
  onToggle?: () => void;
  designTokens: DesignToken[];
  contrast: ContrastBadge | null;
  hasEyeDropper: boolean;
  modifiedProps?: Set<string>;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
  onResetProperty?: (prop: string) => void;
  onEyedropper: (prop: string) => void;
  onNumericKeyDown: NumericKeyDownHandler;
}

export const FillStrokeSection: React.FC<FillStrokeSectionProps> = ({
  open = true,
  onToggle,
  designTokens,
  contrast,
  hasEyeDropper,
  modifiedProps,
  getVal,
  onStyleChange,
  onResetProperty,
  onEyedropper,
  onNumericKeyDown,
}) => {
  const colorTokens = designTokens.filter((t) => t.category === 'color');

  return (
    <section className="morph-card-tonal overflow-hidden">
      <div className="flex items-center justify-between gap-2 px-3 py-2.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className={`flex min-w-0 flex-1 items-center gap-1.5 text-left text-[11px] font-semibold text-ink-muted ${
            onToggle ? 'cursor-pointer hover:text-ink' : 'cursor-default'
          }`}
        >
          <Palette className="h-3.5 w-3.5 shrink-0 text-ink-subtle" strokeWidth={1.75} />
          <span>Fill &amp; Stroke</span>
          {onToggle && (
            <ChevronDown
              className={`ml-auto h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-200 morph-ease ${
                open ? 'rotate-180' : ''
              }`}
              strokeWidth={1.75}
            />
          )}
        </button>
        {contrast && open && (
          <span
            title={`WCAG contrast ratio: ${contrast.ratio}:1`}
            className={`shrink-0 rounded-full bg-surface-sc-high px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
              contrast.label === 'Fail' ? 'text-figma-red' : 'text-figma-green'
            }`}
          >
            {contrast.ratio}:1 · {contrast.label}
          </span>
        )}
      </div>

      {open && (
        <div className="space-y-2.5 px-3 pb-3">
          {[
            { label: 'Fill', prop: 'backgroundColor' },
            { label: 'Text', prop: 'color' },
          ].map(({ label, prop }) => {
            const val = getVal(prop);
            const isModified = Boolean(modifiedProps?.has(prop));
            return (
              <div key={prop} className="group flex items-center gap-2">
                <span
                  className={`flex w-10 shrink-0 items-center gap-1 text-[11px] font-medium ${
                    isModified ? 'text-primary' : 'text-ink-subtle'
                  }`}
                >
                  <span>{label}</span>
                  {isModified && (
                    <span aria-hidden="true" className="h-[5px] w-[5px] shrink-0 rounded-full bg-primary" />
                  )}
                </span>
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
                  {isModified && onResetProperty && (
                    <button
                      type="button"
                      onClick={() => onResetProperty(prop)}
                      aria-label={`Reset ${label}`}
                      title={`Reset ${label}`}
                      className="morph-press flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-ink-subtle opacity-0 transition-opacity hover:bg-surface-sc-highest hover:text-primary group-hover:opacity-100 focus:opacity-100"
                    >
                      <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  )}
                  {hasEyeDropper && (
                    <button
                      type="button"
                      onClick={() => onEyedropper(prop)}
                      title="Pick color from page [I]"
                      aria-label={`Pick ${label} color from page`}
                      className="morph-press flex h-7 w-7 min-h-[28px] min-w-[28px] shrink-0 items-center justify-center rounded-full text-ink-subtle hover:bg-surface-sc-highest hover:text-primary"
                    >
                      <Pipette className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          <div className="group flex items-center gap-2">
            <span
              className={`flex w-10 shrink-0 items-center gap-1 text-[11px] font-medium ${
                modifiedProps?.has('borderWidth') ? 'text-primary' : 'text-ink-subtle'
              }`}
            >
              <span>Border</span>
              {modifiedProps?.has('borderWidth') && (
                <span aria-hidden="true" className="h-[5px] w-[5px] shrink-0 rounded-full bg-primary" />
              )}
            </span>
            <label
              title="Border Width (drag icon or ↑/↓)"
              className="morph-field-tonal flex h-8 flex-1 items-center gap-1.5 px-2.5"
            >
              <ScrubLabel
                label={<Square className="h-3.5 w-3.5" strokeWidth={1.75} />}
                value={getVal('borderWidth', '0px')}
                modified={modifiedProps?.has('borderWidth')}
                onReset={onResetProperty ? () => onResetProperty('borderWidth') : undefined}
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
        </div>
      )}
    </section>
  );
};
