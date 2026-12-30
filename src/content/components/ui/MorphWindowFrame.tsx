import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { clampFloatingBounds, type WindowBounds } from '../../../utils/shellState';
import type { MorphPanelWindowMode } from '../../../utils/settingsStore';
import { usePrefersReducedMotion } from '../../hooks/usePrefersReducedMotion';
import { Z_LAYERS } from '../../zLayers';

interface MorphWindowFrameProps {
  mode: MorphPanelWindowMode;
  activeTool?: 'select' | 'move' | 'text' | 'comment';
  collapsed?: boolean;
  sideClassName?: string;
  sideStyle?: React.CSSProperties;
  floatingClassName?: string;
  floatingBounds?: WindowBounds;
  defaultWidth?: number;
  defaultHeight?: number;
  ariaLabel?: string;
  theme?: 'dark' | 'light';
  onRequestFloat?: () => void;
  onSaveFloatingBounds?: (bounds: WindowBounds) => void;
  onBoundsChange?: (bounds: WindowBounds) => void;
  className?: string;
  children: (ctx: {
    dragHandleProps: {
      onPointerDown: (e: React.PointerEvent) => void;
      style?: React.CSSProperties;
      className: string;
    };
    isFloating: boolean;
  }) => React.ReactNode;
}

function computeDefaultFloatingBounds(defaultWidth: number, defaultHeight: number): WindowBounds {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const width = Math.min(defaultWidth, vw - 32);
  const height = Math.min(defaultHeight, vh - 96);
  return clampFloatingBounds(
    {
      x: vw - width - 16,
      y: 64,
      width,
      height,
    },
    vw,
    vh
  );
}

/**
 * Supports seamless Side Dock <-> Floating Window mode for Morph Inspector.
 * Uses `.morph-surface` / `.morph-island` CSS tokens (no duplicated inline glass styles)
 * and a single-shot WAAPI FLIP transition when docking <-> floating.
 */
export const MorphWindowFrame: React.FC<MorphWindowFrameProps> = ({
  mode,
  activeTool = 'select',
  collapsed = false,
  sideClassName = 'fixed top-16 right-4 bottom-4',
  sideStyle,
  floatingClassName = '',
  floatingBounds,
  defaultWidth = 288,
  defaultHeight = 620,
  ariaLabel,
  onRequestFloat,
  onSaveFloatingBounds,
  onBoundsChange,
  className = '',
  children,
}) => {
  const isFloating = mode === 'floating';
  const prefersReducedMotion = usePrefersReducedMotion();
  const [bounds, setBounds] = useState<WindowBounds>(() =>
    floatingBounds
      ? clampFloatingBounds(
          floatingBounds,
          typeof window !== 'undefined' ? window.innerWidth : 1280,
          typeof window !== 'undefined' ? window.innerHeight : 800
        )
      : computeDefaultFloatingBounds(defaultWidth, defaultHeight)
  );
  const [isFocused, setIsFocused] = useState(false);
  const frameRef = useRef<HTMLElement | null>(null);
  const prevModeRef = useRef<MorphPanelWindowMode>(mode);
  const lastRectRef = useRef<DOMRect | null>(null);
  const flipAnimRef = useRef<Animation | null>(null);
  const dragRef = useRef<{
    kind: 'move' | 'resize';
    startX: number;
    startY: number;
    origin: WindowBounds;
    pendingFloat?: boolean;
  } | null>(null);
  const latestBoundsRef = useRef<WindowBounds>(bounds);
  latestBoundsRef.current = bounds;

  // Single-shot WAAPI FLIP transition when switching between docked side rail and floating window
  useLayoutEffect(() => {
    const el = frameRef.current;
    if (!el) return;
    const prevMode = prevModeRef.current;
    const prevRect = lastRectRef.current;
    const nextRect = el.getBoundingClientRect();

    if (prevMode !== mode) {
      prevModeRef.current = mode;
      flipAnimRef.current?.cancel();
      flipAnimRef.current = null;

      if (!prefersReducedMotion && !dragRef.current && prevRect && typeof el.animate === 'function') {
        const dx = prevRect.left - nextRect.left;
        const dy = prevRect.top - nextRect.top;
        const sx = prevRect.width / Math.max(1, nextRect.width);
        const sy = prevRect.height / Math.max(1, nextRect.height);
        const hasDelta =
          Math.abs(dx) > 1 ||
          Math.abs(dy) > 1 ||
          Math.abs(sx - 1) > 0.01 ||
          Math.abs(sy - 1) > 0.01;

        if (hasDelta && nextRect.width > 0 && nextRect.height > 0) {
          flipAnimRef.current = el.animate(
            [
              {
                transformOrigin: 'top left',
                transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${sx.toFixed(3)}, ${sy.toFixed(3)})`,
              },
              {
                transformOrigin: 'top left',
                transform: 'translate3d(0, 0, 0) scale(1, 1)',
              },
            ],
            {
              duration: 260,
              easing: 'cubic-bezier(0.2, 0, 0, 1)',
            }
          );
          flipAnimRef.current.onfinish = () => {
            flipAnimRef.current = null;
          };
        }
      }
    }

    lastRectRef.current = nextRect;
  }, [mode, bounds.x, bounds.y, bounds.width, bounds.height, collapsed, prefersReducedMotion]);

  useEffect(() => {
    return () => {
      flipAnimRef.current?.cancel();
      flipAnimRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (!isFloating) {
      setIsFocused(false);
      return;
    }
    const onWindowPointerDown = (e: PointerEvent) => {
      const path = e.composedPath?.() ?? [];
      if (frameRef.current && !path.includes(frameRef.current)) {
        setIsFocused(false);
      }
    };
    window.addEventListener('pointerdown', onWindowPointerDown, true);
    return () => window.removeEventListener('pointerdown', onWindowPointerDown, true);
  }, [isFloating]);

  useEffect(() => {
    if (floatingBounds) {
      setBounds(
        clampFloatingBounds(floatingBounds, window.innerWidth, window.innerHeight)
      );
    }
  }, [floatingBounds?.x, floatingBounds?.y, floatingBounds?.width, floatingBounds?.height]);

  useEffect(() => {
    if (!isFloating) return;
    const onResize = () => {
      setBounds((prev) => clampFloatingBounds(prev, window.innerWidth, window.innerHeight));
    };
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, [isFloating]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const drag = dragRef.current;
      if (!drag) return;
      const dx = e.clientX - drag.startX;
      const dy = e.clientY - drag.startY;
      if (drag.pendingFloat) {
        if (Math.hypot(dx, dy) < 4) return;
        drag.pendingFloat = false;
        setIsFocused(true);
        onRequestFloat?.();
      }
      const next =
        drag.kind === 'move'
          ? {
              ...drag.origin,
              x: drag.origin.x + dx,
              y: drag.origin.y + dy,
            }
          : {
              ...drag.origin,
              width: drag.origin.width + dx,
              height: drag.origin.height + dy,
            };
      setBounds(clampFloatingBounds(next, window.innerWidth, window.innerHeight));
    };

    const onPointerUp = () => {
      const drag = dragRef.current;
      if (!drag) return;
      dragRef.current = null;
      if (drag.pendingFloat) return;
      if (frameRef.current) {
        lastRectRef.current = frameRef.current.getBoundingClientRect();
      }
      onSaveFloatingBounds?.(latestBoundsRef.current);
      onBoundsChange?.(latestBoundsRef.current);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [onBoundsChange, onRequestFloat, onSaveFloatingBounds]);

  const startDrag = (kind: 'move' | 'resize') => (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if (kind === 'resize' && !isFloating) return;
    const target = e.target as HTMLElement | null;
    if (kind === 'move' && target?.closest('button, input, select, textarea, a')) return;
    flipAnimRef.current?.cancel();
    flipAnimRef.current = null;
    if (kind === 'move' && !isFloating) {
      if (!onRequestFloat || !frameRef.current) return;
      const rect = frameRef.current.getBoundingClientRect();
      lastRectRef.current = rect;
      e.preventDefault();
      const origin: WindowBounds = {
        x: rect.left,
        y: rect.top,
        width: rect.width,
        height: rect.height,
      };
      latestBoundsRef.current = origin;
      dragRef.current = {
        kind: 'move',
        startX: e.clientX,
        startY: e.clientY,
        origin,
        pendingFloat: true,
      };
      return;
    }
    e.preventDefault();
    dragRef.current = {
      kind,
      startX: e.clientX,
      startY: e.clientY,
      origin: latestBoundsRef.current,
    };
  };

  const canDragSurface = isFloating || Boolean(onRequestFloat);
  const moveToolActive = activeTool === 'move' && canDragSurface;

  const baseClass = isFloating ? `fixed ${floatingClassName}` : sideClassName;
  const hasSurfaceClass =
    /\bmorph-(surface|island|pill-surface)\b/.test(baseClass) ||
    /\bmorph-(surface|island|pill-surface)\b/.test(className);
  const surfaceClass = hasSurfaceClass ? '' : 'morph-surface';

  const floatingStyle: React.CSSProperties = isFloating
    ? {
        left: bounds.x,
        top: bounds.y,
        width: bounds.width,
        height: collapsed ? 'auto' : bounds.height,
        right: 'auto',
        bottom: 'auto',
        zIndex: isFocused ? Z_LAYERS.FLOATING_WINDOW_FOCUSED : Z_LAYERS.FLOATING_WINDOW,
      }
    : { zIndex: Z_LAYERS.DOCKED_CHROME, ...sideStyle };

  return (
    <aside
      ref={frameRef}
      data-morph-ignore="true"
      data-window-mode={mode}
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        if (isFloating) setIsFocused(true);
        if (moveToolActive) startDrag('move')(e);
      }}
      style={floatingStyle}
      className={`${baseClass} ${surfaceClass} ${
        moveToolActive ? 'cursor-grab active:cursor-grabbing' : ''
      } ${className}`.trim()}
    >
      {children({
        isFloating,
        dragHandleProps: {
          onPointerDown: startDrag('move'),
          className: canDragSurface ? 'cursor-grab active:cursor-grabbing select-none' : '',
        },
      })}
      {isFloating && !collapsed && (
        <div
          role="separator"
          aria-label="Resize floating panel"
          onPointerDown={startDrag('resize')}
          title="Drag to resize"
          className="absolute right-0.5 bottom-0.5 z-20 flex h-5 w-5 cursor-nwse-resize items-end justify-end p-1 text-ink-subtle/70 hover:text-ink"
        >
          <svg width="8" height="8" viewBox="0 0 8 8" fill="none" aria-hidden="true">
            <path d="M7 1L1 7M7 4L4 7" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" />
          </svg>
        </div>
      )}
    </aside>
  );
};
