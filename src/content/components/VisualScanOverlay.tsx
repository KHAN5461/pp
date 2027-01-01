import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  Check,
  Code2,
  Diamond,
  Palette,
  Send,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import type {
  FiberNodeInfo,
  FocusableOrderItem,
  RectBox,
  VisualAuditIssue,
  VisualRegionBox,
} from '../../types/editor';
import { buildLayoutBadgeText, safeQueryVreElement } from '../../core/dom/domHelpers';
import { isRectInViewport, normalizeMarqueeRect, type MarqueeRect } from '../../core/dom/geometry';
import { computeTagPlacement, type HoverHighlightTarget } from '../../utils/hoverHighlight';
import type { AttentionHeatmapResult } from '../../core/audit/attentionHeatmap';
import { WaveReveal } from '../../components/motion/wave-reveal';

export interface LensActionCardData {
  vreId?: string;
  label: string;
  sourceLabel?: string | null;
  rect: RectBox;
  thumbnailUrl?: string | null;
  reactTailwindSnippet?: string;
}

/**
 * Computes viewport-relative coordinates for an Audit numbered pin.
 * For `position: fixed` targets (such as bottom-right badges), uses viewport coords
 * directly clamped safely inside the viewport so pins never drift top-left.
 */
export function computeAuditPinPosition(
  rect: Pick<RectBox, 'top' | 'left' | 'right' | 'bottom' | 'width' | 'height'>,
  viewportWidth: number,
  viewportHeight: number,
  isFixed = false
): { top: number; left: number } {
  if (isFixed) {
    const preferTop = rect.top > 36 ? rect.top - 26 : rect.bottom + 6;
    const top = Math.max(8, Math.min(viewportHeight - 32, Math.round(preferTop)));
    const left = Math.max(8, Math.min(viewportWidth - 32, Math.round(rect.left - 8)));
    return { top, left };
  }
  const inTopBand = rect.top < 56;
  const rawTop = inTopBand
    ? Math.min(viewportHeight - 30, rect.bottom + 6)
    : rect.top - 26;
  const rawLeft = inTopBand
    ? rect.left + rect.width / 2 - 12
    : rect.left - 8;
  return {
    top: Math.max(8, Math.min(viewportHeight - 30, Math.round(rawTop))),
    left: Math.max(8, Math.min(viewportWidth - 30, Math.round(rawLeft))),
  };
}

interface VisualScanOverlayProps {
  scanning: boolean;
  theme?: 'dark' | 'light';
  /** Origin point (viewport px) for Google-Lens radial wave sweep. */
  waveOrigin?: { x: number; y: number } | null;
  scanStageIndex?: number;
  scanProgress?: number;
  discoveredRegions: VisualRegionBox[];
  revealedCount: number;
  postScanHighlights?: boolean;
  onHighlightPauseChange?: (paused: boolean) => void;
  onGrabRegion?: (vreId: string) => void;
  onOpenReport?: () => void;
  onDismissHighlights?: () => void;
  onSkipScan?: () => void;
  pickMode: boolean;
  /** Enables drag-to-box marquee selection during Google-Lens capture mode. */
  marqueeEnabled?: boolean;
  onMarqueeSelect?: (rect: MarqueeRect) => void;
  /** Floating Google-Lens action card anchored beside a grabbed element/region. */
  lensActionCard?: LensActionCardData | null;
  onDismissActionCard?: () => void;
  onLensCopyReact?: (data: LensActionCardData) => void;
  onLensExtractTokens?: (data: LensActionCardData) => void;
  onLensAuditSection?: (data: LensActionCardData) => void;
  onLensReviewSection?: (data: LensActionCardData) => void;
  onLensTweakInStudio?: (data: LensActionCardData) => void;
  onLensAskPrompt?: (prompt: string, data: LensActionCardData) => void;
  hoveredNode: FiberNodeInfo | null;
  onCancelPick: () => void;
  showAuditPins: boolean;
  auditIssues: VisualAuditIssue[];
  activeAuditIssueId: string | null;
  onSelectAuditPin: (issue: VisualAuditIssue) => void;
  showTabOrder: boolean;
  focusableElements: FocusableOrderItem[];
  showAttentionHeatmap?: boolean;
  attentionHeatmap?: AttentionHeatmapResult | null;
  hoverTarget?: HoverHighlightTarget | null;
}

function computeActionCardPosition(rect: RectBox, vw: number, vh: number): React.CSSProperties {
  const cardW = 304;
  const cardH = 228;
  const gap = 14;
  let left = rect.right + gap;
  if (left + cardW > vw - 12) {
    left = rect.left - cardW - gap;
  }
  if (left < 12) {
    left = Math.max(12, Math.min(vw - cardW - 12, rect.left));
  }
  let top = rect.top;
  if (top + cardH > vh - 12) {
    top = Math.max(56, vh - cardH - 12);
  }
  return { left: Math.round(left), top: Math.round(top), width: cardW };
}

export const VisualScanOverlay: React.FC<VisualScanOverlayProps> = ({
  scanning,
  theme = 'dark',
  waveOrigin = null,
  discoveredRegions,
  postScanHighlights = false,
  onHighlightPauseChange,
  onGrabRegion,
  onOpenReport,
  onDismissHighlights,
  pickMode,
  marqueeEnabled = false,
  onMarqueeSelect,
  lensActionCard = null,
  onDismissActionCard,
  onLensCopyReact,
  onLensExtractTokens,
  onLensAuditSection,
  onLensReviewSection,
  onLensTweakInStudio,
  onLensAskPrompt,
  hoveredNode,
  onCancelPick,
  showAuditPins,
  auditIssues,
  activeAuditIssueId,
  onSelectAuditPin,
  showTabOrder,
  focusableElements,
  showAttentionHeatmap = false,
  attentionHeatmap = null,
  hoverTarget = null,
}) => {
  const [liveAuditRects, setLiveAuditRects] = useState<Record<string, RectBox | null>>({});
  const [liveFocusRects, setLiveFocusRects] = useState<Record<string, RectBox | null>>({});
  const [liveRegionRects, setLiveRegionRects] = useState<Record<string, RectBox | null>>({});
  const [liveHoverRect, setLiveHoverRect] = useState<RectBox | null>(null);
  const [marquee, setMarquee] = useState<MarqueeRect | null>(null);
  const [askDraft, setAskDraft] = useState('');
  const [copiedCard, setCopiedCard] = useState(false);
  const [highlightsPaused, setHighlightsPaused] = useState(false);
  const [highlightsExpired, setHighlightsExpired] = useState(false);
  const marqueeStartRef = useRef<{ x: number; y: number } | null>(null);
  const [waveRunId, setWaveRunId] = useState(0);
  const [waveActive, setWaveActive] = useState(false);
  const [waveRevealed, setWaveRevealed] = useState(false);
  const prevScanningRef = useRef(false);

  useEffect(() => {
    setHighlightsExpired(false);
    setHighlightsPaused(false);
    onHighlightPauseChange?.(false);
  }, [postScanHighlights, onHighlightPauseChange]);

  const setPaused = useCallback(
    (paused: boolean) => {
      setHighlightsPaused(paused);
      onHighlightPauseChange?.(paused);
    },
    [onHighlightPauseChange]
  );

  useEffect(() => {
    const wasScanning = prevScanningRef.current;
    prevScanningRef.current = scanning;
    if (scanning && !wasScanning) {
      setWaveRunId((id) => id + 1);
      setWaveActive(true);
      setWaveRevealed(false);
      const rafId = window.requestAnimationFrame(() => {
        setWaveRevealed(true);
      });
      return () => window.cancelAnimationFrame(rafId);
    }
  }, [scanning]);

  useEffect(() => {
    setAskDraft('');
    setCopiedCard(false);
  }, [lensActionCard?.vreId, lensActionCard?.rect.top, lensActionCard?.rect.left]);

  const refreshOverlayRects = useCallback(() => {
    if (showAuditPins && auditIssues.length > 0) {
      const next: Record<string, RectBox | null> = {};
      for (const issue of auditIssues) {
        if (!issue.vreId) continue;
        const el = safeQueryVreElement(issue.vreId);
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
        const el = safeQueryVreElement(item.vreId);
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

    if (postScanHighlights && discoveredRegions.length > 0) {
      const nextRegions: Record<string, RectBox | null> = {};
      for (const reg of discoveredRegions.slice(0, 14)) {
        const el = safeQueryVreElement(reg.vreId);
        if (!el) {
          nextRegions[reg.vreId] = null;
          continue;
        }
        const r = el.getBoundingClientRect();
        if (r.width === 0 && r.height === 0) {
          nextRegions[reg.vreId] = null;
          continue;
        }
        nextRegions[reg.vreId] = {
          top: Math.round(r.top),
          left: Math.round(r.left),
          width: Math.round(r.width),
          height: Math.round(r.height),
          right: Math.round(r.right),
          bottom: Math.round(r.bottom),
        };
      }
      setLiveRegionRects(nextRegions);
    }
  }, [auditIssues, discoveredRegions, focusableElements, postScanHighlights, showAuditPins, showTabOrder]);

  useEffect(() => {
    const needAudit = showAuditPins && auditIssues.length > 0;
    const needFocus = showTabOrder && focusableElements.length > 0;
    const needRegions = postScanHighlights && discoveredRegions.length > 0;
    if (!needAudit && !needFocus && !needRegions) {
      setLiveAuditRects({});
      setLiveFocusRects({});
      setLiveRegionRects({});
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
  }, [auditIssues, discoveredRegions, focusableElements, postScanHighlights, refreshOverlayRects, showAuditPins, showTabOrder]);

  useEffect(() => {
    if (!hoverTarget?.vreId) {
      setLiveHoverRect(null);
      return;
    }
    const measure = () => {
      const el = safeQueryVreElement(hoverTarget.vreId);
      if (!el) {
        setLiveHoverRect(null);
        return;
      }
      const r = el.getBoundingClientRect();
      if (r.width === 0 && r.height === 0) {
        setLiveHoverRect(null);
        return;
      }
      setLiveHoverRect({
        top: Math.round(r.top),
        left: Math.round(r.left),
        width: Math.round(r.width),
        height: Math.round(r.height),
        right: Math.round(r.right),
        bottom: Math.round(r.bottom),
      });
    };
    measure();
    let rafId = 0;
    const schedule = () => {
      if (rafId) cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(measure);
    };
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule, { passive: true });
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
    };
  }, [hoverTarget?.vreId]);

  // Drag-to-box marquee selection listener (Google-Lens style)
  useEffect(() => {
    if (!pickMode || !marqueeEnabled || !onMarqueeSelect) {
      marqueeStartRef.current = null;
      setMarquee(null);
      return;
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      const path = e.composedPath();
      if (path.some((n) => n instanceof HTMLElement && n.getAttribute('data-morph-ignore') === 'true')) {
        return;
      }
      marqueeStartRef.current = { x: e.clientX, y: e.clientY };
    };

    const onPointerMove = (e: PointerEvent) => {
      const start = marqueeStartRef.current;
      if (!start) return;
      const rect = normalizeMarqueeRect(start.x, start.y, e.clientX, e.clientY);
      if (rect.width >= 10 || rect.height >= 10) {
        setMarquee(rect);
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const start = marqueeStartRef.current;
      marqueeStartRef.current = null;
      if (!start) return;
      const rect = normalizeMarqueeRect(start.x, start.y, e.clientX, e.clientY);
      setMarquee(null);
      if (rect.width >= 18 && rect.height >= 18) {
        e.preventDefault();
        e.stopPropagation();
        onMarqueeSelect(rect);
      }
    };

    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('pointermove', onPointerMove, true);
    window.addEventListener('pointerup', onPointerUp, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('pointermove', onPointerMove, true);
      window.removeEventListener('pointerup', onPointerUp, true);
    };
  }, [pickMode, marqueeEnabled, onMarqueeSelect]);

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

  const originX = waveOrigin?.x ?? (typeof window !== 'undefined' ? Math.round(window.innerWidth / 2) : 640);
  const originY = waveOrigin?.y ?? (typeof window !== 'undefined' ? Math.round(window.innerHeight / 2) : 360);
  const isLight = theme === 'light';

  return (
    <div className="pointer-events-none fixed inset-0" style={{ zIndex: Z_LAYERS.AGENT_WIDGETS }}>
      {/* 1. Zero-dependency WaveReveal radiating once per scan from right-click / Lens trigger origin */}
      {waveActive && (
        <div aria-hidden="true" className="pointer-events-none fixed inset-0 overflow-hidden">
          <WaveReveal
            key={waveRunId}
            type="center"
            origin={waveOrigin}
            duration={0.8}
            colors={['#2563EB', '#38BDF8', '#10B981']}
            revealed={waveRevealed}
            onRevealComplete={(didReveal) => {
              if (didReveal) {
                setWaveActive(false);
                setWaveRevealed(false);
              }
            }}
            className="pointer-events-none h-full w-full"
            revealedContent={<div className="h-full w-full" />}
          >
            <div
              className="h-full w-full"
              style={{
                ['--lens-origin-x' as string]: `${originX}px`,
                ['--lens-origin-y' as string]: `${originY}px`,
                background: isLight
                  ? 'radial-gradient(circle at var(--lens-origin-x) var(--lens-origin-y), rgba(37,99,235,0.22) 0%, rgba(56,189,248,0.12) 38%, rgba(16,185,129,0.06) 66%, transparent 82%)'
                  : 'radial-gradient(circle at var(--lens-origin-x) var(--lens-origin-y), rgba(37,99,235,0.28) 0%, rgba(56,189,248,0.14) 38%, rgba(16,185,129,0.08) 66%, transparent 82%)',
              }}
            />
          </WaveReveal>
        </div>
      )}

      {/* 1b. Post-scan interactive component highlights (auto-expired to never trap host clicks) */}
      {!scanning && postScanHighlights && !highlightsExpired && !pickMode && !lensActionCard && discoveredRegions.length > 0 && (
        <>
          {discoveredRegions.slice(0, 14).map((reg) => {
            const hasLive = Object.prototype.hasOwnProperty.call(liveRegionRects, reg.vreId);
            const rect = hasLive ? liveRegionRects[reg.vreId] : reg.rect;
            if (!rect || rect.bottom < 0 || rect.top > window.innerHeight) return null;
            return (
              <button
                key={`post-scan-${reg.vreId}`}
                type="button"
                onClick={() => onGrabRegion?.(reg.vreId)}
                onMouseEnter={() => setPaused(true)}
                onMouseLeave={() => setPaused(false)}
                onFocus={() => setPaused(true)}
                onBlur={() => setPaused(false)}
                onAnimationEnd={() => setHighlightsExpired(true)}
                title={`Click to inspect <${reg.componentName} />`}
                style={{
                  top: rect.top,
                  left: rect.left,
                  width: rect.width,
                  height: rect.height,
                  animationPlayState: highlightsPaused ? 'paused' : 'running',
                }}
                className={`morph-post-scan-highlight group fixed rounded-lg border border-primary/60 bg-primary/[0.05] text-left transition-colors hover:border-primary hover:bg-primary/[0.12] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                  highlightsExpired ? 'pointer-events-none' : 'pointer-events-auto'
                }`}
              >
                <span className="pointer-events-none absolute -top-5 left-0 inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-primary px-1.5 py-0.5 font-mono text-[11px] font-medium text-white opacity-0 shadow-sm transition-opacity group-hover:opacity-100">
                  <span>&lt;{reg.componentName} /&gt;</span>
                  <span className="text-white/85 tabular-nums">
                    {Math.round(rect.width)}×{Math.round(rect.height)}
                  </span>
                </span>
                <span aria-hidden="true" className="absolute -left-px -top-px h-1.5 w-1.5 rounded-tl-[3px] border-l-2 border-t-2 border-primary" />
                <span aria-hidden="true" className="absolute -right-px -top-px h-1.5 w-1.5 rounded-tr-[3px] border-r-2 border-t-2 border-primary" />
                <span aria-hidden="true" className="absolute -bottom-px -left-px h-1.5 w-1.5 rounded-bl-[3px] border-b-2 border-l-2 border-primary" />
                <span aria-hidden="true" className="absolute -bottom-px -right-px h-1.5 w-1.5 rounded-br-[3px] border-b-2 border-r-2 border-primary" />
              </button>
            );
          })}
          {(onOpenReport || onDismissHighlights) && (
            <div
              data-morph-ignore="true"
              onMouseEnter={() => setPaused(true)}
              onMouseLeave={() => setPaused(false)}
              onFocus={() => setPaused(true)}
              onBlur={() => setPaused(false)}
              className="pointer-events-auto morph-pill-surface morph-enter fixed inset-x-3 top-16 mx-auto flex w-fit max-w-[calc(100vw-24px)] items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] text-ink shadow-lg"
            >
              <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full bg-emerald-500" />
              <span className="font-medium tabular-nums">
                {discoveredRegions.length} component{discoveredRegions.length === 1 ? '' : 's'} mapped
              </span>
              {onOpenReport && (
                <button
                  type="button"
                  onClick={onOpenReport}
                  className="inline-flex shrink-0 items-center rounded-full bg-primary px-2.5 py-0.5 text-[11px] font-semibold text-white whitespace-nowrap transition-colors hover:bg-primary-hover"
                >
                  Open Report
                </button>
              )}
              {onDismissHighlights && (
                <button
                  type="button"
                  onClick={onDismissHighlights}
                  title="Dismiss highlights (Esc)"
                  aria-label="Dismiss highlights"
                  className="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-[11px] text-ink-muted whitespace-nowrap transition-colors hover:bg-surface-hover hover:text-ink"
                >
                  <span>Dismiss</span>
                  <kbd className="hidden rounded bg-surface-sc-high px-1 font-mono text-[11px] text-ink-subtle sm:inline">
                    Esc
                  </kbd>
                </button>
              )}
            </div>
          )}
        </>
      )}

      {/* 2. Minimal Google-Lens HUD + Marquee Drag Box */}
      {!scanning && pickMode && (
        <>
          <div
            data-morph-ignore="true"
            data-morph-hud="pick-mode"
            className="pointer-events-auto morph-pill-surface morph-enter fixed inset-x-3 bottom-20 mx-auto flex w-fit max-w-[calc(100vw-68px)] items-center gap-2 rounded-full px-3.5 py-1.5 text-[11px] text-ink"
          >
            <Target className="h-3.5 w-3.5 shrink-0 text-[var(--morph-primary-fg)]" />
            <span className="font-medium">
              Click a component or drag a box to scan with Morph Lens
            </span>
          </div>

          <button
            type="button"
            data-morph-ignore="true"
            onClick={onCancelPick}
            aria-label="Close Morph Lens"
            title="Close (Esc)"
            className="pointer-events-auto morph-pill-surface fixed right-4 top-4 flex h-8 w-8 items-center justify-center rounded-full text-ink-muted transition-colors hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>

          {marquee && (
            <div
              aria-hidden="true"
              style={{
                left: marquee.x,
                top: marquee.y,
                width: marquee.width,
                height: marquee.height,
              }}
              className="fixed rounded-lg border-2 border-sky-400 bg-sky-400/12 shadow-[0_0_0_1px_rgba(255,255,255,0.28)_inset]"
            >
              <span className="absolute -bottom-5 right-0 rounded bg-sky-600 px-1.5 py-0.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                {Math.round(marquee.width)}×{Math.round(marquee.height)}
              </span>
            </div>
          )}

          {guides.length > 0 && !marquee && (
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
                    <rect x={mx - 18} y={my - 9} width="36" height="18" rx="4" fill="#be123c" />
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

          {hoveredNode && !marquee && (
            <div
              className={`fixed left-0 top-0 rounded-md transition-[transform,opacity] duration-75 ${
                hoveredLayoutBadge
                  ? 'border-[1.5px] border-dashed border-sky-400 bg-sky-500/10'
                  : 'border-[1.5px] border-violet-400 bg-violet-500/10'
              }`}
              style={{
                transform: `translate3d(${Math.round(hoveredNode.computedBox.rect.left)}px, ${Math.round(hoveredNode.computedBox.rect.top)}px, 0)`,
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
                  <span className="rounded bg-surface-sc-high px-1 font-mono text-[11px] font-medium text-ink">
                    {hoveredLayoutBadge}
                  </span>
                )}
                <span className="font-mono text-[11px] text-white/85 tabular-nums">
                  {Math.round(hoveredNode.computedBox.rect.width)}×
                  {Math.round(hoveredNode.computedBox.rect.height)}
                </span>
              </div>
            </div>
          )}
        </>
      )}

      {/* 2b. Floating Google-Lens Action Card beside grabbed element/region */}
      {!scanning && lensActionCard && (() => {
        const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
        const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
        const top = Math.max(0, Math.round(lensActionCard.rect.top));
        const left = Math.max(0, Math.round(lensActionCard.rect.left));
        const right = Math.min(vw, Math.round(lensActionCard.rect.right));
        const bottom = Math.min(vh, Math.round(lensActionCard.rect.bottom));
        return (
        <>
          {/* Lightweight 4-strip dim scrim (replaces expensive 9999px box-shadow repaint) */}
          <div
            aria-hidden="true"
            className="pointer-events-none fixed left-0 right-0 top-0 bg-black/[0.22]"
            style={{ height: top }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed bottom-0 left-0 right-0 bg-black/[0.22]"
            style={{ top: bottom }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed left-0 bg-black/[0.22]"
            style={{ top, height: Math.max(0, bottom - top), width: left }}
          />
          <div
            aria-hidden="true"
            className="pointer-events-none fixed right-0 bg-black/[0.22]"
            style={{ top, height: Math.max(0, bottom - top), left: right }}
          />
          <div
            aria-hidden="true"
            style={{
              top: lensActionCard.rect.top,
              left: lensActionCard.rect.left,
              width: lensActionCard.rect.width,
              height: lensActionCard.rect.height,
            }}
            className="pointer-events-none fixed rounded-lg border-2 border-sky-400 bg-sky-400/[0.06]"
          />
          <div
            data-morph-ignore="true"
            style={{
              ...computeActionCardPosition(
                lensActionCard.rect,
                typeof window !== 'undefined' ? window.innerWidth : 1280,
                typeof window !== 'undefined' ? window.innerHeight : 800
              ),
              zIndex: Z_LAYERS.OVERLAY_MENUS,
            }}
            className="pointer-events-auto morph-surface morph-enter fixed flex flex-col gap-2.5 rounded-2xl bg-surface-sc p-3 text-ink ring-1 ring-outline-variant/85"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="truncate font-mono text-[11px] font-semibold text-ink">
                  &lt;{lensActionCard.label} /&gt;
                </div>
                {lensActionCard.sourceLabel && (
                  <div className="truncate font-mono text-[11px] text-ink-subtle">
                    {lensActionCard.sourceLabel}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={onDismissActionCard}
                aria-label="Dismiss Lens card"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-hover hover:text-ink"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {lensActionCard.thumbnailUrl && (
              <div className="overflow-hidden rounded-lg border border-surface-border bg-surface-sc-high">
                <img
                  src={lensActionCard.thumbnailUrl}
                  alt={`Snapshot of ${lensActionCard.label}`}
                  className="max-h-24 w-full object-contain"
                />
              </div>
            )}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const q = askDraft.trim();
                if (!q || !onLensAskPrompt) return;
                onLensAskPrompt(q, lensActionCard);
                setAskDraft('');
              }}
              className="flex items-center gap-1 rounded-xl border border-surface-border bg-surface-input px-2 py-1"
            >
              <input
                type="text"
                value={askDraft}
                onChange={(e) => setAskDraft(e.target.value)}
                placeholder="Ask Morph about this…"
                className="min-w-0 flex-1 bg-transparent text-[11px] text-ink outline-none placeholder:text-ink-subtle"
              />
              <button
                type="submit"
                disabled={!askDraft.trim()}
                aria-label="Submit Lens prompt"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg bg-primary text-white disabled:opacity-35"
              >
                <Send className="h-3 w-3" />
              </button>
            </form>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  onLensCopyReact?.(lensActionCard);
                  setCopiedCard(true);
                  window.setTimeout(() => setCopiedCard(false), 1400);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2 py-1.5 text-[11px] font-medium text-ink transition-colors hover:bg-surface-hover"
              >
                {copiedCard ? (
                  <Check className="h-3 w-3 text-emerald-400" />
                ) : (
                  <Code2 className="h-3 w-3 text-sky-400" />
                )}
                <span className="truncate">{copiedCard ? 'Copied!' : 'Copy React + TW'}</span>
              </button>
              <button
                type="button"
                onClick={() => onLensExtractTokens?.(lensActionCard)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2 py-1.5 text-[11px] font-medium text-ink transition-colors hover:bg-surface-hover"
              >
                <Palette className="h-3 w-3 text-[var(--morph-primary-fg)]" />
                <span className="truncate">Extract Tokens</span>
              </button>
              <button
                type="button"
                onClick={() => onLensAuditSection?.(lensActionCard)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2 py-1.5 text-[11px] font-medium text-ink transition-colors hover:bg-surface-hover"
              >
                <ShieldCheck className="h-3 w-3 text-amber-400" />
                <span className="truncate">Audit Section</span>
              </button>
              <button
                type="button"
                onClick={() => onLensTweakInStudio?.(lensActionCard)}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition-colors ${
                  onLensReviewSection
                    ? 'border border-surface-border bg-surface-sc-high text-ink hover:bg-surface-hover'
                    : 'bg-primary text-white hover:bg-primary-hover'
                }`}
              >
                <SlidersHorizontal className="h-3 w-3" />
                <span className="truncate">Tweak in Studio</span>
              </button>
              {onLensReviewSection && (
                <button
                  type="button"
                  onClick={() => onLensReviewSection(lensActionCard)}
                  className="col-span-2 inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#2563EB] px-2 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#1D4ED8]"
                >
                  <Sparkles className="h-3 w-3" />
                  <span className="truncate">Review Section</span>
                </button>
              )}
            </div>
          </div>
        </>
        );
      })()}

      {/* 3. Audit issue numbered pins & active locate frame */}
      {!scanning && showAuditPins && (
        <>
          {activeRect && (
            <div
              className="fixed left-0 top-0 rounded-lg border-2 border-amber-400 bg-amber-400/10 transition-[transform,opacity] duration-100"
              style={{
                transform: `translate3d(${Math.round(activeRect.left - 3)}px, ${Math.round(activeRect.top - 3)}px, 0)`,
                width: activeRect.width + 6,
                height: activeRect.height + 6,
              }}
            />
          )}

          {auditIssues.map((issue, idx) => {
            const hasLive = Object.prototype.hasOwnProperty.call(liveAuditRects, issue.id);
            const rect = hasLive ? liveAuditRects[issue.id] : issue.rect;
            if (!rect) return null;
            if (!isRectInViewport(rect, window.innerWidth, window.innerHeight)) return null;
            const isSelected = issue.id === activeAuditIssueId;
            const liveEl = issue.vreId ? safeQueryVreElement(issue.vreId) : null;
            const isFixedTarget =
              liveEl !== null && typeof window !== 'undefined'
                ? window.getComputedStyle(liveEl).position === 'fixed'
                : false;
            const { top: badgeTop, left: badgeLeft } = computeAuditPinPosition(
              rect,
              window.innerWidth,
              window.innerHeight,
              isFixedTarget
            );
            return (
              <button
                key={issue.id}
                type="button"
                onClick={() => onSelectAuditPin(issue)}
                title={`${issue.title} — ${issue.detail}`}
                style={{
                  top: badgeTop,
                  left: badgeLeft,
                }}
                className={`pointer-events-auto fixed flex h-6 min-w-[24px] items-center justify-center rounded-[8px] border border-white/90 px-1 font-mono text-[11px] font-semibold tabular-nums text-white shadow-md transition-transform duration-[120ms] hover:scale-105 ${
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

      {/* 4. Keyboard focus / tab-order overlay */}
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
          {resolvedFocusNodes.map((node) => {
            if (!isRectInViewport(node.rect, window.innerWidth, window.innerHeight)) return null;
            return (
              <div
                key={`tab-pin-${node.vreId}`}
                title={`Tab #${node.order}: ${node.label}`}
                style={{
                  top: Math.max(6, node.rect.top - 8),
                  left: Math.max(6, node.rect.right - 14),
                }}
                className="fixed flex h-5 min-w-[22px] items-center justify-center rounded-full border border-white bg-sky-600 px-1 font-mono text-[11px] font-bold text-white shadow-md tabular-nums"
              >
                T{node.order}
              </div>
            );
          })}
        </>
      )}

      {/* 4b. Deterministic Attention Heatmap Overlay (red → amber → cool radial field) */}
      {!scanning && showAttentionHeatmap && attentionHeatmap && attentionHeatmap.nodes.length > 0 && (
        <div
          aria-hidden="true"
          data-morph-attention-heatmap="true"
          className="pointer-events-none fixed inset-0 overflow-hidden"
        >
          {/* Cool atmospheric veil so thermal blobs read cleanly on both dark & light sites */}
          <div
            className="fixed inset-0"
            style={{
              background: isLight
                ? 'rgba(15, 23, 42, 0.14)'
                : 'rgba(2, 6, 23, 0.24)',
            }}
          />
          {attentionHeatmap.nodes.map((node) => {
            const cx = node.rect.left + node.rect.width / 2;
            const cy = node.rect.top + node.rect.height / 2;
            const radius = Math.max(72, Math.min(240, Math.max(node.rect.width, node.rect.height) * 0.95));
            const intensity = Math.max(0.25, Math.min(1, node.score / 85));
            const grad =
              node.score >= 66
                ? `radial-gradient(circle closest-side, rgba(239,68,68,${(0.54 * intensity).toFixed(2)}) 0%, rgba(245,158,11,${(0.32 * intensity).toFixed(2)}) 45%, rgba(56,189,248,${(0.1 * intensity).toFixed(2)}) 75%, transparent 100%)`
                : node.score >= 46
                  ? `radial-gradient(circle closest-side, rgba(245,158,11,${(0.42 * intensity).toFixed(2)}) 0%, rgba(250,204,21,${(0.2 * intensity).toFixed(2)}) 45%, rgba(56,189,248,${(0.1 * intensity).toFixed(2)}) 75%, transparent 100%)`
                  : `radial-gradient(circle closest-side, rgba(56,189,248,${(0.28 * intensity).toFixed(2)}) 0%, rgba(37,99,235,${(0.1 * intensity).toFixed(2)}) 58%, transparent 100%)`;

            return (
              <div
                key={`heat-${node.vreId}`}
                style={{
                  position: 'fixed',
                  left: Math.round(cx - radius),
                  top: Math.round(cy - radius),
                  width: Math.round(radius * 2),
                  height: Math.round(radius * 2),
                  background: grad,
                  borderRadius: '9999px',
                }}
              />
            );
          })}
          {/* Crisp callout rings on primary CTA and competing Von Restorff hotspot */}
          {[attentionHeatmap.finding.primaryCta, attentionHeatmap.finding.competingElement]
            .filter((n): n is NonNullable<typeof n> => Boolean(n))
            .map((node) => {
              const isCompeting = node.isSecondaryCompeting;
              return (
                <div
                  key={`heat-ring-${node.vreId}`}
                  style={{
                    top: node.rect.top - 3,
                    left: node.rect.left - 3,
                    width: node.rect.width + 6,
                    height: node.rect.height + 6,
                  }}
                  className={`fixed rounded-[12px] border border-dashed ${
                    isCompeting
                      ? 'border-rose-400/80 bg-rose-500/[0.06]'
                      : 'border-emerald-400/80 bg-emerald-500/[0.06]'
                  }`}
                >
                  <span
                    className={`absolute left-0 -top-6 inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 font-mono text-[11px] font-semibold text-white shadow-md tabular-nums ${
                      isCompeting ? 'bg-rose-600' : 'bg-emerald-600'
                    }`}
                  >
                    <span>{isCompeting ? 'Competitor' : 'Primary CTA'}</span>
                    <span>{Math.round(node.score)}</span>
                  </span>
                </div>
              );
            })}
          {/* Compact heatmap legend pill */}
          <div
            data-morph-ignore="true"
            className="morph-pill-surface fixed bottom-5 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full px-3 py-1 text-[11px] font-medium text-ink shadow-lg"
          >
            <span>Cool</span>
            <span
              className="h-2 w-20 rounded-full"
              style={{
                background: 'linear-gradient(90deg, #38BDF8 0%, #F59E0B 55%, #EF4444 100%)',
              }}
            />
            <span>Peak</span>
            <span className="font-mono text-[11px] text-ink-subtle tabular-nums">
              {attentionHeatmap.elapsedMs}ms
            </span>
          </div>
        </div>
      )}

      {/* 5. List hover highlight */}
      {!scanning && !pickMode && !lensActionCard && hoverTarget && liveHoverRect && (
        <div
          aria-hidden="true"
          data-morph-hover-highlight={hoverTarget.vreId}
          className="pointer-events-none fixed left-0 top-0 rounded-md border-[1.5px] border-dashed border-primary bg-primary/[0.06] transition-[transform,opacity] duration-75"
          style={{
            transform: `translate3d(${Math.round(liveHoverRect.left - 2)}px, ${Math.round(liveHoverRect.top - 2)}px, 0)`,
            width: liveHoverRect.width + 4,
            height: liveHoverRect.height + 4,
          }}
        >
          <div
            className={`absolute left-0 inline-flex max-w-[260px] items-center gap-1.5 whitespace-nowrap rounded-md bg-primary px-2 py-0.5 text-[11px] font-medium text-white shadow-md ${
              computeTagPlacement(liveHoverRect, window.innerHeight) === 'below'
                ? 'top-full mt-1'
                : 'bottom-full mb-1'
            }`}
          >
            <span className="truncate font-semibold">{hoverTarget.label}</span>
            {hoverTarget.meta && (
              <span className="shrink-0 font-mono text-[11px] text-white/85 tabular-nums">
                {hoverTarget.meta}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
