import React, { useEffect, useRef, useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpCircle,
  Bold,
  Braces,
  ChevronDown,
  ChevronUp,
  Code2,
  Columns2,
  Copy,
  Diamond,
  Droplet,
  EyeOff,
  Grid2x2,
  GripVertical,
  Layers,
  Link2,
  Maximize2,
  MessageSquare,
  Mic,
  Palette,
  PanelLeft,
  PanelRight,
  Pipette,
  RotateCcw,
  Scan,
  Send,
  Sliders,
  Sparkles,
  Square,
  Trash2,
  Type,
  Unlink2,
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
import { SHADOW_PRESETS } from '../../utils/tailwindMapper';
import { getContrastRatio } from '../../utils/contrast';
import { ModeSwitcher } from './ModeSwitcher';
import { DevPanel } from './panels/DevPanel';
import { AnnotatePanel } from './panels/AnnotatePanel';
import { MotionPanel } from './panels/MotionPanel';
import { AiLayoutPanel } from './panels/AiLayoutPanel';
import type { AiTasteProfile } from '../../utils/antiSlop';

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
  activeProposalId: string | null;
  analyzingLayout: boolean;
  tasteProfile: AiTasteProfile;
  onChangeTaste: (next: AiTasteProfile) => void;
  onAnalyzePage: (intent?: 'analyze' | 'remove-slop' | 'relayout') => void;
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

function stepCssValue(raw: string, delta: number, min = 0, fallbackUnit = 'px'): string {
  const m = raw.trim().match(/^(-?\d+(?:\.\d+)?)([a-z%]*)$/i);
  if (!m) {
    const start = Math.max(min, delta);
    return `${start}${fallbackUnit}`;
  }
  const num = parseFloat(m[1]);
  const unit = m[2] || fallbackUnit;
  const next = Math.max(min, Math.round((num + delta) * 100) / 100);
  return `${next}${unit}`;
}

function cssColorToHex(color: string): string {
  const c = color.trim();
  if (/^#[0-9a-fA-F]{6}$/.test(c)) return c;
  if (/^#[0-9a-fA-F]{3}$/.test(c)) {
    return `#${c[1]}${c[1]}${c[2]}${c[2]}${c[3]}${c[3]}`;
  }
  const m = c.match(/^rgba?\((\d+),\s*(\d+),\s*(\d+)/);
  if (m) {
    const toHex = (n: string) => Math.max(0, Math.min(255, parseInt(n, 10))).toString(16).padStart(2, '0');
    return `#${toHex(m[1])}${toHex(m[2])}${toHex(m[3])}`;
  }
  return '#000000';
}

const ScrubLabel: React.FC<{
  label: React.ReactNode;
  value: string;
  min?: number;
  unit?: string;
  onChange: (next: string) => void;
  title?: string;
}> = ({ label, value, min = 0, unit = 'px', onChange, title }) => {
  const startScrub = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const baseVal = value;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const step = ev.shiftKey ? 5 : 1;
      const delta = Math.round(dx / 3) * step;
      onChange(stepCssValue(baseVal, delta, min, unit));
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  return (
    <span
      onPointerDown={startScrub}
      title={title || 'Drag horizontally to scrub value'}
      className="cursor-ew-resize select-none text-[10px] text-ink-subtle hover:text-figma-blue"
    >
      {label}
    </span>
  );
};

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
  activeProposalId,
  analyzingLayout,
  tasteProfile,
  onChangeTaste,
  onAnalyzePage,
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
  const [tab, setTab] = useState<'design' | 'layout' | 'queue'>('design');
  const [collapsed, setCollapsed] = useState(false);
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    frame: true,
    style: true,
    effects: true,
    typography: true,
  });
  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  const [linkPadding, setLinkPadding] = useState(false);
  const [linkMargin, setLinkMargin] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [commentDraft, setCommentDraft] = useState('');
  const [desktopWide, setDesktopWide] = useState(() => window.innerWidth >= 1440);
  const panelWidth = compactMode ? 216 : desktopWide ? 288 : 268;
  const [pos, setPos] = useState(() => ({
    x:
      dockSide === 'center'
        ? Math.max(8, Math.round((window.innerWidth - panelWidth) / 2))
        : dockSide === 'right'
        ? Math.max(12, window.innerWidth - panelWidth - 12)
        : 12,
    y: 12,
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
      const nx = Math.max(8, Math.min(window.innerWidth - 276, dragStart.current.px + (ev.clientX - dragStart.current.mx)));
      const ny = Math.max(8, Math.min(window.innerHeight - 60, dragStart.current.py + (ev.clientY - dragStart.current.my)));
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

  const getVal = (prop: string, fallback = ''): string => {
    if (activeEdit?.overrides[prop] !== undefined) return activeEdit.overrides[prop];
    if (!selectedNode) return fallback;
    const b = selectedNode.computedBox;
    switch (prop) {
      case 'width': return b.width;
      case 'height': return b.height;
      case 'display': return b.display;
      case 'flexDirection': return b.flexDirection;
      case 'justifyContent': return b.justifyContent;
      case 'alignItems': return b.alignItems;
      case 'gap': return b.gap;
      case 'paddingTop': return b.padding.top;
      case 'paddingRight': return b.padding.right;
      case 'paddingBottom': return b.padding.bottom;
      case 'paddingLeft': return b.padding.left;
      case 'marginTop': return b.margin.top;
      case 'marginRight': return b.margin.right;
      case 'marginBottom': return b.margin.bottom;
      case 'marginLeft': return b.margin.left;
      case 'backgroundColor': return b.backgroundColor;
      case 'color': return b.color;
      case 'borderRadius': return b.borderRadius;
      case 'borderWidth': return b.borderWidth;
      case 'boxShadow': return b.boxShadow;
      case 'opacity': return b.opacity;
      case 'fontSize': return b.fontSize;
      case 'fontWeight': return b.fontWeight;
      case 'lineHeight': return b.lineHeight;
      case 'letterSpacing': return b.letterSpacing;
      default: return fallback;
    }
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

  const handleNumericKeyDown = (
    prop: string,
    currentVal: string,
    e: React.KeyboardEvent<HTMLInputElement>,
    options?: { min?: number; step?: number; unit?: string; boxGroup?: { group: 'padding' | 'margin'; linked: boolean } }
  ) => {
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
    const EyeDropperCtor = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } })
      .EyeDropper;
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
      (window as unknown as { SpeechRecognition?: new () => unknown; webkitSpeechRecognition?: new () => unknown })
        .SpeechRecognition ||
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
      style={isMobileViewport ? { left: 8, right: 8, bottom: 64 } : { left: pos.x, top: pos.y, width: panelWidth }}
      className={`morph-surface morph-enter fixed z-[2147483645] flex flex-col overflow-hidden rounded-xl border border-surface-border bg-surface/95 text-ink backdrop-blur-md transition-opacity duration-150 ${
        isScrolling ? 'pointer-events-none opacity-25' : 'pointer-events-auto opacity-100'
      } ${
        isMobileViewport ? 'max-h-[40vh]' : 'max-h-[calc(100vh-88px)]'
      }`}
    >
      {/* Draggable Studio Header */}
      <div
        onMouseDown={startDrag}
        className="flex cursor-grab items-center justify-between border-b border-surface-border px-3 py-2.5 active:cursor-grabbing"
      >
        <div className="flex min-w-0 items-center gap-2">
          <GripVertical className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />
          <Diamond className="h-3 w-3 shrink-0 fill-figma-violet text-figma-violet" />
          <span className="truncate text-[12px] font-semibold tracking-[-0.01em] text-ink">
            {selectedNode ? selectedNode.componentName : 'Morph Studio'}
          </span>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {onSwitchToLens && (
            <button
              type="button"
              onClick={onSwitchToLens}
              title="Switch to Visual Lens & Spotlight (design.md, Grab, Audit)"
              className="inline-flex items-center gap-1 rounded-md border border-blue-500/35 bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-sky-400 whitespace-nowrap transition hover:bg-blue-500/20"
            >
              <Sparkles className="h-2.5 w-2.5" />
              <span>Visual Lens</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setAutoPeek((p) => !p)}
            aria-label="Auto-Peek on scroll"
            title={autoPeek ? 'Auto-Peek ON (dims dock while scrolling)' : 'Auto-Peek OFF'}
            className={`hidden rounded-md p-1 transition hover:bg-surface-hover hover:text-ink sm:inline-flex ${
              autoPeek ? 'text-sky-400' : 'text-ink-subtle'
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
          <div className="flex items-center justify-center border-b border-surface-border px-2 py-1">
            <ModeSwitcher mode={studioMode} onChangeMode={onChangeStudioMode} compact />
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
                activeProposalId={activeProposalId}
                analyzing={analyzingLayout}
                tasteProfile={tasteProfile}
                onChangeTaste={onChangeTaste}
                onAnalyzePage={onAnalyzePage}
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

          {/* Figma-style Tab Bar */}
          <div className="grid grid-cols-3 gap-1 border-b border-surface-border bg-surface-elevated/40 p-1.5">
            <button
              type="button"
              onClick={() => setTab('design')}
              className={`flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-medium transition ${
                tab === 'design' ? 'bg-surface-input text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Sliders className="h-3 w-3" />
              Design
            </button>
            <button
              type="button"
              onClick={() => setTab('layout')}
              className={`flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-medium transition ${
                tab === 'layout' ? 'bg-surface-input text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Layers className="h-3 w-3" />
              Layout
            </button>
            <button
              type="button"
              onClick={() => setTab('queue')}
              className={`flex items-center justify-center gap-1 rounded-md py-1 text-[11px] font-medium whitespace-nowrap transition ${
                tab === 'queue' ? 'bg-surface-input text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <span>{activeCount > 0 ? `Edits · ${activeCount}` : 'Edits'}</span>
            </button>
          </div>

          {/* Inspector Body */}
          <div className="flex-1 divide-y divide-surface-border overflow-y-auto">
            {tab === 'queue' ? (
              <div className="space-y-1.5 p-2.5">
                {stackEdits.length > 0 && (
                  <div className="mb-1 flex items-center justify-between text-[10px] text-ink-subtle">
                    <span>Edit Stack (Latest First)</span>
                    <button
                      type="button"
                      onClick={onClearAllEdits}
                      className="rounded px-1.5 py-0.5 text-[9px] font-medium text-figma-red hover:bg-figma-red/15"
                    >
                      Clear All
                    </button>
                  </div>
                )}
                {stackEdits.length === 0 ? (
                  <p className="py-8 text-center text-[11px] text-ink-subtle">No edits recorded yet.</p>
                ) : (
                  stackEdits.map((ed, idx) => (
                    <div
                      key={ed.id}
                      className="flex items-start justify-between gap-2 rounded-lg border border-surface-border bg-surface-elevated p-2 transition hover:border-figma-blue/50"
                    >
                      <div className="flex min-w-0 items-start gap-2">
                        <input
                          type="checkbox"
                          checked={ed.enabled}
                          onChange={() => onToggleEditEnabled(ed.id)}
                          aria-label={`Toggle ${ed.target.component_name}`}
                          className="mt-0.5 accent-figma-blue"
                        />
                        <button
                          type="button"
                          onClick={() => onSelectEdit(ed.vreId)}
                          className="min-w-0 text-left focus-visible:outline-none focus-visible:underline"
                        >
                          <div className="flex items-center gap-1 truncate font-mono text-[11px] font-semibold text-figma-violet">
                            <Diamond className="h-2.5 w-2.5 shrink-0 fill-current" />
                            <span className="truncate">{ed.target.component_name}</span>
                            {idx === 0 && (
                              <span className="rounded bg-figma-blue/20 px-1 text-[8px] font-bold text-figma-blue">
                                TOP
                              </span>
                            )}
                          </div>
                          <div className="truncate text-[10px] text-ink-muted">
                            {ed.deleted ? 'Deleted · ' : ''}
                            {ed.textDelta ? 'Text · ' : ''}
                            {ed.styleDeltas.length} style{ed.styleDeltas.length === 1 ? '' : 's'}
                            {ed.motionSpec ? ' · Motion' : ''}
                            {ed.layoutReorder ? ' · Reorder' : ''}
                          </div>
                          {ed.userIntentNote && (
                            <div className="mt-0.5 line-clamp-1 text-[10px] italic text-ink-subtle">
                              "{ed.userIntentNote}"
                            </div>
                          )}
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={() => onRemoveEdit(ed.id)}
                        title="Delete this edit"
                        className="shrink-0 rounded p-1 text-ink-subtle hover:bg-figma-red/15 hover:text-figma-red"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))
                )}
              </div>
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
                    onClick={() => onAnalyzePage('analyze')}
                    className="rounded-lg border border-surface-border bg-surface-elevated px-2.5 py-1.5 text-[11px] font-medium text-ink transition hover:bg-surface-hover"
                  >
                    Page Audit
                  </button>
                </div>
              </div>
            ) : tab === 'design' ? (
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
                {/* Inline Text Content */}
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

                {/* Frame: X, Y, W, H + Quick Sizing Pills */}
                <div className="space-y-2 p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                      <Maximize2 className="h-3 w-3 text-ink-subtle" />
                      <span>Frame</span>
                    </div>
                    <div className="flex items-center gap-1">
                      {[
                        { label: 'Auto', val: 'auto' },
                        { label: '100%', val: '100%' },
                        { label: 'Fit', val: 'fit-content' },
                      ].map((p) => (
                        <button
                          key={p.label}
                          type="button"
                          onClick={() => onStyleChange('width', p.val)}
                          title={`Set width: ${p.val}`}
                          className={`rounded px-1.5 py-0.5 text-[9px] font-medium transition ${
                            getVal('width') === p.val
                              ? 'bg-figma-blue text-white'
                              : 'bg-surface-input text-ink-subtle hover:text-ink'
                          }`}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-1.5">
                    <div className="flex items-center rounded-md bg-surface-input px-2 py-1">
                      <span className="w-4 text-[10px] text-ink-subtle">X</span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {Math.round(selectedNode.computedBox.rect.left)}
                      </span>
                    </div>
                    <div className="flex items-center rounded-md bg-surface-input px-2 py-1">
                      <span className="w-4 text-[10px] text-ink-subtle">Y</span>
                      <span className="font-mono text-[11px] text-ink-muted">
                        {Math.round(selectedNode.computedBox.rect.top)}
                      </span>
                    </div>
                    <label className="flex items-center gap-1 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue">
                      <ScrubLabel
                        label="W"
                        value={getVal('width')}
                        onChange={(v) => onStyleChange('width', v)}
                        title="Drag horizontally to scrub width"
                      />
                      <input
                        type="text"
                        value={getVal('width')}
                        onChange={(e) => onStyleChange('width', e.target.value)}
                        onKeyDown={(e) => handleNumericKeyDown('width', getVal('width'), e)}
                        className="w-full bg-transparent font-mono text-[11px] text-ink outline-none"
                      />
                    </label>
                    <label className="flex items-center gap-1 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue">
                      <ScrubLabel
                        label="H"
                        value={getVal('height')}
                        onChange={(v) => onStyleChange('height', v)}
                        title="Drag horizontally to scrub height"
                      />
                      <input
                        type="text"
                        value={getVal('height')}
                        onChange={(e) => onStyleChange('height', e.target.value)}
                        onKeyDown={(e) => handleNumericKeyDown('height', getVal('height'), e)}
                        className="w-full bg-transparent font-mono text-[11px] text-ink outline-none"
                      />
                    </label>
                  </div>

                  {/* Corner Radius & Opacity */}
                  <div className="grid grid-cols-2 gap-1.5">
                    <label
                      title="Corner Radius (Drag icon or ↑/↓ to adjust)"
                      className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
                    >
                      <ScrubLabel
                        label={<Scan className="h-3 w-3 shrink-0" />}
                        value={getVal('borderRadius', '0px')}
                        onChange={(v) => onStyleChange('borderRadius', v)}
                        title="Drag horizontally to scrub border radius"
                      />
                      <input
                        type="text"
                        value={getVal('borderRadius', '0px')}
                        onChange={(e) => onStyleChange('borderRadius', e.target.value)}
                        onKeyDown={(e) => handleNumericKeyDown('borderRadius', getVal('borderRadius', '0px'), e)}
                        className="w-full bg-transparent font-mono text-[11px] text-ink outline-none"
                      />
                    </label>
                    <label
                      title="Opacity (0 - 1)"
                      className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
                    >
                      <Droplet className="h-3 w-3 shrink-0 text-ink-subtle" />
                      <input
                        type="number"
                        min={0}
                        max={1}
                        step={0.05}
                        value={getVal('opacity', '1')}
                        onChange={(e) => onStyleChange('opacity', e.target.value)}
                        className="w-full bg-transparent font-mono text-[11px] text-ink outline-none"
                      />
                    </label>
                  </div>
                </div>

                {/* Fill & Text Color Swatches + WCAG Contrast Badge + Eyedropper */}
                <div className="space-y-2 p-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                      <Palette className="h-3 w-3 text-ink-subtle" />
                      <span>Fill &amp; Stroke</span>
                    </div>
                    {contrast && (
                      <span
                        title={`WCAG contrast ratio: ${contrast.ratio}:1`}
                        className={`font-mono text-[10px] font-semibold tabular-nums ${
                          contrast.label === 'Fail' ? 'text-figma-red' : 'text-figma-green'
                        }`}
                      >
                        {contrast.ratio}:1 · {contrast.label}
                      </span>
                    )}
                  </div>
                  {[
                    { label: 'Fill', prop: 'backgroundColor' },
                    { label: 'Text', prop: 'color' },
                  ].map(({ label, prop }) => {
                    const val = getVal(prop);
                    return (
                      <div key={prop} className="flex items-center gap-1.5">
                        <span className="w-7 shrink-0 text-[10px] text-ink-subtle">{label}</span>
                        <div className="flex min-w-0 flex-1 items-center gap-1 rounded-md bg-surface-input px-1.5 py-1 focus-within:ring-1 focus-within:ring-figma-blue">
                          <label className="relative h-4 w-4 shrink-0 cursor-pointer overflow-hidden rounded border border-surface-border">
                            <input
                              type="color"
                              value={cssColorToHex(val)}
                              onChange={(e) => onStyleChange(prop, e.target.value)}
                              className="absolute -inset-1 h-6 w-6 cursor-pointer border-0 bg-transparent p-0"
                            />
                          </label>
                          <input
                            type="text"
                            value={val}
                            onChange={(e) => onStyleChange(prop, e.target.value)}
                            className="min-w-0 flex-1 bg-transparent font-mono text-[10px] text-ink outline-none"
                          />
                          {hasEyeDropper && (
                            <button
                              type="button"
                              onClick={() => handleEyedropper(prop)}
                              title="Pick color from page"
                              className="shrink-0 rounded p-0.5 text-ink-subtle hover:text-figma-blue"
                            >
                              <Pipette className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <div className="flex items-center gap-1.5">
                    <span className="w-8 text-[10px] text-ink-subtle">Border</span>
                    <input
                      type="text"
                      value={getVal('borderWidth', '0px')}
                      onChange={(e) => onStyleChange('borderWidth', e.target.value)}
                      onKeyDown={(e) => handleNumericKeyDown('borderWidth', getVal('borderWidth', '0px'), e)}
                      className="flex-1 rounded-md bg-surface-input px-2 py-1 font-mono text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                    />
                  </div>
                  {designTokens.filter((t) => t.category === 'color').length > 0 && (
                    <div className="space-y-1 pt-1">
                      <div className="flex items-center justify-between text-[9px] font-semibold uppercase tracking-wider text-ink-subtle">
                        <span>Page Tokens</span>
                        <span>Click: Fill · Shift: Text</span>
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {designTokens
                          .filter((t) => t.category === 'color')
                          .slice(0, 12)
                          .map((tok) => (
                            <button
                              key={tok.name}
                              type="button"
                              title={`${tok.name}: ${tok.value}`}
                              onClick={(e) =>
                                onStyleChange(e.shiftKey ? 'color' : 'backgroundColor', `var(${tok.name})`)
                              }
                              className="h-4 w-4 rounded border border-surface-border transition hover:scale-110"
                              style={{ background: tok.value }}
                            />
                          ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Effects (Drop Shadow) — hidden in Compact Mode */}
                {!compactMode && (
                  <div className="space-y-1.5 p-3">
                    <button
                      type="button"
                      onClick={() => toggleSection('effects')}
                      className="flex w-full items-center justify-between text-[10px] font-semibold text-ink-muted hover:text-ink"
                    >
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="h-3 w-3 text-ink-subtle" />
                        <span>Effects</span>
                      </span>
                      {openSections.effects ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                    </button>
                    {openSections.effects && (
                      <div className="grid grid-cols-6 gap-1">
                        {SHADOW_PRESETS.map((p) => (
                          <button
                            key={p.label}
                            type="button"
                            onClick={() => onStyleChange('boxShadow', p.css)}
                            className={`rounded py-1 text-[10px] font-medium transition ${
                              getVal('boxShadow') === p.css
                                ? 'bg-figma-blue text-white'
                                : 'bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink'
                            }`}
                          >
                            {p.label}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Typography + Google Fonts Previewer */}
                <div className="space-y-1.5 p-3">
                  <button
                    type="button"
                    onClick={() => toggleSection('typography')}
                    className="flex w-full items-center justify-between text-[10px] font-semibold text-ink-muted hover:text-ink"
                  >
                    <span className="flex items-center gap-1.5">
                      <Type className="h-3 w-3 text-ink-subtle" />
                      <span>Typography</span>
                    </span>
                    {openSections.typography ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                  </button>
                  {openSections.typography && (
                    <>
                  <select
                    value={getVal('fontFamily', '')}
                    onChange={(e) => {
                      const font = e.target.value;
                      if (font) {
                        onLoadFont(font);
                        onStyleChange('fontFamily', `'${font}', sans-serif`);
                      }
                    }}
                    className="w-full rounded-md bg-surface-input px-2 py-1 text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                  >
                    <option value="">Font Family (Current)</option>
                    {['Plus Jakarta Sans', 'Manrope', 'DM Sans', 'JetBrains Mono', 'Inter'].map((f) => (
                      <option key={f} value={f} className="bg-surface text-ink">
                        {f}
                      </option>
                    ))}
                  </select>
                  <div className="grid grid-cols-2 gap-1.5">
                    <label
                      title="Font Size (↑/↓ to adjust)"
                      className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
                    >
                      <span className="text-[9px] font-semibold text-ink-subtle">Sz</span>
                      <input
                        type="text"
                        value={getVal('fontSize')}
                        onChange={(e) => onStyleChange('fontSize', e.target.value)}
                        onKeyDown={(e) => handleNumericKeyDown('fontSize', getVal('fontSize'), e, { min: 6 })}
                        className="w-full bg-transparent font-mono text-[10px] text-ink outline-none"
                      />
                    </label>
                    <label
                      title="Font Weight"
                      className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
                    >
                      <Bold className="h-3 w-3 shrink-0 text-ink-subtle" />
                      <select
                        value={getVal('fontWeight', '400')}
                        onChange={(e) => onStyleChange('fontWeight', e.target.value)}
                        className="w-full bg-transparent py-0.5 font-mono text-[10px] leading-none text-ink outline-none"
                      >
                        {['300', '400', '500', '600', '700', '800'].map((w) => (
                          <option key={w} value={w} className="bg-surface text-ink">
                            {w}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="col-span-2 grid grid-cols-4 gap-1">
                      {[
                        { val: 'left', Icon: AlignLeft, label: 'Align Left' },
                        { val: 'center', Icon: AlignCenter, label: 'Align Center' },
                        { val: 'right', Icon: AlignRight, label: 'Align Right' },
                        { val: 'justify', Icon: AlignJustify, label: 'Justify' },
                      ].map(({ val, Icon, label }) => (
                        <button
                          key={val}
                          type="button"
                          onClick={() => onStyleChange('textAlign', val)}
                          title={label}
                          className={`flex items-center justify-center rounded py-1 transition ${
                            getVal('textAlign') === val
                              ? 'bg-figma-blue text-white'
                              : 'bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink'
                          }`}
                        >
                          <Icon className="h-3 w-3" />
                        </button>
                      ))}
                    </div>
                    {!compactMode && (
                      <>
                        <label
                          title="Line Height"
                          className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
                        >
                          <span className="text-[9px] font-semibold text-ink-subtle">LH</span>
                          <input
                            type="text"
                            value={getVal('lineHeight')}
                            onChange={(e) => onStyleChange('lineHeight', e.target.value)}
                            className="w-full bg-transparent font-mono text-[10px] text-ink outline-none"
                          />
                        </label>
                        <label
                          title="Letter Spacing"
                          className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
                        >
                          <span className="text-[9px] font-semibold text-ink-subtle">LS</span>
                          <input
                            type="text"
                            value={getVal('letterSpacing')}
                            onChange={(e) => onStyleChange('letterSpacing', e.target.value)}
                            className="w-full bg-transparent font-mono text-[10px] text-ink outline-none"
                          />
                        </label>
                      </>
                    )}
                  </div>
                    </>
                  )}
                </div>
              </>
            ) : (
              /* Layout Tab (Auto Layout + Spacing) */
              <>
                <div className="space-y-2 p-3">
                  <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                    <Layers className="h-3 w-3 text-ink-subtle" />
                    <span>Auto Layout</span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { val: 'block', label: 'Block', Icon: Square },
                      { val: 'flex', label: 'Flex', Icon: Columns2 },
                      { val: 'grid', label: 'Grid', Icon: Grid2x2 },
                      { val: 'none', label: 'Hide', Icon: EyeOff },
                    ].map(({ val, label, Icon }) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => onStyleChange('display', val)}
                        title={label}
                        className={`flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[9px] font-medium transition ${
                          getVal('display') === val
                            ? 'bg-figma-blue text-white'
                            : 'bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink'
                        }`}
                      >
                        <Icon className="h-3 w-3" />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>

                  {getVal('display').includes('flex') && (
                    <div className="space-y-2 pt-1">
                      <div className="flex items-center justify-between gap-1.5">
                        <div className="flex gap-1">
                          {[
                            { v: 'row', Icon: ArrowRight, title: 'Row' },
                            { v: 'column', Icon: ArrowDown, title: 'Column' },
                            { v: 'row-reverse', Icon: ArrowLeft, title: 'Row Reverse' },
                            { v: 'column-reverse', Icon: ArrowUp, title: 'Column Reverse' },
                          ].map(({ v, Icon, title }) => (
                            <button
                              key={v}
                              type="button"
                              title={title}
                              onClick={() => onStyleChange('flexDirection', v)}
                              className={`rounded p-1.5 transition ${
                                getVal('flexDirection', 'row') === v
                                  ? 'bg-figma-blue text-white'
                                  : 'bg-surface-input text-ink-muted hover:text-ink'
                              }`}
                            >
                              <Icon className="h-3 w-3" />
                            </button>
                          ))}
                        </div>
                        <label
                          title="Flex Gap (↑/↓ to adjust)"
                          className="flex w-20 items-center gap-1 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
                        >
                          <span className="text-[9px] text-ink-subtle">Gap</span>
                          <input
                            type="text"
                            value={getVal('gap', '0px')}
                            onChange={(e) => onStyleChange('gap', e.target.value)}
                            onKeyDown={(e) => handleNumericKeyDown('gap', getVal('gap', '0px'), e)}
                            className="w-full bg-transparent font-mono text-[10px] text-ink outline-none"
                          />
                        </label>
                      </div>

                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-ink-subtle">Justify</span>
                        <div className="flex gap-1">
                          {[
                            { v: 'flex-start', Icon: AlignLeft, title: 'Start' },
                            { v: 'center', Icon: AlignCenter, title: 'Center' },
                            { v: 'flex-end', Icon: AlignRight, title: 'End' },
                            { v: 'space-between', Icon: AlignJustify, title: 'Space Between' },
                          ].map(({ v, Icon, title }) => (
                            <button
                              key={v}
                              type="button"
                              title={title}
                              onClick={() => onStyleChange('justifyContent', v)}
                              className={`rounded p-1 transition ${
                                getVal('justifyContent') === v
                                  ? 'bg-figma-blue text-white'
                                  : 'bg-surface-input text-ink-muted hover:text-ink'
                              }`}
                            >
                              <Icon className="h-3 w-3" />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Padding */}
                <div className="space-y-1.5 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-ink-muted">Padding</span>
                    <button
                      type="button"
                      onClick={() => setLinkPadding((l) => !l)}
                      title={linkPadding ? 'Unlink sides' : 'Link all 4 sides'}
                      className={`rounded p-1 transition ${
                        linkPadding ? 'bg-figma-blue/20 text-figma-blue' : 'text-ink-subtle hover:text-ink'
                      }`}
                    >
                      {linkPadding ? <Link2 className="h-3 w-3" /> : <Unlink2 className="h-3 w-3" />}
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { label: 'T', prop: 'paddingTop' },
                      { label: 'R', prop: 'paddingRight' },
                      { label: 'B', prop: 'paddingBottom' },
                      { label: 'L', prop: 'paddingLeft' },
                    ].map(({ label, prop }) => (
                      <label key={prop} className="flex flex-col gap-0.5">
                        <span className="text-center text-[9px] text-ink-subtle">{label}</span>
                        <input
                          type="text"
                          value={getVal(prop, '0px')}
                          onChange={(e) => handleBoxSideChange('padding', prop, e.target.value, linkPadding)}
                          onKeyDown={(e) =>
                            handleNumericKeyDown(prop, getVal(prop, '0px'), e, {
                              boxGroup: { group: 'padding', linked: linkPadding },
                            })
                          }
                          className="w-full rounded bg-surface-input px-1 py-1 text-center font-mono text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                        />
                      </label>
                    ))}
                  </div>
                </div>

                {/* Margin */}
                <div className="space-y-1.5 p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-semibold text-ink-muted">Margin</span>
                    <button
                      type="button"
                      onClick={() => setLinkMargin((l) => !l)}
                      title={linkMargin ? 'Unlink sides' : 'Link all 4 sides'}
                      className={`rounded p-1 transition ${
                        linkMargin ? 'bg-figma-blue/20 text-figma-blue' : 'text-ink-subtle hover:text-ink'
                      }`}
                    >
                      {linkMargin ? <Link2 className="h-3 w-3" /> : <Unlink2 className="h-3 w-3" />}
                    </button>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {[
                      { label: 'T', prop: 'marginTop' },
                      { label: 'R', prop: 'marginRight' },
                      { label: 'B', prop: 'marginBottom' },
                      { label: 'L', prop: 'marginLeft' },
                    ].map(({ label, prop }) => (
                      <label key={prop} className="flex flex-col gap-0.5">
                        <span className="text-center text-[9px] text-ink-subtle">{label}</span>
                        <input
                          type="text"
                          value={getVal(prop, '0px')}
                          onChange={(e) => handleBoxSideChange('margin', prop, e.target.value, linkMargin)}
                          onKeyDown={(e) =>
                            handleNumericKeyDown(prop, getVal(prop, '0px'), e, {
                              min: -999,
                              boxGroup: { group: 'margin', linked: linkMargin },
                            })
                          }
                          className="w-full rounded bg-surface-input px-1 py-1 text-center font-mono text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                        />
                      </label>
                    ))}
                  </div>
                </div>
              </>
            )}

            {/* React Props Snapshot + Tailwind Chips + Intent Note */}
            {selectedNode && tab !== 'queue' && (
              <div className="space-y-2.5 p-3">
                {!compactMode && Object.keys(selectedNode.propsSnapshot).length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                      <Braces className="h-3 w-3 text-figma-violet" />
                      <span>React Props</span>
                    </div>
                    <div className="max-h-20 space-y-0.5 overflow-y-auto rounded-md bg-surface-elevated p-2 font-mono text-[9px]">
                      {Object.entries(selectedNode.propsSnapshot).map(([k, v]) => (
                        <div key={k} className="flex items-baseline justify-between gap-2 truncate">
                          <span className="text-figma-violet">{k}</span>
                          <span className="truncate text-ink-muted">{JSON.stringify(v)}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {activeEdit && activeEdit.styleDeltas.length > 0 && (
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                        <Code2 className="h-3 w-3 text-figma-blue" />
                        <span>Tailwind</span>
                      </div>
                      <button
                        type="button"
                        onClick={onCopyTailwind}
                        className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-medium text-figma-blue hover:bg-figma-blue/15"
                      >
                        <Copy className="h-2.5 w-2.5" />
                        Copy All
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {activeEdit.styleDeltas.map((d) => (
                        <button
                          key={d.property}
                          type="button"
                          onClick={onCopyTailwind}
                          title="Click to copy Tailwind classes"
                          className="rounded bg-figma-blue/15 px-1.5 py-0.5 font-mono text-[9px] font-medium text-figma-blue hover:bg-figma-blue/25"
                        >
                          {d.tailwindSuggestion}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                      <MessageSquare className="h-3 w-3 text-ink-subtle" />
                      <span>Intent Note</span>
                    </div>
                    <button
                      type="button"
                      onClick={handleVoiceNote}
                      title="Voice-to-Intent (SpeechRecognition)"
                      className={`rounded p-1 transition ${
                        isListening ? 'animate-pulse bg-figma-red text-white' : 'text-ink-subtle hover:text-figma-blue'
                      }`}
                    >
                      <Mic className="h-3 w-3" />
                    </button>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {[
                      { label: 'Responsive', note: 'Make responsive on mobile' },
                      { label: 'Center', note: 'Center horizontally and vertically' },
                      { label: 'Hover Lift', note: 'Add smooth hover elevation' },
                      { label: 'Contrast', note: 'Improve text contrast & readability' },
                      { label: 'Glass', note: 'Apply subtle glassmorphism' },
                    ].map((chip) => (
                      <button
                        key={chip.label}
                        type="button"
                        onClick={() => {
                          const cur = activeEdit?.userIntentNote?.trim() ?? '';
                          const next = cur ? `${cur}; ${chip.note}` : chip.note;
                          onNoteChange(next);
                        }}
                        className="rounded bg-surface-input px-1.5 py-0.5 text-[9px] font-medium text-ink-muted transition hover:bg-figma-blue hover:text-white"
                      >
                        + {chip.label}
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Describe behavior or responsive intent..."
                    value={activeEdit?.userIntentNote ?? ''}
                    onChange={(e) => onNoteChange(e.target.value)}
                    className="w-full resize-none rounded-md bg-surface-input px-2 py-1.5 text-[11px] text-ink placeholder-ink-subtle outline-none focus:ring-1 focus:ring-figma-blue"
                  />
                </div>

                {/* Element Comments for AI Agent */}
                <div className="space-y-1.5 border-t border-surface-border pt-2.5">
                  <div className="text-[10px] font-semibold text-ink-muted">
                    Comments ({activeEdit?.comments?.length ?? 0})
                  </div>
                  {activeEdit?.comments && activeEdit.comments.length > 0 && (
                    <div className="max-h-24 space-y-1 overflow-y-auto">
                      {activeEdit.comments.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-start justify-between gap-1.5 rounded bg-surface-elevated px-2 py-1 text-[10px] text-ink-muted"
                        >
                          <span className="break-words">{c.text}</span>
                          <button
                            type="button"
                            onClick={() => onRemoveComment(c.id)}
                            className="shrink-0 text-ink-subtle hover:text-figma-red"
                          >
                            <Trash2 className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                  <div className="flex items-center gap-1">
                    <input
                      type="text"
                      placeholder="Add comment for agent..."
                      value={commentDraft}
                      onChange={(e) => setCommentDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && commentDraft.trim()) {
                          onAddComment(commentDraft.trim());
                          setCommentDraft('');
                        }
                      }}
                      className="flex-1 rounded-md bg-surface-input px-2 py-1 text-[10px] text-ink placeholder-ink-subtle outline-none focus:ring-1 focus:ring-figma-blue"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!commentDraft.trim()) return;
                        onAddComment(commentDraft.trim());
                        setCommentDraft('');
                      }}
                      className="rounded-md bg-figma-blue p-1 text-white hover:bg-figma-blueHover"
                    >
                      <Send className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Shortcut Tip Footer (hidden in Compact Mode) */}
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
