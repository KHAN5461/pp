import React, { useRef, useState } from 'react';
import { GripVertical } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';

export type DesignDiffMode = 'opacity' | 'split' | 'difference';

export interface DesignDiffState {
  imageDataUrl: string;
  fileName?: string;
  mode: DesignDiffMode;
  opacity: number;
  splitPercent: number;
  offsetX: number;
  offsetY: number;
}

interface DesignDiffOverlayProps {
  diff: DesignDiffState | null;
  onChangeSplit?: (percent: number) => void;
}

export const DesignDiffOverlay: React.FC<DesignDiffOverlayProps> = ({
  diff,
  onChangeSplit,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  if (!diff || !diff.imageDataUrl) return null;

  const updateSplitFromClientX = (clientX: number) => {
    const rect = containerRef.current?.getBoundingClientRect();
    const width = rect?.width || window.innerWidth || 1;
    const pct = Math.max(2, Math.min(98, ((clientX - (rect?.left ?? 0)) / width) * 100));
    onChangeSplit?.(Math.round(pct));
  };

  const transform = `translate3d(${diff.offsetX}px, ${diff.offsetY}px, 0)`;

  return (
    <div
      ref={containerRef}
      data-morph-ignore="true"
      aria-label="Design diff overlay"
      style={{ zIndex: Z_LAYERS.CANVAS_OVERLAY - 1 }}
      className="pointer-events-none fixed inset-0 overflow-hidden"
    >
      <img
        src={diff.imageDataUrl}
        alt={diff.fileName || 'Design reference'}
        draggable={false}
        style={{
          opacity: diff.mode === 'difference' ? 1 : diff.opacity / 100,
          mixBlendMode: diff.mode === 'difference' ? 'difference' : 'normal',
          clipPath:
            diff.mode === 'split'
              ? `inset(0 ${Math.max(0, 100 - diff.splitPercent)}% 0 0)`
              : undefined,
          transform,
        }}
        className="pointer-events-none h-full w-full select-none object-contain object-top transition-opacity duration-100"
      />

      {diff.mode === 'split' && (
        <div
          role="slider"
          aria-label="Design diff split divider"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={diff.splitPercent}
          tabIndex={0}
          style={{ left: `${diff.splitPercent}%` }}
          onPointerDown={(e) => {
            e.preventDefault();
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
            setDragging(true);
            updateSplitFromClientX(e.clientX);
          }}
          onPointerMove={(e) => {
            if (!dragging) return;
            updateSplitFromClientX(e.clientX);
          }}
          onPointerUp={() => setDragging(false)}
          onPointerCancel={() => setDragging(false)}
          onKeyDown={(e) => {
            if (e.key === 'ArrowLeft') onChangeSplit?.(Math.max(2, diff.splitPercent - 2));
            if (e.key === 'ArrowRight') onChangeSplit?.(Math.min(98, diff.splitPercent + 2));
          }}
          className="pointer-events-auto fixed inset-y-0 flex w-6 -translate-x-1/2 cursor-ew-resize items-center justify-center focus:outline-none"
        >
          <span className="h-full w-px bg-primary/90 shadow-[0_0_8px_rgba(37,99,235,0.65)]" />
          <span className="absolute flex h-9 w-5 items-center justify-center rounded-full border border-white/25 bg-primary text-white shadow-lg">
            <GripVertical className="h-3.5 w-3.5" />
          </span>
        </div>
      )}
    </div>
  );
};
