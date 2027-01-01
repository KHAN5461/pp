import { useCallback, useState } from 'react';
import type { AcceptedCodePlan, EditSession, ToastInput } from '../../types/editor';
import { classifySessionChanges } from '../../core/export/patchClassifier';
import { buildHybridRemainderPrompt } from '../../core/export/promptBuilder';
import { formatIdeLabel, type IdeProtocol } from '../../utils/ideLinks';

export interface UseIdeBridgeActionsOptions {
  edits: EditSession[];
  acceptedCodePlans: AcceptedCodePlan[];
  ideProtocol: IdeProtocol;
  onToast: (toast: ToastInput) => void;
}

export interface HybridPushResult {
  snapshotId: string;
  directCount: number;
  agentCount: number;
}

/**
 * Encapsulates Morph's Chrome ↔ IDE bridge actions:
 * - 2-stage `HYBRID_PUSH` (Direct deterministic edits first, Agent remainder second)
 * - Tracking `lastPushSnapshotId` for 1-click `Undo in IDE`
 * - Dispatching `REVERT_PUSH_SNAPSHOT` over the active WebSocket bridge
 */
export function useIdeBridgeActions({
  edits,
  acceptedCodePlans,
  ideProtocol,
  onToast,
}: UseIdeBridgeActionsOptions) {
  const [lastPushSnapshotId, setLastPushSnapshotId] = useState<string | null>(null);

  const handleUndoInIde = useCallback(
    (snapshotId: string) => {
      if (!snapshotId) return;
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        void Promise.resolve(
          chrome.runtime.sendMessage({
            type: 'PUSH_WS_MCP',
            payload: { type: 'REVERT_PUSH_SNAPSHOT', snapshotId },
          })
        );
      }
      setLastPushSnapshotId(null);
      onToast({ message: `Requested revert in IDE (${snapshotId})`, tone: 'info' });
    },
    [onToast]
  );

  const handleHybridPush = useCallback(
    (mode: 'smart' | 'direct' | 'agent', targetBranch?: string): HybridPushResult => {
      const enabledEdits = edits.filter((e) => e.enabled);
      const ideLabel = formatIdeLabel(ideProtocol);
      const classified = classifySessionChanges(enabledEdits, [], acceptedCodePlans);
      const remainderPrompt =
        classified.agentItems.length > 0
          ? buildHybridRemainderPrompt(classified.agentItems, classified.summary.directCount)
          : undefined;
      const snapshotId = `snap-${Date.now().toString(36)}`;
      setLastPushSnapshotId(snapshotId);

      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        void Promise.resolve(
          chrome.runtime.sendMessage({
            type: 'PUSH_WS_MCP',
            payload: {
              type: 'HYBRID_PUSH',
              snapshotId,
              mode,
              directEdits: classified.directEdits,
              agentItems: classified.agentItems,
              remainderPrompt,
              ...(targetBranch ? { targetBranch } : {}),
            },
          })
        );
      }

      const firstFile = classified.directEdits[0]?.target.source_file?.split(/[\\/]/).pop();
      const label = targetBranch
        ? `Pushed ${classified.summary.directCount} direct · ${classified.summary.agentCount} AI to ${targetBranch}`
        : mode === 'agent'
          ? `Sent full prompt to ${ideLabel} Agent`
          : mode === 'direct'
            ? `Synced ${classified.summary.directCount} direct edit${classified.summary.directCount === 1 ? '' : 's'}${firstFile ? ` to ${firstFile}` : ''} ✓`
            : `Synced ${classified.summary.directCount} direct · ${classified.summary.agentCount} AI${firstFile ? ` (${firstFile})` : ''} ✓`;

      onToast({
        message: label,
        tone: 'success',
        ...(mode !== 'agent'
          ? { actionLabel: 'Undo in IDE', onAction: () => handleUndoInIde(snapshotId) }
          : {}),
      });

      return {
        snapshotId,
        directCount: classified.summary.directCount,
        agentCount: classified.summary.agentCount,
      };
    },
    [acceptedCodePlans, edits, handleUndoInIde, ideProtocol, onToast]
  );

  return {
    lastPushSnapshotId,
    handleUndoInIde,
    handleHybridPush,
  };
}
