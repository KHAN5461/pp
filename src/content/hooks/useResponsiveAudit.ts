import { useCallback, useEffect, useState } from 'react';
import type { EditSession, FiberNodeInfo, ToastInput } from '../../types/editor';
import {
  scanResponsiveOverflows,
  type ResponsiveOverflowFinding,
} from '../../core/audit/responsiveAudit';
import { upsertSessionStyle } from '../../core/export/studioBridge';

interface UseResponsiveAuditOptions {
  active: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  edits: EditSession[];
  snapToScale: boolean;
  ensureElementVreId: (el: HTMLElement) => string;
  inspectElementFallback: (el: HTMLElement) => FiberNodeInfo;
  commitEdits: (updater: (prev: EditSession[]) => EditSession[], transient?: boolean) => void;
  onToast: (input: ToastInput) => void;
}

export function useResponsiveAudit({
  active,
  viewportMode,
  edits,
  snapToScale,
  ensureElementVreId,
  inspectElementFallback,
  commitEdits,
  onToast,
}: UseResponsiveAuditOptions) {
  const [responsiveOverflows, setResponsiveOverflows] = useState<ResponsiveOverflowFinding[]>([]);

  useEffect(() => {
    if (!active || (viewportMode !== 'mobile' && viewportMode !== 'tablet')) {
      setResponsiveOverflows([]);
      return;
    }
    const timer = window.setTimeout(() => {
      setResponsiveOverflows(scanResponsiveOverflows(document, window, 16));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [active, viewportMode, edits]);

  const handleFixMobileOverflows = useCallback(() => {
    if (responsiveOverflows.length === 0) return;
    const count = responsiveOverflows.length;
    const targets = responsiveOverflows.map((finding) => {
      const vreId = finding.vreId || ensureElementVreId(finding.element);
      const node = inspectElementFallback(finding.element);
      return {
        node: node.vreId === vreId ? node : { ...node, vreId },
        patch: finding.patch,
      };
    });
    commitEdits((prev) => {
      let next = prev;
      for (const { node, patch } of targets) {
        for (const [prop, val] of Object.entries(patch)) {
          next = upsertSessionStyle(next, node, prop, val, viewportMode, snapToScale);
        }
      }
      return next;
    });
    setResponsiveOverflows([]);
    onToast(`Fixed ${count} mobile overflow${count === 1 ? '' : 's'}`);
  }, [
    commitEdits,
    ensureElementVreId,
    inspectElementFallback,
    onToast,
    responsiveOverflows,
    snapToScale,
    viewportMode,
  ]);

  return { responsiveOverflows, handleFixMobileOverflows };
}
