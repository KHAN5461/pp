import { useCallback, useEffect, useRef, useState } from 'react';
import { safeQueryVreElement } from '../../core/dom/domHelpers';
import type { FiberNodeInfo } from '../../types/editor';

export interface UseStudioSelectionOptions {
  active: boolean;
  initialNode: FiberNodeInfo | null;
  onStaleNodeDetected?: (reason: string | null) => void;
}

/**
 * Pure helper to determine whether a previously selected element is still
 * attached to the active document.
 */
export function checkNodeStaleness(
  vreId: string | null | undefined,
  queryElement: (id: string) => Element | null
): { stale: boolean; reason: string | null } {
  if (!vreId) return { stale: false, reason: null };
  const el = queryElement(vreId);
  if (!el || !el.isConnected) {
    return {
      stale: true,
      reason: 'Selected element was removed by the page.',
    };
  }
  return { stale: false, reason: null };
}

/**
 * Manages selected/hovered nodes, multi-select state, and live stale-node detection
 * across React unmounts and SPA route transitions.
 */
export function useStudioSelection({
  active,
  initialNode,
  onStaleNodeDetected,
}: UseStudioSelectionOptions) {
  const [hoveredNode, setHoveredNode] = useState<FiberNodeInfo | null>(null);
  const [selectedNode, setSelectedNodeState] = useState<FiberNodeInfo | null>(initialNode);
  const [multiSelectedVreIds, setMultiSelectedVreIds] = useState<string[]>([]);
  const [staleNodeReason, setStaleNodeReason] = useState<string | null>(null);
  const lastHrefRef = useRef<string>(typeof window !== 'undefined' ? window.location.href : '');

  const setSelectedNode = useCallback(
    (next: FiberNodeInfo | null | ((prev: FiberNodeInfo | null) => FiberNodeInfo | null)) => {
      setSelectedNodeState(next);
      setStaleNodeReason(null);
      onStaleNodeDetected?.(null);
    },
    [onStaleNodeDetected]
  );

  const clearSelection = useCallback(() => {
    setSelectedNodeState(null);
    setMultiSelectedVreIds([]);
    setStaleNodeReason(null);
    onStaleNodeDetected?.(null);
  }, [onStaleNodeDetected]);

  // Verify selected DOM node remains connected across SPA navigations and DOM unmounts
  useEffect(() => {
    if (!active || !selectedNode?.vreId) {
      setStaleNodeReason(null);
      onStaleNodeDetected?.(null);
      return;
    }

    const verify = () => {
      const hrefNow = typeof window !== 'undefined' ? window.location.href : '';
      const navigated = lastHrefRef.current !== hrefNow;
      if (navigated) lastHrefRef.current = hrefNow;

      const check = checkNodeStaleness(selectedNode.vreId, safeQueryVreElement);
      if (check.stale) {
        const reason = navigated
          ? 'Page route changed — selected element is no longer on screen.'
          : check.reason;
        setStaleNodeReason(reason);
        onStaleNodeDetected?.(reason);
      } else {
        setStaleNodeReason(null);
        onStaleNodeDetected?.(null);
      }
    };

    const intervalId = window.setInterval(verify, 1200);
    window.addEventListener('popstate', verify);
    window.addEventListener('hashchange', verify);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener('popstate', verify);
      window.removeEventListener('hashchange', verify);
    };
  }, [active, onStaleNodeDetected, selectedNode?.vreId]);

  return {
    hoveredNode,
    setHoveredNode,
    selectedNode,
    setSelectedNode,
    multiSelectedVreIds,
    setMultiSelectedVreIds,
    staleNodeReason,
    setStaleNodeReason,
    clearSelection,
  };
}
