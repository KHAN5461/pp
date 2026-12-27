import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  Layers,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  LiveDesignPatch,
  SiteDesignDirectorPlan,
  StructuralRedesignCard,
} from '../../types/editor';
import type { RedesignPromptOptions } from '../../utils/siteIntelligence';

interface DirectorPlanCardsProps {
  plan: SiteDesignDirectorPlan;
  auditScore?: number | null;
  liveEditCount: number;
  appliedPatchIds: ReadonlySet<string>;
  verificationNotes?: Readonly<Record<string, string>>;
  onPreviewPatch?: (patch: LiveDesignPatch | null) => void;
  onApplyPatch?: (patch: LiveDesignPatch) => void;
  onApplyAllPatches?: (patches: LiveDesignPatch[]) => void;
  onCopyRedesignPrompt?: (
    card: StructuralRedesignCard,
    options: RedesignPromptOptions
  ) => void;
  onOpenSourceFile?: (filePath: string) => void;
}

const ARCHETYPE_LABELS: Record<SiteDesignDirectorPlan['archetype'], string> = {
  portfolio: 'Portfolio',
  saas: 'SaaS',
  ecommerce: 'E-commerce',
  dashboard: 'Dashboard',
  docs: 'Docs',
  agency: 'Agency',
};

function shortFileName(filePath: string): string {
  const parts = filePath.split(/[\\/]/);
  return parts[parts.length - 1] || filePath;
}

interface RedesignBlueprintCardItemProps {
  card: StructuralRedesignCard;
  liveEditCount: number;
  onCopyRedesignPrompt?: (
    card: StructuralRedesignCard,
    options: RedesignPromptOptions
  ) => void;
  onOpenSourceFile?: (filePath: string) => void;
}

const RedesignBlueprintCardItem: React.FC<RedesignBlueprintCardItemProps> = ({
  card,
  liveEditCount,
  onCopyRedesignPrompt,
  onOpenSourceFile,
}) => {
  const [lockDesignTokens, setLockDesignTokens] = useState(true);
  const [keepExistingCopy, setKeepExistingCopy] = useState(true);
  const [includeLiveEdits, setIncludeLiveEdits] = useState(() => liveEditCount > 0);
  const [customNote, setCustomNote] = useState('');
  const [copied, setCopied] = useState(false);
  const userToggledLiveEditsRef = useRef(false);

  // Auto-enable "Include live tweaks" when Track A fixes or manual edits are applied later,
  // unless the user has explicitly toggled this chip themselves.
  useEffect(() => {
    if (liveEditCount > 0 && !userToggledLiveEditsRef.current) {
      setIncludeLiveEdits(true);
    }
  }, [liveEditCount]);

  const handleCopy = () => {
    onCopyRedesignPrompt?.(card, {
      lockDesignTokens,
      keepExistingCopy,
      includeLiveEdits: includeLiveEdits && liveEditCount > 0,
      customNote: customNote.trim() || undefined,
    });
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-2 rounded-[14px] bg-surface-sc-high p-2.5">
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-semibold leading-tight text-ink">
            {card.title}
          </span>
          <span className="inline-flex items-center rounded-md bg-surface-sc-highest px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB]">
            {card.lawBadge}
          </span>
        </div>
        <p className="mt-1 text-[10.5px] leading-snug text-ink-muted">
          {card.rationale}
        </p>
      </div>

      {/* Before → Proposed Structure Comparison */}
      <div className="space-y-1 rounded-[10px] bg-surface-sc-lowest p-2 text-[10.5px] leading-snug">
        <div className="flex gap-1.5">
          <span className="shrink-0 font-semibold text-ink-subtle">Before:</span>
          <span className="text-ink-muted">{card.beforeStructure}</span>
        </div>
        <div className="flex gap-1.5">
          <span className="shrink-0 font-semibold text-[#10B981]">Proposed:</span>
          <span className="text-ink">{card.afterStructure}</span>
        </div>
      </div>

      {/* Clickable target React source file chip(s) */}
      {card.targetFiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {card.targetFiles.map((file) => (
            <button
              key={file}
              type="button"
              onClick={() => onOpenSourceFile?.(file)}
              title={file}
              className="morph-press inline-flex items-center gap-1 rounded-md bg-surface-sc-highest px-2 py-0.5 font-mono text-[10px] font-medium text-ink hover:text-[#2563EB]"
            >
              <FileCode2 className="h-3 w-3 shrink-0" strokeWidth={1.75} />
              <span>{shortFileName(file)}</span>
            </button>
          ))}
        </div>
      )}

      {/* 3 Compact Toggle Chips */}
      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          onClick={() => setLockDesignTokens((v) => !v)}
          className={`morph-press rounded-full px-2 py-0.5 text-[9.5px] font-semibold whitespace-nowrap ${
            lockDesignTokens
              ? 'bg-[#2563EB] text-white'
              : 'bg-surface-sc-highest text-ink-muted hover:text-ink'
          }`}
        >
          Lock DESIGN.md
        </button>
        <button
          type="button"
          onClick={() => setKeepExistingCopy((v) => !v)}
          className={`morph-press rounded-full px-2 py-0.5 text-[9.5px] font-semibold whitespace-nowrap ${
            keepExistingCopy
              ? 'bg-[#2563EB] text-white'
              : 'bg-surface-sc-highest text-ink-muted hover:text-ink'
          }`}
        >
          Keep copy
        </button>
        <button
          type="button"
          disabled={liveEditCount === 0}
          onClick={() => {
            userToggledLiveEditsRef.current = true;
            setIncludeLiveEdits((v) => !v);
          }}
          title={
            liveEditCount === 0
              ? 'No live Studio edits yet'
              : `Merge ${liveEditCount} live edit${liveEditCount === 1 ? '' : 's'} into prompt`
          }
          className={`morph-press rounded-full px-2 py-0.5 text-[9.5px] font-semibold whitespace-nowrap disabled:opacity-40 ${
            includeLiveEdits && liveEditCount > 0
              ? 'bg-[#2563EB] text-white'
              : 'bg-surface-sc-highest text-ink-muted hover:text-ink'
          }`}
        >
          Include live tweaks
        </button>
      </div>

      {/* Optional 1-line "Adjust plan…" input */}
      <input
        type="text"
        value={customNote}
        onChange={(e) => setCustomNote(e.target.value)}
        placeholder="Adjust plan… (e.g. minimal dark bento)"
        aria-label={`Adjust redesign plan prompt for ${card.title}`}
        className="h-7 w-full rounded-lg bg-surface-sc-lowest px-2.5 text-[11px] text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
      />

      {/* Primary Action */}
      <button
        type="button"
        onClick={handleCopy}
        className={`morph-press inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-xl px-3 text-[11.5px] font-semibold ${
          copied
            ? 'bg-[#10B981] text-white'
            : 'bg-[#2563EB] text-white hover:opacity-90'
        }`}
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5" strokeWidth={2} />
            <span>Prompt Copied</span>
          </>
        ) : (
          <>
            <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Copy Redesign Prompt</span>
          </>
        )}
      </button>
    </div>
  );
};

export const DirectorPlanCards: React.FC<DirectorPlanCardsProps> = ({
  plan,
  auditScore = null,
  liveEditCount,
  appliedPatchIds,
  verificationNotes,
  onPreviewPatch,
  onApplyPatch,
  onApplyAllPatches,
  onCopyRedesignPrompt,
  onOpenSourceFile,
}) => {
  const unappliedPatches = plan.livePatches.filter(
    (p) => !appliedPatchIds.has(p.id) && !p.needsTarget
  );
  const archetypeLabel = ARCHETYPE_LABELS[plan.archetype] || plan.archetype;
  const headerPill =
    typeof auditScore === 'number'
      ? `${archetypeLabel} · Score ${auditScore}/100`
      : archetypeLabel;

  return (
    <div className="space-y-2.5 pt-1">
      {/* Compact Header Pill + Summary */}
      <div className="rounded-[14px] bg-surface-sc-high p-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-sc-highest px-2.5 py-0.5 text-[10.5px] font-semibold text-ink">
            <Sparkles className="h-3 w-3 shrink-0 text-[#2563EB]" strokeWidth={1.75} />
            <span>{headerPill}</span>
          </span>
          {plan.estimatedScoreLift && (
            <span className="inline-flex items-center rounded-full bg-[#10B981]/15 px-2 py-0.5 text-[10.5px] font-semibold text-[#10B981]">
              {plan.estimatedScoreLift}
            </span>
          )}
          <span className="ml-auto text-[10px] font-medium text-ink-subtle">
            {plan.source === 'byok' ? 'BYOK' : 'Local'}
          </span>
        </div>
        <p className="mt-1.5 text-[11px] leading-snug text-ink-muted">
          {plan.archetypeSummary}
        </p>
      </div>

      {/* Safe Live Fixes (CSS-only, instant preview & undoable) */}
      {plan.livePatches.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
                <Wand2 className="h-3 w-3 text-[#2563EB]" strokeWidth={1.75} />
                <span>Safe Live Fixes</span>
              </span>
              <p className="text-[10px] leading-tight text-ink-subtle">
                Instant preview · Undoable
              </p>
            </div>
            {unappliedPatches.length > 1 && onApplyAllPatches && (
              <button
                type="button"
                onClick={() => {
                  onPreviewPatch?.(null);
                  onApplyAllPatches(unappliedPatches);
                }}
                className="morph-press inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-surface-sc-highest px-2.5 text-[10.5px] font-semibold text-ink hover:bg-[#2563EB] hover:text-white"
              >
                <Check className="h-3 w-3" strokeWidth={2} />
                <span>Apply All Safe Fixes</span>
              </button>
            )}
          </div>

          <div className="space-y-1.5">
            {plan.livePatches.map((patch) => {
              const applied = appliedPatchIds.has(patch.id);
              const needsTarget = Boolean(patch.needsTarget);
              return (
                <div
                  key={patch.id}
                  onMouseEnter={() => {
                    if (!applied && !needsTarget) onPreviewPatch?.(patch);
                  }}
                  onMouseLeave={() => {
                    if (!applied && !needsTarget) onPreviewPatch?.(null);
                  }}
                  className="rounded-[14px] bg-surface-sc-high p-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-[11.5px] font-semibold leading-tight text-ink">
                          {patch.title}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center rounded-md bg-surface-sc-highest px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB]">
                          {patch.lawBadge}
                        </span>
                        {(() => {
                          const vNote = verificationNotes?.[patch.id] ?? patch.verificationNote;
                          if (!vNote) return null;
                          return (
                            <span className="inline-flex items-center rounded-full bg-[#10B981]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#10B981]">
                              {vNote}
                            </span>
                          );
                        })()}
                        {needsTarget && (
                          <span className="inline-flex items-center rounded-md bg-[#F59E0B]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#B45309] dark:text-[#FBBF24]">
                            Pick element
                          </span>
                        )}
                        <span className="truncate font-mono text-[10px] text-ink-subtle">
                          {patch.targetLabel}
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={applied || needsTarget}
                      title={needsTarget ? 'Pick an element first to apply safely' : undefined}
                      onClick={() => {
                        if (needsTarget) return;
                        onPreviewPatch?.(null);
                        onApplyPatch?.(patch);
                      }}
                      className={`morph-press inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-semibold ${
                        applied
                          ? 'bg-[#10B981]/15 text-[#10B981] disabled:opacity-90'
                          : needsTarget
                            ? 'bg-surface-sc-highest text-ink-subtle disabled:opacity-60'
                            : 'bg-[#2563EB] text-white hover:opacity-90'
                      }`}
                    >
                      <Check className="h-3 w-3" strokeWidth={2} />
                      <span>{applied ? 'Applied' : 'Apply'}</span>
                    </button>
                  </div>
                  <p className="mt-1 text-[10.5px] leading-snug text-ink-muted">
                    {patch.rationale}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Code Redesign Plans (Copy prompt for your IDE) */}
      {plan.redesignBlueprints.length > 0 && (
        <div className="space-y-1.5 pt-0.5">
          <div className="px-0.5">
            <div className="flex items-center gap-1.5">
              <Layers className="h-3 w-3 text-[#2563EB]" strokeWidth={1.75} />
              <span className="text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
                Code Redesign Plans
              </span>
            </div>
            <p className="text-[10px] leading-tight text-ink-subtle">
              Copy prompt for your IDE
            </p>
          </div>

          <div className="space-y-2">
            {plan.redesignBlueprints.map((card) => (
              <RedesignBlueprintCardItem
                key={card.id}
                card={card}
                liveEditCount={liveEditCount}
                onCopyRedesignPrompt={onCopyRedesignPrompt}
                onOpenSourceFile={onOpenSourceFile}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
