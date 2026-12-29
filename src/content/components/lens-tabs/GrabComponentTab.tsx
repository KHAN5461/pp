import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  Copy,
  ExternalLink,
  LocateFixed,
  Minus,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Target,
  Wand2,
} from 'lucide-react';
import type { FiberNodeInfo, VisualScanSnapshot } from '../../../types/editor';
import { buildIdeOpenUrl, formatIdeLabel, type IdeProtocol } from '../../../utils/ideLinks';
import { buildGrabbedComponentSpec } from '../../../utils/visualAnalyzer';
import { ComponentInventoryPanel } from './ComponentInventoryPanel';
import { INSPECT_SUBTAB_ICONS } from '../../icons';
import type { HoverHighlightTarget } from '../../../utils/hoverHighlight';
import { loadMorphSettings, subscribeMorphSettings } from '../../../utils/settingsStore';

interface GrabComponentTabProps {
  snapshot: VisualScanSnapshot;
  grabbedNode: FiberNodeInfo | null;
  onStartPickMode: () => void;
  onGrabLandmark: (vreId: string) => void;
  onLocateElement: (vreId: string) => void;
  onHoverElement?: (target: HoverHighlightTarget | null) => void;
  onTweakElementStyle: (vreId: string, styles: Record<string, string>) => void;
  onApplyElementText: (vreId: string, text: string) => void;
  onResetElement: (vreId: string) => void;
  onExtractSvgAsset: (vreId: string) => void;
  onEditInStudio?: (vreId: string, quickFix?: Record<string, string>, label?: string) => void;
  onCopyText: (text: string, label: string) => void;
}

export const GrabComponentTab: React.FC<GrabComponentTabProps> = ({
  snapshot,
  grabbedNode,
  onStartPickMode,
  onGrabLandmark,
  onLocateElement,
  onHoverElement,
  onTweakElementStyle,
  onApplyElementText,
  onResetElement,
  onExtractSvgAsset,
  onEditInStudio,
  onCopyText,
}) => {
  const [inspectView, setInspectView] = useState<'selected' | 'components'>('selected');
  const [grabFormat, setGrabFormat] = useState<'tsx' | 'html' | 'css' | 'prompt'>('tsx');
  const [grabState, setGrabState] = useState<'rest' | 'hover' | 'focus'>('rest');
  const [radiusPx, setRadiusPx] = useState<number>(12);
  const [padPx, setPadPx] = useState<number>(16);
  const [gapPx, setGapPx] = useState<number>(12);
  const [draftText, setDraftText] = useState('');

  useEffect(() => {
    setDraftText(grabbedNode?.textContent ?? '');
    setGrabState('rest');
    if (grabbedNode) {
      setRadiusPx(Math.round(parseFloat(grabbedNode.computedBox.borderRadius) || 0));
      setPadPx(Math.round(parseFloat(grabbedNode.computedBox.padding.top) || 0));
      setGapPx(Math.round(parseFloat(grabbedNode.computedBox.gap) || 0));
    }
  }, [grabbedNode?.vreId, grabbedNode?.textContent]);

  const [repoRoot, setRepoRoot] = useState('');
  const [preferredIde, setPreferredIde] = useState<IdeProtocol>('cursor');

  useEffect(() => {
    let active = true;
    void loadMorphSettings().then((s) => {
      if (!active) return;
      setRepoRoot(s.repoPath);
      setPreferredIde(s.ideProtocol);
    });
    const unsub = subscribeMorphSettings((next) => {
      setRepoRoot(next.repoPath);
      setPreferredIde(next.ideProtocol);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const grabbedSpec = grabbedNode ? buildGrabbedComponentSpec(grabbedNode) : null;

  const sourceFile = grabbedNode?.sourceLocation?.fileName || null;
  const sourceLine = grabbedNode?.sourceLocation?.lineNumber ?? null;
  const preferredIdeUrl = sourceFile
    ? buildIdeOpenUrl(sourceFile, sourceLine, preferredIde, repoRoot)
    : null;
  const secondaryIde: IdeProtocol = preferredIde === 'vscode' ? 'cursor' : 'vscode';
  const secondaryIdeUrl = sourceFile
    ? buildIdeOpenUrl(sourceFile, sourceLine, secondaryIde, repoRoot)
    : null;

  const stateHintSuffix =
    grabState === 'hover'
      ? '\n// State: Hover Preview -> add Tailwind `transition-transform hover:-translate-y-0.5 hover:shadow-lg`'
      : grabState === 'focus'
      ? '\n// State: Focus Ring -> add Tailwind `focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500`'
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
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Inspect view mode"
          className="inline-flex gap-1 rounded-full bg-surface-sc-high p-0.5 text-[11px]"
        >
          {(
            [
              ['selected', 'Selected'],
              ['components', 'Components'],
            ] as const
          ).map(([id, label]) => {
            const SubIcon = INSPECT_SUBTAB_ICONS[id];
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={inspectView === id}
                onClick={() => setInspectView(id)}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-medium whitespace-nowrap transition-colors ${
                  inspectView === id ? 'bg-surface-sc-lowest text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
                }`}
              >
                <SubIcon className="h-3 w-3 shrink-0" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
        <span className="hidden text-[11px] text-ink-subtle sm:inline">
          {inspectView === 'components'
            ? 'Nav, buttons, forms, cards & feedback'
            : 'Target lens & live component editor'}
        </span>
      </div>

      {inspectView === 'components' ? (
        <ComponentInventoryPanel
          onLocateElement={onLocateElement}
          onHoverElement={onHoverElement}
          onTweakElementStyle={onTweakElementStyle}
          onCopyText={onCopyText}
        />
      ) : (
      <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-primary-container/30 p-3.5 ring-1 ring-primary/30">
        <div className="min-w-0 flex-1">
          <h3 className="text-[12px] font-semibold text-ink">Target Lens Picker</h3>
          <p className="mt-0.5 text-[11px] text-ink-muted">
            Click any element on the page (press ↑ while hovering to select parent).
          </p>
        </div>
        <button
          type="button"
          onClick={onStartPickMode}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap transition-colors hover:bg-primary-hover"
        >
          <Target className="h-3.5 w-3.5" />
          <span>{grabbedSpec ? 'Pick Another' : 'Pick Element'}</span>
        </button>
      </div>

      {grabbedNode && grabbedSpec ? (
        <div className="space-y-3 rounded-2xl bg-surface-sc-low p-3.5 ring-1 ring-outline-variant/65">
          {grabbedNode.hierarchy.length > 1 && (
            <nav aria-label="Component parent breadcrumbs" className="flex flex-wrap items-center gap-1 text-[11px]">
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
                          ? 'bg-indigo-600 font-semibold text-white'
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

          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-[13px] font-bold text-indigo-400">
                  &lt;{grabbedSpec.componentName} /&gt;
                </span>
                <span className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
                  {grabbedSpec.dimensions}
                </span>
                <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-[11px] text-emerald-400 tabular-nums">
                  {grabbedSpec.contrastLabel}
                </span>
              </div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <p className="font-mono text-[11px] text-ink-subtle">{grabbedSpec.sourceLabel}</p>
                {preferredIdeUrl && (
                  <a
                    href={preferredIdeUrl}
                    className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-input px-1.5 py-0.5 font-mono text-[11px] font-medium text-indigo-400 transition-colors hover:border-indigo-500/50 hover:text-ink"
                    title={`Open source file at line in ${formatIdeLabel(preferredIde)}`}
                  >
                    <ExternalLink className="h-2.5 w-2.5" />
                    <span>{formatIdeLabel(preferredIde)}</span>
                  </a>
                )}
                {secondaryIdeUrl && (
                  <a
                    href={secondaryIdeUrl}
                    className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-input px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-muted transition-colors hover:border-indigo-500/50 hover:text-ink"
                    title={`Open source file at line in ${formatIdeLabel(secondaryIde)}`}
                  >
                    <ExternalLink className="h-2.5 w-2.5" />
                    <span>{formatIdeLabel(secondaryIde)}</span>
                  </a>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onLocateElement(grabbedNode.vreId)}
                className="inline-flex items-center gap-1 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap hover:bg-surface-hover"
              >
                <LocateFixed className="h-3 w-3 text-indigo-400" />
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
                  className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1 text-[11px] font-medium text-indigo-300 whitespace-nowrap hover:bg-indigo-500/25"
                >
                  <SlidersHorizontal className="h-3 w-3" />
                  <span>Studio</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onCopyText(activeGrabCode, `Copied ${activeGrabLabel}`)}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-indigo-500"
              >
                <Copy className="h-3 w-3" />
                <span>Copy {activeGrabLabel}</span>
              </button>
            </div>
          </div>

          <div className="space-y-2.5 rounded-xl border border-surface-border bg-surface p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-ink">
                <SlidersHorizontal className="h-3.5 w-3.5 text-indigo-400" />
                <span>Live Quick Tweaks</span>
              </span>
              <button
                type="button"
                onClick={() => onResetElement(grabbedNode.vreId)}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Reset</span>
              </button>
            </div>

            {grabbedNode.textContent !== null && (
              <div className="flex flex-wrap items-center gap-1.5">
                <label htmlFor="morph-inline-copy" className="text-[11px] font-medium text-ink-muted">
                  Copy:
                </label>
                <input
                  id="morph-inline-copy"
                  type="text"
                  value={draftText}
                  onChange={(e) => setDraftText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') onApplyElementText(grabbedNode.vreId, draftText);
                  }}
                  className="min-w-[160px] flex-1 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] text-ink focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => onApplyElementText(grabbedNode.vreId, draftText)}
                  className="rounded-lg bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-indigo-500"
                >
                  Apply
                </button>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border pb-2">
              <span className="text-[11px] font-medium text-ink-muted">State Preview:</span>
              <div className="inline-flex rounded-lg border border-surface-border bg-surface-input p-0.5 text-[11px]">
                {(
                  [
                    ['rest', 'Rest', {}],
                    ['hover', 'Hover', { transform: 'translateY(-2px)', boxShadow: '0 12px 28px rgba(0, 0, 0, 0.28)' }],
                    ['focus', 'Focus', { outline: '2px solid #6366f1', outlineOffset: '2px' }],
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
                      grabState === stateId ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                    }`}
                  >
                    {stateLabel}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px]">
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
                  className="flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded-[8px] border border-surface-border bg-surface-input text-ink-muted hover:border-indigo-500 hover:text-ink"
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
                  className="flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded-[8px] border border-surface-border bg-surface-input text-ink-muted hover:border-indigo-500 hover:text-ink"
                >
                  <Plus className="h-2.5 w-2.5" />
                </button>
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
                  className="flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded-[8px] border border-surface-border bg-surface-input text-ink-muted hover:border-indigo-500 hover:text-ink"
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
                  className="flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded-[8px] border border-surface-border bg-surface-input text-ink-muted hover:border-indigo-500 hover:text-ink"
                >
                  <Plus className="h-2.5 w-2.5" />
                </button>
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
                    className="flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded-[8px] border border-surface-border bg-surface-input text-ink-muted hover:border-indigo-500 hover:text-ink"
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
                    className="flex h-7 w-7 min-h-[28px] min-w-[28px] items-center justify-center rounded-[8px] border border-surface-border bg-surface-input text-ink-muted hover:border-indigo-500 hover:text-ink"
                  >
                    <Plus className="h-2.5 w-2.5" />
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[11px] font-medium text-ink-muted">Computed Tailwind</span>
            <div className="rounded-lg border border-surface-border bg-surface p-2 font-mono text-[11px] text-indigo-400">
              {grabbedSpec.tailwindClasses}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-[11px] font-medium text-ink-muted">Snippet</span>
              <div className="inline-flex rounded-lg border border-surface-border bg-surface-input p-0.5 text-[11px]">
                {(
                  [
                    ['tsx', 'TSX'],
                    ['html', 'HTML'],
                    ['css', 'CSS'],
                    ['prompt', 'Prompt'],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setGrabFormat(id)}
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 font-medium whitespace-nowrap transition-colors ${
                      grabFormat === id ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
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
          <p className="text-[11px] font-medium text-ink-muted">Or select a scanned landmark:</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {snapshot.regions.slice(0, 9).map((reg) => (
              <button
                key={reg.vreId}
                type="button"
                onClick={() => onGrabLandmark(reg.vreId)}
                className="flex flex-col gap-0.5 rounded-xl border border-surface-border bg-surface-elevated p-2.5 text-left transition-colors hover:border-indigo-500/50"
              >
                <span className="truncate font-mono text-[11px] font-semibold text-indigo-400">
                  &lt;{reg.componentName} /&gt;
                </span>
                <span className="font-mono text-[11px] text-ink-muted tabular-nums">
                  {reg.role} · {reg.rect.width}×{reg.rect.height}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}
      </>
      )}
    </div>
  );
};
