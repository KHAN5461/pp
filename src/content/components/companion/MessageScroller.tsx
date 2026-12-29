import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';

export const SCROLL_FOLLOW_THRESHOLD_PX = 32;

export function shouldAutoFollowScroll(metrics: {
  scrollHeight: number;
  scrollTop: number;
  clientHeight: number;
}): boolean {
  return metrics.scrollHeight - metrics.scrollTop - metrics.clientHeight <= SCROLL_FOLLOW_THRESHOLD_PX;
}

interface MessageScrollerProps {
  children: React.ReactNode;
  /** Change this value when streaming text, new turns, or activity steps update. */
  followKey: string | number;
  reducedMotion?: boolean;
  className?: string;
}

/**
 * Reader-aware scroll container inspired by @beui/message-scroller.
 * Auto-scrolls smoothly as text streams, pauses immediately when the user scrolls up
 * (> 32px from the bottom), and surfaces a quiet bottom-center jump-to-latest pill.
 */
export const MessageScroller: React.FC<MessageScrollerProps> = ({
  children,
  followKey,
  reducedMotion = false,
  className = '',
}) => {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const autoFollowRef = useRef(true);
  const [showJumpButton, setShowJumpButton] = useState(false);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const atBottom = shouldAutoFollowScroll(el);
    autoFollowRef.current = atBottom;
    setShowJumpButton((prev) => (prev === !atBottom ? prev : !atBottom));
  }, []);

  const scrollToLatest = useCallback(
    (behaviorOverride?: ScrollBehavior) => {
      const el = scrollRef.current;
      if (!el) return;
      autoFollowRef.current = true;
      setShowJumpButton(false);
      const behavior: ScrollBehavior =
        behaviorOverride ?? (reducedMotion ? 'auto' : 'smooth');
      el.scrollTo({ top: el.scrollHeight, behavior });
    },
    [reducedMotion]
  );

  useEffect(() => {
    if (!autoFollowRef.current) return;
    const el = scrollRef.current;
    if (!el) return;
    const raf = window.requestAnimationFrame(() => {
      if (!autoFollowRef.current) return;
      el.scrollTo({
        top: el.scrollHeight,
        behavior: reducedMotion ? 'auto' : 'smooth',
      });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [followKey, reducedMotion]);

  return (
    <div className={`relative min-h-0 flex-1 ${className}`}>
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className={`morph-thread-mask h-full max-h-[min(54vh,490px)] space-y-4 overflow-y-auto pr-0.5 ${
          showJumpButton ? 'pb-11' : 'pb-1'
        }`}
      >
        {children}
      </div>

      {showJumpButton && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center bg-gradient-to-t from-surface-sc via-surface-sc/95 to-transparent pt-3 pb-0.5">
          <button
            type="button"
            onClick={() => scrollToLatest()}
            aria-label="Jump to latest message"
            title="Jump to latest"
            className="pointer-events-auto morph-enter morph-press inline-flex h-7 items-center gap-1 rounded-[12px] bg-surface-sc-highest px-2.5 text-[11px] font-medium text-ink shadow-md"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            <ArrowDown className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Latest</span>
          </button>
        </div>
      )}
    </div>
  );
};
