import React, { useState } from 'react';
import {
  Download,
  Expand,
  Eye,
  Grid,
  HelpCircle,
  Layers,
  Minimize2,
  Monitor,
  Moon,
  MousePointer2,
  Redo2,
  Shrink,
  Smartphone,
  Sparkles,
  Sun,
  Tablet,
  Type,
  Undo2,
  X,
} from 'lucide-react';

interface BottomToolbarProps {
  theme: 'dark' | 'light';
  compactMode: boolean;
  activeTool: 'select' | 'text';
  wireframe: boolean;
  showLayers: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  compareActive: boolean;
  snapToScale: boolean;
  showTimeline: boolean;
  hasSelection: boolean;
  activeCount: number;
  canUndo: boolean;
  canRedo: boolean;
  onSelectTool: (tool: 'select' | 'text') => void;
  onToggleCompact: () => void;
  onToggleWireframe: () => void;
  onToggleLayers: () => void;
  onCycleViewport: () => void;
  onSetCompare: (active: boolean) => void;
  onToggleTheme: () => void;
  onToggleSnap: () => void;
  onToggleTimeline: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onOpenExport: () => void;
  onMinimize: () => void;
  onCloseEditor: () => void;
}

const SHORTCUTS = [
  { keys: 'V', desc: 'Select / Move tool' },
  { keys: 'T / DblClick', desc: 'Text edit tool' },
  { keys: 'G', desc: 'Toggle wireframe outlines' },
  { keys: 'M', desc: 'Toggle Animation Layer' },
  { keys: 'Type / ⌫', desc: 'Direct edit or erase text' },
  { keys: 'Arrows / ⇧', desc: 'Nudge 1px / 10px' },
  { keys: 'Del', desc: 'Hide / delete element' },
  { keys: '⌘/Ctrl + \\', desc: 'Minimize / expand studio' },
  { keys: '⌘/Ctrl + E', desc: 'Export Agent JSON' },
  { keys: '⌘/Ctrl + Z', desc: 'Undo / Redo (⇧)' },
  { keys: 'Esc', desc: 'Deselect or close' },
];

export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  theme,
  compactMode,
  activeTool,
  wireframe,
  showLayers,
  viewportMode,
  compareActive,
  snapToScale,
  showTimeline,
  hasSelection,
  activeCount,
  canUndo,
  canRedo,
  onSelectTool,
  onToggleCompact,
  onToggleWireframe,
  onToggleLayers,
  onCycleViewport,
  onSetCompare,
  onToggleTheme,
  onToggleSnap,
  onToggleTimeline,
  onUndo,
  onRedo,
  onOpenExport,
  onMinimize,
  onCloseEditor,
}) => {
  const [showHelp, setShowHelp] = useState(false);

  return (
    <div className="morph-surface morph-enter pointer-events-auto fixed bottom-4 left-1/2 z-[2147483646] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-1 overflow-x-auto rounded-2xl border border-surface-border bg-surface/95 p-1.5 text-ink backdrop-blur-md">
      {showHelp && (
        <div className="absolute bottom-full left-1/2 mb-2.5 w-72 -translate-x-1/2 rounded-xl border border-surface-border bg-surface p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[11px] font-semibold text-ink">Studio Shortcuts</span>
            <button
              type="button"
              onClick={() => setShowHelp(false)}
              className="rounded p-0.5 text-ink-subtle hover:bg-surface-hover hover:text-ink"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
          <div className="space-y-1.5">
            {SHORTCUTS.map((s) => (
              <div key={s.keys} className="flex items-center justify-between gap-4 text-[10px]">
                <span className="text-ink-muted">{s.desc}</span>
                <kbd className="shrink-0 rounded border border-surface-border bg-surface-elevated px-1.5 py-0.5 font-mono text-[9px] text-ink">
                  {s.keys}
                </kbd>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Select Tool (V) */}
      <button
        type="button"
        onClick={() => onSelectTool('select')}
        title="Select & Move Tool (V)"
        className={`flex h-8 shrink-0 items-center gap-1 rounded-xl text-[11px] font-medium transition ${
          compactMode ? 'w-8 justify-center' : 'px-2.5'
        } ${
          activeTool === 'select'
            ? 'bg-figma-blue text-white shadow-sm'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        <MousePointer2 className="h-3.5 w-3.5" />
        {!compactMode && (
          <>
            <span>Select</span>
            <kbd className="ml-0.5 font-mono text-[9px] opacity-70">V</kbd>
          </>
        )}
      </button>

      {/* Text Tool (T) */}
      <button
        type="button"
        onClick={() => onSelectTool('text')}
        title="Text Edit Tool (T)"
        className={`flex h-8 shrink-0 items-center gap-1 rounded-xl text-[11px] font-medium transition ${
          compactMode ? 'w-8 justify-center' : 'px-2.5'
        } ${
          activeTool === 'text'
            ? 'bg-figma-blue text-white shadow-sm'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        <Type className="h-3.5 w-3.5" />
        {!compactMode && (
          <>
            <span>Text</span>
            <kbd className="ml-0.5 font-mono text-[9px] opacity-70">T</kbd>
          </>
        )}
      </button>

      {/* Wireframe Outlines (G) */}
      <button
        type="button"
        onClick={onToggleWireframe}
        title="Toggle Layout Outlines (G)"
        className={`flex h-8 shrink-0 items-center gap-1 rounded-xl text-[11px] font-medium transition ${
          compactMode ? 'w-8 justify-center' : 'px-2'
        } ${
          wireframe
            ? 'bg-surface-input text-figma-blue'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        <Grid className="h-3.5 w-3.5" />
        {!compactMode && <kbd className="font-mono text-[9px] opacity-70">G</kbd>}
      </button>

      {/* Component Tree Layers (L) */}
      <button
        type="button"
        onClick={onToggleLayers}
        title="Toggle Component Tree (L)"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[11px] font-medium transition ${
          showLayers
            ? 'bg-surface-input text-figma-violet'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        <Layers className="h-3.5 w-3.5" />
      </button>

      {/* Responsive Viewport Simulator */}
      <button
        type="button"
        onClick={onCycleViewport}
        title={`Viewport: ${viewportMode === 'full' ? 'Full' : viewportMode === 'tablet' ? '768px Tablet' : '390px Mobile'} (click to cycle)`}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[10px] font-medium transition ${
          viewportMode !== 'full'
            ? 'bg-surface-input text-figma-blue'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        {viewportMode === 'mobile' ? (
          <Smartphone className="h-3.5 w-3.5" />
        ) : viewportMode === 'tablet' ? (
          <Tablet className="h-3.5 w-3.5" />
        ) : (
          <Monitor className="h-3.5 w-3.5" />
        )}
      </button>

      {/* Hold to Compare Original vs Edited */}
      <button
        type="button"
        onMouseDown={() => onSetCompare(true)}
        onMouseUp={() => onSetCompare(false)}
        onMouseLeave={() => compareActive && onSetCompare(false)}
        title="Hold to compare original page (Before / After)"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-[10px] font-medium transition ${
          compareActive
            ? 'bg-figma-green text-white'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        <Eye className="h-3.5 w-3.5" />
      </button>

      {/* Animation Layer (M) */}
      <button
        type="button"
        disabled={!hasSelection}
        onClick={onToggleTimeline}
        title="Animation Layer (M)"
        className={`flex h-8 shrink-0 items-center gap-1 rounded-xl text-[11px] font-medium transition ${
          compactMode ? 'w-8 justify-center' : 'px-2.5'
        } ${
          showTimeline
            ? 'bg-figma-violet text-white shadow-sm'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        } disabled:cursor-not-allowed disabled:opacity-40`}
      >
        <Sparkles className="h-3.5 w-3.5" />
        {!compactMode && (
          <>
            <span>Animate</span>
            <kbd className="ml-0.5 font-mono text-[9px] opacity-70">M</kbd>
          </>
        )}
      </button>

      <div className="mx-0.5 h-5 w-px bg-surface-border" />

      {/* Undo / Redo */}
      <button
        type="button"
        disabled={!canUndo}
        onClick={onUndo}
        title="Undo (Ctrl/Cmd+Z)"
        className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted transition hover:bg-surface-hover hover:text-ink disabled:opacity-30"
      >
        <Undo2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        disabled={!canRedo}
        onClick={onRedo}
        title="Redo (Ctrl/Cmd+Shift+Z)"
        className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted transition hover:bg-surface-hover hover:text-ink disabled:opacity-30"
      >
        <Redo2 className="h-3.5 w-3.5" />
      </button>

      <div className="mx-0.5 h-5 w-px bg-surface-border" />

      {/* Snap to Tailwind Scale */}
      <button
        type="button"
        onClick={onToggleSnap}
        title="Toggle Tailwind Scale Snapping vs Arbitrary [px]"
        className={`h-8 rounded-xl px-2 text-[10px] font-medium transition ${
          snapToScale
            ? 'bg-surface-input text-figma-blue'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        {snapToScale ? 'TW Scale' : 'Exact'}
      </button>

      {/* Theme Switcher */}
      <button
        type="button"
        onClick={onToggleTheme}
        title={`Switch to ${theme === 'dark' ? 'Light' : 'Dark'} Studio`}
        className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted transition hover:bg-surface-hover hover:text-ink"
      >
        {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
      </button>

      {/* Shortcuts Help */}
      <button
        type="button"
        onClick={() => setShowHelp((h) => !h)}
        title="Keyboard Shortcuts"
        className={`flex h-8 w-8 items-center justify-center rounded-xl transition ${
          showHelp ? 'bg-surface-input text-ink' : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>

      {/* Export JSON */}
      <button
        type="button"
        onClick={onOpenExport}
        title="Export Agent JSON (Ctrl/Cmd+E)"
        className={`flex h-8 shrink-0 items-center gap-1.5 rounded-xl bg-figma-blue text-[11px] font-semibold text-white shadow-sm transition hover:bg-figma-blueHover ${
          compactMode ? 'px-2.5' : 'px-3'
        }`}
      >
        <Download className="h-3.5 w-3.5" />
        <span>{compactMode ? activeCount : `Export (${activeCount})`}</span>
      </button>

      <div className="mx-0.5 h-5 w-px bg-surface-border" />

      {/* Compact Mode Toggle */}
      <button
        type="button"
        onClick={onToggleCompact}
        title={compactMode ? 'Expand to Full Studio' : 'Switch to Compact Mode'}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl transition ${
          compactMode ? 'bg-surface-input text-figma-blue' : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        {compactMode ? <Expand className="h-3.5 w-3.5" /> : <Shrink className="h-3.5 w-3.5" />}
      </button>

      {/* Minimize to BuyHatke-style Edge Pill */}
      <button
        type="button"
        onClick={onMinimize}
        title="Minimize to Edge Pill (Ctrl/Cmd+\)"
        className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted transition hover:bg-surface-hover hover:text-ink"
      >
        <Minimize2 className="h-3.5 w-3.5" />
      </button>

      {/* Exit */}
      <button
        type="button"
        onClick={onCloseEditor}
        title="Exit Visual Editor"
        className="flex h-8 w-8 items-center justify-center rounded-xl text-ink-muted transition hover:bg-figma-red/15 hover:text-figma-red"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
