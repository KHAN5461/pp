import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  Eraser,
  Eye,
  GraduationCap,
  LayoutGrid,
  Plus,
  RotateCcw,
  ScanSearch,
  Sparkles,
  Trash2,
  Upload,
  Wand2,
} from 'lucide-react';
import type { LayoutProposal, PageSkeleton } from '../../../types/editor';
import {
  DEFAULT_ANTI_SLOP_RULES,
  TASTE_PRESETS,
  buildSlopRemediationPatch,
  buildTrainedAiInstruction,
  computeCraftScore,
  exportTasteAsAgentsMd,
  exportTasteAsCursorRules,
  parseTasteJson,
  type AiTasteProfile,
  type SlopIssue,
} from '../../../utils/antiSlop';

interface AiLayoutPanelProps {
  skeleton: PageSkeleton | null;
  proposals: LayoutProposal[];
  slopIssues?: SlopIssue[];
  appliedSlopIds?: string[];
  activeProposalId: string | null;
  analyzing: boolean;
  tasteProfile: AiTasteProfile;
  onChangeTaste: (next: AiTasteProfile) => void;
  onAnalyzePage: (intent?: 'analyze' | 'remove-slop' | 'relayout') => void;
  onApplySlopIssue?: (issue: SlopIssue) => void;
  onFixAllSlop?: (issues: SlopIssue[]) => void;
  onPreviewProposal: (proposal: LayoutProposal) => void;
  onResetPreview: () => void;
  onApplyProposal: (proposal: LayoutProposal) => void;
  onOpenExport: () => void;
}

function downloadBlob(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export const AiLayoutPanel: React.FC<AiLayoutPanelProps> = ({
  skeleton,
  proposals,
  slopIssues = [],
  appliedSlopIds = [],
  activeProposalId,
  analyzing,
  tasteProfile,
  onChangeTaste,
  onAnalyzePage,
  onApplySlopIssue,
  onFixAllSlop,
  onPreviewProposal,
  onResetPreview,
  onApplyProposal,
  onOpenExport,
}) => {
  const [showTrain, setShowTrain] = useState(false);
  const [copiedTrain, setCopiedTrain] = useState(false);
  const [customRuleDraft, setCustomRuleDraft] = useState('');
  const copyTimerRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const remainingSlop = slopIssues.filter((s) => !appliedSlopIds.includes(s.id));
  const fixableSlop = remainingSlop.filter((s) => Boolean(s.vreId && s.quickFix));
  const craft = computeCraftScore(skeleton, tasteProfile, remainingSlop);
  const originHost = typeof window !== 'undefined' ? window.location.host || 'local' : 'local';

  const handleExportAgentsMd = () => {
    const md = exportTasteAsAgentsMd(
      tasteProfile,
      typeof window !== 'undefined' ? window.location.origin : undefined,
      remainingSlop
    );
    downloadBlob('AGENTS.md', md, 'text/markdown;charset=utf-8');
  };

  const handleExportCursorRules = () => {
    const txt = exportTasteAsCursorRules(tasteProfile, remainingSlop);
    downloadBlob('.cursorrules', txt, 'text/plain;charset=utf-8');
  };

  const handleExportTaste = () => {
    downloadBlob(
      `morph-taste-${originHost.replace(/[^a-z0-9.-]/gi, '_')}.json`,
      JSON.stringify(tasteProfile, null, 2),
      'application/json'
    );
  };

  const handleImportTaste = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    file.text().then((raw) => {
      const parsed = parseTasteJson(raw);
      if (parsed) onChangeTaste(parsed);
    }).catch(() => {
      // ignore invalid file read
    });
    e.target.value = '';
  };

  const toggleRule = (rule: string) => {
    const exists = tasteProfile.antiSlopRules.includes(rule);
    onChangeTaste({
      ...tasteProfile,
      antiSlopRules: exists
        ? tasteProfile.antiSlopRules.filter((r) => r !== rule)
        : [...tasteProfile.antiSlopRules, rule],
    });
  };

  const handleAddCustomRule = () => {
    const clean = customRuleDraft.trim();
    if (!clean || tasteProfile.antiSlopRules.includes(clean)) return;
    onChangeTaste({
      ...tasteProfile,
      antiSlopRules: [...tasteProfile.antiSlopRules, clean],
    });
    setCustomRuleDraft('');
  };

  const customRules = tasteProfile.antiSlopRules.filter(
    (r) => !DEFAULT_ANTI_SLOP_RULES.includes(r)
  );

  const handleCopyTrained = () => {
    const text = buildTrainedAiInstruction(tasteProfile, remainingSlop);
    navigator.clipboard
      .writeText(text)
      .then(() => {
        setCopiedTrain(true);
        if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => setCopiedTrain(false), 1500);
      })
      .catch(() => {
        // clipboard unavailable in restricted context
      });
  };

  const handleFixAllClick = () => {
    if (fixableSlop.length === 0) return;
    if (onFixAllSlop) {
      onFixAllSlop(fixableSlop);
      return;
    }
    const merged = buildSlopRemediationPatch(fixableSlop);
    if (merged.length > 0) {
      onApplyProposal({
        id: `slop_batch_${Date.now()}`,
        title: `Fixed ${fixableSlop.length} AI Slop issue(s)`,
        rationale: 'Applied all safe anti-slop live CSS fixes.',
        impactTags: ['Anti-Slop', `${fixableSlop.length} fixes`],
        livePreviewPatches: merged,
        codeIntent: buildTrainedAiInstruction(tasteProfile, fixableSlop),
      });
    }
  };

  return (
    <div className="divide-y divide-surface-border">
      {/* Header + 1-Click AI Playbooks */}
      <div className="space-y-2 p-3">
        <div className="flex items-center justify-between">
          <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
            <Wand2 className="h-3.5 w-3.5 text-indigo-400" />
            <span>AI Taste &amp; Anti-Slop</span>
          </span>
          <div className="flex items-center gap-1">
            {activeProposalId && (
              <button
                type="button"
                onClick={onResetPreview}
                className="flex items-center gap-1 whitespace-nowrap rounded-md bg-surface-input px-2 py-0.5 text-[10px] text-ink-muted hover:text-ink"
              >
                <RotateCcw className="h-2.5 w-2.5" />
                <span>Original</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowTrain((v) => !v)}
              title="Train AI taste & anti-slop rules"
              className={`flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-[10px] font-medium transition ${
                showTrain
                  ? 'bg-indigo-600 text-white'
                  : 'bg-surface-input text-ink-muted hover:text-ink'
              }`}
            >
              <GraduationCap className="h-3 w-3" />
              <span>Train AI</span>
            </button>
          </div>
        </div>

        {/* Live Craft / Anti-Slop Score Gauge */}
        <div className="rounded-lg border border-surface-border bg-surface-elevated/70 p-2">
          <div className="flex items-center justify-between text-[10px]">
            <span className="font-medium text-ink-muted">Craft Score</span>
            <span className="font-mono font-bold text-ink tabular-nums">
              {craft.score}/100 ·{' '}
              <span
                className={
                  craft.score >= 80
                    ? 'text-emerald-400'
                    : craft.score >= 60
                    ? 'text-amber-400'
                    : 'text-rose-400'
                }
              >
                {craft.grade}
              </span>
            </span>
          </div>
          <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-surface-input">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                craft.score >= 80
                  ? 'bg-emerald-500'
                  : craft.score >= 60
                  ? 'bg-amber-500'
                  : 'bg-rose-500'
              }`}
              style={{ width: `${craft.score}%` }}
            />
          </div>
          <div className="mt-1.5 flex flex-wrap gap-1">
            {craft.checks.map((chk) => (
              <span
                key={chk.label}
                className={`rounded px-1.5 py-0.5 text-[9px] font-medium ${
                  chk.ok ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-300'
                }`}
              >
                {chk.label}: {chk.detail}
              </span>
            ))}
          </div>
        </div>

        {/* 1-Click Action Playbooks */}
        <div className="grid grid-cols-2 gap-1.5">
          <button
            type="button"
            disabled={analyzing}
            onClick={() => onAnalyzePage('remove-slop')}
            className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-indigo-600 py-1.5 text-[10px] font-semibold text-white transition hover:bg-indigo-500 disabled:opacity-50"
          >
            <Eraser className="h-3.5 w-3.5" />
            <span>Remove AI Slop</span>
          </button>
          <button
            type="button"
            disabled={analyzing}
            onClick={() => onAnalyzePage('relayout')}
            className="flex items-center justify-center gap-1.5 whitespace-nowrap rounded-lg bg-surface-input py-1.5 text-[10px] font-medium text-ink transition hover:bg-surface-hover disabled:opacity-50"
          >
            <LayoutGrid className="h-3.5 w-3.5 text-ink-muted" />
            <span>Relayout Grid</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => onAnalyzePage('analyze')}
          disabled={analyzing}
          className="flex w-full items-center justify-center gap-1.5 whitespace-nowrap rounded-lg border border-surface-border bg-surface-elevated py-1.5 text-[10.5px] font-medium text-ink transition hover:bg-surface-hover disabled:opacity-50"
        >
          <ScanSearch className="h-3.5 w-3.5 text-indigo-400" />
          <span>{analyzing ? 'Scanning DOM & Slop...' : 'Analyze Page for IDE Agent'}</span>
        </button>

        {skeleton && (
          <div className="grid grid-cols-3 gap-1 rounded-lg border border-surface-border bg-surface-elevated p-2 text-center text-[9px]">
            <div>
              <div className="font-mono text-[11px] font-bold text-ink tabular-nums">{skeleton.nodes.length}</div>
              <div className="text-ink-subtle">Landmarks</div>
            </div>
            <div>
              <div className="font-mono text-[11px] font-bold text-ink tabular-nums">{skeleton.h1BodyRatio}×</div>
              <div className="text-ink-subtle">H1/Body</div>
            </div>
            <div>
              <div
                className={`font-mono text-[11px] font-bold tabular-nums ${
                  skeleton.overflowCount > 0 ? 'text-rose-400' : 'text-emerald-400'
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
        <div className="space-y-2.5 bg-surface-elevated/50 p-3">
          <div className="flex items-center justify-between gap-1">
            <div className="min-w-0">
              <span className="text-[10.5px] font-semibold text-ink">Train AI Taste</span>
              <span className="ml-1.5 rounded bg-surface-input px-1 py-0.5 font-mono text-[8px] text-ink-subtle">
                {originHost}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json"
                onChange={handleImportTaste}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Import taste JSON"
                className="rounded bg-surface-input p-1 text-ink-muted hover:text-ink"
              >
                <Upload className="h-2.5 w-2.5" />
              </button>
              <button
                type="button"
                onClick={handleExportTaste}
                title="Export taste JSON"
                className="rounded bg-surface-input p-1 text-ink-muted hover:text-ink"
              >
                <Download className="h-2.5 w-2.5" />
              </button>
              <button
                type="button"
                onClick={handleCopyTrained}
                className="flex items-center gap-1 rounded bg-surface-input px-1.5 py-0.5 text-[9px] text-ink-muted hover:text-ink"
              >
                {copiedTrain ? <Check className="h-2.5 w-2.5 text-emerald-400" /> : <Copy className="h-2.5 w-2.5" />}
                <span>{copiedTrain ? 'Copied' : 'Copy'}</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-1">
            {TASTE_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() =>
                  onChangeTaste({
                    ...tasteProfile,
                    preset: p.id,
                    antiSlopRules:
                      p.id === 'custom'
                        ? tasteProfile.antiSlopRules
                        : Array.from(new Set([...p.suggestedRules, ...customRules])),
                  })
                }
                className={`flex flex-col items-start rounded-md px-2 py-1.5 text-left transition ${
                  tasteProfile.preset === p.id
                    ? 'bg-indigo-600 text-white'
                    : 'bg-surface-input text-ink-muted hover:text-ink'
                }`}
              >
                <span className="text-[10px] font-semibold leading-tight">{p.label}</span>
                <span
                  className={`truncate w-full text-[8.5px] leading-tight ${
                    tasteProfile.preset === p.id ? 'text-indigo-100' : 'text-ink-subtle'
                  }`}
                >
                  {p.tagline}
                </span>
              </button>
            ))}
          </div>

          <div className="space-y-1">
            {DEFAULT_ANTI_SLOP_RULES.map((rule) => {
              const checked = tasteProfile.antiSlopRules.includes(rule);
              return (
                <label
                  key={rule}
                  className="flex cursor-pointer items-start gap-1.5 text-[9.5px] leading-snug text-ink-muted hover:text-ink"
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleRule(rule)}
                    className="mt-0.5 accent-indigo-500"
                  />
                  <span>{rule}</span>
                </label>
              );
            })}
          </div>

          {/* Custom User Rules */}
          {customRules.length > 0 && (
            <div className="space-y-1 border-t border-surface-border pt-1.5">
              {customRules.map((rule) => (
                <div
                  key={rule}
                  className="flex items-start justify-between gap-1.5 rounded bg-indigo-500/10 px-1.5 py-1 text-[9.5px] text-ink"
                >
                  <span className="leading-snug">{rule}</span>
                  <button
                    type="button"
                    aria-label={`Remove rule: ${rule}`}
                    onClick={() => toggleRule(rule)}
                    className="shrink-0 text-ink-subtle hover:text-rose-400"
                  >
                    <Trash2 className="h-2.5 w-2.5" />
                  </button>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-1">
            <input
              type="text"
              value={customRuleDraft}
              onChange={(e) => setCustomRuleDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCustomRule();
                }
              }}
              placeholder="Add custom anti-slop rule..."
              className="flex-1 rounded-md bg-surface-input px-2 py-1 text-[10px] text-ink placeholder-ink-subtle outline-none focus:ring-1 focus:ring-indigo-500"
            />
            <button
              type="button"
              onClick={handleAddCustomRule}
              aria-label="Add custom rule"
              className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-indigo-600 text-white hover:bg-indigo-500"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          <textarea
            rows={2}
            value={tasteProfile.customPrompt}
            onChange={(e) => onChangeTaste({ ...tasteProfile, customPrompt: e.target.value })}
            placeholder="Brand voice & layout note (e.g. 'Stripe-style crisp borders and quiet slate labels')..."
            className="w-full resize-none rounded-md bg-surface-input px-2 py-1.5 text-[10px] text-ink placeholder-ink-subtle outline-none focus:ring-1 focus:ring-indigo-500"
          />

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={handleExportAgentsMd}
              className="rounded-md border border-surface-border bg-surface-input py-1 font-mono text-[9.5px] font-medium text-indigo-300 hover:bg-surface-hover"
            >
              Export AGENTS.md
            </button>
            <button
              type="button"
              onClick={handleExportCursorRules}
              className="rounded-md border border-surface-border bg-surface-input py-1 font-mono text-[9.5px] font-medium text-indigo-300 hover:bg-surface-hover"
            >
              Export .cursorrules
            </button>
          </div>
        </div>
      )}

      {/* Real-DOM Detected AI Slop Signals */}
      {slopIssues.length > 0 && (
        <div className="space-y-2 p-3">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink tabular-nums">
              <AlertTriangle className="h-3.5 w-3.5 text-amber-400" />
              <span>Slop Signals ({remainingSlop.length})</span>
            </span>
            {fixableSlop.length > 0 && (
              <button
                type="button"
                onClick={handleFixAllClick}
                className="rounded-md bg-indigo-600 px-2 py-0.5 text-[9.5px] font-semibold text-white hover:bg-indigo-500"
              >
                Fix All ({fixableSlop.length})
              </button>
            )}
          </div>
          <div className="space-y-1.5">
            {slopIssues.slice(0, 8).map((issue) => {
              const applied = appliedSlopIds.includes(issue.id);
              return (
                <div
                  key={issue.id}
                  className={`space-y-1 rounded-lg border p-2 text-[10px] ${
                    applied
                      ? 'border-emerald-500/30 bg-emerald-500/5 opacity-75'
                      : 'border-surface-border bg-surface-elevated'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="font-semibold text-ink leading-tight">{issue.label}</span>
                    {applied ? (
                      <span className="shrink-0 text-[9px] font-semibold text-emerald-400">Fixed</span>
                    ) : issue.quickFix && issue.vreId ? (
                      <button
                        type="button"
                        onClick={() => onApplySlopIssue?.(issue)}
                        className="shrink-0 rounded bg-indigo-600/20 px-1.5 py-0.5 text-[9px] font-semibold text-indigo-300 hover:bg-indigo-600 hover:text-white"
                      >
                        Fix
                      </button>
                    ) : (
                      <span className="shrink-0 rounded bg-surface-input px-1.5 py-0.5 font-mono text-[8.5px] text-ink-subtle">
                        Copy
                      </span>
                    )}
                  </div>
                  <p className="text-[9.5px] leading-snug text-ink-muted">{issue.detail}</p>
                  {issue.snippet && (
                    <p className="truncate font-mono text-[8.5px] text-amber-300">“{issue.snippet}”</p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Layout Proposals */}
      <div className="space-y-2 p-3">
        <div className="text-[11px] font-semibold text-ink tabular-nums">
          Proposals ({proposals.length})
        </div>
        {proposals.length === 0 ? (
          <div className="space-y-2 rounded-lg border border-surface-border bg-surface-elevated p-2.5 text-[10px] text-ink-muted">
            <p>
              Click <strong>Remove AI Slop</strong> or <strong>Relayout Grid</strong> to detect live slop signals and preview upgrades, or <strong>Analyze Page</strong> for your IDE agent.
            </p>
            <button
              type="button"
              onClick={onOpenExport}
              className="flex w-full items-center justify-center gap-1 rounded-md bg-surface-input py-1.5 text-[10px] font-medium text-ink hover:bg-surface-hover"
            >
              <Sparkles className="h-3 w-3 text-indigo-400" />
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
                  isActive ? 'border-indigo-500/60 bg-indigo-500/10' : 'border-surface-border bg-surface-elevated'
                }`}
              >
                <div className="text-[11px] font-semibold text-ink">{p.title}</div>
                <p className="text-[10px] leading-snug text-ink-muted">{p.rationale}</p>
                {p.impactTags.length > 0 && (
                  <p className="text-[10px] text-ink-subtle">
                    {p.impactTags.join(' · ')}
                  </p>
                )}
                <div className="flex gap-1.5 pt-0.5">
                  <button
                    type="button"
                    onClick={() => onPreviewProposal(p)}
                    className={`flex flex-1 items-center justify-center gap-1 rounded-md py-1 text-[10px] font-medium ${
                      isActive ? 'bg-indigo-600 text-white' : 'bg-surface-input text-ink hover:bg-surface-hover'
                    }`}
                  >
                    <Eye className="h-3 w-3" />
                    <span>{isActive ? 'Previewing' : 'Preview Live'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyProposal(p)}
                    className="flex flex-1 items-center justify-center gap-1 rounded-md bg-indigo-600 py-1 text-[10px] font-semibold text-white hover:bg-indigo-500"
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
