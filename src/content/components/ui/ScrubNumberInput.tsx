import React, { useRef } from 'react';
import { setGlobalInteractionMode } from '../../hooks/useCanvasUiState';

export interface ScrubNumberInputProps {
  label: string;
  value: number;
  unit?: string;
  min?: number;
  max?: number;
  onChange: (nextValue: number, transient: boolean) => void;
  ariaLabel?: string;
  className?: string;
}

/**
 * Pure scrub math: 1px per 2px horizontal drag, or 8px Tailwind step jumps while holding Shift.
 */
export function computeScrubValue(
  startValue: number,
  deltaX: number,
  shiftKey: boolean,
  min = 0,
  max = 999
): number {
  const stepDelta = shiftKey ? Math.round(deltaX / 8) * 8 : Math.round(deltaX / 2);
  return Math.max(min, Math.min(max, startValue + stepDelta));
}

/**
 * Reusable Figma-style 28px scrubbable numeric input for InspectorDock.
 * Hovering the label displays `cursor: ew-resize` and highlights Cobalt; dragging scrubs live
 * and commits a single undoable edit on pointer-up while fading overlapping canvas chrome.
 */
export const ScrubNumberInput: React.FC<ScrubNumberInputProps> = ({
  label,
  value,
  unit = '',
  min = 0,
  max = 999,
  onChange,
  ariaLabel,
  className = '',
}) => {
  const scrubbingRef = useRef(false);

  const handleLabelPointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    e.preventDefault();
    e.stopPropagation();
    scrubbingRef.current = true;
    setGlobalInteractionMode('scrubbing');
    const startX = e.clientX;
    const startVal = Number.isFinite(value) ? value : 0;
    let lastVal = startVal;

    const onMove = (ev: PointerEvent) => {
      if (!scrubbingRef.current) return;
      lastVal = computeScrubValue(startVal, ev.clientX - startX, ev.shiftKey, min, max);
      onChange(lastVal, true);
    };

    const onUp = () => {
      scrubbingRef.current = false;
      setGlobalInteractionMode('selected');
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onChange(lastVal, false);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <label
      className={`group flex h-7 min-w-0 items-center gap-1 rounded-[7px] bg-[var(--morph-input-well)] px-2 text-[11px] transition-shadow duration-[120ms] focus-within:ring-[1.5px] focus-within:ring-[#2563EB] ${className}`}
      style={{ border: '1px solid var(--morph-hairline)' }}
    >
      <span
        onPointerDown={handleLabelPointerDown}
        title="Drag horizontally to scrub (Shift = 8px steps)"
        className="shrink-0 select-none font-mono text-[11px] font-medium text-ink-subtle transition-colors duration-[120ms] hover:text-[var(--morph-primary-fg)] group-focus-within:text-[var(--morph-primary-fg)]"
        style={{ cursor: 'ew-resize' }}
      >
        {label}
      </span>
      <input
        type="number"
        aria-label={ariaLabel || label}
        value={Number.isFinite(value) ? value : 0}
        min={min}
        max={max}
        onChange={(e) => {
          const parsed = Number(e.target.value);
          if (Number.isFinite(parsed)) {
            onChange(Math.max(min, Math.min(max, Math.round(parsed))), false);
          }
        }}
        className="min-w-0 flex-1 bg-transparent text-right font-mono text-[11px] text-ink outline-none tabular-nums"
      />
      {unit && <span className="shrink-0 font-mono text-[11px] text-ink-subtle">{unit}</span>}
    </label>
  );
};
