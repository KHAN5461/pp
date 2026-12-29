import React, { useCallback, useEffect, useRef, useState } from 'react';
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
 * Uses fixed coordinates computed from the trigger rect so scrolling toolbars
 * (overflow-x-auto) never clip the tooltip.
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

  const clearTimer = () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const show = useCallback(() => {
    clearTimer();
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

  const hide = useCallback(() => {
    clearTimer();
    setCoords(null);
  }, []);

  useEffect(() => {
    if (!coords) return;
    const onScrollOrResize = () => hide();
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScrollOrResize, true);
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [coords, hide]);

  useEffect(() => () => clearTimer(), []);

  return (
    <span
      ref={triggerRef}
      className="inline-flex shrink-0"
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
      onMouseDown={hide}
    >
      {children}
      {coords && (
        <span
          role="tooltip"
          style={{
            position: 'fixed',
            left: coords.left,
            top: coords.top,
            transform: coords.side === 'top' ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
            zIndex: Z_LAYERS.OVERLAY_MENUS,
          }}
          className="pointer-events-none flex w-fit max-w-[240px] items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#14171F] px-2 py-1 text-[11px] font-medium text-[#F4F6FA] shadow-xl ring-1 ring-white/15"
        >
          <span className="truncate">{label}</span>
          {shortcut && (
            <kbd className="shrink-0 rounded bg-white/12 px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none text-[#E2E8F0]">
              {shortcut}
            </kbd>
          )}
        </span>
      )}
    </span>
  );
};
