import React, { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Diamond,
  History,
  LayoutPanelLeft,
  MousePointerClick,
  Paintbrush,
  PictureInPicture2,
  RotateCcw,
  Smartphone,
  Wand2,
  X,
} from 'lucide-react';
import { MorphEmptyState } from './ui/MorphEmptyState';
import { MorphWindowFrame } from './ui/MorphWindowFrame';
import {
  createSkillFromEdits,
  loadSkillsState,
  upsertCustomSkill,
} from '../../core/ai/skillsStore';
import { buildMobileReflowPlan } from '../../core/audit/responsiveAudit';
import { matchTokenBlastRadius } from '../../core/ai/mentionParser';
import { loadTasteProfile } from '../../utils/tasteMemory';
import type { FloatingBounds, MorphPanelWindowMode } from '../../utils/settingsStore';
import { buildIdeOpenUrl, formatIdeLabel, type IdeProtocol } from '../../utils/ideLinks';
import type {
  AcceptedCodePlan,
  CommentCategory,
  DesignToken,
  EditSession,
  FiberNodeInfo,
  PseudoStateMode,
  StudioMode,
} from '../../types/editor';
import type { HmrVerifyStatus } from '../../state/SessionStore';
import {
  formatContrastBadge,
  isTransparentColor,
  resolveEffectiveBackgroundColor,
} from '../../core/tokens/contrast';
import { safeQueryVreElement } from '../../core/dom/domHelpers';
import {
  hasActiveBoxEffect,
  shouldShowTypography,
} from '../../utils/shellState';
import { classifyElementKind } from '../../utils/quickStyle';
import { getDefaultInspectorSections } from '../../utils/discoveryState';
import { AutoLayoutSection } from './panels/design/AutoLayoutSection';
import { EditsQueueSection } from './panels/design/EditsQueueSection';
import { EffectsSection } from './panels/design/EffectsSection';
import { FillStrokeSection } from './panels/design/FillStrokeSection';
import { FrameSection } from './panels/design/FrameSection';
import { TailwindTokenBar } from './panels/design/TailwindTokenBar';
import { TypographySection } from './panels/design/TypographySection';
import { getNodeStyleVal, stepCssValue, type NumericKeyDownHandler } from './panels/design/shared';
import { ScrubNumberInput } from './ui/ScrubNumberInput';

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
  splitPreview390?: boolean;
  onToggleSplitPreview390?: () => void;
  onAutoReflowMobile?: () => void;
  mobileReflowCount?: number;
  pseudoState?: PseudoStateMode;
  onChangePseudoState?: (state: PseudoStateMode) => void;
  panelWindowMode?: MorphPanelWindowMode;
  activeTool?: 'select' | 'move' | 'text' | 'comment';
  floatingBounds?: FloatingBounds;
  ideProtocol?: IdeProtocol;
  repoPath?: string;
  instanceCount?: number;
  highlightInstances?: boolean;
  onToggleHighlightInstances?: () => void;
  staleNodeReason?: string | null;
  onClearSelection?: () => void;
  onUndoLastEdit?: () => void;
  onToggleWindowMode?: () => void;
  onRequestFloat?: () => void;
  onSaveFloatingBounds?: (bounds: FloatingBounds) => void;
  onAddCategorizedComment: (text: string, category: CommentCategory) => void;
  onRemoveAnyComment: (vreId: string, commentId: string) => void;
  onStyleChange: (property: string, value: string) => void;
  onResetProperty?: (property: string) => void;
  onLoadFont: (fontFamily: string) => void;
  onResetSelected: () => void;
  onToggleEditEnabled: (id: string) => void;
  onRemoveEdit: (id: string) => void;
  onRemoveCodePlan?: (id: string) => void;
  onClearAllEdits: () => void;
  onSelectEdit: (vreId: string) => void;
  onReviewPage?: () => void;
  ideBridgeConnected?: boolean;
  ideBridgeName?: string;
  onOpenIdeConnect?: () => void;
  onPushEditsToIde?: () => void;
  lastPushSnapshotId?: string | null;
  onUndoInIde?: (snapshotId: string) => void;
  theme?: 'dark' | 'light';
  onClose?: () => void;
}

export const InspectorDock: React.FC<InspectorDockProps> = React.memo(({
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
  splitPreview390 = false,
  onToggleSplitPreview390,
  onAutoReflowMobile,
  mobileReflowCount: propMobileReflowCount,
  pseudoState = 'default',
  onChangePseudoState,
  panelWindowMode = 'side',
  activeTool = 'select',
  floatingBounds,
  ideProtocol = 'cursor',
  repoPath = '',
  instanceCount = 0,
  highlightInstances = false,
  onToggleHighlightInstances,
  staleNodeReason = null,
  onClearSelection,
  onUndoLastEdit,
  onToggleWindowMode,
  onRequestFloat,
  onSaveFloatingBounds,
  theme = 'dark',
  onAddCategorizedComment,
  onRemoveAnyComment,
  onStyleChange,
  onResetProperty,
  onLoadFont,
  onResetSelected,
  onToggleEditEnabled,
  onRemoveEdit,
  onRemoveCodePlan,
  onClearAllEdits,
  onSelectEdit,
  onReviewPage,
  ideBridgeConnected = false,
  ideBridgeName = 'IDE Bridge',
  onOpenIdeConnect,
  onPushEditsToIde,
  lastPushSnapshotId = null,
  onUndoInIde,
  onClose,
}) => {
  const [tab, setTab] = useState<InspectorTab>(() =>
    studioMode === 'annotate' ? 'changes' : 'design'
  );
  const [effectsUserOpen, setEffectsUserOpen] = useState<boolean | null>(null);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() =>
    selectedNode
      ? {
          ...getDefaultInspectorSections(classifyElementKind(selectedNode)),
          tailwind: false,
          frame: true,
          layout: true,
          typography: true,
          fill: true,
        }
      : { tailwind: false, frame: true, layout: true, typography: true, fill: true }
  );
  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const [linkPadding, setLinkPadding] = useState(false);
  const [linkMargin, setLinkMargin] = useState(false);
  const [savedSkillLabel, setSavedSkillLabel] = useState<string | null>(null);
  const [tokenBlastScope, setTokenBlastScope] = useState<'element' | 'token'>('element');

  const panelWidth = compactMode ? 292 : 328;

  useEffect(() => {
    if (studioMode === 'annotate') {
      setTab('changes');
    } else if (studioMode === 'design' || studioMode === 'dev') {
      setTab('design');
    }
  }, [studioMode]);

  useEffect(() => {
    setEffectsUserOpen(null);
    if (selectedNode) {
      const defaults = getDefaultInspectorSections(classifyElementKind(selectedNode));
      setOpenSections({
        ...defaults,
        tailwind: false,
        frame: true,
        layout: true,
        typography: true,
        fill: true,
      });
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

  const [eyedropperNotice, setEyedropperNotice] = useState<string | null>(null);
  const handleEyedropper = async (prop: string) => {
    const EyeDropperCtor = (
      window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }
    ).EyeDropper;
    if (!EyeDropperCtor) {
      setEyedropperNotice('Eyedropper unavailable in this browser — use the color swatch or hex input.');
      window.setTimeout(() => setEyedropperNotice(null), 2600);
      return;
    }
    try {
      const res = await new EyeDropperCtor().open();
      if (res?.sRGBHex) onStyleChange(prop, res.sRGBHex);
    } catch {
      // User cancelled eyedropper
    }
  };

  const activeEditsCount = edits.filter((e) => e.enabled).length;
  const totalCommentsCount = edits.reduce((acc, ed) => acc + (ed.comments?.length ?? 0), 0);
  const changesBadge = activeEditsCount + totalCommentsCount + acceptedCodePlans.length;
  const stackEdits = edits.slice().reverse();
  const contrast = selectedNode
    ? (() => {
        const fg = getVal('color');
        const rawBg = getVal('backgroundColor');
        const effectiveBg = isTransparentColor(rawBg)
          ? resolveEffectiveBackgroundColor(safeQueryVreElement(selectedNode.vreId))
          : rawBg;
        return formatContrastBadge(fg, effectiveBg);
      })()
    : null;
  const hasEyeDropper = Boolean((window as unknown as { EyeDropper?: unknown }).EyeDropper);
  const isMobileViewport = typeof window !== 'undefined' && window.innerWidth < 640;
  const mobileReflowCount =
    typeof propMobileReflowCount === 'number'
      ? propMobileReflowCount
      : viewportMode === 'mobile' && typeof document !== 'undefined'
        ? buildMobileReflowPlan(document, window, 16).length
        : 0;

  const showTypography = shouldShowTypography(selectedNode);
  const hasEffect = selectedNode
    ? hasActiveBoxEffect(getVal('boxShadow'), getVal('opacity'))
    : false;
  // Effects collapsed by default unless user explicitly opens it
  const effectsOpen = effectsUserOpen ?? false;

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

  const hasOverrides = Boolean(
    activeEdit &&
      (activeEdit.styleDeltas.length > 0 ||
        Boolean(activeEdit.textDelta) ||
        Boolean(activeEdit.layoutReorder) ||
        Object.keys(activeEdit.overrides || {}).length > 0)
  );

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
      theme={theme}
      floatingBounds={floatingBounds}
      onRequestFloat={!isMobileViewport ? onRequestFloat : undefined}
      onBoundsChange={(next) => onSaveFloatingBounds?.(next)}
      defaultWidth={Math.min(panelWidth, typeof window !== 'undefined' ? window.innerWidth - 24 : 328)}
      sideStyle={sideStyle}
      sideClassName={`morph-enter morph-island fixed flex flex-col overflow-hidden text-ink pointer-events-auto opacity-100 ${
        isMobileViewport ? 'max-h-[48vh]' : ''
      }`}
      floatingClassName="morph-enter morph-island flex flex-col overflow-hidden text-ink pointer-events-auto opacity-100"
    >
      {({ dragHandleProps }) => (
        <>
          {/* Header: <ComponentName /> + Open in IDE link | Float ↔ Side + Close */}
          <div
            {...dragHandleProps}
            className={`flex items-start justify-between gap-2 px-4 pb-2.5 pt-4 ${
              effectiveWindowMode === 'floating' ? 'cursor-grab select-none active:cursor-grabbing' : ''
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="flex min-w-0 items-center gap-1.5">
                <Diamond className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.5} />
                <span className="truncate text-[13px] font-semibold tracking-[-0.01em] text-ink">
                  {selectedNode ? `<${selectedNode.componentName} />` : 'Inspector'}
                </span>
                {selectedNode && instanceCount > 1 && onToggleHighlightInstances && (
                  <button
                    type="button"
                    aria-pressed={highlightInstances}
                    onClick={onToggleHighlightInstances}
                    title={`Highlight all ${instanceCount} instances of <${selectedNode.componentName} />`}
                    className={`shrink-0 rounded-full border px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium tabular-nums transition-colors ${
                      highlightInstances
                        ? 'border-[#2563EB]/45 bg-[#2563EB]/16 text-[var(--morph-primary-fg)]'
                        : 'border-[var(--morph-hairline)] bg-surface-input text-ink-subtle hover:text-ink'
                    }`}
                  >
                    {instanceCount} instances
                  </button>
                )}
              </div>
              {selectedNode && (
                ideUrl && sourceFile ? (
                  <a
                    href={ideUrl}
                    title={`Open in ${ideName} (${sourceFile}${sourceLine ? `:${sourceLine}` : ''})`}
                    className="mt-0.5 inline-flex max-w-full items-center gap-1 pl-[22px] font-mono text-[11px] text-ink-subtle transition-colors hover:text-[var(--morph-primary-fg)]"
                  >
                    <span className="truncate">{sourceShort}</span>
                    <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                  </a>
                ) : (
                  <p
                    title={selectedNode.fallbackSelector}
                    className="mt-0.5 truncate pl-[22px] font-mono text-[11px] text-ink-subtle"
                  >
                    {sourceShort}
                  </p>
                )
              )}
            </div>

            <div className="flex shrink-0 items-center gap-1">
              {onToggleWindowMode && !isMobileViewport && (
                <button
                  type="button"
                  onClick={onToggleWindowMode}
                  aria-label={effectiveWindowMode === 'floating' ? 'Dock to side window' : 'Float window'}
                  title={effectiveWindowMode === 'floating' ? 'Dock to side panel' : 'Detach into floating window'}
                  className={`morph-press hidden h-8 w-8 items-center justify-center rounded-[10px] hover:bg-surface-hover hover:text-ink sm:inline-flex ${
                    effectiveWindowMode === 'floating' ? 'bg-[#2563EB]/15 text-[var(--morph-pill-active-fg)]' : 'text-ink-muted'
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
                  className="morph-press flex h-8 w-8 items-center justify-center rounded-[10px] text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              )}
            </div>
          </div>

          {/* Flat 2-tab switcher with GPU sliding active indicator: Design | Changes (N) */}
          <div className="px-4 pb-2.5">
            <div
              role="tablist"
              aria-label="Inspector views"
              className="relative grid w-full grid-cols-2 rounded-[12px] bg-surface-input p-1"
            >
              <span
                aria-hidden="true"
                className="morph-segmented-indicator pointer-events-none absolute bottom-1 left-1 top-1 w-[calc((100%-8px)/2)] rounded-[8px] bg-surface-hover shadow-sm"
                style={{ '--morph-seg-idx': tab === 'changes' ? 1 : 0 } as React.CSSProperties}
              />
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'design'}
                onClick={() => selectTab('design')}
                className={`morph-press relative z-10 flex h-7 items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[12px] font-medium whitespace-nowrap ${
                  tab === 'design'
                    ? 'font-semibold text-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Paintbrush className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>Design</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'changes'}
                onClick={() => selectTab('changes')}
                className={`morph-press relative z-10 flex h-7 items-center justify-center gap-1.5 rounded-[8px] px-2.5 text-[12px] font-medium whitespace-nowrap tabular-nums ${
                  tab === 'changes'
                    ? 'font-semibold text-ink'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <History className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
                <span>{changesBadge > 0 ? `Changes (${changesBadge})` : 'Changes'}</span>
              </button>
            </div>
          </div>

          {/* Balanced 2-Row Context Bar: Row 1 Viewport + Split 390 + Reset · Row 2 Pseudo-State */}
          {(onSetViewportMode || onChangePseudoState || hasOverrides) && (
            <div className="flex flex-col gap-1.5 border-b border-[var(--morph-hairline)] px-4 pb-3">
              {(onSetViewportMode || onToggleSplitPreview390 || hasOverrides) && (
                <div className="flex items-center gap-1.5">
                  {onSetViewportMode && (
                    <div
                      role="group"
                      aria-label="Viewport breakpoint preview"
                      className="relative grid min-w-0 flex-1 grid-cols-3 rounded-[8px] bg-surface-input p-0.5"
                    >
                      <span
                        aria-hidden="true"
                        className="morph-segmented-indicator pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/3)] rounded-[6px] bg-[#2563EB] shadow-sm"
                        style={
                          {
                            '--morph-seg-idx':
                              viewportMode === 'tablet' ? 1 : viewportMode === 'mobile' ? 2 : 0,
                          } as React.CSSProperties
                        }
                      />
                      {(
                        [
                          { id: 'full', label: 'Full' },
                          { id: 'tablet', label: '768' },
                          { id: 'mobile', label: '390' },
                        ] as const
                      ).map((opt) => {
                        const active = viewportMode === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => onSetViewportMode(opt.id)}
                            className={`morph-press relative z-10 h-6 rounded-[6px] px-1.5 font-mono text-[11px] font-medium whitespace-nowrap tabular-nums transition-colors ${
                              active
                                ? 'text-white'
                                : 'text-ink-muted hover:text-ink'
                            }`}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {onToggleSplitPreview390 && (
                    <button
                      type="button"
                      aria-pressed={splitPreview390}
                      title="Side-by-side desktop + 390px mobile preview"
                      onClick={onToggleSplitPreview390}
                      className={`morph-press inline-flex h-7 shrink-0 items-center gap-1 rounded-[8px] px-2 font-mono text-[11px] font-medium whitespace-nowrap tabular-nums transition-colors ${
                        splitPreview390
                          ? 'bg-[#2563EB] text-white'
                          : 'bg-surface-input text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Smartphone className="h-3 w-3 shrink-0" strokeWidth={1.75} />
                      <span>Split 390</span>
                    </button>
                  )}

                  {hasOverrides && (
                    <button
                      type="button"
                      onClick={onResetSelected}
                      aria-label="Reset element overrides"
                      title="Reset overrides"
                      className="morph-press ml-auto inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[6px] text-ink-muted hover:bg-surface-hover hover:text-ink"
                    >
                      <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  )}
                </div>
              )}

              {onChangePseudoState && (
                <div
                  role="group"
                  aria-label="Interactive pseudo-state preview"
                  className="relative grid w-full grid-cols-3 rounded-[8px] bg-surface-input p-0.5"
                >
                  <span
                    aria-hidden="true"
                    className="morph-segmented-indicator pointer-events-none absolute bottom-0.5 left-0.5 top-0.5 w-[calc((100%-4px)/3)] rounded-[6px] bg-[#2563EB] shadow-sm"
                    style={
                      {
                        '--morph-seg-idx':
                          pseudoState === 'hover' ? 1 : pseudoState === 'focus' ? 2 : 0,
                      } as React.CSSProperties
                    }
                  />
                  {(
                    [
                      { id: 'default', label: 'Rest', hasDot: false },
                      { id: 'hover', label: ':hover', hasDot: hasHoverEdits },
                      { id: 'focus', label: ':focus', hasDot: hasFocusEdits },
                    ] as const
                  ).map((opt) => {
                    const active = pseudoState === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChangePseudoState(opt.id)}
                        className={`morph-press relative z-10 inline-flex h-6 items-center justify-center gap-1 rounded-[6px] px-1.5 font-mono text-[11px] font-medium whitespace-nowrap transition-colors ${
                          active
                            ? 'text-white'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <span>{opt.label}</span>
                        {opt.hasDot && (
                          <span
                            aria-hidden="true"
                            className={`h-1.5 w-1.5 rounded-full ${
                              active ? 'bg-white' : 'bg-[#2563EB]'
                            }`}
                          />
                        )}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Auto-Reflow Mobile banner (390px mode when overflow or crushed grids detected) */}
          {viewportMode === 'mobile' && onAutoReflowMobile && (
            <div className="flex items-center justify-between gap-2 border-b border-[var(--morph-hairline)] bg-[#2563EB]/8 px-4 py-2">
              <span className="inline-flex min-w-0 items-center gap-1.5 text-[11px] font-medium text-ink">
                <Smartphone className="h-3.5 w-3.5 shrink-0 text-[var(--morph-pill-active-fg)]" strokeWidth={1.75} />
                <span className="truncate tabular-nums">
                  {mobileReflowCount > 0
                    ? `${mobileReflowCount} mobile reflow fix${mobileReflowCount === 1 ? '' : 'es'}`
                    : 'Scan 390px layout'}
                </span>
              </span>
              <button
                type="button"
                onClick={onAutoReflowMobile}
                className="morph-press inline-flex h-6 shrink-0 items-center gap-1 rounded-[7px] bg-[#2563EB] px-2 text-[11px] font-medium text-white hover:bg-[#1D4ED8]"
              >
                <span>Auto-Reflow Mobile</span>
              </button>
            </div>
          )}

          {/* Body */}
          {tab === 'changes' ? (
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6 pt-3">
              {edits.length > 0 && (
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-medium text-ink-muted tabular-nums">
                    {edits.length} edited element{edits.length === 1 ? '' : 's'}
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        const hostname =
                          typeof window !== 'undefined' ? window.location.hostname || 'local' : 'local';
                        void loadTasteProfile(hostname).then((tasteProfile) => {
                          const skill = createSkillFromEdits({ edits, tasteProfile });
                          upsertCustomSkill(loadSkillsState(), skill, true);
                          setSavedSkillLabel(`Saved "${skill.name}"`);
                          window.setTimeout(() => setSavedSkillLabel(null), 2200);
                        });
                      }}
                      aria-label="Save current edits as reusable Agent Skill"
                      className="morph-press inline-flex h-6 shrink-0 items-center gap-1 rounded-[8px] bg-[#2563EB]/12 px-2 text-[11px] font-medium text-[var(--morph-pill-active-fg)] transition-colors hover:bg-[#2563EB]/20"
                    >
                      <Wand2 className="h-3 w-3" strokeWidth={1.75} />
                      <span>{savedSkillLabel ?? 'Save Edits as Skill'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={onClearAllEdits}
                      aria-label="Reset all edits"
                      className="morph-press inline-flex h-6 shrink-0 items-center gap-1 rounded-[8px] px-2 text-[11px] font-medium text-ink-muted transition-colors hover:bg-figma-red/15 hover:text-[var(--morph-danger-fg)]"
                    >
                      <RotateCcw className="h-3 w-3" strokeWidth={1.75} />
                      <span>Reset All</span>
                    </button>
                  </div>
                </div>
              )}
              <EditsQueueSection
                selectedNode={selectedNode}
                stackEdits={stackEdits}
                acceptedCodePlans={acceptedCodePlans}
                hmrStatuses={hmrStatuses}
                onAddComment={onAddCategorizedComment}
                onToggleEditEnabled={onToggleEditEnabled}
                onSelectEdit={onSelectEdit}
                onRemoveEdit={onRemoveEdit}
                onRemoveCodePlan={onRemoveCodePlan}
                onRemoveComment={onRemoveAnyComment}
                onClearAllEdits={onClearAllEdits}
                onReviewPage={onReviewPage}
              />
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-6">
              {!selectedNode ? (
                <div className="py-6">
                  <MorphEmptyState
                    icon={MousePointerClick}
                    tone="primary"
                    title="Select an element"
                    description="Hover to inspect React components, click to edit styles, or double-click text."
                  />
                </div>
              ) : staleNodeReason ? (
                <div
                  role="alert"
                  className="my-4 rounded-[16px] border border-amber-500/30 bg-amber-500/10 p-3.5 text-ink"
                >
                  <p className="text-[12px] font-semibold text-[var(--morph-warning-fg)]">
                    {staleNodeReason}
                  </p>
                  <p className="mt-1 text-[11px] text-ink-muted">
                    This usually happens after an SPA route change or component unmount.
                  </p>
                  <div className="mt-3 flex flex-wrap items-center gap-1.5">
                    {onClearSelection && (
                      <button
                        type="button"
                        onClick={onClearSelection}
                        className="morph-press rounded-full bg-surface-sc-high px-3 py-1 text-[11px] font-semibold text-ink hover:bg-surface-sc-highest"
                      >
                        Clear selection
                      </button>
                    )}
                    {onUndoLastEdit && (
                      <button
                        type="button"
                        onClick={onUndoLastEdit}
                        className="morph-press rounded-full bg-amber-500 px-3 py-1 text-[11px] font-semibold text-black hover:bg-amber-400"
                      >
                        Undo last edit
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="divide-y divide-[var(--morph-hairline)]">
                  {/* Figma-style uniform 28px scrubbable numeric grid (6px gap) */}
                  <div className="grid grid-cols-4 gap-[6px] py-3">
                    <ScrubNumberInput
                      label="W"
                      ariaLabel="Quick scrub width"
                      value={parseFloat(getVal('width', '0')) || 0}
                      min={0}
                      max={2400}
                      onChange={(next, transient) => {
                        if (!transient || next % 1 === 0) {
                          onStyleChange('width', `${next}px`);
                        }
                      }}
                    />
                    <ScrubNumberInput
                      label="H"
                      ariaLabel="Quick scrub height"
                      value={parseFloat(getVal('height', '0')) || 0}
                      min={0}
                      max={2400}
                      onChange={(next, transient) => {
                        if (!transient || next % 1 === 0) {
                          onStyleChange('height', `${next}px`);
                        }
                      }}
                    />
                    <ScrubNumberInput
                      label="P"
                      ariaLabel="Quick scrub padding"
                      value={parseFloat(getVal('paddingTop', '0')) || 0}
                      min={0}
                      max={200}
                      onChange={(next, transient) => {
                        if (!transient || next % 1 === 0) {
                          handleBoxSideChange('padding', 'paddingTop', `${next}px`, true);
                        }
                      }}
                    />
                    <ScrubNumberInput
                      label="M"
                      ariaLabel="Quick scrub margin"
                      value={parseFloat(getVal('marginTop', '0')) || 0}
                      min={-120}
                      max={200}
                      onChange={(next, transient) => {
                        if (!transient || next % 1 === 0) {
                          handleBoxSideChange('margin', 'marginTop', `${next}px`, true);
                        }
                      }}
                    />
                    <ScrubNumberInput
                      label="G"
                      ariaLabel="Quick scrub gap"
                      value={parseFloat(getVal('gap', '0')) || 0}
                      min={0}
                      max={160}
                      onChange={(next, transient) => {
                        if (!transient || next % 1 === 0) {
                          onStyleChange('gap', `${next}px`);
                        }
                      }}
                    />
                    <ScrubNumberInput
                      label="Fs"
                      ariaLabel="Quick scrub font size"
                      value={parseFloat(getVal('fontSize', '14')) || 14}
                      min={6}
                      max={160}
                      onChange={(next, transient) => {
                        if (!transient || next % 1 === 0) {
                          onStyleChange('fontSize', `${next}px`);
                        }
                      }}
                    />
                    <ScrubNumberInput
                      label="R"
                      ariaLabel="Quick scrub border radius"
                      value={parseFloat(getVal('borderRadius', '0')) || 0}
                      min={0}
                      max={999}
                      onChange={(next, transient) => {
                        if (!transient || next % 1 === 0) {
                          onStyleChange('borderRadius', `${next}px`);
                        }
                      }}
                    />
                  </div>

                  {/* 1. Tailwind Quick Bar */}
                  <TailwindTokenBar
                    open={Boolean(openSections.tailwind)}
                    onToggle={() => toggleSection('tailwind')}
                    selectedNode={selectedNode}
                    activeEdit={activeEdit}
                    pseudoState={pseudoState}
                    snapToScale={snapToScale}
                    designTokens={designTokens}
                    onStyleChange={onStyleChange}
                    onResetProperty={onResetProperty}
                  />

                  {/* 2. Frame */}
                  <FrameSection
                    open={Boolean(openSections.frame)}
                    onToggle={() => toggleSection('frame')}
                    modifiedProps={modifiedProps}
                    getVal={getVal}
                    onStyleChange={onStyleChange}
                    onResetProperty={onResetProperty}
                    onNumericKeyDown={handleNumericKeyDown}
                  />

                  {/* 3. Layout */}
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

                  {/* 4. Typography */}
                  {showTypography && (
                    <TypographySection
                      open={Boolean(openSections.typography)}
                      modifiedProps={modifiedProps}
                      onToggle={() => toggleSection('typography')}
                      getVal={getVal}
                      onStyleChange={onStyleChange}
                      onResetProperty={onResetProperty}
                      onLoadFont={onLoadFont}
                      onNumericKeyDown={handleNumericKeyDown}
                    />
                  )}

                  {/* 5. Fill, Border & Effects */}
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
                  >
                    {eyedropperNotice && (
                      <p role="status" className="rounded-[7px] bg-surface-input px-2 py-1 text-[11px] text-ink-muted">
                        {eyedropperNotice}
                      </p>
                    )}
                    <EffectsSection
                      open={effectsOpen}
                      hasEffect={hasEffect}
                      modifiedProps={modifiedProps}
                      onToggle={() => setEffectsUserOpen((prev) => !prev)}
                      getVal={getVal}
                      onStyleChange={onStyleChange}
                      onResetProperty={onResetProperty}
                    />
                  </FillStrokeSection>
                </div>
              )}
            </div>
          )}
          {/* Token Blast Radius bar (Design tab only, when selected background matches live token) */}
          {tab === 'design' && selectedNode && typeof document !== 'undefined' && typeof window !== 'undefined' && (() => {
            const bgVal = getVal('backgroundColor');
            const blast = bgVal
              ? matchTokenBlastRadius({
                  tokenName: '--surface-card',
                  tokenValue: bgVal,
                  property: 'backgroundColor',
                  doc: document,
                  win: window,
                })
              : null;
            if (!blast || blast.affectedCount <= 1) return null;
            return (
              <div className="flex min-h-7 shrink-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 border-t border-[var(--morph-hairline)] bg-surface-sc px-3.5 py-1 text-[11px]">
                <span className="whitespace-nowrap font-mono text-ink-muted tabular-nums">
                  Affects {blast.affectedCount} elements
                </span>
                <div className="inline-flex shrink-0 rounded-[6px] bg-surface-input p-0.5">
                  <button
                    type="button"
                    aria-pressed={tokenBlastScope === 'element'}
                    onClick={() => setTokenBlastScope('element')}
                    className={`whitespace-nowrap rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium ${
                      tokenBlastScope === 'element' ? 'bg-[#2563EB] text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    This element
                  </button>
                  <button
                    type="button"
                    aria-pressed={tokenBlastScope === 'token'}
                    onClick={() => setTokenBlastScope('token')}
                    className={`whitespace-nowrap rounded-[4px] px-1.5 py-0.5 text-[11px] font-medium ${
                      tokenBlastScope === 'token' ? 'bg-[#8B5CF6] text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Update token
                  </button>
                </div>
              </div>
            );
          })()}

          {/* Single <=32px IDE / MCP Status Footer Row */}
          <div className="flex h-8 shrink-0 items-center justify-between gap-2 border-t border-[var(--morph-hairline)] bg-surface-sc-high px-3.5 text-[11px]">
            <span className="inline-flex min-w-0 items-center gap-1.5 font-medium text-ink-muted">
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-full"
                style={{
                  backgroundColor: ideBridgeConnected ? '#10B981' : '#71717A',
                }}
              />
              <span className="truncate">
                {ideBridgeConnected
                  ? `${ideBridgeName} · Connected`
                  : 'IDE Bridge · Offline'}
              </span>
            </span>
            {ideBridgeConnected ? (
              <span className="inline-flex shrink-0 items-center gap-1">
                {lastPushSnapshotId && onUndoInIde && (
                  <button
                    type="button"
                    onClick={() => onUndoInIde(lastPushSnapshotId)}
                    className="morph-press inline-flex h-5 shrink-0 items-center rounded-[5px] bg-surface-input px-2 text-[11px] font-medium text-ink hover:bg-surface-hover"
                  >
                    Undo in IDE
                  </button>
                )}
                {onPushEditsToIde && (
                  <button
                    type="button"
                    onClick={onPushEditsToIde}
                    className="morph-press inline-flex h-5 shrink-0 items-center rounded-[5px] bg-[#10B981]/15 px-2 text-[11px] font-medium text-[var(--morph-emerald-fg)] hover:bg-[#10B981]/25 tabular-nums"
                  >
                    Push {activeEditsCount} edit{activeEditsCount === 1 ? '' : 's'}
                  </button>
                )}
              </span>
            ) : (
              onOpenIdeConnect && (
                <button
                  type="button"
                  onClick={onOpenIdeConnect}
                  className="morph-press inline-flex h-5 shrink-0 items-center rounded-[5px] bg-surface-input px-2 text-[11px] font-medium text-ink hover:bg-surface-hover"
                >
                  Connect
                </button>
              )
            )}
          </div>
        </>
      )}
    </MorphWindowFrame>
  );
});
