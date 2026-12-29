import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AcceptedCodePlan, EditSession, ToastInput } from '../../types/editor';
import { runUniversalVisualScan } from '../../core/dom/domScanner';
import { runPolishAudit } from '../../core/audit/polishAudit';
import { useSession } from '../../state/SessionStore';
import {
  buildMcpEndpoints,
  loadMorphSettings,
  subscribeMorphSettings,
} from '../../utils/settingsStore';

interface UseExportQueueOptions {
  active?: boolean;
  edits: EditSession[];
  verifyStorageKey: string;
  onToast: (payload: ToastInput) => void;
}

/**
 * Unified Export Queue, ambient MCP health & post-HMR verification controller.
 * Backed by `SessionStore` so `StitchToolRail`, `ApprovalDeck`, `InspectorDock`,
 * and `ExportModal` all consume the same queue count and lifecycle statuses.
 */
export function useExportQueue({
  active = true,
  edits,
  verifyStorageKey,
  onToast,
}: UseExportQueueOptions) {
  const {
    state: sessionState,
    setEdits: syncSessionEdits,
    acceptCodePlan,
    removeCodePlan,
    markAllHmrStatus,
  } = useSession();
  const [exportPulse, setExportPulse] = useState(false);
  const [mcpConnected, setMcpConnected] = useState(false);
  const exportPulseTimerRef = useRef<number | null>(null);

  const acceptedCodePlans = sessionState.acceptedCodePlans;

  // Keep SessionStore edits synchronized with Studio edit history
  useEffect(() => {
    syncSessionEdits(edits);
  }, [edits, syncSessionEdits]);

  // Quiet ambient MCP bridge health check (never spams errors or toasts when offline)
  useEffect(() => {
    if (!active) {
      setMcpConnected(false);
      return;
    }
    let disposed = false;
    let pollTimer: number | null = null;

    const probe = (port: number) => {
      try {
        if (
          typeof chrome === 'undefined' ||
          !chrome.runtime?.id ||
          chrome.runtime.id === 'morph-web-studio'
        ) {
          return;
        }
        const endpoint = buildMcpEndpoints(port).healthUrl;
        chrome.runtime.sendMessage(
          { type: 'CHECK_MCP_HEALTH', endpoint },
          (res?: { ok?: boolean }) => {
            if (disposed || chrome.runtime?.lastError) return;
            setMcpConnected(Boolean(res?.ok));
          }
        );
      } catch {
        // Silently ignore when extension context is unavailable
      }
    };

    const startForSettings = (enabled: boolean, port: number) => {
      if (pollTimer !== null) {
        window.clearInterval(pollTimer);
        pollTimer = null;
      }
      if (!enabled) {
        setMcpConnected(false);
        return;
      }
      probe(port);
      pollTimer = window.setInterval(() => probe(port), 12000);
    };

    void loadMorphSettings()
      .then((s) => {
        if (disposed) return;
        startForSettings(s.mcpEnabled, s.mcpPort);
      })
      .catch(() => {
        // ignore storage errors
      });

    const unsub = subscribeMorphSettings((next) => {
      if (disposed) return;
      startForSettings(next.mcpEnabled, next.mcpPort);
    });

    const onConnectedEvent = () => {
      if (!disposed) setMcpConnected(true);
    };
    window.addEventListener('morph-mcp-connected', onConnectedEvent);

    return () => {
      disposed = true;
      if (pollTimer !== null) window.clearInterval(pollTimer);
      unsub();
      window.removeEventListener('morph-mcp-connected', onConnectedEvent);
    };
  }, [active]);

  useEffect(() => {
    return () => {
      if (exportPulseTimerRef.current !== null) {
        window.clearTimeout(exportPulseTimerRef.current);
      }
    };
  }, []);

  const handleAcceptCodePlan = useCallback(
    (plan: AcceptedCodePlan) => {
      if (acceptedCodePlans.some((p) => p.id === plan.id)) return;
      const wasEmpty = acceptedCodePlans.length === 0;
      acceptCodePlan(plan);
      if (wasEmpty) {
        setExportPulse(true);
        if (exportPulseTimerRef.current !== null) {
          window.clearTimeout(exportPulseTimerRef.current);
        }
        exportPulseTimerRef.current = window.setTimeout(() => {
          exportPulseTimerRef.current = null;
          setExportPulse(false);
        }, 600);
      }
    },
    [acceptCodePlan, acceptedCodePlans]
  );

  const handleRemoveCodePlan = useCallback(
    (id: string) => {
      removeCodePlan(id);
    },
    [removeCodePlan]
  );

  const acceptedCodePlanIds = useMemo(
    () => new Set(acceptedCodePlans.map((p) => p.id)),
    [acceptedCodePlans]
  );

  const collectQueuedItemIds = useCallback(() => {
    const ids: string[] = [];
    for (const ed of edits) {
      if (ed.enabled) ids.push(ed.id);
      for (const c of ed.comments ?? []) {
        ids.push(c.id);
      }
    }
    for (const plan of acceptedCodePlans) {
      ids.push(plan.id);
    }
    return ids;
  }, [acceptedCodePlans, edits]);

  const exportQueueCount = useMemo(
    () =>
      edits.filter((e) => e.enabled).length +
      edits.reduce((acc, ed) => acc + (ed.comments?.length ?? 0), 0) +
      acceptedCodePlans.length,
    [acceptedCodePlans.length, edits]
  );

  const handleExportComplete = useCallback(
    (count: number) => {
      if (count <= 0) return;
      const ids = collectQueuedItemIds();
      if (ids.length > 0) markAllHmrStatus(ids, 'sent');
      try {
        window.sessionStorage.setItem(
          verifyStorageKey,
          JSON.stringify({
            count,
            exportedAt: Date.now(),
            url: window.location.pathname,
          })
        );
      } catch {
        // ignore storage errors
      }
    },
    [collectQueuedItemIds, markAllHmrStatus, verifyStorageKey]
  );

  const runPostHmrVerification = useCallback(
    (expectedCount: number) => {
      try {
        window.sessionStorage.removeItem(verifyStorageKey);
      } catch {
        // ignore storage errors
      }
      const ids = collectQueuedItemIds();
      if (ids.length > 0) markAllHmrStatus(ids, 'verified');

      const scan = runUniversalVisualScan({
        getOrAssignVreId: (el) => el.getAttribute('data-vre-id') || '',
      });
      const polishFindings = runPolishAudit(document);
      const remainingAudit = scan.auditIssues.length;
      const livePolishCount = polishFindings.filter((f) => f.track === 'live').length;
      const passAll = remainingAudit === 0 && livePolishCount === 0;
      if (passAll) {
        onToast({
          message: `Verified ${expectedCount} accepted item${expectedCount === 1 ? '' : 's'} — 0 audit errors & ${polishFindings.length} minor polish note${polishFindings.length === 1 ? '' : 's'}.`,
          tone: 'success',
        });
      } else {
        onToast({
          message: `Re-check complete: ${remainingAudit} audit issue${remainingAudit === 1 ? '' : 's'} · ${polishFindings.length} polish note${polishFindings.length === 1 ? '' : 's'} remain.`,
          tone: 'warning',
        });
      }
    },
    [collectQueuedItemIds, markAllHmrStatus, onToast, verifyStorageKey]
  );

  useEffect(() => {
    const promptIfPending = () => {
      try {
        const raw = window.sessionStorage.getItem(verifyStorageKey);
        if (!raw) return;
        const parsed = JSON.parse(raw) as { count?: number; exportedAt?: number };
        const count = typeof parsed?.count === 'number' ? parsed.count : 0;
        if (count <= 0) return;
        onToast({
          message: `Code updated — re-check ${count} accepted item${count === 1 ? '' : 's'}?`,
          tone: 'info',
          actionLabel: 'Re-check',
          onAction: () => runPostHmrVerification(count),
        });
      } catch {
        // ignore malformed storage
      }
    };

    const timer = window.setTimeout(promptIfPending, 450);
    const onMessage = (ev: MessageEvent) => {
      if (ev.data && typeof ev.data === 'object' && ev.data.type === 'vite:afterUpdate') {
        promptIfPending();
      }
    };
    window.addEventListener('message', onMessage);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    };
  }, [onToast, runPostHmrVerification, verifyStorageKey]);

  return {
    acceptedCodePlans,
    acceptedCodePlanIds,
    hmrStatuses: sessionState.hmrStatuses,
    exportQueueCount,
    exportPulse,
    mcpConnected,
    setMcpConnected,
    handleAcceptCodePlan,
    handleRemoveCodePlan,
    handleExportComplete,
    runPostHmrVerification,
  };
}
