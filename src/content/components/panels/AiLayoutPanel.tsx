import React, { useState } from 'react';
import {
  Check,
  Copy,
  Eraser,
  Eye,
  GraduationCap,
  LayoutGrid,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type { LayoutProposal, PageSkeleton } from '../../../types/editor';
import {
  DEFAULT_ANTI_SLOP_RULES,
  TASTE_PRESETS,
  buildTrainedAiInstruction,
  type AiTasteProfile,
} from '../../../utils/antiSlop';

interface AiLayoutPanelProps {
  skeleton: PageSkeleton | null;
  proposals: LayoutProposal[];
  activeProposalId: string | null;
  analyzing: boolean;
  tasteProfile: AiTasteProfile;
  onChangeTaste: (next: AiTasteProfile) => void;
  onAnalyzePage: (intent?: 'analyze' | 'remove-slop' | 'relayout') => void;
  onPreviewProposal: (proposal: LayoutProposal) => void;
  onResetPreview: () => void;
  onApplyProposal: (proposal: LayoutProposal) => void;
  onOpenExport: () => void;
}

export const AiLayoutPanel: React.FC<AiLayoutPanelProps> = ({
  skeleton,
  proposals,
  activeProposalId,
  analyzing,
  tasteProfile,
  onChangeTaste,
  onAnalyzePage,
  onPreviewProposal,
  onResetPreview,
  onApplyProposal,
  onOpenExport,
}) => {
  const [showTrain, setShowTrain] = useState(false);
  const [copiedTrain, setCopiedTrain] = useState(false);

  const toggleRule = (rule: string) => {
    const exists = tasteProfile.antiSlopRules.includes(rule);
    onChangeTaste({
      ...tasteProfile,
      antiSlopRules: exists
        ? tasteProfile.antiSlopRules.filter((r) => r !== rule)
        : [...tasteProfile.antiSlopRules, rule],
    });
  };

  return (
    <div className="divide-y divide-surface-border">
      {/* Header + 1-Click AI Playbooks */}
      <div className="space-y-2 p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
            <Wand2 className="h-3 w-3 text-figma-violet" />
            <span>AI Design &amp; Relayout</span>
          </span>
          <div className="flex items-center gap-1">
            {activeProposalId && (
              <button
                type="button"
                onClick={onResetPreview}
                className="flex items-center gap-1 rounded bg-surface-input px-1.5 py-0.5 text-[9px] text-ink-muted hover:text-ink"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Original</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowTrain((v) => !v)}
              title="Train AI taste & anti-slop rules"
              className={`flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-semibold transition ${
                showTrain
                  ? 'bg-figma-violet text-white'
                  : 'bg-surface-input text-ink-muted hover:text-ink'
              }`}
            >
              <GraduationCap className="h-3 w-3" />
              <span>Train AI</span>
            </button>
          </div>
        </div>

        {/* 1-Click Action Playbooks: Remove AI Slop, Redesign/Relayout, Analyze */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={analyzing}
            onClick={() => onAnalyzePage('remove-slop')}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-figma-red/15 py-1.5 text-[10px] font-semibold text-figma-red transition hover:bg-figma-red/25 disabled:opacity-50"
          >
            <Eraser className="h-3.5 w-3.5" />
            <span>Remove AI Slop</span>
          </button>
          <button
            type="button"
            disabled={analyzing}
            onClick={() => onAnalyzePage('relayout')}
            className="flex items-center justify-center gap-1.5 rounded-lg bg-figma-blue/15 py-1.5 text-[10px] font-semibold text-figma-blue transition hover:bg-figma-blue/25 disabled:opacity-50"
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            <span>Relayout Grid</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onAnalyzePage('analyze')}
          disabled={analyzing}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-figma-violet py-2 text-[11px] font-semibold text-white transition hover:opacity-90 disabled:opacity-50"
        >
          <ScanSearch className="h-3.5 w-3.5" />
          <span>{analyzing ? 'Extracting Skeleton...' : 'Analyze Page for IDE Agent'}</span>
        </button>

        {skeleton && (
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-surface-border bg-surface-elevated p-2 text-center text-[9px]">
            <div>
              <div className="font-mono text-[11px] font-bold text-ink">{skeleton.nodes.length}</div>
              <div className="text-ink-subtle">Landmarks</div>
            </div>
            <div>
              <div className="font-mono text-[11px] font-bold text-ink">{skeleton.h1BodyRatio}×</div>
              <div className="text-ink-subtle">H1/Body</div>
            </div>
            <div>
              <div
                className={`font-mono text-[11px] font-bold ${
                  skeleton.overflowCount > 0 ? 'text-figma-red' : 'text-figma-green'
                }`}
              >
                {skeleton.overflowCount}
              </div>
              <div className="text-ink-subtle">Overflows</div>
            </div>
          </div>
        )}
      </div>

      {/* Train AI Taste & Anti-Slop Drawer */}
      {showTrain && (
        <div className="space-y-2 bg-surface-elevated/50 p-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-semibold text-ink">Train AI Taste Profile</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(buildTrainedAiInstruction(tasteProfile));
                setCopiedTrain(true);
                window.setTimeout(() => setCopiedTrain(false), 1500);
              }}
              className="flex items-center gap-1 rounded bg-surface-input px-1.5 py-0.5 text-[9px] text-ink-muted hover:text-ink"
            >
              {copiedTrain ? <Check className="h-2.5 w-2.5 text-figma-green" /> : <Copy className="h-2.5 w-2.5" />}
              <span>Copy Rules</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1">
            {TASTE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onChangeTaste({ ...tasteProfile, preset: p.id })}
                className={`rounded-md py-1 text-[10px] font-medium transition ${
                  tasteProfile.preset === p.id
                    ? 'bg-figma-violet text-white'
                    : 'bg-surface-input text-ink-muted hover:text-ink'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="space-y-1">
            {DEFAULT_ANTI_SLOP_RULES.map((rule) => {
              const checked = tasteProfile.antiSlopRules.includes(rule);
              return (
                <label
                  key={rule}
                  className="flex cursor-pointer items-start gap-1.5 text-[9px] leading-snug text-ink-muted hover:text-ink"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRule(rule)}
                    className="mt-0.5 accent-figma-violet"
                  />
                  <span>{rule}</span>
                </label>
              );
            })}
          </div>

          <textarea
            rows={2}
            value={tasteProfile.customPrompt}
            onChange={(e) => onChangeTaste({ ...tasteProfile, customPrompt: e.target.value })}
            placeholder="Custom design taste rule (e.g. 'Use Stripe-style crisp borders and muted slate labels')..."
            className="w-full resize-none rounded-md bg-surface-input px-2 py-1.5 text-[10px] text-ink placeholder-ink-subtle outline-none focus:ring-1 focus:ring-figma-violet"
          />
        </div>
      )}

      {/* Layout Proposals */}
      <div className="space-y-2 p-3">
        <div className="text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
          Proposals ({proposals.length})
        </div>
        {proposals.length === 0 ? (
          <div className="space-y-2 rounded-lg border border-surface-border bg-surface-elevated p-2.5 text-[10px] text-ink-muted">
            <p>
              Click <strong>Remove AI Slop</strong> or <strong>Relayout Grid</strong> for instant live previews, or{' '}
              <strong>Analyze Page</strong> to pull via <code className="font-mono text-ink">morph-mcp</code>.
            </p>
            <button
              type="button"
              onClick={onOpenExport}
              className="flex w-full items-center justify-center gap-1 rounded-md bg-surface-input py-1.5 text-[10px] font-medium text-ink hover:bg-surface-hover"
            >
              <Sparkles className="h-3 w-3 text-figma-blue" />
              <span>Open MCP Bridge</span>
            </button>
          </div>
        ) : (
          proposals.map((p) => {
            const isActive = activeProposalId === p.id;
            return (
              <div
                key={p.id}
                className={`space-y-2 rounded-lg border p-2.5 transition ${
                  isActive ? 'border-figma-violet bg-figma-violet/10' : 'border-surface-border bg-surface-elevated'
                }`}
              >
                <div className="text-[11px] font-semibold text-ink">{p.title}</div>
                <p className="text-[10px] leading-snug text-ink-muted">{p.rationale}</p>
                {p.impactTags.length > 0 && (
                  <div className="flex flex-wrap gap-1">
                    {p.impactTags.map((tag) => (
                      <span
                        key={tag}
                        className="rounded bg-surface-input px-1.5 py-0.5 text-[8px] font-medium text-ink-muted"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>
                )}
                <div className="flex gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onPreviewProposal(p)}
                    className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1 text-[10px] font-medium ${
                      isActive ? 'bg-figma-violet text-white' : 'bg-surface-input text-ink hover:bg-surface-hover'
                    }`}
                  >
                    <Eye className="h-3 w-3" />
                    <span>{isActive ? 'Previewing' : 'Preview Live'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyProposal(p)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-md bg-figma-blue py-1 text-[10px] font-semibold text-white hover:bg-figma-blueHover"
                  >
                    <Check className="h-3 w-3" />
                    <span>Apply</span>
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
