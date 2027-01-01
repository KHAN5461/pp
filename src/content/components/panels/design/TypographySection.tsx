import React from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  MoveVertical,
  Type,
} from 'lucide-react';
import { ScrubLabel, type NumericKeyDownHandler } from './shared';

interface TypographySectionProps {
  open: boolean;
  modifiedProps?: Set<string>;
  onToggle: () => void;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
  onResetProperty?: (prop: string) => void;
  onLoadFont: (fontFamily: string) => void;
  onNumericKeyDown: NumericKeyDownHandler;
}

export const TypographySection: React.FC<TypographySectionProps> = ({
  open,
  modifiedProps,
  onToggle,
  getVal,
  onStyleChange,
  onResetProperty,
  onLoadFont,
  onNumericKeyDown,
}) => (
  <section className="py-3">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex w-full items-center justify-between gap-2 text-left text-[12px] font-semibold text-ink transition-colors"
    >
      <span className="flex items-center gap-1.5">
        <Type className="h-3.5 w-3.5 shrink-0 text-ink-subtle" strokeWidth={1.75} />
        <span>Typography</span>
      </span>
      <ChevronDown
        className={`h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-200 morph-ease ${
          open ? 'rotate-180' : ''
        }`}
        strokeWidth={1.75}
      />
    </button>

    <div
      className="morph-collapse"
      data-open={open ? 'true' : 'false'}
      {...(!open ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
    >
      <div className="morph-collapse-inner">
        <div className="mt-2.5 space-y-2">
        <div className="grid grid-cols-3 gap-[6px]">
          <select
            aria-label="Font family"
            value={getVal('fontFamily', '')}
            onChange={(e) => {
              const font = e.target.value;
              if (font) {
                onLoadFont(font);
                onStyleChange('fontFamily', `'${font}', sans-serif`);
              }
            }}
            className="morph-field-tonal col-span-2 h-7 rounded-[7px] bg-[var(--morph-input-well)] px-2 text-[12px] text-ink outline-none ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]"
          >
            <option value="">Font (Current)</option>
            {['Plus Jakarta Sans', 'Manrope', 'DM Sans', 'JetBrains Mono', 'Inter'].map((f) => (
              <option key={f} value={f} className="bg-surface-input text-ink">
                {f}
              </option>
            ))}
          </select>

          <label
            title="Font Weight"
            className="group morph-field-tonal flex h-7 items-center gap-1 rounded-[7px] bg-[var(--morph-input-well)] px-2 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]"
          >
            <Bold className="h-3.5 w-3.5 shrink-0 text-ink-subtle" strokeWidth={1.75} />
            <select
              aria-label="Font weight"
              value={getVal('fontWeight', '400')}
              onChange={(e) => onStyleChange('fontWeight', e.target.value)}
              className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
            >
              {['300', '400', '500', '600', '700', '800'].map((w) => (
                <option key={w} value={w} className="bg-surface-input text-ink">
                  {w}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-[6px]">
          <label
            title="Font Size (drag T or ↑/↓)"
            className="group morph-field-tonal flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--morph-input-well)] px-2 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]"
          >
            <ScrubLabel
              label="T"
              value={getVal('fontSize')}
              min={6}
              modified={modifiedProps?.has('fontSize')}
              onReset={onResetProperty ? () => onResetProperty('fontSize') : undefined}
              twProp="fontSize"
              onChange={(v) => onStyleChange('fontSize', v)}
              title="Drag horizontally to scrub font size (Shift for 10px)"
            />
            <input
              type="text"
              aria-label="Font size"
              value={getVal('fontSize')}
              onChange={(e) => onStyleChange('fontSize', e.target.value)}
              onKeyDown={(e) => onNumericKeyDown('fontSize', getVal('fontSize'), e, { min: 6 })}
              className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
            />
          </label>

          <label
            title="Line Height (drag icon or type value)"
            className="group morph-field-tonal flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--morph-input-well)] px-2 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]"
          >
            <ScrubLabel
              label={<MoveVertical className="h-3.5 w-3.5" strokeWidth={1.75} />}
              value={getVal('lineHeight')}
              min={0}
              modified={modifiedProps?.has('lineHeight')}
              onReset={onResetProperty ? () => onResetProperty('lineHeight') : undefined}
              onChange={(v) => onStyleChange('lineHeight', v)}
              title="Drag horizontally to scrub line height"
            />
            <input
              type="text"
              aria-label="Line height"
              value={getVal('lineHeight')}
              onChange={(e) => onStyleChange('lineHeight', e.target.value)}
              className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
            />
          </label>
        </div>

        <div className="grid grid-cols-4 gap-0.5 rounded-[10px] bg-surface-input p-1">
          {[
            { val: 'left', Icon: AlignLeft, label: 'Align Left' },
            { val: 'center', Icon: AlignCenter, label: 'Align Center' },
            { val: 'right', Icon: AlignRight, label: 'Align Right' },
            { val: 'justify', Icon: AlignJustify, label: 'Justify' },
          ].map(({ val, Icon, label }) => (
            <button
              key={val}
              type="button"
              onClick={() => onStyleChange('textAlign', val)}
              title={label}
              aria-label={label}
              aria-pressed={getVal('textAlign') === val}
              className={`morph-press flex h-7 items-center justify-center rounded-[7px] ${
                getVal('textAlign') === val
                  ? 'morph-pill-active'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          ))}
        </div>
        </div>
      </div>
    </div>
  </section>
);
