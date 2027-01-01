import React from 'react';
import { ChevronDown, Droplet, Maximize2 } from 'lucide-react';
import { ScrubLabel, type NumericKeyDownHandler } from './shared';

interface FrameSectionProps {
  open?: boolean;
  onToggle?: () => void;
  modifiedProps?: Set<string>;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
  onResetProperty?: (prop: string) => void;
  onNumericKeyDown: NumericKeyDownHandler;
}

export const FrameSection: React.FC<FrameSectionProps> = ({
  open = true,
  onToggle,
  modifiedProps,
  getVal,
  onStyleChange,
  onResetProperty,
  onNumericKeyDown,
}) => (
  <section className="py-3">
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={`flex w-full items-center justify-between gap-2 text-left text-[12px] font-semibold text-ink transition-colors ${
        onToggle ? 'cursor-pointer' : 'cursor-default'
      }`}
    >
      <span className="flex items-center gap-1.5">
        <Maximize2 className="h-3.5 w-3.5 shrink-0 text-ink-subtle" strokeWidth={1.75} />
        <span>Frame</span>
      </span>
      {onToggle && (
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-200 morph-ease ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.75}
        />
      )}
    </button>

    <div
      className="morph-collapse"
      data-open={open ? 'true' : 'false'}
      {...(!open ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
    >
      <div className="morph-collapse-inner">
        <div className="mt-2.5 grid grid-cols-2 gap-[6px]">
        <label className="group morph-field-tonal flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--morph-input-well)] px-2 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]">
          <ScrubLabel
            label="W"
            value={getVal('width')}
            modified={modifiedProps?.has('width')}
            onReset={onResetProperty ? () => onResetProperty('width') : undefined}
            onChange={(v) => onStyleChange('width', v)}
            title="Drag horizontally to scrub width (Shift for 10px)"
            className="min-w-[14px] tabular-nums"
          />
          <input
            type="text"
            aria-label="Width"
            value={getVal('width')}
            onChange={(e) => onStyleChange('width', e.target.value)}
            onKeyDown={(e) => onNumericKeyDown('width', getVal('width'), e)}
            className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
          />
        </label>

        <label className="group morph-field-tonal flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--morph-input-well)] px-2 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]">
          <ScrubLabel
            label="H"
            value={getVal('height')}
            modified={modifiedProps?.has('height')}
            onReset={onResetProperty ? () => onResetProperty('height') : undefined}
            onChange={(v) => onStyleChange('height', v)}
            title="Drag horizontally to scrub height (Shift for 10px)"
            className="min-w-[14px] tabular-nums"
          />
          <input
            type="text"
            aria-label="Height"
            value={getVal('height')}
            onChange={(e) => onStyleChange('height', e.target.value)}
            onKeyDown={(e) => onNumericKeyDown('height', getVal('height'), e)}
            className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
          />
        </label>

        <label
          title="Corner Radius (drag R or ↑/↓)"
          className="group morph-field-tonal flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--morph-input-well)] px-2 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]"
        >
          <ScrubLabel
            label="R"
            value={getVal('borderRadius', '0px')}
            modified={modifiedProps?.has('borderRadius')}
            onReset={onResetProperty ? () => onResetProperty('borderRadius') : undefined}
            twProp="borderRadius"
            onChange={(v) => onStyleChange('borderRadius', v)}
            title="Drag horizontally to scrub border radius (Shift for 10px)"
            className="min-w-[14px] tabular-nums"
          />
          <input
            type="text"
            aria-label="Border radius"
            value={getVal('borderRadius', '0px')}
            onChange={(e) => onStyleChange('borderRadius', e.target.value)}
            onKeyDown={(e) => onNumericKeyDown('borderRadius', getVal('borderRadius', '0px'), e)}
            className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
          />
        </label>

        <label
          title="Opacity (drag icon or 0 – 1)"
          className="group morph-field-tonal flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--morph-input-well)] px-2 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]"
        >
          <ScrubLabel
            label={<Droplet className="h-3.5 w-3.5" strokeWidth={1.75} />}
            value={getVal('opacity', '1')}
            min={0}
            max={1}
            step={0.05}
            shiftStep={0.1}
            decimals={2}
            unit=""
            modified={modifiedProps?.has('opacity')}
            onReset={onResetProperty ? () => onResetProperty('opacity') : undefined}
            onChange={(v) => onStyleChange('opacity', v)}
            title="Drag horizontally to scrub opacity (Shift for 0.1)"
          />
          <input
            type="number"
            aria-label="Opacity"
            min={0}
            max={1}
            step={0.05}
            value={getVal('opacity', '1')}
            onChange={(e) => onStyleChange('opacity', e.target.value)}
            className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
          />
        </label>
        </div>
      </div>
    </div>
  </section>
);
