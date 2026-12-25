import React from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  Download,
  Layers,
  MessageSquare,
  Monitor,
  MousePointer2,
  Move,
  Redo2,
  Smartphone,
  Tablet,
  Undo2,
  X,
} from 'lucide-react';
import { cycleViewportMode } from '../../utils/shellState';

interface StitchToolRailProps {
  theme: 'dark' | 'light';
  activeTool: 'select' | 'move' | 'text' | 'comment';
  canUndo: boolean;
  canRedo: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  emulationMode?: 'css' | 'debugger';
  systemActive?: boolean;
  activeCount?: number;
  mcpConnected?: boolean;
  onSelectTool: (tool: 'select' | 'move' | 'text' | 'comment') => void;
  onUndo: () => void;
  onRedo: () => void;
  onSetViewportMode: (mode: 'full' | 'tablet' | 'mobile') => void;
  onToggleEmulationMode?: () => void;
  onToggleSystem?: () => void;
  onOpenExport: () => void;
  onCloseStudio?: () => void;
}

/**
 * Slim Stitch bottom rail:
 * Select (V), Move (M), Comment (C), Canvas/System toggle, Viewport, Undo/Redo, Export, and Close.
 */
export const StitchToolRail: React.FC<StitchToolRailProps> = ({
  theme,
  activeTool,
  canUndo,
  canRedo,
  viewportMode,
  emulationMode = 'css',
  systemActive = false,
  activeCount = 0,
  mcpConnected = false,
  onSelectTool,
  onUndo,
  onRedo,
  onSetViewportMode,
  onToggleEmulationMode,
  onToggleSystem,
  onOpenExport,
  onCloseStudio,
}) => {
  const isDark = theme === 'dark';
  const activeCircle = 'morph-pill-active';
  const idleBtn = isDark
    ? 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
    : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink';
  const dividerClass = isDark ? 'bg-white/10' : 'bg-black/10';

  const selectActive = activeTool === 'select' && !systemActive;
  const moveActive = activeTool === 'move' && !systemActive;
  const commentActive = activeTool === 'comment' && !systemActive;

  const nextViewport = cycleViewportMode(viewportMode);
  const ActiveVpIcon =
    viewportMode === 'mobile' ? Smartphone : viewportMode === 'tablet' ? Tablet : Monitor;
  const vpLabel =
    viewportMode === 'mobile' ? '390px' : viewportMode === 'tablet' ? '768px' : 'Full';
  const vpModeNote =
    emulationMode === 'debugger' ? 'True Device' : 'CSS Responsive';
  const vpTitle =
    viewportMode === 'mobile'
      ? `Mobile (390px · ${vpModeNote}) — click for Full · Shift/Right-click to switch mode`
      : viewportMode === 'tablet'
      ? `Tablet (768px · ${vpModeNote}) — click for Mobile · Shift/Right-click to switch mode`
      : `Desktop (100% · ${vpModeNote}) — click for Tablet · Shift/Right-click to switch mode`;

  return (
    <div
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
      className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-16px)] -translate-x-1/2 justify-center"
    >
      <div
        role="toolbar"
        aria-label="Morph Canvas Controls"
        className="pointer-events-auto morph-enter morph-pill-surface flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-full p-1 text-ink [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* 1. Select (V) */}
        <button
          type="button"
          onClick={() => {
            if (systemActive && onToggleSystem) onToggleSystem();
            onSelectTool('select');
          }}
          aria-label="Select tool"
          aria-pressed={selectActive}
          title="Canvas — Select (V)"
          className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
            selectActive ? `${activeCircle} morph-tool-pill-spring` : idleBtn
          }`}
        >
          <span
            key={selectActive ? 'select-on' : 'select-off'}
            className={`inline-flex ${selectActive ? 'morph-tool-active-pop' : ''}`}
          >
            <MousePointer2 className="h-4 w-4" strokeWidth={1.75} />
          </span>
        </button>

        {/* 1b. Move (M) */}
        <button
          type="button"
          onClick={() => {
            if (systemActive && onToggleSystem) onToggleSystem();
            onSelectTool('move');
          }}
          aria-label="Move tool"
          aria-pressed={moveActive}
          title="Move & Drag Tool (M)"
          className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
            moveActive ? `${activeCircle} morph-tool-pill-spring` : idleBtn
          }`}
        >
          <span
            key={moveActive ? 'move-on' : 'move-off'}
            className={`inline-flex ${moveActive ? 'morph-tool-active-pop' : ''}`}
          >
            <Move className="h-4 w-4" strokeWidth={1.75} />
          </span>
        </button>

        {/* 2. Comment (C) */}
        <button
          type="button"
          onClick={() => {
            if (systemActive && onToggleSystem) onToggleSystem();
            onSelectTool(commentActive ? 'select' : 'comment');
          }}
          aria-label="Comment pin tool"
          aria-pressed={commentActive}
          title="Comment Pin Tool (C)"
          className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
            commentActive ? `${activeCircle} morph-tool-pill-spring` : idleBtn
          }`}
        >
          <span
            key={commentActive ? 'comment-on' : 'comment-off'}
            className={`inline-flex ${commentActive ? 'morph-tool-active-pop' : ''}`}
          >
            <MessageSquare className="h-4 w-4" strokeWidth={1.75} />
          </span>
        </button>

        {onToggleSystem && (
          <>
            <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />
            {/* 4. System Drawer toggle */}
            <button
              type="button"
              onClick={onToggleSystem}
              aria-label="Toggle Design System"
              aria-pressed={systemActive}
              title={systemActive ? 'Back to Canvas' : 'Open Design System, Audit & Remix'}
              className={`morph-tool-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium ${
                systemActive ? `${activeCircle} morph-tool-pill-spring` : idleBtn
              }`}
            >
              <span
                key={systemActive ? 'system-on' : 'system-off'}
                className={`inline-flex ${systemActive ? 'morph-tool-active-pop' : ''}`}
              >
                <Layers className="h-4 w-4 shrink-0" strokeWidth={1.75} />
              </span>
              <span className="hidden sm:inline">System</span>
            </button>
          </>
        )}

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* 5. Single cycling Viewport control (Shift/Right-click toggles CSS vs True Device) */}
        <button
          type="button"
          onClick={(e) => {
            if (e.shiftKey && onToggleEmulationMode) {
              onToggleEmulationMode();
              return;
            }
            onSetViewportMode(nextViewport);
          }}
          onContextMenu={(e) => {
            if (!onToggleEmulationMode) return;
            e.preventDefault();
            onToggleEmulationMode();
          }}
          aria-label={`Viewport: ${vpLabel}`}
          title={vpTitle}
          className={`morph-tool-btn flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2 text-[11px] font-medium sm:px-2.5 ${
            viewportMode !== 'full' ? `${activeCircle} morph-tool-pill-spring` : idleBtn
          }`}
        >
          <span key={viewportMode} className="morph-tool-active-pop inline-flex">
            <ActiveVpIcon className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          </span>
          <span className="hidden font-mono text-[11px] sm:inline">{vpLabel}</span>
        </button>

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* 6. Undo / Redo */}
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (⌘Z)"
            className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full disabled:opacity-30 ${idleBtn}`}
          >
            <Undo2 className="morph-tool-icon-undo h-4 w-4" strokeWidth={1.75} />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (⌘⇧Z)"
            className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full disabled:opacity-30 ${idleBtn}`}
          >
            <Redo2 className="morph-tool-icon-redo h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* 7. Export — single solid primary CTA on Tool Rail */}
        <button
          type="button"
          onClick={onOpenExport}
          aria-label="Export edits"
          title="Export edits to Agent JSON, Prompt, Patch, or MCP (⌘K for Commands)"
          className="morph-tool-btn relative flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 text-[11px] font-semibold text-white hover:bg-primary-hover"
        >
          {mcpConnected && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,0.9)]" />
          )}
          <Download className="h-4 w-4 shrink-0" strokeWidth={1.75} />
          <span>Export</span>
          {activeCount > 0 && (
            <span className="rounded-full bg-white/20 px-1.5 py-0.5 font-mono text-[11px] leading-none font-bold">
              {activeCount}
            </span>
          )}
        </button>

        {onCloseStudio && (
          <>
            <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />
            <button
              type="button"
              onClick={onCloseStudio}
              aria-label="Close Morph Studio"
              title="Close Morph (Alt+M)"
              className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${idleBtn}`}
            >
              <X className="h-4 w-4" strokeWidth={1.75} />
            </button>
          </>
        )}
      </div>
    </div>
  );
};
