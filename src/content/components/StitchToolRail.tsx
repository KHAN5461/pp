import React from 'react';
import {
  Hand,
  HelpCircle,
  MessageSquare,
  MousePointer2,
  Redo2,
  Type,
  Undo2,
} from 'lucide-react';

interface StitchToolRailProps {
  theme: 'dark' | 'light';
  activeTool: 'select' | 'text';
  commentPinMode: boolean;
  onSelectTool: (tool: 'select' | 'text') => void;
  onToggleCommentPin: () => void;
  onPanMinimize: () => void;
}

export const StitchToolRail: React.FC<StitchToolRailProps> = ({
  theme,
  activeTool,
  commentPinMode,
  onSelectTool,
  onToggleCommentPin,
  onPanMinimize,
}) => {
  const isDark = theme === 'dark';
  const capsuleClass = isDark
    ? 'border-white/10 bg-[#1e1e22]/95 text-zinc-200 shadow-[0_10px_30px_rgba(0,0,0,0.4)]'
    : 'border-black/[0.08] bg-[#ececef]/95 text-[#18181b] shadow-[0_10px_30px_rgba(0,0,0,0.12)]';
  const activeCircle = isDark ? 'bg-zinc-100 text-zinc-900' : 'bg-[#18181b] text-white';
  const idleBtn = isDark
    ? 'text-zinc-400 hover:bg-white/10 hover:text-zinc-100'
    : 'text-zinc-600 hover:bg-black/[0.07] hover:text-zinc-900';

  const selectActive = activeTool === 'select' && !commentPinMode;
  const textActive = activeTool === 'text' && !commentPinMode;

  return (
    <div
      aria-label="Quick design tools"
      className={`pointer-events-auto fixed left-4 top-1/2 z-[2147483645] flex -translate-y-1/2 flex-col items-center gap-1 rounded-full border p-1.5 backdrop-blur-md ${capsuleClass}`}
    >
      <button
        type="button"
        onClick={() => {
          if (commentPinMode) onToggleCommentPin();
          onSelectTool('select');
        }}
        aria-label="Select tool"
        aria-pressed={selectActive}
        title="Select & Move (V)"
        className={`flex h-9 w-9 items-center justify-center rounded-full transition-all ${
          selectActive ? activeCircle : idleBtn
        }`}
      >
        <MousePointer2 className="h-4 w-4" />
      </button>

      <button
        type="button"
        onClick={onPanMinimize}
        aria-label="Browse page"
        title="Browse Page / Minimize Studio"
        className={`flex h-9 w-9 items-center justify-center rounded-full transition-all ${idleBtn}`}
      >
        <Hand className="h-4 w-4" />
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
        className={`flex h-9 w-9 items-center justify-center rounded-full transition-all ${
          textActive ? activeCircle : idleBtn
        }`}
      >
        <Type className="h-4 w-4" />
      </button>

      <button
        type="button"
        onClick={onToggleCommentPin}
        aria-label="Comment pin tool"
        aria-pressed={commentPinMode}
        title="Pin Comment (C)"
        className={`flex h-9 w-9 items-center justify-center rounded-full transition-all ${
          commentPinMode ? activeCircle : idleBtn
        }`}
      >
        <MessageSquare className="h-4 w-4" />
      </button>
    </div>
  );
};

interface StitchUtilityClusterProps {
  theme: 'dark' | 'light';
  canUndo: boolean;
  canRedo: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  onUndo: () => void;
  onRedo: () => void;
  onCycleViewport: () => void;
  onOpenHelp: () => void;
}

export const StitchUtilityCluster: React.FC<StitchUtilityClusterProps> = ({
  theme,
  canUndo,
  canRedo,
  viewportMode,
  onUndo,
  onRedo,
  onCycleViewport,
  onOpenHelp,
}) => {
  const isDark = theme === 'dark';
  const pillClass = isDark
    ? 'border-white/10 bg-[#1e1e22]/95 text-zinc-100 shadow-lg'
    : 'border-black/[0.08] bg-[#ececef]/95 text-[#18181b] shadow-[0_6px_20px_rgba(0,0,0,0.08)]';
  const vpLabel = viewportMode === 'mobile' ? '390px' : viewportMode === 'tablet' ? '768px' : '100%';

  return (
    <div className="pointer-events-auto fixed bottom-4 right-4 z-[2147483645] hidden items-center gap-1.5 sm:flex">
      <div className={`flex items-center rounded-full border p-1 backdrop-blur-md ${pillClass}`}>
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (Ctrl+Z)"
          className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-black/10 disabled:opacity-30"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (Ctrl+Shift+Z)"
          className="flex h-7 w-7 items-center justify-center rounded-full transition-colors hover:bg-black/10 disabled:opacity-30"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>
      </div>

      <button
        type="button"
        onClick={onCycleViewport}
        title="Cycle viewport (100% / 768px / 390px)"
        className={`flex h-9 items-center justify-center rounded-full border px-3 font-mono text-[11px] font-semibold backdrop-blur-md transition-colors hover:opacity-90 ${pillClass}`}
      >
        {vpLabel}
      </button>

      <button
        type="button"
        onClick={onOpenHelp}
        aria-label="Command menu & shortcuts"
        title="Command Menu & Shortcuts (Ctrl+K)"
        className={`flex h-9 w-9 items-center justify-center rounded-full border backdrop-blur-md transition-colors hover:opacity-90 ${pillClass}`}
      >
        <HelpCircle className="h-4 w-4" />
      </button>
    </div>
  );
};
