import React, { useEffect, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Code2,
  FileJson2,
  GitCompare,
  GripVertical,
  Maximize2,
  Minimize2,
  PanelLeft,
  PanelRight,
  Undo2,
  X,
} from 'lucide-react';
import { ACTION_ICONS, PILLAR_ICONS } from '../icons';
import type { ScanDiffSummary } from '../../utils/scanDiff';
import { MorphLogo } from '../../components/MorphLogo';
import { WaveReveal } from '../../components/motion/wave-reveal';
import type {
  DesignToken,
  FiberNodeInfo,
  QuickActionKind,
  VisualAuditIssue,
  VisualScanSnapshot,
} from '../../types/editor';
import { downloadFile } from '../../utils/download';
import {
  synthesizeCssVariables,
  synthesizeDesignMd,
} from '../../utils/visualAnalyzer';
import { createZipBlob } from '../../utils/zipPackager';
import type { DeepScanReport } from '../../utils/deepScan';
import type { ParsedDesignMdTokens } from '../../utils/designMdParser';
import {
  buildAiUxJsonPrompt,
  scanComponentInventory,
  scanUxStructure,
} from '../../utils/uxTaxonomy';
import { clampInspectorWidth, type HoverHighlightTarget } from '../../utils/hoverHighlight';
import type { AttentionHeatmapResult, VonRestorffFinding } from '../../utils/attentionHeatmap';
import {
  LENS_PILLARS,
  getDefaultActionForPillar,
  resolveLensPillar,
} from '../lensRegistry';
import {
  AssetsTab,
  DesignMdTab,
  GrabComponentTab,
  PageAuditTab,
  ThemeRemixTab,
} from './lens-tabs';

interface VisualIntelligenceModalProps {
  activeAction: QuickActionKind;
  snapshot: VisualScanSnapshot | null;
  deepScan?: DeepScanReport | null;
  scanScore?: number | null;
  scanScoreDelta?: number | null;
  scanDiff?: ScanDiffSummary | null;
  scanSynced?: boolean;
  scanError?: string | null;
  scanning?: boolean;
  scanStageIndex?: number;
  scanProgress?: number;
  designTokens: DesignToken[];
  grabbedNode: FiberNodeInfo | null;
  liveCssDiff: string;
  appliedFixIds: string[];
  activeAuditIssueId: string | null;
  canUndo: boolean;
  showTabOrder: boolean;
  showAttentionHeatmap?: boolean;
  attentionHeatmap?: AttentionHeatmapResult | null;
  compareOriginal: boolean;
  theme?: 'dark' | 'light';
  onToggleTheme?: () => void;
  onUndo: () => void;
  onToggleTabOrder: () => void;
  onToggleAttentionHeatmap?: () => void;
  onFixAttentionFocus?: (finding: VonRestorffFinding) => void;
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
  onLocateIssue: (issue: VisualAuditIssue) => void;
  onApplyAuditFix: (issue: VisualAuditIssue) => void;
  onFixAllAuditIssues: (issues: VisualAuditIssue[]) => void;
  onRescan: () => void;
  onOpenStudio: () => void;
  onOpenCommandPalette?: () => void;
  onRunAiDesignReview?: () => void;
  onEditInStudio?: (vreId: string, quickFix?: Record<string, string>, label?: string) => void;
  activeRemixId?: string | null;
  onApplyThemeRemix?: (
    id: string,
    name: string,
    globalCss: string,
    patches: Array<{ vreId: string; styles: Record<string, string> }>
  ) => void;
  onCopyText: (text: string, label: string) => void;
  importedDesignMd?: { fileName: string; parsed: ParsedDesignMdTokens } | null;
  onImportDesignMd?: (payload: {
    fileName: string;
    rawMarkdown: string;
    parsed: ParsedDesignMdTokens;
  }) => void;
  onClearImportedDesignMd?: () => void;
  onClose: () => void;
  docked?: boolean;
}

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
  scanning = false,
  scanStageIndex = 0,
  scanProgress = 0,
  designTokens,
  grabbedNode,
  liveCssDiff,
  appliedFixIds,
  activeAuditIssueId,
  canUndo,
  showTabOrder,
  showAttentionHeatmap = false,
  attentionHeatmap = null,
  compareOriginal,
  theme = 'dark',
  onToggleTheme: _onToggleTheme,
  onUndo,
  onToggleTabOrder,
  onToggleAttentionHeatmap,
  onFixAttentionFocus,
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
  onLocateIssue,
  onApplyAuditFix,
  onFixAllAuditIssues,
  onRescan,
  onOpenStudio: _onOpenStudio,
  onOpenCommandPalette: _onOpenCommandPalette,
  onRunAiDesignReview,
  onEditInStudio,
  activeRemixId = null,
  onApplyThemeRemix,
  onCopyText,
  importedDesignMd = null,
  onImportDesignMd,
  onClearImportedDesignMd,
  onClose,
  docked = true,
}) => {
  const [prefs, setPrefs] = useState(() => loadInspectorPrefs());
  const [collapsed, setCollapsed] = useState(false);
  const [isDetached, setIsDetached] = useState(false);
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
          ? 16
          : Math.max(16, window.innerWidth - w - 16),
      y: 64,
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
    setIsDetached(false);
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
    const w = computePanelWidth(prefs);
    const startX = isDetached
      ? pos.x
      : docked
      ? prefs.side === 'left'
        ? 16
        : Math.max(16, window.innerWidth - w - 16)
      : pos.x;
    const startY = isDetached ? pos.y : docked ? 16 : pos.y;
    setIsDetached(true);
    setPos({ x: startX, y: startY });
    dragStart.current = { mx: e.clientX, my: e.clientY, px: startX, py: startY };

    const onMove = (ev: MouseEvent) => {
      if (!dragStart.current) return;
      const curW = computePanelWidth(prefs);
      const nx = Math.max(
        8,
        Math.min(window.innerWidth - Math.min(curW, 300), dragStart.current.px + (ev.clientX - dragStart.current.mx))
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
  const designMdText = snapshot ? synthesizeDesignMd(snapshot, designTokens) : '';
  const cssVarsText = snapshot ? synthesizeCssVariables(snapshot, designTokens) : '';
  const unfixedAutoIssues = snapshot
    ? snapshot.auditIssues.filter((i) => i.vreId && i.quickFix && !appliedFixIds.includes(i.id))
    : [];
  const extractedAssets = snapshot?.extractedAssets ?? [];
  const headingOutline = snapshot?.headingOutline ?? [];
  const loadedFonts = snapshot?.loadedFonts ?? [];
  const focusableCount = snapshot?.focusableElements?.length ?? 0;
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
      aria-label="Morph System Drawer"
      style={{
        zIndex: Z_LAYERS.DOCKED_CHROME,
        backgroundColor: theme === 'light' ? '#F0F1F4' : '#18191F',
        ...(isMobileViewport
          ? { left: 8, right: 8, bottom: 72 }
          : docked && !isDetached
          ? {
              ...(prefs.side === 'left' ? { left: 16 } : { right: 16 }),
              top: 16,
              bottom: collapsed ? undefined : 68,
              width: prefs.wide ? Math.min(640, window.innerWidth - 32) : Math.min(392, window.innerWidth - 24),
            }
          : { left: pos.x, top: pos.y, width: panelWidth }),
      }}
      className={`morph-enter fixed flex flex-col overflow-hidden rounded-[22px] bg-surface-sc text-ink shadow-2xl ring-1 ring-outline-variant transition-opacity duration-150 pointer-events-auto opacity-100 ${
        isMobileViewport
          ? 'max-h-[54vh]'
          : collapsed
          ? 'max-h-fit'
          : docked && !isDetached
          ? ''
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
            className={`absolute inset-y-4 w-[2px] rounded-full bg-primary/0 transition-colors group-hover:bg-primary/75 group-active:bg-primary ${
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
            {snapshot?.title || (scanning ? 'Scanning Page…' : 'Lens Inspector')}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-0.5">
          {!isMobileViewport && (
            <>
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
            <div className="flex flex-wrap items-center justify-between gap-1.5 border-b border-surface-border bg-primary/[0.06] px-3 py-1.5">
              <span className="font-mono text-[10px] font-medium text-primary">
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
                      className="inline-flex items-center gap-1 rounded-md bg-primary px-2 py-0.5 text-[10.5px] font-semibold text-white hover:bg-primary-hover"
                    >
                      <Code2 className="h-3 w-3" />
                      <span>Copy CSS</span>
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* 3 CLEAN INTENT PILLARS */}
          <div className="space-y-2 border-b border-outline-variant/60 bg-surface-sc-low px-3 py-2.5">
            <div role="tablist" aria-label="Visual Lens views" className="grid grid-cols-3 gap-1 rounded-full bg-surface-sc-high p-0.5">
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
                    className={`inline-flex items-center justify-center gap-1 rounded-full px-1.5 py-1.5 text-[10.5px] font-medium whitespace-nowrap transition-all ${
                      isSelected
                        ? 'bg-ink text-surface-elevated shadow-sm'
                        : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{pillar.shortLabel}</span>
                    {pillar.id === 'audit' && (() => {
                      const remaining = (snapshot?.auditIssues ?? []).filter(
                        (i) => !appliedFixIds.includes(i.id)
                      ).length;
                      return remaining > 0 ? (
                        <span
                          className={`rounded-full px-1.5 font-mono text-[9px] font-semibold tabular-nums ${
                            isSelected ? 'bg-surface-elevated/20 text-surface-elevated' : 'bg-amber-500/20 text-amber-400'
                          }`}
                        >
                          {remaining}
                        </span>
                      ) : null;
                    })()}
                  </button>
                );
              })}
            </div>

            {activePillar === 'system' && (
              <div className="inline-flex w-full gap-1 rounded-full bg-surface-sc-high p-0.5 text-[10.5px]">
                {(
                  [
                    ['design-md', 'Tokens'],
                    ['assets', `Assets (${extractedAssets.length})`],
                    ['theme-remix', 'Theme'],
                  ] as const
                ).map(([id, label]) => {
                  const SubIcon = ACTION_ICONS[id];
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => onSelectTab(id)}
                      className={`inline-flex flex-1 items-center justify-center gap-1 rounded-full px-2 py-1 font-medium whitespace-nowrap transition-colors ${
                        activeAction === id ? 'bg-surface-sc-lowest text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <SubIcon className="h-3 w-3 shrink-0" />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* SCROLLABLE INSPECTOR BODY */}
          <div className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-3.5">
            <WaveReveal
              type="vertical"
              duration={0.6}
              revealed={Boolean(snapshot && !scanning)}
              className="min-h-full min-w-0 rounded-2xl"
              revealedContent={
                snapshot ? (
                  <>
                    {activeAction === 'design-md' && (
                      <DesignMdTab
                        snapshot={snapshot}
                        designMdText={designMdText}
                        cssVarsText={cssVarsText}
                        isWide={Boolean(!isMobileViewport && (prefs.wide || (docked && !isDetached ? false : panelWidth >= 520)))}
                        importedDesignMd={importedDesignMd}
                        onImportDesignMd={onImportDesignMd}
                        onClearImportedDesignMd={onClearImportedDesignMd}
                        onOpenAssets={() => onSelectTab('assets')}
                        onTweakElementStyle={onTweakElementStyle}
                        onRunAiDesignReview={onRunAiDesignReview}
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
                        showAttentionHeatmap={showAttentionHeatmap}
                        attentionHeatmap={attentionHeatmap}
                        onToggleAttentionHeatmap={onToggleAttentionHeatmap}
                        onFixAttentionFocus={onFixAttentionFocus}
                        onLocateIssue={onLocateIssue}
                        onLocateElement={onLocateElement}
                        onHoverElement={onHoverElement}
                        onApplyAuditFix={onApplyAuditFix}
                        onFixAllAuditIssues={onFixAllAuditIssues}
                        onEditInStudio={onEditInStudio}
                        onRunAiDesignReview={onRunAiDesignReview}
                        onCopyText={onCopyText}
                      />
                    )}

                    {activeAction === 'assets' && (
                      <AssetsTab
                        snapshot={snapshot}
                        extractedAssets={extractedAssets}
                        headingOutline={headingOutline}
                        loadedFonts={loadedFonts}
                        isWide={Boolean(!isMobileViewport && (prefs.wide || (docked && !isDetached ? false : panelWidth >= 520)))}
                        onDownloadAssetZip={handleDownloadAssetZip}
                        onDownloadFile={downloadFile}
                        onLocateElement={onLocateElement}
                        onCopyText={onCopyText}
                      />
                    )}

                    {activeAction === 'theme-remix' && (
                      <ThemeRemixTab
                        snapshot={snapshot}
                        activeRemixId={activeRemixId}
                        onApplyRemix={(id, name, globalCss, patches) => {
                          if (onApplyThemeRemix) {
                            onApplyThemeRemix(id, name, globalCss, patches);
                          } else {
                            patches.forEach((p) => onTweakElementStyle(p.vreId, p.styles));
                          }
                        }}
                        onCopyText={onCopyText}
                      />
                    )}
                  </>
                ) : null
              }
            >
              <div className="morph-card-tonal space-y-3 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11.5px] font-semibold text-ink">Scanning Live Page</span>
                  <span className="font-mono text-[10.5px] font-medium text-primary tabular-nums">
                    {Math.max(0, Math.min(100, Math.round(scanProgress)))}%
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-sc-high">
                  <div
                    className="h-full rounded-full bg-primary transition-[width] duration-100 ease-out"
                    style={{ width: `${Math.max(8, Math.min(100, Math.round(scanProgress)))}%` }}
                  />
                </div>
                <ol className="space-y-2 pt-1">
                  {(['Mapping DOM', 'Extracting Tokens', 'Auditing Contrast'] as const).map(
                    (label, idx) => {
                      const done = scanStageIndex > idx;
                      const activeStep = scanStageIndex === idx;
                      return (
                        <li key={label} className="flex items-center gap-2.5 text-[11px]">
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[10px] font-semibold transition-colors ${
                              done
                                ? 'bg-emerald-500 text-white'
                                : activeStep
                                ? 'bg-primary text-white'
                                : 'bg-surface-sc-high text-ink-subtle'
                            }`}
                          >
                            {done ? <Check className="h-3 w-3" /> : idx + 1}
                          </span>
                          <span
                            className={
                              done
                                ? 'text-ink-muted'
                                : activeStep
                                ? 'font-semibold text-ink'
                                : 'text-ink-subtle'
                            }
                          >
                            {label}
                          </span>
                        </li>
                      );
                    }
                  )}
                </ol>
              </div>
            </WaveReveal>
          </div>

          {/* CALM STATUS & ACTION FOOTER */}
          <footer className="flex items-center justify-between gap-2 border-t border-surface-border bg-surface-sc-low px-3 py-1.5 text-[10px] text-ink-subtle">
            <span className="truncate font-mono tabular-nums">
              {snapshot?.componentsCount ?? 0} sections · {snapshot?.palette.length ?? 0} colors ·{' '}
              {snapshot?.contrastPassCount ?? 0}/{snapshot?.contrastTotalCount ?? 0} AA
            </span>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={!snapshot}
                onClick={() => {
                  if (!snapshot) return;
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
                className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-medium text-blue-400 hover:bg-blue-500/15 disabled:opacity-40"
              >
                <FileJson2 className="h-2.5 w-2.5" />
                <span>AI JSON</span>
              </button>
            </div>
          </footer>
        </>
      )}
    </aside>
  );
};
