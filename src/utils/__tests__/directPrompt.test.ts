import { describe, expect, it } from 'vitest';
import {
  DIRECT_PROMPT_DRAFT_TTL_MS,
  DIRECT_PROMPT_HISTORY_LIMIT,
  formatDirectPromptScopeBadge,
  getCachedDraft,
  getDirectPromptChips,
  pushPromptHistory,
  setCachedDraft,
  type CachedDraftEntry,
} from '../directPrompt';

describe('directPrompt helpers', () => {
  it('returns 3 element-aware quick chips for each element kind', () => {
    expect(getDirectPromptChips('button').map((c) => c.label)).toEqual([
      'Higher contrast',
      'Pill shape',
      'Hover lift',
    ]);
    expect(getDirectPromptChips('text').map((c) => c.label)).toEqual([
      'Tighter hierarchy',
      'Fix contrast',
      'Shorten copy',
    ]);
    expect(getDirectPromptChips('image').map((c) => c.label)).toEqual([
      'Rounded frame',
      'Subtle shadow',
      'Cover fit',
    ]);
    expect(getDirectPromptChips('container').map((c) => c.label)).toEqual([
      'Fix spacing',
      'Subtle border',
      'Clean layout',
    ]);
    expect(getDirectPromptChips('element').map((c) => c.label)).toEqual([
      'Fix spacing',
      'Subtle border',
      'Clean layout',
    ]);
  });

  it('maintains deduplicated MRU prompt history capped at 5 entries', () => {
    let history: string[] = [];
    history = pushPromptHistory(history, '  First  ');
    history = pushPromptHistory(history, 'Second');
    history = pushPromptHistory(history, 'Third');
    history = pushPromptHistory(history, 'Fourth');
    history = pushPromptHistory(history, 'Fifth');
    history = pushPromptHistory(history, 'Sixth');
    expect(history).toHaveLength(DIRECT_PROMPT_HISTORY_LIMIT);
    expect(history).toEqual(['Sixth', 'Fifth', 'Fourth', 'Third', 'Second']);

    // Deduplicating an older entry moves it back to index 0
    history = pushPromptHistory(history, 'Third');
    expect(history).toEqual(['Third', 'Sixth', 'Fifth', 'Fourth', 'Second']);

    // Empty input is ignored
    expect(pushPromptHistory(history, '   ')).toEqual(history);
  });

  it('caches unsent drafts per vreId and expires them after 60s', () => {
    const cache = new Map<string, CachedDraftEntry>();
    setCachedDraft(cache, 'vre-1', 'Make it bolder', 1000);
    expect(getCachedDraft(cache, 'vre-1', 1000 + DIRECT_PROMPT_DRAFT_TTL_MS - 1)).toBe(
      'Make it bolder'
    );
    expect(getCachedDraft(cache, 'vre-1', 1000 + DIRECT_PROMPT_DRAFT_TTL_MS)).toBe('');
    expect(cache.has('vre-1')).toBe(false);

    // Clearing with whitespace deletes the entry
    setCachedDraft(cache, 'vre-2', 'Add shadow', 2000);
    setCachedDraft(cache, 'vre-2', '   ', 2001);
    expect(getCachedDraft(cache, 'vre-2', 2002)).toBe('');
  });

  it('formats scope badge for multi-select and all-instance edit modes', () => {
    expect(formatDirectPromptScopeBadge(1, 'instance', 0)).toBeNull();
    expect(formatDirectPromptScopeBadge(3, 'instance', 1)).toBe('3 selected');
    expect(formatDirectPromptScopeBadge(4, 'all-instances', 8)).toBe('4 selected');
    expect(formatDirectPromptScopeBadge(1, 'all-instances', 6)).toBe('All 6');
    expect(formatDirectPromptScopeBadge(1, 'all-instances', 1)).toBe('All instances');
  });
});
