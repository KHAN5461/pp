import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  BookmarkPlus,
  Copy,
  Crosshair,
  Eye,
  EyeOff,
  ExternalLink,
  FilterX,
  Minimize2,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Wand2,
  X,
} from 'lucide-react';
import type { BugBotSeverity, DesignBugFinding, DesignBugReport } from '../../types/editor';
import { buildIdeOpenUrl, type IdeProtocol } from '../../utils/ideLinks';
import { BUG_CATEGORY_ICONS } from '../icons';
import { MorphEmptyState } from './ui/MorphEmptyState';

export type BugBotFilterId = 'all' | 'critical' | 'token-drift' | 'layout' | 'anti-slop' | 'reuse';

interface DesignBugBotPanelProps {
  report: DesignBugReport | null;
  running: boolean;
  autoCheckHmr: boolean;
  lastHmrAt?: number | null;
  previewingIds: string[];
  mcpConnected: boolean;
  ideProtocol?: IdeProtocol;
  repoPath?: string;
  minimized?: boolean;
  scoreHistory?: number[];
  focusedFindingId?: string | null;
  onToggleMinimize?: () => void;
  onPreviewAllSafeFixes?: () => void;
  onTweakInStudio?: (finding: DesignBugFinding) => void;
  onClose: () => void;
  onRerun: () => void;
  onToggleAutoHmr: () => void;
  onTogglePreview: (finding: DesignBugFinding) => void;
  onLocateElement: (vreId: string) => void;
  onApplyToCode: (finding: DesignBugFinding) => void;
  onSaveToTaste: (finding: DesignBugFinding) => void;
  onToggleDismiss: (finding: DesignBugFinding) => void;
  onCopyText?: (text: string, label: string) => void;
}

const FILTER_TABS: Array<{ id: BugBotFilterId; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'critical', label: 'Critical' },
  { id: 'token-drift', label: 'Token Drift' },
  { id: 'layout', label: 'Layout' },
  { id: 'anti-slop', label: 'Anti-Slop' },
  { id: 'reuse', label: 'Reuse' },
];

const SEVERITY_TEXT: Record<BugBotSeverity, string> = {
  critical: 'text-rose-400',
  warning: 'text-amber-400',
  suggestion: 'text-sky-400',
};

const PIN_CHIP_CLASS: Record<BugBotSeverity, string> = {
  critical: 'bg-rose-600 text-white',
  warning: 'bg-amber-500 text-zinc-950',
  suggestion: 'bg-sky-500 text-white',
};

const CATEGORY_LABEL: Record<DesignBugFinding['category'], string> = {
  contrast: 'Contrast',
  'layout-overflow': 'Overflow',
  'token-drift': 'Token Drift',
  'anti-slop': 'Anti-Slop',
  typography: 'Typography',
  'component-reuse': 'Reuse',
  'runtime-error': 'Runtime',
};

function matchesFilter(finding: DesignBugFinding, filter: BugBotFilterId): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'critical':
      return finding.severity === 'critical';
    case 'token-drift':
      return finding.category === 'token-drift';
    case 'layout':
      return finding.category === 'layout-overflow' || finding.category === 'typography';
    case 'anti-slop':
      return finding.category === 'anti-slop' || finding.category === 'contrast';
    case 'reuse':
      return finding.category === 'component-reuse' || finding.category === 'runtime-error';
  }
}

function shortSourceFile(fileName: string): string {
  const normalized = fileName.replace(/\\/g, '/');
  const clean = normalized.replace(/^https?:\/\/[^/]+/, '');
  const parts = clean.split('/').filter(Boolean);
  if (parts.length <= 2) return parts.join('/');
  return parts.slice(-2).join('/');
}

function formatScoreTone(score: number): string {
  if (score >= 85) return 'text-emerald-400';
  if (score >= 65) return 'text-amber-400';
  return 'text-rose-400';
}

function formatScoreRing(score: number): string {
  if (score >= 85) return 'border-emerald-500/35 bg-emerald-500/10';
  if (score >= 65) return 'border-amber-500/35 bg-amber-500/10';
  return 'border-rose-500/35 bg-rose-500/10';
}

const ScoreSparkline: React.FC<{ values: number[] }> = ({ values }) => {
  if (values.length < 2) return null;
  const w = 44;
  const h = 16;
  const pad = 2;
  const min = Math.min(...values, 0);
  const max = Math.max(...values, 100);
  const range = Math.max(10, max - min);
  const stepX = (w - pad * 2) / Math.max(1, values.length - 1);
  const pts = values.map((v, i) => {
    const x = pad + i * stepX;
    const y = h - pad - ((v - min) / range) * (h - pad * 2);
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const latest = values[values.length - 1];
  const prev = values[values.length - 2];
  const stroke = latest > prev ? '#10b981' : latest < prev ? '#f43f5e' : '#60a5fa';
  const [lastX, lastY] = pts[pts.length - 1].split(',');

  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-label={`Last ${values.length} QA scores: ${values.join(', ')}`}
      className="shrink-0 overflow-visible"
    >
      <polyline
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        points={pts.join(' ')}
      />
      <circle cx={lastX} cy={lastY} r="2" fill={stroke} />
    </svg>
  );
};

export const DesignBugBotPanel: React.FC<DesignBugBotPanelProps> = ({
  report,
  running,
  autoCheckHmr,
  lastHmrAt,
  previewingIds,
  mcpConnected,
  ideProtocol = 'cursor',
  repoPath = '',
  minimized = false,
  scoreHistory = [],
  focusedFindingId = null,
  onToggleMinimize,
  onPreviewAllSafeFixes,
  onTweakInStudio,
  onClose,
  onRerun,
  onToggleAutoHmr,
  onTogglePreview,
  onLocateElement,
  onApplyToCode,
  onSaveToTaste,
  onToggleDismiss,
  onCopyText,
}) => {
  const [filter, setFilter] = useState<BugBotFilterId>('all');
  const [showDismissed, setShowDismissed] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const itemRefs = useRef<Map<string, HTMLDivElement>>(new Map());

  const findings = useMemo(() => report?.findings ?? [], [report]);
  const previewSet = useMemo(() => new Set(previewingIds), [previewingIds]);

  const pinNumberMap = useMemo(() => {
    const map = new Map<string, number>();
    let n = 1;
    for (const f of findings) {
      if (f.status !== 'dismissed' && f.vreId) {
        map.set(f.id, n++);
      }
    }
    return map;
  }, [findings]);

  useEffect(() => {
    if (!focusedFindingId) return;
    setFilter('all');
    setExpandedId(focusedFindingId);
    const el = itemRefs.current.get(focusedFindingId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  }, [focusedFindingId]);

  const counts = useMemo(() => {
    const open = findings.filter((f) => f.status !== 'dismissed');
    const dismissed = findings.filter((f) => f.status === 'dismissed');
    const safeFixable = open.filter(
      (f) => f.vreId && f.fixedCss && Object.keys(f.fixedCss).length > 0
    );
    const previewingSafeCount = safeFixable.filter(
      (f) => previewSet.has(f.id) || f.status === 'previewing'
    ).length;
    return {
      open: open.length,
      dismissed: dismissed.length,
      critical: open.filter((f) => f.severity === 'critical').length,
      warning: open.filter((f) => f.severity === 'warning').length,
      suggestion: open.filter((f) => f.severity === 'suggestion').length,
      safeFixable: safeFixable.length,
      allSafePreviewing: safeFixable.length > 0 && previewingSafeCount === safeFixable.length,
      byTab: Object.fromEntries(
        FILTER_TABS.map((t) => [t.id, open.filter((f) => matchesFilter(f, t.id)).length])
      ) as Record<BugBotFilterId, number>,
    };
  }, [findings, previewSet]);

  const visibleFindings = useMemo(() => {
    return findings.filter((f) => {
      if (!showDismissed && f.status === 'dismissed') return false;
      return matchesFilter(f, filter);
    });
  }, [findings, filter, showDismissed]);

  const score = report?.score ?? 100;
  const delta = report?.delta;
  const effectiveHistory = scoreHistory.length > 0 ? scoreHistory : report ? [report.score] : [];

  if (minimized) {
    return (
      <div
        role="region"
        aria-label="Design Bug Bot summary pill"
        data-morph-ignore="true"
        className="pointer-events-auto morph-surface morph-enter fixed top-4 right-4 z-[2147483645] flex items-center gap-1 rounded-full bg-surface-sc/96 p-1 pl-2.5 text-ink shadow-xl ring-1 ring-outline-variant/80 backdrop-blur-xl"
      >
        <button
          type="button"
          onClick={onToggleMinimize}
          aria-label={`Expand Design Bug Bot: score ${score}, ${counts.open} open`}
          className="flex items-center gap-2 rounded-full pr-1.5 py-0.5 text-[11.5px] font-medium whitespace-nowrap transition-colors hover:text-primary"
        >
          <Bot className="h-3.5 w-3.5 text-primary" />
          <span className="font-mono tabular-nums">
            Bug Bot · <span className={formatScoreTone(score)}>{score}</span>
          </span>
          <span
            className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] leading-none font-semibold tabular-nums ${
              counts.critical > 0
                ? 'bg-rose-500/20 text-rose-400'
                : counts.open > 0
                  ? 'bg-amber-500/20 text-amber-400'
                  : 'bg-emerald-500/20 text-emerald-400'
            }`}
          >
            {counts.open}
          </span>
        </button>
        <button
          type="button"
          onClick={onClose}
          title="Close Design Bug Bot (Esc)"
          aria-label="Close Design Bug Bot"
          className="flex h-6 w-6 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    );
  }

  const handleOpenSource = (finding: DesignBugFinding) => {
    if (finding.vreId) onLocateElement(finding.vreId);
    if (!finding.sourceLocation) return;
    const url = buildIdeOpenUrl(
      finding.sourceLocation.fileName,
      finding.sourceLocation.lineNumber,
      ideProtocol,
      repoPath
    );
    const label = `${finding.sourceLocation.fileName}:${finding.sourceLocation.lineNumber}`;
    if (url && /^(vscode|cursor|windsurf|zed):\/\//.test(url)) {
      const a = document.createElement('a');
      a.href = url;
      a.style.display = 'none';
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    onCopyText?.(
      label,
      `Copied ${shortSourceFile(finding.sourceLocation.fileName)}:${finding.sourceLocation.lineNumber}`
    );
  };

  return (
    <aside
      role="dialog"
      aria-label="Morph Design Bug Bot"
      data-morph-ignore="true"
      className="pointer-events-auto morph-surface morph-enter fixed top-4 right-4 bottom-4 z-[2147483645] flex w-[min(392px,calc(100vw-24px))] flex-col overflow-hidden rounded-[24px] bg-surface text-ink shadow-2xl ring-1 ring-outline-variant/80"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2.5 border-b border-outline-variant/60 px-4 py-3.5">
        <div className="flex min-w-0 items-center gap-3">
          <div
            className={`flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-2xl border ${formatScoreRing(score)}`}
            title="Live Design QA Score (0–100)"
          >
            <span
              className={`font-mono text-[14px] leading-none font-bold tabular-nums ${formatScoreTone(score)}`}
            >
              {score}
            </span>
            <span className="mt-0.5 text-[8.5px] font-semibold tracking-wider text-ink-subtle">QA</span>
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <Bot className="h-3.5 w-3.5 shrink-0 text-primary" />
              <h2 className="truncate text-[13px] font-semibold tracking-[-0.01em] text-ink">
                Design Bug Bot
              </h2>
              {typeof delta === 'number' && delta !== 0 && (
                <span
                  className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold tabular-nums ${
                    delta > 0
                      ? 'bg-emerald-500/15 text-emerald-400'
                      : 'bg-rose-500/15 text-rose-400'
                  }`}
                  title="Score change since previous check"
                >
                  {delta > 0 ? `+${delta}` : delta}
                </span>
              )}
            </div>
            <div className="mt-0.5 flex items-center gap-2">
              <p className="truncate text-[10.5px] text-ink-muted">
                {running
                  ? 'Scanning live DOM…'
                  : counts.open === 0
                    ? 'All clear on this view'
                    : `${counts.open} open · ${counts.critical} crit · ${counts.warning} warn${counts.suggestion > 0 ? ` · ${counts.suggestion} tip` : ''}`}
              </p>
              <ScoreSparkline values={effectiveHistory} />
            </div>
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          <button
            type="button"
            onClick={onRerun}
            disabled={running}
            title="Re-run Design QA"
            aria-label="Re-run Design QA"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-surface-sc-high text-ink transition-colors hover:bg-surface-sc-highest disabled:opacity-50"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${running ? 'animate-spin text-primary' : 'text-ink-muted'}`} />
          </button>
          {onToggleMinimize && (
            <button
              type="button"
              onClick={onToggleMinimize}
              title="Minimize to pill"
              aria-label="Minimize Design Bug Bot to pill"
              className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
            >
              <Minimize2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            title="Close Design Bug Bot (Esc)"
            aria-label="Close Design Bug Bot"
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Controls row: Auto-HMR + Preview All Safe Fixes + Status */}
      <div className="flex items-center justify-between gap-2 border-b border-outline-variant/60 bg-surface-sc-low/70 px-4 py-2 text-[11px]">
        <button
          type="button"
          role="switch"
          aria-checked={autoCheckHmr}
          onClick={onToggleAutoHmr}
          className="flex shrink-0 items-center gap-2 text-ink-muted transition-colors hover:text-ink"
        >
          <span
            className={`relative inline-flex h-4 w-7 shrink-0 items-center rounded-full transition-colors ${
              autoCheckHmr ? 'bg-primary' : 'bg-surface-sc-highest'
            }`}
          >
            <span
              className={`inline-block h-3 w-3 rounded-full bg-white shadow transition-transform ${
                autoCheckHmr ? 'translate-x-3.5' : 'translate-x-0.5'
              }`}
            />
          </span>
          <span className="font-medium">Auto-HMR</span>
        </button>

        <div className="flex min-w-0 items-center gap-2">
          {onPreviewAllSafeFixes && counts.safeFixable > 0 && (
            <button
              type="button"
              onClick={onPreviewAllSafeFixes}
              className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-medium whitespace-nowrap transition-colors ${
                counts.allSafePreviewing
                  ? 'bg-emerald-600 text-white'
                  : 'bg-surface-sc-high text-ink hover:bg-surface-sc-highest'
              }`}
            >
              <Wand2 className="h-2.5 w-2.5" />
              <span>
                {counts.allSafePreviewing ? 'Revert Previews' : `Preview All Safe (${counts.safeFixable})`}
              </span>
            </button>
          )}
          <span
            className={`shrink-0 text-[10px] ${mcpConnected ? 'font-medium text-emerald-400' : 'text-ink-subtle'}`}
            title={lastHmrAt ? `Last HMR check ${new Date(lastHmrAt).toLocaleTimeString()}` : undefined}
          >
            {mcpConnected ? 'MCP live' : 'Standalone'}
          </span>
        </div>
      </div>

      {/* Filter Tabs */}
      <div
        role="tablist"
        aria-label="Filter design bugs"
        className="flex flex-wrap items-center gap-1 border-b border-outline-variant/60 px-3.5 py-2"
      >
        {FILTER_TABS.map((tab) => {
          const active = filter === tab.id;
          const count = counts.byTab[tab.id] ?? 0;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setFilter(tab.id)}
              className={`flex shrink-0 items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
                active
                  ? 'bg-ink text-surface-elevated'
                  : 'bg-surface-sc-high/60 text-ink-muted hover:bg-surface-sc-high hover:text-ink'
              }`}
            >
              <span>{tab.label}</span>
              <span
                className={`font-mono text-[10px] tabular-nums ${
                  active ? 'text-surface-elevated/75' : 'text-ink-subtle'
                }`}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Findings List */}
      <div className="min-h-0 flex-1 divide-y divide-outline-variant/50 overflow-y-auto">
        {visibleFindings.length === 0 ? (
          <div className="p-4">
            {counts.open === 0 ? (
              <MorphEmptyState
                icon={ShieldCheck}
                tone="success"
                title="All clear on this page"
                description="Live DOM checks, contrast, overflow, token drift, and anti-slop rules all look clean."
                action={{ label: 'Re-run QA', icon: RefreshCw, variant: 'tonal', onClick: onRerun }}
                secondaryAction={
                  counts.dismissed > 0 && !showDismissed
                    ? { label: `Show dismissed (${counts.dismissed})`, onClick: () => setShowDismissed(true) }
                    : undefined
                }
              />
            ) : (
              <MorphEmptyState
                icon={FilterX}
                title="No findings in this filter"
                description="Clear the filter or inspect dismissed exceptions to review other items."
                action={{ label: 'Show all', variant: 'tonal', onClick: () => setFilter('all') }}
                secondaryAction={
                  counts.dismissed > 0 && !showDismissed
                    ? { label: `Show dismissed (${counts.dismissed})`, onClick: () => setShowDismissed(true) }
                    : undefined
                }
              />
            )}
          </div>
        ) : (
          visibleFindings.map((finding) => {
            const isPreviewing = previewSet.has(finding.id) || finding.status === 'previewing';
            const isDismissed = finding.status === 'dismissed';
            const isFocused = focusedFindingId === finding.id;
            const isExpanded = expandedId === finding.id || isFocused;
            const canPreview = Boolean(finding.vreId && finding.fixedCss && Object.keys(finding.fixedCss).length > 0);
            const hasSource = Boolean(finding.sourceLocation?.fileName);
            const pinNumber = pinNumberMap.get(finding.id);
            const CategoryIcon = BUG_CATEGORY_ICONS[finding.category];

            return (
              <div
                key={finding.id}
                ref={(el) => {
                  if (el) itemRefs.current.set(finding.id, el);
                  else itemRefs.current.delete(finding.id);
                }}
                className={`px-4 py-3 transition-colors ${
                  isDismissed
                    ? 'opacity-55'
                    : isFocused
                      ? 'bg-primary/8 ring-1 ring-inset ring-primary/35'
                      : 'hover:bg-surface-sc-high/35'
                }`}
              >
                <div
                  role="button"
                  tabIndex={0}
                  onClick={() => setExpandedId((cur) => (cur === finding.id ? null : finding.id))}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      setExpandedId((cur) => (cur === finding.id ? null : finding.id));
                    }
                  }}
                  className="cursor-pointer outline-none"
                >
                  <div className="flex items-start gap-2.5">
                    {pinNumber !== undefined && (
                      <span
                        className={`mt-0.5 flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1 font-mono text-[10px] font-bold ${
                          isPreviewing ? 'bg-emerald-600 text-white' : PIN_CHIP_CLASS[finding.severity]
                        }`}
                      >
                        {pinNumber}
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-[10.5px]">
                        <CategoryIcon className={`h-3 w-3 shrink-0 ${SEVERITY_TEXT[finding.severity]}`} />
                        <span className="font-medium text-ink-muted">
                          {CATEGORY_LABEL[finding.category]}
                        </span>
                        {finding.componentName && (
                          <>
                            <span aria-hidden="true" className="text-ink-subtle">·</span>
                            <span className="truncate font-mono text-primary">
                              &lt;{finding.componentName} /&gt;
                            </span>
                          </>
                        )}
                      </div>
                      <p className="mt-1 text-[12px] leading-snug font-medium text-ink">
                        {finding.title}
                      </p>
                      <p className={`mt-0.5 text-[11px] leading-relaxed text-ink-muted ${isExpanded ? '' : 'line-clamp-2'}`}>
                        {finding.detail}
                      </p>
                    </div>
                  </div>
                </div>

                {(hasSource || finding.vreId) && (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    {hasSource && finding.sourceLocation && (
                      <button
                        type="button"
                        onClick={() => handleOpenSource(finding)}
                        className="inline-flex max-w-full items-center gap-1 rounded border border-surface-border bg-surface-input/70 px-1.5 py-0.5 font-mono text-[10px] text-ink-muted transition-colors hover:border-indigo-500/40 hover:text-ink"
                        title={`Open ${finding.sourceLocation.fileName}:${finding.sourceLocation.lineNumber}`}
                      >
                        <ExternalLink className="h-2.5 w-2.5 shrink-0 text-indigo-400" />
                        <span className="truncate">
                          {shortSourceFile(finding.sourceLocation.fileName)}:{finding.sourceLocation.lineNumber}
                        </span>
                      </button>
                    )}
                    {!hasSource && finding.vreId && (
                      <button
                        type="button"
                        onClick={() => onLocateElement(finding.vreId!)}
                        className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-input/70 px-1.5 py-0.5 text-[10px] text-ink-muted transition-colors hover:border-indigo-500/40 hover:text-ink"
                      >
                        <Crosshair className="h-2.5 w-2.5 text-indigo-400" />
                        <span>Locate</span>
                      </button>
                    )}
                  </div>
                )}

                {/* Action strip */}
                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  {canPreview && !isDismissed && (
                    <div
                      className="inline-flex items-center overflow-hidden rounded-md border border-surface-border bg-surface-input/70 text-[10.5px]"
                      role="group"
                      aria-label="Compare current and fixed preview"
                    >
                      <button
                        type="button"
                        onClick={() => isPreviewing && onTogglePreview(finding)}
                        aria-pressed={!isPreviewing}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 font-medium transition-colors ${
                          !isPreviewing
                            ? 'bg-surface text-ink shadow-sm'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <EyeOff className="h-2.5 w-2.5" />
                        <span>Current</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => !isPreviewing && onTogglePreview(finding)}
                        aria-pressed={isPreviewing}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 font-medium transition-colors ${
                          isPreviewing
                            ? 'bg-emerald-600 text-white'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Eye className="h-2.5 w-2.5" />
                        <span>Fixed</span>
                      </button>
                    </div>
                  )}

                  {!isDismissed && (
                    <>
                      <button
                        type="button"
                        onClick={() => onApplyToCode(finding)}
                        className="inline-flex items-center gap-1 rounded-full bg-primary-container/50 px-2.5 py-1 text-[10.5px] font-medium text-primary-on-container transition-colors hover:bg-primary-container/80"
                      >
                        <Copy className="h-2.5 w-2.5" />
                        <span>{mcpConnected && hasSource ? 'Apply to Code' : 'Copy Fix'}</span>
                      </button>
                      {onTweakInStudio && finding.vreId && (
                        <button
                          type="button"
                          onClick={() => onTweakInStudio(finding)}
                          title="Open this element in Morph Studio"
                          className="inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-1 text-[10.5px] font-medium text-ink transition-colors hover:bg-surface-sc-highest"
                        >
                          <SlidersHorizontal className="h-2.5 w-2.5 text-primary" />
                          <span>Tweak in Studio</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onSaveToTaste(finding)}
                        title="Promote this rule to your Taste profile & AGENTS.md"
                        className="inline-flex items-center gap-1 rounded-full bg-surface-sc-high px-2.5 py-1 text-[10.5px] font-medium text-ink-muted transition-colors hover:bg-surface-sc-highest hover:text-ink"
                      >
                        <BookmarkPlus className="h-2.5 w-2.5 text-amber-400" />
                        <span>Save Rule</span>
                      </button>
                    </>
                  )}

                  <button
                    type="button"
                    onClick={() => onToggleDismiss(finding)}
                    className="ml-auto inline-flex items-center gap-1 rounded-full px-2 py-1 text-[10.5px] font-medium text-ink-subtle transition-colors hover:bg-surface-sc-high hover:text-ink"
                  >
                    {isDismissed ? (
                      <>
                        <RotateCcw className="h-2.5 w-2.5" />
                        <span>Restore</span>
                      </>
                    ) : (
                      <span>Dismiss</span>
                    )}
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between border-t border-outline-variant/60 bg-surface-sc-low/70 px-4 py-2 text-[10.5px] text-ink-subtle">
        <span className="inline-flex items-center gap-1.5">
          <ShieldCheck className="h-3 w-3 text-primary" />
          <span>Standalone QA · Alt+B</span>
        </span>
        {counts.dismissed > 0 && (
          <button
            type="button"
            onClick={() => setShowDismissed((v) => !v)}
            className="font-medium text-ink-muted hover:text-ink"
          >
            {showDismissed ? 'Hide dismissed' : `Show dismissed (${counts.dismissed})`}
          </button>
        )}
      </div>
    </aside>
  );
};
