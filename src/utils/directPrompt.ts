import type { QuickElementKind } from './quickStyle';

export type DirectPromptPhase = 'idle' | 'thinking' | 'applied' | 'error';

export interface DirectPromptState {
  phase: DirectPromptPhase;
  appliedCount: number;
  errorMessage: string | null;
}

export interface DirectPromptChip {
  label: string;
  prompt: string;
}

export interface CachedDraftEntry {
  text: string;
  expiresAt: number;
}

export const DIRECT_PROMPT_DRAFT_TTL_MS = 60_000;
export const DIRECT_PROMPT_HISTORY_LIMIT = 5;

const BUTTON_CHIPS: readonly DirectPromptChip[] = [
  { label: 'Higher contrast', prompt: 'Increase contrast and legibility' },
  { label: 'Pill shape', prompt: 'Make this a crisp pill shape' },
  { label: 'Hover lift', prompt: 'Add a subtle hover lift and shadow' },
];

const TEXT_CHIPS: readonly DirectPromptChip[] = [
  { label: 'Tighter hierarchy', prompt: 'Tighten typography hierarchy and tracking' },
  { label: 'Fix contrast', prompt: 'Fix text color contrast to pass WCAG AA' },
  { label: 'Shorten copy', prompt: 'Tighten spacing and balance line measure' },
];

const IMAGE_CHIPS: readonly DirectPromptChip[] = [
  { label: 'Rounded frame', prompt: 'Add rounded corners and clean clipping' },
  { label: 'Subtle shadow', prompt: 'Add a subtle elevation shadow' },
  { label: 'Cover fit', prompt: 'Apply crisp cover object fit and aspect balance' },
];

const DEFAULT_CHIPS: readonly DirectPromptChip[] = [
  { label: 'Fix spacing', prompt: 'Fix padding and inner spacing balance' },
  { label: 'Subtle border', prompt: 'Add a subtle hairline border' },
  { label: 'Clean layout', prompt: 'Align children cleanly with balanced gap' },
];

/**
 * Returns 3 element-aware 1-tap quick chips for the inline Point & Direct pill.
 */
export function getDirectPromptChips(kind: QuickElementKind): DirectPromptChip[] {
  if (kind === 'button') return [...BUTTON_CHIPS];
  if (kind === 'text') return [...TEXT_CHIPS];
  if (kind === 'image') return [...IMAGE_CHIPS];
  return [...DEFAULT_CHIPS];
}

/**
 * Prepends a submitted prompt to session history, deduplicating prior identical entries
 * and capping the history length at `maxItems` (default 5).
 */
export function pushPromptHistory(
  history: readonly string[],
  prompt: string,
  maxItems = DIRECT_PROMPT_HISTORY_LIMIT
): string[] {
  const trimmed = prompt.trim();
  if (!trimmed || maxItems <= 0) return [...history];
  const deduped = history.filter((item) => item !== trimmed);
  return [trimmed, ...deduped].slice(0, maxItems);
}

/**
 * Saves an unsent inline prompt draft for `vreId` with a TTL (default 60s).
 * Empty drafts remove any cached entry for `vreId`.
 */
export function setCachedDraft(
  cache: Map<string, CachedDraftEntry>,
  vreId: string,
  text: string,
  now = Date.now(),
  ttlMs = DIRECT_PROMPT_DRAFT_TTL_MS
): void {
  if (!vreId) return;
  if (!text.trim()) {
    cache.delete(vreId);
    return;
  }
  cache.set(vreId, { text, expiresAt: now + ttlMs });
}

/**
 * Reads an unexpired cached draft for `vreId`, pruning stale entries automatically.
 */
export function getCachedDraft(
  cache: Map<string, CachedDraftEntry>,
  vreId: string,
  now = Date.now()
): string {
  const entry = cache.get(vreId);
  if (!entry) return '';
  if (entry.expiresAt <= now) {
    cache.delete(vreId);
    return '';
  }
  return entry.text;
}

/**
 * Formats the compact Cobalt scope badge shown in the inline AI pill header when
 * multiple elements are selected or all-instance edit scope is active.
 */
export function formatDirectPromptScopeBadge(
  multiSelectedCount: number,
  editScope: 'instance' | 'all-instances',
  instanceCount = 0
): string | null {
  if (multiSelectedCount >= 2) return `${multiSelectedCount} selected`;
  if (editScope === 'all-instances') {
    return instanceCount >= 2 ? `All ${instanceCount}` : 'All instances';
  }
  return null;
}
