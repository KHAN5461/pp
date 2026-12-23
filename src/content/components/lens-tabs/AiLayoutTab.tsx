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
      {/* Compact AI Taste & Anti-Slop Bar */}
      <div className="flex flex-col gap-2 rounded-xl border border-surface-border bg-surface-elevated p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-[11px]">
            <GraduationCap className="h-3.5 w-3.5 text-indigo-400" />
            <span className="font-semibold text-ink">AI Taste Profile</span>
            {slopIssues.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                <AlertTriangle className="h-2.5 w-2.5" />
                <span>{slopIssues.length} slop tell{slopIssues.length === 1 ? '' : 's'}</span>
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={handleRemoveSlopLive}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-2.5 py-1 text-[10.5px] font-semibold text-white whitespace-nowrap hover:bg-indigo-500"
            >
              <Eraser className="h-3 w-3" />
              <span>Remove AI Slop</span>
            </button>
            <button
              type="button"
              onClick={() =>
                onCopyText(buildTrainedAiInstruction(taste, slopIssues), 'Copied trained AI taste rules')
              }
              className="inline-flex items-center gap-1 rounded-lg border border-surface-border bg-surface-input px-2 py-1 text-[10.5px] font-medium text-ink-muted whitespace-nowrap hover:text-ink"
            >
              <Copy className="h-3 w-3" />
              <span>Copy Rules</span>
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-1">
          {TASTE_PRESETS.filter((p) => p.id !== 'custom').map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => handleSelectPreset(p.id)}
              className={`rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
                taste.preset === p.id
                  ? 'bg-indigo-600 text-white'
                  : 'bg-surface-input text-ink-muted hover:text-ink'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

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
                viewportMode === 'full' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Monitor className="h-3 w-3" />
              <span>Full</span>
            </button>
            <button
              type="button"
              onClick={() => onSetViewportMode('tablet')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium whitespace-nowrap ${
                viewportMode === 'tablet' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Tablet className="h-3 w-3" />
              <span>768px</span>
            </button>
            <button
              type="button"
              onClick={() => onSetViewportMode('mobile')}
              className={`inline-flex items-center gap-1 rounded-md px-2 py-1 font-medium whitespace-nowrap ${
                viewportMode === 'mobile' ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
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
                  ? 'border-indigo-500 bg-indigo-500/10'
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
                      : 'bg-indigo-600 text-white hover:bg-indigo-500'
                  }`}
                >
                  <Eye className="h-3.5 w-3.5 shrink-0" />
                  <span>{isPreviewing ? 'Restore' : 'Preview Live'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onCopyText(buildLayoutCssPatch(concept), `Copied "${concept.title}" CSS`)}
                  title="Copy layout CSS patch"
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-surface-border bg-surface-input text-indigo-300 hover:bg-surface-hover"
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
  );
};
