import React, { useRef, useState } from 'react';
import {
  Activity,
  ChevronDown,
  ChevronUp,
  Circle,
  Clock,
  Copy,
  Diamond,
  Eye,
  Maximize2,
  Move,
  MoveHorizontal,
  MoveVertical,
  Play,
  Plus,
  RotateCcw,
  RotateCw,
  ScrollText,
  Sparkles,
  Timer,
  Trash2,
  Wind,
  Zap,
} from 'lucide-react';
import type { KeyframeStop, MotionSpec, MotionTrigger, PointerEffect, ScrollConfig, SpringConfig, StaggerConfig } from '../../types/editor';
import { EASING_PRESETS, buildCssScrollHint, buildFramerMotionHint } from '../../utils/jsonCompiler';
import { sampleSpringCurve } from '../../utils/spring';

interface KeyframeDrawerProps {
  componentName: string;
  dockSide: 'left' | 'center' | 'right';
  showLayers: boolean;
  compactMode: boolean;
  motionSpec: MotionSpec | null;
  playhead: number;
  isRecording: boolean;
  liveScrollPreview: boolean;
  onPlayheadChange: (offset: number) => void;
  onToggleRecord: () => void;
  onToggleLiveScroll: () => void;
  onSetPointerEffect?: (effect: PointerEffect) => void;
  onPreviewStagger?: (stagger: StaggerConfig, spec: MotionSpec) => void;
  onChange: (spec: MotionSpec) => void;
  onPreview: (spec: MotionSpec) => void;
  onScrub: (spec: MotionSpec, progress: number | null) => void;
  onClose: () => void;
}

const DEFAULT_KEYFRAMES: KeyframeStop[] = [
  { offset: 0, translateX: 0, translateY: 24, scale: 0.96, rotate: 0, opacity: 0, blur: 0 },
  { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
];

const MOTION_PRESETS: Array<{ label: string; trigger: MotionTrigger; keyframes: KeyframeStop[] }> = [
  {
    label: 'Scroll Parallax',
    trigger: 'onScroll',
    keyframes: [
      { offset: 0, translateX: 0, translateY: 48, scale: 1, rotate: 0, opacity: 1, blur: 0 },
      { offset: 1, translateX: 0, translateY: -48, scale: 1, rotate: 0, opacity: 1, blur: 0 },
    ],
  },
  {
    label: 'Reveal & Scale',
    trigger: 'onScroll',
    keyframes: [
      { offset: 0, translateX: 0, translateY: 32, scale: 0.9, rotate: 0, opacity: 0, blur: 0 },
      { offset: 0.5, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
      { offset: 1, translateX: 0, translateY: -12, scale: 1, rotate: 0, opacity: 1, blur: 0 },
    ],
  },
  {
    label: 'Blur-to-Sharp',
    trigger: 'onScroll',
    keyframes: [
      { offset: 0, translateX: 0, translateY: 16, scale: 0.98, rotate: 0, opacity: 0, blur: 8 },
      { offset: 0.45, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
      { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
    ],
  },
  {
    label: 'Sticky Spin',
    trigger: 'onScroll',
    keyframes: [
      { offset: 0, translateX: 0, translateY: 0, scale: 0.9, rotate: 0, opacity: 1, blur: 0 },
      { offset: 1, translateX: 0, translateY: 0, scale: 1.05, rotate: 180, opacity: 1, blur: 0 },
    ],
  },
  {
    label: 'Hover Lift + Glow',
    trigger: 'onHover',
    keyframes: [
      { offset: 0, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
      { offset: 1, translateX: 0, translateY: -6, scale: 1.02, rotate: 0, opacity: 1, blur: 0, boxShadow: '0 16px 32px rgba(99, 102, 241, 0.25)' },
    ],
  },
  {
    label: 'Hero Cascade',
    trigger: 'onMount',
    keyframes: [
      { offset: 0, translateX: 0, translateY: 28, scale: 0.97, rotate: 0, opacity: 0, blur: 4 },
      { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
    ],
  },
  {
    label: 'Bento Pop-In',
    trigger: 'inView',
    keyframes: [
      { offset: 0, translateX: 0, translateY: 16, scale: 0.88, rotate: 0, opacity: 0, blur: 0 },
      { offset: 1, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
    ],
  },
  {
    label: 'Smooth Marquee',
    trigger: 'onMount',
    keyframes: [
      { offset: 0, translateX: 40, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
      { offset: 1, translateX: -40, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 },
    ],
  },
];

function parseBezier(easing: string): [number, number, number, number] {
  const m = easing.match(/cubic-bezier\(\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*,\s*([\d.-]+)\s*\)/);
  if (m) return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), parseFloat(m[4])];
  return [0, 0, 1, 1];
}

const EasingCurvePreview: React.FC<{ easing: string }> = ({ easing }) => {
  const [x1, y1, x2, y2] = parseBezier(easing);
  const sx = (v: number) => 4 + v * 20;
  const sy = (v: number) => 24 - v * 20;
  const d = `M ${sx(0)} ${sy(0)} C ${sx(x1)} ${sy(y1)}, ${sx(x2)} ${sy(y2)}, ${sx(1)} ${sy(1)}`;
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" className="shrink-0 rounded-md bg-surface-input p-0.5">
      <line x1="4" y1="24" x2="24" y2="4" stroke="currentColor" strokeOpacity="0.15" strokeWidth="1" />
      <path d={d} fill="none" stroke="#0d99ff" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
};

const SpringCurvePreview: React.FC<{ spring: SpringConfig }> = ({ spring }) => {
  const { samples } = sampleSpringCurve(spring.stiffness, spring.damping, spring.mass, 20);
  const d = samples
    .map((s, idx) => {
      const x = 3 + s.offset * 22;
      const y = 23 - Math.min(1.25, Math.max(-0.2, s.value)) * 16;
      return `${idx === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${y.toFixed(1)}`;
    })
    .join(' ');
  return (
    <svg width="28" height="28" viewBox="0 0 28 28" className="shrink-0 rounded-md bg-surface-input p-0.5">
      <line x1="3" y1="7" x2="25" y2="7" stroke="currentColor" strokeOpacity="0.18" strokeDasharray="2 2" strokeWidth="1" />
      <path d={d} fill="none" stroke="#8b5cf6" strokeWidth="1.75" strokeLinecap="round" />
    </svg>
  );
};

export const KeyframeDrawer: React.FC<KeyframeDrawerProps> = ({
  componentName,
  dockSide,
  showLayers,
  compactMode,
  motionSpec,
  playhead,
  isRecording,
  liveScrollPreview,
  onPlayheadChange,
  onToggleRecord,
  onToggleLiveScroll,
  onSetPointerEffect,
  onPreviewStagger,
  onChange,
  onPreview,
  onScrub,
  onClose,
}) => {
  const [collapsed, setCollapsed] = useState(false);
  const trackRef = useRef<HTMLDivElement | null>(null);

  const spec: MotionSpec = motionSpec ?? {
    trigger: 'onScroll',
    duration_ms: 450,
    delay_ms: 0,
    easing: EASING_PRESETS[0].value,
    keyframes: DEFAULT_KEYFRAMES,
    scrollConfig: { mode: 'view', startOffset: 'start end', endOffset: 'end start', scrub: true },
    framer_motion_hint: '',
  };

  const sortedFrames = spec.keyframes.slice().sort((a, b) => a.offset - b.offset);
  const nearestStop =
    sortedFrames.reduce(
      (best, cur) => (Math.abs(cur.offset - playhead) < Math.abs(best.offset - playhead) ? cur : best),
      sortedFrames[0]
    );

  const emitUpdate = (next: MotionSpec) => {
    const withHints: MotionSpec = {
      ...next,
      framer_motion_hint: buildFramerMotionHint(next),
      css_scroll_hint: buildCssScrollHint(next),
    };
    onChange(withHints);
    return withHints;
  };

  const updateScrollConfig = (patch: Partial<ScrollConfig>) => {
    const current: ScrollConfig = spec.scrollConfig ?? {
      mode: 'view',
      startOffset: 'start end',
      endOffset: 'end start',
      scrub: true,
    };
    emitUpdate({ ...spec, scrollConfig: { ...current, ...patch } });
  };

  const addKeyframeAtPlayhead = () => {
    const rounded = Number(playhead.toFixed(2));
    if (sortedFrames.some((k) => Math.abs(k.offset - rounded) < 0.02)) return;
    const prev = [...sortedFrames].reverse().find((k) => k.offset < rounded) ?? sortedFrames[0];
    const next = sortedFrames.find((k) => k.offset > rounded) ?? sortedFrames[sortedFrames.length - 1];
    const span = next && prev && next.offset !== prev.offset ? (rounded - prev.offset) / (next.offset - prev.offset) : 0;
    const lerp = (a: number, b: number) => Number((a + (b - a) * span).toFixed(2));
    const base: KeyframeStop = prev && next
      ? {
          offset: rounded,
          translateX: Math.round(lerp(prev.translateX, next.translateX)),
          translateY: Math.round(lerp(prev.translateY, next.translateY)),
          scale: lerp(prev.scale, next.scale),
          rotate: Math.round(lerp(prev.rotate, next.rotate)),
          opacity: lerp(prev.opacity, next.opacity),
          blur: Math.round(lerp(prev.blur ?? 0, next.blur ?? 0)),
        }
      : { offset: rounded, translateX: 0, translateY: 0, scale: 1, rotate: 0, opacity: 1, blur: 0 };
    const nextFrames = [...spec.keyframes, base].sort((a, b) => a.offset - b.offset);
    const updated = emitUpdate({ ...spec, keyframes: nextFrames });
    onScrub(updated, rounded);
  };

  const updateActiveStop = (patch: Partial<KeyframeStop>) => {
    const nextFrames = spec.keyframes.map((k) =>
      k.offset === nearestStop.offset ? { ...k, ...patch } : k
    );
    const updated = emitUpdate({ ...spec, keyframes: nextFrames });
    onScrub(updated, nearestStop.offset);
  };

  const removeStop = (offset: number) => {
    if (spec.keyframes.length <= 2) return;
    const nextFrames = spec.keyframes.filter((k) => k.offset !== offset);
    const updated = emitUpdate({ ...spec, keyframes: nextFrames });
    onPlayheadChange(nextFrames[0].offset);
    onScrub(updated, nextFrames[0].offset);
  };

  const handleRulerMouseDown = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest('button[data-diamond="true"]')) return;
    e.preventDefault();
    const updateFromClientX = (clientX: number) => {
      if (!trackRef.current) return;
      const r = trackRef.current.getBoundingClientRect();
      const t = Math.max(0, Math.min(1, (clientX - r.left) / Math.max(1, r.width)));
      const rounded = Number(t.toFixed(2));
      onPlayheadChange(rounded);
      onScrub(spec, rounded);
    };
    updateFromClientX(e.clientX);
    const onMove = (ev: MouseEvent) => updateFromClientX(ev.clientX);
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const startDiamondDrag = (origOffset: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onPlayheadChange(origOffset);
    onScrub(spec, origOffset);

    let currentOffset = origOffset;
    const onMove = (ev: MouseEvent) => {
      if (!trackRef.current) return;
      const r = trackRef.current.getBoundingClientRect();
      const t = Number(Math.max(0, Math.min(1, (ev.clientX - r.left) / Math.max(1, r.width))).toFixed(2));
      if (t === currentOffset) return;
      const nextFrames = spec.keyframes.map((k) => (k.offset === currentOffset ? { ...k, offset: t } : k));
      currentOffset = t;
      onPlayheadChange(t);
      const updated = emitUpdate({ ...spec, keyframes: nextFrames });
      onScrub(updated, t);
    };
    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  const isScrollMode = spec.trigger === 'onScroll';

  const lanes = [
    {
      label: 'Position',
      Icon: Move,
      hasValue: (kf: KeyframeStop) => kf.translateX !== 0 || kf.translateY !== 0,
    },
    {
      label: 'Scale / Rot',
      Icon: Maximize2,
      hasValue: (kf: KeyframeStop) => kf.scale !== 1 || kf.rotate !== 0,
    },
    {
      label: 'Opacity / Blur',
      Icon: Eye,
      hasValue: (kf: KeyframeStop) => kf.opacity !== 1 || (kf.blur ?? 0) > 0,
    },
  ];

  const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
  const inspectorInset = compactMode ? 242 : window.innerWidth >= 1440 ? 314 : 294;
  const leftPx = isMobile ? 8 : dockSide === 'left' ? inspectorInset : showLayers ? 244 : 16;
  const rightPx = isMobile ? 8 : dockSide === 'right' ? inspectorInset : 16;

  return (
    <div
      style={{ left: leftPx, right: rightPx }}
      className="morph-surface morph-enter pointer-events-auto fixed bottom-[64px] z-[2147483645] mx-auto max-h-[54vh] max-w-4xl overflow-y-auto rounded-xl border border-surface-border bg-surface/95 text-ink backdrop-blur-md sm:bottom-[68px]"
    >
      {/* Live Scroll-Range Viewport Threshold Lines */}
      {isScrollMode && liveScrollPreview && (
        <div className="pointer-events-none fixed inset-x-0 top-0 z-[2147483639]">
          <div className="fixed inset-x-0 top-[15%] border-t border-dashed border-figma-green/60">
            <span className="ml-3 rounded bg-figma-green/80 px-1.5 py-0.5 font-mono text-[9px] text-white">
              Scroll End ({spec.scrollConfig?.endOffset ?? 'end start'})
            </span>
          </div>
          <div className="fixed inset-x-0 bottom-[18%] border-t border-dashed border-figma-blue/60">
            <span className="ml-3 rounded bg-figma-blue/80 px-1.5 py-0.5 font-mono text-[9px] text-white">
              Scroll Start ({spec.scrollConfig?.startOffset ?? 'start end'})
            </span>
          </div>
        </div>
      )}

      {/* Header Transport Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-surface-border px-3.5 py-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-figma-violet" />
          <span className="text-[11px] font-semibold text-ink">Animation Layer</span>
          <span className="rounded bg-figma-violet/15 px-1.5 py-0.5 font-mono text-[10px] text-figma-violet">
            &lt;{componentName} /&gt;
          </span>

          <select
            value=""
            onChange={(e) => {
              const preset = MOTION_PRESETS.find((p) => p.label === e.target.value);
              if (!preset) return;
              const updated = emitUpdate({
                ...spec,
                trigger: preset.trigger,
                keyframes: preset.keyframes,
              });
              onPlayheadChange(0);
              onScrub(updated, 0);
            }}
            className="rounded-md bg-surface-input px-2 py-0.5 text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
          >
            <option value="" disabled>
              Presets...
            </option>
            {MOTION_PRESETS.map((p) => (
              <option key={p.label} value={p.label} className="bg-surface text-ink">
                {p.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleRecord}
            title="Auto-Key Record: scrub playhead then drag element on canvas"
            className={`flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold transition ${
              isRecording ? 'bg-figma-red text-white shadow-sm' : 'bg-surface-input text-ink-muted hover:text-ink'
            }`}
          >
            <Circle
              className={`h-2.5 w-2.5 ${isRecording ? 'animate-pulse fill-current' : 'fill-figma-red text-figma-red'}`}
            />
            <span>{isRecording ? 'Recording' : 'Rec'}</span>
          </button>

          {isScrollMode && (
            <button
              type="button"
              onClick={onToggleLiveScroll}
              title="Scroll the webpage to preview scroll-linked animation live"
              className={`flex items-center gap-1 rounded-md px-2 py-1 text-[10px] font-semibold transition ${
                liveScrollPreview
                  ? 'bg-figma-green text-white shadow-sm'
                  : 'bg-surface-input text-ink-muted hover:text-ink'
              }`}
            >
              <ScrollText className="h-3 w-3" />
              <span>{liveScrollPreview ? 'Scroll Live' : 'Test Scroll'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              const hint = spec.framer_motion_hint || buildFramerMotionHint(spec);
              navigator.clipboard.writeText(`<motion.div ${hint} />`);
            }}
            title="Copy Framer Motion JSX props"
            className="rounded-md bg-surface-input p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            <Copy className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => emitUpdate({ ...spec, keyframes: DEFAULT_KEYFRAMES })}
            title="Reset keyframes to default"
            className="rounded-md bg-surface-input p-1.5 text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => onPreview(spec)}
            className="flex items-center gap-1 rounded-md bg-figma-blue px-2.5 py-1 text-[10px] font-semibold text-white transition hover:bg-figma-blueHover"
          >
            <Play className="h-2.5 w-2.5 fill-current" />
            Play
          </button>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            className="rounded p-1 text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            {collapsed ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              onScrub(spec, null);
              onClose();
            }}
            className="rounded px-2 py-0.5 text-[10px] text-ink-muted hover:bg-surface-hover hover:text-ink"
          >
            Close
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="space-y-2.5 p-3">
          {/* Trigger & Timing / Scroll Controls + Easing Curve */}
          <div className="grid grid-cols-4 gap-2">
            <label className="flex flex-col gap-1">
              <span className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-ink-subtle">
                <Zap className="h-2.5 w-2.5" /> Trigger
              </span>
              <select
                value={spec.trigger}
                onChange={(e) => emitUpdate({ ...spec, trigger: e.target.value as MotionTrigger })}
                className="rounded-md bg-surface-input px-2 py-1 text-[11px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
              >
                <option value="onScroll">onScroll (Scrub)</option>
                <option value="onMount">onMount</option>
                <option value="onHover">onHover</option>
                <option value="onClick">onClick</option>
                <option value="inView">inView</option>
              </select>
            </label>

            {isScrollMode ? (
              <>
                <label className="flex flex-col gap-1">
                  <span className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-ink-subtle">
                    <ScrollText className="h-2.5 w-2.5" /> Scroll Target
                  </span>
                  <select
                    value={spec.scrollConfig?.mode ?? 'view'}
                    onChange={(e) => updateScrollConfig({ mode: e.target.value as 'view' | 'page' })}
                    className="rounded-md bg-surface-input px-2 py-1 text-[11px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                  >
                    <option value="view">Element in View</option>
                    <option value="page">Full Page Scroll</option>
                  </select>
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[9px] uppercase tracking-wider text-ink-subtle">Range Start</span>
                  <input
                    type="text"
                    value={spec.scrollConfig?.startOffset ?? 'start end'}
                    onChange={(e) => updateScrollConfig({ startOffset: e.target.value })}
                    className="rounded-md bg-surface-input px-2 py-1 font-mono text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-[9px] uppercase tracking-wider text-ink-subtle">Range End</span>
                  <input
                    type="text"
                    value={spec.scrollConfig?.endOffset ?? 'end start'}
                    onChange={(e) => updateScrollConfig({ endOffset: e.target.value })}
                    className="rounded-md bg-surface-input px-2 py-1 font-mono text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                  />
                </label>
              </>
            ) : (
              <>
                <label className="flex flex-col gap-1">
                  <span className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-ink-subtle">
                    <Timer className="h-2.5 w-2.5" /> Duration
                  </span>
                  <input
                    type="number"
                    min={50}
                    step={50}
                    value={spec.duration_ms}
                    onChange={(e) => emitUpdate({ ...spec, duration_ms: Math.max(50, Number(e.target.value) || 350) })}
                    className="rounded-md bg-surface-input px-2 py-1 font-mono text-[11px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                  />
                </label>
                <label className="flex flex-col gap-1">
                  <span className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-ink-subtle">
                    <Clock className="h-2.5 w-2.5" /> Delay
                  </span>
                  <input
                    type="number"
                    min={0}
                    step={50}
                    value={spec.delay_ms}
                    onChange={(e) => emitUpdate({ ...spec, delay_ms: Math.max(0, Number(e.target.value) || 0) })}
                    className="rounded-md bg-surface-input px-2 py-1 font-mono text-[11px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                  />
                </label>
                <div className="flex flex-col gap-1">
                  <span className="flex items-center gap-1 text-[9px] uppercase tracking-wider text-ink-subtle">
                    <Activity className="h-2.5 w-2.5" /> Easing
                  </span>
                  <div className="flex items-center gap-1.5">
                    {spec.spring?.enabled ? (
                      <SpringCurvePreview spring={spec.spring} />
                    ) : (
                      <EasingCurvePreview easing={spec.easing} />
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const nextEnabled = !spec.spring?.enabled;
                        const springCfg: SpringConfig = spec.spring ?? {
                          enabled: true,
                          stiffness: 280,
                          damping: 24,
                          mass: 1,
                        };
                        const nextSpring = { ...springCfg, enabled: nextEnabled };
                        const settled = nextEnabled
                          ? sampleSpringCurve(nextSpring.stiffness, nextSpring.damping, nextSpring.mass).durationMs
                          : spec.duration_ms;
                        emitUpdate({ ...spec, spring: nextSpring, duration_ms: settled });
                      }}
                      title="Toggle Cubic-Bezier vs Spring Physics"
                      className={`rounded px-1.5 py-1 text-[9px] font-semibold ${
                        spec.spring?.enabled ? 'bg-figma-violet text-white' : 'bg-surface-input text-ink-muted'
                      }`}
                    >
                      {spec.spring?.enabled ? 'Spring' : 'Cubic'}
                    </button>
                    {!spec.spring?.enabled && (
                      <select
                        value={spec.easing}
                        onChange={(e) => emitUpdate({ ...spec, easing: e.target.value })}
                        className="min-w-0 flex-1 rounded-md bg-surface-input px-1.5 py-1 text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                      >
                        {EASING_PRESETS.map((p) => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>
                </div>
              </>
            )}
          </div>

          {/* Dynamic Physics, Stagger & Pointer Row */}
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-surface-border bg-surface-elevated/60 px-2.5 py-1.5 text-[10px]">
            {spec.spring?.enabled && (
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] font-semibold text-figma-violet">Spring</span>
                {(
                  [
                    { label: 'K', key: 'stiffness', val: spec.spring.stiffness, step: 20, min: 40 },
                    { label: 'D', key: 'damping', val: spec.spring.damping, step: 2, min: 4 },
                    { label: 'M', key: 'mass', val: spec.spring.mass, step: 0.2, min: 0.2 },
                  ] as const
                ).map((f) => (
                  <label key={f.key} className="flex items-center gap-1 rounded bg-surface-input px-1.5 py-0.5">
                    <span className="text-[9px] text-ink-subtle">{f.label}</span>
                    <input
                      type="number"
                      min={f.min}
                      step={f.step}
                      value={f.val}
                      onChange={(e) => {
                        const nextSpring: SpringConfig = {
                          ...(spec.spring as SpringConfig),
                          [f.key]: Math.max(f.min, Number(e.target.value) || f.min),
                        };
                        const settled = sampleSpringCurve(nextSpring.stiffness, nextSpring.damping, nextSpring.mass).durationMs;
                        emitUpdate({ ...spec, spring: nextSpring, duration_ms: settled });
                      }}
                      className="w-10 bg-transparent font-mono text-[10px] text-ink outline-none"
                    />
                  </label>
                ))}
              </div>
            )}

            <div className="flex items-center gap-1.5">
              <span className="text-[9px] font-semibold text-ink-subtle">Pointer</span>
              <select
                value={spec.pointerEffect ?? 'none'}
                onChange={(e) => {
                  const eff = e.target.value as PointerEffect;
                  emitUpdate({ ...spec, pointerEffect: eff });
                  onSetPointerEffect?.(eff);
                }}
                className="rounded bg-surface-input px-1.5 py-0.5 text-[10px] text-ink outline-none"
              >
                <option value="none">None</option>
                <option value="tilt-3d">3D Tilt</option>
                <option value="magnetic">Magnetic Pull</option>
                <option value="spotlight">Cursor Spotlight</option>
              </select>
            </div>

            <div className="ml-auto flex items-center gap-1.5">
              <span className="text-[9px] font-semibold text-ink-subtle">Stagger</span>
              <input
                type="number"
                min={0}
                max={250}
                step={20}
                value={spec.stagger?.delayMs ?? 0}
                onChange={(e) => {
                  const delayMs = Math.max(0, Number(e.target.value) || 0);
                  emitUpdate({
                    ...spec,
                    stagger: { delayMs, direction: spec.stagger?.direction ?? 'first-to-last' },
                  });
                }}
                className="w-11 rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-ink outline-none"
                title="Stagger children delay (ms)"
              />
              <select
                value={spec.stagger?.direction ?? 'first-to-last'}
                onChange={(e) =>
                  emitUpdate({
                    ...spec,
                    stagger: {
                      delayMs: spec.stagger?.delayMs ?? 60,
                      direction: e.target.value as StaggerConfig['direction'],
                    },
                  })
                }
                className="rounded bg-surface-input px-1.5 py-0.5 text-[10px] text-ink outline-none"
              >
                <option value="first-to-last">First → Last</option>
                <option value="center-out">Center Out</option>
                <option value="random">Random</option>
              </select>
              {onPreviewStagger && (spec.stagger?.delayMs ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={() => onPreviewStagger(spec.stagger as StaggerConfig, spec)}
                  className="rounded bg-figma-violet px-2 py-0.5 text-[9px] font-semibold text-white hover:opacity-90"
                >
                  Wave
                </button>
              )}
            </div>
          </div>

          {/* Multi-Track NLE Layer Grid */}
          <div className="overflow-hidden rounded-lg border border-surface-border bg-surface-elevated">
            <div className="flex items-center justify-between border-b border-surface-border px-2.5 py-1 text-[10px]">
              <span className="font-mono text-ink-muted">
                Playhead: <strong className="text-figma-blue">{Math.round(playhead * 100)}%</strong>
                <span className="ml-2 text-ink-subtle">(Stop {Math.round(nearestStop.offset * 100)}%)</span>
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={addKeyframeAtPlayhead}
                  className="flex items-center gap-1 rounded bg-surface-input px-2 py-0.5 text-[10px] font-medium text-ink hover:bg-figma-blue hover:text-white"
                >
                  <Plus className="h-2.5 w-2.5" />
                  Add Key
                </button>
                {spec.keyframes.length > 2 && nearestStop.offset !== 0 && nearestStop.offset !== 1 && (
                  <button
                    type="button"
                    onClick={() => removeStop(nearestStop.offset)}
                    className="rounded p-1 text-figma-red hover:bg-figma-red/15"
                    title="Delete selected keyframe"
                  >
                    <Trash2 className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="flex">
              {/* Left Lane Labels */}
              <div className="w-28 shrink-0 divide-y divide-surface-border border-r border-surface-border bg-surface/60">
                <div className="h-5 px-2 text-[9px] font-medium leading-5 text-ink-subtle">Time</div>
                {lanes.map(({ label, Icon }) => (
                  <div key={label} className="flex h-6 items-center gap-1.5 px-2 text-[10px] text-ink-muted">
                    <Icon className="h-2.5 w-2.5 text-ink-subtle" />
                    <span className="truncate">{label}</span>
                  </div>
                ))}
              </div>

              {/* Right Scrubbable Ruler + 3 Property Lanes */}
              <div
                ref={trackRef}
                onMouseDown={handleRulerMouseDown}
                className="relative flex-1 cursor-ew-resize select-none"
              >
                {/* Playhead Line Across All Lanes */}
                <div
                  style={{ left: `${playhead * 100}%` }}
                  className="pointer-events-none absolute bottom-0 top-0 z-20 w-0.5 -translate-x-1/2 bg-figma-red"
                >
                  <div className="h-2 w-2 -translate-x-[3px] rounded-full bg-figma-red" />
                </div>

                {/* Time Ruler Row */}
                <div className="relative h-5 border-b border-surface-border bg-surface/40">
                  {[0, 0.25, 0.5, 0.75, 1].map((tick) => (
                    <span
                      key={tick}
                      style={
                        tick === 0
                          ? { left: 4 }
                          : tick === 1
                          ? { right: 4 }
                          : { left: `${tick * 100}%`, transform: 'translateX(-50%)' }
                      }
                      className="pointer-events-none absolute top-0.5 font-mono text-[8px] text-ink-subtle"
                    >
                      {Math.round(tick * 100)}%
                    </span>
                  ))}
                </div>

                {/* 3 Property Lanes */}
                {lanes.map((lane) => (
                  <div key={lane.label} className="relative h-6 border-b border-surface-border last:border-b-0">
                    <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px -translate-y-1/2 bg-surface-border/60" />
                    {sortedFrames.map((kf, idx) => {
                      const isSelected = kf.offset === nearestStop.offset;
                      const active = lane.hasValue(kf);
                      return (
                        <button
                          key={`${lane.label}-${kf.offset}-${idx}`}
                          type="button"
                          data-diamond="true"
                          onMouseDown={(e) => startDiamondDrag(kf.offset, e)}
                          style={{ left: `${kf.offset * 100}%` }}
                          title={`${lane.label} @ ${Math.round(kf.offset * 100)}%`}
                          className={`absolute top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded p-0.5 transition ${
                            isSelected
                              ? 'scale-125 text-figma-blue'
                              : active
                              ? 'text-figma-violet'
                              : 'text-ink-subtle/50 hover:text-ink-muted'
                          }`}
                        >
                          <Diamond className="h-2.5 w-2.5 fill-current" />
                        </button>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Active Keyframe Properties */}
          {nearestStop && (
            <div className="space-y-2">
              <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                {[
                  { label: 'X (px)', val: nearestStop.translateX, key: 'translateX', step: 1, Icon: MoveHorizontal },
                  { label: 'Y (px)', val: nearestStop.translateY, key: 'translateY', step: 1, Icon: MoveVertical },
                  { label: 'Scale', val: nearestStop.scale, key: 'scale', step: 0.05, Icon: Maximize2 },
                  { label: 'Rotate', val: nearestStop.rotate, key: 'rotate', step: 5, Icon: RotateCw },
                  { label: 'Opacity', val: nearestStop.opacity, key: 'opacity', step: 0.1, Icon: Eye },
                  { label: 'Blur (px)', val: nearestStop.blur ?? 0, key: 'blur', step: 1, Icon: Wind },
                ].map((field) => (
                  <label key={field.key} className="flex flex-col gap-0.5">
                    <span className="flex items-center gap-1 text-[9px] text-ink-subtle">
                      <field.Icon className="h-2.5 w-2.5" />
                      {field.label}
                    </span>
                    <input
                      type="number"
                      step={field.step}
                      value={field.val}
                      onChange={(e) => {
                        const num = Number(e.target.value);
                        updateActiveStop({
                          [field.key]:
                            field.key === 'opacity'
                              ? Math.min(1, Math.max(0, Number.isNaN(num) ? 1 : num))
                              : field.key === 'blur'
                              ? Math.max(0, Number.isNaN(num) ? 0 : num)
                              : Number.isNaN(num)
                              ? 0
                              : num,
                        });
                      }}
                      className="rounded-md bg-surface-input px-2 py-1 font-mono text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
                    />
                  </label>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                <div className="flex items-center gap-2">
                  <label className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1">
                    <span className="text-[9px] text-ink-subtle">Bg</span>
                    <input
                      type="color"
                      value={nearestStop.backgroundColor || '#6366f1'}
                      onChange={(e) => updateActiveStop({ backgroundColor: e.target.value })}
                      className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                    />
                    {nearestStop.backgroundColor && (
                      <button
                        type="button"
                        onClick={() => updateActiveStop({ backgroundColor: undefined })}
                        className="text-[9px] text-ink-subtle hover:text-ink"
                        title="Clear Bg color stop"
                      >
                        ×
                      </button>
                    )}
                  </label>
                  <label className="flex items-center gap-1.5 rounded-md bg-surface-input px-2 py-1">
                    <span className="text-[9px] text-ink-subtle">Text</span>
                    <input
                      type="color"
                      value={nearestStop.color || '#ffffff'}
                      onChange={(e) => updateActiveStop({ color: e.target.value })}
                      className="h-4 w-4 cursor-pointer border-0 bg-transparent p-0"
                    />
                    {nearestStop.color && (
                      <button
                        type="button"
                        onClick={() => updateActiveStop({ color: undefined })}
                        className="text-[9px] text-ink-subtle hover:text-ink"
                        title="Clear Text color stop"
                      >
                        ×
                      </button>
                    )}
                  </label>
                </div>
                <span className="text-[9px] text-ink-subtle">
                  Tip: Drag element on canvas to set A → B position for this stop
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
