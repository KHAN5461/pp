import React from 'react';
import { ChevronDown, Palette, Pipette, RotateCcw, Square } from 'lucide-react';
import type { DesignToken } from '../../../../types/editor';
import { ScrubLabel, cssColorToHex, type NumericKeyDownHandler } from './shared';

interface ContrastBadge {
  ratio: number;
  label: string;
  text?: string;
  passes?: boolean;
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
  children?: React.ReactNode;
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
  children,
}) => {
  const colorTokens = designTokens.filter((t) => t.category === 'color');

  return (
    <section className="py-3">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          aria-expanded={open}
          onClick={onToggle}
          className={`flex min-w-0 flex-1 items-center gap-1.5 text-left text-[12px] font-semibold text-ink transition-colors ${
            onToggle ? 'cursor-pointer' : 'cursor-default'
          }`}
        >
          <Palette className="h-3.5 w-3.5 shrink-0 text-ink-subtle" strokeWidth={1.75} />
          <span>Appearance</span>
          {contrast && open && (
            <span
              title={`WCAG contrast ratio: ${contrast.ratio}:1 vs parent background`}
              className={`ml-1 shrink-0 rounded-[6px] bg-surface-input px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums ${
                contrast.passes === false || contrast.label === 'Fail'
                  ? 'text-[var(--morph-danger-fg)]'
                  : 'text-[var(--morph-emerald-fg)]'
              }`}
            >
              {contrast.text ?? `${contrast.ratio.toFixed(1)}:1 ${contrast.label}`}
            </span>
          )}
          {onToggle && (
            <ChevronDown
              className={`ml-auto h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-200 morph-ease ${
                open ? 'rotate-180' : ''
              }`}
              strokeWidth={1.75}
            />
          )}
        </button>
      </div>

      <div
        className="morph-collapse"
        data-open={open ? 'true' : 'false'}
        {...(!open ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
      >
        <div className="morph-collapse-inner">
          <div className="mt-2.5 space-y-2">
          {[
            { label: 'Fill', prop: 'backgroundColor' },
            { label: 'Text', prop: 'color' },
          ].map(({ label, prop }) => {
            const val = getVal(prop);
            const isModified = Boolean(modifiedProps?.has(prop));
            return (
              <div key={prop} className="group flex items-center gap-2">
                <span
                  className={`flex w-11 shrink-0 items-center gap-1 text-[11px] font-medium ${
                    isModified ? 'text-[var(--morph-primary-fg)]' : 'text-ink-subtle'
                  }`}
                >
                  <span>{label}</span>
                  {isModified && (
                    <span
                      aria-hidden="true"
                      className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#2563EB]"
                    />
                  )}
                </span>
                <div className="morph-field-tonal flex h-7 min-w-0 flex-1 items-center gap-2 rounded-[7px] bg-[var(--morph-input-well)] px-2 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]">
                  <label className="relative h-4 w-4 shrink-0 cursor-pointer overflow-hidden rounded-[5px] ring-1 ring-inset ring-black/20">
                    <input
                      type="color"
                      aria-label={`${label} color picker`}
                      value={cssColorToHex(val)}
                      onChange={(e) => onStyleChange(prop, e.target.value)}
                      className="absolute -inset-1 h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                    />
                  </label>
                  <input
                    type="text"
                    aria-label={`${label} color`}
                    value={val}
                    onChange={(e) => onStyleChange(prop, e.target.value)}
                    className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
                  />
                  {isModified && onResetProperty && (
                    <button
                      type="button"
                      onClick={() => onResetProperty(prop)}
                      aria-label={`Reset ${label}`}
                      title={`Reset ${label}`}
                      className="morph-press flex h-5 w-5 shrink-0 items-center justify-center rounded-[6px] text-ink-subtle opacity-0 transition-opacity hover:bg-surface-hover hover:text-[var(--morph-primary-fg)] group-hover:opacity-100 focus:opacity-100"
                    >
                      <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEyedropper(prop)}
                    title={
                      hasEyeDropper
                        ? 'Pick color from page [I]'
                        : 'Eyedropper unsupported in this browser — click swatch or edit hex'
                    }
                    aria-label={`Pick ${label} color from page`}
                    className={`morph-press flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] ${
                      hasEyeDropper
                        ? 'text-ink-subtle hover:bg-surface-hover hover:text-[var(--morph-primary-fg)]'
                        : 'text-ink-subtle/50 hover:bg-surface-hover'
                    }`}
                  >
                    <Pipette className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>
              </div>
            );
          })}

          <div className="group flex items-center gap-2">
            <span
              className={`flex w-11 shrink-0 items-center gap-1 text-[11px] font-medium ${
                modifiedProps?.has('borderWidth') ? 'text-[var(--morph-primary-fg)]' : 'text-ink-subtle'
              }`}
            >
              <span>Border</span>
              {modifiedProps?.has('borderWidth') && (
                <span
                  aria-hidden="true"
                  className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#2563EB]"
                />
              )}
            </span>
            <label
              title="Border Width (drag icon or ↑/↓)"
              className="morph-field-tonal flex h-7 flex-1 items-center gap-1.5 rounded-[7px] bg-[var(--morph-input-well)] px-2.5 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]"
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
                aria-label="Border width"
                value={getVal('borderWidth', '0px')}
                onChange={(e) => onStyleChange('borderWidth', e.target.value)}
                onKeyDown={(e) => onNumericKeyDown('borderWidth', getVal('borderWidth', '0px'), e)}
                className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
              />
            </label>
          </div>

          {colorTokens.length > 0 && (
            <div className="space-y-1.5 border-t border-[var(--morph-hairline)] pt-2">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-ink-subtle">Page Palette</span>
                <span className="text-[11px] text-ink-subtle">Shift+Click for text</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {colorTokens.slice(0, 12).map((tok) => (
                  <button
                    key={tok.name}
                    type="button"
                    title={`${tok.name}: ${tok.value} (Shift+Click for text)`}
                    aria-label={`Apply token ${tok.name}`}
                    onClick={(e) =>
                      onStyleChange(e.shiftKey ? 'color' : 'backgroundColor', `var(${tok.name})`)
                    }
                    className="morph-press h-5 w-5 rounded-[6px] ring-1 ring-inset ring-black/20 transition-transform hover:scale-110"
                    style={{ background: tok.value }}
                  />
                ))}
              </div>
            </div>
          )}

          {children}
          </div>
        </div>
      </div>
    </section>
  );
};
