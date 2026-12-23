import React from 'react';
import { Droplet, Maximize2, Scan } from 'lucide-react';
import type { FiberNodeInfo } from '../../../../types/editor';
import { ScrubLabel, type NumericKeyDownHandler } from './shared';

interface FrameSectionProps {
  selectedNode: FiberNodeInfo;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
  onNumericKeyDown: NumericKeyDownHandler;
}

export const FrameSection: React.FC<FrameSectionProps> = ({
  selectedNode,
  getVal,
  onStyleChange,
  onNumericKeyDown,
}) => (
  <div className="space-y-2 p-3">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
        <Maximize2 className="h-3 w-3 text-ink-subtle" />
        <span>Frame</span>
      </div>
      <div className="flex items-center gap-1">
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
            className={`rounded px-1.5 py-0.5 text-[9px] font-medium transition ${
              getVal('width') === p.val
                ? 'bg-figma-blue text-white'
                : 'bg-surface-input text-ink-subtle hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
    <div className="grid grid-cols-2 gap-1.5">
      <div className="flex items-center rounded-md bg-surface-input px-2 py-1">
        <span className="w-4 text-[10px] text-ink-subtle">X</span>
        <span className="font-mono text-[11px] text-ink-muted tabular-nums">
          {Math.round(selectedNode.computedBox.rect.left)}
        </span>
      </div>
      <div className="flex items-center rounded-md bg-surface-input px-2 py-1">
        <span className="w-4 text-[10px] text-ink-subtle">Y</span>
        <span className="font-mono text-[11px] text-ink-muted tabular-nums">
          {Math.round(selectedNode.computedBox.rect.top)}
        </span>
      </div>
      <label className="flex items-center gap-1 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue">
        <ScrubLabel
          label="W"
          value={getVal('width')}
          onChange={(v) => onStyleChange('width', v)}
          title="Drag horizontally to scrub width"
        />
        <input
          type="text"
          value={getVal('width')}
          onChange={(e) => onStyleChange('width', e.target.value)}
          onKeyDown={(e) => onNumericKeyDown('width', getVal('width'), e)}
          className="w-full bg-transparent font-mono text-[11px] text-ink outline-none"
        />
      </label>
      <label className="flex items-center gap-1 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue">
        <ScrubLabel
          label="H"
          value={getVal('height')}
          onChange={(v) => onStyleChange('height', v)}
          title="Drag horizontally to scrub height"
        />
        <input
          type="text"
          value={getVal('height')}
          onChange={(e) => onStyleChange('height', e.target.value)}
          onKeyDown={(e) => onNumericKeyDown('height', getVal('height'), e)}
          className="w-full bg-transparent font-mono text-[11px] text-ink outline-none"
        />
      </label>
    </div>

    <div className="grid grid-cols-2 gap-1.5">
      <label
        title="Corner Radius (Drag icon or ↑/↓ to adjust)"
        className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
      >
        <ScrubLabel
          label={<Scan className="h-3 w-3 shrink-0" />}
          value={getVal('borderRadius', '0px')}
          onChange={(v) => onStyleChange('borderRadius', v)}
          title="Drag horizontally to scrub border radius"
        />
        <input
          type="text"
          value={getVal('borderRadius', '0px')}
          onChange={(e) => onStyleChange('borderRadius', e.target.value)}
          onKeyDown={(e) => onNumericKeyDown('borderRadius', getVal('borderRadius', '0px'), e)}
          className="w-full bg-transparent font-mono text-[11px] text-ink outline-none"
        />
      </label>
      <label
        title="Opacity (0 - 1)"
        className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
      >
        <Droplet className="h-3 w-3 shrink-0 text-ink-subtle" />
        <input
          type="number"
          min={0}
          max={1}
          step={0.05}
          value={getVal('opacity', '1')}
          onChange={(e) => onStyleChange('opacity', e.target.value)}
          className="w-full bg-transparent font-mono text-[11px] text-ink outline-none"
        />
      </label>
    </div>
  </div>
);
