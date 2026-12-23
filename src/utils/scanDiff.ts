export interface ScanMetricsSnapshot {
  url: string;
  score: number;
  issuesCount: number;
  contrastPassCount: number;
  overflowCount: number;
  scannedAt: number;
}

export interface ScanDiffChip {
  id: string;
  label: string;
  tone: 'good' | 'bad' | 'neutral';
  title: string;
}

export interface ScanDiffSummary {
  scoreDelta: number;
  issuesDelta: number;
  contrastDelta: number;
  overflowDelta: number;
  chips: ScanDiffChip[];
}

function normalizeUrlForDiff(raw: string): string {
  try {
    const u = new URL(raw);
    const cleanPath = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.origin}${cleanPath}`.toLowerCase();
  } catch {
    return (raw || '').trim().toLowerCase();
  }
}

/**
 * Pure helper computing before-and-after craft deltas between two scans of the same page.
 * Returns null when there is no prior baseline or when the route changed.
 */
export function computeScanDiff(
  prev: ScanMetricsSnapshot | null,
  next: ScanMetricsSnapshot
): ScanDiffSummary | null {
  if (!prev) return null;
  if (normalizeUrlForDiff(prev.url) !== normalizeUrlForDiff(next.url)) {
    return null;
  }

  const scoreDelta = Math.round(next.score - prev.score);
  const issuesDelta = Math.round(next.issuesCount - prev.issuesCount);
  const contrastDelta = Math.round(next.contrastPassCount - prev.contrastPassCount);
  const overflowDelta = Math.round(next.overflowCount - prev.overflowCount);

  const chips: ScanDiffChip[] = [];

  if (scoreDelta !== 0) {
    chips.push({
      id: 'score',
      label: `${scoreDelta > 0 ? '+' : ''}${scoreDelta} health`,
      tone: scoreDelta > 0 ? 'good' : 'bad',
      title: `Health score moved from ${prev.score} to ${next.score}`,
    });
  }

  if (issuesDelta !== 0) {
    const abs = Math.abs(issuesDelta);
    chips.push({
      id: 'issues',
      label: `${issuesDelta > 0 ? '+' : '-'}${abs} issue${abs === 1 ? '' : 's'}`,
      tone: issuesDelta < 0 ? 'good' : 'bad',
      title: `Audit issues changed from ${prev.issuesCount} to ${next.issuesCount}`,
    });
  }

  if (contrastDelta !== 0) {
    chips.push({
      id: 'contrast',
      label: `${contrastDelta > 0 ? '+' : ''}${contrastDelta} AA`,
      tone: contrastDelta > 0 ? 'good' : 'bad',
      title: `Passing contrast pairs changed from ${prev.contrastPassCount} to ${next.contrastPassCount}`,
    });
  }

  if (overflowDelta !== 0) {
    chips.push({
      id: 'overflow',
      label: `${overflowDelta > 0 ? '+' : ''}${overflowDelta} overflow`,
      tone: overflowDelta < 0 ? 'good' : 'bad',
      title: `Horizontal overflow elements changed from ${prev.overflowCount} to ${next.overflowCount}`,
    });
  }

  if (chips.length === 0) {
    chips.push({
      id: 'unchanged',
      label: 'No score change',
      tone: 'neutral',
      title: 'Score, issues, contrast, and overflow match the previous scan',
    });
  }

  return {
    scoreDelta,
    issuesDelta,
    contrastDelta,
    overflowDelta,
    chips: chips.slice(0, 3),
  };
}
