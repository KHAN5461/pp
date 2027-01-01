import React, { useState } from 'react';
import type { EditSession, FiberNodeInfo } from '../../../../types/editor';
import { mapCssToTailwind } from '../../../../core/tokens/tailwindMapper';
import { Z_LAYERS } from '../../../zLayers';
import { setGlobalInteractionMode } from '../../../hooks/useCanvasUiState';

export function stepCssValue(raw: string, delta: number, min = 0, fallbackUnit = 'px'): string {
  const m = raw.trim().match(/^(-?\d+(?:\.\d+)?)([a-z%]*)$/i);
  if (!m) {
    const start = Math.max(min, delta);
    return `${start}${fallbackUnit}`;
  }
  const num = parseFloat(m[1]);
  const unit = m[2] || fallbackUnit;
  const next = Math.max(min, Math.round((num + delta) * 100) / 100);
  return `${next}${unit}`;
}

export function cssColorToHex(color: string): string {
  const c = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c;
  if (/^#[0-9a-fA-F]{3}$/.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  }
  const m = c.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) {
    const toHex = (n: string) =>
      Math.max(0, Math.min(255, parseInt(n, 10)))
        .toString(16)
        .padStart(2, '0');
    return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
  }
  return '#000000';
}

export function getNodeStyleVal(
  selectedNode: FiberNodeInfo | null,
  activeEdit: EditSession | null,
  prop: string,
  fallback = ''
): string {
  if (activeEdit?.overrides[prop] !== undefined) return activeEdit.overrides[prop];
  if (!selectedNode) return fallback;
  const b = selectedNode.computedBox;
  switch (prop) {
    case 'width':
      return b.width;
    case 'height':
      return b.height;
    case 'display':
      return b.display;
    case 'flexDirection':
      return b.flexDirection;
    case 'justifyContent':
      return b.justifyContent;
    case 'alignItems':
      return b.alignItems;
    case 'gap':
      return b.gap;
    case 'paddingTop':
      return b.padding.top;
    case 'paddingRight':
      return b.padding.right;
    case 'paddingBottom':
      return b.padding.bottom;
    case 'paddingLeft':
      return b.padding.left;
    case 'marginTop':
      return b.margin.top;
    case 'marginRight':
      return b.margin.right;
    case 'marginBottom':
      return b.margin.bottom;
    case 'marginLeft':
      return b.margin.left;
    case 'backgroundColor':
      return b.backgroundColor;
    case 'color':
      return b.color;
    case 'borderRadius':
      return b.borderRadius;
    case 'borderWidth':
      return b.borderWidth;
    case 'boxShadow':
      return b.boxShadow;
    case 'opacity':
      return b.opacity;
    case 'fontSize':
      return b.fontSize;
    case 'fontWeight':
      return b.fontWeight;
    case 'lineHeight':
      return b.lineHeight;
    case 'letterSpacing':
      return b.letterSpacing;
    default:
      return fallback;
  }
}

export type NumericKeyDownHandler = (
  prop: string,
  currentVal: string,
  e: React.KeyboardEvent<HTMLInputElement>,
  options?: {
    min?: number;
    step?: number;
    unit?: string;
    boxGroup?: { group: 'padding' | 'margin'; linked: boolean };
  }
) => void;

export const ScrubLabel: React.FC<{
  label: React.ReactNode;
  value: string;
  min?: number;
  max?: number;
  step?: number;
  shiftStep?: number;
  unit?: string;
  decimals?: number;
  modified?: boolean;
  onReset?: () => void;
  twProp?: string;
  onChange: (next: string) => void;
  title?: string;
  className?: string;
}> = ({
  label,
  value,
  min = 0,
  max,
  step = 1,
  shiftStep = 10,
  unit = 'px',
  decimals = 0,
  modified = false,
  onReset,
  twProp,
  onChange,
  title,
  className = '',
}) => {
  const [hud, setHud] = useState<{ x: number; y: number; text: string } | null>(null);

  const startScrub = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (e.altKey && onReset) {
      e.preventDefault();
      e.stopPropagation();
      onReset();
      return;
    }
    e.preventDefault();
    const target = e.currentTarget;
    target.setPointerCapture?.(e.pointerId);
    const startX = e.clientX;
    const baseVal = value;
    const match = baseVal.trim().match(/^(-?\d+(?:\.\d+)?)([a-z%]*)$/i);
    const baseNum = match ? parseFloat(match[1]) : min;
    const baseUnit = match ? match[2] : unit;
    const factor = Math.pow(10, decimals);

    const formatHud = (valStr: string) => {
      if (!twProp) return valStr;
      const tw = mapCssToTailwind(twProp, valStr, true);
      return tw && !tw.includes('[') ? `${tw} · ${valStr}` : valStr;
    };

    setHud({ x: e.clientX, y: e.clientY, text: formatHud(baseVal) });
    setGlobalInteractionMode('scrubbing');

    const cleanup = () => {
      setHud(null);
      setGlobalInteractionMode('selected');
      try {
        target.releasePointerCapture?.(e.pointerId);
      } catch {
        // Ignore if capture was already released
      }
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('mouseup', onUp);
      window.removeEventListener('keydown', onKeyDown, true);
    };

    const onKeyDown = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') cleanup();
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const activeStep = ev.shiftKey ? shiftStep : step;
      const delta = Math.round(dx / 4) * activeStep;
      let next = Math.round((baseNum + delta) * factor) / factor;
      next = Math.max(min, next);
      if (max !== undefined) next = Math.min(max, next);
      const formatted = decimals > 0 ? next.toFixed(decimals).replace(/\.?0+$/, '') : String(next);
      const nextVal = `${formatted}${baseUnit}`;
      setHud({ x: ev.clientX, y: ev.clientY, text: formatHud(nextVal) });
      onChange(nextVal);
    };
    const onUp = () => cleanup();

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('mouseup', onUp);
    window.addEventListener('keydown', onKeyDown, true);
  };

  const baseTitle = title || 'Drag horizontally to scrub (Shift for larger steps)';
  const fullTitle = modified && onReset ? `${baseTitle} · Alt+Click to reset` : baseTitle;

  const isCompactLabel = typeof label === 'string' && label.length <= 2;

  return (
    <>
      <span
        onPointerDown={startScrub}
        title={fullTitle}
        className={`relative inline-flex shrink-0 cursor-ew-resize select-none items-center justify-center gap-1 font-mono text-[11px] font-medium transition-colors duration-[120ms] hover:text-[var(--morph-primary-fg)] group-focus-within:text-[var(--morph-primary-fg)] active:text-[var(--morph-primary-fg)] ${
          modified ? 'text-[var(--morph-primary-fg)]' : 'text-ink-subtle'
        } ${className}`}
      >
        {label}
        {modified && (
          <span
            aria-hidden="true"
            className={
              isCompactLabel
                ? 'absolute -right-1 -top-0.5 h-[4px] w-[4px] rounded-full bg-primary'
                : 'h-[5px] w-[5px] shrink-0 rounded-full bg-primary'
            }
          />
        )}
      </span>
      {hud && (
        <div
          role="status"
          style={{
            left: Math.min(window.innerWidth - 140, hud.x + 14),
            top: Math.min(window.innerHeight - 36, hud.y + 14),
            zIndex: Z_LAYERS.OVERLAY_MENUS,
          }}
          className="morph-pill-surface pointer-events-none fixed whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[11px] font-medium text-ink shadow-lg tabular-nums ring-1 ring-outline-variant/80"
        >
          {hud.text}
        </div>
      )}
    </>
  );
};
