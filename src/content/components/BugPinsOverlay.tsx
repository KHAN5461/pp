import React, { useEffect, useMemo, useState } from 'react';
import type { BugBotSeverity, DesignBugFinding } from '../../types/editor';

interface BugPinGroup {
  vreId: string;
  primaryFinding: DesignBugFinding;
  findings: DesignBugFinding[];
  primaryNumber: number;
  worstSeverity: BugBotSeverity;
  allPreviewing: boolean;
  top: number;
  left: number;
  width: number;
  height: number;
  rectTop: number;
  rectLeft: number;
}

interface BugPinsOverlayProps {
  findings: DesignBugFinding[];
  focusedFindingId?: string | null;
  previewingIds?: string[];
  onSelectFinding: (finding: DesignBugFinding) => void;
}

const SEVERITY_RANK: Record<BugBotSeverity, number> = {
  critical: 3,
  warning: 2,
  suggestion: 1,
};

const PIN_BG: Record<BugBotSeverity, string> = {
  critical: 'bg-rose-600 text-white ring-rose-300/80',
  warning: 'bg-amber-500 text-zinc-950 ring-amber-200/80',
  suggestion: 'bg-sky-500 text-white ring-sky-200/80',
};

const OUTLINE_COLOR: Record<BugBotSeverity, string> = {
  critical: 'border-rose-500/80 bg-rose-500/8',
  warning: 'border-amber-500/80 bg-amber-500/8',
  suggestion: 'border-sky-500/75 bg-sky-500/8',
};

export const BugPinsOverlay: React.FC<BugPinsOverlayProps> = ({
  findings,
  focusedFindingId = null,
  previewingIds = [],
  onSelectFinding,
}) => {
  const [groups, setGroups] = useState<BugPinGroup[]>([]);

  const previewSet = useMemo(() => new Set(previewingIds), [previewingIds]);

  const groupedByElement = useMemo(() => {
    const map = new Map<string, Array<{ finding: DesignBugFinding; number: number }>>();
    let n = 1;
    for (const finding of findings) {
      if (finding.status === 'dismissed' || !finding.vreId) continue;
      const list = map.get(finding.vreId) ?? [];
      list.push({ finding, number: n++ });
      map.set(finding.vreId, list);
    }
    return Array.from(map.entries());
  }, [findings]);

  useEffect(() => {
    if (groupedByElement.length === 0) {
      setGroups([]);
      return;
    }

    let rafId = 0;

    const measure = () => {
      rafId = 0;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const next: BugPinGroup[] = [];

      for (const [vreId, entries] of groupedByElement) {
        const el = document.querySelector<HTMLElement>(`[data-vre-id="${vreId}"]`);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width <= 0 || r.height <= 0) continue;
        if (r.bottom < -40 || r.top > vh + 40 || r.right < -40 || r.left > vw + 40) continue;

        let worstSeverity: BugBotSeverity = entries[0].finding.severity;
        for (const e of entries) {
          if (SEVERITY_RANK[e.finding.severity] > SEVERITY_RANK[worstSeverity]) {
            worstSeverity = e.finding.severity;
          }
        }

        const primaryEntry = entries[0];
        const allPreviewing = entries.every(
          (e) => previewSet.has(e.finding.id) || e.finding.status === 'previewing'
        );

        next.push({
          vreId,
          primaryFinding: primaryEntry.finding,
          findings: entries.map((e) => e.finding),
          primaryNumber: primaryEntry.number,
          worstSeverity,
          allPreviewing,
          top: Math.max(8, Math.min(vh - 28, r.top - 10)),
          left: Math.max(8, Math.min(vw - 44, r.left - 8)),
          width: r.width,
          height: r.height,
          rectTop: r.top,
          rectLeft: r.left,
        });
      }

      setGroups(next);
    };

    const schedule = () => {
      if (!rafId) rafId = window.requestAnimationFrame(measure);
    };

    measure();
    window.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    const intervalId = window.setInterval(schedule, 1200);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      window.clearInterval(intervalId);
    };
  }, [groupedByElement, previewSet]);

  if (groups.length === 0) return null;

  return (
    <div
      data-morph-ignore="true"
      aria-label="Design Bug Bot pins"
      className="pointer-events-none fixed inset-0 z-[2147483643]"
    >
      {groups.map((group) => {
        const isFocused = Boolean(
          focusedFindingId && group.findings.some((f) => f.id === focusedFindingId)
        );
        const extraCount = group.findings.length - 1;
        const tooltip =
          extraCount > 0
            ? `#${group.primaryNumber} (+${extraCount} more) · ${group.primaryFinding.title}`
            : `#${group.primaryNumber} · ${group.primaryFinding.title}`;

        return (
          <React.Fragment key={group.vreId}>
            {(isFocused || group.allPreviewing) && (
              <div
                className={`pointer-events-none fixed rounded-md border-2 transition-opacity ${
                  group.allPreviewing
                    ? 'border-dashed border-emerald-500/90 bg-emerald-500/6'
                    : `border-dashed ${OUTLINE_COLOR[group.worstSeverity]}`
                }`}
                style={{
                  top: Math.max(0, group.rectTop - 2),
                  left: Math.max(0, group.rectLeft - 2),
                  width: group.width + 4,
                  height: group.height + 4,
                }}
              />
            )}
            <button
              type="button"
              data-morph-ignore="true"
              onClick={() => onSelectFinding(group.primaryFinding)}
              title={tooltip}
              aria-label={`Bug ${group.primaryNumber}${extraCount > 0 ? ` plus ${extraCount} more` : ''}: ${group.primaryFinding.title}`}
              style={{ top: group.top, left: group.left }}
              className={`pointer-events-auto fixed flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-full px-1.5 font-mono text-[10.5px] leading-none font-bold shadow-lg ring-2 transition-transform hover:scale-110 active:scale-95 ${
                group.allPreviewing
                  ? 'bg-emerald-600 text-white ring-emerald-200/90'
                  : PIN_BG[group.worstSeverity]
              } ${isFocused ? 'scale-115 ring-white' : ''}`}
            >
              <span>{group.primaryNumber}</span>
              {extraCount > 0 && (
                <span className="rounded-full bg-black/25 px-1 py-[1px] text-[8.5px] font-semibold">
                  +{extraCount}
                </span>
              )}
            </button>
          </React.Fragment>
        );
      })}
    </div>
  );
};
