import React, { useState } from 'react';
import {
  Columns2,
  Hand,
  HelpCircle,
  MessageSquare,
  Monitor,
  MousePointer2,
  Redo2,
  Rows2,
  ScanEye,
  Send,
  Smartphone,
  Tablet,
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
  onSetViewportMode: (mode: 'full' | 'tablet' | 'mobile') => void;
  onOpenLens: () => void;
  onOpenExport: () => void;
  onOpenHelp: () => void;
}

/**
 * Unified Stitch-inspired floating dock that transforms between a
 * Horizontal Bottom Pill and a Vertical Side Rail with zero clipping or duplication.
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
  onSetViewportMode,
  onOpenLens,
  onOpenExport,
  onOpenHelp,
}) => {
  const [dockPos, setDockPos] = useState<'bottom' | 'left' | 'right'>('bottom');

  const isDark = theme === 'dark';
  const capsuleClass = isDark
    ? 'border-white/10 bg-[#1c1c21]/95 text-zinc-200 shadow-[0_12px_36px_rgba(0,0,0,0.45)]'
    : 'border-black/[0.08] bg-[#ececef]/95 text-[#18181b] shadow-[0_12px_32px_rgba(0,0,0,0.12)]';
  const activeCircle = isDark ? 'bg-zinc-100 text-zinc-900' : 'bg-[#18181b] text-white';
  const idleBtn = isDark
    ? 'text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
    : 'text-zinc-600 hover:bg-black/[0.07] hover:text-zinc-900';
  const dividerClass = isDark ? 'bg-white/10' : 'bg-black/10';

  const isVertical = dockPos !== 'bottom';
  const nextDockPos: 'bottom' | 'left' | 'right' =
    dockPos === 'bottom' ? 'left' : dockPos === 'left' ? 'right' : 'bottom';
  const posTitle =
    dockPos === 'bottom'
      ? 'Move dock to left rail'
      : dockPos === 'left'
      ? 'Move dock to right rail'
      : 'Move dock to bottom pill';
  const selectActive = activeTool === 'select' && !commentPinMode;
  const textActive = activeTool === 'text' && !commentPinMode;

  const btnSize = 'h-7 w-7';
  const nextViewport = viewportMode === 'full' ? 'tablet' : viewportMode === 'tablet' ? 'mobile' : 'full';
  const ActiveVpIcon = viewportMode === 'mobile' ? Smartphone : viewportMode === 'tablet' ? Tablet : Monitor;
  const vpTitle =
    viewportMode === 'mobile'
      ? 'Mobile (390px) — click for Desktop'
      : viewportMode === 'tablet'
      ? 'Tablet (768px) — click for Mobile'
      : 'Desktop (100%) — click for Tablet';

  return (
    <div
      role="toolbar"
      aria-label="Morph Stitch Dock"
      className={`pointer-events-auto morph-enter fixed z-[2147483645] flex items-center rounded-full border backdrop-blur-xl transition-all ${capsuleClass} ${
        isDark ? 'ring-1 ring-white/[0.05]' : 'ring-1 ring-black/[0.04]'
      } ${
        isVertical
          ? `${dockPos === 'right' ? 'right-4' : 'left-4'} inset-y-0 my-auto h-fit max-h-[calc(100vh-32px)] flex-col gap-0.5 overflow-y-auto px-1 py-1.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden`
          : 'bottom-4 inset-x-0 mx-auto w-fit max-w-[calc(100vw-24px)] flex-row gap-0.5 p-1'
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
        title="Select & Move (V · Ctrl+Arrows to nudge)"
        className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${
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
        className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${idleBtn}`}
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
        className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${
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
        className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${
          commentPinMode ? activeCircle : idleBtn
        }`}
      >
        <MessageSquare className="h-3.5 w-3.5" />
      </button>

      <div className={isVertical ? `my-0.5 h-px w-4 ${dividerClass}` : `mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />

      {/* Undo / Redo */}
      <button
        type="button"
        onClick={onUndo}
        disabled={!canUndo}
        aria-label="Undo"
        title="Undo (Ctrl+Z)"
        className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all disabled:opacity-30 ${idleBtn}`}
      >
        <Undo2 className="h-3.5 w-3.5" />
      </button>
      <button
        type="button"
        onClick={onRedo}
        disabled={!canRedo}
        aria-label="Redo"
        title="Redo (Ctrl+Shift+Z)"
        className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all disabled:opacity-30 ${idleBtn}`}
      >
        <Redo2 className="h-3.5 w-3.5" />
      </button>

      <div className={isVertical ? `my-0.5 h-px w-4 ${dividerClass}` : `mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />

      {/* Device View Switcher: compact single cycling icon in vertical rail, 3-icon strip in horizontal pill */}
      {isVertical ? (
        <button
          type="button"
          onClick={() => onSetViewportMode(nextViewport)}
          aria-label={`Viewport: ${viewportMode}`}
          title={vpTitle}
          className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${
            viewportMode !== 'full' ? activeCircle : idleBtn
          }`}
        >
          <ActiveVpIcon className="h-3.5 w-3.5" />
        </button>
      ) : (
        <>
          <button
            type="button"
            onClick={() => onSetViewportMode('full')}
            aria-label="Desktop view"
            aria-pressed={viewportMode === 'full'}
            title="Desktop (100%)"
            className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${
              viewportMode === 'full' ? activeCircle : idleBtn
            }`}
          >
            <Monitor className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSetViewportMode('tablet')}
            aria-label="Tablet view"
            aria-pressed={viewportMode === 'tablet'}
            title="Tablet (768px)"
            className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${
              viewportMode === 'tablet' ? activeCircle : idleBtn
            }`}
          >
            <Tablet className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onSetViewportMode('mobile')}
            aria-label="Mobile view"
            aria-pressed={viewportMode === 'mobile'}
            title="Mobile (390px)"
            className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${
              viewportMode === 'mobile' ? activeCircle : idleBtn
            }`}
          >
            <Smartphone className="h-3.5 w-3.5" />
          </button>
        </>
      )}

      <div className={isVertical ? `my-0.5 h-px w-4 ${dividerClass}` : `mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />

      {/* Lens / Export / Transform / Help */}
      <button
        type="button"
        onClick={onOpenLens}
        aria-label="Switch to Visual Lens"
        title="Open Visual Lens (Shift+E)"
        className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${idleBtn}`}
      >
        <ScanEye className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={onOpenExport}
        aria-label="Export edits"
        title={mcpConnected ? 'MCP Connected — Export edits' : 'Export Prompt, Diff, JSON & Playwright Spec'}
        className={`relative flex h-7 shrink-0 items-center justify-center gap-1 rounded-full bg-[#2563eb] text-[10.5px] font-semibold text-white transition-colors hover:bg-[#1d4ed8] ${
          isVertical ? 'w-7' : 'px-2.5'
        }`}
      >
        {mcpConnected && !isVertical && (
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,0.9)]" />
        )}
        <Send className="h-3 w-3 shrink-0" />
        {!isVertical && <span className="whitespace-nowrap">{activeCount > 0 ? activeCount : 'Export'}</span>}
        {isVertical && activeCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-3.5 min-w-[14px] items-center justify-center rounded-full bg-emerald-500 px-0.5 font-mono text-[8.5px] font-bold leading-none text-white shadow">
            {activeCount}
          </span>
        )}
      </button>

      <button
        type="button"
        onClick={() => setDockPos(nextDockPos)}
        aria-label={posTitle}
        title={posTitle}
        className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${idleBtn}`}
      >
        {isVertical ? <Rows2 className="h-3.5 w-3.5" /> : <Columns2 className="h-3.5 w-3.5" />}
      </button>

      <button
        type="button"
        onClick={onOpenHelp}
        aria-label="Command menu & shortcuts"
        title="Command Menu & Shortcuts (Ctrl+K)"
        className={`flex ${btnSize} shrink-0 items-center justify-center rounded-full transition-all ${idleBtn}`}
      >
        <HelpCircle className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
