import React from 'react';
import {
  Command,
  Eye,
  MessageSquarePlus,
  MousePointer2,
  Send,
  Sparkles,
  Type,
} from 'lucide-react';

interface BottomToolbarProps {
  activeTool: 'select' | 'text';
  compareActive: boolean;
  showTimeline: boolean;
  hasSelection: boolean;
  activeCount: number;
  onSelectTool: (tool: 'select' | 'text') => void;
  onPinComment: () => void;
  onToggleTimeline: () => void;
  onSetCompare: (active: boolean) => void;
  onOpenExport: () => void;
  onOpenCommandPalette: () => void;
}

export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  activeTool,
  compareActive,
  showTimeline,
  hasSelection,
  activeCount,
  onSelectTool,
  onPinComment,
  onToggleTimeline,
  onSetCompare,
  onOpenExport,
  onOpenCommandPalette,
}) => {
  return (
    <div className="morph-surface morph-enter pointer-events-auto fixed bottom-4 left-1/2 z-[2147483646] flex max-w-[calc(100vw-24px)] -translate-x-1/2 items-center gap-1 rounded-2xl border border-surface-border bg-surface/95 p-1.5 text-ink backdrop-blur-md">
      {/* 1. Select */}
      <button
        type="button"
        onClick={() => onSelectTool('select')}
        title="Select & Move (V)"
        className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
          activeTool === 'select'
            ? 'bg-figma-blue text-white'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        <MousePointer2 className="h-3.5 w-3.5" />
        <span>Select</span>
      </button>

      {/* 2. Text */}
      <button
        type="button"
        onClick={() => onSelectTool('text')}
        title="Text Edit Tool (T)"
        className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
          activeTool === 'text'
            ? 'bg-figma-blue text-white'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        <Type className="h-3.5 w-3.5" />
        <span>Text</span>
      </button>

      {/* 3. Pin Comment */}
      <button
        type="button"
        onClick={onPinComment}
        disabled={!hasSelection}
        title={hasSelection ? 'Pin comment on selected element' : 'Select an element to pin a comment'}
        className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
          hasSelection
            ? 'text-ink-muted hover:bg-surface-hover hover:text-ink'
            : 'cursor-not-allowed text-ink-subtle opacity-45'
        }`}
      >
        <MessageSquarePlus className="h-3.5 w-3.5" />
        <span>Comment</span>
      </button>

      {/* 4. Animate */}
      <button
        type="button"
        onClick={onToggleTimeline}
        disabled={!hasSelection}
        title={hasSelection ? 'Animation Layer & Keyframes (M)' : 'Select an element to animate'}
        className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
          showTimeline
            ? 'bg-figma-violet text-white'
            : hasSelection
            ? 'text-ink-muted hover:bg-surface-hover hover:text-ink'
            : 'cursor-not-allowed text-ink-subtle opacity-45'
        }`}
      >
        <Sparkles className="h-3.5 w-3.5" />
        <span>Animate</span>
      </button>

      {/* 5. Compare (Hold to A/B preview original) */}
      <button
        type="button"
        onPointerDown={() => onSetCompare(true)}
        onPointerUp={() => onSetCompare(false)}
        onPointerLeave={() => {
          if (compareActive) onSetCompare(false);
        }}
        title="Hold to compare original DOM"
        className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-[11px] font-medium transition-colors ${
          compareActive
            ? 'bg-amber-500 text-white'
            : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
        }`}
      >
        <Eye className="h-3.5 w-3.5" />
        <span>Compare</span>
      </button>

      <div className="mx-0.5 h-4 w-px bg-surface-border" />

      {/* 6. Push MCP / Export */}
      <button
        type="button"
        onClick={onOpenExport}
        title="Export JSON & Push to MCP (⌘/Ctrl + E)"
        className="flex items-center gap-1.5 rounded-xl bg-figma-blue px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-figma-blueHover"
      >
        <Send className="h-3.5 w-3.5" />
        <span>Push MCP</span>
        {activeCount > 0 && (
          <span className="rounded-full bg-white/20 px-1.5 py-0.2 text-[10px] font-bold">
            {activeCount}
          </span>
        )}
      </button>

      {/* Command Palette Trigger */}
      <button
        type="button"
        onClick={onOpenCommandPalette}
        title="Command Palette (⌘/Ctrl + K)"
        className="flex items-center gap-1 rounded-xl border border-surface-border bg-surface-input px-2 py-1.5 text-[10px] font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
      >
        <Command className="h-3 w-3" />
        <span className="font-mono">K</span>
      </button>
    </div>
  );
};
