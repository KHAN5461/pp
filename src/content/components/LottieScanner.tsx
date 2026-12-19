import React, { useEffect, useRef } from 'react';
import lottie, { type AnimationItem } from 'lottie-web/build/player/lottie_light_canvas';
import scannerAnimationData from '../assets/scanner-lottie.json';
import { SCAN_LOTTIE_STILL_FRAME } from '../../utils/scanTiming';

interface LottieScannerProps {
  className?: string;
  loop?: boolean;
  autoplay?: boolean;
  speed?: number;
  maxDpr?: number;
  preserveAspectRatio?: string;
  stillFrame?: number;
  ariaLabel?: string;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export const LottieScanner: React.FC<LottieScannerProps> = ({
  className = '',
  loop = true,
  autoplay = true,
  speed = 1,
  maxDpr = 2,
  preserveAspectRatio = 'xMidYMid slice',
  stillFrame = SCAN_LOTTIE_STILL_FRAME,
  ariaLabel,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const animRef = useRef<AnimationItem | null>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const reduced = prefersReducedMotion();
    const shouldPlay = autoplay && !reduced;
    const rawDpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
    const effectiveDpr = Math.max(1, Math.min(rawDpr, maxDpr));

    let anim: AnimationItem | null = null;
    try {
      const clonedData = JSON.parse(JSON.stringify(scannerAnimationData));
      anim = lottie.loadAnimation({
        container,
        renderer: 'canvas',
        loop,
        autoplay: shouldPlay,
        animationData: clonedData,
        rendererSettings: {
          preserveAspectRatio,
          clearCanvas: true,
          dpr: effectiveDpr,
        },
      });
      anim.setSpeed(speed);
      if (!shouldPlay) {
        anim.goToAndStop(stillFrame, true);
      }
      animRef.current = anim;
    } catch {
      animRef.current = null;
    }

    const onResize = () => {
      try {
        animRef.current?.resize();
      } catch {
        // Ignore resize error during teardown
      }
    };
    window.addEventListener('resize', onResize, { passive: true });

    return () => {
      window.removeEventListener('resize', onResize);
      anim?.destroy();
      animRef.current = null;
    };
  }, [autoplay, loop, maxDpr, preserveAspectRatio, speed, stillFrame]);

  return (
    <div
      ref={containerRef}
      role={ariaLabel ? 'img' : undefined}
      aria-label={ariaLabel}
      aria-hidden={ariaLabel ? undefined : true}
      className={`pointer-events-none select-none overflow-hidden ${className}`}
    />
  );
};
