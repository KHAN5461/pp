import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpCircle,
  ChevronDown,
  ChevronUp,
  Columns2,
  Copy,
  Diamond,
  EyeOff,
  GripVertical,
  Layers,
  PanelLeft,
  PanelRight,
  RotateCcw,
  Sliders,
  Sparkles,
  Trash2,
  Type,
} from 'lucide-react';
import type {
  CommentCategory,
  DesignToken,
  EditSession,
  FiberNodeInfo,
  LayoutProposal,
  PageSkeleton,
  RuntimeErrorEntry,
  StudioMode,
} from '../../types/editor';
import { getContrastRatio } from '../../utils/contrast';
import type { AiTasteProfile, SlopIssue } from '../../utils/antiSlop';
import { ModeSwitcher } from './ModeSwitcher';
import { DevPanel } from './panels/DevPanel';
import { AnnotatePanel } from './panels/AnnotatePanel';
import { MotionPanel } from './panels/MotionPanel';
import { AiLayoutPanel } from './panels/AiLayoutPanel';
import {
  AutoLayoutSection,
  EditsQueueSection,
  EffectsSection,
  FillStrokeSection,
  FrameSection,
  NodeDetailsFooter,
  TypographySection,
  getNodeStyleVal,
  stepCssValue,
  type NumericKeyDownHandler,
} from './panels/design';

interface InspectorDockProps {
  studioMode: StudioMode;
  onChangeStudioMode: (mode: StudioMode) => void;
  selectedNode: FiberNodeInfo | null;
  activeEdit: EditSession | null;
  edits: EditSession[];
  designTokens?: DesignToken[];
  dockSide: 'left' | 'center' | 'right';
  compactMode: boolean;
  pushCanvas: boolean;
  snapToScale: boolean;
  zIndexMap: boolean;
  overflowAudit: boolean;
  renderFlash: boolean;
  sketchMode: boolean;
  runtimeErrors: RuntimeErrorEntry[];
  onTogglePushCanvas: () => void;
  onToggleZIndexMap: () => void;
  onToggleOverflowAudit: () => void;
  onToggleRenderFlash: () => void;
  onExtractAsset: () => void;
  onCopyText: (label: string, text: string) => void;
  onToggleSketchMode: () => void;
  onClearSketches: () => void;
  onAddCategorizedComment: (text: string, category: CommentCategory) => void;
  onRemoveAnyComment: (vreId: string, commentId: string) => void;
  onCopyMarkdownBundle: () => void;
  pageSkeleton: PageSkeleton | null;
  layoutProposals: LayoutProposal[];
  slopIssues?: SlopIssue[];
  appliedSlopIds?: string[];
  activeProposalId: string | null;
  analyzingLayout: boolean;
  tasteProfile: AiTasteProfile;
  onChangeTaste: (next: AiTasteProfile) => void;
  onAnalyzePage: (intent?: 'analyze' | 'remove-slop' | 'relayout') => void;
  onApplySlopIssue?: (issue: SlopIssue) => void;
  onFixAllSlop?: (issues: SlopIssue[]) => void;
  onPreviewProposal: (proposal: LayoutProposal) => void;
  onResetProposalPreview: () => void;
  onApplyProposal: (proposal: LayoutProposal) => void;
  onOpenExport: () => void;
  onSwitchToLens?: () => void;
  onChangeDockSide: (side: 'left' | 'center' | 'right') => void;
  onStyleChange: (property: string, value: string) => void;
  onLoadFont: (fontFamily: string) => void;
  onTextChange: (text: string) => void;
  onAddComment: (text: string) => void;
  onRemoveComment: (commentId: string) => void;
  onStartInlineEdit: () => void;
  onSelectParent: () => void;
  onOpenMotion: () => void;
  onCopyTailwind: () => void;
  onResetSelected: () => void;
  onDeleteSelected: () => void;
  onNoteChange: (note: string) => void;
  onToggleEditEnabled: (id: string) => void;
  onRemoveEdit: (id: string) => void;
  onClearAllEdits: () => void;
  onSelectEdit: (vreId: string) => void;
}

export const InspectorDock: React.FC<InspectorDockProps> = ({
  studioMode,
  onChangeStudioMode,
  selectedNode,
  activeEdit,
  edits,
  designTokens = [],
  dockSide,
  compactMode,
  pushCanvas,
  snapToScale,
  zIndexMap,
  overflowAudit,
  renderFlash,
  sketchMode,
  runtimeErrors,
  onTogglePushCanvas,
  onToggleZIndexMap,
  onToggleOverflowAudit,
  onToggleRenderFlash,
  onExtractAsset,
  onCopyText,
  onToggleSketchMode,
  onClearSketches,
  onAddCategorizedComment,
  onRemoveAnyComment,
  onCopyMarkdownBundle,
  pageSkeleton,
  layoutProposals,
  slopIssues = [],
  appliedSlopIds = [],
  activeProposalId,
  analyzingLayout,
  tasteProfile,
  onChangeTaste,
  onAnalyzePage,
  onApplySlopIssue,
  onFixAllSlop,
  onPreviewProposal,
  onResetProposalPreview,
  onApplyProposal,
  onOpenExport,
  onSwitchToLens,
  onChangeDockSide,
  onStyleChange,
  onLoadFont,
  onTextChange,
  onAddComment,
  onRemoveComment,
  onStartInlineEdit,
  onSelectParent,
  onOpenMotion,
  onCopyTailwind,
  onResetSelected,
  onDeleteSelected,
  onNoteChange,
  onToggleEditEnabled,
  onRemoveEdit,
  onClearAllEdits,
  onSelectEdit,
}) => {
  const [tab, setTab] = useState<'selection' | 'queue'>('selection');
  const [collapsed, setCollapsed] = useState(false);
  const [showModeSwitcher, setShowModeSwitcher] = useState(false);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    frame: true,
    layout: true,
    style: true,
    effects: true,
    typography: true,
  });
  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const [linkPadding, setLinkPadding] = useState(false);
  const [linkMargin, setLinkMargin] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [desktopWide, setDesktopWide] = useState(() => window.innerWidth >= 1440);
  const panelWidth = compactMode ? 216 : desktopWide ? 288 : 268;
  const [pos, setPos] = useState(() => ({
    x:
      dockSide === 'center'
        ? Math.max(8, Math.round((window.innerWidth - panelWidth) / 2))
        : dockSide === 'right'
        ? Math.max(12, window.innerWidth - panelWidth - 12)
        : 12,
    y: 64,
  }));
  const [autoPeek, setAutoPeek] = useState(true);
  const [isScrolling, setIsScrolling] = useState(false);

  useEffect(() => {
    if (!autoPeek) {
      setIsScrolling(false);
      return;
    }
    let timer: number | null = null;
    const onScroll = () => {
      setIsScrolling(true);
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(() => setIsScrolling(false), 200);
    };
    window.addEventListener('scroll', onScroll, { passive: true, capture: true });
    return () => {
      window.removeEventListener('scroll', onScroll, true);
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [autoPeek]);

  const dragStart = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);

  useEffect(() => {
    const onResize = () => {
      const wide = window.innerWidth >= 1440;
      setDesktopWide(wide);
      const w = compactMode ? 216 : wide ? 288 : 268;
      setPos((p) => ({
        x:
          dockSide === 'center'
            ? Math.max(8, Math.round((window.innerWidth - w) / 2))
            : dockSide === 'right'
            ? Math.max(12, window.innerWidth - w - 12)
            : 12,
        y: Math.max(8, Math.min(window.innerHeight - 60, p.y)),
      }));
    };
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [compactMode, dockSide]);

  const snapDock = (side: 'left' | 'center' | 'right') => {
    onChangeDockSide(side);
    setPos({
      x:
        side === 'center'
          ? Math.max(8, Math.round((window.innerWidth - panelWidth) / 2))
          : side === 'right'
          ? Math.max(12, window.innerWidth - panelWidth - 12)
          : 12,
      y: 12,
    });
  };

  const startDrag = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    dragStart.current = { mx: e.clientX, my: e.clientY, px: pos.x, py: pos.y };

    const onMove = (ev: MouseEvent) => {
      if (!dragStart.current) return;
      const nx = Math.max(
        8,
        Math.min(window.innerWidth - 276, dragStart.current.px + (ev.clientX - dragStart.current.mx))
      );
      const ny = Math.max(
        8,
        Math.min(window.innerHeight - 60, dragStart.current.py + (ev.clientY - dragStart.current.my))
      );
      setPos({ x: nx, y: ny });
    };
    const onUp = () => {
      dragStart.current = null;
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const getVal = (prop: string, fallback = ''): string =>
    getNodeStyleVal(selectedNode, activeEdit, prop, fallback);

  const handleBoxSideChange = (
    group: 'padding' | 'margin',
    prop: string,
    val: string,
    linked: boolean
  ) => {
    if (linked) {
      for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
        onStyleChange(`${group}${side}`, val);
      }
    } else {
      onStyleChange(prop, val);
    }
  };

  const handleNumericKeyDown: NumericKeyDownHandler = (prop, currentVal, e, options) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return;
    e.preventDefault();
    const baseStep = options?.step ?? 1;
    const mult = e.shiftKey ? 10 : 1;
    const delta = (e.key === 'ArrowUp' ? 1 : -1) * baseStep * mult;
    const next = stepCssValue(currentVal, delta, options?.min ?? 0, options?.unit ?? 'px');
    if (options?.boxGroup) {
      handleBoxSideChange(options.boxGroup.group, prop, next, options.boxGroup.linked);
    } else {
      onStyleChange(prop, next);
    }
  };

  const handleEyedropper = async (prop: string) => {
    const EyeDropperCtor = (
      window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }
    ).EyeDropper;
    if (!EyeDropperCtor) return;
    try {
      const res = await new EyeDropperCtor().open();
      if (res?.sRGBHex) onStyleChange(prop, res.sRGBHex);
    } catch {
      // User cancelled eyedropper
    }
  };

  const handleVoiceNote = () => {
    const SpeechRec =
      (
        window as unknown as {
          SpeechRecognition?: new () => unknown;
          webkitSpeechRecognition?: new () => unknown;
        }
      ).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => unknown }).webkitSpeechRecognition;
    if (!SpeechRec || isListening) return;
    const rec = new SpeechRec() as {
      lang: string;
      interimResults: boolean;
      onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
      onerror: () => void;
      onend: () => void;
      start: () => void;
    };
    rec.lang = 'en-US';
    rec.interimResults = false;
    setIsListening(true);
    rec.onresult = (ev) => {
      const transcript = ev.results?.[0]?.[0]?.transcript;
      if (transcript) {
        const cur = activeEdit?.userIntentNote?.trim() ?? '';
        onNoteChange(cur ? `${cur}; ${transcript}` : transcript);
      }
    };
    rec.onerror = () => setIsListening(false);
    rec.onend = () => setIsListening(false);
    rec.start();
  };

  const activeCount = edits.filter((e) => e.enabled).length;
  const stackEdits = edits.slice().reverse();
  const contrast = selectedNode ? getContrastRatio(getVal('color'), getVal('backgroundColor')) : null;
  const hasEyeDropper = Boolean((window as unknown as { EyeDropper?: unknown }).EyeDropper);
  const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 640;

  return (
    <div
      style={
        isMobileViewport ? { left: 8, right: 8, bottom: 64 } : { left: pos.x, top: pos.y, width: panelWidth }
      }
      className={`morph-surface morph-enter fixed z-[2147483645] flex flex-col overflow-hidden rounded-[20px] border border-surface-border bg-surface/95 text-ink shadow-[0_12px_36px_rgba(0,0,0,0.2)] backdrop-blur-xl transition-opacity duration-150 ${
        isScrolling ? 'pointer-events-none opacity-25' : 'pointer-events-auto opacity-100'
      } ${isMobileViewport ? 'max-h-[40vh]' : 'max-h-[calc(100vh-88px)]'}`}
    >
      {/* Draggable Studio Header */}
      <div
        onMouseDown={startDrag}
        className="flex cursor-grab items-center justify-between border-b border-surface-border px-3 py-2.5 active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-center gap-2">
          <GripVertical className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
          <Diamond className="h-3 w-3 shrink-0 fill-indigo-500 text-indigo-500" />
          <span className="truncate text-[12px] font-semibold tracking-[-0.01em] text-ink">
            {selectedNode ? selectedNode.componentName : 'Morph'}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onSwitchToLens && (
            <button
              type="button"
              onClick={onSwitchToLens}
              title="Switch to Visual Lens & Spotlight (design.md, Grab, Audit)"
              className="inline-flex items-center gap-1 rounded-md border border-indigo-500/35 bg-indigo-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-400 whitespace-nowrap transition hover:bg-indigo-500/20"
            >
              <Sparkles className="h-2.5 w-2.5" />
              <span>Lens</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAutoPeek((p) => !p)}
            aria-label="Auto-Peek on scroll"
            title={autoPeek ? 'Auto-Peek ON (dims dock while scrolling)' : 'Auto-Peek OFF'}
            className={`hidden rounded-md p-1 transition hover:bg-surface-hover hover:text-ink sm:inline-flex ${
              autoPeek ? 'text-indigo-400' : 'text-ink-subtle'
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onTogglePushCanvas}
            aria-label="Push Canvas"
            title="Push Canvas (compresses page width so panel never overlaps content)"
            className={`hidden rounded-md p-1 transition hover:bg-surface-hover hover:text-ink sm:inline-flex ${
              pushCanvas ? 'bg-surface-input text-figma-green' : 'text-ink-subtle'
            }`}
          >
            <Columns2 className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => snapDock(dockSide === 'right' ? 'left' : 'right')}
            aria-label={dockSide === 'right' ? 'Dock Inspector Left' : 'Dock Inspector Right'}
            title={dockSide === 'right' ? 'Move Inspector to Left Edge' : 'Move Inspector to Right Edge'}
            className="rounded-md p-1 text-ink-subtle transition hover:bg-surface-hover hover:text-ink"
          >
            {dockSide === 'right' ? <PanelLeft className="h-3.5 w-3.5" /> : <PanelRight className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand panel' : 'Collapse panel'}
            title={collapsed ? 'Expand panel' : 'Collapse panel'}
            className="rounded-md p-1 text-ink-subtle transition hover:bg-surface-hover hover:text-ink"
          >
            {collapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {!collapsed && (
        <>
          {(showModeSwitcher || studioMode !== 'design') && (
            <div className="flex items-center justify-center border-b border-surface-border px-2 py-1">
              <ModeSwitcher
                mode={studioMode}
                onChangeMode={(m) => {
                  onChangeStudioMode(m);
                  setShowModeSwitcher(false);
                }}
                compact
              />
            </div>
          )}

          {studioMode === 'dev' ? (
            <div className="flex-1 overflow-y-auto">
              <DevPanel
                selectedNode={selectedNode}
                snapToScale={snapToScale}
                zIndexMap={zIndexMap}
                overflowAudit={overflowAudit}
                renderFlash={renderFlash}
                onToggleZIndexMap={onToggleZIndexMap}
                onToggleOverflowAudit={onToggleOverflowAudit}
                onToggleRenderFlash={onToggleRenderFlash}
                onExtractAsset={onExtractAsset}
                onCopyText={onCopyText}
              />
            </div>
          ) : studioMode === 'annotate' ? (
            <div className="flex-1 overflow-y-auto">
              <AnnotatePanel
                selectedNode={selectedNode}
                edits={edits}
                sketchMode={sketchMode}
                runtimeErrors={runtimeErrors}
                onToggleSketchMode={onToggleSketchMode}
                onClearSketches={onClearSketches}
                onAddComment={onAddCategorizedComment}
                onRemoveComment={onRemoveAnyComment}
                onSelectEdit={onSelectEdit}
                onCopyMarkdownBundle={onCopyMarkdownBundle}
              />
            </div>
          ) : studioMode === 'motion' ? (
            <div className="flex-1 overflow-y-auto">
              <MotionPanel
                selectedNode={selectedNode}
                motionSpec={activeEdit?.motionSpec ?? null}
                onOpenTimeline={onOpenMotion}
              />
            </div>
          ) : studioMode === 'ai' ? (
            <div className="flex-1 overflow-y-auto">
              <AiLayoutPanel
                skeleton={pageSkeleton}
                proposals={layoutProposals}
                slopIssues={slopIssues}
                appliedSlopIds={appliedSlopIds}
                activeProposalId={activeProposalId}
                analyzing={analyzingLayout}
                tasteProfile={tasteProfile}
                onChangeTaste={onChangeTaste}
                onAnalyzePage={onAnalyzePage}
                onApplySlopIssue={onApplySlopIssue}
                onFixAllSlop={onFixAllSlop}
                onPreviewProposal={onPreviewProposal}
                onResetPreview={onResetProposalPreview}
                onApplyProposal={onApplyProposal}
                onOpenExport={onOpenExport}
              />
            </div>
          ) : (
            <>
              {/* Source Path Subheader + Quick Action Strip */}
              {selectedNode && (
                <div className="border-b border-surface-border bg-surface-elevated/60 px-3 py-2">
                  <p
                    className="truncate font-mono text-[10px] text-ink-muted"
                    title={
                      selectedNode.sourceLocation
                        ? `${selectedNode.sourceLocation.fileName}:${selectedNode.sourceLocation.lineNumber}`
                        : selectedNode.fallbackSelector
                    }
                  >
                    {selectedNode.sourceLocation
                      ? `${selectedNode.sourceLocation.fileName.split('/').slice(-2).join('/')}:${selectedNode.sourceLocation.lineNumber}`
                      : selectedNode.fallbackSelector}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1">
                    {selectedNode.hierarchy.length > 1 && (
                      <button
                        type="button"
                        onClick={onSelectParent}
                        title="Select Parent Component"
                        className="flex items-center gap-1 rounded-md bg-surface-input px-2 py-1 text-[10px] font-medium text-ink-muted whitespace-nowrap hover:bg-surface-hover hover:text-ink"
                      >
                        <ArrowUpCircle className="h-3 w-3" />
                        <span>Parent</span>
                      </button>
                    )}
                    {selectedNode.textContent !== null && (
                      <button
                        type="button"
                        onClick={onStartInlineEdit}
                        title="Edit Text Inline (T)"
                        className="flex items-center gap-1 rounded-md bg-surface-input px-2 py-1 text-[10px] font-medium text-ink-muted whitespace-nowrap hover:bg-surface-hover hover:text-ink"
                      >
                        <Type className="h-3 w-3" />
                        <span>Edit Text</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={onOpenMotion}
                      title="Animation Layer (M)"
                      className="flex items-center gap-1 rounded-md bg-surface-input px-2 py-1 text-[10px] font-medium text-ink-muted whitespace-nowrap hover:bg-surface-hover hover:text-ink"
                    >
                      <Sparkles className="h-3 w-3" />
                      <span>Motion</span>
                    </button>
                    <div className="ml-auto flex items-center gap-0.5">
                      {activeEdit && (
                        <button
                          type="button"
                          onClick={onResetSelected}
                          aria-label="Reset element overrides"
                          title="Reset this element's overrides"
                          className="rounded-md p-1 text-ink-muted transition hover:bg-surface-hover hover:text-ink"
                        >
                          <RotateCcw className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={onDeleteSelected}
                        aria-label="Hide element"
                        title="Hide element (Del)"
                        className="rounded-md p-1 text-figma-red transition hover:bg-figma-red/15"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {/* Minimal Selection / Edits Switcher */}
              <div className="flex items-center gap-1 border-b border-surface-border bg-surface-elevated/40 p-1.5">
                <div className="grid flex-1 grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setTab('selection')}
                    className={`flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-medium transition ${
                      tab === 'selection' ? 'bg-indigo-600 text-white shadow-sm' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Sliders className="h-3 w-3" />
                    Selection
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('queue')}
                    className={`flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-medium whitespace-nowrap transition ${
                      tab === 'queue' ? 'bg-indigo-600 text-white shadow-sm' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <span>{activeCount > 0 ? `Edits (${activeCount})` : 'Edits'}</span>
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setShowModeSwitcher((s) => !s)}
                  title="Switch Studio tool mode (Dev, Annotate, Motion, AI)"
                  aria-label="Toggle Studio modes"
                  className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md border transition ${
                    showModeSwitcher
                      ? 'border-indigo-500/45 bg-indigo-500/15 text-indigo-400'
                      : 'border-transparent text-ink-subtle hover:bg-surface-hover hover:text-ink'
                  }`}
                >
                  <Layers className="h-3 w-3" />
                </button>
              </div>

              {/* Inspector Body */}
              <div className="flex-1 divide-y divide-surface-border overflow-y-auto">
                {tab === 'queue' ? (
                  <EditsQueueSection
                    stackEdits={stackEdits}
                    onToggleEditEnabled={onToggleEditEnabled}
                    onSelectEdit={onSelectEdit}
                    onRemoveEdit={onRemoveEdit}
                    onClearAllEdits={onClearAllEdits}
                  />
                ) : !selectedNode ? (
                  <div className="space-y-3 px-3.5 py-6">
                    <div className="space-y-1 text-center">
                      <div className="mx-auto flex h-9 w-9 items-center justify-center rounded-xl border border-surface-border bg-surface-elevated text-figma-blue">
                        <Diamond className="h-4 w-4 fill-current" />
                      </div>
                      <p className="pt-1 text-[12px] font-semibold text-ink">Select any element on canvas</p>
                      <p className="text-[11px] text-ink-muted">
                        Hover to inspect React hierarchy, click to edit styles, or double-click text.
                      </p>
                    </div>

                    <div className="space-y-1.5 border-t border-surface-border pt-3 text-[11px] text-ink-muted">
                      <div className="flex items-center justify-between">
                        <span>Inline text edit</span>
                        <kbd className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-ink">T</kbd>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Layout outlines</span>
                        <kbd className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-ink">G</kbd>
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Command palette</span>
                        <kbd className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-ink">⌘K</kbd>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => onChangeStudioMode('dev')}
                        className="rounded-lg border border-surface-border bg-surface-elevated px-2.5 py-1.5 text-[11px] font-medium text-ink transition hover:bg-surface-hover"
                      >
                        Dev Inspector
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onChangeStudioMode('ai');
                          onAnalyzePage('remove-slop');
                        }}
                        className="rounded-lg border border-surface-border bg-surface-elevated px-2.5 py-1.5 text-[11px] font-medium text-ink transition hover:bg-surface-hover"
                      >
                        AI Taste Audit
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    {activeEdit && activeEdit.styleDeltas.length > 0 && (
                      <div className="flex items-center justify-between gap-2 bg-figma-blue/5 px-3 py-1.5">
                        <span className="truncate font-mono text-[10px] text-figma-blue">
                          {activeEdit.styleDeltas.map((d) => d.tailwindSuggestion).join(' ')}
                        </span>
                        <button
                          type="button"
                          onClick={onCopyTailwind}
                          title="Copy Tailwind delta classes"
                          className="shrink-0 rounded p-1 text-figma-blue hover:bg-figma-blue/15"
                        >
                          <Copy className="h-3 w-3" />
                        </button>
                      </div>
                    )}

                    {selectedNode.textContent !== null && (
                      <div className="space-y-1.5 p-3">
                        <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                          <Type className="h-3 w-3 text-ink-subtle" />
                          <span>Text Content</span>
                        </div>
                        <input
                          type="text"
                          value={activeEdit?.textDelta?.after ?? selectedNode.textContent}
                          onChange={(e) => onTextChange(e.target.value)}
                          className="w-full rounded-md bg-surface-input px-2 py-1 text-[11px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                        />
                      </div>
                    )}

                    <FrameSection
                      selectedNode={selectedNode}
                      getVal={getVal}
                      onStyleChange={onStyleChange}
                      onNumericKeyDown={handleNumericKeyDown}
                    />

                    <FillStrokeSection
                      designTokens={designTokens}
                      contrast={contrast}
                      hasEyeDropper={hasEyeDropper}
                      getVal={getVal}
                      onStyleChange={onStyleChange}
                      onEyedropper={handleEyedropper}
                      onNumericKeyDown={handleNumericKeyDown}
                    />

                    {!compactMode && (
                      <EffectsSection
                        open={Boolean(openSections.effects)}
                        onToggle={() => toggleSection('effects')}
                        getVal={getVal}
                        onStyleChange={onStyleChange}
                      />
                    )}

                    <TypographySection
                      open={Boolean(openSections.typography)}
                      compactMode={compactMode}
                      onToggle={() => toggleSection('typography')}
                      getVal={getVal}
                      onStyleChange={onStyleChange}
                      onLoadFont={onLoadFont}
                      onNumericKeyDown={handleNumericKeyDown}
                    />

                    <AutoLayoutSection
                      open={Boolean(openSections.layout)}
                      linkPadding={linkPadding}
                      linkMargin={linkMargin}
                      onToggle={() => toggleSection('layout')}
                      onToggleLinkPadding={() => setLinkPadding((l) => !l)}
                      onToggleLinkMargin={() => setLinkMargin((l) => !l)}
                      getVal={getVal}
                      onStyleChange={onStyleChange}
                      onBoxSideChange={handleBoxSideChange}
                      onNumericKeyDown={handleNumericKeyDown}
                    />

                    <NodeDetailsFooter
                      selectedNode={selectedNode}
                      activeEdit={activeEdit}
                      compactMode={compactMode}
                      isListening={isListening}
                      onVoiceNote={handleVoiceNote}
                      onCopyTailwind={onCopyTailwind}
                      onNoteChange={onNoteChange}
                      onAddComment={onAddComment}
                      onRemoveComment={onRemoveComment}
                    />
                  </>
                )}
              </div>

              {!compactMode && (
                <div className="flex items-center justify-between border-t border-surface-border bg-surface-elevated/60 px-3 py-1.5 text-[10px] text-ink-subtle">
                  <span>Double-click text to edit</span>
                  <span>↑↓ 1px · Del hide</span>
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
};
