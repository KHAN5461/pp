import React from 'react';
import { Z_LAYERS } from '../zLayers';
import { MorphLogo } from '../../components/MorphLogo';

interface EdgeLauncherProps {
  side: 'left' | 'right';
  theme: 'dark' | 'light';
  editCount: number;
  onExpand: () => void;
}

export const EdgeLauncher: React.FC<EdgeLauncherProps> = ({
  side,
  theme,
  editCount,
  onExpand,
}) => {
  const isLight = theme === 'light';
  const isRight = side === 'right';

  return (
    <button
      type="button"
      onClick={onExpand}
      title="Open Morph Studio (Cmd/Ctrl + \)"
      aria-label="Open Morph Studio"
      style={{
        bottom: 16,
        ...(isRight ? { right: 16 } : { left: 16 }),
        zIndex: Z_LAYERS.DOCKED_CHROME,
        backgroundColor: isLight ? 'rgba(250, 249, 246, 0.92)' : 'rgba(20, 21, 24, 0.92)',
        opacity: 1,
        isolation: 'isolate',
        backdropFilter: 'blur(14px) saturate(135%)',
        WebkitBackdropFilter: 'blur(14px) saturate(135%)',
        border: isLight ? '1px solid rgba(15, 23, 42, 0.08)' : '1px solid rgba(255, 255, 255, 0.08)',
        boxShadow: isLight
          ? 'inset 0 1px 0 rgba(255, 255, 255, 0.75), 0 8px 24px rgba(15, 23, 42, 0.12)'
          : 'inset 0 1px 0 rgba(255, 255, 255, 0.08), 0 10px 28px rgba(0, 0, 0, 0.38)',
      }}
      className="morph-enter morph-press pointer-events-auto fixed inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[12px] font-medium text-ink transition-colors hover:text-[#2563EB]"
    >
      <MorphLogo size={16} variant="mono" title="Morph" />
      <span className="whitespace-nowrap">Open Morph</span>
      {editCount > 0 && (
        <span
          aria-label={`${editCount} staged edit${editCount === 1 ? '' : 's'}`}
          className="inline-flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#2563EB] px-1 font-mono text-[11px] font-semibold leading-none text-white tabular-nums"
        >
          {editCount}
        </span>
      )}
    </button>
  );
};
