import React from 'react';
import { ChevronDown, Plus, RotateCcw, Sparkles } from 'lucide-react';
import { SHADOW_PRESETS } from '../../../../core/tokens/tailwindMapper';

interface EffectsSectionProps {
  open: boolean;
  hasEffect?: boolean;
  modifiedProps?: Set<string>;
  onToggle: () => void;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
  onResetProperty?: (prop: string) => void;
}

export const EffectsSection: React.FC<EffectsSectionProps> = ({
  open,
  hasEffect = false,
  modifiedProps,
  onToggle,
  getVal,
  onStyleChange,
  onResetProperty,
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
        {modifiedProps?.has('boxShadow') && (
          <span aria-hidden="true" className="h-[5px] w-[5px] shrink-0 rounded-full bg-primary" />
        )}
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
      <div className="group flex items-center gap-1">
        <div className="grid flex-1 grid-cols-6 gap-1 rounded-full bg-surface-sc-high p-0.5">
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
        {modifiedProps?.has('boxShadow') && onResetProperty && (
          <button
            type="button"
            onClick={() => onResetProperty('boxShadow')}
            aria-label="Reset shadow"
            title="Reset shadow"
            className="morph-press flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-subtle hover:bg-surface-sc-high hover:text-primary"
          >
            <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
          </button>
        )}
      </div>
    )}
  </section>
);
