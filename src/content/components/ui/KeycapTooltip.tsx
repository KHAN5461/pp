import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import { Z_LAYERS } from '../../zLayers';

interface KeycapTooltipProps {
  label: string;
  shortcut?: string;
  side?: 'top' | 'bottom';
  children: React.ReactElement;
}

interface TooltipCoords {
  left: number;
  top: number;
  side: 'top' | 'bottom';
}

/**
 * Zero-dependency, Shadow-DOM-safe hover/focus tooltip with a crisp keycap badge.
 * - Theme-aware semantic tokens (`--morph-panel`, `--morph-text`, `--morph-border`, `--morph-hover`).
 * - Wires `aria-describedby` cleanly without clobbering existing descriptions.
 * - Dismisses on `Escape` without moving hover or focus (WCAG 1.4.13).
 * - Hoverable tooltip content + `.morph-popover-enter` animation respecting reduced motion.
 */
export const KeycapTooltip: React.FC<KeycapTooltipProps> = ({
  label,
  shortcut,
  side = 'top',
  children,
}) => {
  const [coords, setCoords] = useState<TooltipCoords | null>(null);
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const tooltipId = `morph-tt-${useId().replace(/:/g, '')}`;
  const prefersReducedMotion = usePrefersReducedMotion();

  const clearShowTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const clearHideTimer = () => {
    if (hideTimerRef.current !== null) {
      window.clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  };

  const show = useCallback(() => {
    clearHideTimer();
    clearShowTimer();
    timerRef.current = window.setTimeout(() => {
      const el = triggerRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
      const centerX = rect.left + rect.width / 2;
      const clampedX = Math.max(76, Math.min(vw - 76, centerX));
      const effectiveSide = side === 'top' && rect.top < 44 ? 'bottom' : side;
      setCoords({
        left: clampedX,
        top: effectiveSide === 'top' ? rect.top - 8 : rect.bottom + 8,
        side: effectiveSide,
      });
    }, 140);
  }, [side]);

  const hideImmediate = useCallback(() => {
    clearShowTimer();
    clearHideTimer();
    setCoords(null);
  }, []);

  const scheduleHide = useCallback(() => {
    clearShowTimer();
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setCoords(null);
      hideTimerRef.current = null;
    }, 80);
  }, []);

  useEffect(() => {
    if (!coords) return;
    const onScrollOrResize = () => hideImmediate();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        hideImmediate();
      }
    };
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [coords, hideImmediate]);

  useEffect(
    () => () => {
      clearShowTimer();
      clearHideTimer();
    },
    []
  );

  const existingDescribedBy = (children.props as { 'aria-describedby'?: string })['aria-describedby'];
  const mergedDescribedBy = coords
    ? [existingDescribedBy, tooltipId].filter(Boolean).join(' ')
    : existingDescribedBy;
  const triggerChild = React.cloneElement(children, {
    ...(mergedDescribedBy ? { 'aria-describedby': mergedDescribedBy } : {}),
  } as React.HTMLAttributes<HTMLElement>);

  return (
    <span
      ref={triggerRef}
      className="inline-flex shrink-0"
      onMouseEnter={show}
      onMouseLeave={scheduleHide}
      onFocus={show}
      onBlur={hideImmediate}
      onMouseDown={hideImmediate}
    >
      {triggerChild}
      {coords && (
        <span
          id={tooltipId}
          role="tooltip"
          onMouseEnter={clearHideTimer}
          onMouseLeave={scheduleHide}
          style={{
            position: 'fixed',
            left: coords.left,
            top: coords.top,
            transform: coords.side === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
            zIndex: Z_LAYERS.OVERLAY_MENUS,
          }}
          className="pointer-events-auto"
        >
          <span
            className={`flex w-fit max-w-[240px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[rgb(var(--morph-panel))] px-2 py-1 text-[11px] font-medium text-[rgb(var(--morph-text))] shadow-xl ring-1 ring-[rgb(var(--morph-border))] ${
              prefersReducedMotion ? '' : 'morph-popover-enter'
            }`}
          >
            <span className="truncate">{label}</span>
            {shortcut && (
              <kbd className="shrink-0 rounded bg-[rgb(var(--morph-hover))] px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-[rgb(var(--morph-text))]">
                {shortcut}
              </kbd>
            )}
          </span>
        </span>
      )}
    </span>
  );
};
