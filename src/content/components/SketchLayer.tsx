import React, { useRef, useState } from 'react';
import { ArrowUpRight, PenTool, Square } from 'lucide-react';
import type { SketchStroke } from '../../types/editor';

interface SketchLayerProps {
  active: boolean;
  strokes: SketchStroke[];
  onAddStroke: (stroke: SketchStroke) => void;
}

export const SketchLayer: React.FC<SketchLayerProps> = ({ active, strokes, onAddStroke }) => {
  const [tool, setTool] = useState<'pen' | 'arrow' | 'rect'>('arrow');
  const [draft, setDraft] = useState<SketchStroke | null>(null);
  const drawingRef = useRef(false);

  const startDraw = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!active) return;
    e.preventDefault();
    e.stopPropagation();
    drawingRef.current = true;
    setDraft({
      id: `sk_${Date.now()}`,
      tool,
      color: '#f59e0b',
      points: [{ x: e.clientX, y: e.clientY }],
    });
  };

  const moveDraw = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!active || !drawingRef.current) return;
    setDraft((cur) => {
      if (!cur) return cur;
      if (cur.tool === 'pen') {
        return { ...cur, points: [...cur.points, { x: e.clientX, y: e.clientY }] };
      }
      return { ...cur, points: [cur.points[0], { x: e.clientX, y: e.clientY }] };
    });
  };

  const endDraw = () => {
    if (!drawingRef.current) return;
    drawingRef.current = false;
    setDraft((cur) => {
      if (cur && cur.points.length >= 2) {
        onAddStroke(cur);
      }
      return null;
    });
  };

  const allStrokes = draft ? [...strokes, draft] : strokes;
  if (!active && allStrokes.length === 0) return null;

  return (
    <div className={`fixed inset-0 z-[2147483641] ${active ? 'pointer-events-auto cursor-crosshair' : 'pointer-events-none'}`}>
      {active && (
        <div className="morph-surface pointer-events-auto fixed left-1/2 top-14 z-10 flex -translate-x-1/2 items-center gap-1 rounded-xl border border-amber-500/50 bg-surface/95 p-1 text-[10px] text-ink shadow-xl backdrop-blur-md">
          {(
            [
              { id: 'arrow', label: 'Arrow', Icon: ArrowUpRight },
              { id: 'pen', label: 'Pen', Icon: PenTool },
              { id: 'rect', label: 'Box', Icon: Square },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTool(id)}
              className={`flex items-center gap-1 rounded-lg px-2 py-1 font-medium ${
                tool === id ? 'bg-amber-500 text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Icon className="h-3 w-3" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      )}

      <svg
        className="h-full w-full"
        onPointerDown={startDraw}
        onPointerMove={moveDraw}
        onPointerUp={endDraw}
      >
        <defs>
          <marker id="morph-sketch-arrow" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto">
            <path d="M0,0 L0,6 L6,3 z" fill="#f59e0b" />
          </marker>
        </defs>
        {allStrokes.map((s) => {
          if (s.points.length < 2) return null;
          const p0 = s.points[0];
          const pLast = s.points[s.points.length - 1];
          if (s.tool === 'arrow') {
            return (
              <line
                key={s.id}
                x1={p0.x}
                y1={p0.y}
                x2={pLast.x}
                y2={pLast.y}
                stroke={s.color}
                strokeWidth="2.5"
                strokeLinecap="round"
                markerEnd="url(#morph-sketch-arrow)"
              />
            );
          }
          if (s.tool === 'rect') {
            const x = Math.min(p0.x, pLast.x);
            const y = Math.min(p0.y, pLast.y);
            const w = Math.abs(pLast.x - p0.x);
            const h = Math.abs(pLast.y - p0.y);
            return (
              <rect
                key={s.id}
                x={x}
                y={y}
                width={w}
                height={h}
                fill="rgba(245, 158, 11, 0.08)"
                stroke={s.color}
                strokeWidth="2"
                rx="4"
              />
            );
          }
          const d = s.points.map((pt, idx) => `${idx === 0 ? 'M' : 'L'} ${pt.x} ${pt.y}`).join(' ');
          return (
            <path
              key={s.id}
              d={d}
              fill="none"
              stroke={s.color}
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </svg>
    </div>
  );
};
