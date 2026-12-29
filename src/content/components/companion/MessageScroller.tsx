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
 * Reader-aware scroll container with 20px vertical turn rhythm.
 * Anchors the jump-to-latest pill cleanly at bottom-right in a non-overlapping strip
 * with pb-10 clearance when scrolled up so ApprovalDeck cards are never covered.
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
    <div className={`relative flex min-h-0 flex-1 flex-col ${className}`}>
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className={`morph-thread-mask min-h-0 flex-1 max-h-[min(56vh,500px)] space-y-5 overflow-y-auto pr-0.5 ${
          showJumpButton ? 'pb-10' : 'pb-2'
        }`}
      >
        {children}
      </div>

      {showJumpButton && (
        <div className="pointer-events-none flex shrink-0 justify-end pt-1.5">
          <button
            type="button"
            onClick={() => scrollToLatest()}
            aria-label="Jump to latest message"
            title="Jump to latest"
            className="pointer-events-auto morph-enter morph-press inline-flex h-7 items-center gap-1 rounded-full bg-surface-sc-highest px-2.5 text-[11px] font-medium text-ink shadow-md transition-colors duration-[120ms] hover:opacity-95"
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
