import React from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Bold,
  ChevronDown,
  ChevronUp,
  Type,
} from 'lucide-react';
import type { NumericKeyDownHandler } from './shared';

interface TypographySectionProps {
  open: boolean;
  compactMode: boolean;
  onToggle: () => void;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
  onLoadFont: (fontFamily: string) => void;
  onNumericKeyDown: NumericKeyDownHandler;
}

export const TypographySection: React.FC<TypographySectionProps> = ({
  open,
  compactMode,
  onToggle,
  getVal,
  onStyleChange,
  onLoadFont,
  onNumericKeyDown,
}) => (
  <div className="space-y-1.5 p-3">
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center justify-between text-[10px] font-semibold text-ink-muted hover:text-ink"
    >
      <span className="flex items-center gap-1.5">
        <Type className="h-3 w-3 text-ink-subtle" />
        <span>Typography</span>
      </span>
      {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
    </button>
    {open && (
      <>
        <select
          value={getVal('fontFamily', '')}
          onChange={(e) => {
            const font = e.target.value;
            if (font) {
              onLoadFont(font);
              onStyleChange('fontFamily', `'${font}', sans-serif`);
            }
          }}
          className="w-full rounded-md bg-surface-input px-2 py-1 text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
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
            title="Font Size (↑/↓ to adjust)"
            className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
          >
            <span className="text-[9px] font-semibold text-ink-subtle">Sz</span>
            <input
              type="text"
              value={getVal('fontSize')}
              onChange={(e) => onStyleChange('fontSize', e.target.value)}
              onKeyDown={(e) => onNumericKeyDown('fontSize', getVal('fontSize'), e, { min: 6 })}
              className="w-full bg-transparent font-mono text-[10px] text-ink outline-none"
            />
          </label>
          <label
            title="Font Weight"
            className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
          >
            <Bold className="h-3 w-3 shrink-0 text-ink-subtle" />
            <select
              value={getVal('fontWeight', '400')}
              onChange={(e) => onStyleChange('fontWeight', e.target.value)}
              className="w-full bg-transparent py-0.5 font-mono text-[10px] leading-none text-ink outline-none"
            >
              {['300', '400', '500', '600', '700', '800'].map((w) => (
                <option key={w} value={w} className="bg-surface text-ink">
                  {w}
                </option>
              ))}
            </select>
          </label>
          <div className="col-span-2 grid grid-cols-4 gap-1">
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
                className={`flex items-center justify-center rounded py-1 transition ${
                  getVal('textAlign') === val
                    ? 'bg-figma-blue text-white'
                    : 'bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink'
                }`}
              >
                <Icon className="h-3 w-3" />
              </button>
            ))}
          </div>
          {!compactMode && (
            <>
              <label
                title="Line Height"
                className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
              >
                <span className="text-[9px] font-semibold text-ink-subtle">LH</span>
                <input
                  type="text"
                  value={getVal('lineHeight')}
                  onChange={(e) => onStyleChange('lineHeight', e.target.value)}
                  className="w-full bg-transparent font-mono text-[10px] text-ink outline-none"
                />
              </label>
              <label
                title="Letter Spacing"
                className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
              >
                <span className="text-[9px] font-semibold text-ink-subtle">LS</span>
                <input
                  type="text"
                  value={getVal('letterSpacing')}
                  onChange={(e) => onStyleChange('letterSpacing', e.target.value)}
                  className="w-full bg-transparent font-mono text-[10px] text-ink outline-none"
                />
              </label>
            </>
          )}
        </div>
      </>
    )}
  </div>
);
