import React, { useEffect, useState } from 'react';
import { Check } from 'lucide-react';

const DEFAULT_PHASES = [
  'Reading layout…',
  'Checking contrast & targets…',
  'Staging updates…',
] as const;

interface ThinkingShimmerProps {
  phases?: readonly string[];
  activeIndex?: number;
  startedAtMs?: number;
  streamingPreviewText?: string;
  reducedMotion?: boolean;
}

/**
 * Vertical Stitch-style thinking timeline while running:
 * 1px vertical left rail, soft Cobalt dot on the active shimmering step,
 * and live tabular-nums elapsed timer.
 */
export const ThinkingShimmer: React.FC<ThinkingShimmerProps> = ({
  phases = DEFAULT_PHASES,
  activeIndex,
  startedAtMs,
  streamingPreviewText = '',
  reducedMotion = false,
}) => {
  const [elapsedMs, setElapsedMs] = useState(0);
  const [autoPhase, setAutoPhase] = useState(0);

  useEffect(() => {
    const start = startedAtMs && startedAtMs > 0 ? startedAtMs : Date.now();
    const tick = () => {
      setElapsedMs(Math.max(0, Date.now() - start));
    };
    tick();
    const timer = window.setInterval(tick, 100);
    return () => window.clearInterval(timer);
  }, [startedAtMs]);

  useEffect(() => {
    if (typeof activeIndex === 'number' || phases.length <= 1 || reducedMotion) return;
    setAutoPhase(0);
    const id = window.setInterval(() => {
      setAutoPhase((prev) => (prev + 1 < phases.length ? prev + 1 : prev));
    }, 850);
    return () => window.clearInterval(id);
  }, [activeIndex, phases.length, reducedMotion]);

  const idx =
    typeof activeIndex === 'number'
      ? Math.max(0, Math.min(phases.length - 1, activeIndex))
      : Math.max(0, Math.min(phases.length - 1, autoPhase));

  const seconds = (elapsedMs / 1000).toFixed(1);

  return (
    <div className="space-y-2" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-ink-subtle">
        <span>Thinking…</span>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-subtle">
          {seconds}s
        </span>
      </div>

      <ol
        className="ml-1.5 space-y-1.5 border-l pl-3 text-[12px] leading-snug"
        style={{ borderColor: 'var(--morph-hairline)' }}
      >
        {phases.map((phase, i) => {
          const isDone = i < idx;
          const isActive = i === idx;
          if (i > idx && !reducedMotion) {
            return (
              <li key={phase} className="relative flex items-center text-[11px] text-ink-subtle/60">
                <span
                  aria-hidden="true"
                  className="absolute -left-[16px] h-[7px] w-[7px] rounded-full bg-surface-sc-highest"
                />
                <span>{phase}</span>
              </li>
            );
          }
          return (
            <li key={phase} className="relative flex items-center gap-1.5">
              {isDone ? (
                <span
                  aria-hidden="true"
                  className="absolute -left-[18px] flex h-[11px] w-[11px] items-center justify-center rounded-full bg-surface-sc text-[var(--morph-emerald-fg)]"
                >
                  <Check className="h-2.5 w-2.5" strokeWidth={2.5} />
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
              <span
                className={
                  isActive
                    ? reducedMotion
                      ? 'font-medium text-ink'
                      : 'morph-text-shimmer font-medium'
                    : 'text-[11px] text-ink-muted'
                }
              >
                {phase}
              </span>
            </li>
          );
        })}
      </ol>

      {streamingPreviewText.trim() && (
        <p className="text-[13px] leading-[1.55] text-ink-muted">
          {streamingPreviewText}
          <span
            aria-hidden="true"
            className="morph-caret-blink ml-0.5 inline-block h-[13px] w-[2px] align-middle bg-[#2563EB]"
          />
        </p>
      )}
    </div>
  );
};
