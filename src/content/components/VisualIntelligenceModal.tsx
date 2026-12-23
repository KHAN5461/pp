import React, { useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Code2,
  Command,
  EyeOff,
  FileCode2,
  FileJson2,
  GitCompare,
  GripVertical,
  LayoutGrid,
  Maximize2,
  Minimize2,
  Moon,
  PanelLeft,
  PanelRight,
  Pipette,
  RefreshCw,
  SlidersHorizontal,
  Sun,
  Undo2,
  X,
} from 'lucide-react';
import type { ScanDiffSummary } from '../../utils/scanDiff';
import { MorphLogo } from '../../components/MorphLogo';
import type {
  DesignToken,
  FiberNodeInfo,
  QuickActionKind,
  VisualAuditIssue,
  VisualScanSnapshot,
} from '../../types/editor';
import { downloadFile } from '../../utils/download';
import {
  generateIdeatedLayouts,
  generateMotionChoreography,
  synthesizeCssVariables,
  synthesizeDesignMd,
  type IdeatedLayoutConcept,
  type MotionChoreographyItem,
  type ThemeRemixOption,
  type VisionFilterOption,
} from '../../utils/visualAnalyzer';
import { createZipBlob } from '../../utils/zipPackager';
import type { DeepScanReport } from '../../utils/deepScan';
import {
  buildAiUxJsonPrompt,
  scanComponentInventory,
  scanUxStructure,
} from '../../utils/uxTaxonomy';
import { clampInspectorWidth, type HoverHighlightTarget } from '../../utils/hoverHighlight';
import {
  LENS_PILLARS,
  getDefaultActionForPillar,
  resolveLensPillar,
  type LensPillarId,
} from '../lensRegistry';
import {
  AiLayoutTab,
  AssetsTab,
  DesignMdTab,
  GrabComponentTab,
  MotionFlowTab,
  PageAuditTab,
  ThemeRemixTab,
} from './lens-tabs';

interface VisualIntelligenceModalProps {
  activeAction: QuickActionKind;
  snapshot: VisualScanSnapshot;
  deepScan?: DeepScanReport | null;
  scanScore?: number | null;
  scanScoreDelta?: number | null;
  scanDiff?: ScanDiffSummary | null;
  scanSynced?: boolean;
  scanError?: string | null;
  designTokens: DesignToken[];
  grabbedNode: FiberNodeInfo | null;
  liveCssDiff: string;
  activePreviewId: string | null;
  activeThemeRemixId: string | null;
  activeVisionFilterId: VisionFilterOption['id'];
  viewportMode: 'full' | 'tablet' | 'mobile';
  appliedFixIds: string[];
  activeAuditIssueId: string | null;
  canUndo: boolean;
  showTabOrder: boolean;
  compareOriginal: boolean;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onUndo: () => void;
  onToggleTabOrder: () => void;
  onToggleCompare: () => void;
  onSelectTab: (action: QuickActionKind) => void;
  onStartPickMode: () => void;
  onGrabLandmark: (vreId: string) => void;
  onLocateElement: (vreId: string) => void;
  onHoverElement?: (target: HoverHighlightTarget | null) => void;
  onTweakElementStyle: (vreId: string, styles: Record<string, string>) => void;
  onApplyElementText: (vreId: string, text: string) => void;
  onResetElement: (vreId: string) => void;
  onExtractSvgAsset: (vreId: string) => void;
  onPreviewLayout: (concept: IdeatedLayoutConcept) => void;
  onSetViewportMode: (mode: 'full' | 'tablet' | 'mobile') => void;
  onClearPreview: () => void;
  onLocateIssue: (issue: VisualAuditIssue) => void;
  onApplyAuditFix: (issue: VisualAuditIssue) => void;
  onFixAllAuditIssues: (issues: VisualAuditIssue[]) => void;
  onPlayMotion: (item: MotionChoreographyItem) => void;
  onPlayAllMotion: (items: MotionChoreographyItem[]) => void;
  onApplyThemeRemix: (option: ThemeRemixOption) => void;
  onSelectVisionFilter: (visionId: VisionFilterOption['id']) => void;
  onRescan: () => void;
  onOpenStudio: () => void;
  onOpenCommandPalette?: () => void;
  onEditInStudio?: (vreId: string, quickFix?: Record<string, string>, label?: string) => void;
  onCopyText: (text: string, label: string) => void;
  onClose: () => void;
}

const PILLAR_ICONS: Record<LensPillarId, React.FC<{ className?: string }>> = {
  inspect: Pipette,
  system: FileCode2,
  audit: CheckCircle2,
  remix: LayoutGrid,
};

const PREFS_KEY = 'morph_lens_inspector_prefs';

interface InspectorPrefs {
  side: 'left' | 'right';
  wide: boolean;
  customWidth?: number;
}

function loadInspectorPrefs(): InspectorPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return { side: 'right', wide: false };
    const parsed = JSON.parse(raw) as { side?: string; wide?: boolean; customWidth?: number };
    return {
      side: parsed.side === 'left' ? 'left' : 'right',
      wide: Boolean(parsed.wide),
      customWidth: typeof parsed.customWidth === 'number' ? parsed.customWidth : undefined,
    };
  } catch {
    return { side: 'right', wide: false };
  }
}

export const VisualIntelligenceModal: React.FC<VisualIntelligenceModalProps> = ({
  activeAction,
  snapshot,
  deepScan = null,
  scanScore = null,
  scanScoreDelta = null,
  scanDiff = null,
  scanSynced = false,
  scanError = null,
  designTokens,
  grabbedNode,
  liveCssDiff,
  activePreviewId,
  activeThemeRemixId,
  activeVisionFilterId,
  viewportMode,
  appliedFixIds,
  activeAuditIssueId,
  canUndo,
  showTabOrder,
  compareOriginal,
  theme = 'dark',
  onToggleTheme,
  onUndo,
  onToggleTabOrder,
  onToggleCompare,
  onSelectTab,
  onStartPickMode,
  onGrabLandmark,
  onLocateElement,
  onHoverElement,
  onTweakElementStyle,
  onApplyElementText,
  onResetElement,
  onExtractSvgAsset,
  onPreviewLayout,
  onSetViewportMode,
  onClearPreview,
  onLocateIssue,
  onApplyAuditFix,
  onFixAllAuditIssues,
  onPlayMotion,
  onPlayAllMotion,
  onApplyThemeRemix,
  onSelectVisionFilter,
  onRescan,
  onOpenStudio,
  onOpenCommandPalette,
  onEditInStudio,
  onCopyText,
  onClose,
}) => {
  const [motionFormat, setMotionFormat] = useState<'framer' | 'css'>('framer');
  const [prefs, setPrefs] = useState(() => loadInspectorPrefs());
  const [collapsed, setCollapsed] = useState(false);
  const [autoPeek, setAutoPeek] = useState(true);
  const [isScrolling, setIsScrolling] = useState(false);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );

  const computePanelWidth = (p: InspectorPrefs) => {
    if (typeof window === 'undefined') return 392;
    const base = p.customWidth ?? (p.wide ? 600 : window.innerWidth >= 1440 ? 412 : 384);
    return clampInspectorWidth(base, window.innerWidth);
  };

  const panelWidth = computePanelWidth(prefs);

  const [pos, setPos] = useState(() => {
    const initialPrefs = loadInspectorPrefs();
    const w = computePanelWidth(initialPrefs);
    return {
      x:
        typeof window === 'undefined'
          ? 24
          : initialPrefs.side === 'left'
          ? 14
          : Math.max(14, window.innerWidth - w - 14),
      y: 16,
    };
  });

  const dragStart = useRef<{ mx: number; my: number; px: number; py: number } | null>(null);
  const resizeStart = useRef<{ mx: number; w: number; px: number; side: 'left' | 'right' } | null>(null);

  const persistPrefs = (next: InspectorPrefs) => {
    setPrefs(next);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const snapDock = (side: 'left' | 'right', nextWide = prefs.wide) => {
    const nextPrefs: InspectorPrefs = { side, wide: nextWide, customWidth: prefs.customWidth };
    const w = computePanelWidth(nextPrefs);
    persistPrefs(nextPrefs);
    setPos({
      x: side === 'left' ? 14 : Math.max(14, window.innerWidth - w - 14),
      y: 16,
    });
  };

  const toggleWide = () => {
    const nextWide = !prefs.wide;
    const nextPrefs: InspectorPrefs = { side: prefs.side, wide: nextWide, customWidth: undefined };
    const w = computePanelWidth(nextPrefs);
    persistPrefs(nextPrefs);
    setPos((p) => ({
      x:
        prefs.side === 'right'
          ? Math.max(14, window.innerWidth - w - 14)
          : Math.min(p.x, Math.max(14, window.innerWidth - w - 14)),
      y: p.y,
    }));
  };

  const startResize = (e: React.PointerEvent) => {
    if (isMobileViewport) return;
    e.preventDefault();
    e.stopPropagation();
    const startWidth = panelWidth;
    const startX = pos.x;
    const startClientX = e.clientX;
    const side = prefs.side;
    resizeStart.current = { mx: startClientX, w: startWidth, px: startX, side };

    let latestWidth = startWidth;
    const onMove = (ev: PointerEvent) => {
      if (!resizeStart.current) return;
      const dx = ev.clientX - startClientX;
      const desired = side === 'right' ? startWidth - dx : startWidth + dx;
      const nextWidth = clampInspectorWidth(desired, window.innerWidth);
      latestWidth = nextWidth;
      const deltaW = nextWidth - startWidth;
      setPrefs((prev) => ({ ...prev, customWidth: nextWidth }));
      if (side === 'right') {
        const nextX = Math.max(8, startX - deltaW);
        setPos((p) => ({ ...p, x: nextX }));
      }
    };
    const onUp = () => {
      resizeStart.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      persistPrefs({ side, wide: latestWidth >= 520, customWidth: latestWidth });
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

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
    const onResize = () => {
      setIsMobileViewport(window.innerWidth < 640);
      const w = computePanelWidth(prefs);
      setPos((p) => ({
        x:
          prefs.side === 'right'
            ? Math.max(14, window.innerWidth - w - 14)
            : Math.min(Math.max(14, p.x), Math.max(14, window.innerWidth - w - 14)),
        y: Math.max(8, Math.min(window.innerHeight - 80, p.y)),
      }));
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [prefs.customWidth, prefs.side, prefs.wide]);

  const startDrag = (e: React.MouseEvent) => {
    if (isMobileViewport) return;
    if ((e.target as HTMLElement).closest('button')) return;
    e.preventDefault();
    dragStart.current = { mx: e.clientX, my: e.clientY, px: pos.x, py: pos.y };

    const onMove = (ev: MouseEvent) => {
      if (!dragStart.current) return;
      const w = computePanelWidth(prefs);
      const nx = Math.max(
        8,
        Math.min(window.innerWidth - Math.min(w, 300), dragStart.current.px + (ev.clientX - dragStart.current.mx))
      );
      const ny = Math.max(
        8,
        Math.min(window.innerHeight - 72, dragStart.current.py + (ev.clientY - dragStart.current.my))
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

  const activePillar = resolveLensPillar(activeAction);
  const designMdText = synthesizeDesignMd(snapshot, designTokens);
  const cssVarsText = synthesizeCssVariables(snapshot, designTokens);
  const layoutConcepts = generateIdeatedLayouts(snapshot);
  const motionItems = generateMotionChoreography(snapshot);
  const unfixedAutoIssues = snapshot.auditIssues.filter(
    (i) => i.vreId && i.quickFix && !appliedFixIds.includes(i.id)
  );
  const extractedAssets = snapshot.extractedAssets ?? [];
  const headingOutline = snapshot.headingOutline ?? [];
  const loadedFonts = snapshot.loadedFonts ?? [];
  const focusableCount = snapshot.focusableElements?.length ?? 0;
  const hasEdits = liveCssDiff.trim().length > 0;

  const handleDownloadAssetZip = () => {
    const files: Array<{ name: string; content: string }> = [
      { name: 'DESIGN.md', content: designMdText },
      { name: 'tokens.css', content: cssVarsText },
    ];
    if (hasEdits) {
      files.push({ name: 'morph-overrides.css', content: liveCssDiff });
    }
    extractedAssets.forEach((asset, idx) => {
      if (asset.kind === 'svg') {
        const slug =
          asset.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') ||
          `icon-${idx + 1}`;
        files.push({ name: `assets/${slug}-${idx + 1}.svg`, content: asset.content });
      }
    });
    const zipBlob = createZipBlob(files);
    downloadFile('morph-design-pack.zip', zipBlob, 'application/zip');
    onCopyText(designMdText, `Exported ${files.length} files in morph-design-pack.zip`);
  };

  return (
    <aside
      data-morph-ignore="true"
      aria-label="Morph Lens Inspector"
      style={
        isMobileViewport
          ? { left: 8, right: 8, bottom: 72 }
          : { left: pos.x, top: pos.y, width: panelWidth }
      }
      className={`morph-surface morph-enter fixed z-[2147483645] flex flex-col overflow-hidden rounded-2xl border border-surface-border bg-surface/95 text-ink shadow-2xl backdrop-blur-xl transition-opacity duration-150 ${
        isScrolling ? 'pointer-events-none opacity-25' : 'pointer-events-auto opacity-100'
      } ${
        isMobileViewport
          ? 'max-h-[54vh]'
          : collapsed
          ? 'max-h-fit'
          : 'max-h-[calc(100vh-88px)]'
      }`}
    >
      {/* Subtle resizable inner drag edge */}
      {!isMobileViewport && !collapsed && (
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize Lens Inspector"
          onPointerDown={startResize}
          onDoubleClick={() => {
            const nextPrefs: InspectorPrefs = { side: prefs.side, wide: false, customWidth: undefined };
            const w = computePanelWidth(nextPrefs);
            persistPrefs(nextPrefs);
            setPos((p) => ({
              x: prefs.side === 'right' ? Math.max(14, window.innerWidth - w - 14) : p.x,
              y: p.y,
            }));
          }}
          title="Drag to resize · Double-click to reset width"
          className={`group absolute inset-y-3 z-20 w-2 cursor-ew-resize ${
            prefs.side === 'right' ? 'left-0' : 'right-0'
          }`}
        >
          <span
            aria-hidden="true"
            className={`absolute inset-y-4 w-[2px] rounded-full bg-indigo-400/0 transition-colors group-hover:bg-indigo-400/75 group-active:bg-indigo-400 ${
              prefs.side === 'right' ? 'left-0' : 'right-0'
            }`}
          />
        </div>
      )}

      {/* DRAGGABLE FLOATING INSPECTOR HEADER */}
      <header
        onMouseDown={startDrag}
        className={`flex items-center justify-between gap-2 border-b border-surface-border px-3 py-2.5 ${
          isMobileViewport ? '' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div className="flex min-w-0 items-center gap-1.5">
          {!isMobileViewport && <GripVertical className="h-3.5 w-3.5 shrink-0 text-ink-subtle" />}
          <MorphLogo size={18} variant="dual" title="Morph Studio" />
          <h2 className="truncate text-[12px] font-semibold tracking-[-0.01em] text-ink">
            {snapshot.title || 'Lens Inspector'}
          </h2>
          {typeof scanScore === 'number' && (
            <span
              title="Page UX & craft score"
              className={`shrink-0 rounded-md px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                scanScore >= 85
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : scanScore >= 65
                  ? 'bg-amber-500/15 text-amber-400'
                  : 'bg-rose-500/15 text-rose-400'
              }`}
            >
              {scanScore}
            </span>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          <button
            type="button"
            onClick={onRescan}
            aria-label="Rescan page"
            title="Re-scan current page"
            className="rounded-md p-1 text-ink-subtle transition hover:bg-surface-hover hover:text-ink"
          >
            <RefreshCw className="h-3.5 w-3.5" />
          </button>
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              aria-label="Switch inspector theme"
              title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
              className="rounded-md p-1 text-ink-subtle transition hover:bg-surface-hover hover:text-ink"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          )}
          {!isMobileViewport && (
            <>
              <button
                type="button"
                onClick={() => setAutoPeek((p) => !p)}
                aria-label="Auto-Peek on scroll"
                title={autoPeek ? 'Auto-Peek ON (dims inspector while scrolling)' : 'Auto-Peek OFF'}
                className={`rounded-md p-1 transition hover:bg-surface-hover hover:text-ink ${
                  autoPeek ? 'text-indigo-400' : 'text-ink-subtle'
                }`}
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={toggleWide}
                aria-label={prefs.wide ? 'Compact width' : 'Wide width'}
                title={prefs.wide ? 'Switch to compact inspector width' : 'Expand reading width'}
                className="rounded-md p-1 text-ink-subtle transition hover:bg-surface-hover hover:text-ink"
              >
                {prefs.wide ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
              <button
                type="button"
                onClick={() => snapDock(prefs.side === 'right' ? 'left' : 'right')}
                aria-label={prefs.side === 'right' ? 'Dock Left' : 'Dock Right'}
                title={prefs.side === 'right' ? 'Snap inspector to left edge' : 'Snap inspector to right edge'}
                className="rounded-md p-1 text-ink-subtle transition hover:bg-surface-hover hover:text-ink"
              >
                {prefs.side === 'right' ? (
                  <PanelLeft className="h-3.5 w-3.5" />
                ) : (
                  <PanelRight className="h-3.5 w-3.5" />
                )}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand inspector' : 'Collapse inspector'}
            title={collapsed ? 'Expand inspector' : 'Collapse inspector'}
            className="rounded-md p-1 text-ink-subtle transition hover:bg-surface-hover hover:text-ink"
          >
            {collapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close spotlight"
            title="Close inspector (Esc)"
            className="rounded-md p-1 text-ink-subtle transition hover:bg-rose-500/15 hover:text-rose-400"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </header>

      {!collapsed && scanDiff && scanDiff.chips.length > 0 && (
        <div
          aria-label="Changes since previous scan"
          className="flex flex-wrap items-center gap-1.5 border-b border-surface-border bg-surface-subtle/60 px-3 py-1.5"
        >
          <span className="font-mono text-[9.5px] uppercase tracking-wider text-ink-subtle">
            vs prev
          </span>
          {scanDiff.chips.map((chip) => (
            <span
              key={chip.id}
              title={chip.title}
              className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums ${
                chip.tone === 'good'
                  ? 'bg-emerald-500/15 text-emerald-400'
                  : chip.tone === 'bad'
                  ? 'bg-rose-500/15 text-rose-400'
                  : 'bg-surface-hover text-ink-muted'
              }`}
            >
              {chip.label}
            </span>
          ))}
        </div>
      )}

      {!collapsed && (
        <>
          {scanError && (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 border-b border-rose-500/35 bg-rose-500/10 px-3 py-1.5 text-[10.5px] text-rose-300"
            >
              <span className="truncate">{scanError}</span>
              <button
                type="button"
                onClick={onRescan}
                className="shrink-0 rounded-md bg-rose-500/20 px-2 py-0.5 font-semibold text-rose-200 hover:bg-rose-500/30"
              >
                Retry
              </button>
            </div>
          )}

          {/* CONTEXTUAL LIVE-EDIT ACTION STRIP (only appears when edits exist) */}
          {(canUndo || hasEdits) && (
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-surface-border bg-indigo-500/[0.06] px-3 py-1.5">
              <span className="font-mono text-[10px] font-medium text-indigo-400">
                Live edits active
              </span>
              <div className="flex items-center gap-1">
                {canUndo && (
                  <button
                    type="button"
                    onClick={onUndo}
                    title="Undo (Ctrl/Cmd+Z)"
                    className="inline-flex items-center gap-1 rounded-md border border-surface-border bg-surface px-2 py-0.5 text-[10.5px] font-medium text-ink hover:bg-surface-hover"
                  >
                    <Undo2 className="h-3 w-3 text-ink-muted" />
                    <span>Undo</span>
                  </button>
                )}
                {hasEdits && (
                  <>
                    <button
                      type="button"
                      onClick={onToggleCompare}
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                        compareOriginal
                          ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                          : 'border-surface-border bg-surface text-ink-muted hover:text-ink'
                      }`}
                    >
                      <GitCompare className="h-3 w-3" />
                      <span>{compareOriginal ? 'Original' : 'Compare'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onCopyText(liveCssDiff, 'Copied all live CSS changes')}
                      className="inline-flex items-center gap-1 rounded-md bg-indigo-600 px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-indigo-500"
                    >
                      <Code2 className="h-3 w-3" />
                      <span>Copy CSS</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 4 CLEAN INTENT PILLARS */}
          <div className="space-y-1.5 border-b border-surface-border bg-surface-elevated/50 px-2.5 py-2">
            <div role="tablist" aria-label="Visual Lens views" className="grid grid-cols-4 gap-1">
              {LENS_PILLARS.map((pillar) => {
                const Icon = PILLAR_ICONS[pillar.id];
                const isSelected = activePillar === pillar.id;
                return (
                  <button
                    key={pillar.id}
                    type="button"
                    role="tab"
                    aria-selected={isSelected}
                    onClick={() => onSelectTab(getDefaultActionForPillar(pillar.id))}
                    className={`inline-flex items-center justify-center gap-1 rounded-lg px-1.5 py-1.5 text-[10.5px] font-medium whitespace-nowrap transition-colors ${
                      isSelected
                        ? 'bg-indigo-600 text-white shadow-sm'
                        : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                    }`}
                  >
                    <Icon className="h-3 w-3 shrink-0" />
                    <span>{pillar.shortLabel}</span>
                    {pillar.id === 'audit' && snapshot.auditIssues.length > 0 && (
                      <span
                        className={`rounded px-1 font-mono text-[9.5px] tabular-nums ${
                          isSelected ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-400'
                        }`}
                      >
                        {snapshot.auditIssues.length}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {activePillar === 'system' && (
              <div className="inline-flex w-full rounded-lg border border-surface-border bg-surface-input p-0.5 text-[10.5px]">
                {(
                  [
                    ['design-md', 'Tokens & MD'],
                    ['assets', `Assets (${extractedAssets.length})`],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectTab(id)}
                    className={`flex-1 rounded-md px-2 py-1 font-medium whitespace-nowrap transition-colors ${
                      activeAction === id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {activePillar === 'remix' && (
              <div className="inline-flex w-full rounded-lg border border-surface-border bg-surface-input p-0.5 text-[10.5px]">
                {(
                  [
                    ['ai-layout', 'Layouts'],
                    ['theme-remix', 'Themes'],
                    ['motion-flow', 'Motion'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onSelectTab(id)}
                    className={`flex-1 rounded-md px-2 py-1 font-medium whitespace-nowrap transition-colors ${
                      activeAction === id ? 'bg-surface text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* SCROLLABLE INSPECTOR BODY */}
          <div className="min-h-0 flex-1 overflow-y-auto p-3.5">
            {activeAction === 'design-md' && (
              <DesignMdTab
                snapshot={snapshot}
                designMdText={designMdText}
                cssVarsText={cssVarsText}
                onOpenAssets={() => onSelectTab('assets')}
                onTweakElementStyle={onTweakElementStyle}
                onCopyText={onCopyText}
              />
            )}

            {activeAction === 'grab-component' && (
              <GrabComponentTab
                snapshot={snapshot}
                grabbedNode={grabbedNode}
                onStartPickMode={onStartPickMode}
                onGrabLandmark={onGrabLandmark}
                onLocateElement={onLocateElement}
                onHoverElement={onHoverElement}
                onTweakElementStyle={onTweakElementStyle}
                onApplyElementText={onApplyElementText}
                onResetElement={onResetElement}
                onExtractSvgAsset={onExtractSvgAsset}
                onEditInStudio={onEditInStudio}
                onCopyText={onCopyText}
              />
            )}

            {activeAction === 'ai-layout' && (
              <AiLayoutTab
                snapshot={snapshot}
                layoutConcepts={layoutConcepts}
                activePreviewId={activePreviewId}
                viewportMode={viewportMode}
                onSetViewportMode={onSetViewportMode}
                onPreviewLayout={onPreviewLayout}
                onClearPreview={onClearPreview}
                onCopyText={onCopyText}
              />
            )}

            {activeAction === 'page-audit' && (
              <PageAuditTab
                snapshot={snapshot}
                deepScan={deepScan}
                scanScore={scanScore}
                scanScoreDelta={scanScoreDelta}
                scanSynced={scanSynced}
                focusableCount={focusableCount}
                unfixedAutoIssues={unfixedAutoIssues}
                appliedFixIds={appliedFixIds}
                activeAuditIssueId={activeAuditIssueId}
                showTabOrder={showTabOrder}
                onToggleTabOrder={onToggleTabOrder}
                onLocateIssue={onLocateIssue}
                onLocateElement={onLocateElement}
                onHoverElement={onHoverElement}
                onApplyAuditFix={onApplyAuditFix}
                onFixAllAuditIssues={onFixAllAuditIssues}
                onEditInStudio={onEditInStudio}
                onCopyText={onCopyText}
              />
            )}

            {activeAction === 'assets' && (
              <AssetsTab
                snapshot={snapshot}
                extractedAssets={extractedAssets}
                headingOutline={headingOutline}
                loadedFonts={loadedFonts}
                onDownloadAssetZip={handleDownloadAssetZip}
                onDownloadFile={downloadFile}
                onLocateElement={onLocateElement}
                onCopyText={onCopyText}
              />
            )}

            {activeAction === 'motion-flow' && (
              <MotionFlowTab
                motionItems={motionItems}
                motionFormat={motionFormat}
                onSetMotionFormat={setMotionFormat}
                onPlayMotion={onPlayMotion}
                onPlayAllMotion={onPlayAllMotion}
                onCopyText={onCopyText}
              />
            )}

            {activeAction === 'theme-remix' && (
              <ThemeRemixTab
                activeThemeRemixId={activeThemeRemixId}
                activeVisionFilterId={activeVisionFilterId}
                onSelectVisionFilter={onSelectVisionFilter}
                onApplyThemeRemix={onApplyThemeRemix}
                onClearPreview={onClearPreview}
              />
            )}
          </div>

          {/* CALM STATUS & ACTION FOOTER */}
          <footer className="flex items-center justify-between gap-2 border-t border-surface-border bg-surface-elevated/60 px-3 py-1.5 text-[10px] text-ink-subtle">
            <span className="truncate font-mono tabular-nums">
              {snapshot.componentsCount} sections · {snapshot.palette.length} colors ·{' '}
              {snapshot.contrastPassCount}/{snapshot.contrastTotalCount} AA
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  try {
                    const inventory = scanComponentInventory(document);
                    const structure = scanUxStructure(document);
                    const payload = buildAiUxJsonPrompt({
                      url: snapshot.url,
                      title: snapshot.title,
                      viewport: { width: window.innerWidth, height: window.innerHeight },
                      healthScore: scanScore,
                      contrastPass: snapshot.contrastPassCount,
                      contrastTotal: snapshot.contrastTotalCount,
                      overflowCount: snapshot.overflowCount,
                      h1BodyRatio: snapshot.h1BodyRatio,
                      auditIssues: snapshot.auditIssues,
                      deepScan: deepScan
                        ? {
                            domNodeCount: deepScan.domNodeCount,
                            fontsLoaded: deepScan.fonts.loaded,
                            images: deepScan.images,
                            links: deepScan.links,
                            duplicateIds: deepScan.duplicateIds,
                            seo: {
                              lang: deepScan.seo.lang,
                              hasDescription: deepScan.seo.hasDescription,
                              hasCanonical: deepScan.seo.hasCanonical,
                              hasOgTitle: deepScan.seo.hasOgTitle,
                              hasOgImage: deepScan.seo.hasOgImage,
                            },
                            vitals: {
                              ttfbMs: deepScan.vitals.ttfbMs,
                              fcpMs: deepScan.vitals.fcpMs,
                              lcpMs: deepScan.vitals.lcpMs,
                              jsKb: deepScan.vitals.jsKb,
                              cssKb: deepScan.vitals.cssKb,
                            },
                          }
                        : null,
                      inventory,
                      structure,
                    });
                    onCopyText(JSON.stringify(payload, null, 2), 'Copied AI-ready UX JSON prompt');
                  } catch {
                    onCopyText('{"error":"Failed to export UX JSON"}', 'Could not export JSON');
                  }
                }}
                title="Copy full UI/UX analysis & checklist as AI-ready JSON prompt"
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-blue-400 hover:bg-blue-500/15"
              >
                <FileJson2 className="h-2.5 w-2.5" />
                <span>AI JSON</span>
              </button>
              {onOpenCommandPalette && (
                <button
                  type="button"
                  onClick={onOpenCommandPalette}
                  title="Command Palette (Cmd/Ctrl+K)"
                  className="inline-flex items-center gap-0.5 rounded px-1.5 py-0.5 font-mono text-[9.5px] text-ink-muted hover:bg-surface-hover hover:text-ink"
                >
                  <Command className="h-2.5 w-2.5" />
                  <span>K</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenStudio}
                className="inline-flex items-center gap-1 rounded-md border border-blue-500/35 bg-blue-500/10 px-2 py-0.5 text-[10px] font-semibold text-blue-400 hover:bg-blue-500/20"
              >
                <SlidersHorizontal className="h-2.5 w-2.5" />
                <span>Studio</span>
              </button>
            </div>
          </footer>
        </>
      )}
    </aside>
  );
};
