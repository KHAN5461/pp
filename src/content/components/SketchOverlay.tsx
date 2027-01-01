import React, { useCallback, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';

export type SketchToolKind = 'sketch-pen' | 'sketch-box' | 'sketch-arrow';

interface Point {
  x: number;
  y: number;
}

export type SketchStroke =
  | { id: string; kind: 'sketch-pen'; points: Point[] }
  | { id: string; kind: 'sketch-box'; start: Point; end: Point }
  | { id: string; kind: 'sketch-arrow'; start: Point; end: Point };

interface SketchOverlayProps {
  active: boolean;
  tool: SketchToolKind;
  clearVersion: number;
  onExit?: () => void;
}

function buildPolylinePath(points: readonly Point[]): string {
  if (points.length === 0) return '';
  if (points.length === 1) {
    const p = points[0];
    return `M ${p.x} ${p.y} L ${p.x + 0.5} ${p.y + 0.5}`;
  }
  return points
    .map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${Math.round(p.x)} ${Math.round(p.y)}`)
    .join(' ');
}

export const SketchOverlay: React.FC<SketchOverlayProps> = ({
  active,
  tool,
  clearVersion,
}) => {
  const [strokes, setStrokes] = useState<SketchStroke[]>([]);
  const [draft, setDraft] = useState<SketchStroke | null>(null);
  const lastClearRef = useRef(clearVersion);
  const seqRef = useRef(0);

  if (lastClearRef.current !== clearVersion) {
    lastClearRef.current = clearVersion;
    if (strokes.length > 0 || draft !== null) {
      setStrokes([]);
      setDraft(null);
    }
  }

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!active || e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture?.(e.pointerId);
      const pt: Point = { x: e.clientX, y: e.clientY };
      seqRef.current += 1;
      const id = `sketch-${seqRef.current}`;
      if (tool === 'sketch-pen') {
        setDraft({ id, kind: 'sketch-pen', points: [pt] });
      } else if (tool === 'sketch-box') {
        setDraft({ id, kind: 'sketch-box', start: pt, end: pt });
      } else {
        setDraft({ id, kind: 'sketch-arrow', start: pt, end: pt });
      }
    },
    [active, tool]
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!draft) return;
      const pt: Point = { x: e.clientX, y: e.clientY };
      setDraft((prev) => {
        if (!prev) return null;
        if (prev.kind === 'sketch-pen') {
          return { ...prev, points: [...prev.points, pt] };
        }
        return { ...prev, end: pt };
      });
    },
    [draft]
  );

  const finishStroke = useCallback(
    (e: React.PointerEvent<SVGSVGElement>) => {
      if (!draft) return;
      try {
        e.currentTarget.releasePointerCapture?.(e.pointerId);
      } catch {
        // Pointer capture may already be released on cancel
      }
      setStrokes((prev) => [...prev, draft]);
      setDraft(null);
    },
    [draft]
  );

  if (!active && strokes.length === 0) return null;

  const allStrokes = draft ? [...strokes, draft] : strokes;

  return (
    <svg
      data-morph-ignore="true"
      data-morph-sketch-overlay="true"
      aria-label="Sketch annotation canvas"
      style={{ zIndex: Z_LAYERS.CANVAS_OVERLAY + 1 }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishStroke}
      onPointerCancel={finishStroke}
      className={`fixed inset-0 h-full w-full transition-opacity duration-150 ${
        active ? 'pointer-events-auto cursor-crosshair opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <defs>
        <marker
          id="morph-sketch-arrow-head"
          markerWidth="10"
          markerHeight="10"
          refX="8"
          refY="5"
          orient="auto"
          markerUnits="strokeWidth"
        >
          <path d="M 0 0 L 10 5 L 0 10 z" fill="#8B5CF6" />
        </marker>
      </defs>
      {allStrokes.map((s) => {
        if (s.kind === 'sketch-pen') {
          return (
            <path
              key={s.id}
              d={buildPolylinePath(s.points)}
              fill="none"
              stroke="#8B5CF6"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        }
        if (s.kind === 'sketch-box') {
          const x = Math.min(s.start.x, s.end.x);
          const y = Math.min(s.start.y, s.end.y);
          const w = Math.abs(s.end.x - s.start.x);
          const h = Math.abs(s.end.y - s.start.y);
          return (
            <rect
              key={s.id}
              x={x}
              y={y}
              width={w}
              height={h}
              rx={8}
              fill="rgba(139, 92, 246, 0.08)"
              stroke="#8B5CF6"
              strokeWidth={2}
              strokeDasharray="6 4"
            />
          );
        }
        return (
          <line
            key={s.id}
            x1={s.start.x}
            y1={s.start.y}
            x2={s.end.x}
            y2={s.end.y}
            stroke="#8B5CF6"
            strokeWidth={2.5}
            strokeLinecap="round"
            markerEnd="url(#morph-sketch-arrow-head)"
          />
        );
      })}
    </svg>
  );
};
