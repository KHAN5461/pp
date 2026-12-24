import {
  type HTMLAttributes,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { EASE_OUT_CSS } from '../../lib/ease';
import { focusFirstIn } from '../../lib/focusable';
import { cn } from '../../lib/utils';

export type WaveRevealType = 'vertical' | 'horizontal' | 'center';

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
  /** Optional element the wave originates from. */
  sourceRef?: RefObject<HTMLElement | null>;
  /** Time the wave takes to cross the viewport, in seconds. Default: 1.6 */
  duration?: number;
  /** Colours of the wave and edge glow, any CSS colour. */
  colors?: string[];
  /** Preserved prop signature for compatibility (0 disables glow swell). */
  distortion?: number;
  /** Called when the wave completes, with the `revealed` value it carried in. */
  onRevealComplete?: (revealed: boolean) => void;
}

const DEFAULT_COLORS = ['#6366f1', '#38bdf8', '#a855f7', '#22d3ee', '#818cf8'];
const GATHER_MS = 320;
const LINGER_MS = 650;
const REDUCED_MS = 200;

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);
  return reduced;
}

function buildSweepGradient(colors: string[], type: WaveRevealType): string {
  const list = colors.length > 0 ? colors : DEFAULT_COLORS;
  const stops = list.join(', ');
  if (type === 'center') {
    return `radial-gradient(circle at 50% 50%, transparent 0%, ${list[0]}44 35%, ${list[1] ?? list[0]}66 55%, ${list[2] ?? list[0]}33 72%, transparent 100%)`;
  }
  const angle = type === 'horizontal' ? '90deg' : '180deg';
  return `linear-gradient(${angle}, transparent 0%, ${list[0]}55 24%, ${list[1] ?? list[0]}80 48%, rgba(255,255,255,0.72) 52%, ${list[2] ?? list[0]}66 64%, transparent 100%), linear-gradient(${type === 'horizontal' ? '180deg' : '90deg'}, ${stops})`;
}

export function WaveReveal({
  children,
  revealedContent,
  revealed,
  type = 'vertical',
  sourceRef,
  duration = 1.6,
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

  useLayoutEffect(() => {
    completeRef.current = onRevealComplete;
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

    const travelMs = Math.max(240, Math.round(duration * 1000));
    const totalMs = GATHER_MS + travelMs + LINGER_MS;

    // Position gather origin from sourceRef, recent pointer press, or default edge
    const gatherEl = gatherRef.current;
    if (gatherEl && stage) {
      const rect = stage.getBoundingClientRect();
      let ox = type === 'horizontal' ? 0 : rect.width / 2;
      let oy = type === 'vertical' ? rect.height : rect.height / 2;
      const src = sourceRef?.current;
      const press = pressRef.current;
      if (type !== 'center' && src) {
        const box = src.getBoundingClientRect();
        ox = box.left + box.width / 2 - rect.left;
        oy = box.top + box.height / 2 - rect.top;
      } else if (type !== 'center' && press && performance.now() - press.at < 1500) {
        ox = press.x - rect.left;
        oy = press.y - rect.top;
      }
      pressRef.current = null;
      gatherEl.style.left = `${ox}px`;
      gatherEl.style.top = `${oy}px`;

      runAnim(
        gatherEl,
        [
          { opacity: 0, transform: 'translate(-50%, -50%) scale(0.45)' },
          { opacity: 0.72, transform: 'translate(-50%, -50%) scale(1.15)', offset: 0.65 },
          { opacity: 0, transform: 'translate(-50%, -50%) scale(1.65)' },
        ],
        { duration: GATHER_MS + 220, easing: EASE_OUT_CSS, fill: 'forwards' }
      );
    }

    // Subtle reveal scale pull on stage
    if (stage && distortion > 0) {
      runAnim(
        stage,
        [
          { transform: 'scale(1)' },
          { transform: 'scale(0.985)', offset: 0.16 },
          { transform: 'scale(1)' },
        ],
        { duration: GATHER_MS + 480, easing: EASE_OUT_CSS, fill: 'none' }
      );
    }

    // Travelling colour band
    const bandEl = bandRef.current;
    if (bandEl) {
      const startTx = type === 'horizontal' ? 'translateX(-115%)' : type === 'center' ? 'scale(0.08)' : 'translateY(115%)';
      const endTx = type === 'horizontal' ? 'translateX(115%)' : type === 'center' ? 'scale(2.4)' : 'translateY(-115%)';
      runAnim(
        bandEl,
        [
          { transform: startTx, opacity: 0 },
          { opacity: distortion > 0 ? 0.56 : 0.36, offset: 0.14 },
          { opacity: distortion > 0 ? 0.52 : 0.32, offset: 0.72 },
          { transform: endTx, opacity: 0 },
        ],
        {
          duration: travelMs,
          delay: GATHER_MS * 0.7,
          easing: 'cubic-bezier(0.3, 0.1, 0.3, 1)',
          fill: 'forwards',
        }
      );
    }

    // Crisp leading crest highlight line
    const crestEl = crestRef.current;
    if (crestEl) {
      const startTx = type === 'horizontal' ? 'translateX(-100vw)' : type === 'center' ? 'scale(0.1)' : 'translateY(100vh)';
      const endTx = type === 'horizontal' ? 'translateX(100vw)' : type === 'center' ? 'scale(2.6)' : 'translateY(-100vh)';
      runAnim(
        crestEl,
        [
          { transform: startTx, opacity: 0 },
          { opacity: 0.9, offset: 0.12 },
          { opacity: 0.75, offset: 0.75 },
          { transform: endTx, opacity: 0 },
        ],
        {
          duration: travelMs,
          delay: GATHER_MS * 0.7,
          easing: 'cubic-bezier(0.3, 0.1, 0.3, 1)',
          fill: 'forwards',
        }
      );
    }

    // Edge rim glow that lingers after the sweep passes and fades smoothly
    const rimEl = rimRef.current;
    if (rimEl) {
      runAnim(
        rimEl,
        [
          { opacity: 0 },
          { opacity: 0.85, offset: 0.25 },
          { opacity: 0.5, offset: 0.65 },
          { opacity: 0 },
        ],
        {
          duration: travelMs + LINGER_MS,
          delay: GATHER_MS * 0.6,
          easing: 'ease-out',
          fill: 'forwards',
        }
      );
    }

    // Smooth opacity transition between children and revealedContent
    if (incoming) {
      runAnim(incoming, [{ opacity: 0 }, { opacity: 1 }], {
        duration: Math.round(travelMs * 0.55),
        delay: GATHER_MS,
        easing: 'ease-out',
        fill: 'forwards',
      });
    }
    if (outgoing) {
      runAnim(outgoing, [{ opacity: 1 }, { opacity: 0 }], {
        duration: Math.round(travelMs * 0.55),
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
  }, [run, type, sourceRef, duration, distortion, reduce]);

  const palette = colors.length > 0 ? colors : DEFAULT_COLORS;
  const sweepBg = buildSweepGradient(palette, type);
  const rimShadow = `inset 0 0 0 2px ${palette[0]}aa, inset 0 0 42px ${palette[1] ?? palette[0]}66, inset 0 0 90px ${palette[2] ?? palette[0]}33`;
  const gatherBg = `radial-gradient(circle, rgba(255,255,255,0.92) 0%, ${palette[0]}cc 28%, ${palette[2] ?? palette[0]}66 54%, transparent 72%)`;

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
        className={cn('[grid-area:1/1]', !visible && 'invisible')}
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
      <div ref={stageRef} className="grid h-full w-full">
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
                ? { borderColor: palette[0], boxShadow: `0 0 28px ${palette[1] ?? palette[0]}`, willChange: 'transform, opacity' }
                : {
                    background: `linear-gradient(${type === 'horizontal' ? '180deg' : '90deg'}, transparent, ${palette[0]}, #ffffff, ${palette[1] ?? palette[0]}, transparent)`,
                    boxShadow: `0 0 22px 4px ${palette[0]}88`,
                    willChange: 'transform, opacity',
                  }
            }
          />
          {/* Edge rim glow */}
          <div
            ref={rimRef}
            className="absolute inset-0 rounded-[inherit] opacity-0"
            style={{ boxShadow: rimShadow, willChange: 'opacity' }}
          />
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
