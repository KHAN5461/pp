import React, { useEffect, useRef, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  ChevronRight,
  Code2,
  Copy,
  Download,
  Eye,
  FileCode2,
  GitCompare,
  Images,
  LayoutGrid,
  ListOrdered,
  ListTree,
  LocateFixed,
  Minus,
  Monitor,
  Palette,
  Pipette,
  Play,
  Plus,
  RefreshCw,
  RotateCcw,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Tablet,
  Target,
  Type,
  Undo2,
  Wand2,
  X,
} from 'lucide-react';
import type {
  DesignToken,
  FiberNodeInfo,
  QuickActionKind,
  VisualAuditIssue,
  VisualScanSnapshot,
} from '../../types/editor';
import {
  THEME_REMIX_OPTIONS,
  VISION_FILTERS,
  buildAuditMarkdown,
  buildGrabbedComponentSpec,
  buildLayoutCssPatch,
  generateIdeatedLayouts,
  generateMotionChoreography,
  hexToHslString,
  synthesizeCssVariables,
  synthesizeDesignMd,
  type IdeatedLayoutConcept,
  type MotionChoreographyItem,
  type ThemeRemixOption,
  type VisionFilterOption,
} from '../../utils/visualAnalyzer';
import {
  DEFAULT_BRAND_BASELINE,
  analyzeTokenDrift,
  parseBrandTokensInput,
} from '../../utils/tokenDrift';
import { createZipBlob } from '../../utils/zipPackager';
import { FONT_PAIRINGS } from '../../utils/antiSlop';

interface VisualIntelligenceModalProps {
  activeAction: QuickActionKind;
  snapshot: VisualScanSnapshot;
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
  onUndo: () => void;
  onToggleTabOrder: () => void;
  onToggleCompare: () => void;
  onSelectTab: (action: QuickActionKind) => void;
  onStartPickMode: () => void;
  onGrabLandmark: (vreId: string) => void;
  onLocateElement: (vreId: string) => void;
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
  onEditInStudio?: (vreId: string, quickFix?: Record<string, string>, label?: string) => void;
  onCopyText: (text: string, label: string) => void;
  onClose: () => void;
}

const TABS: Array<{
  id: QuickActionKind;
  label: string;
  Icon: React.FC<{ className?: string }>;
}> = [
  { id: 'design-md', label: 'design.md', Icon: FileCode2 },
  { id: 'grab-component', label: 'Grab Component', Icon: Pipette },
  { id: 'ai-layout', label: 'AI Layout', Icon: LayoutGrid },
  { id: 'page-audit', label: 'Page Audit', Icon: CheckCircle2 },
  { id: 'assets', label: 'Assets & Tree', Icon: Images },
  { id: 'motion-flow', label: 'Motion Flow', Icon: Sparkles },
  { id: 'theme-remix', label: 'Theme Remix', Icon: Palette },
];

const LayoutDiagramSvg: React.FC<{ kind: IdeatedLayoutConcept['diagramKind'] }> = ({ kind }) => {
  if (kind === 'bento') {
    return (
      <svg viewBox="0 0 180 78" className="h-16 w-full rounded-lg border border-surface-border bg-surface-elevated p-2" aria-hidden="true">
        <rect x="6" y="6" width="76" height="66" rx="6" fill="rgba(37, 99, 235, 0.25)" stroke="#3b82f6" strokeWidth="1.5" />
        <rect x="90" y="6" width="84" height="30" rx="5" fill="rgba(148, 163, 184, 0.16)" stroke="rgba(148, 163, 184, 0.35)" />
        <rect x="90" y="42" width="40" height="30" rx="5" fill="rgba(148, 163, 184, 0.16)" stroke="rgba(148, 163, 184, 0.35)" />
        <rect x="134" y="42" width="40" height="30" rx="5" fill="rgba(148, 163, 184, 0.16)" stroke="rgba(148, 163, 184, 0.35)" />
      </svg>
    );
  }
  if (kind === 'editorial') {
    return (
      <svg viewBox="0 0 180 78" className="h-16 w-full rounded-lg border border-surface-border bg-surface-elevated p-2" aria-hidden="true">
        <rect x="6" y="6" width="168" height="18" rx="3" fill="rgba(148, 163, 184, 0.2)" />
        <line x1="6" y1="31" x2="174" y2="31" stroke="rgba(148, 163, 184, 0.4)" />
        <rect x="6" y="38" width="52" height="34" rx="3" fill="none" stroke="rgba(148, 163, 184, 0.45)" />
        <rect x="64" y="38" width="52" height="34" rx="3" fill="none" stroke="rgba(148, 163, 184, 0.45)" />
        <rect x="122" y="38" width="52" height="34" rx="3" fill="none" stroke="rgba(148, 163, 184, 0.45)" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 180 78" className="h-16 w-full rounded-lg border border-surface-border bg-surface-elevated p-2" aria-hidden="true">
      <rect x="8" y="6" width="164" height="16" rx="4" fill="rgba(16, 185, 129, 0.22)" stroke="#10b981" />
      <rect x="8" y="28" width="50" height="16" rx="4" fill="rgba(148, 163, 184, 0.18)" />
      <rect x="65" y="28" width="50" height="16" rx="4" fill="rgba(148, 163, 184, 0.18)" />
      <rect x="122" y="28" width="50" height="16" rx="4" fill="rgba(148, 163, 184, 0.18)" />
      <rect x="8" y="50" width="79" height="22" rx="4" fill="rgba(148, 163, 184, 0.14)" stroke="rgba(148, 163, 184, 0.3)" />
      <rect x="93" y="50" width="79" height="22" rx="4" fill="rgba(148, 163, 184, 0.14)" stroke="rgba(148, 163, 184, 0.3)" />
    </svg>
  );
};

export const VisualIntelligenceModal: React.FC<VisualIntelligenceModalProps> = ({
  activeAction,
  snapshot,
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
  onUndo,
  onToggleTabOrder,
  onToggleCompare,
  onSelectTab,
  onStartPickMode,
  onGrabLandmark,
  onLocateElement,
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
  onEditInStudio,
  onCopyText,
  onClose,
}) => {
  const [colorFormat, setColorFormat] = useState<'hex' | 'rgb' | 'hsl'>('hex');
  const [grabFormat, setGrabFormat] = useState<'tsx' | 'html' | 'css' | 'prompt'>('tsx');
  const [grabState, setGrabState] = useState<'rest' | 'hover' | 'focus'>('rest');
  const [radiusPx, setRadiusPx] = useState<number>(12);
  const [padPx, setPadPx] = useState<number>(16);
  const [gapPx, setGapPx] = useState<number>(12);
  const [showDriftPanel, setShowDriftPanel] = useState(false);
  const [brandBaselineText, setBrandBaselineText] = useState(DEFAULT_BRAND_BASELINE);
  const [motionFormat, setMotionFormat] = useState<'framer' | 'css'>('framer');
  const [draftText, setDraftText] = useState('');
  const tabsRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setDraftText(grabbedNode?.textContent ?? '');
    setGrabState('rest');
    if (grabbedNode) {
      setRadiusPx(Math.round(parseFloat(grabbedNode.computedBox.borderRadius) || 0));
      setPadPx(Math.round(parseFloat(grabbedNode.computedBox.padding.top) || 0));
      setGapPx(Math.round(parseFloat(grabbedNode.computedBox.gap) || 0));
    }
  }, [grabbedNode?.vreId, grabbedNode?.textContent]);

  useEffect(() => {
    const centerTab = () => {
      const container = tabsRef.current;
      const activeBtn = container?.querySelector<HTMLButtonElement>('[aria-selected="true"]');
      if (container && activeBtn) {
        const targetLeft = activeBtn.offsetLeft - (container.clientWidth - activeBtn.clientWidth) / 2;
        container.scrollLeft = Math.max(0, targetLeft);
      }
    };
    centerTab();
    window.addEventListener('resize', centerTab, { passive: true });
    return () => window.removeEventListener('resize', centerTab);
  }, [activeAction]);

  const designMdText = synthesizeDesignMd(snapshot, designTokens);
  const cssVarsText = synthesizeCssVariables(snapshot, designTokens);
  const layoutConcepts = generateIdeatedLayouts(snapshot);
  const motionItems = generateMotionChoreography(snapshot);
  const grabbedSpec = grabbedNode ? buildGrabbedComponentSpec(grabbedNode) : null;
  const unfixedAutoIssues = snapshot.auditIssues.filter(
    (i) => i.vreId && i.quickFix && !appliedFixIds.includes(i.id)
  );
  const extractedAssets = snapshot.extractedAssets ?? [];
  const headingOutline = snapshot.headingOutline ?? [];
  const loadedFonts = snapshot.loadedFonts ?? [];
  const focusableCount = snapshot.focusableElements?.length ?? 0;
  const parsedBaseline = parseBrandTokensInput(brandBaselineText);
  const driftFindings = showDriftPanel ? analyzeTokenDrift(snapshot, parsedBaseline) : [];

  const downloadFile = (filename: string, content: BlobPart, mimeType: string) => {
    const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleDownloadAssetZip = () => {
    const files: Array<{ name: string; content: string }> = [
      { name: 'DESIGN.md', content: designMdText },
      { name: 'tokens.css', content: cssVarsText },
    ];
    if (liveCssDiff.trim()) {
      files.push({ name: 'morph-overrides.css', content: liveCssDiff });
    }
    extractedAssets.forEach((asset, idx) => {
      if (asset.kind === 'svg') {
        const slug = asset.label.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || `icon-${idx + 1}`;
        files.push({ name: `assets/${slug}-${idx + 1}.svg`, content: asset.content });
      }
    });
    const zipBlob = createZipBlob(files);
    downloadFile('morph-design-pack.zip', zipBlob, 'application/zip');
    onCopyText(designMdText, `Exported ${files.length} files in morph-design-pack.zip`);
  };

  const formatSwatchColor = (hex: string, rgb: string) => {
    if (colorFormat === 'rgb') return rgb;
    if (colorFormat === 'hsl') return hexToHslString(hex);
    return hex;
  };

  const stateHintSuffix =
    grabState === 'hover'
      ? '\n// State: Hover Preview -> add Tailwind `transition-transform hover:-translate-y-0.5 hover:shadow-lg`'
      : grabState === 'focus'
      ? '\n// State: Focus Ring -> add Tailwind `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500`'
      : '';

  const activeGrabCode = grabbedSpec
    ? (grabFormat === 'tsx'
        ? grabbedSpec.jsxSnippet
        : grabFormat === 'html'
        ? grabbedSpec.htmlSnippet
        : grabFormat === 'css'
        ? grabbedSpec.cssSnippet
        : grabbedSpec.aiPrompt) + (grabFormat === 'tsx' || grabFormat === 'prompt' ? stateHintSuffix : '')
    : '';

  const activeGrabLabel =
    grabFormat === 'tsx'
      ? 'React TSX'
      : grabFormat === 'html'
      ? 'Clean HTML'
      : grabFormat === 'css'
      ? 'CSS Styles'
      : 'AI Prompt';

  return (
    <div
      data-morph-ignore="true"
      className="pointer-events-auto fixed inset-x-3 top-12 z-[2147483645] mx-auto flex max-h-[calc(100vh-136px)] w-auto max-w-[820px] flex-col overflow-hidden rounded-2xl border border-surface-border bg-surface/95 text-ink backdrop-blur-2xl morph-surface morph-enter"
      role="dialog"
      aria-label="Morph Visual Intelligence Spotlight"
    >
      {/* SPOTLIGHT HEADER */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-surface-border px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-tr from-blue-600/20 to-emerald-500/20 ring-1 ring-blue-500/35">
            <Sparkles className="h-3.5 w-3.5 text-sky-400" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2 className="truncate text-[13px] font-semibold tracking-tight">
                {snapshot.title || 'Visual Canvas Intelligence'}
              </h2>
              {snapshot.frameworkHint && (
                <span className="shrink-0 rounded-md border border-blue-500/30 bg-blue-500/15 px-1.5 py-0.5 font-mono text-[10px] font-medium text-sky-400">
                  {snapshot.frameworkHint}
                </span>
              )}
              <span className="hidden shrink-0 rounded-md bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-ink-muted tabular-nums sm:inline">
                {snapshot.viewport.width}×{snapshot.viewport.height}
              </span>
            </div>
            <p className="truncate font-mono text-[10px] text-ink-subtle tabular-nums">
              {snapshot.componentsCount} sections · {snapshot.palette.length} colors ·{' '}
              {snapshot.contrastPassCount}/{snapshot.contrastTotalCount} WCAG AA · H1 {snapshot.h1BodyRatio}×
            </p>
          </div>
        </div>

        <div className="flex max-w-full flex-wrap items-center gap-1.5">
          {canUndo && (
            <button
              type="button"
              onClick={onUndo}
              title="Undo last live edit (Ctrl/Cmd+Z)"
              className="inline-flex items-center gap-1 rounded-lg border border-surface-border bg-surface-input px-2 py-1 text-[11px] font-medium text-ink whitespace-nowrap transition-colors hover:bg-surface-hover"
            >
              <Undo2 className="h-3 w-3 text-amber-400" />
              <span>Undo</span>
            </button>
          )}
          {liveCssDiff.trim().length > 0 && (
            <>
              <button
                type="button"
                onClick={onToggleCompare}
                className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                  compareOriginal
                    ? 'border-amber-500 bg-amber-500/20 text-amber-300'
                    : 'border-surface-border bg-surface-input text-ink-muted hover:text-ink'
                }`}
                title="Flip between original page and live edits"
              >
                <GitCompare className="h-3 w-3" />
                <span>{compareOriginal ? 'Original' : 'Compare'}</span>
              </button>
              <button
                type="button"
                onClick={() => onCopyText(liveCssDiff, 'Copied all live CSS changes')}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-300 whitespace-nowrap transition-colors hover:bg-emerald-500/25"
              >
                <Code2 className="h-3 w-3" />
                <span className="hidden sm:inline">Copy CSS Diff</span>
                <span className="sm:hidden">Copy CSS</span>
              </button>
            </>
          )}
          <button
            type="button"
            onClick={onOpenStudio}
            title="Switch to Full Interactive Editor Studio"
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap transition-colors hover:border-blue-500/50 hover:bg-surface-hover"
          >
            <SlidersHorizontal className="h-3 w-3 text-violet-400" />
            <span>Studio</span>
          </button>
          <button
            type="button"
            onClick={onRescan}
            className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap transition-colors hover:bg-surface-hover"
          >
            <RefreshCw className="h-3 w-3 text-sky-400" />
            <span>Rescan</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close spotlight"
            className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* UNIFIED QUICK ACTION TAB BAR */}
      <div
        ref={tabsRef}
        className="flex items-center gap-1 overflow-x-auto border-b border-surface-border bg-surface-elevated/60 px-3 py-2"
      >
        {TABS.map(({ id, label, Icon }) => {
          const active = activeAction === id;
          return (
            <button
              key={id}
              type="button"
              onClick={() => onSelectTab(id)}
              aria-selected={active}
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span>{label}</span>
              {id === 'page-audit' && snapshot.auditIssues.length > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-amber-500/20 text-amber-400'
                  }`}
                >
                  {snapshot.auditIssues.length}
                </span>
              )}
              {id === 'assets' && extractedAssets.length > 0 && (
                <span
                  className={`rounded-md px-1.5 py-0.2 font-mono text-[10px] tabular-nums ${
                    active ? 'bg-white/20 text-white' : 'bg-orange-500/20 text-orange-400'
                  }`}
                >
                  {extractedAssets.length}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* BODY CONTENT */}
      <div className="min-h-0 flex-1 overflow-y-auto p-4">
        {/* 1. DESIGN.MD SPEC */}
        {activeAction === 'design-md' && (
          <div className="space-y-4">
            <section className="space-y-2 rounded-xl border border-surface-border bg-surface-elevated/60 p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-[12px] font-semibold">
                  <Type className="h-3.5 w-3.5 text-sky-400" />
                  <span>Live Font Pairing Preview</span>
                </h3>
                <span className="text-[10px] text-ink-subtle">Click to swap fonts live on page</span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {FONT_PAIRINGS.map((pair) => (
                  <button
                    key={pair.id}
                    type="button"
                    onClick={() => {
                      if (!document.getElementById(`morph-font-${pair.id}`)) {
                        const link = document.createElement('link');
                        link.id = `morph-font-${pair.id}`;
                        link.rel = 'stylesheet';
                        link.href = pair.googleHref;
                        document.head.appendChild(link);
                      }
                      const styleId = 'morph-live-font-pairing';
                      let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
                      if (!styleEl) {
                        styleEl = document.createElement('style');
                        styleEl.id = styleId;
                        document.head.appendChild(styleEl);
                      }
                      styleEl.textContent = `h1,h2,h3{font-family:${pair.heading} !important;}body,p,button,a{font-family:${pair.body} !important;}code,pre,kbd{font-family:${pair.mono} !important;}`;
                      onCopyText(styleEl.textContent, `Previewing ${pair.label} (+ CSS copied)`);
                    }}
                    className="rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink transition hover:border-sky-400/60 hover:bg-surface-hover"
                  >
                    {pair.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    document.getElementById('morph-live-font-pairing')?.remove();
                  }}
                  className="rounded-lg border border-surface-border px-2 py-1 text-[10px] text-ink-muted hover:text-ink"
                >
                  Reset
                </button>
              </div>
            </section>
            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[12px] font-semibold">Extracted Color Palette</h3>
                <div className="inline-flex rounded-lg border border-surface-border bg-surface-input p-0.5 text-[10px] font-mono">
                  {(['hex', 'rgb', 'hsl'] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => setColorFormat(fmt)}
                      className={`rounded-md px-2 py-0.5 uppercase transition-colors ${
                        colorFormat === fmt ? 'bg-blue-600 text-white' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      {fmt}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {snapshot.palette.map((sw) => {
                  const formatted = formatSwatchColor(sw.hex, sw.rgb);
                  return (
                    <button
                      key={sw.hex}
                      type="button"
                      onClick={() => onCopyText(formatted, `Copied ${formatted}`)}
                      className="flex items-center gap-2 rounded-xl border border-surface-border bg-surface-elevated p-2 text-left transition-colors hover:border-blue-500/50"
                    >
                      <span
                        className="h-7 w-7 shrink-0 rounded-lg border border-white/15"
                        style={{ backgroundColor: sw.hex }}
                      />
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold">{sw.role}</p>
                        <p className="truncate font-mono text-[10px] text-ink-muted">{formatted}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <section className="rounded-xl border border-surface-border bg-surface-elevated p-3">
                <h3 className="mb-2 text-[12px] font-semibold">Typography Scale</h3>
                <div className="space-y-1.5">
                  {snapshot.typography.map((t) => (
                    <div key={t.role} className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-medium text-ink">{t.role}</span>
                      <span className="truncate font-mono text-[10px] text-ink-muted tabular-nums">
                        {t.fontFamily} · {t.fontSize} · w{t.fontWeight}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="rounded-xl border border-surface-border bg-surface-elevated p-3">
                <h3 className="mb-2 text-[12px] font-semibold">Spacing, Radii & Media</h3>
                <div className="space-y-2 text-[11px]">
                  <div>
                    <span className="text-ink-muted">Spacing:</span>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {snapshot.spacingScale.map((s) => (
                        <span key={s} className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px]">
                          {s}
                        </span>
                      ))}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1">
                      <span className="text-ink-muted">Radii:</span>
                      {snapshot.radiiScale.map((r) => (
                        <span key={r} className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px]">
                          {r}
                        </span>
                      ))}
                    </div>
                    {snapshot.assets && (
                      <button
                        type="button"
                        onClick={() => onSelectTab('assets')}
                        className="font-mono text-[10px] text-sky-400 hover:underline tabular-nums"
                      >
                        {snapshot.assets.svgCount} SVG · {snapshot.assets.imgCount} Img →
                      </button>
                    )}
                  </div>
                </div>
              </section>
            </div>

            <section className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[12px] font-semibold">Generated DESIGN.md</h3>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onCopyText(designMdText, 'Copied DESIGN.md')}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap transition hover:bg-blue-500"
                  >
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy DESIGN.md</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onCopyText(cssVarsText, 'Copied :root CSS Variables')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1.5 text-[11px] font-medium text-ink whitespace-nowrap transition hover:bg-surface-hover"
                  >
                    <Code2 className="h-3.5 w-3.5 text-sky-400" />
                    <span>Copy CSS :root</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadFile('DESIGN.md', designMdText, 'text/markdown;charset=utf-8')}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1.5 text-[11px] font-medium text-ink whitespace-nowrap transition hover:bg-surface-hover"
                  >
                    <Download className="h-3.5 w-3.5" />
                    <span>.md</span>
                  </button>
                </div>
              </div>
              <pre className="max-h-56 overflow-auto rounded-xl border border-surface-border bg-surface-elevated p-3 font-mono text-[11px] leading-relaxed text-ink-muted">
                {designMdText}
              </pre>
            </section>

            {/* Design System & Brand Token Drift Auditor */}
            <section className="space-y-2.5 rounded-xl border border-surface-border bg-surface-elevated p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-[12px] font-semibold text-ink">Token Drift Auditor</h3>
                  <p className="text-[11px] text-ink-muted">
                    Compare live page colors & radii against your brand baseline and snap off-token styles.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowDriftPanel((v) => !v)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                    showDriftPanel
                      ? 'border-blue-500 bg-blue-600 text-white'
                      : 'border-surface-border bg-surface-input text-ink hover:bg-surface-hover'
                  }`}
                >
                  <GitCompare className="h-3 w-3" />
                  <span>{showDriftPanel ? 'Hide Drift Audit' : 'Check Token Drift'}</span>
                </button>
              </div>

              {showDriftPanel && (
                <div className="space-y-2.5 border-t border-surface-border pt-2.5">
                  <div className="space-y-1">
                    <label htmlFor="morph-brand-baseline" className="text-[10px] font-medium text-ink-muted">
                      Brand Baseline (CSS variables, DESIGN.md, or hex palette)
                    </label>
                    <textarea
                      id="morph-brand-baseline"
                      rows={4}
                      value={brandBaselineText}
                      onChange={(e) => setBrandBaselineText(e.target.value)}
                      className="w-full rounded-lg border border-surface-border bg-surface-input p-2 font-mono text-[10.5px] text-ink focus:border-blue-500 focus:outline-none"
                    />
                  </div>

                  {driftFindings.length === 0 ? (
                    <p className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-300">
                      All scanned palette colors and border radii match the baseline tokens.
                    </p>
                  ) : (
                    <div className="space-y-1.5">
                      {driftFindings.slice(0, 6).map((finding) => (
                        <div
                          key={finding.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-surface-border bg-surface px-2.5 py-2 text-[11px]"
                        >
                          <div className="flex min-w-0 items-center gap-2">
                            {finding.kind === 'color' && (
                              <span
                                className="h-3.5 w-3.5 shrink-0 rounded border border-white/25"
                                style={{ backgroundColor: finding.foundValue }}
                              />
                            )}
                            <span className="font-mono font-medium text-ink">{finding.foundValue}</span>
                            <span className="text-ink-subtle">→ nearest</span>
                            <span className="font-mono font-semibold text-emerald-400">{finding.nearestToken}</span>
                          </div>
                          {finding.vreId && finding.quickFix && (
                            <button
                              type="button"
                              onClick={() => onTweakElementStyle(finding.vreId!, finding.quickFix!)}
                              className="rounded-md bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white whitespace-nowrap hover:bg-blue-500"
                            >
                              Snap Live
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        )}

        {/* 2. GRAB COMPONENT + IN-SITU QUICK TWEAKS */}
        {activeAction === 'grab-component' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-violet-500/35 bg-violet-500/10 p-3">
              <div>
                <h3 className="text-[12px] font-semibold text-ink">Target Lens Picker</h3>
                <p className="text-[11px] text-ink-muted">
                  Click any live element on the page (press ↑ while hovering to step to parent container).
                </p>
              </div>
              <button
                type="button"
                onClick={onStartPickMode}
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap transition hover:bg-violet-500"
              >
                <Target className="h-3.5 w-3.5" />
                <span>{grabbedSpec ? 'Grab Another Element' : 'Pick Element on Page'}</span>
              </button>
            </div>

            {grabbedNode && grabbedSpec ? (
              <div className="space-y-3 rounded-xl border border-surface-border bg-surface-elevated p-4">
                {/* React Parent Hierarchy Breadcrumbs */}
                {grabbedNode.hierarchy.length > 1 && (
                  <nav aria-label="Component parent breadcrumbs" className="flex flex-wrap items-center gap-1 text-[10px]">
                    <span className="mr-1 font-mono text-ink-subtle">Tree:</span>
                    {grabbedNode.hierarchy.map((h, i) => {
                      const isCurrent = h.vreId === grabbedNode.vreId;
                      return (
                        <React.Fragment key={`${h.vreId}-${i}`}>
                          {i > 0 && <ChevronRight className="h-3 w-3 text-ink-subtle" />}
                          <button
                            type="button"
                            onClick={() => onGrabLandmark(h.vreId)}
                            className={`rounded px-1.5 py-0.5 font-mono transition-colors ${
                              isCurrent
                                ? 'bg-violet-600 font-semibold text-white'
                                : 'bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink'
                            }`}
                          >
                            {h.componentName}
                          </button>
                        </React.Fragment>
                      );
                    })}
                  </nav>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-[13px] font-bold text-violet-400">
                        &lt;{grabbedSpec.componentName} /&gt;
                      </span>
                      <span className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-ink-muted tabular-nums">
                        {grabbedSpec.dimensions}
                      </span>
                      <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[10px] text-emerald-400 tabular-nums">
                        {grabbedSpec.contrastLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 font-mono text-[10px] text-ink-subtle">{grabbedSpec.sourceLabel}</p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onLocateElement(grabbedNode.vreId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap hover:bg-surface-hover"
                    >
                      <LocateFixed className="h-3 w-3 text-sky-400" />
                      <span>Locate</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onExtractSvgAsset(grabbedNode.vreId)}
                      className="inline-flex items-center gap-1 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap hover:bg-surface-hover"
                    >
                      <span>SVG / Img</span>
                    </button>
                    {onEditInStudio && (
                      <button
                        type="button"
                        onClick={() => onEditInStudio(grabbedNode.vreId, undefined, grabbedSpec.componentName)}
                        className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-300 whitespace-nowrap hover:bg-violet-500/25"
                      >
                        <SlidersHorizontal className="h-3 w-3" />
                        <span>Edit in Studio</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onCopyText(activeGrabCode, `Copied ${activeGrabLabel}`)}
                      className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-blue-500"
                    >
                      <Copy className="h-3 w-3" />
                      <span>Copy {activeGrabLabel}</span>
                    </button>
                  </div>
                </div>

                {/* In-Situ Live Quick Tweaks */}
                <div className="space-y-2.5 rounded-xl border border-surface-border bg-surface p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink">
                      <SlidersHorizontal className="h-3.5 w-3.5 text-blue-400" />
                      <span>Live Element Quick Tweaks</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => onResetElement(grabbedNode.vreId)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
                    >
                      <RotateCcw className="h-2.5 w-2.5" />
                      <span>Reset Element</span>
                    </button>
                  </div>

                  {grabbedNode.textContent !== null && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <label htmlFor="morph-inline-copy" className="text-[10px] font-medium text-ink-muted">
                        Copy:
                      </label>
                      <input
                        id="morph-inline-copy"
                        type="text"
                        value={draftText}
                        onChange={(e) => setDraftText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            onApplyElementText(grabbedNode.vreId, draftText);
                          }
                        }}
                        className="min-w-[160px] flex-1 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] text-ink focus:border-blue-500 focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => onApplyElementText(grabbedNode.vreId, draftText)}
                        className="rounded-lg bg-blue-600 px-2.5 py-1 text-[10px] font-semibold text-white whitespace-nowrap hover:bg-blue-500"
                      >
                        Apply Text
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border pb-2">
                    <span className="text-[10px] font-medium text-ink-muted">Interactive State Preview:</span>
                    <div className="inline-flex rounded-lg border border-surface-border bg-surface-input p-0.5 text-[10px]">
                      {(
                        [
                          ['rest', 'Rest', {}],
                          ['hover', 'Hover', { transform: 'translateY(-2px)', boxShadow: '0 12px 28px rgba(0, 0, 0, 0.28)' }],
                          ['focus', 'Focus Ring', { outline: '2px solid #3b82f6', outlineOffset: '2px' }],
                        ] as const
                      ).map(([stateId, stateLabel, stateStyles]) => (
                        <button
                          key={stateId}
                          type="button"
                          onClick={() => {
                            setGrabState(stateId);
                            if (stateId === 'rest') {
                              onTweakElementStyle(grabbedNode.vreId, { transform: '', boxShadow: '', outline: '', outlineOffset: '' });
                            } else {
                              onTweakElementStyle(grabbedNode.vreId, { ...stateStyles });
                            }
                          }}
                          className={`rounded-md px-2 py-0.5 font-medium whitespace-nowrap transition-colors ${
                            grabState === stateId ? 'bg-blue-600 text-white' : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {stateLabel}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 text-[10px]">
                    <div className="flex items-center gap-1">
                      <span className="text-ink-muted">Radius:</span>
                      <button
                        type="button"
                        aria-label="Decrease radius"
                        onClick={() => {
                          const next = Math.max(0, radiusPx - 4);
                          setRadiusPx(next);
                          onTweakElementStyle(grabbedNode.vreId, { borderRadius: `${next}px` });
                        }}
                        className="flex h-5 w-5 items-center justify-center rounded border border-surface-border bg-surface-input text-ink-muted hover:border-blue-500 hover:text-ink"
                      >
                        <Minus className="h-2.5 w-2.5" />
                      </button>
                      <span className="min-w-[30px] text-center font-mono text-ink tabular-nums">{radiusPx}px</span>
                      <button
                        type="button"
                        aria-label="Increase radius"
                        onClick={() => {
                          const next = Math.min(48, radiusPx + 4);
                          setRadiusPx(next);
                          onTweakElementStyle(grabbedNode.vreId, { borderRadius: `${next}px` });
                        }}
                        className="flex h-5 w-5 items-center justify-center rounded border border-surface-border bg-surface-input text-ink-muted hover:border-blue-500 hover:text-ink"
                      >
                        <Plus className="h-2.5 w-2.5" />
                      </button>
                      {(['0px', '8px', '14px', '24px'] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            setRadiusPx(parseInt(r, 10));
                            onTweakElementStyle(grabbedNode.vreId, { borderRadius: r });
                          }}
                          className="rounded border border-surface-border bg-surface-input px-1.5 py-0.5 font-mono text-ink-muted hover:border-blue-500 hover:text-ink"
                        >
                          {r}
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-1">
                      <span className="text-ink-muted">Pad:</span>
                      <button
                        type="button"
                        aria-label="Decrease padding"
                        onClick={() => {
                          const next = Math.max(0, padPx - 4);
                          setPadPx(next);
                          onTweakElementStyle(grabbedNode.vreId, { padding: `${next}px` });
                        }}
                        className="flex h-5 w-5 items-center justify-center rounded border border-surface-border bg-surface-input text-ink-muted hover:border-blue-500 hover:text-ink"
                      >
                        <Minus className="h-2.5 w-2.5" />
                      </button>
                      <span className="min-w-[30px] text-center font-mono text-ink tabular-nums">{padPx}px</span>
                      <button
                        type="button"
                        aria-label="Increase padding"
                        onClick={() => {
                          const next = Math.min(64, padPx + 4);
                          setPadPx(next);
                          onTweakElementStyle(grabbedNode.vreId, { padding: `${next}px` });
                        }}
                        className="flex h-5 w-5 items-center justify-center rounded border border-surface-border bg-surface-input text-ink-muted hover:border-blue-500 hover:text-ink"
                      >
                        <Plus className="h-2.5 w-2.5" />
                      </button>
                      {(['8px', '16px', '24px'] as const).map((p) => (
                        <button
                          key={p}
                          type="button"
                          onClick={() => {
                            setPadPx(parseInt(p, 10));
                            onTweakElementStyle(grabbedNode.vreId, { padding: p });
                          }}
                          className="rounded border border-surface-border bg-surface-input px-1.5 py-0.5 font-mono text-ink-muted hover:border-blue-500 hover:text-ink"
                        >
                          {p}
                        </button>
                      ))}
                    </div>

                    {(grabbedNode.computedBox.display.includes('flex') ||
                      grabbedNode.computedBox.display.includes('grid')) && (
                      <div className="flex items-center gap-1">
                        <span className="text-ink-muted">Gap:</span>
                        <button
                          type="button"
                          aria-label="Decrease gap"
                          onClick={() => {
                            const next = Math.max(0, gapPx - 4);
                            setGapPx(next);
                            onTweakElementStyle(grabbedNode.vreId, { gap: `${next}px` });
                          }}
                          className="flex h-5 w-5 items-center justify-center rounded border border-surface-border bg-surface-input text-ink-muted hover:border-blue-500 hover:text-ink"
                        >
                          <Minus className="h-2.5 w-2.5" />
                        </button>
                        <span className="min-w-[30px] text-center font-mono text-ink tabular-nums">{gapPx}px</span>
                        <button
                          type="button"
                          aria-label="Increase gap"
                          onClick={() => {
                            const next = Math.min(64, gapPx + 4);
                            setGapPx(next);
                            onTweakElementStyle(grabbedNode.vreId, { gap: `${next}px` });
                          }}
                          className="flex h-5 w-5 items-center justify-center rounded border border-surface-border bg-surface-input text-ink-muted hover:border-blue-500 hover:text-ink"
                        >
                          <Plus className="h-2.5 w-2.5" />
                        </button>
                      </div>
                    )}

                    <div className="flex items-center gap-1">
                      <span className="text-ink-muted">Ink:</span>
                      {[
                        ['#ffffff', 'White'],
                        ['#18181b', 'Ink Black'],
                        ['#3b82f6', 'Cobalt'],
                        ['#10b981', 'Emerald'],
                      ].map(([hex, label]) => (
                        <button
                          key={hex}
                          type="button"
                          title={`Set text color to ${label}`}
                          onClick={() => onTweakElementStyle(grabbedNode.vreId, { color: hex })}
                          className="h-4 w-4 rounded border border-white/25 transition-transform hover:scale-110"
                          style={{ backgroundColor: hex }}
                        />
                      ))}
                    </div>
                  </div>
                </div>

                <div className="space-y-1">
                  <span className="text-[11px] font-medium text-ink-muted">Computed Tailwind DNA</span>
                  <div className="rounded-lg border border-surface-border bg-surface p-2 font-mono text-[11px] text-sky-400">
                    {grabbedSpec.tailwindClasses}
                  </div>
                </div>

                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-ink-muted">Export Output</span>
                    <div className="inline-flex rounded-lg border border-surface-border bg-surface-input p-0.5 text-[10px]">
                      {(
                        [
                          ['tsx', 'React TSX'],
                          ['html', 'Clean HTML'],
                          ['css', 'CSS Styles'],
                          ['prompt', 'AI Prompt'],
                        ] as const
                      ).map(([id, label]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setGrabFormat(id)}
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium whitespace-nowrap transition-colors ${
                            grabFormat === id ? 'bg-blue-600 text-white' : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {id === 'prompt' && <Wand2 className="h-2.5 w-2.5" />}
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <pre className="max-h-44 overflow-auto rounded-lg border border-surface-border bg-surface p-2.5 font-mono text-[11px] text-ink-muted">
                    {activeGrabCode}
                  </pre>
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                <p className="text-[11px] font-medium text-ink-muted">Or instant-grab a discovered landmark:</p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {snapshot.regions.slice(0, 9).map((reg) => (
                    <button
                      key={reg.vreId}
                      type="button"
                      onClick={() => onGrabLandmark(reg.vreId)}
                      className="flex flex-col gap-0.5 rounded-xl border border-surface-border bg-surface-elevated p-2.5 text-left transition-colors hover:border-violet-500/50"
                    >
                      <span className="truncate font-mono text-[11px] font-semibold text-violet-400">
                        &lt;{reg.componentName} /&gt;
                      </span>
                      <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                        {reg.role} · {reg.rect.width}×{reg.rect.height}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* 3. AI LAYOUT PROPOSALS */}
        {activeAction === 'ai-layout' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-ink-muted">
                Structural upgrades grounded in the active DOM. Test responsive frames, preview live, or copy CSS.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <div
                  className="inline-flex rounded-lg border border-surface-border bg-surface-input p-0.5 text-[10px]"
                  role="group"
                  aria-label="Live viewport tester"
                >
                  <button
                    type="button"
                    onClick={() => onSetViewportMode('full')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium whitespace-nowrap ${
                      viewportMode === 'full' ? 'bg-blue-600 text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Monitor className="h-3 w-3" />
                    <span>Full</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetViewportMode('tablet')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium whitespace-nowrap ${
                      viewportMode === 'tablet' ? 'bg-blue-600 text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Tablet className="h-3 w-3" />
                    <span>768px</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onSetViewportMode('mobile')}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium whitespace-nowrap ${
                      viewportMode === 'mobile' ? 'bg-blue-600 text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    <Smartphone className="h-3 w-3" />
                    <span>390px</span>
                  </button>
                </div>

                {(activePreviewId || viewportMode !== 'full') && (
                  <button
                    type="button"
                    onClick={onClearPreview}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-300 whitespace-nowrap"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Restore Original</span>
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {layoutConcepts.map((concept) => {
                const isPreviewing = activePreviewId === concept.id;
                return (
                  <article
                    key={concept.id}
                    className={`flex flex-col justify-between gap-3 rounded-xl border p-3 transition-colors ${
                      isPreviewing
                        ? 'border-blue-500 bg-blue-500/10'
                        : 'border-surface-border bg-surface-elevated'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <LayoutDiagramSvg kind={concept.diagramKind} />
                      <div>
                        <h3 className="text-[12px] font-semibold">{concept.title}</h3>
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{concept.rationale}</p>
                      </div>
                      <ul className="space-y-1">
                        {concept.keyImprovements.map((imp) => (
                          <li key={imp} className="flex items-center gap-1.5 text-[10px] text-emerald-400">
                            <Check className="h-3 w-3 shrink-0" />
                            <span>{imp}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="flex items-center gap-1.5 border-t border-surface-border pt-2.5">
                      <button
                        type="button"
                        onClick={() => (isPreviewing ? onClearPreview() : onPreviewLayout(concept))}
                        className={`flex flex-1 items-center justify-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold whitespace-nowrap transition ${
                          isPreviewing
                            ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                            : 'bg-blue-600 text-white hover:bg-blue-500'
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5 shrink-0" />
                        <span>{isPreviewing ? 'Restore' : 'Preview Live'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onCopyText(buildLayoutCssPatch(concept), `Copied "${concept.title}" CSS`)}
                        title="Copy layout CSS patch"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-surface-border bg-surface-input text-sky-400 hover:bg-surface-hover"
                      >
                        <Code2 className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onCopyText(concept.codeIntent, `Copied "${concept.title}" prompt`)}
                        title="Copy layout AI prompt"
                        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-surface-border bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}

        {/* 4. PAGE AUDIT */}
        {activeAction === 'page-audit' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-surface-border bg-surface-elevated p-3">
              <div className="flex flex-wrap items-center gap-3 text-[11px] tabular-nums">
                <span>
                  <strong className="font-mono text-emerald-400">
                    {snapshot.contrastPassCount}/{snapshot.contrastTotalCount}
                  </strong>{' '}
                  WCAG AA
                </span>
                <span>
                  <strong className="font-mono text-sky-400">{snapshot.h1BodyRatio}×</strong> H1/Body
                </span>
                <span>
                  <strong className="font-mono text-amber-400">{snapshot.overflowCount}</strong> Overflows
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {focusableCount > 0 && (
                  <button
                    type="button"
                    onClick={onToggleTabOrder}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                      showTabOrder
                        ? 'border-sky-500 bg-sky-500/20 text-sky-300'
                        : 'border-surface-border bg-surface-input text-ink hover:bg-surface-hover'
                    }`}
                  >
                    <ListOrdered className="h-3 w-3 text-sky-400" />
                    <span>Tab Order ({focusableCount})</span>
                  </button>
                )}
                {unfixedAutoIssues.length > 0 && (
                  <button
                    type="button"
                    onClick={() => onFixAllAuditIssues(snapshot.auditIssues)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-blue-500"
                  >
                    <Wand2 className="h-3 w-3" />
                    <span>Fix All ({unfixedAutoIssues.length})</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => onCopyText(buildAuditMarkdown(snapshot), 'Copied Page Audit Report')}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap hover:bg-surface-hover"
                >
                  <Copy className="h-3 w-3" />
                  <span>Copy Report</span>
                </button>
              </div>
            </div>

            {snapshot.auditIssues.length === 0 ? (
              <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-5 text-center">
                <CheckCircle2 className="mx-auto h-6 w-6 text-emerald-400" />
                <p className="mt-2 text-[12px] font-semibold">All automated contrast, overflow, and tap-target checks passed.</p>
              </div>
            ) : (
              <div className="space-y-2">
                {snapshot.auditIssues.map((issue, idx) => {
                  const isFixed = appliedFixIds.includes(issue.id);
                  const isSelected = activeAuditIssueId === issue.id;
                  return (
                    <div
                      key={issue.id}
                      className={`flex flex-col gap-2.5 rounded-xl border p-3 transition-colors sm:flex-row sm:items-center sm:justify-between ${
                        isSelected
                          ? 'border-blue-500 bg-blue-500/10'
                          : 'border-surface-border bg-surface-elevated'
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <span
                          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md font-mono text-[10px] font-bold text-white ${
                            issue.severity === 'high'
                              ? 'bg-rose-500'
                              : issue.severity === 'medium'
                              ? 'bg-amber-500'
                              : 'bg-sky-600'
                          }`}
                        >
                          {idx + 1}
                        </span>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="text-[12px] font-semibold">{issue.title}</span>
                            {issue.componentName && (
                              <span className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                                &lt;{issue.componentName} /&gt;
                              </span>
                            )}
                          </div>
                          <p className="mt-0.5 text-[11px] text-ink-muted">{issue.detail}</p>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1.5">
                        {issue.vreId && (
                          <button
                            type="button"
                            onClick={() => onLocateIssue(issue)}
                            className="inline-flex items-center gap-1 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap hover:bg-surface-hover"
                          >
                            <LocateFixed className="h-3 w-3 text-sky-400" />
                            <span>Locate</span>
                          </button>
                        )}
                        {issue.quickFix && issue.vreId && (
                          <button
                            type="button"
                            onClick={() => onApplyAuditFix(issue)}
                            disabled={isFixed}
                            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold whitespace-nowrap ${
                              isFixed
                                ? 'bg-emerald-500/20 text-emerald-400'
                                : 'bg-blue-600 text-white hover:bg-blue-500'
                            }`}
                          >
                            <Check className="h-3 w-3" />
                            <span>{isFixed ? 'Fixed Live' : 'Preview Fix'}</span>
                          </button>
                        )}
                        {issue.vreId && onEditInStudio && (
                          <button
                            type="button"
                            onClick={() => onEditInStudio(issue.vreId!, issue.quickFix, issue.title)}
                            className="inline-flex items-center gap-1 rounded-lg border border-violet-500/40 bg-violet-500/15 px-2.5 py-1 text-[11px] font-medium text-violet-300 whitespace-nowrap hover:bg-violet-500/25"
                          >
                            <SlidersHorizontal className="h-3 w-3" />
                            <span>Edit in Studio</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* 5. ASSETS & HEADING TREE */}
        {activeAction === 'assets' && (
          <div className="space-y-4">
            <section className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-[12px] font-semibold">Extracted SVG & Image Assets</h3>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                    {extractedAssets.length} harvested from live DOM
                  </span>
                  <button
                    type="button"
                    onClick={handleDownloadAssetZip}
                    className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[10px] font-semibold text-white whitespace-nowrap hover:bg-blue-500"
                  >
                    <Archive className="h-3 w-3" />
                    <span>Export Pack (.zip)</span>
                  </button>
                </div>
              </div>

              {extractedAssets.length === 0 ? (
                <div className="rounded-xl border border-surface-border bg-surface-elevated p-4 text-center text-[11px] text-ink-muted">
                  No inline SVG graphics or rendered images found in visible page sections.
                </div>
              ) : (
                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {extractedAssets.map((asset) => {
                    const previewSrc =
                      asset.kind === 'svg'
                        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(asset.content)}`
                        : asset.content;
                    return (
                      <div
                        key={asset.id}
                        className="flex items-center gap-3 rounded-xl border border-surface-border bg-surface-elevated p-2.5"
                      >
                        <div
                          className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border p-1.5 ${
                            asset.kind === 'svg'
                              ? 'border-[#d6d3cb] bg-[#f4f3ef]'
                              : 'border-surface-border bg-surface-input'
                          }`}
                        >
                          <img
                            src={previewSrc}
                            alt={asset.label}
                            className="max-h-full max-w-full object-contain"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span className="truncate text-[11px] font-semibold text-ink">{asset.label}</span>
                            {asset.kind === 'img' && asset.alt === undefined && (
                              <span className="shrink-0 rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[9px] text-amber-300">
                                no alt
                              </span>
                            )}
                          </div>
                          <p className="font-mono text-[10px] text-ink-muted tabular-nums">
                            {asset.kind.toUpperCase()} · {asset.width}×{asset.height}
                          </p>
                          <div className="mt-1.5 flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => onCopyText(asset.content, `Copied ${asset.kind === 'svg' ? 'SVG markup' : 'image URL'}`)}
                              className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-500"
                            >
                              <Copy className="h-2.5 w-2.5" />
                              <span>{asset.kind === 'svg' ? 'Copy SVG' : 'Copy URL'}</span>
                            </button>
                            {asset.kind === 'svg' && (
                              <button
                                type="button"
                                onClick={() =>
                                  downloadFile(
                                    `${asset.label.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'asset'}.svg`,
                                    asset.content,
                                    'image/svg+xml;charset=utf-8'
                                  )
                                }
                                className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-input px-1.5 py-0.5 text-[10px] text-ink-muted hover:text-ink"
                                title="Download .svg file"
                              >
                                <Download className="h-2.5 w-2.5" />
                                <span>.svg</span>
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => onLocateElement(asset.vreId)}
                              className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-input px-1.5 py-0.5 text-[10px] text-ink-muted hover:text-ink"
                              title="Locate on page"
                            >
                              <LocateFixed className="h-2.5 w-2.5 text-sky-400" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Document Heading Structure */}
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
                  <ListTree className="h-3.5 w-3.5 text-sky-400" />
                  <span>Document Heading Outline (H1–H4)</span>
                </h3>
                <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                  {headingOutline.length} headings
                </span>
              </div>
              {headingOutline.length === 0 ? (
                <p className="rounded-xl border border-surface-border bg-surface-elevated p-3 text-[11px] text-ink-muted">
                  No H1–H4 headings found in main document body.
                </p>
              ) : (
                <div className="divide-y divide-surface-border overflow-hidden rounded-xl border border-surface-border bg-surface-elevated">
                  {headingOutline.map((h) => {
                    const indent = h.level === 1 ? 'pl-3' : h.level === 2 ? 'pl-6' : h.level === 3 ? 'pl-9' : 'pl-12';
                    return (
                      <div
                        key={h.vreId}
                        className={`flex items-center justify-between gap-2 py-2 pr-3 ${indent}`}
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <span className="shrink-0 rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-400">
                            H{h.level}
                          </span>
                          <span className="truncate text-[11px] font-medium text-ink">{h.text}</span>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="font-mono text-[10px] text-ink-subtle tabular-nums">{h.fontSize}</span>
                          <button
                            type="button"
                            onClick={() => onLocateElement(h.vreId)}
                            className="rounded border border-surface-border bg-surface-input px-2 py-0.5 text-[10px] text-ink-muted hover:text-ink"
                          >
                            Locate
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Loaded Web Fonts Inventory */}
            <section className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
                  <Type className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Loaded Web Fonts</span>
                </h3>
                <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                  {loadedFonts.length > 0 ? `${loadedFonts.length} font faces` : `${snapshot.assets?.fonts.length ?? 0} system stack`}
                </span>
              </div>
              {loadedFonts.length === 0 ? (
                <p className="rounded-xl border border-surface-border bg-surface-elevated p-3 text-[11px] text-ink-muted">
                  Using system font stack ({snapshot.assets?.fonts.join(', ') || 'system-ui'}).
                </p>
              ) : (
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  {loadedFonts.map((font, idx) => (
                    <div
                      key={`${font.family}-${font.weight}-${idx}`}
                      className="flex items-center justify-between gap-2 rounded-xl border border-surface-border bg-surface-elevated px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-[11px] font-semibold text-ink">{font.family}</p>
                        <p className="font-mono text-[10px] text-ink-muted tabular-nums">
                          {font.weight} · {font.style}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-medium ${
                          font.status === 'loaded'
                            ? 'bg-emerald-500/15 text-emerald-300'
                            : 'bg-amber-500/15 text-amber-300'
                        }`}
                      >
                        {font.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        )}

        {/* 6. MOTION FLOW */}
        {activeAction === 'motion-flow' && (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-ink-muted">
                Per-landmark micro-choreography inferred from visible sections. Preview WAAPI motion live.
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex rounded-lg border border-surface-border bg-surface-input p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setMotionFormat('framer')}
                    className={`rounded-md px-2 py-1 font-medium whitespace-nowrap ${
                      motionFormat === 'framer' ? 'bg-blue-600 text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Framer Motion
                  </button>
                  <button
                    type="button"
                    onClick={() => setMotionFormat('css')}
                    className={`rounded-md px-2 py-1 font-medium whitespace-nowrap ${
                      motionFormat === 'css' ? 'bg-blue-600 text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    Pure CSS
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => onPlayAllMotion(motionItems)}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-pink-600 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-pink-500"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Play All Sequence</span>
                </button>
              </div>
            </div>

            <div className="space-y-2">
              {motionItems.map((item) => {
                const snippet = motionFormat === 'framer' ? item.framerHint : item.cssHint;
                return (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-border bg-surface-elevated p-3"
                  >
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[12px] font-semibold">{item.roleLabel}</span>
                        <span className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-pink-400">
                          &lt;{item.componentName} /&gt;
                        </span>
                        <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                          {item.trigger} · {item.durationMs}ms
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-muted">{item.rationale}</p>
                      <p className="truncate font-mono text-[10px] text-sky-400">{snippet}</p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onPlayMotion(item)}
                        className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-blue-500"
                      >
                        <Play className="h-3 w-3" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onCopyText(
                            snippet,
                            `Copied ${item.roleLabel} (${motionFormat === 'framer' ? 'Framer' : 'CSS'})`
                          )
                        }
                        className="flex h-7 w-7 items-center justify-center rounded-lg border border-surface-border bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink"
                        title="Copy animation snippet"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 7. THEME REMIX & VISION SIMULATOR */}
        {activeAction === 'theme-remix' && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] text-ink-muted">
                Remix any site’s surface palette globally or test accessibility with live vision filters.
              </p>
              {((activeThemeRemixId && activeThemeRemixId !== 'remix-original') || activeVisionFilterId !== 'none') && (
                <button
                  type="button"
                  onClick={onClearPreview}
                  className="inline-flex items-center gap-1 rounded-lg border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-[11px] font-medium text-amber-300 whitespace-nowrap"
                >
                  <RotateCcw className="h-3 w-3" />
                  <span>Reset Palette</span>
                </button>
              )}
            </div>

            <section className="rounded-xl border border-surface-border bg-surface-elevated p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-[11px] font-semibold">Accessibility Vision Simulator</h3>
                <span className="font-mono text-[10px] text-ink-subtle">Applies only to target site</span>
              </div>
              <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {VISION_FILTERS.map((vf) => {
                  const selected = activeVisionFilterId === vf.id;
                  return (
                    <button
                      key={vf.id}
                      type="button"
                      onClick={() => onSelectVisionFilter(vf.id)}
                      className={`rounded-lg border px-2.5 py-1.5 text-left transition-colors last:col-span-2 sm:last:col-span-1 ${
                        selected
                          ? 'border-blue-500 bg-blue-500/15 text-ink'
                          : 'border-surface-border bg-surface-input text-ink-muted hover:text-ink'
                      }`}
                    >
                      <p className="truncate text-[11px] font-semibold">{vf.label}</p>
                      <p className="truncate text-[10px] text-ink-subtle">{vf.detail}</p>
                    </button>
                  );
                })}
              </div>
            </section>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {THEME_REMIX_OPTIONS.map((opt) => {
                const isSelected = activeThemeRemixId === opt.id;
                return (
                  <article
                    key={opt.id}
                    className={`flex flex-col justify-between gap-3 rounded-xl border p-3.5 transition-colors ${
                      isSelected
                        ? 'border-cyan-500 bg-cyan-500/10'
                        : 'border-surface-border bg-surface-elevated'
                    }`}
                  >
                    <div className="space-y-2.5">
                      <div className="flex items-center gap-1.5">
                        {opt.swatches.map((hex, idx) => (
                          <span
                            key={`${opt.id}-${idx}`}
                            className="h-6 flex-1 rounded-md border border-white/15"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                      <div>
                        <h3 className="text-[12px] font-semibold">{opt.name}</h3>
                        <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">{opt.summary}</p>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => onApplyThemeRemix(opt)}
                      className={`inline-flex w-full items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap transition ${
                        isSelected
                          ? 'bg-emerald-600 text-white'
                          : 'bg-blue-600 text-white hover:bg-blue-500'
                      }`}
                    >
                      <Palette className="h-3.5 w-3.5" />
                      <span>{isSelected ? 'Active on Page' : 'Preview Theme'}</span>
                    </button>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
