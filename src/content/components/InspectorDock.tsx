import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  Code2,
  Diamond,
  EyeOff,
  History,
  LayoutPanelLeft,
  MousePointerClick,
  Paintbrush,
  PictureInPicture2,
  RotateCcw,
  Trash2,
  Type,
  X,
} from 'lucide-react';
import { MorphEmptyState } from './ui/MorphEmptyState';
import { MorphWindowFrame } from './ui/MorphWindowFrame';
import type { FloatingBounds, MorphPanelWindowMode } from '../../utils/settingsStore';
import { buildIdeOpenUrl, formatIdeLabel, type IdeProtocol } from '../../utils/ideLinks';
import type {
  CommentCategory,
  DesignToken,
  EditSession,
  FiberNodeInfo,
  RuntimeErrorEntry,
  StudioMode,
} from '../../types/editor';
import { getContrastRatio } from '../../utils/contrast';
import {
  hasActiveBoxEffect,
  isFlexOrGridContainer,
  shouldShowTypography,
} from '../../utils/shellState';
import { DevPanel } from './panels/DevPanel';
import { AnnotatePanel } from './panels/AnnotatePanel';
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

type InspectorTab = 'design' | 'changes';

interface InspectorDockProps {
  studioMode: StudioMode;
  onChangeStudioMode: (mode: StudioMode) => void;
  selectedNode: FiberNodeInfo | null;
  activeEdit: EditSession | null;
  edits: EditSession[];
  designTokens?: DesignToken[];
  dockSide: 'left' | 'center' | 'right';
  compactMode: boolean;
  snapToScale: boolean;
  zIndexMap: boolean;
  overflowAudit: boolean;
  renderFlash: boolean;
  runtimeErrors: RuntimeErrorEntry[];
  panelWindowMode?: MorphPanelWindowMode;
  activeTool?: 'select' | 'move' | 'text' | 'comment';
  floatingBounds?: FloatingBounds;
  ideProtocol?: IdeProtocol;
  repoPath?: string;
  onToggleWindowMode?: () => void;
  onRequestFloat?: () => void;
  onSaveFloatingBounds?: (bounds: FloatingBounds) => void;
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
  onStyleChange: (property: string, value: string) => void;
  onResetProperty?: (property: string) => void;
  onLoadFont: (fontFamily: string) => void;
  onTextChange: (text: string) => void;
  onAddComment: (text: string) => void;
  onRemoveComment: (commentId: string) => void;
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
  snapToScale,
  zIndexMap,
  overflowAudit,
  renderFlash,
  runtimeErrors,
  panelWindowMode = 'side',
  activeTool = 'select',
  floatingBounds,
  ideProtocol = 'cursor',
  repoPath = '',
  onToggleWindowMode,
  onRequestFloat,
  onSaveFloatingBounds,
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
  onStyleChange,
  onResetProperty,
  onLoadFont,
  onTextChange,
  onAddComment,
  onRemoveComment,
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
  const [tab, setTab] = useState<InspectorTab>(() =>
    studioMode === 'annotate' ? 'changes' : 'design'
  );
  const [codeOpen, setCodeOpen] = useState(() => studioMode === 'dev');
  const [collapsed, setCollapsed] = useState(false);
  const [effectsUserOpen, setEffectsUserOpen] = useState<boolean | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    layout: false,
    typography: true,
  });
  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const [linkPadding, setLinkPadding] = useState(false);
  const [linkMargin, setLinkMargin] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const panelWidth = compactMode ? 280 : 380;
  const [autoPeek, setAutoPeek] = useState(true);
  const [isScrolling, setIsScrolling] = useState(false);

  // Respect external studioMode changes (e.g. shortcuts / mini toolbar)
  useEffect(() => {
    if (studioMode === 'annotate') {
      setTab('changes');
    } else if (studioMode === 'dev') {
      setTab('design');
      setCodeOpen(true);
    } else if (studioMode === 'design') {
      setTab('design');
    }
  }, [studioMode]);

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

  const activeEditsCount = edits.filter((e) => e.enabled).length;
  const totalCommentsCount = edits.reduce((acc, ed) => acc + (ed.comments?.length ?? 0), 0);
  const changesBadge = activeEditsCount + totalCommentsCount;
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

  const sourceFile = selectedNode?.sourceLocation?.fileName ?? null;
  const sourceLine = selectedNode?.sourceLocation?.lineNumber ?? null;
  const sourceShort = selectedNode
    ? sourceFile
      ? `${sourceFile.split(/[\\/]/).pop()}${sourceLine ? `:${sourceLine}` : ''}`
      : selectedNode.fallbackSelector
    : null;
  const ideUrl = sourceFile ? buildIdeOpenUrl(sourceFile, sourceLine, ideProtocol, repoPath) : null;
  const ideName = formatIdeLabel(ideProtocol);
  const modifiedProps = new Set<string>(
    activeEdit
      ? [
          ...Object.keys(activeEdit.overrides || {}).filter((k) => activeEdit.overrides[k] !== ''),
          ...(activeEdit.styleDeltas || []).map((d) => d.property),
        ]
      : []
  );

  const selectTab = (next: InspectorTab) => {
    setTab(next);
    onChangeStudioMode(next === 'changes' ? 'annotate' : 'design');
  };

  return (
    <MorphWindowFrame
      mode={effectiveWindowMode}
      activeTool={activeTool}
      collapsed={collapsed}
      ariaLabel="Morph Inspector Drawer"
      floatingBounds={floatingBounds}
      onRequestFloat={!isMobileViewport ? onRequestFloat : undefined}
      onBoundsChange={(next) => onSaveFloatingBounds?.(next)}
      defaultWidth={Math.min(panelWidth, typeof window !== 'undefined' ? window.innerWidth - 24 : 380)}
      sideStyle={sideStyle}
      sideClassName={`morph-surface morph-glass morph-enter fixed flex flex-col overflow-hidden rounded-[24px] text-ink transition-opacity duration-150 ${
        isScrolling ? 'pointer-events-none opacity-25' : 'pointer-events-auto opacity-100'
      } ${isMobileViewport ? 'max-h-[48vh]' : ''}`}
      floatingClassName={`morph-surface morph-glass morph-enter flex flex-col overflow-hidden rounded-[22px] text-ink transition-opacity duration-150 ${
        isScrolling ? 'pointer-events-none opacity-25' : 'pointer-events-auto opacity-100'
      }`}
    >
      {({ dragHandleProps }) => (
        <>
          {/* Single Calm Header Row: Component / Tabs Actions */}
          <div
            {...dragHandleProps}
            className={`flex items-center justify-between gap-2 px-4 py-3 ${
              effectiveWindowMode === 'floating' ? 'cursor-grab select-none active:cursor-grabbing' : ''
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <Diamond className="h-4 w-4 shrink-0 fill-primary text-primary" strokeWidth={1.75} />
              <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-ink">
                {selectedNode ? selectedNode.componentName : 'Inspector'}
              </span>
              {isContainerFlexGrid && (
                <span className="morph-pill-active shrink-0 rounded-full px-2 py-0.5 font-mono text-[11px] font-medium">
                  {getVal('display').includes('grid') ? 'grid' : 'flex'}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {onTogglePartner && (
                <button
                  type="button"
                  onClick={onTogglePartner}
                  aria-label="Toggle Morph design partner"
                  aria-pressed={partnerOpen}
                  title="Ask Morph (/)"
                  className={`morph-press inline-flex h-7 w-8 shrink-0 items-center justify-center gap-1 rounded-full ${
                    partnerOpen
                      ? 'morph-pill-active'
                      : 'bg-surface-sc-high text-ink hover:bg-surface-sc-highest'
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
                  className={`morph-press hidden h-7 w-7 items-center justify-center rounded-full hover:bg-surface-sc-high hover:text-ink sm:inline-flex ${
                    effectiveWindowMode === 'floating' ? 'morph-pill-active' : 'text-ink-muted'
                  }`}
                >
                  {effectiveWindowMode === 'floating' ? (
                    <LayoutPanelLeft className="h-4 w-4" strokeWidth={1.75} />
                  ) : (
                    <PictureInPicture2 className="h-4 w-4" strokeWidth={1.75} />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setAutoPeek((p) => !p)}
                aria-label="Auto-Peek on scroll"
                title={autoPeek ? 'Auto-Peek ON (dims drawer while scrolling)' : 'Auto-Peek OFF'}
                className={`morph-press hidden h-7 w-7 items-center justify-center rounded-full hover:bg-surface-sc-high hover:text-ink sm:inline-flex ${
                  autoPeek ? 'text-primary' : 'text-ink-muted'
                }`}
              >
                <EyeOff className="h-4 w-4" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                onClick={() => setCollapsed((c) => !c)}
                aria-label={collapsed ? 'Expand drawer' : 'Collapse drawer'}
                title={collapsed ? 'Expand drawer' : 'Collapse drawer'}
                className="morph-press flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-surface-sc-high hover:text-ink"
              >
                <ChevronDown
                  className={`h-4 w-4 transition-transform duration-200 morph-ease ${
                    collapsed ? '' : 'rotate-180'
                  }`}
                  strokeWidth={1.75}
                />
              </button>
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Inspector"
                  title="Close Inspector (Esc)"
                  className="morph-press flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-surface-sc-high hover:text-ink"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>

          {!collapsed && (
            <>
              {/* 2-Tab Header Row: Design | Changes (N) */}
              <div className="px-3 pb-2.5">
                <div
                  role="tablist"
                  aria-label="Inspector views"
                  className="grid w-full grid-cols-2 gap-1 rounded-full bg-surface-sc-low p-1"
                >
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'design'}
                    onClick={() => selectTab('design')}
                    className={`morph-press flex h-8 items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-medium whitespace-nowrap ${
                      tab === 'design'
                        ? 'morph-pill-active font-semibold'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Paintbrush className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>Design</span>
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'changes'}
                    onClick={() => selectTab('changes')}
                    className={`morph-press flex h-8 items-center justify-center gap-1.5 rounded-full px-3 text-[12px] font-medium whitespace-nowrap ${
                      tab === 'changes'
                        ? 'morph-pill-active font-semibold'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <History className="h-4 w-4 shrink-0" strokeWidth={1.75} />
                    <span>{changesBadge > 0 ? `Changes (${changesBadge})` : 'Changes'}</span>
                  </button>
                </div>
              </div>

              {tab === 'changes' ? (
                <div className="flex-1 space-y-2.5 overflow-y-auto px-3 pb-3">
                  <EditsQueueSection
                    stackEdits={stackEdits}
                    onToggleEditEnabled={onToggleEditEnabled}
                    onSelectEdit={onSelectEdit}
                    onRemoveEdit={onRemoveEdit}
                    onClearAllEdits={onClearAllEdits}
                  />
                  <div className="morph-card-tonal overflow-hidden">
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
                </div>
              ) : (
                <>
                  {/* Slim Single-Row Subheader: file:line · Reset · Hide */}
                  {selectedNode && (
                    <div className="mx-3 mb-2 flex items-center justify-between gap-2 rounded-full bg-surface-sc-low px-3 py-1.5">
                      {ideUrl && sourceFile ? (
                        <a
                          href={ideUrl}
                          title={`Open in ${ideName} (${sourceFile}${sourceLine ? `:${sourceLine}` : ''})`}
                          className="min-w-0 truncate font-mono text-[11px] font-medium text-primary transition-colors hover:text-primary-hover hover:underline"
                        >
                          {sourceShort}
                        </a>
                      ) : (
                        <p
                          className="min-w-0 truncate font-mono text-[11px] text-ink-muted"
                          title={selectedNode.fallbackSelector}
                        >
                          {sourceShort}
                        </p>
                      )}
                      <div className="flex shrink-0 items-center gap-1">
                        {activeEdit && (
                          <button
                            type="button"
                            onClick={onResetSelected}
                            aria-label="Reset element overrides"
                            title="Reset overrides"
                            className="morph-press inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-medium text-ink-muted hover:bg-surface-sc-high hover:text-ink"
                          >
                            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                            <span>Reset</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={onDeleteSelected}
                          aria-label="Hide element"
                          title="Hide element (Del)"
                          className="morph-press inline-flex h-6 items-center gap-1 rounded-full px-2 text-[11px] font-medium text-figma-red hover:bg-surface-sc-high"
                        >
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                          <span>Hide</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Design Inspector Body — Tonal Card Ladder */}
                  <div className="flex-1 space-y-2.5 overflow-y-auto px-3 pb-3">
                    {!selectedNode ? (
                      <div className="morph-card-tonal p-4">
                        <MorphEmptyState
                          icon={MousePointerClick}
                          tone="primary"
                          title="Select any element on canvas"
                          description="Hover to inspect React hierarchy, click to tweak styles, or double-click text."
                        >
                          <div className="mt-2 grid w-full grid-cols-1 gap-2 pt-2 text-[11px] text-ink-muted">
                            <div className="flex items-center justify-between">
                              <span>Inline text edit</span>
                              <kbd className="rounded-md bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] text-ink">T</kbd>
                            </div>
                            <div className="flex items-center justify-between">
                              <span>Command palette</span>
                              <kbd className="rounded-md bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] text-ink">⌘K</kbd>
                            </div>
                          </div>
                        </MorphEmptyState>
                      </div>
                    ) : (
                      <>
                        {selectedNode.textContent !== null && (
                          <section className="morph-card-tonal space-y-2 p-3">
                            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                              <Type className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
                              <span>Text Content</span>
                            </div>
                            <input
                              type="text"
                              value={activeEdit?.textDelta?.after ?? selectedNode.textContent}
                              onChange={(e) => onTextChange(e.target.value)}
                              className="morph-field-tonal h-8 w-full px-2.5 text-[12px] text-ink outline-none"
                            />
                          </section>
                        )}

                        <FrameSection
                          selectedNode={selectedNode}
                          modifiedProps={modifiedProps}
                          getVal={getVal}
                          onStyleChange={onStyleChange}
                          onResetProperty={onResetProperty}
                          onNumericKeyDown={handleNumericKeyDown}
                        />

                        <FillStrokeSection
                          designTokens={designTokens}
                          contrast={contrast}
                          hasEyeDropper={hasEyeDropper}
                          modifiedProps={modifiedProps}
                          getVal={getVal}
                          onStyleChange={onStyleChange}
                          onResetProperty={onResetProperty}
                          onEyedropper={handleEyedropper}
                          onNumericKeyDown={handleNumericKeyDown}
                        />

                        {!compactMode && (
                          <EffectsSection
                            open={effectsOpen}
                            hasEffect={hasEffect}
                            modifiedProps={modifiedProps}
                            onToggle={() => setEffectsUserOpen((prev) => !(prev ?? hasEffect))}
                            getVal={getVal}
                            onStyleChange={onStyleChange}
                            onResetProperty={onResetProperty}
                          />
                        )}

                        {showTypography && (
                          <TypographySection
                            open={Boolean(openSections.typography)}
                            compactMode={compactMode}
                            modifiedProps={modifiedProps}
                            onToggle={() => toggleSection('typography')}
                            getVal={getVal}
                            onStyleChange={onStyleChange}
                            onResetProperty={onResetProperty}
                            onLoadFont={onLoadFont}
                            onNumericKeyDown={handleNumericKeyDown}
                          />
                        )}

                        <AutoLayoutSection
                          open={Boolean(openSections.layout)}
                          linkPadding={linkPadding}
                          linkMargin={linkMargin}
                          modifiedProps={modifiedProps}
                          onToggle={() => toggleSection('layout')}
                          onToggleLinkPadding={() => setLinkPadding((l) => !l)}
                          onToggleLinkMargin={() => setLinkMargin((l) => !l)}
                          getVal={getVal}
                          onStyleChange={onStyleChange}
                          onResetProperty={onResetProperty}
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

                    {/* Collapsible Code & Tailwind Disclosure */}
                    <section className="morph-card-tonal overflow-hidden">
                      <button
                        type="button"
                        aria-expanded={codeOpen}
                        onClick={() => setCodeOpen((v) => !v)}
                        className="flex h-10 w-full items-center justify-between gap-2 px-3 text-left text-[12px] font-semibold text-ink transition-colors hover:bg-surface-sc-high/60"
                      >
                        <span className="flex items-center gap-2">
                          <Code2 className="h-4 w-4 text-primary" strokeWidth={1.75} />
                          <span>Code &amp; Tailwind</span>
                        </span>
                        <ChevronDown
                          className={`h-4 w-4 text-ink-muted transition-transform duration-200 morph-ease ${
                            codeOpen ? 'rotate-180' : ''
                          }`}
                          strokeWidth={1.75}
                        />
                      </button>
                      {codeOpen && (
                        <div className="pt-0.5">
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
                      )}
                    </section>
                  </div>
                </>
              )}
            </>
          )}
        </>
      )}
    </MorphWindowFrame>
  );
};
