import { useCallback, useEffect, useRef, type MutableRefObject } from 'react';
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

export function useSessionRecovery({
  active,
  edits,
  editsRef,
  skipNextSyncRef,
  onSyncOverrideRulesRef,
  setEdits,
  onToast,
}: UseSessionRecoveryOptions) {
  const recoveryStorageKey = getSessionRecoveryStorageKey();
  const hasCheckedRecoveryRef = useRef(false);
  const hasEditedThisSessionRef = useRef(false);

  const clearRecoverySession = useCallback(() => {
    if (!recoveryStorageKey || typeof chrome === 'undefined' || !chrome.storage?.local?.remove) {
      return;
    }
    try {
      void chrome.storage.local.remove(recoveryStorageKey);
    } catch {
      // Ignore storage teardown errors
    }
  }, [recoveryStorageKey]);

  // Track edits and persist latest non-empty EditSession[] per origin for 24h recovery.
  // Clear cached recovery when the user undoes all edits back to 0 in this session.
  useEffect(() => {
    if (!active || !recoveryStorageKey) return;

    if (edits.length > 0) {
      hasEditedThisSessionRef.current = true;
      if (typeof chrome === 'undefined' || !chrome.storage?.local?.set) return;
      const timer = window.setTimeout(() => {
        try {
          void chrome.storage.local.set({
            [recoveryStorageKey]: { savedAt: Date.now(), edits },
          });
        } catch {
          // Ignore storage quota errors
        }
      }, RECOVERY_PERSIST_DEBOUNCE_MS);
      return () => window.clearTimeout(timer);
    }

    if (hasEditedThisSessionRef.current) {
      hasEditedThisSessionRef.current = false;
      clearRecoverySession();
    }
  }, [active, clearRecoverySession, edits, recoveryStorageKey]);

  // Offer one-click recovery toast if Studio opens empty with a stored session from the last 24h
  useEffect(() => {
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
            hasEditedThisSessionRef.current = true;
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
    onSyncOverrideRulesRef,
    onToast,
    recoveryStorageKey,
    setEdits,
    skipNextSyncRef,
  ]);

  return { clearRecoverySession };
}
