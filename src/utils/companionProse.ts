export type ProseToken =
  | { kind: 'text'; value: string }
  | { kind: 'hex'; value: string }
  | { kind: 'component'; value: string };

export type CodePlanWireframeKind = 'split-hero' | 'logo-strip' | 'bento-grid' | 'section';

const PROSE_TOKEN_RE = /(<[A-Z][A-Za-z0-9_.]*(?:\s*\/)?>|#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b)/g;
const CONTRAST_TRANSITION_RE =
  /(\d{1,2}\.\d)(?::1)?\s*(?:→|->|to)\s*(\d{1,2}\.\d)(?::1)?/i;

/**
 * Splits plain assistant prose into text, inline hex swatch tokens, and JSX component chips.
 * Pure string tokenization — safe to render declaratively in React with zero HTML injection.
 */
export function tokenizeCompanionProse(text: string): ProseToken[] {
  if (!text) return [];
  const tokens: ProseToken[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(PROSE_TOKEN_RE)) {
    const start = match.index ?? 0;
    const raw = match[0];
    if (start > lastIndex) {
      tokens.push({ kind: 'text', value: text.slice(lastIndex, start) });
    }
    if (raw.startsWith('#')) {
      tokens.push({ kind: 'hex', value: raw });
    } else if (raw.startsWith('<')) {
      const normalized = raw.endsWith('/>') ? raw : `${raw.slice(0, -1)} />`;
      tokens.push({ kind: 'component', value: normalized });
    }
    lastIndex = start + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({ kind: 'text', value: text.slice(lastIndex) });
  }

  return tokens;
}

export function formatThoughtDuration(durationMs?: number): string | null {
  if (typeof durationMs !== 'number' || !Number.isFinite(durationMs) || durationMs < 100) {
    return null;
  }
  return `${(durationMs / 1000).toFixed(1)}s`;
}

export function extractContrastTransition(text: string): { from: string; to: string } | null {
  const match = text.match(CONTRAST_TRANSITION_RE);
  if (!match) return null;
  return { from: match[1], to: match[2] };
}

export function classifyCodePlanWireframe(
  title: string,
  sectionLabel = '',
  blueprintId = ''
): CodePlanWireframeKind {
  const hay = `${title} ${sectionLabel} ${blueprintId}`.toLowerCase();
  if (/split|hero|asymmetric|two-col|2-col/.test(hay)) return 'split-hero';
  if (/logo|social|proof|trust|marquee|brand strip/.test(hay)) return 'logo-strip';
  if (/bento|grid|card|feature/.test(hay)) return 'bento-grid';
  return 'section';
}

export function formatSettledReviewSummary(liveCount: number, codeCount: number): string {
  const liveWord = liveCount === 1 ? 'fix' : 'fixes';
  const codeWord = codeCount === 1 ? 'layout update' : 'layout updates';
  return `Staged ${liveCount} live ${liveWord} and ${codeCount} ${codeWord}. Hover any row to preview on canvas.`;
}

export function formatReadyHandoffLabel(count: number): string {
  const word = count === 1 ? 'update' : 'updates';
  return `${count} ${word} ready — ship via Export (⌘E).`;
}
