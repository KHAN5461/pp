import React, { useState } from 'react';
import {
  Check,
  Expand,
  Eye,
  EyeOff,
  Grid,
  Layers,
  Menu,
  MessageSquarePlus,
  Minimize2,
  Monitor,
  Moon,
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
          aria-pressed={activeTool === 'select'}
          title="Select & Move (V)"
          className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
            activeTool === 'select'
              ? 'bg-surface-input text-ink ring-1 ring-figma-blue/60'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
          }`}
        >
          <MousePointer2 className={`h-3.5 w-3.5 shrink-0 ${activeTool === 'select' ? 'text-figma-blue' : ''}`} />
          <span className="hidden md:inline">Select</span>
        </button>

        <button
          type="button"
          onClick={() => onSelectTool('text')}
          aria-label="Text"
          aria-pressed={activeTool === 'text'}
          title="Text Edit Tool (T)"
          className={`flex h-7 items-center gap-1.5 rounded-lg px-2.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
            activeTool === 'text'
              ? 'bg-surface-input text-ink ring-1 ring-figma-blue/60'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
          }`}
        >
          <Type className={`h-3.5 w-3.5 shrink-0 ${activeTool === 'text' ? 'text-figma-blue' : ''}`} />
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

        {/* Group 2: Layers, Motion, Viewport & Compare */}
        <button
          type="button"
          onClick={onToggleLayers}
          aria-label="Layers"
          aria-pressed={showLayers}
          title="Component Tree (L)"
          className={`flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap transition-colors ${
            showLayers
              ? 'bg-surface-input text-ink ring-1 ring-figma-violet/60'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
          }`}
        >
          <Layers className={`h-3.5 w-3.5 shrink-0 ${showLayers ? 'text-figma-violet' : ''}`} />
          <span className="hidden xl:inline">Tree</span>
        </button>

        <button
          type="button"
          onClick={onToggleTimeline}
          disabled={!hasSelection}
          aria-label="Animate"
          aria-pressed={showTimeline}
          title={hasSelection ? 'Animation Layer & Keyframes (M)' : 'Select an element to animate'}
          className={`flex h-7 items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap transition-colors ${
            showTimeline
              ? 'bg-surface-input text-ink ring-1 ring-figma-violet/60'
              : hasSelection
              ? 'text-ink-muted hover:bg-surface-hover hover:text-ink'
              : 'cursor-not-allowed text-ink-subtle opacity-40'
          }`}
        >
          <Sparkles className={`h-3.5 w-3.5 shrink-0 ${showTimeline ? 'text-figma-violet' : ''}`} />
          <span className="hidden lg:inline">Motion</span>
        </button>

        <button
          type="button"
          onClick={onCycleViewport}
          aria-label="Viewport Mode"
          title="Cycle Responsive Viewport (Full → Tablet 768px → Mobile 390px)"
          className={`flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap transition-colors ${
            viewportMode !== 'full'
              ? 'bg-surface-input text-figma-blue ring-1 ring-figma-blue/50'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
          }`}
        >
          <ViewportIcon className="h-3.5 w-3.5 shrink-0" />
          {viewportMode !== 'full' && <span className="font-mono text-[10px]">{viewportLabel}</span>}
        </button>

        <button
          type="button"
          onClick={() => onSetCompare(!compareActive)}
          aria-label="Compare"
          aria-pressed={compareActive}
          title="Toggle Original vs Edited DOM Compare"
          className={`hidden h-7 items-center gap-1.5 rounded-lg px-2 text-[11px] font-medium whitespace-nowrap transition-colors sm:flex ${
            compareActive
              ? 'bg-surface-input text-amber-400 ring-1 ring-amber-500/60'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
          }`}
        >
          <Eye className="h-3.5 w-3.5 shrink-0" />
          <span className="hidden lg:inline">Compare</span>
        </button>

        {onOpenLens && (
          <button
            type="button"
            onClick={onOpenLens}
            aria-label="Visual Lens"
            title="Open Visual Lens (Page Scan, Audit, CVD, Token Drift, ZIP)"
            className="flex h-7 items-center gap-1 rounded-lg px-2 text-[11px] font-medium text-sky-400 whitespace-nowrap transition-colors hover:bg-surface-hover"
          >
            <ScanEye className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden lg:inline">Lens</span>
          </button>
        )}

        <div className="mx-1 hidden h-4 w-px bg-surface-border sm:block" />

        {/* Group 3: Undo/Redo, Export CTA & Studio Menu */}
        <button
          type="button"
          onClick={onUndo}
          disabled={!canUndo}
          aria-label="Undo"
          title="Undo (⌘/Ctrl + Z)"
          className="hidden h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 sm:flex"
        >
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onRedo}
          disabled={!canRedo}
          aria-label="Redo"
          title="Redo (⌘/Ctrl + Shift + Z)"
          className="hidden h-7 w-7 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink disabled:cursor-not-allowed disabled:opacity-35 sm:flex"
        >
          <Redo2 className="h-3.5 w-3.5" />
        </button>

        <button
          type="button"
          onClick={onOpenExport}
          aria-label="Push MCP"
          title={
            mcpConnected
              ? 'MCP Connected (127.0.0.1:4567) — Export JSON & Push (⌘/Ctrl + E)'
              : 'MCP Offline — Click to Export JSON or Copy Setup (⌘/Ctrl + E)'
          }
          className="ml-0.5 flex h-7 items-center gap-1.5 rounded-lg bg-[#2563eb] px-3 text-[11px] font-semibold text-white whitespace-nowrap shadow-sm transition-colors hover:bg-[#1d4ed8]"
        >
          <span
            className={`h-1.5 w-1.5 shrink-0 rounded-full ${
              mcpConnected ? 'bg-emerald-300 shadow-[0_0_6px_rgba(110,231,183,0.9)]' : 'bg-white/45'
            }`}
          />
          <Send className="h-3 w-3 shrink-0" />
          <span>{activeCount > 0 ? `Export · ${activeCount}` : 'Export'}</span>
        </button>

        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          aria-label="Studio Menu"
          aria-expanded={menuOpen}
          title="Studio Tools & Settings (⌘/Ctrl + K)"
          className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
            menuOpen
              ? 'bg-surface-hover text-ink'
              : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
          }`}
        >
          <Menu className="h-3.5 w-3.5" />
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
                {showLayers && <Check className="h-3 w-3 text-figma-blue" />}
                <kbd className="rounded bg-surface-input px-1 font-mono text-[9px] text-ink-muted">L</kbd>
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
  );
};
