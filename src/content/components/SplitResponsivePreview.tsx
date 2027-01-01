import React, { useEffect, useRef } from 'react';
import { Smartphone, X } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import { safeQueryVreElement } from '../../core/dom/domHelpers';

interface SplitResponsivePreviewProps {
  vreId: string;
  componentName: string;
  syncKey: string;
  onClose: () => void;
}

/**
 * Safely clones the active section DOM into a synchronized 390px mobile viewport
 * frame using DOM `cloneNode(true)` (zero innerHTML, strips scripts & vreIds)
 * so responsive edits reflect alongside the desktop canvas in real time.
 */
export const SplitResponsivePreview: React.FC<SplitResponsivePreviewProps> = ({
  vreId,
  componentName,
  syncKey,
  onClose,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const mount = containerRef.current;
    if (!mount) return;
    const source = safeQueryVreElement(vreId);
    mount.replaceChildren();
    if (!source) return;

    const cloned = source.cloneNode(true) as HTMLElement;
    cloned.removeAttribute('data-vre-id');
    cloned.removeAttribute('id');

    // Strip any executable scripts or nested Morph overlays inside the clone
    cloned.querySelectorAll('script, [data-morph-ignore="true"], [data-morph-ui="true"]').forEach((node) => {
      node.remove();
    });
    cloned.querySelectorAll('[data-vre-id]').forEach((node) => {
      node.removeAttribute('data-vre-id');
    });

    // Apply responsive mobile constraint cleanly so Tailwind/CSS widths reflow
    cloned.style.maxWidth = '100%';
    cloned.style.width = '100%';
    cloned.style.boxSizing = 'border-box';
    cloned.style.pointerEvents = 'none';

    mount.appendChild(cloned);
  }, [vreId, syncKey]);

  return (
    <aside
      data-morph-ignore="true"
      data-morph-split-390="true"
      aria-label={`390px mobile preview of ${componentName}`}
      style={{ zIndex: Z_LAYERS.DOCKED_CHROME + 1, border: '1px solid var(--morph-hairline)' }}
      className="morph-island morph-popover-enter pointer-events-auto fixed bottom-[76px] left-3 flex max-h-[min(calc(100vh-120px),620px)] w-[414px] max-w-[calc(100vw-24px)] flex-col overflow-hidden rounded-[18px] text-ink shadow-2xl"
    >
      <div className="flex h-9 shrink-0 items-center justify-between gap-2 border-b border-[var(--morph-hairline)] px-3">
        <div className="flex min-w-0 items-center gap-1.5 text-[11px] font-medium">
          <Smartphone className="h-3.5 w-3.5 shrink-0 text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
          <span className="truncate">&lt;{componentName} /&gt;</span>
          <span className="rounded-[6px] bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] text-ink-muted tabular-nums">
            390px
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close Split 390 preview"
          className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[6px] text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
        >
          <X className="h-3.5 w-3.5" strokeWidth={1.75} />
        </button>
      </div>

      <div className="overflow-y-auto bg-surface-sc p-3">
        <div
          className="mx-auto w-[390px] max-w-full overflow-x-hidden rounded-[12px] bg-surface-sc-high"
          style={{ border: '1px solid var(--morph-hairline)' }}
        >
          <div ref={containerRef} className="w-full" />
        </div>
      </div>
    </aside>
  );
};
