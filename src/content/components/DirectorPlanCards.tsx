import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  Layers,
  Loader2,
  RefreshCw,
  Sparkles,
  Undo2,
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
  onRegenerateBlueprint?: (
    card: StructuralRedesignCard,
    customNote: string
  ) => Promise<StructuralRedesignCard | null>;
  onOpenSourceFile?: (filePath: string) => void;
  onUndoLast?: () => void;
  onUndoPatch?: (patchId: string) => void;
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
  staggerIndex: number;
  liveEditCount: number;
  onCopyRedesignPrompt?: (
    card: StructuralRedesignCard,
    options: RedesignPromptOptions
  ) => void;
  onRegenerateBlueprint?: (
    card: StructuralRedesignCard,
    customNote: string
  ) => Promise<StructuralRedesignCard | null>;
  onOpenSourceFile?: (filePath: string) => void;
}

const RedesignBlueprintCardItem: React.FC<RedesignBlueprintCardItemProps> = ({
  card,
  staggerIndex,
  liveEditCount,
  onCopyRedesignPrompt,
  onRegenerateBlueprint,
  onOpenSourceFile,
}) => {
  const [liveCard, setLiveCard] = useState<StructuralRedesignCard>(card);
  const [lockDesignTokens, setLockDesignTokens] = useState(true);
  const [keepExistingCopy, setKeepExistingCopy] = useState(true);
  const [includeLiveEdits, setIncludeLiveEdits] = useState(() => liveEditCount > 0);
  const [customNote, setCustomNote] = useState('');
  const [regenerating, setRegenerating] = useState(false);
  const [regenDone, setRegenDone] = useState(false);
  const [copied, setCopied] = useState(false);
  const userToggledLiveEditsRef = useRef(false);

  useEffect(() => {
    setLiveCard(card);
  }, [card]);

  // Auto-enable "Include live tweaks" when Track A fixes or manual edits are applied later,
  // unless the user has explicitly toggled this chip themselves.
  useEffect(() => {
    if (liveEditCount > 0 && !userToggledLiveEditsRef.current) {
      setIncludeLiveEdits(true);
    }
  }, [liveEditCount]);

  const handleCopy = () => {
    onCopyRedesignPrompt?.(liveCard, {
      lockDesignTokens,
      keepExistingCopy,
      includeLiveEdits: includeLiveEdits && liveEditCount > 0,
      customNote: customNote.trim() || undefined,
    });
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  const handleRegenerate = async () => {
    const trimmed = customNote.trim();
    if (!trimmed || !onRegenerateBlueprint || regenerating) return;
    setRegenerating(true);
    try {
      const updated = await onRegenerateBlueprint(liveCard, trimmed);
      if (updated) {
        setLiveCard(updated);
        setRegenDone(true);
        window.setTimeout(() => setRegenDone(false), 1800);
      }
    } finally {
      setRegenerating(false);
    }
  };

  return (
    <div
      style={{ '--morph-stagger': staggerIndex } as React.CSSProperties}
      className="morph-card-rise space-y-2 rounded-[16px] bg-surface-sc-high p-3"
    >
      <div>
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[12px] font-semibold leading-tight text-ink">
            {liveCard.title}
          </span>
          <span className="inline-flex items-center rounded-md bg-surface-sc-highest px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB]">
            {liveCard.lawBadge}
          </span>
        </div>
        <p className="mt-1 text-[10.5px] leading-snug text-ink-muted">
          {liveCard.rationale}
        </p>
      </div>

      {/* Before → Proposed Structure Comparison */}
      <div className="space-y-1 rounded-[12px] bg-surface-sc-lowest px-2.5 py-2 text-[10.5px] leading-snug">
        <div className="flex items-baseline gap-2">
          <span className="w-[52px] shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[#2563EB]">
            Before
          </span>
          <span className="text-ink-muted">{liveCard.beforeStructure}</span>
        </div>
        <div className="flex items-baseline gap-2">
          <span className="w-[52px] shrink-0 text-[10px] font-semibold uppercase tracking-wide text-[#10B981]">
            Proposed
          </span>
          <span className="font-medium text-ink">{liveCard.afterStructure}</span>
        </div>
      </div>

      {/* Clickable target React source file chip(s) */}
      {liveCard.targetFiles.length > 0 && (
        <div className="flex flex-wrap items-center gap-1">
          {liveCard.targetFiles.map((file) => (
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

      {/* Optional 1-line "Adjust plan…" input + Live Regenerate */}
      <div className="flex items-center gap-1.5">
        <input
          type="text"
          value={customNote}
          onChange={(e) => setCustomNote(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && customNote.trim() && onRegenerateBlueprint) {
              e.preventDefault();
              void handleRegenerate();
            }
          }}
          placeholder="Adjust plan… (e.g. minimal dark bento)"
          aria-label={`Adjust redesign plan prompt for ${liveCard.title}`}
          className="h-7 min-w-0 flex-1 rounded-lg bg-surface-sc-lowest px-2.5 text-[11px] text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
        />
        {onRegenerateBlueprint && (
          <button
            type="button"
            disabled={!customNote.trim() || regenerating}
            onClick={() => void handleRegenerate()}
            title="Rewrite blueprint card live from your note"
            className={`morph-press inline-flex h-7 shrink-0 items-center gap-1 rounded-lg px-2 text-[10.5px] font-semibold whitespace-nowrap disabled:opacity-40 ${
              regenDone
                ? 'bg-[#10B981]/15 text-[#10B981]'
                : 'bg-surface-sc-highest text-ink hover:text-[#2563EB]'
            }`}
          >
            {regenerating ? (
              <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
            ) : regenDone ? (
              <Check className="morph-check-pop h-3 w-3" strokeWidth={2.25} />
            ) : (
              <RefreshCw className="h-3 w-3" strokeWidth={1.75} />
            )}
            <span>{regenerating ? 'Updating' : regenDone ? 'Updated' : 'Regen'}</span>
          </button>
        )}
      </div>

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
            <Check className="morph-check-pop h-3.5 w-3.5" strokeWidth={2.25} />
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
  onRegenerateBlueprint,
  onOpenSourceFile,
  onUndoLast,
  onUndoPatch,
}) => {
  const [hoveredPatchId, setHoveredPatchId] = useState<string | null>(null);
  const [polishCopyBusy, setPolishCopyBusy] = useState(false);
  const [polishCopyDone, setPolishCopyDone] = useState(false);
  const eligiblePatches = plan.livePatches.filter((p) => !p.needsTarget);
  const unappliedPatches = eligiblePatches.filter((p) => !appliedPatchIds.has(p.id));
  const appliedCount = eligiblePatches.filter((p) => appliedPatchIds.has(p.id)).length;
  const totalEligible = eligiblePatches.length;
  const allFixed = totalEligible > 0 && appliedCount >= totalEligible;
  const archetypeLabel = ARCHETYPE_LABELS[plan.archetype] || plan.archetype;
  const headerPill =
    typeof auditScore === 'number'
      ? `${archetypeLabel} · Score ${auditScore}/100`
      : archetypeLabel;

  return (
    <div className="space-y-2.5 pt-1">
      {/* Compact Header Pill + Summary */}
      <div
        style={{ '--morph-stagger': 0 } as React.CSSProperties}
        className="morph-card-rise rounded-[16px] bg-surface-sc-high p-2.5"
      >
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
        {eligiblePatches.length > 0 && plan.redesignBlueprints.length > 0 && onCopyRedesignPrompt && (
          <button
            type="button"
            disabled={polishCopyBusy}
            onClick={() => {
              const topBlueprint = plan.redesignBlueprints[0];
              if (!topBlueprint) return;
              setPolishCopyBusy(true);
              setHoveredPatchId(null);
              onPreviewPatch?.(null);
              void (async () => {
                try {
                  if (unappliedPatches.length > 0 && onApplyAllPatches) {
                    await Promise.resolve(onApplyAllPatches(unappliedPatches));
                  } else if (unappliedPatches.length > 0 && onApplyPatch) {
                    for (const p of unappliedPatches) {
                      await Promise.resolve(onApplyPatch(p));
                    }
                  }
                  onCopyRedesignPrompt(topBlueprint, {
                    lockDesignTokens: true,
                    keepExistingCopy: true,
                    includeLiveEdits: true,
                  });
                  setPolishCopyDone(true);
                  window.setTimeout(() => setPolishCopyDone(false), 2000);
                } finally {
                  setPolishCopyBusy(false);
                }
              })();
            }}
            className={`morph-press mt-2 inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-xl px-2.5 text-[10.5px] font-semibold disabled:opacity-60 ${
              polishCopyDone
                ? 'bg-[#10B981] text-white'
                : 'bg-[#2563EB]/15 text-[#2563EB] hover:bg-[#2563EB] hover:text-white'
            }`}
          >
            {polishCopyBusy ? (
              <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2} />
            ) : polishCopyDone ? (
              <Check className="morph-check-pop h-3 w-3" strokeWidth={2.25} />
            ) : (
              <Wand2 className="h-3 w-3" strokeWidth={1.75} />
            )}
            <span>
              {polishCopyDone
                ? 'Polished & Brief Copied'
                : unappliedPatches.length > 0
                  ? `Polish (${unappliedPatches.length}) & Copy Redesign Brief`
                  : 'Copy Redesign Brief with Live Fixes'}
            </span>
          </button>
        )}
      </div>

      {/* Safe Live Fixes (CSS-only, instant preview & undoable) */}
      {plan.livePatches.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 px-0.5">
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <Wand2 className="h-3 w-3 text-[#2563EB]" strokeWidth={1.75} />
                <span className="text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
                  Safe Live Fixes
                </span>
                {totalEligible > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${
                      allFixed
                        ? 'bg-[#10B981]/15 text-[#10B981]'
                        : 'bg-surface-sc-high text-ink-subtle'
                    }`}
                  >
                    {allFixed ? 'All fixed' : `${appliedCount}/${totalEligible} applied`}
                  </span>
                )}
              </div>
              <p className="text-[10px] leading-tight text-ink-subtle">
                Instant preview · Undoable
              </p>
            </div>
            {unappliedPatches.length > 1 && onApplyAllPatches && (
              <button
                type="button"
                onClick={() => {
                  setHoveredPatchId(null);
                  onPreviewPatch?.(null);
                  onApplyAllPatches(unappliedPatches);
                }}
                className="morph-press inline-flex h-6 shrink-0 items-center gap-1 rounded-full bg-surface-sc-highest px-2.5 text-[10.5px] font-semibold text-ink hover:bg-[#2563EB] hover:text-white"
              >
                <Check className="h-3 w-3" strokeWidth={2} />
                <span>Apply All</span>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {plan.livePatches.map((patch, idx) => {
              const applied = appliedPatchIds.has(patch.id);
              const needsTarget = Boolean(patch.needsTarget);
              const isPreviewing = hoveredPatchId === patch.id && !applied && !needsTarget;
              const vNote = verificationNotes?.[patch.id] ?? patch.verificationNote;

              return (
                <div
                  key={patch.id}
                  style={{ '--morph-stagger': Math.min(idx + 1, 5) } as React.CSSProperties}
                  onMouseEnter={() => {
                    if (!applied && !needsTarget) {
                      setHoveredPatchId(patch.id);
                      onPreviewPatch?.(patch);
                    }
                  }}
                  onMouseLeave={() => {
                    if (!applied && !needsTarget) {
                      setHoveredPatchId((cur) => (cur === patch.id ? null : cur));
                      onPreviewPatch?.(null);
                    }
                  }}
                  className={`morph-card-rise rounded-[16px] bg-surface-sc-high p-2.5 transition-shadow ${
                    isPreviewing ? 'ring-1 ring-[#2563EB]/60' : ''
                  }`}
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
                        {vNote && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#10B981]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#10B981]">
                            <Check className="morph-check-pop h-2.5 w-2.5" strokeWidth={2.5} />
                            <span>{vNote}</span>
                          </span>
                        )}
                        {isPreviewing && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#2563EB]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#2563EB]">
                            <span className="morph-preview-dot h-1.5 w-1.5 rounded-full bg-[#2563EB]" />
                            <span>Previewing live</span>
                          </span>
                        )}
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
                    <div className="flex shrink-0 items-center gap-1">
                      {applied && onUndoLast && (
                        <button
                          type="button"
                          onClick={() => {
                            onUndoPatch?.(patch.id);
                            onUndoLast();
                          }}
                          title="Undo last change"
                          className="morph-press inline-flex h-7 items-center gap-1 rounded-full bg-surface-sc-highest px-2 text-[10.5px] font-medium text-ink-muted hover:text-ink"
                        >
                          <Undo2 className="h-3 w-3" strokeWidth={1.75} />
                          <span>Undo</span>
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={applied || needsTarget}
                        title={needsTarget ? 'Pick an element first to apply safely' : undefined}
                        onClick={() => {
                          if (needsTarget) return;
                          setHoveredPatchId(null);
                          onPreviewPatch?.(null);
                          onApplyPatch?.(patch);
                        }}
                        className={`morph-press inline-flex h-7 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-semibold ${
                          applied
                            ? 'bg-[#10B981]/15 text-[#10B981] disabled:opacity-95'
                            : needsTarget
                              ? 'bg-surface-sc-highest text-ink-subtle disabled:opacity-60'
                              : 'bg-[#2563EB] text-white hover:opacity-90'
                        }`}
                      >
                        <Check
                          className={`h-3 w-3 ${applied ? 'morph-check-pop' : ''}`}
                          strokeWidth={2.25}
                        />
                        <span>{applied ? 'Applied' : 'Apply'}</span>
                      </button>
                    </div>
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
        <div className="space-y-2 pt-0.5">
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
            {plan.redesignBlueprints.map((card, idx) => (
              <RedesignBlueprintCardItem
                key={card.id}
                card={card}
                staggerIndex={Math.min(idx + 1 + plan.livePatches.length, 6)}
                liveEditCount={liveEditCount}
                onCopyRedesignPrompt={onCopyRedesignPrompt}
                onRegenerateBlueprint={onRegenerateBlueprint}
                onOpenSourceFile={onOpenSourceFile}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
