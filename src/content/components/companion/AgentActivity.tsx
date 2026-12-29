import React, { useEffect, useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';

interface AgentActivityProps {
  steps: string[];
  running?: boolean;
  activeStepIndex?: number;
  durationMs?: number;
  metaLabel?: string | null;
  defaultOpen?: boolean;
}

/**
 * Streams live tool/analysis steps while running, then smoothly auto-collapses via
 * CSS grid-template-rows into a quiet 1-line disclosure ("Worked for 0.9s · 3 steps ›").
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
    if (running) {
      setOpen(true);
    } else {
      setOpen(false);
    }
  }, [running]);

  if (steps.length === 0) return null;

  const stepCount = steps.length;
  const elapsedLabel =
    typeof durationMs === 'number' && durationMs >= 100
      ? `${(durationMs / 1000).toFixed(1)}s`
      : null;

  const summary = running
    ? `Working · ${stepCount} step${stepCount === 1 ? '' : 's'}`
    : elapsedLabel
      ? `Worked for ${elapsedLabel} · ${stepCount} step${stepCount === 1 ? '' : 's'}`
      : `Worked · ${stepCount} step${stepCount === 1 ? '' : 's'}`;

  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          aria-expanded={open}
          onClick={() => setOpen((prev) => !prev)}
          className="morph-press inline-flex items-center gap-1 rounded-[8px] px-1 py-0.5 text-[11px] font-medium tabular-nums text-ink-subtle transition-colors hover:bg-surface-sc-high hover:text-ink-muted"
        >
          <span>{summary}</span>
          <ChevronRight
            className={`h-3.5 w-3.5 transition-transform duration-[200ms] morph-ease ${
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
      >
        <div className="morph-collapse-inner">
          <ol
            className="space-y-1 rounded-[12px] bg-surface-sc-high px-2.5 py-2 text-[11px] leading-snug text-ink-muted"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            {steps.map((line, idx) => {
              const isDone =
                !running || (typeof activeStepIndex === 'number' && idx < activeStepIndex);
              const isActive =
                running && typeof activeStepIndex === 'number' && idx === activeStepIndex;
              return (
                <li key={`${idx}-${line}`} className="flex items-center gap-2">
                  {isDone ? (
                    <Check className="h-3 w-3 shrink-0 text-[#10B981]" strokeWidth={2} />
                  ) : isActive ? (
                    <span className="morph-preview-dot ml-0.5 mr-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2563EB]" />
                  ) : (
                    <span className="ml-0.5 mr-0.5 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-subtle/35" />
                  )}
                  <span
                    className={
                      isActive ? 'font-medium text-ink' : 'text-ink-muted'
                    }
                  >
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
