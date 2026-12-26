import { useCallback, useRef } from 'react';
import type { VisualScanSnapshot } from '../../types/editor';
import type { DeepScanReport } from '../../utils/deepScan';
import { buildMcpEndpoints, type MorphSettings } from '../../utils/settingsStore';

export interface PostScanResult {
  synced: boolean;
  scoreDelta: number | null;
  statusMsg: string;
}

/**
 * Persists a completed visual scan snapshot to the local Morph MCP server.
 * Skips network calls inside the standalone web sandbox to avoid console noise.
 */
export async function postScanToMcp(
  snap: VisualScanSnapshot,
  deep: DeepScanReport,
  score: number,
  settings: Pick<MorphSettings, 'mcpEnabled' | 'mcpPort' | 'mcpToken'>
): Promise<PostScanResult> {
  if (!settings.mcpEnabled) {
    return { synced: false, scoreDelta: null, statusMsg: `Local scan · Score ${score}/100` };
  }
  if (typeof chrome !== 'undefined' && chrome.runtime?.id === 'morph-web-studio') {
    return { synced: false, scoreDelta: null, statusMsg: `Local scan · Score ${score}/100` };
  }

  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (settings.mcpToken.trim()) headers['X-Morph-Token'] = settings.mcpToken.trim();
    const { scanUrl } = buildMcpEndpoints(settings.mcpPort);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 900);
    const res = await fetch(scanUrl, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        url: snap.url,
        title: snap.title,
        score,
        componentsCount: snap.componentsCount,
        contrastPassCount: snap.contrastPassCount,
        contrastTotalCount: snap.contrastTotalCount,
        overflowCount: snap.overflowCount,
        h1BodyRatio: snap.h1BodyRatio,
        auditIssues: snap.auditIssues,
        deep,
        scannedAt: snap.scannedAt,
      }),
    });
    window.clearTimeout(timer);

    if (res.ok) {
      const data = (await res.json()) as {
        diff?: { scoreDelta?: number } | null;
      };
      const delta = data?.diff?.scoreDelta;
      const scoreDelta = typeof delta === 'number' ? delta : null;
      const statusMsg =
        scoreDelta !== null && scoreDelta !== 0
          ? `Saved to MCP · Score ${score}/100 (${scoreDelta > 0 ? '+' : ''}${scoreDelta})`
          : `Saved to MCP · Score ${score}/100`;
      return { synced: true, scoreDelta, statusMsg };
    }
    return {
      synced: false,
      scoreDelta: null,
      statusMsg: `Local scan · Score ${score}/100 (MCP ${res.status})`,
    };
  } catch {
    return {
      synced: false,
      scoreDelta: null,
      statusMsg: `Local scan · Score ${score}/100 (MCP offline)`,
    };
  }
}

export function clearTimerIds(ids: number[]): void {
  for (const id of ids) {
    window.clearTimeout(id);
    window.clearInterval(id);
  }
}

/**
 * Manages scan milestone timer cleanup and MCP backend sync state updates.
 */
export function useVisualScanSync(opts: {
  getSettings: () => Pick<MorphSettings, 'mcpEnabled' | 'mcpPort' | 'mcpToken'>;
  onSetDeepScanReport: (deep: DeepScanReport) => void;
  onSetScanScore: (score: number) => void;
  onSetScanSynced: (synced: boolean) => void;
  onSetScanScoreDelta: (delta: number | null) => void;
}) {
  const scanTimersRef = useRef<number[]>([]);
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const clearScanTimers = useCallback(() => {
    clearTimerIds(scanTimersRef.current);
    scanTimersRef.current = [];
  }, []);

  const syncScanToBackend = useCallback(
    async (snap: VisualScanSnapshot, deep: DeepScanReport, score: number): Promise<string> => {
      optsRef.current.onSetDeepScanReport(deep);
      optsRef.current.onSetScanScore(score);
      optsRef.current.onSetScanSynced(false);
      optsRef.current.onSetScanScoreDelta(null);

      const result = await postScanToMcp(snap, deep, score, optsRef.current.getSettings());
      optsRef.current.onSetScanSynced(result.synced);
      if (result.scoreDelta !== null) {
        optsRef.current.onSetScanScoreDelta(result.scoreDelta);
      }
      return result.statusMsg;
    },
    []
  );

  return { scanTimersRef, clearScanTimers, syncScanToBackend };
}
