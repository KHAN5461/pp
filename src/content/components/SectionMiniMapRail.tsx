import React, { useMemo } from 'react';
import { Z_LAYERS } from '../zLayers';
import type { EditSession } from '../../types/editor';
import { safeQueryVreElement } from '../../core/dom/domHelpers';
import { computeMiniMapPlacement, type ViewportSafeArea } from '../../core/dom/floatingLayout';

interface SectionMiniMapRailProps {
  edits: readonly EditSession[];
  agentActiveVreIds?: ReadonlySet<string>;
  safeArea?: ViewportSafeArea;
}

/**
 * Slim 10px right-edge viewport scrub rail mapping modified sections to Cobalt / Emerald dots.
 * Renders only when >= 2 sections have active edits and hides automatically when a right drawer is open.
 */
export const SectionMiniMapRail: React.FC<SectionMiniMapRailProps> = ({
  edits,
  agentActiveVreIds,
  safeArea,
}) => {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const placement = computeMiniMapPlacement(vw, safeArea);

  const markers = useMemo(() => {
    const active = edits.filter((e) => e.enabled);
    if (
      !placement.visible ||
      active.length < 2 ||
      typeof window === 'undefined' ||
      typeof document === 'undefined'
    ) {
      return [];
    }
    const docHeight = Math.max(
      document.documentElement.scrollHeight || 0,
      document.body?.scrollHeight || 0,
      window.innerHeight || 1
    );
    return active
      .map((edit) => {
        const el = safeQueryVreElement(edit.vreId);
        if (!el) return null;
        const rect = el.getBoundingClientRect();
        const absTop = rect.top + window.scrollY;
        const pct = Math.max(4, Math.min(96, (absTop / docHeight) * 100));
        return {
          vreId: edit.vreId,
          label: edit.target.component_name || 'Section',
          pct,
          absTop,
          isAgent: Boolean(agentActiveVreIds?.has(edit.vreId)),
        };
      })
      .filter((m): m is NonNullable<typeof m> => m !== null);
  }, [edits, agentActiveVreIds, placement.visible]);

  if (!placement.visible || markers.length < 2) return null;

  return (
    <nav
      data-morph-ignore="true"
      aria-label="Modified sections mini-map"
      className="pointer-events-auto fixed flex w-[10px] flex-col items-center rounded-full"
      style={{
        right: placement.rightPx,
        top: placement.topPx,
        bottom: placement.bottomPx,
        zIndex: Z_LAYERS.CANVAS_OVERLAY + 1,
        backgroundColor: 'rgba(20, 21, 24, 0.28)',
      }}
    >
      {markers.map((m) => (
        <button
          key={m.vreId}
          type="button"
          title={`Jump to <${m.label} />`}
          aria-label={`Scroll to ${m.label}`}
          onClick={() => {
            const topOffset = Math.max(0, m.absTop - window.innerHeight * 0.35);
            window.scrollTo({ top: topOffset, behavior: 'smooth' });
          }}
          className="absolute left-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full transition-transform hover:scale-150"
          style={{
            top: `${m.pct}%`,
            backgroundColor: m.isAgent ? '#10B981' : '#2563EB',
          }}
        />
      ))}
    </nav>
  );
};
