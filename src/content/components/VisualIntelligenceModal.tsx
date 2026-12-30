import React, { useEffect, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import { Check, PanelLeft, PanelRight, X } from 'lucide-react';
import type { ScanDiffSummary } from '../../utils/scanDiff';
import type {
  DesignToken,
  FiberNodeInfo,
  QuickActionKind,
  VisualAuditIssue,
  VisualScanSnapshot,
} from '../../types/editor';
import { downloadFile } from '../../utils/download';
import { classifyEnvironmentHost } from '../../utils/hardening';
import {
  synthesizeCssVariables,
  synthesizeDesignMd,
} from '../../core/tokens/visualAnalyzer';
import { createZipBlob } from '../../utils/zipPackager';
import type { DeepScanReport } from '../../utils/deepScan';
import type { ParsedDesignMdTokens } from '../../core/tokens/designMdParser';
import type { HoverHighlightTarget } from '../../utils/hoverHighlight';
import type { AttentionHeatmapResult, VonRestorffFinding } from '../../core/audit/attentionHeatmap';
import {
  LENS_PILLARS,
  getDefaultActionForPillar,
  resolveLensPillar,
} from '../lensRegistry';
import { DesignMdTab } from './lens-tabs/DesignMdTab';
import { GrabComponentTab } from './lens-tabs/GrabComponentTab';
import { PageAuditTab } from './lens-tabs/PageAuditTab';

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
  liveCssDiff?: string;
  appliedFixIds: string[];
  activeAuditIssueId: string | null;
  canUndo?: boolean;
  showTabOrder: boolean;
  showAttentionHeatmap?: boolean;
  attentionHeatmap?: AttentionHeatmapResult | null;
  compareOriginal?: boolean;
  theme?: 'dark' | 'light';
  onUndo?: () => void;
  onToggleTabOrder: () => void;
  onToggleAttentionHeatmap?: () => void;
  onFixAttentionFocus?: (finding: VonRestorffFinding) => void;
  onToggleCompare?: () => void;
  onSelectTab: (action: QuickActionKind) => void;
  onStartPickMode: () => void;
  onGrabLandmark?: (vreId: string) => void;
  onLocateElement: (vreId: string) => void;
  onHoverElement?: (target: HoverHighlightTarget | null) => void;
  onTweakElementStyle: (vreId: string, styles: Record<string, string>) => void;
  onApplyElementText?: (vreId: string, text: string) => void;
  onResetElement?: (vreId: string) => void;
  onLocateIssue: (issue: VisualAuditIssue) => void;
  onApplyAuditFix: (issue: VisualAuditIssue) => void;
  onFixAllAuditIssues: (issues: VisualAuditIssue[]) => void;
  onRescan: () => void;
  onRunAiDesignReview?: () => void;
  onEditInStudio?: (vreId: string, quickFix?: Record<string, string>, label?: string) => void;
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

function loadDockSide(): 'left' | 'right' {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return 'right';
    const parsed = JSON.parse(raw) as { side?: string };
    return parsed.side === 'left' ? 'left' : 'right';
  } catch {
    return 'right';
  }
}

export const VisualIntelligenceModal: React.FC<VisualIntelligenceModalProps> = ({
  activeAction,
  snapshot,
  deepScan = null,
  scanScore = null,
  scanScoreDelta = null,
  scanError = null,
  scanning = false,
  scanStageIndex = 0,
  scanProgress = 0,
  designTokens,
  grabbedNode,
  liveCssDiff = '',
  appliedFixIds,
  activeAuditIssueId,
  showTabOrder,
  showAttentionHeatmap = false,
  attentionHeatmap = null,
  theme = 'dark',
  onToggleTabOrder,
  onToggleAttentionHeatmap,
  onFixAttentionFocus,
  onSelectTab,
  onStartPickMode,
  onLocateElement,
  onHoverElement,
  onTweakElementStyle,
  onLocateIssue,
  onApplyAuditFix,
  onFixAllAuditIssues,
  onRescan,
  onRunAiDesignReview,
  onEditInStudio,
  onCopyText,
  importedDesignMd = null,
  onImportDesignMd,
  onClearImportedDesignMd,
  onClose,
}) => {
  const [side, setSide] = useState<'left' | 'right'>(() => loadDockSide());
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false
  );
  const scrollBodyRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onResize = () => setIsMobileViewport(window.innerWidth < 640);
    window.addEventListener('resize', onResize, { passive: true });
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (scrollBodyRef.current) {
      scrollBodyRef.current.scrollTop = 0;
    }
  }, [activeAction]);

  const toggleDockSide = () => {
    const next: 'left' | 'right' = side === 'right' ? 'left' : 'right';
    setSide(next);
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify({ side: next }));
    } catch {
      // ignore storage quota errors
    }
  };

  const activePillar = resolveLensPillar(activeAction);
  const designMdText = snapshot ? synthesizeDesignMd(snapshot, designTokens) : '';
  const cssVarsText = snapshot ? synthesizeCssVariables(snapshot, designTokens) : '';
  const unfixedAutoIssues = snapshot
    ? snapshot.auditIssues.filter((i) => i.vreId && i.quickFix && !appliedFixIds.includes(i.id))
    : [];
  const remainingAuditCount = snapshot
    ? snapshot.auditIssues.filter((i) => !appliedFixIds.includes(i.id)).length
    : 0;
  const extractedAssets = snapshot?.extractedAssets ?? [];
  const loadedFonts = snapshot?.loadedFonts ?? [];
  const focusableCount = snapshot?.focusableElements?.length ?? 0;

  const handleDownloadAssetZip = () => {
    const files: Array<{ name: string; content: string }> = [
      { name: 'DESIGN.md', content: designMdText },
      { name: 'tokens.css', content: cssVarsText },
    ];
    if (liveCssDiff.trim().length > 0) {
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
      aria-label="Morph Lens"
      style={{
        zIndex: Z_LAYERS.DOCKED_CHROME,
        backgroundColor: theme === 'light' ? 'rgba(250, 249, 246, 0.92)' : 'rgba(20, 21, 24, 0.92)',
        opacity: 1,
        isolation: 'isolate',
        backdropFilter: 'blur(14px) saturate(135%)',
        WebkitBackdropFilter: 'blur(14px) saturate(135%)',
        border: theme === 'light' ? '1px solid rgba(15, 23, 42, 0.08)' : '1px solid rgba(255, 255, 255, 0.08)',
        boxShadow:
          theme === 'light'
            ? 'inset 0 1px 0 rgba(255, 255, 255, 0.75), 0 0 0 1px rgba(15, 23, 42, 0.05), 0 16px 40px rgba(15, 23, 42, 0.1)'
            : 'inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 0 0 1px rgba(0, 0, 0, 0.38), 0 20px 48px rgba(0, 0, 0, 0.42)',
        ...(isMobileViewport
          ? { left: 12, right: 12, bottom: 72 }
          : {
              ...(side === 'left' ? { left: 12 } : { right: 12 }),
              top: 12,
              bottom: 68,
              width: Math.min(380, typeof window !== 'undefined' ? window.innerWidth - 24 : 380),
            }),
      }}
      className={`morph-enter morph-island pointer-events-auto fixed flex flex-col overflow-hidden rounded-[20px] text-ink ${
        isMobileViewport ? 'max-h-[60vh]' : ''
      }`}
    >
      {/* Lean Header: Title · Dock Left/Right · Close */}
      <header
        className="flex shrink-0 items-center justify-between gap-2 px-4 py-3"
        style={{ borderBottom: '1px solid var(--morph-hairline)' }}
      >
        <div className="flex min-w-0 items-center gap-2">
          <h2 className="truncate text-[13px] font-semibold tracking-[-0.01em] text-ink">
            Morph Lens
          </h2>
          {(() => {
            const env = classifyEnvironmentHost();
            return (
              <span
                title={`Environment: ${env.label}`}
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-1.5 py-0.5 font-mono text-[11px] leading-none font-medium ${env.badgeClass}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${env.dotClass}`} />
                <span>{env.label}</span>
              </span>
            );
          })()}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {!isMobileViewport && (
            <button
              type="button"
              onClick={toggleDockSide}
              aria-label={side === 'right' ? 'Dock Left' : 'Dock Right'}
              title={side === 'right' ? 'Dock Left' : 'Dock Right'}
              className="flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest hover:text-ink"
            >
              {side === 'right' ? (
                <PanelLeft className="h-4 w-4" strokeWidth={1.5} />
              ) : (
                <PanelRight className="h-4 w-4" strokeWidth={1.5} />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Morph Lens"
            title="Close (Esc)"
            className="flex h-8 w-8 items-center justify-center rounded-[8px] text-ink-muted transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest hover:text-ink"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>
      </header>

      {/* Error Notice */}
      {scanError && (
        <div
          role="alert"
          className="flex shrink-0 items-center justify-between gap-2 bg-amber-500/10 px-4 py-2 text-[11px] text-amber-500"
          style={{ borderBottom: '1px solid var(--morph-hairline)' }}
        >
          <span className="truncate">{scanError}</span>
          <button
            type="button"
            onClick={onRescan}
            className="shrink-0 rounded-[8px] bg-surface-sc-high px-2 py-0.5 text-[11px] font-medium text-ink hover:bg-surface-sc-highest"
          >
            Retry
          </button>
        </div>
      )}

      {/* 3 Flat Top-Level Segmented Tabs: Audit | System | Grab */}
      <div
        className="shrink-0 px-4 py-2.5"
        style={{ borderBottom: '1px solid var(--morph-hairline)' }}
      >
        <div
          role="tablist"
          aria-label="Morph Lens views"
          className="grid grid-cols-3 gap-1 rounded-[12px] bg-surface-sc-high p-1"
        >
          {LENS_PILLARS.map((pillar) => {
            const isSelected = activePillar === pillar.id;
            return (
              <button
                key={pillar.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => onSelectTab(getDefaultActionForPillar(pillar.id))}
                className={`inline-flex h-8 items-center justify-center gap-1.5 rounded-[8px] px-2 text-[12px] font-medium whitespace-nowrap transition-colors duration-[120ms] morph-ease ${
                  isSelected
                    ? 'bg-[#2563EB] text-white'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <span>{pillar.shortLabel}</span>
                {pillar.id === 'audit' && remainingAuditCount > 0 && (
                  <span
                    className={`rounded-[6px] px-1.5 py-0 font-mono text-[11px] font-medium tabular-nums ${
                      isSelected ? 'bg-white/20 text-white' : 'bg-amber-500/15 text-amber-500'
                    }`}
                  >
                    {remainingAuditCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Scrollable Body */}
      <div
        ref={scrollBodyRef}
        className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto p-4"
      >
        {scanning || !snapshot ? (
          <div
            className="space-y-3 rounded-[12px] bg-surface-sc-high p-4"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            <div className="flex items-center justify-between gap-2">
              <span className="text-[13px] font-semibold text-ink">Scanning page…</span>
              <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                {Math.max(0, Math.min(100, Math.round(scanProgress)))}%
              </span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-sc">
              <div
                className="h-full rounded-full bg-[#2563EB] transition-[width] duration-[200ms] morph-ease"
                style={{ width: `${Math.max(8, Math.min(100, Math.round(scanProgress)))}%` }}
              />
            </div>
            <ol className="space-y-2 pt-1">
              {(['Mapping DOM', 'Extracting tokens', 'Auditing contrast'] as const).map(
                (label, idx) => {
                  const done = scanStageIndex > idx;
                  const activeStep = scanStageIndex === idx;
                  return (
                    <li key={label} className="flex items-center gap-2 text-[12px]">
                      <span
                        className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-medium tabular-nums ${
                          done
                            ? 'bg-[#10B981] text-white'
                            : activeStep
                              ? 'bg-[#2563EB] text-white'
                              : 'bg-surface-sc text-ink-muted'
                        }`}
                      >
                        {done ? <Check className="h-3 w-3" strokeWidth={2} /> : idx + 1}
                      </span>
                      <span className={activeStep ? 'font-medium text-ink' : 'text-ink-muted'}>
                        {label}
                      </span>
                    </li>
                  );
                }
              )}
            </ol>
          </div>
        ) : (
          <>
            {activePillar === 'audit' && (
              <PageAuditTab
                snapshot={snapshot}
                deepScan={deepScan}
                scanScore={scanScore}
                scanScoreDelta={scanScoreDelta}
                focusableCount={focusableCount}
                unfixedAutoIssues={unfixedAutoIssues}
                appliedFixIds={appliedFixIds}
                activeAuditIssueId={activeAuditIssueId}
                showTabOrder={showTabOrder}
                theme={theme}
                onToggleTabOrder={onToggleTabOrder}
                showAttentionHeatmap={showAttentionHeatmap}
                attentionHeatmap={attentionHeatmap}
                onToggleAttentionHeatmap={onToggleAttentionHeatmap}
                onFixAttentionFocus={onFixAttentionFocus}
                onLocateIssue={onLocateIssue}
                onHoverElement={onHoverElement}
                onApplyAuditFix={onApplyAuditFix}
                onFixAllAuditIssues={onFixAllAuditIssues}
                onRunAiDesignReview={onRunAiDesignReview}
                onCopyText={onCopyText}
              />
            )}

            {activePillar === 'system' && (
              <DesignMdTab
                snapshot={snapshot}
                designMdText={designMdText}
                cssVarsText={cssVarsText}
                importedDesignMd={importedDesignMd}
                extractedAssets={extractedAssets}
                loadedFonts={Array.from(new Set(loadedFonts.map((f) => f.family)))}
                theme={theme}
                onDownloadAssetZip={handleDownloadAssetZip}
                onLocateElement={onLocateElement}
                onImportDesignMd={onImportDesignMd}
                onClearImportedDesignMd={onClearImportedDesignMd}
                onTweakElementStyle={onTweakElementStyle}
                onCopyText={onCopyText}
              />
            )}

            {activePillar === 'inspect' && (
              <GrabComponentTab
                grabbedNode={grabbedNode}
                onStartPickMode={onStartPickMode}
                onEditInStudio={onEditInStudio ? (vreId) => onEditInStudio(vreId) : undefined}
                onCopyText={onCopyText}
              />
            )}
          </>
        )}
      </div>
    </aside>
  );
};
