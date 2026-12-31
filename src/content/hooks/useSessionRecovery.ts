import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { EditSession, ToastInput } from '../../types/editor';
import { safeQuerySelector, safeQueryVreElement } from '../../core/dom/domHelpers';
import { buildOverrideRulesFromSessions, type LiveOverrideRule } from '../../core/export/studioBridge';

const RECOVERY_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const RECOVERY_PERSIST_DEBOUNCE_MS = 350;

export interface RebindSessionResult {
  rebound: EditSession[];
  skipped: number;
}

/**
 * Re-binds persisted EditSession entries to live DOM nodes on the current page.
 * Tries `data-vre-id` first, then falls back to `target.fallback_selector` (stamping
 * `data-vre-id` when matched). Skips stale entries that no longer exist in the DOM.
 */
export function rebindSessionsToLiveDom(sessions: EditSession[]): RebindSessionResult {
  const rebound: EditSession[] = [];
  let skipped = 0;

  for (const session of sessions) {
    let el = safeQueryVreElement(session.vreId);
    if (!el && session.target?.fallback_selector) {
      el = safeQuerySelector(session.target.fallback_selector);
      if (el) {
        try {
          el.setAttribute('data-vre-id', session.vreId);
        } catch {
          // Ignore readonly/detached element attribute errors
        }
      }
    }
    if (el) {
      rebound.push(session);
    } else {
      skipped += 1;
    }
  }

  return { rebound, skipped };
}

interface UseSessionRecoveryOptions {
  active: boolean;
  edits: EditSession[];
  editsRef: MutableRefObject<EditSession[]>;
  skipNextSyncRef: MutableRefObject<boolean>;
  onSyncOverrideRulesRef: MutableRefObject<
    (rules: LiveOverrideRule[], meta?: { transient?: boolean }) => void
  >;
  setEdits: (next: EditSession[]) => void;
  onToast: (input: ToastInput) => void;
}

export function getSessionRecoveryStorageKey(
  loc?: Pick<Location, 'origin' | 'pathname' | 'hash'>
): string {
  const target = loc ?? (typeof window !== 'undefined' ? window.location : undefined);
  if (!target?.origin) return '';
  const hash = target.hash || '';
  const hashRoute = hash.startsWith('#/') || hash.startsWith('#!') ? hash : '';
  return `morph_session_recovery_v1:${target.origin}${target.pathname || '/'}${hashRoute}`;
}

export function shouldPersistRecoveryEdits(params: {
  active: boolean;
  routeKey: string;
  liveRouteKey: string;
  editsRouteKey: string;
  editsCount: number;
}): boolean {
  if (!params.active || !params.routeKey) return false;
  if (params.editsCount <= 0) return false;
  if (params.routeKey !== params.liveRouteKey) return false;
  return params.editsRouteKey === params.routeKey;
}

export function useSessionRecovery({
  active,
  edits,
  editsRef,
  skipNextSyncRef,
  onSyncOverrideRulesRef,
  setEdits,
  onToast,
}: UseSessionRecoveryOptions) {
  const [routeKey, setRouteKey] = useState<string>(() => getSessionRecoveryStorageKey());
  const liveRouteKey = getSessionRecoveryStorageKey();
  const effectiveRouteKey = liveRouteKey || routeKey;

  const hasCheckedRecoveryRef = useRef(false);
  const hasEditedRouteKeyRef = useRef<string | null>(null);
  const pendingTimerRef = useRef<number | null>(null);
  const lastEditsRef = useRef<EditSession[]>(edits);
  const editsRouteKeyRef = useRef<string>(effectiveRouteKey);
  const prevRouteKeyRef = useRef<string>(effectiveRouteKey);

  const cancelPendingSave = useCallback(() => {
    if (pendingTimerRef.current !== null) {
      window.clearTimeout(pendingTimerRef.current);
      pendingTimerRef.current = null;
    }
  }, []);

  // Cancel pending debounced writes immediately when hash/history route changes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleRouteChange = () => {
      cancelPendingSave();
      const nextKey = getSessionRecoveryStorageKey();
      setRouteKey((prev) => (prev === nextKey ? prev : nextKey));
    };
    window.addEventListener('hashchange', handleRouteChange);
    window.addEventListener('popstate', handleRouteChange);
    return () => {
      window.removeEventListener('hashchange', handleRouteChange);
      window.removeEventListener('popstate', handleRouteChange);
    };
  }, [cancelPendingSave]);

  const clearRecoverySession = useCallback(() => {
    const targetKey = getSessionRecoveryStorageKey() || routeKey;
    if (!targetKey || typeof chrome === 'undefined' || !chrome.storage?.local?.remove) {
      return;
    }
    try {
      void chrome.storage.local.remove(targetKey);
    } catch {
      // Ignore storage teardown errors
    }
  }, [routeKey]);

  // Keep routeKey synchronized if location changed via pushState/replaceState before re-render
  useEffect(() => {
    if (liveRouteKey && liveRouteKey !== routeKey) {
      cancelPendingSave();
      setRouteKey(liveRouteKey);
    }
  }, [cancelPendingSave, liveRouteKey, routeKey]);

  // Track edits and persist latest non-empty EditSession[] per route for 24h recovery.
  // Never write previous-route edits under a newly entered hash/history route key.
  useEffect(() => {
    const currentKey = getSessionRecoveryStorageKey();
    const routeChanged = prevRouteKeyRef.current !== currentKey;
    if (routeChanged) {
      cancelPendingSave();
      prevRouteKeyRef.current = currentKey;
      hasEditedRouteKeyRef.current = null;
    }

    const editsChanged = edits !== lastEditsRef.current;
    if (editsChanged) {
      lastEditsRef.current = edits;
      editsRouteKeyRef.current = currentKey;
    }

    if (!active || !currentKey) {
      cancelPendingSave();
      return;
    }

    if (edits.length > 0) {
      if (
        !shouldPersistRecoveryEdits({
          active,
          routeKey: effectiveRouteKey,
          liveRouteKey: currentKey,
          editsRouteKey: editsRouteKeyRef.current,
          editsCount: edits.length,
        })
      ) {
        cancelPendingSave();
        return;
      }

      hasEditedRouteKeyRef.current = currentKey;
      if (typeof chrome === 'undefined' || !chrome.storage?.local?.set) return;

      cancelPendingSave();
      const targetKey = currentKey;
      const snapshotEdits = edits;
      pendingTimerRef.current = window.setTimeout(() => {
        pendingTimerRef.current = null;
        if (
          !shouldPersistRecoveryEdits({
            active,
            routeKey: targetKey,
            liveRouteKey: getSessionRecoveryStorageKey(),
            editsRouteKey: editsRouteKeyRef.current,
            editsCount: snapshotEdits.length,
          })
        ) {
          return;
        }
        try {
          void chrome.storage.local.set({
            [targetKey]: { savedAt: Date.now(), edits: snapshotEdits },
          });
        } catch {
          // Ignore storage quota errors
        }
      }, RECOVERY_PERSIST_DEBOUNCE_MS);
      return cancelPendingSave;
    }

    cancelPendingSave();
    if (hasEditedRouteKeyRef.current === currentKey) {
      hasEditedRouteKeyRef.current = null;
      clearRecoverySession();
    }
  }, [active, cancelPendingSave, clearRecoverySession, edits, effectiveRouteKey]);

  // Offer one-click recovery toast if Studio opens empty with a stored session from the last 24h
  useEffect(() => {
    const recoveryStorageKey = effectiveRouteKey;
    if (!active || hasCheckedRecoveryRef.current || !recoveryStorageKey) return;
    hasCheckedRecoveryRef.current = true;
    if (editsRef.current.length > 0) return;
    if (typeof chrome === 'undefined' || !chrome.storage?.local?.get) return;

    try {
      chrome.storage.local.get(recoveryStorageKey, (data) => {
        const entry = data?.[recoveryStorageKey] as
          | { savedAt?: number; edits?: EditSession[] }
          | undefined;
        if (!entry || !Array.isArray(entry.edits) || entry.edits.length === 0) return;
        if (
          typeof entry.savedAt !== 'number' ||
          Date.now() - entry.savedAt > RECOVERY_MAX_AGE_MS
        ) {
          clearRecoverySession();
          return;
        }
        if (editsRef.current.length > 0) return;

        const storedEdits = entry.edits;
        onToast({
          message: `Restore ${storedEdits.length} edit${storedEdits.length === 1 ? '' : 's'} from earlier on this page?`,
          tone: 'info',
          actionLabel: 'Restore',
          onAction: () => {
            const { rebound } = rebindSessionsToLiveDom(storedEdits);
            if (rebound.length === 0) {
              clearRecoverySession();
              onToast({
                message: 'No matching elements found on this page',
                tone: 'warning',
              });
              return;
            }
            const currentKey = getSessionRecoveryStorageKey() || recoveryStorageKey;
            editsRouteKeyRef.current = currentKey;
            hasEditedRouteKeyRef.current = currentKey;
            skipNextSyncRef.current = false;
            setEdits(rebound);
            onSyncOverrideRulesRef.current(buildOverrideRulesFromSessions(rebound));
            onToast(`Restored ${rebound.length} edit${rebound.length === 1 ? '' : 's'}`);
          },
        });
      });
    } catch {
      // Ignore storage access errors
    }
  }, [
    active,
    clearRecoverySession,
    editsRef,
    effectiveRouteKey,
    onSyncOverrideRulesRef,
    onToast,
    setEdits,
    skipNextSyncRef,
  ]);

  return { clearRecoverySession };
}
