import React, { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpCircle,
  Braces,
  ChevronRight,
  Code2,
  Copy,
  CopyPlus,
  Diamond,
  Eye,
  EyeOff,
  Group,
  Layers,
  Lock,
  MessageSquarePlus,
  Paintbrush,
  Pipette,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  Ungroup,
  Unlock,
  Unlink,
  Wand2,
  Wind,
} from 'lucide-react';
import type { FiberNodeInfo, StackedLayerItem } from '../../types/editor';

interface ContextMenuProps {
  x: number;
  y: number;
  node: FiberNodeInfo;
  hasEdits: boolean;
  hasDeltas: boolean;
  hasSavedVibe: boolean;
  stackedLayers?: StackedLayerItem[];
  hasCopiedStyle?: boolean;
  multiSelectedCount?: number;
  onEditText: () => void;
  onSelectParent: () => void;
  onSelectLayer?: (vreId: string) => void;
  onOpenMotion: () => void;
  onDuplicate: () => void;
  onGroupInFlex?: () => void;
  onUngroup?: () => void;
  onDetachInstance?: () => void;
  onCopyStyle?: () => void;
  onPasteStyle?: () => void;
  onBringForward?: () => void;
  onSendBackward?: () => void;
  onTidyUp?: () => void;
  onToggleLock?: () => void;
  onToggleHide?: () => void;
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
  stackedLayers = [],
  hasCopiedStyle = false,
  multiSelectedCount = 0,
  onEditText,
  onSelectParent,
  onSelectLayer,
  onOpenMotion,
  onDuplicate,
  onGroupInFlex,
  onUngroup,
  onDetachInstance,
  onCopyStyle,
  onPasteStyle,
  onBringForward,
  onSendBackward,
  onTidyUp,
  onToggleLock,
  onToggleHide,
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
  const [layersOpen, setLayersOpen] = useState(false);
  const [submenuTop, setSubmenuTop] = useState(0);
  const menuW = 240;
  const menuH = Math.min(540, window.innerHeight - 16);
  const left = Math.max(8, Math.min(window.innerWidth - menuW - 8, x));
  const top = Math.max(8, Math.min(window.innerHeight - menuH - 8, y));
  const flipSubmenuLeft = left + menuW + 200 > window.innerWidth;
  const submenuLeft = flipSubmenuLeft ? Math.max(8, left - 196) : Math.min(window.innerWidth - 200, left + menuW + 4);
  const hasParent = node.hierarchy.length > 1;

  const run = (fn: () => void) => {
    fn();
    onClose();
  };

  return (
    <>
    <div
      style={{ left, top, width: menuW, maxHeight: 'calc(100vh - 16px)' }}
      onClick={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      className="morph-surface morph-enter morph-glass pointer-events-auto fixed z-[2147483647] overflow-y-auto rounded-xl border border-surface-border p-1.5 text-[11px] text-ink"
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

      {/* 1. Select Layer submenu (from elementsFromPoint) */}
      {stackedLayers.length > 1 && onSelectLayer && (
        <button
          type="button"
          onMouseEnter={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setSubmenuTop(Math.max(8, Math.min(window.innerHeight - 240, r.top)));
            setLayersOpen(true);
          }}
          onClick={(e) => {
            const r = e.currentTarget.getBoundingClientRect();
            setSubmenuTop(Math.max(8, Math.min(window.innerHeight - 240, r.top)));
            setLayersOpen((o) => !o);
          }}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
        >
          <span className="flex items-center gap-2">
            <Layers className="h-3.5 w-3.5" />
            Select Layer
          </span>
          <ChevronRight className="h-3 w-3 opacity-70" />
        </button>
      )}

      {/* 2. Component & Structure */}
      {onDetachInstance && (node.instanceCount ?? 1) > 1 && !node.isDetached && (
        <button
          type="button"
          onClick={() => run(onDetachInstance)}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
        >
          <span className="flex items-center gap-2">
            <Unlink className="h-3.5 w-3.5" />
            Detach Instance
          </span>
          <kbd className="font-mono text-[9px] opacity-70">⌥⌘B</kbd>
        </button>
      )}

      {onGroupInFlex && multiSelectedCount >= 2 && (
        <button
          type="button"
          onClick={() => run(onGroupInFlex)}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
        >
          <span className="flex items-center gap-2">
            <Group className="h-3.5 w-3.5" />
            Group in Flex
          </span>
          <kbd className="font-mono text-[9px] opacity-70">⇧A</kbd>
        </button>
      )}

      {onUngroup && (
        <button
          type="button"
          onClick={() => run(onUngroup)}
          className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
        >
          <span className="flex items-center gap-2">
            <Ungroup className="h-3.5 w-3.5" />
            Ungroup Wrapper
          </span>
          <kbd className="font-mono text-[9px] opacity-70">⇧⌘G</kbd>
        </button>
      )}

      <button
        type="button"
        onClick={() => run(onDuplicate)}
        className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
      >
        <span className="flex items-center gap-2">
          <CopyPlus className="h-3.5 w-3.5" />
          Duplicate Element
        </span>
        <kbd className="font-mono text-[9px] opacity-70">⌘D</kbd>
      </button>

      {/* 3. Style & Arrange */}
      {(onCopyStyle || onPasteStyle) && (
        <>
          <div className="my-1 h-px bg-surface-border" />
          {onCopyStyle && (
            <button
              type="button"
              onClick={() => run(onCopyStyle)}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
            >
              <span className="flex items-center gap-2">
                <Paintbrush className="h-3.5 w-3.5" />
                Copy Style
              </span>
              <kbd className="font-mono text-[9px] opacity-70">⌥⌘C</kbd>
            </button>
          )}
          {onPasteStyle && hasCopiedStyle && (
            <button
              type="button"
              onClick={() => run(onPasteStyle)}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-emerald-400 hover:bg-emerald-600 hover:text-white"
            >
              <span className="flex items-center gap-2">
                <Paintbrush className="h-3.5 w-3.5" />
                Paste Style
              </span>
              <kbd className="font-mono text-[9px] opacity-70">⌥⌘V</kbd>
            </button>
          )}
          {onBringForward && (
            <button
              type="button"
              onClick={() => run(onBringForward)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              <span>Bring Forward</span>
            </button>
          )}
          {onSendBackward && (
            <button
              type="button"
              onClick={() => run(onSendBackward)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              <span>Send Backward</span>
            </button>
          )}
          {onTidyUp && (
            <button
              type="button"
              onClick={() => run(onTidyUp)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
            >
              <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
              <span>Tidy Up Spacing</span>
            </button>
          )}
        </>
      )}

      {/* 4. Layer State */}
      {(onToggleLock || onToggleHide) && (
        <>
          <div className="my-1 h-px bg-surface-border" />
          {onToggleLock && (
            <button
              type="button"
              onClick={() => run(onToggleLock)}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
            >
              <span className="flex items-center gap-2">
                {node.isLocked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                {node.isLocked ? 'Unlock Layer' : 'Lock Layer'}
              </span>
              <kbd className="font-mono text-[9px] opacity-70">⇧⌘L</kbd>
            </button>
          )}
          {onToggleHide && (
            <button
              type="button"
              onClick={() => run(onToggleHide)}
              className="flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left hover:bg-figma-blue hover:text-white"
            >
              <span className="flex items-center gap-2">
                {node.isHidden ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                {node.isHidden ? 'Show Layer' : 'Hide Layer'}
              </span>
              <kbd className="font-mono text-[9px] opacity-70">⇧⌘H</kbd>
            </button>
          )}
        </>
      )}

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

    {layersOpen && stackedLayers.length > 1 && onSelectLayer && (
      <div
        style={{ left: submenuLeft, top: submenuTop, width: 192 }}
        onClick={(e) => e.stopPropagation()}
        onMouseLeave={() => setLayersOpen(false)}
        className="morph-surface morph-enter morph-glass pointer-events-auto fixed z-[2147483647] max-h-64 space-y-0.5 overflow-y-auto rounded-xl border border-surface-border p-1 text-[11px] text-ink"
      >
        {stackedLayers.map((layer) => (
          <button
            key={`${layer.vreId}-${layer.depth}`}
            type="button"
            onClick={() => run(() => onSelectLayer(layer.vreId))}
            className="flex w-full items-center justify-between gap-2 rounded-lg px-2 py-1 text-left text-[10.5px] hover:bg-figma-blue hover:text-white"
          >
            <span className="truncate font-mono">{layer.componentName}</span>
            <span className="shrink-0 text-[9px] opacity-60">{layer.tagName}</span>
          </button>
        ))}
      </div>
    )}
    </>
  );
};
