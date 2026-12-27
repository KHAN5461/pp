import type { EditSession } from '../types/editor';

export const SESSION_PREFIX = 'morph_session_';
export const SESSION_MAX_COUNT = 20;
export const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

export interface StoredSessionRecord {
  savedAt: number;
  edits: EditSession[];
}

export function createStoredSessionRecord(
  edits: EditSession[],
  savedAt: number = Date.now()
): StoredSessionRecord {
  return { savedAt, edits };
}

/**
 * Reads edits from either the timestamped `{ savedAt, edits }` envelope
 * or a legacy raw `EditSession[]` array stored by older versions.
 */
export function readStoredSessionEdits(raw: unknown): EditSession[] {
  if (Array.isArray(raw)) {
    return raw as EditSession[];
  }
  if (raw && typeof raw === 'object' && Array.isArray((raw as StoredSessionRecord).edits)) {
    return (raw as StoredSessionRecord).edits;
  }
  return [];
}

/**
 * Computes which `morph_session_*` storage keys should be removed to enforce
 * max age (7 days by default) and max count (20 newest sessions by default).
 * Legacy raw array entries without a timestamp are treated as expired (`savedAt: 0`)
 * so they are pruned cleanly when over limit or aged out.
 */
export function getSessionKeysToPrune(
  allStorage: Record<string, unknown>,
  now: number = Date.now(),
  maxCount: number = SESSION_MAX_COUNT,
  maxAgeMs: number = SESSION_MAX_AGE_MS
): string[] {
  const toPrune = new Set<string>();
  const fresh: Array<{ key: string; savedAt: number }> = [];

  for (const [key, value] of Object.entries(allStorage)) {
    if (!key.startsWith(SESSION_PREFIX)) continue;

    let savedAt = 0;
    if (
      value &&
      typeof value === 'object' &&
      !Array.isArray(value) &&
      typeof (value as StoredSessionRecord).savedAt === 'number' &&
      Number.isFinite((value as StoredSessionRecord).savedAt)
    ) {
      savedAt = (value as StoredSessionRecord).savedAt;
    }

    if (now - savedAt > maxAgeMs) {
      toPrune.add(key);
    } else {
      fresh.push({ key, savedAt });
    }
  }

  fresh.sort((a, b) => b.savedAt - a.savedAt);
  for (let i = Math.max(0, maxCount); i < fresh.length; i++) {
    toPrune.add(fresh[i].key);
  }

  return Array.from(toPrune);
}
