import React, { useCallback, useEffect, useState } from 'react';
import { Diamond, Sparkles, Target, X } from 'lucide-react';
import type {
  FiberNodeInfo,
  FocusableOrderItem,
  RectBox,
  VisualAuditIssue,
  VisualRegionBox,
} from '../../types/editor';
import { buildLayoutBadgeText } from '../../utils/domHelpers';
import { SCAN_STAGES } from '../../utils/scanTiming';
import { LottieScanner } from './LottieScanner';

interface VisualScanOverlayProps {
  scanning: boolean;
  scanStageIndex: number;
  scanProgress?: number;
  discoveredRegions: VisualRegionBox[];
  revealedCount: number;
  onSkipScan: () => void;
  pickMode: boolean;
  hoveredNode: FiberNodeInfo | null;
  onCancelPick: () => void;
  showAuditPins: boolean;
  auditIssues: VisualAuditIssue[];
  activeAuditIssueId: string | null;
  onSelectAuditPin: (issue: VisualAuditIssue) => void;
  showTabOrder: boolean;
  focusableElements: FocusableOrderItem[];
}

export const VisualScanOverlay: React.FC<VisualScanOverlayProps> = ({
  scanning,
  scanStageIndex,
  scanProgress,
  discoveredRegions,
  revealedCount,
  onSkipScan,
  pickMode,
  hoveredNode,
  onCancelPick,
  showAuditPins,
  auditIssues,
  activeAuditIssueId,
  onSelectAuditPin,
  showTabOrder,
  focusableElements,
}) => {
  const [liveAuditRects, setLiveAuditRects] = useState<Record<string, RectBox | null>>({});
  const [liveFocusRects, setLiveFocusRects] = useState<Record<string, RectBox | null>>({});

  const refreshOverlayRects = useCallback(() => {
    if (showAuditPins && auditIssues.length > 0) {
      const next: Record<string, RectBox | null> = {};
      for (const issue of auditIssues) {
        if (!issue.vreId) continue;
        const el = document.querySelector<HTMLElement>(`[data-vre-id="${issue.vreId}"]`);
        if (!el) {
          next[issue.id] = null;
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) {
          next[issue.id] = null;
          continue;
        }
        next[issue.id] = {
          top: Math.round(r.top),
          left: Math.round(r.left),
          width: Math.round(r.width),
          height: Math.round(r.height),
          right: Math.round(r.right),
          bottom: Math.round(r.bottom),
        };
      }
      setLiveAuditRects(next);
    }

    if (showTabOrder && focusableElements.length > 0) {
      const nextFocus: Record<string, RectBox | null> = {};
      for (const item of focusableElements) {
        const el = document.querySelector<HTMLElement>(`[data-vre-id="${item.vreId}"]`);
        if (!el) {
          nextFocus[item.vreId] = null;
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) {
          nextFocus[item.vreId] = null;
          continue;
        }
        nextFocus[item.vreId] = {
          top: Math.round(r.top),
          left: Math.round(r.left),
          width: Math.round(r.width),
          height: Math.round(r.height),
          right: Math.round(r.right),
          bottom: Math.round(r.bottom),
        };
      }
      setLiveFocusRects(nextFocus);
    }
  }, [auditIssues, focusableElements, showAuditPins, showTabOrder]);

  useEffect(() => {
    if ((!showAuditPins || auditIssues.length === 0) && (!showTabOrder || focusableElements.length === 0)) {
      setLiveAuditRects({});
      setLiveFocusRects({});
      return;
    }
    refreshOverlayRects();
    let rafId = 0;
    const onScrollOrResize = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(refreshOverlayRects);
    };
    window.addEventListener('scroll', onScrollOrResize, { passive: true, capture: true });
    window.addEventListener('resize', onScrollOrResize, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', onScrollOrResize, { capture: true });
      window.removeEventListener('resize', onScrollOrResize);
    };
  }, [auditIssues, focusableElements, refreshOverlayRects, showAuditPins, showTabOrder]);

  const visibleRegions = scanning ? discoveredRegions.slice(0, revealedCount) : [];
  const activeIssue = activeAuditIssueId
    ? auditIssues.find((a) => a.id === activeAuditIssueId) ?? null
    : null;
  const activeHasLive = activeIssue ? Object.prototype.hasOwnProperty.call(liveAuditRects, activeIssue.id) : false;
  const activeRect = activeIssue ? (activeHasLive ? liveAuditRects[activeIssue.id] : activeIssue.rect) : null;
  const guides = hoveredNode?.siblingGuides ?? [];
  const hoveredLayoutBadge = hoveredNode ? buildLayoutBadgeText(hoveredNode.computedBox) : null;
  const resolvedFocusNodes = showTabOrder
    ? focusableElements
        .map((item) => {
          const hasLive = Object.prototype.hasOwnProperty.call(liveFocusRects, item.vreId);
          const rect = hasLive ? liveFocusRects[item.vreId] : item.rect;
          if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) return null;
          return { ...item, rect };
        })
        .filter((x): x is FocusableOrderItem => x !== null)
    : [];

  return (
    <div className="pointer-events-none fixed inset-0 z-[2147483641]">
      {/* 1. VISUAL SCAN ANIMATION (scanner.lottie optic matrix sweep) */}
      {scanning && (() => {
        const pct = typeof scanProgress === 'number'
          ? Math.max(0, Math.min(100, scanProgress))
          : scanStageIndex === 2
          ? 88
          : scanStageIndex === 1
          ? 54
          : 22;
        return (
          <>
            {/* Ambient atmospheric wash + vignette */}
            <div
              aria-hidden="true"
              className="morph-scan-glow fixed inset-0"
              style={{
                background:
                  'radial-gradient(70% 55% at 50% 42%, rgba(96, 96, 235, 0.16), rgba(37, 99, 235, 0.08) 48%, rgba(10, 12, 20, 0.24) 100%)',
              }}
            />

            {/* Full-viewport scanner.lottie matrix layer */}
            <div
              aria-hidden="true"
              className="morph-lottie-backdrop fixed inset-0"
            >
              <LottieScanner
                className="h-full w-full"
                loop
                autoplay
                speed={1}
                maxDpr={1}
                preserveAspectRatio="xMidYMid slice"
              />
            </div>

            {/* Subtle top/bottom framing hairlines */}
            <div
              aria-hidden="true"
              className="fixed inset-x-0 top-0 h-[2px] bg-gradient-to-r from-transparent via-[#6666ff] to-transparent opacity-80"
            />
            <div
              aria-hidden="true"
              className="fixed inset-x-0 bottom-0 h-[2px] bg-gradient-to-r from-transparent via-[#6666ff] to-transparent opacity-60"
            />

            {/* Discovered landmark frames with optic corner reticles */}
            {visibleRegions.map((reg) => (
              <div
                key={reg.vreId}
                className="morph-region-reveal fixed rounded-lg border border-indigo-400/65 bg-indigo-500/[0.045]"
                style={{
                  top: reg.rect.top,
                  left: reg.rect.left,
                  width: reg.rect.width,
                  height: reg.rect.height,
                }}
              >
                <span aria-hidden="true" className="absolute -left-px -top-px h-2 w-2 rounded-tl border-l-2 border-t-2 border-[#7c7cff]" />
                <span aria-hidden="true" className="absolute -right-px -top-px h-2 w-2 rounded-tr border-r-2 border-t-2 border-[#7c7cff]" />
                <span aria-hidden="true" className="absolute -bottom-px -left-px h-2 w-2 rounded-bl border-b-2 border-l-2 border-[#7c7cff]" />
                <span aria-hidden="true" className="absolute -bottom-px -right-px h-2 w-2 rounded-br border-b-2 border-r-2 border-[#7c7cff]" />
                <span className="absolute -top-5 left-0 inline-flex items-center gap-1 whitespace-nowrap rounded bg-[#0d1020]/92 px-1.5 py-0.5 font-mono text-[10px] font-medium text-indigo-200 ring-1 ring-indigo-400/45">
                  <Sparkles className="h-2.5 w-2.5 text-[#818cf8]" />
                  <span>{reg.componentName}</span>
                </span>
              </div>
            ))}

            {/* Optic Matrix Viewfinder HUD */}
            <div
              role="status"
              aria-live="polite"
              className="pointer-events-auto morph-surface morph-enter fixed inset-x-3 top-14 mx-auto flex w-fit max-w-[calc(100vw-24px)] items-center gap-3 rounded-2xl border border-indigo-500/45 bg-surface/95 p-2 pr-3 text-[12px] text-ink backdrop-blur-xl sm:top-16"
            >
              {/* Framed mini scanner.lottie viewfinder */}
              <div className="relative h-[50px] w-[78px] shrink-0 overflow-hidden rounded-xl border border-indigo-400/50 bg-[#0b0d17] shadow-inner">
                <LottieScanner
                  className="h-full w-full brightness-125 contrast-110"
                  loop
                  autoplay
                  speed={1}
                  preserveAspectRatio="xMidYMid slice"
                  ariaLabel="Matrix page scan animation"
                />
                <span aria-hidden="true" className="absolute left-1 top-1 h-1.5 w-1.5 rounded-tl-[2px] border-l border-t border-indigo-300/80" />
                <span aria-hidden="true" className="absolute right-1 top-1 h-1.5 w-1.5 rounded-tr-[2px] border-r border-t border-indigo-300/80" />
                <span aria-hidden="true" className="absolute bottom-1 left-1 h-1.5 w-1.5 rounded-bl-[2px] border-b border-l border-indigo-300/80" />
                <span aria-hidden="true" className="absolute bottom-1 right-1 h-1.5 w-1.5 rounded-br-[2px] border-b border-r border-indigo-300/80" />
              </div>

              {/* Stage telemetry + progress bar */}
              <div className="flex min-w-0 max-w-[230px] flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold leading-tight tracking-[-0.01em]">
                    {SCAN_STAGES[scanStageIndex] ?? SCAN_STAGES[0]}
                  </span>
                </div>

                <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-input">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-[#4f46e5] via-[#6666ff] to-[#38bdf8] transition-[width] duration-100 ease-out"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                <div className="flex items-center justify-between gap-3 font-mono text-[10px] text-ink-muted tabular-nums">
                  <span className="truncate">
                    {visibleRegions.length} landmark{visibleRegions.length === 1 ? '' : 's'} mapped
                  </span>
                  <span className="shrink-0 font-semibold text-indigo-400">{pct}%</span>
                </div>
              </div>

              <div className="flex shrink-0 flex-col items-end gap-1 pl-1">
                <button
                  type="button"
                  onClick={onSkipScan}
                  className="shrink-0 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink whitespace-nowrap transition-colors hover:border-indigo-400/50 hover:bg-surface-hover"
                >
                  Skip
                </button>
                <span className="hidden font-mono text-[9.5px] text-ink-muted sm:inline">Esc</span>
              </div>
            </div>
          </>
        );
      })()}

      {/* 2. TARGET LENS PICKER + SIBLING SPACING REDLINES */}
      {!scanning && pickMode && (
        <>
          <div className="pointer-events-auto morph-surface morph-enter fixed inset-x-3 top-16 mx-auto flex w-fit max-w-[calc(100vw-24px)] flex-wrap items-center justify-center gap-2 rounded-xl border border-violet-500/45 bg-surface/95 px-3 py-1.5 text-[12px] text-ink backdrop-blur-md">
            <Target className="h-3.5 w-3.5 shrink-0 text-violet-400" />
            <span className="font-medium">Click to grab component</span>
            <span className="hidden rounded border border-surface-border bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-ink-muted sm:inline">
              ↑ Parent
            </span>
            <button
              type="button"
              onClick={onCancelPick}
              aria-label="Cancel component pick"
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-surface-input px-2 py-0.5 text-[11px] font-medium text-ink-muted whitespace-nowrap transition-colors hover:bg-surface-hover hover:text-ink"
            >
              <X className="h-3 w-3" />
              <span>Cancel</span>
            </button>
          </div>

          {guides.length > 0 && (
            <svg className="fixed inset-0 h-full w-full pointer-events-none" aria-hidden="true">
              {guides.map((g, i) => {
                const mx = (g.x1 + g.x2) / 2;
                const my = (g.y1 + g.y2) / 2;
                return (
                  <g key={`${g.direction}-${i}`}>
                    <line
                      x1={g.x1}
                      y1={g.y1}
                      x2={g.x2}
                      y2={g.y2}
                      stroke="#f43f5e"
                      strokeWidth="1.25"
                      strokeDasharray="3 3"
                    />
                    <rect
                      x={mx - 18}
                      y={my - 9}
                      width="36"
                      height="18"
                      rx="4"
                      fill="#be123c"
                    />
                    <text
                      x={mx}
                      y={my + 3.5}
                      textAnchor="middle"
                      fill="#ffffff"
                      fontSize="10"
                      fontFamily="JetBrains Mono, monospace"
                      fontWeight="600"
                    >
                      {g.distance}px
                    </text>
                  </g>
                );
              })}
            </svg>
          )}

          {hoveredNode && (
            <div
              className={`fixed rounded-md transition-all duration-75 ${
                hoveredLayoutBadge
                  ? 'border-[1.5px] border-dashed border-sky-400 bg-sky-500/10'
                  : 'border-[1.5px] border-violet-400 bg-violet-500/10'
              }`}
              style={{
                top: hoveredNode.computedBox.rect.top,
                left: hoveredNode.computedBox.rect.left,
                width: hoveredNode.computedBox.rect.width,
                height: hoveredNode.computedBox.rect.height,
              }}
            >
              <div
                className={`absolute left-0 flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-[11px] font-semibold text-white shadow-lg ${
                  hoveredLayoutBadge ? 'bg-sky-600' : 'bg-violet-600'
                } ${hoveredNode.computedBox.rect.top < 32 ? 'top-full mt-1' : '-top-7'}`}
              >
                <Diamond className="h-2.5 w-2.5 fill-current" />
                <span>{hoveredNode.componentName}</span>
                {hoveredLayoutBadge && (
                  <span className="rounded bg-black/25 px-1 font-mono text-[9.5px] font-medium text-sky-100">
                    {hoveredLayoutBadge}
                  </span>
                )}
                <span className="font-mono text-[10px] text-white/80 tabular-nums">
                  {Math.round(hoveredNode.computedBox.rect.width)}×
                  {Math.round(hoveredNode.computedBox.rect.height)}
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {/* 3. AUDIT ISSUE NUMBERED PINS & ACTIVE LOCATE FRAME */}
      {!scanning && showAuditPins && (
        <>
          {activeRect && (
            <div
              className="fixed rounded-lg border-2 border-amber-400 bg-amber-400/10 transition-all"
              style={{
                top: activeRect.top - 3,
                left: activeRect.left - 3,
                width: activeRect.width + 6,
                height: activeRect.height + 6,
              }}
            />
          )}

          {auditIssues.map((issue, idx) => {
            const hasLive = Object.prototype.hasOwnProperty.call(liveAuditRects, issue.id);
            const rect = hasLive ? liveAuditRects[issue.id] : issue.rect;
            if (!rect) return null;
            if (rect.bottom < 0 || rect.top > window.innerHeight) return null;
            const isSelected = issue.id === activeAuditIssueId;
            return (
              <button
                key={issue.id}
                type="button"
                onClick={() => onSelectAuditPin(issue)}
                title={`${issue.title} — ${issue.detail}`}
                style={{
                  top: Math.max(8, rect.top - 10),
                  left: Math.max(8, rect.left - 10),
                }}
                className={`pointer-events-auto fixed flex h-5 w-5 items-center justify-center rounded-md border border-white font-mono text-[10px] font-bold text-white shadow-lg transition-transform hover:scale-110 ${
                  isSelected
                    ? 'scale-110 bg-blue-600 ring-2 ring-blue-400'
                    : issue.severity === 'high'
                    ? 'bg-rose-500'
                    : issue.severity === 'medium'
                    ? 'bg-amber-500'
                    : 'bg-sky-600'
                }`}
              >
                {idx + 1}
              </button>
            );
          })}
        </>
      )}

      {/* 4. KEYBOARD FOCUS / TAB-ORDER OVERLAY */}
      {!scanning && showTabOrder && resolvedFocusNodes.length > 0 && (
        <>
          <svg className="fixed inset-0 h-full w-full pointer-events-none" aria-hidden="true">
            {resolvedFocusNodes.map((node, idx) => {
              const next = resolvedFocusNodes[idx + 1];
              if (!next) return null;
              return (
                <line
                  key={`tab-line-${node.vreId}-${next.vreId}`}
                  x1={node.rect.left + 10}
                  y1={node.rect.top + 10}
                  x2={next.rect.left + 10}
                  y2={next.rect.top + 10}
                  stroke="#0ea5e9"
                  strokeWidth="1.5"
                  strokeDasharray="4 4"
                  opacity="0.7"
                />
              );
            })}
          </svg>
          {resolvedFocusNodes.map((node) => (
            <div
              key={`tab-pin-${node.vreId}`}
              title={`Tab #${node.order}: ${node.label}`}
              style={{
                top: Math.max(6, node.rect.top - 8),
                left: Math.max(6, node.rect.right - 14),
              }}
              className="fixed flex h-5 min-w-[22px] items-center justify-center rounded-full border border-white bg-sky-600 px-1 font-mono text-[9.5px] font-bold text-white shadow-md tabular-nums"
            >
              T{node.order}
            </div>
          ))}
        </>
      )}
    </div>
  );
};
