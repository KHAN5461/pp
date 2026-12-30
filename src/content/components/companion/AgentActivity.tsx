import React, { useEffect, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { formatThoughtDuration } from '../../../utils/companionProse';

interface AgentActivityProps {
  steps: string[];
  running?: boolean;
  activeStepIndex?: number;
  durationMs?: number;
  metaLabel?: string | null;
  defaultOpen?: boolean;
}

/**
 * Vertical thinking timeline that smoothly auto-folds via CSS grid-template-rows
 * into a single quiet disclosure ("Thought for 0.7s · 3 steps ›") on completion.
 */
export const AgentActivity: React.FC<AgentActivityProps> = ({
  steps,
  running = false,
  activeStepIndex,
  durationMs,
  metaLabel = null,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(running || defaultOpen);

  useEffect(() => {
    setOpen(running);
  }, [running]);

  if (steps.length === 0) return null;

  const stepCount = steps.length;
  const elapsedLabel = formatThoughtDuration(durationMs);
  const stepWord = stepCount === 1 ? 'step' : 'steps';

  const summary = running
    ? `Thinking · ${stepCount} ${stepWord}`
    : elapsedLabel
      ? `Thought for ${elapsedLabel} · ${stepCount} ${stepWord}`
      : `Thought · ${stepCount} ${stepWord}`;

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="morph-press inline-flex items-center gap-1 rounded-[8px] px-1 py-0.5 text-[11px] font-medium tabular-nums text-ink-subtle transition-colors duration-[120ms] hover:bg-surface-sc-high hover:text-ink-muted"
        >
          <span>{summary}</span>
          <ChevronRight
            className={`h-3 w-3 transition-transform duration-[200ms] morph-ease ${
              open ? 'rotate-90' : ''
            }`}
            strokeWidth={1.5}
          />
        </button>
        {metaLabel && (
          <span className="text-[11px] tabular-nums text-ink-subtle">· {metaLabel}</span>
        )}
      </div>

      <div
        className="morph-collapse"
        data-open={open ? 'true' : 'false'}
        aria-hidden={!open}
        {...(!open ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
      >
        <div className="morph-collapse-inner">
          <ol
            className="ml-1.5 space-y-1.5 border-l pl-3 py-1 text-[11px] leading-snug text-ink-muted"
            style={{ borderColor: 'var(--morph-hairline)' }}
          >
            {steps.map((line, idx) => {
              const isDone =
                !running || (typeof activeStepIndex === 'number' && idx < activeStepIndex);
              const isActive =
                running && typeof activeStepIndex === 'number' && idx === activeStepIndex;
              return (
                <li key={`${idx}-${line}`} className="relative flex items-center gap-1.5">
                  {isDone ? (
                    <span
                      aria-hidden="true"
                      className="absolute -left-[18px] flex h-[11px] w-[11px] items-center justify-center rounded-full bg-surface-sc text-[var(--morph-emerald-fg)]"
                    >
                      <Check className="h-2.5 w-2.5" strokeWidth={2.25} />
                    </span>
                  ) : isActive ? (
                    <span
                      aria-hidden="true"
                      className="morph-preview-dot absolute -left-[16px] h-[7px] w-[7px] rounded-full bg-[#2563EB]"
                    />
                  ) : (
                    <span
                      aria-hidden="true"
                      className="absolute -left-[16px] h-[7px] w-[7px] rounded-full bg-surface-sc-highest"
                    />
                  )}
                  <span className={isActive ? 'font-medium text-ink' : 'text-ink-muted'}>
                    {line}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </div>
  );
};
