import {
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { usePrefersReducedMotion } from '../../content/hooks/usePrefersReducedMotion';
import { cn, EASE_OUT_CSS, focusFirstIn } from '../../utils/uiHelpers';

export type WaveRevealType = 'vertical' | 'horizontal' | 'center';
export type WaveRevealStyle = 'fade' | 'radial';

export interface WaveRevealProps
  extends Omit<HTMLAttributes<HTMLDivElement>, 'children' | 'style' | 'onAnimationStart'> {
  /** The first screen, shown while `revealed` is false. */
  children: ReactNode;
  /** The screen the wave carries in when `revealed` turns true. */
  revealedContent: ReactNode;
  /** Which screen shows. Flip it to play the wave; flipping it back plays it again toward the first screen. */
  revealed: boolean;
  /** Shape of the wave front. Default: "vertical" */
  type?: WaveRevealType;
  /** How `revealedContent` enters: smooth opacity crossfade (default) or radial clip-path carried with the wave. */
  revealStyle?: WaveRevealStyle;
  /** Optional element the wave originates from. */
  sourceRef?: RefObject<HTMLElement | null>;
  /** Optional viewport-space origin `{ x, y }` used when `type="center"`. */
  origin?: { x: number; y: number } | null;
  /** Time the wave takes to cross the viewport, in seconds. Default: 0.8 */
  duration?: number;
  /** Colours of the wave and edge glow, any CSS colour. */
  colors?: string[];
  /** Preserved prop signature for compatibility (0 disables glow swell). */
  distortion?: number;
  /** Called when the wave completes, with the `revealed` value it carried in. */
  onRevealComplete?: (revealed: boolean) => void;
}

const DEFAULT_COLORS = ['#2563EB', '#38BDF8', '#10B981', '#60A5FA', '#34D399'];
const GATHER_MS = 120;
const LINGER_MS = 220;
const REDUCED_MS = 160;

function buildSweepGradient(
  colors: string[],
  type: WaveRevealType,
  originPct?: { x: number; y: number } | null
): string {
  const list = colors.length > 0 ? colors : DEFAULT_COLORS;
  const stops = list.join(', ');
  if (type === 'center') {
    const cx = originPct ? `${originPct.x.toFixed(1)}%` : '50%';
    const cy = originPct ? `${originPct.y.toFixed(1)}%` : '50%';
    return `radial-gradient(circle at ${cx} ${cy}, transparent 0%, ${list[0]}55 30%, ${list[1] ?? list[0]}78 52%, ${list[2] ?? list[0]}44 70%, transparent 100%)`;
  }
  const angle = type === 'horizontal' ? '90deg' : '180deg';
  return `linear-gradient(${angle}, transparent 0%, ${list[0]}55 24%, ${list[1] ?? list[0]}80 48%, rgba(255,255,255,0.78) 52%, ${list[2] ?? list[0]}66 64%, transparent 100%), linear-gradient(${type === 'horizontal' ? '180deg' : '90deg'}, ${stops})`;
}

export function WaveReveal({
  children,
  revealedContent,
  revealed,
  type = 'vertical',
  revealStyle = 'fade',
  sourceRef,
  origin = null,
  duration = 0.8,
  colors = DEFAULT_COLORS,
  distortion = 26,
  onRevealComplete,
  className,
  onPointerDownCapture,
  ...props
}: WaveRevealProps) {
  const reduce = usePrefersReducedMotion();
  const [shown, setShown] = useState(revealed);
  const [run, setRun] = useState<{ id: number; target: boolean } | null>(null);
  const [lastRevealed, setLastRevealed] = useState(revealed);

  if (revealed !== lastRevealed) {
    setLastRevealed(revealed);
    setRun((cur) => ({ id: (cur?.id ?? 0) + 1, target: revealed }));
  }

  const target = run ? run.target : shown;
  const stageRef = useRef<HTMLDivElement>(null);
  const layerRefs = useRef<(HTMLDivElement | null)[]>([null, null]);
  const bandRef = useRef<HTMLDivElement>(null);
  const crestRef = useRef<HTMLDivElement>(null);
  const rimRef = useRef<HTMLDivElement>(null);
  const gatherRef = useRef<HTMLDivElement>(null);
  const pressRef = useRef<{ x: number; y: number; at: number } | null>(null);
  const completeRef = useRef(onRevealComplete);
  const originRef = useRef(origin);
  const colorsRef = useRef(colors);

  useLayoutEffect(() => {
    completeRef.current = onRevealComplete;
    originRef.current = origin;
    colorsRef.current = colors;
  });

  useLayoutEffect(() => {
    if (!run) return;

    const stage = stageRef.current;
    const incoming = layerRefs.current[run.target ? 1 : 0];
    const outgoing = layerRefs.current[run.target ? 0 : 1];
    if (outgoing?.contains(document.activeElement)) {
      focusFirstIn(incoming);
    }

    const activeAnims: Animation[] = [];
    let cancelled = false;
    let timerId: number | null = null;

    const finish = () => {
      if (cancelled) return;
      setShown(run.target);
      setRun((cur) => (cur?.id === run.id ? null : cur));
      completeRef.current?.(run.target);
    };

    const runAnim = (el: HTMLElement | null, frames: Keyframe[], opts: KeyframeAnimationOptions) => {
      if (!el || typeof el.animate !== 'function') return null;
      const anim = el.animate(frames, opts);
      activeAnims.push(anim);
      return anim;
    };

    if (reduce) {
      if (incoming) {
        runAnim(incoming, [{ opacity: 0 }, { opacity: 1 }], {
          duration: REDUCED_MS,
          easing: 'linear',
          fill: 'forwards',
        });
      }
      if (outgoing) {
        runAnim(outgoing, [{ opacity: 1 }, { opacity: 0 }], {
          duration: REDUCED_MS,
          easing: 'linear',
          fill: 'forwards',
        });
      }
      timerId = window.setTimeout(finish, REDUCED_MS);
      return () => {
        cancelled = true;
        if (timerId !== null) window.clearTimeout(timerId);
        activeAnims.forEach((a) => a.cancel());
      };
    }

    const travelMs = Math.max(200, Math.round(duration * 1000));
    const totalMs = GATHER_MS + travelMs + LINGER_MS;
    const palette = colorsRef.current.length > 0 ? colorsRef.current : DEFAULT_COLORS;

    // Resolve wave origin from explicit `origin` (for center), `sourceRef`, recent press, or edge default
    const gatherEl = gatherRef.current;
    let originPx: { x: number; y: number } | null = null;
    let originPct: { x: number; y: number } | null = null;
    if (stage) {
      const rect = stage.getBoundingClientRect();
      let ox = type === 'horizontal' ? 0 : rect.width / 2;
      let oy = type === 'vertical' ? rect.height : rect.height / 2;
      const explicitOrigin = originRef.current;
      const src = sourceRef?.current;
      const press = pressRef.current;
      if (type === 'center' && explicitOrigin) {
        ox = Math.max(0, Math.min(rect.width, explicitOrigin.x - rect.left));
        oy = Math.max(0, Math.min(rect.height, explicitOrigin.y - rect.top));
      } else if (type !== 'center' && src) {
        const box = src.getBoundingClientRect();
        ox = box.left + box.width / 2 - rect.left;
        oy = box.top + box.height / 2 - rect.top;
      } else if (type !== 'center' && press && performance.now() - press.at < 1500) {
        ox = press.x - rect.left;
        oy = press.y - rect.top;
      }
      originPx = { x: ox, y: oy };
      originPct = {
        x: (ox / Math.max(1, rect.width)) * 100,
        y: (oy / Math.max(1, rect.height)) * 100,
      };
      pressRef.current = null;

      if (gatherEl) {
        gatherEl.style.left = `${ox}px`;
        gatherEl.style.top = `${oy}px`;

        runAnim(
          gatherEl,
          [
            { opacity: 0, transform: 'translate(-50%, -50%) scale(0.42)' },
            { opacity: 0.78, transform: 'translate(-50%, -50%) scale(1.18)', offset: 0.6 },
            { opacity: 0, transform: 'translate(-50%, -50%) scale(1.72)' },
          ],
          { duration: GATHER_MS + 180, easing: EASE_OUT_CSS, fill: 'forwards' }
        );
      }
    }

    // Subtle reveal scale swell on stage (disabled when distortion === 0)
    if (stage && distortion > 0) {
      runAnim(
        stage,
        [
          { transform: 'scale(1)' },
          { transform: 'scale(0.986)', offset: 0.18 },
          { transform: 'scale(1)' },
        ],
        { duration: GATHER_MS + Math.min(420, Math.round(travelMs * 0.6)), easing: EASE_OUT_CSS, fill: 'none' }
      );
    }

    // Travelling colour band with optional radial origin
    const bandEl = bandRef.current;
    if (bandEl) {
      if (type === 'center' && originPx && originPct) {
        bandEl.style.transformOrigin = `${originPx.x}px ${originPx.y}px`;
        bandEl.style.background = buildSweepGradient(palette, 'center', originPct);
      }
      const startTx = type === 'horizontal' ? 'translateX(-115%)' : type === 'center' ? 'scale(0.08)' : 'translateY(115%)';
      const endTx = type === 'horizontal' ? 'translateX(115%)' : type === 'center' ? 'scale(2.5)' : 'translateY(-115%)';
      runAnim(
        bandEl,
        [
          { transform: startTx, opacity: 0 },
          { opacity: distortion > 0 ? 0.62 : 0.36, offset: 0.14 },
          { opacity: distortion > 0 ? 0.56 : 0.32, offset: 0.7 },
          { transform: endTx, opacity: 0 },
        ],
        {
          duration: travelMs,
          delay: GATHER_MS * 0.65,
          easing: 'cubic-bezier(0.22, 0.08, 0.25, 1)',
          fill: 'forwards',
        }
      );
    }

    // Crisp chromatic leading crest highlight
    const crestEl = crestRef.current;
    if (crestEl) {
      if (type === 'center' && originPx) {
        crestEl.style.left = `${originPx.x}px`;
        crestEl.style.top = `${originPx.y}px`;
        crestEl.style.right = 'auto';
        crestEl.style.bottom = 'auto';
        crestEl.style.width = '280px';
        crestEl.style.height = '280px';
        crestEl.style.marginLeft = '-140px';
        crestEl.style.marginTop = '-140px';
      }
      const startTx = type === 'horizontal' ? 'translateX(-100vw)' : type === 'center' ? 'scale(0.12)' : 'translateY(100vh)';
      const endTx = type === 'horizontal' ? 'translateX(100vw)' : type === 'center' ? 'scale(6.2)' : 'translateY(-100vh)';
      runAnim(
        crestEl,
        [
          { transform: startTx, opacity: 0 },
          { opacity: distortion > 0 ? 0.95 : 0.72, offset: 0.12 },
          { opacity: distortion > 0 ? 0.78 : 0.52, offset: 0.72 },
          { transform: endTx, opacity: 0 },
        ],
        {
          duration: travelMs,
          delay: GATHER_MS * 0.65,
          easing: 'cubic-bezier(0.22, 0.08, 0.25, 1)',
          fill: 'forwards',
        }
      );
    }

    // Chromatic edge rim glow that lingers briefly and fades cleanly
    const rimEl = rimRef.current;
    if (rimEl && distortion > 0) {
      runAnim(
        rimEl,
        [
          { opacity: 0 },
          { opacity: 0.88, offset: 0.22 },
          { opacity: 0.48, offset: 0.62 },
          { opacity: 0 },
        ],
        {
          duration: travelMs + LINGER_MS,
          delay: GATHER_MS * 0.5,
          easing: 'ease-out',
          fill: 'forwards',
        }
      );
    }

    // Transition between children and revealedContent (opacity fade default, or radial clip-path carried with the wave)
    if (incoming) {
      if (revealStyle === 'radial') {
        const cx = originPct ? `${originPct.x.toFixed(1)}%` : '50%';
        const cy = originPct ? `${originPct.y.toFixed(1)}%` : '50%';
        runAnim(
          incoming,
          [
            { clipPath: `circle(0% at ${cx} ${cy})`, opacity: 0.92 },
            { clipPath: `circle(150% at ${cx} ${cy})`, opacity: 1 },
          ],
          {
            duration: travelMs,
            delay: GATHER_MS * 0.65,
            easing: 'cubic-bezier(0.22, 0.08, 0.25, 1)',
            fill: 'forwards',
          }
        );
      } else {
        runAnim(incoming, [{ opacity: 0 }, { opacity: 1 }], {
          duration: Math.round(travelMs * 0.52),
          delay: GATHER_MS,
          easing: 'ease-out',
          fill: 'forwards',
        });
      }
    }
    if (outgoing) {
      runAnim(outgoing, [{ opacity: 1 }, { opacity: 0 }], {
        duration: revealStyle === 'radial' ? Math.round(travelMs * 0.85) : Math.round(travelMs * 0.52),
        delay: GATHER_MS,
        easing: 'ease-out',
        fill: 'forwards',
      });
    }

    timerId = window.setTimeout(finish, totalMs);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      activeAnims.forEach((a) => a.cancel());
    };
  }, [run, type, revealStyle, sourceRef, duration, distortion, reduce]);

  const palette = colors.length > 0 ? colors : DEFAULT_COLORS;
  const sweepBg = buildSweepGradient(palette, type);
  const rimShadow = `inset 0 0 0 2px ${palette[0]}bb, inset 0 0 38px ${palette[1] ?? palette[0]}66, inset 0 0 84px ${palette[2] ?? palette[0]}38`;
  const gatherBg = `radial-gradient(circle, rgba(255,255,255,0.95) 0%, ${palette[0]}d8 26%, ${palette[1] ?? palette[0]}88 50%, ${palette[2] ?? palette[0]}33 68%, transparent 78%)`;

  const renderLayer = (index: 0 | 1, content: ReactNode) => {
    const isTarget = (index === 1) === target;
    const visible = isTarget || run !== null;
    return (
      <div
        ref={(node) => {
          layerRefs.current[index] = node;
          if (node) node.inert = !isTarget;
        }}
        aria-hidden={isTarget ? undefined : true}
        className={cn('[grid-area:1/1] min-w-0 w-full', !visible && 'invisible')}
      >
        {content}
      </div>
    );
  };

  const waveActive = run !== null && !reduce;

  return (
    <div
      className={cn('relative isolate overflow-hidden', className)}
      onPointerDownCapture={(event) => {
        pressRef.current = { x: event.clientX, y: event.clientY, at: performance.now() };
        onPointerDownCapture?.(event);
      }}
      {...props}
    >
      <div ref={stageRef} className="grid h-full w-full min-w-0 grid-cols-[minmax(0,1fr)]">
        {renderLayer(0, children)}
        {renderLayer(1, revealedContent)}
      </div>

      {waveActive && (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit]">
          {/* Soft blurred sweep ribbon */}
          <div
            ref={bandRef}
            className={cn(
              'absolute opacity-0',
              type === 'horizontal'
                ? 'inset-y-0 -left-1/4 w-1/2 blur-2xl'
                : type === 'center'
                  ? 'inset-0 rounded-full blur-2xl'
                  : 'inset-x-0 -top-1/4 h-1/2 blur-2xl'
            )}
            style={{ background: sweepBg, willChange: 'transform, opacity' }}
          />
          {/* Crisp luminous leading crest */}
          <div
            ref={crestRef}
            className={cn(
              'absolute opacity-0',
              type === 'horizontal'
                ? 'inset-y-0 left-1/2 w-[3px]'
                : type === 'center'
                  ? 'inset-[20%] rounded-full border-2'
                  : 'inset-x-0 top-1/2 h-[3px]'
            )}
            style={
              type === 'center'
                ? {
                    borderColor: palette[0],
                    boxShadow:
                      distortion > 0
                        ? `0 0 28px ${palette[1] ?? palette[0]}, inset 0 0 18px ${palette[2] ?? palette[0]}88`
                        : `0 0 14px ${palette[0]}66`,
                    willChange: 'transform, opacity',
                  }
                : {
                    background: `linear-gradient(${type === 'horizontal' ? '180deg' : '90deg'}, transparent, ${palette[0]}, #ffffff, ${palette[1] ?? palette[0]}, transparent)`,
                    boxShadow:
                      distortion > 0
                        ? `0 0 24px 4px ${palette[0]}88, 0 0 40px 2px ${palette[2] ?? palette[1] ?? palette[0]}55`
                        : `0 0 12px 2px ${palette[0]}55`,
                    willChange: 'transform, opacity',
                  }
            }
          />
          {/* Edge rim glow */}
          {distortion > 0 && (
            <div
              ref={rimRef}
              className="absolute inset-0 rounded-[inherit] opacity-0"
              style={{ boxShadow: rimShadow, willChange: 'opacity' }}
            />
          )}
          {/* Source gather pulse */}
          <div
            ref={gatherRef}
            className="absolute h-28 w-28 rounded-full opacity-0 blur-md"
            style={{ background: gatherBg, willChange: 'transform, opacity' }}
          />
        </div>
      )}
    </div>
  );
}
