import React from 'react';
import {
  ALargeSmall,
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  MoveHorizontal,
  MoveVertical,
  Type,
} from 'lucide-react';
import { ScrubLabel, type NumericKeyDownHandler } from './shared';

interface TypographySectionProps {
  open: boolean;
  compactMode: boolean;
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
  compactMode,
  modifiedProps,
  onToggle,
  getVal,
  onStyleChange,
  onResetProperty,
  onLoadFont,
  onNumericKeyDown,
}) => (
  <section className="morph-card-tonal space-y-2.5 p-3">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex w-full items-center justify-between text-[11px] font-semibold text-ink-muted transition-colors hover:text-ink"
    >
      <span className="flex items-center gap-1.5">
        <Type className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
        <span>Typography</span>
      </span>
      <ChevronDown
        className={`h-3.5 w-3.5 text-ink-subtle transition-transform duration-200 morph-ease ${
          open ? 'rotate-180' : ''
        }`}
        strokeWidth={1.75}
      />
    </button>

    {open && (
      <div className="space-y-2">
        <select
          value={getVal('fontFamily', '')}
          onChange={(e) => {
            const font = e.target.value;
            if (font) {
              onLoadFont(font);
              onStyleChange('fontFamily', `'${font}', sans-serif`);
            }
          }}
          className="morph-field-tonal h-8 w-full px-2.5 text-[11px] text-ink outline-none"
        >
          <option value="">Font Family (Current)</option>
          {['Plus Jakarta Sans', 'Manrope', 'DM Sans', 'JetBrains Mono', 'Inter'].map((f) => (
            <option key={f} value={f} className="bg-surface text-ink">
              {f}
            </option>
          ))}
        </select>

        <div className="grid grid-cols-2 gap-1.5">
          <label
            title="Font Size (drag icon or ↑/↓)"
            className="morph-field-tonal flex h-8 items-center gap-1.5 px-2.5"
          >
            <ScrubLabel
              label={<ALargeSmall className="h-3.5 w-3.5" strokeWidth={1.75} />}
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
              value={getVal('fontSize')}
              onChange={(e) => onStyleChange('fontSize', e.target.value)}
              onKeyDown={(e) => onNumericKeyDown('fontSize', getVal('fontSize'), e, { min: 6 })}
              className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none"
            />
          </label>
          <label
            title="Font Weight"
            className="morph-field-tonal flex h-8 items-center gap-1.5 px-2.5"
          >
            <Bold className="h-3.5 w-3.5 shrink-0 text-ink-subtle" strokeWidth={1.75} />
            <select
              value={getVal('fontWeight', '400')}
              onChange={(e) => onStyleChange('fontWeight', e.target.value)}
              className="min-w-0 flex-1 bg-transparent py-0.5 font-mono text-[11px] leading-none text-ink outline-none"
            >
              {['300', '400', '500', '600', '700', '800'].map((w) => (
                <option key={w} value={w} className="bg-surface text-ink">
                  {w}
                </option>
              ))}
            </select>
          </label>

          <div className="col-span-2 grid grid-cols-4 gap-0.5 rounded-full bg-surface-sc-high p-0.5">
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
                className={`morph-press flex h-7 items-center justify-center rounded-full ${
                  getVal('textAlign') === val
                    ? 'morph-pill-active'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            ))}
          </div>

          {!compactMode && (
            <>
              <label
                title="Line Height (drag icon or type value)"
                className="morph-field-tonal flex h-8 items-center gap-1.5 px-2.5"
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
                  value={getVal('lineHeight')}
                  onChange={(e) => onStyleChange('lineHeight', e.target.value)}
                  className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none"
                />
              </label>
              <label
                title="Letter Spacing (drag icon or type value)"
                className="morph-field-tonal flex h-8 items-center gap-1.5 px-2.5"
              >
                <ScrubLabel
                  label={<MoveHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />}
                  value={getVal('letterSpacing')}
                  min={-10}
                  step={0.5}
                  shiftStep={2}
                  decimals={1}
                  modified={modifiedProps?.has('letterSpacing')}
                  onReset={onResetProperty ? () => onResetProperty('letterSpacing') : undefined}
                  onChange={(v) => onStyleChange('letterSpacing', v)}
                  title="Drag horizontally to scrub letter spacing"
                />
                <input
                  type="text"
                  value={getVal('letterSpacing')}
                  onChange={(e) => onStyleChange('letterSpacing', e.target.value)}
                  className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none"
                />
              </label>
            </>
          )}
        </div>
      </div>
    )}
  </section>
);
