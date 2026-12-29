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
import { KeycapTooltip } from './ui/KeycapTooltip';

interface StitchToolRailProps {
  theme: 'dark' | 'light';
  activeTool: 'select' | 'move' | 'text' | 'comment';
  canUndo: boolean;
  canRedo: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  systemActive?: boolean;
  activeCount?: number;
  activeCountTitle?: string;
  exportPulse?: boolean;
  hasQueuedCodePlans?: boolean;
  mcpConnected?: boolean;
  onSelectTool: (tool: 'select' | 'move' | 'text' | 'comment') => void;
  onUndo: () => void;
  onRedo: () => void;
  onSetViewportMode: (mode: 'full' | 'tablet' | 'mobile') => void;
  onToggleSystem?: () => void;
  onOpenExport: () => void;
  onCloseStudio?: () => void;
  /** Contextual AI review bar rendered in-place inside the single bottom rail */
  reviewContext?: {
    label: string;
    blinking?: boolean;
    onDecline: () => void;
    onAccept: () => void;
    onToggleBlink?: () => void;
    onDone: () => void;
  } | null;
  /** Contextual multi-select bar rendered in-place inside the single bottom rail */
  multiSelectContext?: {
    count: number;
    onAlignCenter: () => void;
    onTidyGap: () => void;
    onGroup: () => void;
    onDone: () => void;
  } | null;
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
  systemActive = false,
  activeCount = 0,
  activeCountTitle,
  exportPulse = false,
  hasQueuedCodePlans = false,
  mcpConnected = false,
  onSelectTool,
  onUndo,
  onRedo,
  onSetViewportMode,
  onToggleSystem,
  onOpenExport,
  onCloseStudio,
  reviewContext = null,
  multiSelectContext = null,
}) => {
  const isDark = theme === 'dark';
  const activeCircle = 'morph-pill-active';
  const idleBtn = 'text-ink-muted hover:bg-surface-sc-high hover:text-ink';
  const dividerClass = isDark ? 'bg-white/10' : 'bg-black/10';

  const selectActive = activeTool === 'select' && !systemActive;
  const moveActive = activeTool === 'move' && !systemActive;
  const commentActive = activeTool === 'comment' && !systemActive;

  const nextViewport = cycleViewportMode(viewportMode);
  const ActiveVpIcon =
    viewportMode === 'mobile' ? Smartphone : viewportMode === 'tablet' ? Tablet : Monitor;
  const vpLabel =
    viewportMode === 'mobile' ? '390px' : viewportMode === 'tablet' ? '768px' : 'Full';
  const vpTooltip =
    viewportMode === 'mobile'
      ? 'Viewport: Mobile · click for Full'
      : viewportMode === 'tablet'
      ? 'Viewport: Tablet · click for Mobile'
      : 'Viewport: Desktop · click for Tablet';

  if (reviewContext) {
    return (
      <div
        style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
        className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-24px)] -translate-x-1/2 justify-center"
      >
        <div
          role="toolbar"
          aria-label="Review Staged Proposal"
          className="pointer-events-auto morph-enter morph-pill-surface flex w-fit max-w-full items-center gap-1 rounded-[16px] p-1 text-ink"
        >
          <span className="max-w-[160px] truncate px-2 text-[11px] font-medium tabular-nums text-ink-muted">
            {reviewContext.label}
          </span>
          <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
          <button
            type="button"
            onClick={reviewContext.onDecline}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            Decline
          </button>
          <button
            type="button"
            onClick={reviewContext.onAccept}
            className="morph-press inline-flex h-8 items-center rounded-[12px] bg-[#10B981] px-3 text-[12px] font-medium text-white hover:bg-[#059669]"
          >
            Accept
          </button>
          {reviewContext.onToggleBlink && (
            <button
              type="button"
              onClick={reviewContext.onToggleBlink}
              aria-pressed={Boolean(reviewContext.blinking)}
              className={`morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium ${
                reviewContext.blinking
                  ? 'bg-[#2563EB]/15 text-[#2563EB]'
                  : 'text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
              }`}
            >
              Blink
            </button>
          )}
          <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
          <button
            type="button"
            onClick={reviewContext.onDone}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  if (multiSelectContext && multiSelectContext.count >= 2) {
    return (
      <div
        style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
        className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-24px)] -translate-x-1/2 justify-center"
      >
        <div
          role="toolbar"
          aria-label="Multi-select Actions"
          className="pointer-events-auto morph-enter morph-pill-surface flex w-fit max-w-full items-center gap-1 rounded-[16px] p-1 text-ink"
        >
          <span className="px-2 text-[11px] font-medium tabular-nums text-ink-muted">
            {multiSelectContext.count} selected
          </span>
          <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
          <button
            type="button"
            onClick={multiSelectContext.onAlignCenter}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            Align
          </button>
          <button
            type="button"
            onClick={multiSelectContext.onTidyGap}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            Tidy Gap
          </button>
          <button
            type="button"
            onClick={multiSelectContext.onGroup}
            className="morph-press inline-flex h-8 items-center rounded-[12px] bg-[#2563EB] px-3 text-[12px] font-medium text-white hover:bg-[#1D4ED8]"
          >
            Group
          </button>
          <div className={`mx-0.5 h-4 w-px shrink-0 ${dividerClass}`} />
          <button
            type="button"
            onClick={multiSelectContext.onDone}
            className="morph-press inline-flex h-8 items-center rounded-[12px] px-2.5 text-[12px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
          >
            Done
          </button>
        </div>
      </div>
    );
  }

  return (
    <div
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME }}
      className="pointer-events-none fixed bottom-4 left-1/2 flex w-fit max-w-[calc(100vw-16px)] -translate-x-1/2 justify-center"
    >
      <div
        role="toolbar"
        aria-label="Morph Canvas Controls"
        className="pointer-events-auto morph-enter morph-pill-surface flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-[16px] p-1 text-ink [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {/* 1. Select (V) */}
        <KeycapTooltip label="Select Tool" shortcut="V">
          <button
            type="button"
            onClick={() => {
              if (systemActive && onToggleSystem) onToggleSystem();
              onSelectTool('select');
            }}
            aria-label="Select tool [V]"
            aria-pressed={selectActive}
            className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] ${
              selectActive ? `${activeCircle} morph-tool-pill-spring` : idleBtn
            }`}
          >
            <span
              key={selectActive ? 'select-on' : 'select-off'}
              className={`inline-flex ${selectActive ? 'morph-tool-active-pop' : ''}`}
            >
              <MousePointer2 className="h-4 w-4" strokeWidth={1.5} />
            </span>
          </button>
        </KeycapTooltip>

        {/* 1b. Move (M) */}
        <KeycapTooltip label="Move Tool" shortcut="M">
          <button
            type="button"
            onClick={() => {
              if (systemActive && onToggleSystem) onToggleSystem();
              onSelectTool('move');
            }}
            aria-label="Move tool [M]"
            aria-pressed={moveActive}
            className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] ${
              moveActive ? `${activeCircle} morph-tool-pill-spring` : idleBtn
            }`}
          >
            <span
              key={moveActive ? 'move-on' : 'move-off'}
              className={`inline-flex ${moveActive ? 'morph-tool-active-pop' : ''}`}
            >
              <Move className="h-4 w-4" strokeWidth={1.5} />
            </span>
          </button>
        </KeycapTooltip>

        {/* 2. Comment (C) */}
        <KeycapTooltip label="Pin Comment" shortcut="C">
          <button
            type="button"
            onClick={() => {
              if (systemActive && onToggleSystem) onToggleSystem();
              onSelectTool(commentActive ? 'select' : 'comment');
            }}
            aria-label="Comment pin tool [C]"
            aria-pressed={commentActive}
            className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] ${
              commentActive ? `${activeCircle} morph-tool-pill-spring` : idleBtn
            }`}
          >
            <span
              key={commentActive ? 'comment-on' : 'comment-off'}
              className={`inline-flex ${commentActive ? 'morph-tool-active-pop' : ''}`}
            >
              <MessageSquare className="h-4 w-4" strokeWidth={1.5} />
            </span>
          </button>
        </KeycapTooltip>

        {onToggleSystem && (
          <>
            <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />
            {/* 4. System Drawer toggle */}
            <KeycapTooltip label={systemActive ? 'Back to Canvas' : 'Design System & Audit'} shortcut="⇧E">
              <button
                type="button"
                onClick={onToggleSystem}
                aria-label="Toggle Design System [Shift+E]"
                aria-pressed={systemActive}
                className={`morph-tool-btn flex h-8 shrink-0 items-center gap-1.5 rounded-[12px] px-2.5 text-[12px] font-medium ${
                  systemActive ? `${activeCircle} morph-tool-pill-spring` : idleBtn
                }`}
              >
                <span
                  key={systemActive ? 'system-on' : 'system-off'}
                  className={`inline-flex ${systemActive ? 'morph-tool-active-pop' : ''}`}
                >
                  <Layers className="h-4 w-4 shrink-0" strokeWidth={1.5} />
                </span>
                <span className="hidden sm:inline">System</span>
              </button>
            </KeycapTooltip>
          </>
        )}

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* 5. Single cycling CSS Responsive Viewport control */}
        <KeycapTooltip label={vpTooltip} shortcut={vpLabel}>
          <button
            type="button"
            onClick={() => onSetViewportMode(nextViewport)}
            aria-label={`Viewport: ${vpLabel}`}
            className={`morph-tool-btn flex h-8 shrink-0 items-center gap-1.5 rounded-[12px] px-2 text-[12px] font-medium sm:px-2.5 ${
              viewportMode !== 'full' ? `${activeCircle} morph-tool-pill-spring` : idleBtn
            }`}
          >
            <span key={viewportMode} className="morph-tool-active-pop inline-flex">
              <ActiveVpIcon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            </span>
            <span className="hidden font-mono text-[11px] tabular-nums sm:inline">{vpLabel}</span>
          </button>
        </KeycapTooltip>

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* 6. Undo / Redo */}
        <div className="flex items-center gap-1">
          <KeycapTooltip label="Undo" shortcut="⌘Z">
            <button
              type="button"
              onClick={onUndo}
              disabled={!canUndo}
              aria-label="Undo [Cmd+Z]"
              className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] disabled:opacity-30 ${idleBtn}`}
            >
              <Undo2 className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </KeycapTooltip>
          <KeycapTooltip label="Redo" shortcut="⌘⇧Z">
            <button
              type="button"
              onClick={onRedo}
              disabled={!canRedo}
              aria-label="Redo [Cmd+Shift+Z]"
              className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] disabled:opacity-30 ${idleBtn}`}
            >
              <Redo2 className="h-4 w-4" strokeWidth={1.5} />
            </button>
          </KeycapTooltip>
        </div>

        <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />

        {/* 7. Export — single solid primary CTA on Tool Rail */}
        <KeycapTooltip label={activeCountTitle || 'Export Prompt, Diff & PR Card'} shortcut="⌘E">
          <button
            type="button"
            onClick={onOpenExport}
            aria-label="Export edits [Cmd+E]"
            className={`morph-tool-btn relative flex h-8 shrink-0 items-center gap-1.5 rounded-[12px] px-3 text-[12px] font-medium text-white transition-colors ${
              hasQueuedCodePlans
                ? 'bg-[#10B981] hover:bg-[#059669]'
                : 'bg-[#2563EB] hover:bg-[#1D4ED8]'
            } ${exportPulse ? 'morph-export-pulse' : ''}`}
          >
            {mcpConnected && (
              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-white" />
            )}
            <Download className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>Export</span>
            {activeCount > 0 && (
              <span className="rounded-[6px] bg-white/20 px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium tabular-nums">
                {activeCount}
              </span>
            )}
          </button>
        </KeycapTooltip>

        {onCloseStudio && (
          <>
            <div className={`mx-1 h-4 w-px shrink-0 ${dividerClass}`} />
            <KeycapTooltip label="Close Morph Studio" shortcut="Alt+M">
              <button
                type="button"
                onClick={onCloseStudio}
                aria-label="Close Morph Studio [Alt+M]"
                className={`morph-tool-btn flex h-8 w-8 shrink-0 items-center justify-center rounded-[12px] ${idleBtn}`}
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </KeycapTooltip>
          </>
        )}
      </div>
    </div>
  );
};
