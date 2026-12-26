import React from 'react';
import { Droplet, Maximize2, Radius } from 'lucide-react';
import type { FiberNodeInfo } from '../../../../types/editor';
import { ScrubLabel, type NumericKeyDownHandler } from './shared';

interface FrameSectionProps {
  selectedNode: FiberNodeInfo;
  modifiedProps?: Set<string>;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
  onResetProperty?: (prop: string) => void;
  onNumericKeyDown: NumericKeyDownHandler;
}

export const FrameSection: React.FC<FrameSectionProps> = ({
  selectedNode,
  modifiedProps,
  getVal,
  onStyleChange,
  onResetProperty,
  onNumericKeyDown,
}) => (
  <section className="morph-card-tonal space-y-2.5 p-3">
    <div className="flex items-center justify-between gap-2">
      <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
        <Maximize2 className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
        <span>Frame</span>
      </div>
      <div className="flex items-center gap-0.5 rounded-full bg-surface-sc-high p-0.5">
        {[
          { label: 'Auto', val: 'auto' },
          { label: '100%', val: '100%' },
          { label: 'Fit', val: 'fit-content' },
        ].map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onStyleChange('width', p.val)}
            title={`Set width: ${p.val}`}
            className={`morph-press rounded-full px-2 py-0.5 text-[11px] font-medium ${
              getVal('width') === p.val
                ? 'morph-pill-active'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>

    <div className="grid grid-cols-2 gap-1.5">
      <div className="flex h-8 items-center gap-1.5 rounded-[12px] bg-surface-sc-high/60 px-2.5">
        <span className="w-3.5 text-[11px] font-medium text-ink-subtle">X</span>
        <span className="font-mono text-[11px] text-ink-muted tabular-nums">
          {Math.round(selectedNode.computedBox.rect.left)}
        </span>
      </div>
      <div className="flex h-8 items-center gap-1.5 rounded-[12px] bg-surface-sc-high/60 px-2.5">
        <span className="w-3.5 text-[11px] font-medium text-ink-subtle">Y</span>
        <span className="font-mono text-[11px] text-ink-muted tabular-nums">
          {Math.round(selectedNode.computedBox.rect.top)}
        </span>
      </div>
      <label className="morph-field-tonal flex h-8 items-center gap-1.5 px-2.5">
        <ScrubLabel
          label="W"
          value={getVal('width')}
          modified={modifiedProps?.has('width')}
          onReset={onResetProperty ? () => onResetProperty('width') : undefined}
          onChange={(v) => onStyleChange('width', v)}
          title="Drag horizontally to scrub width (Shift for 10px)"
          className="w-auto min-w-[14px]"
        />
        <input
          type="text"
          value={getVal('width')}
          onChange={(e) => onStyleChange('width', e.target.value)}
          onKeyDown={(e) => onNumericKeyDown('width', getVal('width'), e)}
          className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none"
        />
      </label>
      <label className="morph-field-tonal flex h-8 items-center gap-1.5 px-2.5">
        <ScrubLabel
          label="H"
          value={getVal('height')}
          modified={modifiedProps?.has('height')}
          onReset={onResetProperty ? () => onResetProperty('height') : undefined}
          onChange={(v) => onStyleChange('height', v)}
          title="Drag horizontally to scrub height (Shift for 10px)"
          className="w-auto min-w-[14px]"
        />
        <input
          type="text"
          value={getVal('height')}
          onChange={(e) => onStyleChange('height', e.target.value)}
          onKeyDown={(e) => onNumericKeyDown('height', getVal('height'), e)}
          className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none"
        />
      </label>
    </div>

    <div className="grid grid-cols-2 gap-1.5">
      <label
        title="Corner Radius (drag icon or ↑/↓)"
        className="morph-field-tonal flex h-8 items-center gap-1.5 px-2.5"
      >
        <ScrubLabel
          label={<Radius className="h-3.5 w-3.5" strokeWidth={1.75} />}
          value={getVal('borderRadius', '0px')}
          modified={modifiedProps?.has('borderRadius')}
          onReset={onResetProperty ? () => onResetProperty('borderRadius') : undefined}
          twProp="borderRadius"
          onChange={(v) => onStyleChange('borderRadius', v)}
          title="Drag horizontally to scrub border radius (Shift for 10px)"
        />
        <input
          type="text"
          value={getVal('borderRadius', '0px')}
          onChange={(e) => onStyleChange('borderRadius', e.target.value)}
          onKeyDown={(e) => onNumericKeyDown('borderRadius', getVal('borderRadius', '0px'), e)}
          className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none"
        />
      </label>
      <label
        title="Opacity (drag icon or 0 – 1)"
        className="morph-field-tonal flex h-8 items-center gap-1.5 px-2.5"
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
          min={0}
          max={1}
          step={0.05}
          value={getVal('opacity', '1')}
          onChange={(e) => onStyleChange('opacity', e.target.value)}
          className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none"
        />
      </label>
    </div>
  </section>
);
