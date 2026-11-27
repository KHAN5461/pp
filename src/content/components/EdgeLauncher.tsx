import React, { useRef, useState } from 'react';
import {
  ArrowLeftRight,
  ChevronLeft,
  ChevronRight,
  Diamond,
  Download,
  GripHorizontal,
  Maximize2,
  Moon,
  RotateCcw,
  Sun,
} from 'lucide-react';

interface EdgeLauncherProps {
  side: 'left' | 'right';
  theme: 'dark' | 'light';
  editCount: number;
  onExpand: () => void;
  onQuickExport: () => void;
  onToggleTheme: () => void;
  onRevertAll: () => void;
  onChangeSide: (side: 'left' | 'right') => void;
}

export const EdgeLauncher: React.FC<EdgeLauncherProps> = ({
  side,
  theme,
  editCount,
  onExpand,
  onQuickExport,
  onToggleTheme,
  onRevertAll,
  onChangeSide,
}) => {
  const [topPx, setTopPx] = useState(() => Math.round(window.innerHeight * 0.38));
  const [drawerOpen, setDrawerOpen] = useState(false);
  const dragState = useRef<{ startX: number; startY: number; startTop: number; moved: boolean } | null>(null);

  const handleMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    dragState.current = {
      startX: e.clientX,
      startY: e.clientY,
      startTop: topPx,
      moved: false,
    };

    const onMove = (ev: MouseEvent) => {
      if (!dragState.current) return;
      const dy = ev.clientY - dragState.current.startY;
      const dx = ev.clientX - dragState.current.startX;
      if (Math.abs(dy) > 4 || Math.abs(dx) > 4) {
        dragState.current.moved = true;
      }
      const nextTop = Math.max(24, Math.min(window.innerHeight - 160, dragState.current.startTop + dy));
      setTopPx(nextTop);

      if (ev.clientX < window.innerWidth * 0.35 && side !== 'left') {
        onChangeSide('left');
      } else if (ev.clientX > window.innerWidth * 0.65 && side !== 'right') {
        onChangeSide('right');
      }
    };

    const onUp = () => {
      const wasMoved = dragState.current?.moved ?? false;
      dragState.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      if (!wasMoved) {
        onExpand();
      }
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const isRight = side === 'right';

  return (
    <div
      style={{ top: topPx }}
      onMouseEnter={() => setDrawerOpen(true)}
      onMouseLeave={() => setDrawerOpen(false)}
      onMouseDown={handleMouseDown}
      className={`pointer-events-auto fixed z-[2147483646] flex cursor-grab select-none items-center border border-surface-border bg-surface/95 text-ink shadow-[0_14px_38px_rgba(0,0,0,0.45)] backdrop-blur-md transition-all duration-150 hover:border-figma-blue active:cursor-grabbing ${
        isRight ? 'right-0 flex-row-reverse rounded-l-2xl border-r-0' : 'left-0 flex-row rounded-r-2xl border-l-0'
      }`}
    >
      {/* Primary BuyHatke-style Compact Pill */}
      <div className="flex flex-col items-center gap-1.5 px-2 py-2.5">
        <GripHorizontal className="h-3 w-3 text-ink-subtle" />

        <button
          type="button"
          onClick={onExpand}
          title="Open Morph Studio (Cmd/Ctrl + \)"
          className="relative flex h-8 w-8 items-center justify-center rounded-xl bg-figma-blue text-white shadow-md transition-transform hover:scale-105 hover:bg-figma-blueHover"
        >
          <Diamond className="h-4 w-4 fill-current" />
          {editCount > 0 ? (
            <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-figma-violet px-1 text-[9px] font-bold text-white shadow">
              {editCount}
            </span>
          ) : (
            <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-figma-green ring-2 ring-surface" />
          )}
        </button>

        <span className="text-[9px] font-semibold tracking-wider text-ink-muted">MORPH</span>

        <button
          type="button"
          onClick={() => setDrawerOpen((o) => !o)}
          title="Toggle Quick Actions"
          className="rounded-md p-0.5 text-ink-subtle hover:bg-surface-hover hover:text-ink"
        >
          {isRight ? (
            drawerOpen ? <ChevronRight className="h-3 w-3" /> : <ChevronLeft className="h-3 w-3" />
          ) : drawerOpen ? (
            <ChevronLeft className="h-3 w-3" />
          ) : (
            <ChevronRight className="h-3 w-3" />
          )}
        </button>
      </div>

      {/* Expandable Quick-Action Rail */}
      {drawerOpen && (
        <div
          className={`flex flex-col gap-1 py-2 ${
            isRight ? 'border-r border-surface-border pl-2 pr-1.5' : 'border-l border-surface-border pl-1.5 pr-2'
          }`}
        >
          <button
            type="button"
            onClick={onExpand}
            title="Expand Studio"
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-medium text-ink hover:bg-figma-blue hover:text-white"
          >
            <Maximize2 className="h-3 w-3" />
            <span>Studio</span>
          </button>

          <button
            type="button"
            onClick={onQuickExport}
            title="Quick Export JSON (Cmd/Ctrl+E)"
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-medium text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            <Download className="h-3 w-3 text-figma-blue" />
            <span>Export</span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            title="Toggle Dark / Light Studio"
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-medium text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            {theme === 'dark' ? <Sun className="h-3 w-3" /> : <Moon className="h-3 w-3" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>

          {editCount > 0 && (
            <button
              type="button"
              onClick={onRevertAll}
              title="Revert All Live Overrides"
              className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-medium text-figma-red hover:bg-figma-red/15"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Revert</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onChangeSide(isRight ? 'left' : 'right')}
            title={`Dock to ${isRight ? 'left' : 'right'} edge`}
            className="flex items-center gap-1.5 rounded-lg px-2 py-1 text-[10px] font-medium text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            <ArrowLeftRight className="h-3 w-3" />
            <span>Flip</span>
          </button>
        </div>
      )}
    </div>
  );
};
