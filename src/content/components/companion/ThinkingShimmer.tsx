import React, { useEffect, useState } from 'react';

const DEFAULT_PHASES = [
  'Scanning layout…',
  'Checking contrast & targets…',
  'Staging fixes…',
] as const;

interface ThinkingShimmerProps {
  phases?: readonly string[];
  activeIndex?: number;
  startedAtMs?: number;
  streamingPreviewText?: string;
  reducedMotion?: boolean;
}

/**
 * Single-line gradient-mask shimmering status label paired with a live tabular-nums elapsed timer.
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

  const label = phases[idx] ?? 'Thinking…';
  const seconds = (elapsedMs / 1000).toFixed(1);

  return (
    <div className="space-y-1.5" role="status" aria-live="polite">
      <div className="flex items-center justify-between gap-2 text-[12px] leading-snug">
        <span
          className={
            reducedMotion
              ? 'font-medium text-ink-muted'
              : 'morph-text-shimmer font-medium'
          }
        >
          {label}
        </span>
        <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink-subtle">
          {seconds}s
        </span>
      </div>
      {streamingPreviewText.trim() && (
        <p className="text-[13px] leading-relaxed text-ink-muted">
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
