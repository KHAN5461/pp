import { classifyMorphError, isExtensionContextValid, type MorphError } from './morphErrors';

export type SafeStorageResult<T = void> =
  | { ok: true; value: T; prunedKeys?: number }
  | { ok: false; error: MorphError; prunedKeys?: number };

const MORPH_SESSION_PREFIXES = [
  'morph_session_',
  'morph_route_',
  'morph_scan_',
  'morph_verify_',
  'vre_session_',
];

function isMorphPrunableKey(key: string): boolean {
  return MORPH_SESSION_PREFIXES.some((prefix) => key.startsWith(prefix));
}

function readTimestampHint(raw: string | null | undefined): number {
  if (!raw) return 0;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const candidate = parsed.updatedAt ?? parsed.savedAt ?? parsed.timestamp ?? parsed.ts;
    return typeof candidate === 'number' && Number.isFinite(candidate) ? candidate : 0;
  } catch {
    return 0;
  }
}

/**
 * Prunes the oldest Morph session/route cache entries from a Web Storage-like store.
 * Returns the number of removed keys.
 */
export function pruneLocalStorageLru(
  storage: Pick<Storage, 'length' | 'key' | 'getItem' | 'removeItem'>,
  excludeKey: string,
  maxRemove = 8
): number {
  const candidates: Array<{ key: string; ts: number }> = [];
  for (let i = 0; i < storage.length; i += 1) {
    const key = storage.key(i);
    if (!key || key === excludeKey || !isMorphPrunableKey(key)) continue;
    let ts = 0;
    try {
      ts = readTimestampHint(storage.getItem(key));
    } catch {
      ts = 0;
    }
    candidates.push({ key, ts });
  }
  candidates.sort((a, b) => a.ts - b.ts);
  let removed = 0;
  for (const entry of candidates.slice(0, maxRemove)) {
    try {
      storage.removeItem(entry.key);
      removed += 1;
    } catch {
      break;
    }
  }
  return removed;
}

/**
 * Safely writes to `localStorage` with automatic LRU pruning of oldest Morph
 * session/route keys and one retry on `QuotaExceededError`.
 */
export function safeLocalStorageSet(
  key: string,
  value: string,
  storageOverride?: Pick<Storage, 'length' | 'key' | 'getItem' | 'setItem' | 'removeItem'>
): SafeStorageResult<void> {
  const storage =
    storageOverride ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!storage) {
    return {
      ok: false,
      error: {
        code: 'STORAGE_QUOTA_EXCEEDED',
        userMessage: 'Local storage is unavailable in this environment.',
      },
    };
  }
  try {
    storage.setItem(key, value);
    return { ok: true, value: undefined };
  } catch (err) {
    const classified = classifyMorphError(err);
    if (classified.code !== 'STORAGE_QUOTA_EXCEEDED') {
      return { ok: false, error: classified };
    }
    const prunedKeys = pruneLocalStorageLru(storage, key);
    try {
      storage.setItem(key, value);
      return { ok: true, value: undefined, prunedKeys };
    } catch (retryErr) {
      return {
        ok: false,
        prunedKeys,
        error: {
          ...classifyMorphError(retryErr),
          code: 'STORAGE_QUOTA_EXCEEDED',
          userMessage: 'Browser storage is full even after pruning old Morph sessions.',
          recoveryLabel: 'Export & Clear',
        },
      };
    }
  }
}

export function safeLocalStorageGet(
  key: string,
  storageOverride?: Pick<Storage, 'getItem'>
): string | null {
  try {
    const storage =
      storageOverride ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
    return storage ? storage.getItem(key) : null;
  } catch {
    return null;
  }
}

/**
 * Safely writes to `chrome.storage.local` with extension-context checking,
 * LRU pruning of old Morph session/route keys on quota failure, and one retry.
 */
export async function safeChromeStorageSet(
  items: Record<string, unknown>
): Promise<SafeStorageResult<void>> {
  if (!isExtensionContextValid() || !chrome.storage?.local) {
    return {
      ok: false,
      error: {
        code: 'EXT_CONTEXT_INVALIDATED',
        userMessage: 'Morph was updated — reload this tab to reconnect.',
        recoveryLabel: 'Reload tab',
      },
    };
  }
  try {
    await chrome.storage.local.set(items);
    return { ok: true, value: undefined };
  } catch (err) {
    const classified = classifyMorphError(err);
    if (classified.code !== 'STORAGE_QUOTA_EXCEEDED') {
      return { ok: false, error: classified };
    }
    const excludeKeys = new Set(Object.keys(items));
    let prunedKeys = 0;
    try {
      const all = await chrome.storage.local.get(null);
      const candidates: Array<{ key: string; ts: number }> = [];
      for (const [k, v] of Object.entries(all)) {
        if (excludeKeys.has(k) || !isMorphPrunableKey(k)) continue;
        const ts =
          v && typeof v === 'object'
            ? Number((v as Record<string, unknown>).updatedAt ?? (v as Record<string, unknown>).savedAt ?? 0) || 0
            : 0;
        candidates.push({ key: k, ts });
      }
      candidates.sort((a, b) => a.ts - b.ts);
      const toRemove = candidates.slice(0, 8).map((c) => c.key);
      if (toRemove.length > 0) {
        await chrome.storage.local.remove(toRemove);
        prunedKeys = toRemove.length;
      }
    } catch {
      return { ok: false, error: classified };
    }
    try {
      await chrome.storage.local.set(items);
      return { ok: true, value: undefined, prunedKeys };
    } catch (retryErr) {
      return {
        ok: false,
        prunedKeys,
        error: {
          ...classifyMorphError(retryErr),
          code: 'STORAGE_QUOTA_EXCEEDED',
          userMessage: 'Extension storage is full even after pruning old Morph sessions.',
          recoveryLabel: 'Export & Clear',
        },
      };
    }
  }
}
