import React, { useId } from 'react';

export interface MorphLogoProps {
  size?: number;
  variant?: 'dual' | 'mono' | 'wireframe';
  state?: 'idle' | 'thinking' | 'verified';
  className?: string;
  title?: string;
}

/**
 * Exact interlocking split-diamond mark from the Morph Brand Book (/Morph Logo.svg).
 * Uses React.useId() so gradient IDs never collide inside Shadow DOM or repeated renders.
 * Supports living states: idle (static), thinking (1.2s opacity pulse), verified (400ms Emerald flash).
 */
export const MorphLogo: React.FC<MorphLogoProps> = ({
  size = 20,
  variant = 'dual',
  state = 'idle',
  className = '',
  title = 'Morph Studio',
}) => {
  const stateClass =
    state === 'thinking'
      ? 'morph-logo-thinking'
      : state === 'verified'
        ? 'morph-logo-verified'
        : '';
  const combinedClass = [stateClass, className].filter(Boolean).join(' ');
  const uid = useId().replace(/:/g, '');
  const idLeftOuter = `ml-lo-${uid}`;
  const idLeftInner = `ml-li-${uid}`;
  const idRightOuter = `ml-ro-${uid}`;
  const idRightInner = `ml-ri-${uid}`;
  const idTopWeave = `ml-tw-${uid}`;
  const idBottomWeave = `ml-bw-${uid}`;

  // Brand Book minimum-size rule: at <= 16px, drop hairline detail and render crisp dual-tone silhouette
  const isCompact = size <= 16;

  if (variant === 'mono') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 128 128"
        width={size}
        height={size}
        fill="none"
        role="img"
        aria-label={title}
        className={combinedClass}
      >
        <path d="M55 26 L64 35 L35 64 L64 93 L55 102 L17 64 Z" fill={state === 'verified' ? 'var(--morph-emerald-fg, #10B981)' : 'currentColor'} opacity="0.92" />
        <path
          d="M64 35 L64 53 L53 64 L64 75 L64 93 L35 64 Z"
          fill={state === 'verified' ? 'var(--morph-emerald-fg, #10B981)' : 'currentColor'}
          opacity="0.58"
          className={state === 'thinking' ? 'morph-logo-seam-pulse' : undefined}
        />
        <path d="M73 26 L111 64 L73 102 L64 93 L93 64 L64 35 Z" fill={state === 'verified' ? 'var(--morph-emerald-fg, #10B981)' : 'currentColor'} opacity="0.92" />
        <path
          d="M64 35 L93 64 L64 93 L64 75 L75 64 L64 53 Z"
          fill={state === 'verified' ? 'var(--morph-emerald-fg, #10B981)' : 'currentColor'}
          opacity="0.42"
          className={state === 'thinking' ? 'morph-logo-seam-pulse' : undefined}
        />
      </svg>
    );
  }

  if (variant === 'wireframe') {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 128 128"
        width={size}
        height={size}
        fill="none"
        role="img"
        aria-label={title}
        className={combinedClass}
      >
        <path
          d="M55 26 L64 35 L35 64 L64 93 L55 102 L17 64 Z"
          stroke="var(--morph-primary-fg, #2563EB)"
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path
          d="M73 26 L111 64 L73 102 L64 93 L93 64 L64 35 Z"
          stroke="var(--morph-emerald-fg, #10B981)"
          strokeWidth="6"
          strokeLinejoin="round"
        />
        <path
          d="M64 53 L75 64 L64 75 L53 64 Z"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinejoin="round"
          opacity="0.65"
        />
      </svg>
    );
  }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 128 128"
      width={size}
      height={size}
      fill="none"
      role="img"
      aria-label={title}
      className={combinedClass}
    >
      <defs>
        <linearGradient id={idLeftOuter} x1="17" y1="26" x2="64" y2="102" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="100%" stopColor="#1D4ED8" />
        </linearGradient>
        <linearGradient id={idLeftInner} x1="35" y1="44" x2="64" y2="84" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#0EA5E9" />
        </linearGradient>
        <linearGradient id={idRightOuter} x1="64" y1="26" x2="105" y2="96" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#2563EB" />
          <stop offset="48%" stopColor="#10B981" />
          <stop offset="100%" stopColor="#22C55E" />
        </linearGradient>
        <linearGradient id={idRightInner} x1="64" y1="44" x2="93" y2="84" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#1D4ED8" />
          <stop offset="100%" stopColor="#2563EB" />
        </linearGradient>
        <linearGradient id={idTopWeave} x1="55" y1="35" x2="73" y2="53" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3B82F6" />
          <stop offset="100%" stopColor="#0284C7" />
        </linearGradient>
        <linearGradient id={idBottomWeave} x1="55" y1="75" x2="73" y2="93" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#0EA5E9" />
          <stop offset="100%" stopColor="#10B981" />
        </linearGradient>
      </defs>

      <path d="M55 26 L64 35 L35 64 L64 93 L55 102 L17 64 Z" fill={`url(#${idLeftOuter})`} />
      {!isCompact && (
        <path d="M64 35 L64 53 L53 64 L64 75 L64 93 L35 64 Z" fill={`url(#${idLeftInner})`} />
      )}
      <path d="M73 26 L111 64 L73 102 L64 93 L93 64 L64 35 Z" fill={`url(#${idRightOuter})`} />
      {!isCompact && (
        <>
          <path d="M64 35 L93 64 L64 93 L64 75 L75 64 L64 53 Z" fill={`url(#${idRightInner})`} />
          <path
            d="M64 35 L73 44 L64 53 L55 44 Z"
            fill={`url(#${idTopWeave})`}
            opacity="0.88"
            className={state === 'thinking' ? 'morph-logo-seam-pulse' : undefined}
          />
          <path
            d="M64 75 L73 84 L64 93 L55 84 Z"
            fill={`url(#${idBottomWeave})`}
            opacity="0.92"
            className={state === 'thinking' ? 'morph-logo-seam-pulse' : undefined}
          />
        </>
      )}
      {isCompact && (
        <path d="M64 35 L93 64 L64 93 L64 75 L75 64 L64 53 Z" fill="#1D4ED8" opacity="0.82" />
      )}
    </svg>
  );
};
