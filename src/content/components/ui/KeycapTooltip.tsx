import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import { useCanvasUiState } from '../../hooks/useCanvasUiState';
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

const TOOLTIP_FIRST_DELAY_MS = 300;
const TOOLTIP_WARM_WINDOW_MS = 400;
const TOOLTIP_GAP_PX = 8;

let lastTooltipVisibleAt = 0;

/**
 * Pure helper computing warmup delay: 300ms on cold hover, 0ms within 400ms warm group window.
 */
export function getTooltipDelayMs(nowMs: number, lastVisibleAtMs: number): number {
  return lastVisibleAtMs > 0 && nowMs - lastVisibleAtMs <= TOOLTIP_WARM_WINDOW_MS
    ? 0
    : TOOLTIP_FIRST_DELAY_MS;
}

/**
 * Zero-dependency, Shadow-DOM-safe hover/focus tooltip with a crisp keycap badge.
 * - Warmup hover group (300ms first hover, 0ms instant switch within 400ms).
 * - Measures rendered tooltip rect via `useLayoutEffect`, clamps inside `safeArea`,
 *   and flips both `top → bottom` and `bottom → top` so tooltips never clip off-screen.
 * - Subscribes to global `tooltipsSuppressed` so open popovers/drags suppress tooltips immediately.
 * - Dismisses on `Escape` without moving hover or focus (WCAG 1.4.13).
 */
export const KeycapTooltip: React.FC<KeycapTooltipProps> = ({
  label,
  shortcut,
  side = 'top',
  children,
}) => {
  const [coords, setCoords] = useState<TooltipCoords | null>(null);
  const triggerRef = useRef<HTMLSpanElement | null>(null);
  const tooltipRef = useRef<HTMLSpanElement | null>(null);
  const timerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const tooltipId = `morph-tt-${useId().replace(/:/g, '')}`;
  const prefersReducedMotion = usePrefersReducedMotion();
  const { tooltipsSuppressed, safeArea } = useCanvasUiState();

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

  const openAtTrigger = useCallback(() => {
    const el = triggerRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const initialSide: 'top' | 'bottom' =
      side === 'top' && rect.top - 40 < safeArea.top
        ? 'bottom'
        : side === 'bottom' && rect.bottom + 40 > safeArea.bottom
          ? 'top'
          : side;
    const centerX = rect.left + rect.width / 2;
    lastTooltipVisibleAt = Date.now();
    setCoords({
      left: centerX,
      top: initialSide === 'top' ? rect.top - TOOLTIP_GAP_PX : rect.bottom + TOOLTIP_GAP_PX,
      side: initialSide,
    });
  }, [safeArea.bottom, safeArea.top, side]);

  const show = useCallback(() => {
    if (tooltipsSuppressed) return;
    clearHideTimer();
    clearShowTimer();
    const delay = getTooltipDelayMs(Date.now(), lastTooltipVisibleAt);
    if (delay === 0) {
      openAtTrigger();
      return;
    }
    timerRef.current = window.setTimeout(() => {
      openAtTrigger();
      timerRef.current = null;
    }, delay);
  }, [openAtTrigger, tooltipsSuppressed]);

  const hideImmediate = useCallback(() => {
    clearShowTimer();
    clearHideTimer();
    setCoords((prev) => {
      if (prev) lastTooltipVisibleAt = Date.now();
      return null;
    });
  }, []);

  const scheduleHide = useCallback(() => {
    clearShowTimer();
    clearHideTimer();
    hideTimerRef.current = window.setTimeout(() => {
      setCoords((prev) => {
        if (prev) lastTooltipVisibleAt = Date.now();
        return null;
      });
      hideTimerRef.current = null;
    }, 80);
  }, []);

  useEffect(() => {
    if (tooltipsSuppressed) {
      hideImmediate();
    }
  }, [hideImmediate, tooltipsSuppressed]);

  // Measured auto-flip & safeArea horizontal clamp
  useLayoutEffect(() => {
    if (!coords) return;
    const tip = tooltipRef.current;
    const trig = triggerRef.current;
    if (!tip || !trig) return;

    const tipRect = tip.getBoundingClientRect();
    const trigRect = trig.getBoundingClientRect();
    const halfW = tipRect.width / 2;
    const minCenterX = safeArea.left + halfW + 4;
    const maxCenterX = Math.max(minCenterX, safeArea.right - halfW - 4);
    const nextLeft = Math.round(Math.max(minCenterX, Math.min(maxCenterX, trigRect.left + trigRect.width / 2)));

    let nextSide = side;
    if (side === 'top' && trigRect.top - tipRect.height - TOOLTIP_GAP_PX < safeArea.top) {
      nextSide = 'bottom';
    } else if (side === 'bottom' && trigRect.bottom + tipRect.height + TOOLTIP_GAP_PX > safeArea.bottom) {
      nextSide = 'top';
    }
    const nextTop = Math.round(
      nextSide === 'top' ? trigRect.top - TOOLTIP_GAP_PX : trigRect.bottom + TOOLTIP_GAP_PX
    );

    if (
      Math.abs(nextLeft - coords.left) > 1 ||
      Math.abs(nextTop - coords.top) > 1 ||
      nextSide !== coords.side
    ) {
      setCoords({ left: nextLeft, top: nextTop, side: nextSide });
    }
  }, [coords, safeArea.bottom, safeArea.left, safeArea.right, safeArea.top, side]);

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
      {coords && !tooltipsSuppressed && (
        <span
          ref={tooltipRef}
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
