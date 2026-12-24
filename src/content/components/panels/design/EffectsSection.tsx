import React from 'react';
import { ChevronDown, ChevronUp, Plus, Sparkles } from 'lucide-react';
import { SHADOW_PRESETS } from '../../../../utils/tailwindMapper';

interface EffectsSectionProps {
  open: boolean;
  hasEffect?: boolean;
  onToggle: () => void;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
}

export const EffectsSection: React.FC<EffectsSectionProps> = ({
  open,
  hasEffect = false,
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
        {!open && !hasEffect && (
          <span className="rounded-full bg-surface-sc-high px-1.5 py-0.5 text-[9px] font-medium text-ink-subtle">
            None
          </span>
        )}
      </span>
      {open ? (
        <ChevronUp className="h-3 w-3" />
      ) : hasEffect ? (
        <ChevronDown className="h-3 w-3" />
      ) : (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-surface-sc-high px-1.5 py-0.5 text-[9.5px] font-medium text-ink">
          <Plus className="h-2.5 w-2.5" />
          Add
        </span>
      )}
    </button>
    {open && (
      <div className="grid grid-cols-6 gap-1">
        {SHADOW_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            onClick={() => onStyleChange('boxShadow', p.css)}
            className={`rounded-md py-1 text-[10px] font-medium transition ${
              getVal('boxShadow') === p.css
                ? 'bg-primary text-white'
                : 'bg-surface-sc-high text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
    )}
  </div>
);
