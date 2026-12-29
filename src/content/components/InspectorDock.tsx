import React, { useEffect, useState } from 'react';
import {
  ChevronDown,
  Code2,
  Diamond,
  HelpCircle,
  History,
  LayoutPanelLeft,
  MousePointerClick,
  Paintbrush,
  PictureInPicture2,
  Pin,
  PinOff,
  RotateCcw,
  Type,
  X,
} from 'lucide-react';
import { MorphEmptyState } from './ui/MorphEmptyState';
import { MorphWindowFrame } from './ui/MorphWindowFrame';
import type { FloatingBounds, MorphPanelWindowMode } from '../../utils/settingsStore';
import { buildIdeOpenUrl, formatIdeLabel, type IdeProtocol } from '../../utils/ideLinks';
import type {
  AcceptedCodePlan,
  CommentCategory,
  DesignToken,
  EditSession,
  FiberNodeInfo,
  PseudoStateMode,
  RuntimeErrorEntry,
  StudioMode,
} from '../../types/editor';
import type { HmrVerifyStatus } from '../../state/SessionStore';
import { getContrastRatio } from '../../core/tokens/contrast';
import {
  hasActiveBoxEffect,
  isFlexOrGridContainer,
  shouldShowTypography,
} from '../../utils/shellState';
import { DevPanel } from './panels/DevPanel';
import { AnnotatePanel } from './panels/AnnotatePanel';
import { classifyElementKind } from '../../utils/quickStyle';
import { getDefaultInspectorSections, type AdaptiveTip } from '../../utils/discoveryState';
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
} from './panels/design/index';
import { TailwindTokenBar } from './panels/design/TailwindTokenBar';

type InspectorTab = 'design' | 'changes';

interface InspectorDockProps {
  studioMode: StudioMode;
  onChangeStudioMode: (mode: StudioMode) => void;
  selectedNode: FiberNodeInfo | null;
  activeEdit: EditSession | null;
  edits: EditSession[];
  acceptedCodePlans?: AcceptedCodePlan[];
  hmrStatuses?: Record<string, HmrVerifyStatus>;
  designTokens?: DesignToken[];
  dockSide: 'left' | 'center' | 'right';
  compactMode: boolean;
  snapToScale: boolean;
  viewportMode?: 'full' | 'tablet' | 'mobile';
  onSetViewportMode?: (mode: 'full' | 'tablet' | 'mobile') => void;
  pseudoState?: PseudoStateMode;
  onChangePseudoState?: (state: PseudoStateMode) => void;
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
  onRemoveCodePlan?: (id: string) => void;
  onClearAllEdits: () => void;
  onSelectEdit: (vreId: string) => void;
  pinned?: boolean;
  onTogglePin?: () => void;
  onOpenShortcutSheet?: () => void;
  adaptiveTip?: AdaptiveTip | null;
  onDismissTip?: (id: AdaptiveTip['id']) => void;
  onClose?: () => void;
}

export const InspectorDock: React.FC<InspectorDockProps> = ({
  studioMode,
  onChangeStudioMode,
  selectedNode,
  activeEdit,
  edits,
  acceptedCodePlans = [],
  hmrStatuses = {},
  designTokens = [],
  dockSide,
  compactMode,
  snapToScale,
  viewportMode = 'full',
  onSetViewportMode,
  pseudoState = 'default',
  onChangePseudoState,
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
  onNoteChange,
  onToggleEditEnabled,
  onRemoveEdit,
  onRemoveCodePlan,
  onClearAllEdits,
  onSelectEdit,
  pinned = false,
  onTogglePin,
  onOpenShortcutSheet,
  adaptiveTip = null,
  onDismissTip,
  onClose,
}) => {
  const [tab, setTab] = useState<InspectorTab>(() =>
    studioMode === 'annotate' ? 'changes' : 'design'
  );
  const [codeOpen, setCodeOpen] = useState(() => studioMode === 'dev');
  const [effectsUserOpen, setEffectsUserOpen] = useState<boolean | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() =>
    selectedNode
      ? { ...getDefaultInspectorSections(classifyElementKind(selectedNode)) }
      : { frame: true, fill: true, effects: false, typography: false, layout: false }
  );
  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const [linkPadding, setLinkPadding] = useState(false);
  const [linkMargin, setLinkMargin] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const panelWidth = compactMode ? 280 : 380;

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
    setEffectsUserOpen(null);
    if (selectedNode) {
      const defaults = getDefaultInspectorSections(classifyElementKind(selectedNode));
      setOpenSections({ ...defaults });
      if (defaults.effects) setEffectsUserOpen(true);
    }
  }, [selectedNode?.vreId]);

  const getVal = (prop: string, fallback = ''): string => {
    if (pseudoState !== 'default' && activeEdit) {
      const match = activeEdit.styleDeltas.find(
        (d) => d.property === prop && d.pseudoState === pseudoState
      );
      if (match) return match.after;
    }
    return getNodeStyleVal(selectedNode, activeEdit, prop, fallback);
  };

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
  const changesBadge = activeEditsCount + totalCommentsCount + acceptedCodePlans.length;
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
    ? { left: 12, right: 12, bottom: 72 }
    : {
        top: 12,
        bottom: 68,
        width: Math.min(panelWidth, window.innerWidth - 24),
        ...(isDockedLeft ? { left: 12 } : { right: 12 }),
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
      ? pseudoState === 'default'
        ? [
            ...Object.keys(activeEdit.overrides || {}).filter((k) => activeEdit.overrides[k] !== ''),
            ...(activeEdit.styleDeltas || [])
              .filter((d) => !d.pseudoState || d.pseudoState === 'default')
              .map((d) => d.property),
          ]
        : (activeEdit.styleDeltas || [])
            .filter((d) => d.pseudoState === pseudoState)
            .map((d) => d.property)
      : []
  );
  const hasHoverEdits = Boolean(activeEdit?.styleDeltas.some((d) => d.pseudoState === 'hover'));
  const hasFocusEdits = Boolean(activeEdit?.styleDeltas.some((d) => d.pseudoState === 'focus'));

  const selectTab = (next: InspectorTab) => {
    setTab(next);
    onChangeStudioMode(next === 'changes' ? 'annotate' : 'design');
  };

  return (
    <MorphWindowFrame
      mode={effectiveWindowMode}
      activeTool={activeTool}
      collapsed={false}
      ariaLabel="Morph Inspector Drawer"
      floatingBounds={floatingBounds}
      onRequestFloat={!isMobileViewport ? onRequestFloat : undefined}
      onBoundsChange={(next) => onSaveFloatingBounds?.(next)}
      defaultWidth={Math.min(panelWidth, typeof window !== 'undefined' ? window.innerWidth - 24 : 380)}
      sideStyle={sideStyle}
      sideClassName={`morph-enter morph-island fixed flex flex-col overflow-hidden text-ink pointer-events-auto opacity-100 ${
        isMobileViewport ? 'max-h-[48vh]' : ''
      }`}
      floatingClassName="morph-enter morph-island flex flex-col overflow-hidden text-ink pointer-events-auto opacity-100"
    >
      {({ dragHandleProps }) => (
        <>
          {/* Single Calm Header Row: Component / Window Actions */}
          <div
            {...dragHandleProps}
            className={`flex items-center justify-between gap-2 px-4 py-3 ${
              effectiveWindowMode === 'floating' ? 'cursor-grab select-none active:cursor-grabbing' : ''
            }`}
          >
            <div className="flex min-w-0 items-center gap-2">
              <Diamond className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.5} />
              <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-ink">
                {selectedNode ? selectedNode.componentName : 'Inspector'}
              </span>
              {isContainerFlexGrid && (
                <span className="shrink-0 rounded-[8px] bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted">
                  {getVal('display').includes('grid') ? 'grid' : 'flex'}
                </span>
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {onOpenShortcutSheet && (
                <button
                  type="button"
                  onClick={onOpenShortcutSheet}
                  aria-label="Keyboard shortcuts [?]"
                  title="Shortcuts [?] · Command Palette [⌘K]"
                  className="morph-press hidden h-8 w-8 items-center justify-center rounded-[12px] text-ink-muted hover:bg-surface-sc-high hover:text-ink sm:inline-flex"
                >
                  <HelpCircle className="h-4 w-4" strokeWidth={1.5} />
                </button>
              )}
              {onTogglePin && !isMobileViewport && (
                <button
                  type="button"
                  onClick={onTogglePin}
                  aria-label={pinned ? 'Unpin Inspector' : 'Pin Inspector open'}
                  aria-pressed={pinned}
                  title={pinned ? 'Unpin (auto-collapse when Ask Morph opens)' : 'Pin open while using Ask Morph'}
                  className={`morph-press hidden h-8 w-8 items-center justify-center rounded-[12px] sm:inline-flex ${
                    pinned ? 'bg-[#2563EB]/15 text-[#2563EB]' : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
                  }`}
                >
                  {pinned ? (
                    <Pin className="h-4 w-4" strokeWidth={1.5} />
                  ) : (
                    <PinOff className="h-4 w-4" strokeWidth={1.5} />
                  )}
                </button>
              )}
              {onToggleWindowMode && !isMobileViewport && (
                <button
                  type="button"
                  onClick={onToggleWindowMode}
                  aria-label={effectiveWindowMode === 'floating' ? 'Dock to side window' : 'Float window'}
                  title={effectiveWindowMode === 'floating' ? 'Dock to side panel' : 'Detach into floating window'}
                  className={`morph-press hidden h-8 w-8 items-center justify-center rounded-[12px] hover:bg-surface-sc-high hover:text-ink sm:inline-flex ${
                    effectiveWindowMode === 'floating' ? 'bg-[#2563EB]/15 text-[#2563EB]' : 'text-ink-muted'
                  }`}
                >
                  {effectiveWindowMode === 'floating' ? (
                    <LayoutPanelLeft className="h-4 w-4" strokeWidth={1.5} />
                  ) : (
                    <PictureInPicture2 className="h-4 w-4" strokeWidth={1.5} />
                  )}
                </button>
              )}
              {onClose && (
                <button
                  type="button"
                  onClick={onClose}
                  aria-label="Close Inspector"
                  title="Close Inspector [Esc]"
                  className="morph-press flex h-7 w-7 items-center justify-center rounded-full text-ink-muted hover:bg-surface-sc-high hover:text-ink"
                >
                  <X className="h-4 w-4" strokeWidth={1.75} />
                </button>
              )}
            </div>
          </div>

          <>
              {/* 2-Tab Header Row + 1-click Pseudo-State Preview */}
              <div className="space-y-2 px-3 pb-2.5">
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

                {(onChangePseudoState || onSetViewportMode) && (
                  <div className="space-y-1.5">
                    {onSetViewportMode && (
                      <div
                        role="group"
                        aria-label="Viewport breakpoint preview"
                        className="flex items-center justify-between gap-2 rounded-[12px] bg-surface-sc-low px-2.5 py-1"
                      >
                        <span className="text-[11px] font-medium text-ink-subtle">Viewport</span>
                        <div className="grid grid-cols-3 gap-0.5 rounded-[8px] bg-surface-sc-high p-0.5">
                          {(
                            [
                              { id: 'full', label: 'Full' },
                              { id: 'tablet', label: '768px' },
                              { id: 'mobile', label: '390px' },
                            ] as const
                          ).map((opt) => {
                            const active = viewportMode === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => onSetViewportMode(opt.id)}
                                className={`morph-press h-6 rounded-[6px] px-2 font-mono text-[11px] font-medium whitespace-nowrap tabular-nums transition-colors ${
                                  active
                                    ? 'bg-[#2563EB] text-white'
                                    : 'text-ink-muted hover:text-ink'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                    {onChangePseudoState && (
                      <div
                        role="group"
                        aria-label="Interactive pseudo-state preview"
                        className="flex items-center justify-between gap-2 rounded-[12px] bg-surface-sc-low px-2.5 py-1"
                      >
                        <span className="text-[11px] font-medium text-ink-subtle">State</span>
                        <div className="grid grid-cols-3 gap-0.5 rounded-[8px] bg-surface-sc-high p-0.5">
                          {(
                            [
                              { id: 'default', label: 'Default' },
                              { id: 'hover', label: ':hover' },
                              { id: 'focus', label: ':focus' },
                            ] as const
                          ).map((opt) => {
                            const active = pseudoState === opt.id;
                            return (
                              <button
                                key={opt.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => onChangePseudoState(opt.id)}
                                className={`morph-press h-6 rounded-[6px] px-2 font-mono text-[11px] font-medium whitespace-nowrap transition-colors ${
                                  active
                                    ? 'bg-[#2563EB] text-white'
                                    : 'text-ink-muted hover:text-ink'
                                }`}
                              >
                                {opt.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {tab === 'changes' ? (
                <div className="flex-1 space-y-2.5 overflow-y-auto px-3 pb-3">
                  <EditsQueueSection
                    stackEdits={stackEdits}
                    acceptedCodePlans={acceptedCodePlans}
                    hmrStatuses={hmrStatuses}
                    onToggleEditEnabled={onToggleEditEnabled}
                    onSelectEdit={onSelectEdit}
                    onRemoveEdit={onRemoveEdit}
                    onRemoveCodePlan={onRemoveCodePlan}
                    onRemoveComment={onRemoveAnyComment}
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
                      showPinsList={false}
                    />
                  </div>
                </div>
              ) : (
                <>
                  {/* Progressive Node Header: <ComponentName /> · file:line · Reset (only when modified) */}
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
                      {activeEdit &&
                        (activeEdit.styleDeltas.length > 0 ||
                          Boolean(activeEdit.textDelta) ||
                          Boolean(activeEdit.layoutReorder) ||
                          Object.keys(activeEdit.overrides || {}).length > 0) && (
                          <button
                            type="button"
                            onClick={onResetSelected}
                            aria-label="Reset element overrides"
                            title="Reset overrides"
                            className="morph-press inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2 text-[11px] font-medium text-ink-muted hover:bg-surface-sc-high hover:text-ink"
                          >
                            <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                            <span>Reset</span>
                          </button>
                        )}
                    </div>
                  )}

                  {/* Interactive State Pinning: Default | :hover | :focus */}
                  {selectedNode && onChangePseudoState && (
                    <div className="mx-3 mb-2">
                      <div
                        role="radiogroup"
                        aria-label="Interactive pseudo-state"
                        className="grid grid-cols-3 gap-0.5 rounded-full bg-surface-sc-low p-0.5"
                      >
                        {(
                          [
                            ['default', 'Default', false],
                            ['hover', ':hover', hasHoverEdits],
                            ['focus', ':focus', hasFocusEdits],
                          ] as const
                        ).map(([id, label, hasDot]) => {
                          const activeState = pseudoState === id;
                          return (
                            <button
                              key={id}
                              type="button"
                              role="radio"
                              aria-checked={activeState}
                              onClick={() => onChangePseudoState(id)}
                              className={`morph-press inline-flex h-6 items-center justify-center gap-1 rounded-full font-mono text-[11px] font-medium whitespace-nowrap ${
                                activeState
                                  ? 'bg-[#2563EB] text-white'
                                  : 'text-ink-muted hover:text-ink'
                              }`}
                            >
                              <span>{label}</span>
                              {hasDot && (
                                <span
                                  aria-hidden="true"
                                  className={`h-1.5 w-1.5 rounded-full ${
                                    activeState ? 'bg-white' : 'bg-[#2563EB]'
                                  }`}
                                />
                              )}
                            </button>
                          );
                        })}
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
                          open={Boolean(openSections.frame)}
                          onToggle={() => toggleSection('frame')}
                          selectedNode={selectedNode}
                          modifiedProps={modifiedProps}
                          getVal={getVal}
                          onStyleChange={onStyleChange}
                          onResetProperty={onResetProperty}
                          onNumericKeyDown={handleNumericKeyDown}
                        />

                        <FillStrokeSection
                          open={Boolean(openSections.fill)}
                          onToggle={() => toggleSection('fill')}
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
                        className="flex h-10 w-full items-center justify-between gap-2 px-3 text-left text-[12px] font-semibold text-ink transition-colors hover:bg-surface-sc-high"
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
                          {selectedNode && (
                            <TailwindTokenBar
                              selectedNode={selectedNode}
                              activeEdit={activeEdit}
                              pseudoState={pseudoState}
                              snapToScale={snapToScale}
                              designTokens={designTokens}
                              onStyleChange={onStyleChange}
                              onResetProperty={onResetProperty}
                            />
                          )}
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
              {adaptiveTip && (
                <div className="flex items-center justify-between gap-2 border-t border-outline-variant/50 bg-surface-sc-low px-3.5 py-2 text-[11px] leading-snug text-ink-muted">
                  <span className="min-w-0 truncate">{adaptiveTip.text}</span>
                  {onDismissTip && (
                    <button
                      type="button"
                      onClick={() => onDismissTip(adaptiveTip.id)}
                      aria-label="Dismiss tip"
                      className="morph-press flex h-4 w-4 shrink-0 items-center justify-center rounded-full text-ink-subtle hover:bg-surface-sc-high hover:text-ink"
                    >
                      <X className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              )}
          </>
        </>
      )}
    </MorphWindowFrame>
  );
};
