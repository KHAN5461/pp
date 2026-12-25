import React, { useEffect, useState } from 'react';
import {
  ArrowUpCircle,
  ChevronDown,
  ChevronUp,
  Code2,
  Copy,
  Diamond,
  EyeOff,
  LayoutPanelLeft,
  MousePointerClick,
  Paintbrush,
  PictureInPicture2,
  RotateCcw,
  ShieldAlert,
  Sliders,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { MorphEmptyState } from './ui/MorphEmptyState';
import { MorphWindowFrame } from './ui/MorphWindowFrame';
import type { FloatingBounds, MorphPanelWindowMode } from '../../utils/settingsStore';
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
import {
  hasActiveBoxEffect,
  isFlexOrGridContainer,
  shouldShowTypography,
} from '../../utils/shellState';
import { DevPanel } from './panels/DevPanel';
import { AnnotatePanel } from './panels/AnnotatePanel';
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
  runtimeErrors: RuntimeErrorEntry[];
  panelWindowMode?: MorphPanelWindowMode;
  floatingBounds?: FloatingBounds;
  onToggleWindowMode?: () => void;
  onSaveFloatingBounds?: (bounds: FloatingBounds) => void;
  onTogglePushCanvas: () => void;
  partnerOpen?: boolean;
  onTogglePartner?: () => void;
  onToggleZIndexMap: () => void;
  onToggleOverflowAudit: () => void;
  onToggleRenderFlash: () => void;
  onExtractAsset: () => void;
  onCopyText: (label: string, text: string) => void;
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
  onCopyTailwind: () => void;
  onResetSelected: () => void;
  onDeleteSelected: () => void;
  onNoteChange: (note: string) => void;
  onToggleEditEnabled: (id: string) => void;
  onRemoveEdit: (id: string) => void;
  onClearAllEdits: () => void;
  onSelectEdit: (vreId: string) => void;
  onClose?: () => void;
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
  pushCanvas: _pushCanvas,
  snapToScale,
  zIndexMap,
  overflowAudit,
  renderFlash,
  runtimeErrors,
  panelWindowMode = 'side',
  floatingBounds,
  onToggleWindowMode,
  onSaveFloatingBounds,
  onTogglePushCanvas: _onTogglePushCanvas,
  partnerOpen = false,
  onTogglePartner,
  onToggleZIndexMap,
  onToggleOverflowAudit,
  onToggleRenderFlash,
  onExtractAsset,
  onCopyText,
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
  onSwitchToLens: _onSwitchToLens,
  onChangeDockSide: _onChangeDockSide,
  onStyleChange,
  onLoadFont,
  onTextChange,
  onAddComment,
  onRemoveComment,
  onStartInlineEdit,
  onSelectParent,
  onCopyTailwind,
  onResetSelected,
  onDeleteSelected,
  onNoteChange,
  onToggleEditEnabled,
  onRemoveEdit,
  onClearAllEdits,
  onSelectEdit,
  onClose,
}) => {
  const [tab, setTab] = useState<'selection' | 'queue'>('selection');
  const [collapsed, setCollapsed] = useState(false);
  const [effectsUserOpen, setEffectsUserOpen] = useState<boolean | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    frame: true,
    layout: false,
    style: true,
    typography: true,
  });
  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const [linkPadding, setLinkPadding] = useState(false);
  const [linkMargin, setLinkMargin] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const panelWidth = compactMode ? 264 : 380;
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

  useEffect(() => {
    setEffectsUserOpen(null);
    if (selectedNode) {
      setOpenSections((prev) => ({
        ...prev,
        layout: isFlexOrGridContainer(selectedNode),
      }));
    }
  }, [selectedNode?.vreId]);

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

  const showTypography = shouldShowTypography(selectedNode);
  const isContainerFlexGrid = isFlexOrGridContainer(selectedNode);
  const hasEffect = selectedNode
    ? hasActiveBoxEffect(getVal('boxShadow'), getVal('opacity'))
    : false;
  const effectsOpen = effectsUserOpen ?? hasEffect;

  const isDockedLeft = dockSide === 'left';
  const effectiveWindowMode: MorphPanelWindowMode = isMobileViewport ? 'side' : panelWindowMode;

  const sideStyle: React.CSSProperties = isMobileViewport
    ? { left: 8, right: 8, bottom: 72 }
    : {
        top: 64,
        bottom: collapsed ? undefined : 68,
        width: Math.min(panelWidth, window.innerWidth - 24),
        ...(isDockedLeft ? { left: 16 } : { right: 16 }),
      };

  return (
    <MorphWindowFrame
      mode={effectiveWindowMode}
      collapsed={collapsed}
      ariaLabel="Morph Inspector Drawer"
      floatingBounds={floatingBounds}
      onBoundsChange={(next) => onSaveFloatingBounds?.(next)}
      defaultWidth={Math.min(panelWidth, typeof window !== 'undefined' ? window.innerWidth - 24 : 380)}
      sideStyle={sideStyle}
      sideClassName={`morph-surface morph-enter fixed z-[2147483645] flex flex-col overflow-hidden rounded-[24px] bg-surface-sc/96 text-ink ring-1 ring-outline-variant/75 backdrop-blur-xl transition-opacity duration-150 ${
        isScrolling ? 'pointer-events-none opacity-25' : 'pointer-events-auto opacity-100'
      } ${isMobileViewport ? 'max-h-[48vh]' : ''}`}
      floatingClassName={`morph-surface morph-enter flex flex-col overflow-hidden rounded-[22px] bg-surface-sc/96 text-ink shadow-2xl ring-1 ring-outline-variant/85 backdrop-blur-xl transition-opacity duration-150 ${
        isScrolling ? 'pointer-events-none opacity-25' : 'pointer-events-auto opacity-100'
      }`}
    >
      {({ dragHandleProps }) => (
        <>
      {/* Unified Inspector Header */}
      <div
        {...dragHandleProps}
        className={`flex items-center justify-between gap-2 border-b border-outline-variant/60 px-3.5 py-2.5 ${
          effectiveWindowMode === 'floating' ? 'cursor-grab select-none active:cursor-grabbing' : ''
        }`}
      >
        <div className="flex min-w-0 items-center gap-2">
          <Diamond className="h-3 w-3 shrink-0 fill-primary text-primary" />
          <span className="truncate text-[12.5px] font-semibold tracking-[-0.01em] text-ink">
            {selectedNode ? selectedNode.componentName : 'Inspector'}
          </span>
          {isContainerFlexGrid && (
            <span className="shrink-0 rounded-full bg-primary-container px-1.5 py-0.5 font-mono text-[9px] font-semibold text-on-primary-container">
              {getVal('display').includes('grid') ? 'grid' : 'flex'}
            </span>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-0.5">
          {onTogglePartner && (
            <button
              type="button"
              onClick={onTogglePartner}
              aria-label="Toggle Morph design partner"
              aria-pressed={partnerOpen}
              title="Ask Morph (/)"
              className={`inline-flex h-6 w-8 shrink-0 items-center justify-center gap-1 rounded-full transition-all ${
                partnerOpen
                  ? 'bg-primary text-white ring-2 ring-primary/30'
                  : 'bg-ink text-surface hover:opacity-90'
              }`}
            >
              <span className="h-1 w-1 rounded-full bg-current" />
              <span className="h-1 w-1 rounded-full bg-current" />
            </button>
          )}
          {onToggleWindowMode && !isMobileViewport && (
            <button
              type="button"
              onClick={onToggleWindowMode}
              aria-label={effectiveWindowMode === 'floating' ? 'Dock to side window' : 'Float window'}
              title={effectiveWindowMode === 'floating' ? 'Dock to side panel' : 'Detach into floating window'}
              className={`hidden h-7 w-7 items-center justify-center rounded-full transition hover:bg-surface-sc-high hover:text-ink sm:inline-flex ${
                effectiveWindowMode === 'floating' ? 'text-primary' : 'text-ink-subtle'
              }`}
            >
              {effectiveWindowMode === 'floating' ? (
                <LayoutPanelLeft className="h-3.5 w-3.5" />
              ) : (
                <PictureInPicture2 className="h-3.5 w-3.5" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => setAutoPeek((p) => !p)}
            aria-label="Auto-Peek on scroll"
            title={autoPeek ? 'Auto-Peek ON (dims drawer while scrolling)' : 'Auto-Peek OFF'}
            className={`hidden h-7 w-7 items-center justify-center rounded-full transition hover:bg-surface-sc-high hover:text-ink sm:inline-flex ${
              autoPeek ? 'text-primary' : 'text-ink-subtle'
            }`}
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand drawer' : 'Collapse drawer'}
            title={collapsed ? 'Expand drawer' : 'Collapse drawer'}
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink-subtle transition hover:bg-surface-sc-high hover:text-ink"
          >
            {collapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="Close Inspector"
              title="Close Inspector (Esc)"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ink-subtle transition hover:bg-surface-sc-high hover:text-ink"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {!collapsed && (
        <>
          {/* Inline Design | Dev Segmented Control */}
          <div className="border-b border-outline-variant/60 px-3 py-2">
            <div
              role="tablist"
              aria-label="Inspector mode"
              className="grid w-full grid-cols-2 gap-0.5 rounded-full bg-surface-sc-low p-0.5 ring-1 ring-outline-variant/50"
            >
              {(
                [
                  { id: 'design', label: 'Design', Icon: Paintbrush },
                  { id: 'dev', label: 'Dev', Icon: Code2 },
                ] as const
              ).map(({ id, label, Icon }) => {
                const active =
                  studioMode === id ||
                  (id === 'design' && studioMode !== 'dev');
                return (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => onChangeStudioMode(id)}
                    className={`flex items-center justify-center gap-1.5 rounded-full px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                      active
                        ? 'bg-ink text-surface-sc-lowest shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </div>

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
                runtimeErrors={runtimeErrors}
                onAddComment={onAddCategorizedComment}
                onRemoveComment={onRemoveAnyComment}
                onSelectEdit={onSelectEdit}
                onCopyMarkdownBundle={onCopyMarkdownBundle}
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
              <div className="flex items-center gap-1 border-b border-outline-variant/60 bg-surface-sc-low/50 px-3 py-1.5">
                <div className="grid flex-1 grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() => setTab('selection')}
                    className={`flex items-center justify-center gap-1 rounded-full py-1 text-[11px] font-medium transition ${
                      tab === 'selection'
                        ? 'bg-primary text-white shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Sliders className="h-3 w-3" />
                    Selection
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('queue')}
                    className={`flex items-center justify-center gap-1 rounded-full py-1 text-[11px] font-medium whitespace-nowrap transition ${
                      tab === 'queue'
                        ? 'bg-primary text-white shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <span>{activeCount > 0 ? `Edits (${activeCount})` : 'Edits'}</span>
                  </button>
                </div>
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
                  <div className="space-y-3 p-3">
                    <MorphEmptyState
                      icon={MousePointerClick}
                      tone="primary"
                      title="Select any element on canvas"
                      description="Hover to inspect React hierarchy, click to edit styles, or double-click text."
                    >
                      <div className="mt-1 grid w-full grid-cols-1 gap-1.5 border-t border-outline-variant/50 pt-3 text-[11px] text-ink-muted">
                        <div className="flex items-center justify-between">
                          <span>Inline text edit</span>
                          <kbd className="rounded-md bg-surface-sc-high px-1.5 py-0.5 font-mono text-[10px] text-ink">T</kbd>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Layout outlines</span>
                          <kbd className="rounded-md bg-surface-sc-high px-1.5 py-0.5 font-mono text-[10px] text-ink">G</kbd>
                        </div>
                        <div className="flex items-center justify-between">
                          <span>Command palette</span>
                          <kbd className="rounded-md bg-surface-sc-high px-1.5 py-0.5 font-mono text-[10px] text-ink">⌘K</kbd>
                        </div>
                      </div>
                    </MorphEmptyState>

                    <div className="grid grid-cols-2 gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeStudioMode('dev')}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full bg-surface-sc-high px-2.5 py-1.5 text-[11px] font-medium text-ink transition-colors hover:bg-surface-sc-highest"
                      >
                        <Code2 className="h-3.5 w-3.5 text-primary" />
                        <span>Dev Mode</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          onChangeStudioMode('ai');
                          onAnalyzePage('remove-slop');
                        }}
                        className="inline-flex items-center justify-center gap-1.5 rounded-full bg-surface-sc-high px-2.5 py-1.5 text-[11px] font-medium text-ink transition-colors hover:bg-surface-sc-highest"
                      >
                        <ShieldAlert className="h-3.5 w-3.5 text-amber-400" />
                        <span>Taste Audit</span>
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
                        open={effectsOpen}
                        hasEffect={hasEffect}
                        onToggle={() => setEffectsUserOpen((prev) => !(prev ?? hasEffect))}
                        getVal={getVal}
                        onStyleChange={onStyleChange}
                      />
                    )}

                    {showTypography && (
                      <TypographySection
                        open={Boolean(openSections.typography)}
                        compactMode={compactMode}
                        onToggle={() => toggleSection('typography')}
                        getVal={getVal}
                        onStyleChange={onStyleChange}
                        onLoadFont={onLoadFont}
                        onNumericKeyDown={handleNumericKeyDown}
                      />
                    )}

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
        </>
      )}
    </MorphWindowFrame>
  );
};
