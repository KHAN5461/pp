import React, { useEffect, useRef, useState } from 'react';
import { clampFloatingBounds, type WindowBounds } from '../../../utils/shellState';
import type { MorphPanelWindowMode } from '../../../utils/settingsStore';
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
 * In floating mode, users can drag from the header handle and resize from the bottom-right corner;
 * bounds are clamped to the viewport and persisted on pointerup.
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
  theme = 'dark',
  onRequestFloat,
  onSaveFloatingBounds,
  onBoundsChange,
  className = '',
  children,
}) => {
  const isFloating = mode === 'floating';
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
  const dragRef = useRef<{
    kind: 'move' | 'resize';
    startX: number;
    startY: number;
    origin: WindowBounds;
    pendingFloat?: boolean;
  } | null>(null);
  const latestBoundsRef = useRef<WindowBounds>(bounds);
  latestBoundsRef.current = bounds;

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
    if (kind === 'move' && !isFloating) {
      if (!onRequestFloat || !frameRef.current) return;
      const rect = frameRef.current.getBoundingClientRect();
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

  const isLight = theme === 'light';
  const frostedShellStyle: React.CSSProperties = {
    backgroundColor: isLight ? 'rgba(250, 249, 246, 0.92)' : 'rgba(20, 21, 24, 0.92)',
    opacity: 1,
    isolation: 'isolate',
    backdropFilter: 'blur(14px) saturate(135%)',
    WebkitBackdropFilter: 'blur(14px) saturate(135%)',
    border: isLight ? '1px solid rgba(15, 23, 42, 0.08)' : '1px solid rgba(255, 255, 255, 0.08)',
    boxShadow: isLight
      ? 'inset 0 1px 0 rgba(255, 255, 255, 0.75), 0 0 0 1px rgba(15, 23, 42, 0.05), 0 16px 40px rgba(15, 23, 42, 0.1)'
      : 'inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 0 0 1px rgba(0, 0, 0, 0.38), 0 20px 48px rgba(0, 0, 0, 0.42)',
  };

  const floatingStyle: React.CSSProperties | undefined = isFloating
    ? {
        ...frostedShellStyle,
        left: bounds.x,
        top: bounds.y,
        width: bounds.width,
        height: collapsed ? 'auto' : bounds.height,
        right: 'auto',
        bottom: 'auto',
        zIndex: isFocused ? Z_LAYERS.FLOATING_WINDOW_FOCUSED : Z_LAYERS.FLOATING_WINDOW,
      }
    : { ...frostedShellStyle, zIndex: Z_LAYERS.DOCKED_CHROME, ...sideStyle };

  return (
    <aside
      ref={frameRef}
      data-morph-ignore="true"
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        if (isFloating) setIsFocused(true);
        if (moveToolActive) startDrag('move')(e);
      }}
      style={floatingStyle}
      className={`${isFloating ? `fixed ${floatingClassName}` : sideClassName} ${
        moveToolActive ? 'cursor-grab active:cursor-grabbing' : ''
      } ${className}`}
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
