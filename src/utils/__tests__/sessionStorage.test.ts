import { describe, expect, it } from 'vitest';
import type { EditSession } from '../../types/editor';
import {
  SESSION_MAX_AGE_MS,
  SESSION_MAX_COUNT,
  SESSION_PREFIX,
  createStoredSessionRecord,
  getSessionKeysToPrune,
  readStoredSessionEdits,
} from '../sessionStorage';

const sampleEdit = { vreId: 'vre-1' } as unknown as EditSession;

describe('sessionStorage helpers', () => {
  it('wraps and reads timestamped session envelopes', () => {
    const record = createStoredSessionRecord([sampleEdit], 123456);
    expect(record).toEqual({ savedAt: 123456, edits: [sampleEdit] });
    expect(readStoredSessionEdits(record)).toEqual([sampleEdit]);
  });

  it('maintains backward compatibility when reading legacy raw EditSession[] arrays', () => {
    expect(readStoredSessionEdits([sampleEdit])).toEqual([sampleEdit]);
    expect(readStoredSessionEdits(null)).toEqual([]);
    expect(readStoredSessionEdits({ savedAt: 100 })).toEqual([]);
  });

  it('prunes sessions older than max age and ignores non-session keys', () => {
    const now = 1_000_000_000;
    const storage: Record<string, unknown> = {
      morph_settings_v1: { theme: 'dark' },
      morph_tab_active_42: true,
      [`${SESSION_PREFIX}fresh`]: createStoredSessionRecord([sampleEdit], now - 1000),
      [`${SESSION_PREFIX}expired`]: createStoredSessionRecord(
        [sampleEdit],
        now - SESSION_MAX_AGE_MS - 1
      ),
      [`${SESSION_PREFIX}legacy`]: [sampleEdit],
    };

    const pruned = getSessionKeysToPrune(storage, now);
    expect(pruned).toContain(`${SESSION_PREFIX}expired`);
    expect(pruned).toContain(`${SESSION_PREFIX}legacy`);
    expect(pruned).not.toContain(`${SESSION_PREFIX}fresh`);
    expect(pruned).not.toContain('morph_settings_v1');
    expect(pruned).not.toContain('morph_tab_active_42');
  });

  it('caps fresh sessions to SESSION_MAX_COUNT and keeps the newest entries', () => {
    const now = 1_000_000_000;
    const total = SESSION_MAX_COUNT + 5;
    const storage: Record<string, unknown> = {};

    for (let i = 0; i < total; i++) {
      // i = 0 is oldest, i = total - 1 is newest
      storage[`${SESSION_PREFIX}page_${i}`] = createStoredSessionRecord(
        [sampleEdit],
        now - (total - i) * 1000
      );
    }

    const pruned = getSessionKeysToPrune(storage, now);
    expect(pruned).toHaveLength(5);
    for (let i = 0; i < 5; i++) {
      expect(pruned).toContain(`${SESSION_PREFIX}page_${i}`);
    }
    for (let i = 5; i < total; i++) {
      expect(pruned).not.toContain(`${SESSION_PREFIX}page_${i}`);
    }
  });
});
