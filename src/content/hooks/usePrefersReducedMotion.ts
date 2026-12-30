import { useEffect, useState } from 'react';

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

type LegacyMediaQueryList = MediaQueryList & {
  addListener?: (listener: (event: MediaQueryListEvent) => void) => void;
  removeListener?: (listener: (event: MediaQueryListEvent) => void) => void;
};

/**
 * SSR-safe hook that subscribes to OS `prefers-reduced-motion: reduce` changes.
 * Supports modern `addEventListener('change')` with safe fallback to legacy `addListener`.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return false;
    }
    return Boolean(window.matchMedia(REDUCED_MOTION_QUERY).matches);
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mq = window.matchMedia(REDUCED_MOTION_QUERY) as LegacyMediaQueryList;
    setReduced(Boolean(mq.matches));

    const handleChange = (event: MediaQueryListEvent) => {
      setReduced(Boolean(event.matches));
    };

    if (typeof mq.addEventListener === 'function') {
      mq.addEventListener('change', handleChange);
      return () => {
        mq.removeEventListener('change', handleChange);
      };
    }

    if (typeof mq.addListener === 'function') {
      mq.addListener(handleChange);
      return () => {
        mq.removeListener?.(handleChange);
      };
    }

    return undefined;
  }, []);

  return reduced;
}
