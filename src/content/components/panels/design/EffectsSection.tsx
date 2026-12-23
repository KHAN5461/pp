import React from 'react';
import { ChevronDown, ChevronUp, Sparkles } from 'lucide-react';
import { SHADOW_PRESETS } from '../../../../utils/tailwindMapper';

interface EffectsSectionProps {
  open: boolean;
  onToggle: () => void;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
}

export const EffectsSection: React.FC<EffectsSectionProps> = ({
  open,
  onToggle,
  getVal,
  onStyleChange,
}) => (
  <div className="space-y-1.5 p-3">
    <button
      type="button"
      onClick={onToggle}
      className="flex w-full items-center justify-between text-[10px] font-semibold text-ink-muted hover:text-ink"
    >
      <span className="flex items-center gap-1.5">
        <Sparkles className="h-3 w-3 text-ink-subtle" />
        <span>Effects</span>
      </span>
      {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
    </button>
    {open && (
      <div className="grid grid-cols-6 gap-1">
        {SHADOW_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onStyleChange('boxShadow', p.css)}
            className={`rounded py-1 text-[10px] font-medium transition ${
              getVal('boxShadow') === p.css
                ? 'bg-figma-blue text-white'
                : 'bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
    )}
  </div>
);
