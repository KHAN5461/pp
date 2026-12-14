import React from 'react';
import {
  ArrowUpCircle,
  Braces,
  Code2,
  Copy,
  CopyPlus,
  Diamond,
  MessageSquarePlus,
  Paintbrush,
  Pipette,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  Wand2,
  Wind,
} from 'lucide-react';
import type { FiberNodeInfo } from '../../types/editor';

interface ContextMenuProps {
  x: number;
  y: number;
  node: FiberNodeInfo;
  hasEdits: boolean;
  hasDeltas: boolean;
  hasSavedVibe: boolean;
  onEditText: () => void;
  onSelectParent: () => void;
  onOpenMotion: () => void;
  onDuplicate: () => void;
  onFocusComment: () => void;
  onStealVibe: () => void;
  onApplyVibe: () => void;
  onCopyTailwindDeltas: () => void;
  onCopyComputedTailwind: () => void;
  onCopyDesignPrompt: () => void;
  onCopySelector: () => void;
  onCopyComponentInfo: () => void;
  onResetElement: () => void;
  onDeleteElement: () => void;
  onClose: () => void;
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  x,
  y,
  node,
  hasEdits,
  hasDeltas,
  hasSavedVibe,
  onEditText,
  onSelectParent,
  onOpenMotion,
  onDuplicate,
  onFocusComment,
  onStealVibe,
  onApplyVibe,
  onCopyTailwindDeltas,
  onCopyComputedTailwind,
  onCopyDesignPrompt,
  onCopySelector,
  onCopyComponentInfo,
  onResetElement,
  onDeleteElement,
  onClose,
}) => {
  const menuW = 228;
  const menuH = 310;
  const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, x));
  const top = Math.max(8, Math.min(window.innerHeight - menuH - 8, y));
  const hasParent = node.hierarchy.length > 1;

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <div
      style={{ left, top, width: menuW }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="morph-surface morph-enter pointer-events-auto fixed z-[2147483647] rounded-xl border border-surface-border bg-surface/95 p-1.5 text-[11px] text-ink backdrop-blur-md"
    >
      {/* Component Header */}
      <div className="mb-1 flex items-center justify-between rounded-lg bg-surface-elevated px-2.5 py-1.5">
        <div className="flex min-w-0 items-center gap-1.5">
          <Diamond className="h-2.5 w-2.5 shrink-0 fill-figma-violet text-figma-violet" />
          <span className="truncate font-mono text-[10px] font-semibold text-figma-violet">
            {node.componentName}
          </span>
        </div>
        <span className="ml-2 shrink-0 font-mono text-[9px] text-ink-subtle">
          {Math.round(node.computedBox.rect.width)}×{Math.round(node.computedBox.rect.height)}
        </span>
      </div>

      {/* Primary Actions */}
      {node.textContent !== null && (
        <button
          type="button"
          onClick={() => run(onEditText)}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
        >
          <span className="flex items-center gap-2">
            <Type className="h-3.5 w-3.5" />
            Edit Text
          </span>
          <kbd className="font-mono text-[9px] opacity-70">T</kbd>
        </button>
      )}

      {hasParent && (
        <button
          type="button"
          onClick={() => run(onSelectParent)}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
        >
          <span className="flex items-center gap-2">
            <ArrowUpCircle className="h-3.5 w-3.5" />
            Select Parent
          </span>
          <span className="truncate pl-2 font-mono text-[9px] opacity-70">
            {node.hierarchy[node.hierarchy.length - 2].componentName}
          </span>
        </button>
      )}

      <button
        type="button"
        onClick={() => run(onOpenMotion)}
        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
      >
        <span className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5" />
          Motion &amp; Scroll
        </span>
        <kbd className="font-mono text-[9px] opacity-70">M</kbd>
      </button>

      <button
        type="button"
        onClick={() => run(onFocusComment)}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
      >
        <MessageSquarePlus className="h-3.5 w-3.5" />
        <span>Add Comment for Agent</span>
      </button>

      <button
        type="button"
        onClick={() => run(onDuplicate)}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
      >
        <CopyPlus className="h-3.5 w-3.5" />
        <span>Duplicate Element</span>
      </button>

      <button
        type="button"
        onClick={() => run(onStealVibe)}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
      >
        <Pipette className="h-3.5 w-3.5 text-figma-violet" />
        <span>Steal This Vibe</span>
      </button>

      {hasSavedVibe && (
        <button
          type="button"
          onClick={() => run(onApplyVibe)}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
        >
          <Paintbrush className="h-3.5 w-3.5 text-figma-green" />
          <span>Apply Saved Vibe</span>
        </button>
      )}

      <div className="my-1 h-px bg-surface-border" />

      {/* Developer Copy Actions */}
      {hasDeltas && (
        <button
          type="button"
          onClick={() => run(onCopyTailwindDeltas)}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
        >
          <Code2 className="h-3.5 w-3.5 text-figma-blue" />
          <span>Copy Tailwind Deltas</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => run(onCopyComputedTailwind)}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
      >
        <Wind className="h-3.5 w-3.5" />
        <span>Copy Computed Tailwind</span>
      </button>

      <button
        type="button"
        onClick={() => run(onCopyDesignPrompt)}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-violet hover:text-white"
      >
        <Wand2 className="h-3.5 w-3.5 text-figma-violet" />
        <span>Copy AI Design Prompt</span>
      </button>

      <button
        type="button"
        onClick={() => run(onCopySelector)}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
      >
        <Copy className="h-3.5 w-3.5" />
        <span>Copy CSS Selector</span>
      </button>

      <button
        type="button"
        onClick={() => run(onCopyComponentInfo)}
        className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
      >
        <Braces className="h-3.5 w-3.5" />
        <span>Copy Component Info</span>
      </button>

      <div className="my-1 h-px bg-surface-border" />

      {hasEdits && (
        <button
          type="button"
          onClick={() => run(onResetElement)}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-surface-hover"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>Reset Element</span>
        </button>
      )}

      <button
        type="button"
        onClick={() => run(onDeleteElement)}
        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-figma-red hover:bg-figma-red/15"
      >
        <span className="flex items-center gap-2">
          <Trash2 className="h-3.5 w-3.5" />
          Hide / Delete
        </span>
        <kbd className="font-mono text-[9px] opacity-70">Del</kbd>
      </button>
    </div>
  );
};
