import React from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  Download,
  Layers,
  MessageSquare,
  Monitor,
  MousePointer2,
  Redo2,
  Smartphone,
  Tablet,
  Type,
  Undo2,
} from 'lucide-react';
import { cycleViewportMode } from '../../utils/shellState';

interface StitchToolRailProps {
  theme: 'dark' | 'light';
  activeTool: 'select' | 'text';
  commentPinMode: boolean;
  canUndo: boolean;
  canRedo: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  systemActive?: boolean;
  activeCount?: number;
  mcpConnected?: boolean;
  onSelectTool: (tool: 'select' | 'text') => void;
  onToggleCommentPin: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onSetViewportMode: (mode: 'full' | 'tablet' | 'mobile') => void;
  onToggleSystem?: () => void;
  onOpenExport: () => void;
}

/**
 * Slim Stitch bottom rail:
 * Select (V), Text (T), Comment (C), Canvas/System toggle, Viewport, Undo/Redo, and Export.
 */
export const StitchToolRail: React.FC<StitchToolRailProps> = ({
  theme,
  activeTool,
  commentPinMode,
  canUndo,
  canRedo,
  viewportMode,
  systemActive = false,
  activeCount = 0,
  mcpConnected = false,
  onSelectTool,
  onToggleCommentPin,
  onUndo,
  onRedo,
  onSetViewportMode,
  onToggleSystem,
  onOpenExport,
}) => {
  const isDark = theme === 'dark';
  const capsuleClass = isDark
    ? 'border-white/[0.12] text-zinc-200 shadow-[0_14px_40px_rgba(0,0,0,0.52)]'
    : 'border-black/[0.1] text-[#18181b] shadow-[0_14px_34px_rgba(15,23,42,0.14)]';
  const activeCircle = isDark ? 'bg-zinc-100 text-zinc-900' : 'bg-[#18181b] text-white';
  const idleBtn = isDark
    ? 'text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
    : 'text-zinc-600 hover:bg-black/[0.07] hover:text-zinc-900';
  const dividerClass = isDark ? 'bg-white/10' : 'bg-black/10';

  const selectActive = activeTool === 'select' && !commentPinMode && !systemActive;
  const textActive = activeTool === 'text' && !commentPinMode && !systemActive;

  const nextViewport = cycleViewportMode(viewportMode);
  const ActiveVpIcon =
    viewportMode === 'mobile' ? Smartphone : viewportMode === 'tablet' ? Tablet : Monitor;
  const vpLabel =
    viewportMode === 'mobile' ? '390px' : viewportMode === 'tablet' ? '768px' : 'Full';
  const vpTitle =
    viewportMode === 'mobile'
      ? 'Mobile (390px) — click for Desktop'
      : viewportMode === 'tablet'
      ? 'Tablet (768px) — click for Mobile'
      : 'Desktop (100%) — click for Tablet';

  return (
    <div
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
      className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-16px)] -translate-x-1/2 justify-center"
    >
      <div
        role="toolbar"
        aria-label="Morph Canvas Controls"
        className={`pointer-events-auto morph-enter morph-glass flex w-fit max-w-full items-center gap-0.5 overflow-x-auto rounded-full border p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${capsuleClass}`}
      >
        {/* 1. Select (V) */}
        <button
          type="button"
          onClick={() => {
            if (systemActive && onToggleSystem) onToggleSystem();
            if (commentPinMode) onToggleCommentPin();
            onSelectTool('select');
          }}
          aria-label="Select tool"
          aria-pressed={selectActive}
          title="Canvas — Select & Move (V)"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
            selectActive ? activeCircle : idleBtn
          }`}
        >
          <MousePointer2 className="h-3.5 w-3.5" />
        </button>

        {/* 2. Text (T) */}
        <button
          type="button"
          onClick={() => {
            if (systemActive && onToggleSystem) onToggleSystem();
            if (commentPinMode) onToggleCommentPin();
            onSelectTool('text');
          }}
          aria-label="Text edit tool"
          aria-pressed={textActive}
          title="Text Edit Tool (T)"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
            textActive ? activeCircle : idleBtn
          }`}
        >
          <Type className="h-3.5 w-3.5" />
        </button>

        {/* 3. Comment (C) */}
        <button
          type="button"
          onClick={onToggleCommentPin}
          aria-label="Comment pin tool"
          aria-pressed={commentPinMode}
          title="Comment Pin Tool (C)"
          className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors ${
            commentPinMode ? activeCircle : idleBtn
          }`}
        >
          <MessageSquare className="h-3.5 w-3.5" />
        </button>

        {onToggleSystem && (
          <>
            <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />
            {/* 4. System Drawer toggle (moved cleanly from floating top pill) */}
            <button
              type="button"
              onClick={onToggleSystem}
              aria-label="Toggle Design System"
              aria-pressed={systemActive}
              title={systemActive ? 'Back to Canvas' : 'Open Design System, Audit & Remix'}
              className={`flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                systemActive ? activeCircle : idleBtn
              }`}
            >
              <Layers className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden sm:inline">System</span>
            </button>
          </>
        )}

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* 5. Single cycling Viewport control */}
        <button
          type="button"
          onClick={() => onSetViewportMode(nextViewport)}
          aria-label={`Viewport: ${vpLabel}`}
          title={vpTitle}
          className={`flex h-8 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium transition-colors sm:px-2.5 ${
            viewportMode !== 'full' ? activeCircle : idleBtn
          }`}
        >
          <ActiveVpIcon className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden font-mono text-[10px] sm:inline">{vpLabel}</span>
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
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-30 ${idleBtn}`}
          >
            <Undo2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (⌘⇧Z)"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-colors disabled:opacity-30 ${idleBtn}`}
          >
            <Redo2 className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* 7. Export (replaces Cmd+K button on dock; Cmd+K remains keyboard shortcut) */}
        <button
          type="button"
          onClick={onOpenExport}
          aria-label="Export edits"
          title="Export edits to Agent JSON, Prompt, Patch, or MCP (⌘K for Commands)"
          className="relative flex h-8 shrink-0 items-center gap-1.5 rounded-full bg-primary px-3 text-[11px] font-semibold text-white transition-colors hover:bg-primary-hover"
        >
          {mcpConnected && (
            <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,0.9)]" />
          )}
          <Download className="h-3.5 w-3.5 shrink-0" />
          <span>Export</span>
          {activeCount > 0 && (
            <span className="rounded-full bg-white/20 px-1.5 py-0.5 font-mono text-[9.5px] leading-none font-bold">
              {activeCount}
            </span>
          )}
        </button>
      </div>
    </div>
  );
};
