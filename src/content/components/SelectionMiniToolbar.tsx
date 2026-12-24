import React, { useState } from 'react';
import {
  MessageSquarePlus,
  Palette,
  SlidersHorizontal,
  Type,
} from 'lucide-react';
import type { FiberNodeInfo } from '../../types/editor';

interface SelectionMiniToolbarProps {
  selectedNode: FiberNodeInfo;
  onEditText: () => void;
  onApplyQuickStyle: (property: string, value: string) => void;
  onAskAgent: () => void;
  onOpenInspector: () => void;
}

const QUICK_PADDING_STEPS = ['8px', '12px', '16px', '24px'];
const QUICK_RADIUS_STEPS = ['0px', '8px', '12px', '9999px'];
const QUICK_SURFACE_SWATCHES = [
  { label: 'Obsidian', bg: '#18181b', color: '#f4f4f5' },
  { label: 'Cobalt', bg: '#2563eb', color: '#ffffff' },
  { label: 'Paper', bg: '#f4f4f5', color: '#18181b' },
  { label: 'Emerald', bg: '#059669', color: '#ffffff' },
];

export const SelectionMiniToolbar: React.FC<SelectionMiniToolbarProps> = ({
  selectedNode,
  onEditText,
  onApplyQuickStyle,
  onAskAgent,
  onOpenInspector,
}) => {
  const [styleOpen, setStyleOpen] = useState(false);

  const rect = selectedNode.computedBox.rect;
  const placeBelow = rect.top < 136 && rect.bottom + 64 < window.innerHeight;
  const top = placeBelow
    ? rect.bottom + 12
    : Math.max(58, rect.top - 78);
  const clampedLeft = Math.max(
    12,
    Math.min(window.innerWidth - 360, rect.left)
  );
  const isText = selectedNode.textContent !== null;

  return (
    <div
      data-morph-ignore="true"
      style={{ top, left: clampedLeft }}
      onMouseDown={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed z-[2147483645] flex flex-col gap-1.5"
    >
      <div
        role="toolbar"
        aria-label={`Quick actions for ${selectedNode.componentName}`}
        className="morph-surface morph-enter morph-glass flex w-fit items-center gap-0.5 rounded-full p-1 text-ink ring-1 ring-outline-variant/85"
      >
        <button
          type="button"
          onClick={onEditText}
          disabled={!isText}
          aria-label="Edit text"
          title={isText ? 'Edit text inline (T)' : 'No direct text node'}
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-sc-high disabled:opacity-35"
        >
          <Type className="h-3.5 w-3.5 text-ink-muted" />
        </button>

        <button
          type="button"
          onClick={() => setStyleOpen((o) => !o)}
          aria-expanded={styleOpen}
          aria-label="Quick style"
          title="Quick spacing, radius & color"
          className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition-colors ${
            styleOpen
              ? 'bg-primary-container text-on-primary-container'
              : 'text-ink hover:bg-surface-sc-high'
          }`}
        >
          <Palette className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onAskAgent}
          aria-label="Ask Morph"
          title="Attach to Ask Morph companion (/)"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full text-ink transition-colors hover:bg-surface-sc-high"
        >
          <MessageSquarePlus className="h-3.5 w-3.5 text-primary" />
        </button>

        <div className="mx-0.5 h-4 w-px bg-outline-variant/70" />

        <button
          type="button"
          onClick={onOpenInspector}
          aria-label="Open Inspector"
          title="Open full Inspector drawer"
          className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-ink text-surface-sc-lowest transition-opacity hover:opacity-90"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>

      {styleOpen && (
        <div className="morph-surface morph-enter morph-glass w-[280px] space-y-2.5 rounded-2xl p-3 text-ink ring-1 ring-outline-variant/85">
          <div className="space-y-1">
            <span className="text-[10px] font-medium text-ink-subtle">Padding</span>
            <div className="grid grid-cols-4 gap-1">
              {QUICK_PADDING_STEPS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onApplyQuickStyle('padding', val)}
                  className="rounded-full bg-surface-sc-high py-1 font-mono text-[10px] font-medium text-ink transition-colors hover:bg-surface-sc-highest"
                >
                  {val}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[10px] font-medium text-ink-subtle">Radius</span>
            <div className="grid grid-cols-4 gap-1">
              {QUICK_RADIUS_STEPS.map((val) => (
                <button
                  key={val}
                  type="button"
                  onClick={() => onApplyQuickStyle('borderRadius', val)}
                  className="rounded-full bg-surface-sc-high py-1 font-mono text-[10px] font-medium text-ink transition-colors hover:bg-surface-sc-highest"
                >
                  {val === '9999px' ? 'full' : val}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[10px] font-medium text-ink-subtle">Surface</span>
            <div className="flex items-center gap-1.5">
              {QUICK_SURFACE_SWATCHES.map((sw) => (
                <button
                  key={sw.label}
                  type="button"
                  onClick={() => {
                    onApplyQuickStyle('backgroundColor', sw.bg);
                    onApplyQuickStyle('color', sw.color);
                  }}
                  title={sw.label}
                  className="flex h-6 flex-1 items-center justify-center rounded-full border border-outline-variant/60 text-[9.5px] font-medium transition-transform hover:scale-[1.03]"
                  style={{ backgroundColor: sw.bg, color: sw.color }}
                >
                  {sw.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
