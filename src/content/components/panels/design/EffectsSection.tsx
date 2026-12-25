import React from 'react';
import { ChevronDown, Plus, Sparkles } from 'lucide-react';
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
  <section className="morph-card-tonal space-y-2.5 p-3">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex w-full items-center justify-between text-[11px] font-semibold text-ink-muted transition-colors hover:text-ink"
    >
      <span className="flex items-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
        <span>Effects</span>
        {!open && !hasEffect && (
          <span className="rounded-full bg-surface-sc-high px-2 py-0.5 text-[11px] font-medium text-ink-subtle">
            None
          </span>
        )}
      </span>
      {!open && !hasEffect ? (
        <span className="inline-flex items-center gap-0.5 rounded-full bg-surface-sc-high px-2 py-0.5 text-[11px] font-medium text-ink">
          <Plus className="h-3 w-3" strokeWidth={1.75} />
          Add
        </span>
      ) : (
        <ChevronDown
          className={`h-3.5 w-3.5 text-ink-subtle transition-transform duration-200 morph-ease ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.75}
        />
      )}
    </button>

    {open && (
      <div className="grid grid-cols-6 gap-1 rounded-full bg-surface-sc-high p-0.5">
        {SHADOW_PRESETS.map((p) => (
          <button
            key={p.label}
            type="button"
            aria-pressed={getVal('boxShadow') === p.css}
            onClick={() => onStyleChange('boxShadow', p.css)}
            className={`morph-press rounded-full py-1 text-[11px] font-medium ${
              getVal('boxShadow') === p.css
                ? 'morph-pill-active'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            {p.label}
          </button>
        ))}
      </div>
    )}
  </section>
);
