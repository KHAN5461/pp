import React, { useState } from 'react';
import {
  Columns2,
  Hand,
  HelpCircle,
  MessageSquare,
  MousePointer2,
  Redo2,
  Rows2,
  ScanEye,
  Send,
  Type,
  Undo2,
} from 'lucide-react';

interface StitchToolRailProps {
  theme: 'dark' | 'light';
  activeTool: 'select' | 'text';
  commentPinMode: boolean;
  canUndo: boolean;
  canRedo: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  activeCount: number;
  mcpConnected?: boolean;
  onSelectTool: (tool: 'select' | 'text') => void;
  onToggleCommentPin: () => void;
  onPanMinimize: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onCycleViewport: () => void;
  onOpenLens: () => void;
  onOpenExport: () => void;
  onOpenHelp: () => void;
}

/**
 * Unified Stitch-inspired floating dock that transforms between a
 * Vertical Side Rail and a Horizontal Bottom Pill with zero duplication.
 */
export const StitchToolRail: React.FC<StitchToolRailProps> = ({
  theme,
  activeTool,
  commentPinMode,
  canUndo,
  canRedo,
  viewportMode,
  activeCount,
  mcpConnected = false,
  onSelectTool,
  onToggleCommentPin,
  onPanMinimize,
  onUndo,
  onRedo,
  onCycleViewport,
  onOpenLens,
  onOpenExport,
  onOpenHelp,
}) => {
  const [orientation, setOrientation] = useState<'horizontal' | 'vertical'>('horizontal');

  const isDark = theme === 'dark';
  const capsuleClass = isDark
    ? 'border-white/10 bg-[#1c1c21]/92 text-zinc-200 shadow-[0_12px_36px_rgba(0,0,0,0.45)]'
    : 'border-black/[0.08] bg-[#ececef]/95 text-[#18181b] shadow-[0_12px_32px_rgba(0,0,0,0.12)]';
  const activeCircle = isDark ? 'bg-zinc-100 text-zinc-900' : 'bg-[#18181b] text-white';
  const idleBtn = isDark
    ? 'text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
    : 'text-zinc-600 hover:bg-black/[0.07] hover:text-zinc-900';
  const dividerClass = isDark ? 'bg-white/10' : 'bg-black/10';

  const isVertical = orientation === 'vertical';
  const selectActive = activeTool === 'select' && !commentPinMode;
  const textActive = activeTool === 'text' && !commentPinMode;
  const vpLabel = viewportMode === 'mobile' ? '390' : viewportMode === 'tablet' ? '768' : '100%';

  return (
    <div
      role="toolbar"
      aria-label="Morph Stitch Dock"
      className={`pointer-events-auto morph-enter fixed z-[2147483645] flex items-center gap-0.5 rounded-full border p-1.5 backdrop-blur-xl transition-all ${capsuleClass} ${
        isVertical
          ? 'left-3 top-1/2 -translate-y-1/2 flex-col'
          : 'bottom-4 left-1/2 max-w-[calc(100vw-24px)] -translate-x-1/2 flex-row'
      }`}
    >
      {/* Tools */}
      <button
        type="button"
        onClick={() => {
          if (commentPinMode) onToggleCommentPin();
          onSelectTool('select');
        }}
        aria-label="Select tool"
        aria-pressed={selectActive}
        title="Select & Move (V)"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${
          selectActive ? activeCircle : idleBtn
        }`}
      >
        <MousePointer2 className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={onPanMinimize}
        aria-label="Browse page"
        title="Browse Page / Minimize Studio"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${idleBtn}`}
      >
        <Hand className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={() => {
          if (commentPinMode) onToggleCommentPin();
          onSelectTool('text');
        }}
        aria-label="Text edit tool"
        aria-pressed={textActive}
        title="Text Edit Tool (T)"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${
          textActive ? activeCircle : idleBtn
        }`}
      >
        <Type className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={onToggleCommentPin}
        aria-label="Comment pin tool"
        aria-pressed={commentPinMode}
        title="Pin Comment (C)"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${
          commentPinMode ? activeCircle : idleBtn
        }`}
      >
        <MessageSquare className="h-3.5 w-3.5" />
      </button>

      <div className={isVertical ? `my-0.5 h-px w-5 ${dividerClass}` : `mx-0.5 h-5 w-px ${dividerClass}`} />

      {/* Undo / Redo / Viewport */}
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        aria-label="Undo"
        title="Undo (Ctrl+Z)"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all disabled:opacity-30 ${idleBtn}`}
      >
        <Undo2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        aria-label="Redo"
        title="Redo (Ctrl+Shift+Z)"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all disabled:opacity-30 ${idleBtn}`}
      >
        <Redo2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onCycleViewport}
        title="Cycle viewport (100% / 768px / 390px)"
        className={`flex h-8 shrink-0 items-center justify-center rounded-full px-2 font-mono text-[10px] font-semibold transition-all ${
          viewportMode !== 'full' ? activeCircle : idleBtn
        }`}
      >
        {vpLabel}
      </button>

      <div className={isVertical ? `my-0.5 h-px w-5 ${dividerClass}` : `mx-0.5 h-5 w-px ${dividerClass}`} />

      {/* Lens / Export / Layout Toggle / Help */}
      <button
        type="button"
        onClick={onOpenLens}
        aria-label="Switch to Visual Lens"
        title="Open Visual Lens (Shift+E)"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${idleBtn}`}
      >
        <ScanEye className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={onOpenExport}
        aria-label="Export edits"
        title={mcpConnected ? 'MCP Connected — Export edits' : 'Export Prompt, Diff, JSON & Playwright Spec'}
        className={`relative flex h-8 shrink-0 items-center justify-center gap-1 rounded-full bg-[#2563eb] text-[10.5px] font-semibold text-white transition-colors hover:bg-[#1d4ed8] ${
          isVertical ? 'w-8' : 'px-3'
        }`}
      >
        {mcpConnected && (
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,0.9)]" />
        )}
        <Send className="h-3 w-3 shrink-0" />
        {!isVertical && <span>{activeCount > 0 ? `${activeCount}` : 'Export'}</span>}
      </button>

      <button
        type="button"
        onClick={() => setOrientation((o) => (o === 'horizontal' ? 'vertical' : 'horizontal'))}
        aria-label={isVertical ? 'Dock horizontally' : 'Dock as side rail'}
        title={isVertical ? 'Transform to bottom pill' : 'Transform to vertical side rail'}
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${idleBtn}`}
      >
        {isVertical ? <Rows2 className="h-3.5 w-3.5" /> : <Columns2 className="h-3.5 w-3.5" />}
      </button>

      <button
        type="button"
        onClick={onOpenHelp}
        aria-label="Command menu & shortcuts"
        title="Command Menu & Shortcuts (Ctrl+K)"
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full transition-all ${idleBtn}`}
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
