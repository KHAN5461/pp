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
  <div className="border-t border-[var(--morph-hairline)] pt-2">
    <button
      type="button"
      onClick={onToggle}
      aria-expanded={open}
      className="flex w-full items-center justify-between text-[12px] font-medium text-ink-muted transition-colors hover:text-ink"
    >
      <span className="flex items-center gap-1.5">
        <Sparkles className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
        <span>Effects</span>
        {modifiedProps?.has('boxShadow') && (
          <span aria-hidden="true" className="h-[5px] w-[5px] shrink-0 rounded-full bg-[#2563EB]" />
        )}
        {!open && !hasEffect && (
          <span className="text-[11px] font-normal text-ink-subtle">None</span>
        )}
      </span>
      {!open && !hasEffect ? (
        <span className="inline-flex items-center gap-0.5 text-[11px] font-medium text-ink-muted">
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

    <div
      className="morph-collapse"
      data-open={open ? 'true' : 'false'}
      {...(!open ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
    >
      <div className="morph-collapse-inner">
        <div className="mt-2 flex items-center gap-1">
          <div className="grid flex-1 grid-cols-6 gap-0.5 rounded-[10px] bg-surface-input p-1">
            {SHADOW_PRESETS.map((p) => (
              <button
                key={p.label}
                type="button"
                aria-pressed={getVal('boxShadow') === p.css}
                onClick={() => onStyleChange('boxShadow', p.css)}
                className={`morph-press rounded-[6px] py-1 text-[11px] font-medium ${
                  getVal('boxShadow') === p.css
                    ? 'morph-pill-active font-semibold'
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
              className="morph-press flex h-7 w-7 shrink-0 items-center justify-center rounded-[8px] text-ink-subtle hover:bg-surface-hover hover:text-[var(--morph-primary-fg)]"
            >
              <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
            </button>
          )}
        </div>
      </div>
    </div>
  </div>
);
