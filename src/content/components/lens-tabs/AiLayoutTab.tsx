import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Code2,
  Copy,
  Eraser,
  Eye,
  GraduationCap,
  Monitor,
  RotateCcw,
  Smartphone,
  Tablet,
} from 'lucide-react';
import type { VisualScanSnapshot } from '../../../types/editor';
import { buildLayoutCssPatch, type IdeatedLayoutConcept } from '../../../utils/visualAnalyzer';
import {
  TASTE_PRESETS,
  buildSlopRemediationPatch,
  buildTrainedAiInstruction,
  detectSlopFromSnapshot,
  loadTasteProfile,
  saveTasteProfile,
  type AiTasteProfile,
} from '../../../utils/antiSlop';

const LayoutDiagramSvg: React.FC<{ kind: IdeatedLayoutConcept['diagramKind'] }> = ({ kind }) => {
  if (kind === 'bento') {
    return (
      <svg viewBox="0 0 180 78" className="h-16 w-full rounded-lg border border-surface-border bg-surface-elevated p-2" aria-hidden="true">
        <rect x="6" y="6" width="76" height="66" rx="6" fill="rgba(99, 102, 241, 0.25)" stroke="#6366f1" strokeWidth="1.5" />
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

interface AiLayoutTabProps {
  snapshot?: VisualScanSnapshot;
  layoutConcepts: IdeatedLayoutConcept[];
  activePreviewId: string | null;
  viewportMode: 'full' | 'tablet' | 'mobile';
  onSetViewportMode: (mode: 'full' | 'tablet' | 'mobile') => void;
  onPreviewLayout: (concept: IdeatedLayoutConcept) => void;
  onClearPreview: () => void;
  onCopyText: (text: string, label: string) => void;
}

export const AiLayoutTab: React.FC<AiLayoutTabProps> = ({
  snapshot,
  layoutConcepts,
  activePreviewId,
  viewportMode,
  onSetViewportMode,
  onPreviewLayout,
  onClearPreview,
  onCopyText,
}) => {
  const [taste, setTaste] = useState<AiTasteProfile>(() =>
    loadTasteProfile(typeof window !== 'undefined' ? window.location.origin : undefined)
  );

  const slopIssues = useMemo(
    () => (snapshot ? detectSlopFromSnapshot(snapshot, taste) : []),
    [snapshot, taste]
  );

  const handleSelectPreset = (presetId: AiTasteProfile['preset']) => {
    const preset = TASTE_PRESETS.find((p) => p.id === presetId);
    const next: AiTasteProfile = {
      ...taste,
      preset: presetId,
      antiSlopRules: preset && presetId !== 'custom' ? preset.suggestedRules : taste.antiSlopRules,
    };
    setTaste(next);
    saveTasteProfile(next, typeof window !== 'undefined' ? window.location.origin : undefined);
  };

  const handleRemoveSlopLive = () => {
    const patches = buildSlopRemediationPatch(slopIssues);
    if (patches.length === 0) {
      onCopyText(buildTrainedAiInstruction(taste, slopIssues), 'Copied trained Anti-Slop prompt');
      return;
    }
    const presetLabel = TASTE_PRESETS.find((p) => p.id === taste.preset)?.label || 'Craft';
    onPreviewLayout({
      id: 'morph-anti-slop-live',
      title: `Remove AI Slop (${presetLabel})`,
      rationale: `Applies ${patches.length} anti-slop live adjustments aligned with ${presetLabel}.`,
      diagramKind: 'editorial',
      impactTags: ['Anti-Slop', presetLabel],
      keyImprovements: slopIssues.slice(0, 3).map((s) => s.label),
      livePreviewPatches: patches,
      codeIntent: buildTrainedAiInstruction(taste, slopIssues),
    });
  };

  return (
    <div className="space-y-3">
      {/* Compact AI Taste & Anti-Slop Card */}
      <div className="flex flex-col gap-2.5 rounded-2xl bg-surface-sc-low p-3 ring-1 ring-outline-variant/60">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px]">
            <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary-container/60 text-primary-on-container">
              <GraduationCap className="h-3.5 w-3.5" />
            </div>
            <span className="font-semibold text-ink">Taste Profile</span>
            {slopIssues.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-[10px] font-medium text-amber-400">
                <AlertTriangle className="h-2.5 w-2.5" />
                <span>{slopIssues.length} tell{slopIssues.length === 1 ? '' : 's'}</span>
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleRemoveSlopLive}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[10.5px] font-semibold text-white whitespace-nowrap transition-colors hover:bg-primary-hover"
            >
              <Eraser className="h-3 w-3" />
              <span>Clean Slop</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onCopyText(buildTrainedAiInstruction(taste, slopIssues), 'Copied trained AI taste rules')
              }
              title="Copy Taste rules prompt"
              className="inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-1 text-[10.5px] font-medium text-ink-muted whitespace-nowrap transition-colors hover:bg-surface-sc-highest hover:text-ink"
            >
              <Copy className="h-3 w-3" />
              <span>Rules</span>
            </button>
          </div>
        </div>
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {TASTE_PRESETS.filter((p) => p.id !== 'custom').map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectPreset(p.id)}
              className={`shrink-0 rounded-full px-2.5 py-1 text-[10px] font-medium whitespace-nowrap transition-colors ${
                taste.preset === p.id
                  ? 'bg-ink text-surface-elevated'
                  : 'bg-surface-sc-high text-ink-muted hover:bg-surface-sc-highest hover:text-ink'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] text-ink-muted">
          Structural upgrades grounded in the active DOM.
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-full bg-surface-sc-high p-0.5 text-[10px]"
            role="group"
            aria-label="Live viewport tester"
          >
            <button
              type="button"
              onClick={() => onSetViewportMode('full')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
                viewportMode === 'full' ? 'bg-ink text-surface-elevated' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Monitor className="h-3 w-3" />
              <span>Full</span>
            </button>
            <button
              type="button"
              onClick={() => onSetViewportMode('tablet')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
                viewportMode === 'tablet' ? 'bg-ink text-surface-elevated' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Tablet className="h-3 w-3" />
              <span>768</span>
            </button>
            <button
              type="button"
              onClick={() => onSetViewportMode('mobile')}
              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
                viewportMode === 'mobile' ? 'bg-ink text-surface-elevated' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Smartphone className="h-3 w-3" />
              <span>390</span>
            </button>
          </div>

          {(activePreviewId || viewportMode !== 'full') && (
            <button
              type="button"
              onClick={onClearPreview}
              className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-1 text-[10.5px] font-medium text-amber-400 whitespace-nowrap hover:bg-amber-500/25"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Restore</span>
            </button>
          )}
        </div>
      </div>

      <div className="space-y-2.5">
        {layoutConcepts.map((concept) => {
          const isPreviewing = activePreviewId === concept.id;
          return (
            <article
              key={concept.id}
              className={`flex flex-col gap-3 rounded-2xl p-3.5 transition-colors ring-1 ${
                isPreviewing
                  ? 'bg-primary-container/25 ring-primary/60'
                  : 'bg-surface-sc-low ring-outline-variant/60 hover:ring-outline/50'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className="w-[104px] shrink-0">
                  <LayoutDiagramSvg kind={concept.diagramKind} />
                </div>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[12px] font-semibold tracking-[-0.01em] text-ink">
                    {concept.title}
                  </h3>
                  <p className="mt-1 text-[11px] leading-relaxed text-ink-muted">
                    {concept.rationale}
                  </p>
                </div>
              </div>

              <ul className="grid grid-cols-1 gap-1 sm:grid-cols-1">
                {concept.keyImprovements.map((imp) => (
                  <li key={imp} className="flex items-center gap-1.5 text-[10.5px] text-emerald-400">
                    <Check className="h-3 w-3 shrink-0" />
                    <span>{imp}</span>
                  </li>
                ))}
              </ul>

              <div className="flex items-center gap-1.5 border-t border-outline-variant/50 pt-2.5">
                <button
                  type="button"
                  onClick={() => (isPreviewing ? onClearPreview() : onPreviewLayout(concept))}
                  className={`flex flex-1 items-center justify-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold whitespace-nowrap transition-colors ${
                    isPreviewing
                      ? 'bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'bg-primary text-white hover:bg-primary-hover'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  <span>{isPreviewing ? 'Restore Original' : 'Preview Live'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCopyText(buildLayoutCssPatch(concept), `Copied "${concept.title}" CSS`)}
                  title="Copy layout CSS patch"
                  aria-label={`Copy CSS for ${concept.title}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-sc-high text-ink-muted transition-colors hover:bg-surface-sc-highest hover:text-ink"
                >
                  <Code2 className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => onCopyText(concept.codeIntent, `Copied "${concept.title}" prompt`)}
                  title="Copy layout AI prompt"
                  aria-label={`Copy AI prompt for ${concept.title}`}
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-sc-high text-ink-muted transition-colors hover:bg-surface-sc-highest hover:text-ink"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
