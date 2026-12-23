import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Expand,
  Eye,
  EyeOff,
  Grid,
  Layers,
  MessageSquarePlus,
  Minimize2,
  Monitor,
  Moon,
  MoreHorizontal,
  MousePointer2,
  Power,
  Redo2,
  Ruler,
  ScanEye,
  Send,
  Shrink,
  Smartphone,
  Sparkles,
  Sun,
  Tablet,
  Type,
  Undo2,
} from 'lucide-react';

interface BottomToolbarProps {
  theme: 'dark' | 'light';
  compactMode: boolean;
  activeTool: 'select' | 'text';
  commentPinMode?: boolean;
  wireframe: boolean;
  showLayers: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  emulationMode?: 'css' | 'debugger';
  compareActive: boolean;
  snapToScale: boolean;
  showTimeline: boolean;
  hasSelection: boolean;
  activeCount: number;
  canUndo: boolean;
  canRedo: boolean;
  mcpConnected?: boolean;
  onOpenLens?: () => void;
  onSelectTool: (tool: 'select' | 'text') => void;
  onPinComment: () => void;
  onToggleTimeline: () => void;
  onSetCompare: (active: boolean) => void;
  onCycleViewport: () => void;
  onToggleEmulationMode?: () => void;
  onOpenExport: () => void;
  onToggleWireframe: () => void;
  onToggleLayers: () => void;
  onToggleSnap: () => void;
  onToggleTheme: () => void;
  onToggleCompact: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onMinimize: () => void;
  onCloseEditor: () => void;
}

export const BottomToolbar: React.FC<BottomToolbarProps> = ({
  theme,
  compactMode,
  activeTool,
  commentPinMode = false,
  wireframe,
  showLayers,
  viewportMode,
  emulationMode = 'css',
  compareActive,
  snapToScale,
  showTimeline,
  hasSelection,
  activeCount,
  canUndo,
  canRedo,
  mcpConnected = false,
  onOpenLens,
  onSelectTool,
  onPinComment,
  onToggleTimeline,
  onSetCompare,
  onCycleViewport,
  onToggleEmulationMode,
  onOpenExport,
  onToggleWireframe,
  onToggleLayers,
  onToggleSnap,
  onToggleTheme,
  onToggleCompact,
  onUndo,
  onRedo,
  onMinimize,
  onCloseEditor,
}) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  const hasActiveSecondary =
    wireframe ||
    showLayers ||
    showTimeline ||
    viewportMode !== 'full' ||
    emulationMode === 'debugger' ||
    compactMode;

  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      const container = menuContainerRef.current;
      if (!container) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (path.includes(container) || (e.target instanceof Node && container.contains(e.target))) {
        return;
      }
      setMenuOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('mousedown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [menuOpen]);

  const ViewportIcon =
    viewportMode === 'mobile' ? Smartphone : viewportMode === 'tablet' ? Tablet : Monitor;
  const viewportLabel =
    viewportMode === 'mobile' ? '390px' : viewportMode === 'tablet' ? '768px' : 'Full';

  return (
    <div className="pointer-events-none fixed bottom-3 inset-x-0 z-[2147483646] mx-auto flex w-fit max-w-[calc(100vw-16px)] flex-col items-center gap-1.5 sm:bottom-4">
      {compareActive && (
        <div className="pointer-events-auto flex items-center gap-2 rounded-lg border border-amber-500/40 bg-surface/95 px-3 py-1 text-[11px] font-medium text-amber-400 shadow-lg backdrop-blur-md">
          <EyeOff className="h-3.5 w-3.5 shrink-0" />
          <span>Previewing Original DOM</span>
          <button
            type="button"
            onClick={() => onSetCompare(false)}
            className="rounded bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold hover:bg-amber-500/25"
          >
            Exit
          </button>
        </div>
      )}

      <div className="morph-surface morph-enter pointer-events-auto relative flex items-center gap-0.5 rounded-xl border border-surface-border bg-surface/95 p-1 text-ink backdrop-blur-md">
        {/* Group 1: Selection & Authoring */}
        <button
          type="button"
          onClick={() => onSelectTool('select')}
          aria-label="Select"
          aria-pressed={activeTool === 'select' && !commentPinMode}
          title="Select & Move (V)"
          className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
            activeTool === 'select' && !commentPinMode
              ? 'bg-surface-input text-ink ring-1 ring-figma-blue/60'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
          }`}
        >
          <MousePointer2 className={`h-3.5 w-3.5 shrink-0 ${activeTool === 'select' && !commentPinMode ? 'text-figma-blue' : ''}`} />
          <span className="hidden md:inline">Select</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTool('text')}
          aria-label="Text"
          aria-pressed={activeTool === 'text' && !commentPinMode}
          title="Text Edit Tool (T)"
          className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
            activeTool === 'text' && !commentPinMode
              ? 'bg-surface-input text-ink ring-1 ring-figma-blue/60'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
          }`}
        >
          <Type className={`h-3.5 w-3.5 shrink-0 ${activeTool === 'text' && !commentPinMode ? 'text-figma-blue' : ''}`} />
          <span className="hidden md:inline">Text</span>
        </button>

        <button
          type="button"
          onClick={onPinComment}
          aria-label="Comment"
          aria-pressed={commentPinMode}
          title={hasSelection ? 'Comment on selected element (C)' : 'Pin comment on any element'}
          className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
            commentPinMode
              ? 'bg-surface-input text-ink ring-1 ring-amber-500/60'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
          }`}
        >
          <MessageSquarePlus className={`h-3.5 w-3.5 shrink-0 ${commentPinMode ? 'text-amber-400' : ''}`} />
          <span className="hidden lg:inline">Pin</span>
        </button>

        <div className="mx-1 h-4 w-px bg-surface-border" />

        {/* Progressive Compare toggle when edits exist or active */}
        {(activeCount > 0 || compareActive) && (
          <button
            type="button"
            onClick={() => onSetCompare(!compareActive)}
            aria-label="Compare"
            aria-pressed={compareActive}
            title="Toggle Original vs Edited DOM Compare"
            className={`flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap transition-colors ${
              compareActive
                ? 'bg-surface-input text-amber-400 ring-1 ring-amber-500/60'
                : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
            }`}
          >
            <Eye className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Compare</span>
          </button>
        )}

        {onOpenLens && (
          <button
            type="button"
            onClick={onOpenLens}
            aria-label="Visual Lens"
            title="Switch to Visual Lens (Inspect, System, Audit, Remix)"
            className="flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-indigo-400 whitespace-nowrap transition-colors hover:bg-surface-hover"
          >
            <ScanEye className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden sm:inline">Lens</span>
          </button>
        )}

        <div className="mx-1 h-4 w-px bg-surface-border" />

        <button
          type="button"
          onClick={onOpenExport}
          aria-label="Push MCP"
          title={
            mcpConnected
              ? 'MCP Connected (127.0.0.1:4567) — Export & Push (⌘/Ctrl + E)'
              : 'Export JSON, Prompt, PR Summary & Patch (⌘/Ctrl + E)'
          }
          className="ml-0.5 flex h-7 items-center gap-1.5 rounded-lg bg-indigo-600 px-3 text-[11px] font-semibold text-white whitespace-nowrap shadow-sm transition-colors hover:bg-indigo-500"
        >
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              mcpConnected ? 'bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,0.9)]' : 'bg-white/45'
            }`}
          />
          <Send className="h-3 w-3 shrink-0" />
          <span>{activeCount > 0 ? `Export · ${activeCount}` : 'Export'}</span>
        </button>

        <div ref={menuContainerRef} className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((o) => !o)}
            aria-label="Studio Menu"
            aria-expanded={menuOpen}
            title="More Studio Tools & Settings (⌘/Ctrl + K)"
            className={`relative flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
              menuOpen
                ? 'bg-surface-hover text-ink'
                : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
            }`}
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
            {hasActiveSecondary && !menuOpen && (
              <span
                aria-hidden="true"
                className="absolute right-1 top-1 h-1.5 w-1.5 rounded-full bg-indigo-400"
              />
            )}
          </button>

          {/* Studio Popover Menu */}
          {menuOpen && (
          <div className="morph-surface morph-enter absolute bottom-full right-0 mb-2 w-56 overflow-hidden rounded-xl border border-surface-border bg-surface/95 p-1.5 text-[11px] text-ink backdrop-blur-md">
            <div className="mb-1 flex items-center justify-between px-2 py-1 text-[10px] font-medium text-ink-subtle">
              <span>Canvas &amp; Studio</span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={!canUndo}
                  aria-label="Undo from menu"
                  onClick={() => {
                    onUndo();
                    setMenuOpen(false);
                  }}
                  title="Undo (⌘Z)"
                  className="rounded p-1 hover:bg-surface-hover disabled:opacity-35"
                >
                  <Undo2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  disabled={!canRedo}
                  aria-label="Redo from menu"
                  onClick={() => {
                    onRedo();
                    setMenuOpen(false);
                  }}
                  title="Redo (⌘⇧Z)"
                  className="rounded p-1 hover:bg-surface-hover disabled:opacity-35"
                >
                  <Redo2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => {
                onSetCompare(!compareActive);
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-hover sm:hidden"
            >
              <span className="flex items-center gap-2">
                <Eye className="h-3.5 w-3.5 text-ink-muted" />
                <span>Compare Original</span>
              </span>
              {compareActive && <Check className="h-3 w-3 text-amber-400" />}
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleWireframe();
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-hover"
            >
              <span className="flex items-center gap-2">
                <Grid className="h-3.5 w-3.5 text-ink-muted" />
                <span>Layout Outlines</span>
              </span>
              <span className="flex items-center gap-1.5">
                {wireframe && <Check className="h-3 w-3 text-figma-blue" />}
                <kbd className="rounded bg-surface-input px-1 font-mono text-[9px] text-ink-muted">G</kbd>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleLayers();
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-hover"
            >
              <span className="flex items-center gap-2">
                <Layers className="h-3.5 w-3.5 text-ink-muted" />
                <span>Component Tree</span>
              </span>
              <span className="flex items-center gap-1.5">
                {showLayers && <Check className="h-3 w-3 text-indigo-400" />}
                <kbd className="rounded bg-surface-input px-1 font-mono text-[9px] text-ink-muted">L</kbd>
              </span>
            </button>

            <button
              type="button"
              disabled={!hasSelection}
              onClick={() => {
                onToggleTimeline();
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-hover disabled:opacity-40"
            >
              <span className="flex items-center gap-2">
                <Sparkles className="h-3.5 w-3.5 text-ink-muted" />
                <span>Motion Timeline</span>
              </span>
              <span className="flex items-center gap-1.5">
                {showTimeline && <Check className="h-3 w-3 text-indigo-400" />}
                <kbd className="rounded bg-surface-input px-1 font-mono text-[9px] text-ink-muted">M</kbd>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onCycleViewport();
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-hover"
            >
              <span className="flex items-center gap-2">
                <ViewportIcon className="h-3.5 w-3.5 text-ink-muted" />
                <span>Viewport: {viewportLabel}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleSnap();
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-hover"
            >
              <span className="flex items-center gap-2">
                <Ruler className="h-3.5 w-3.5 text-ink-muted" />
                <span>Tailwind: {snapToScale ? 'Scale' : 'Exact [px]'}</span>
              </span>
              {snapToScale && <Check className="h-3 w-3 text-figma-blue" />}
            </button>

            {onToggleEmulationMode && (
              <button
                type="button"
                onClick={() => {
                  onToggleEmulationMode();
                  setMenuOpen(false);
                }}
                className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-hover"
                title="CSS Frame avoids Chrome's debugging infobar; True Emulation enables real media queries via chrome.debugger"
              >
                <span className="flex items-center gap-2">
                  <Monitor className="h-3.5 w-3.5 text-ink-muted" />
                  <span>{emulationMode === 'debugger' ? 'True Emulation' : 'CSS Frame'}</span>
                </span>
                {emulationMode === 'debugger' && <Check className="h-3 w-3 text-amber-400" />}
              </button>
            )}

            <div className="my-1 h-px bg-surface-border" />

            <button
              type="button"
              onClick={() => {
                onToggleTheme();
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-hover"
            >
              <span className="flex items-center gap-2">
                {theme === 'dark' ? (
                  <Sun className="h-3.5 w-3.5 text-ink-muted" />
                ) : (
                  <Moon className="h-3.5 w-3.5 text-ink-muted" />
                )}
                <span>{theme === 'dark' ? 'Light Studio' : 'Dark Studio'}</span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                onToggleCompact();
                setMenuOpen(false);
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-hover"
            >
              <span className="flex items-center gap-2">
                {compactMode ? (
                  <Expand className="h-3.5 w-3.5 text-ink-muted" />
                ) : (
                  <Shrink className="h-3.5 w-3.5 text-ink-muted" />
                )}
                <span>{compactMode ? 'Expanded Inspector' : 'Compact Inspector'}</span>
              </span>
            </button>

            <div className="my-1 h-px bg-surface-border" />

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onMinimize();
              }}
              className="flex w-full items-center justify-between rounded-lg px-2 py-1.5 hover:bg-surface-hover"
            >
              <span className="flex items-center gap-2">
                <Minimize2 className="h-3.5 w-3.5 text-ink-muted" />
                <span>Minimize to Edge</span>
              </span>
              <kbd className="rounded bg-surface-input px-1 font-mono text-[9px] text-ink-muted">⌘\</kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onCloseEditor();
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-figma-red hover:bg-figma-red/15"
            >
              <Power className="h-3.5 w-3.5" />
              <span>Exit Morph Studio</span>
            </button>
          </div>
        )}
        </div>
      </div>
    </div>
  );
};
