import React from 'react';
import { Z_LAYERS } from '../zLayers';
import { MorphLogo } from '../../components/MorphLogo';
import { formatShortcut } from '../../utils/shortcuts';

interface EdgeLauncherProps {
  side: 'left' | 'right';
  theme: 'dark' | 'light';
  editCount: number;
  onExpand: () => void;
}

export const EdgeLauncher: React.FC<EdgeLauncherProps> = ({
  side,
  theme: _theme,
  editCount,
  onExpand,
}) => {
  const isRight = side === 'right';
  const minimizeKey = formatShortcut('Mod+\\');

  return (
    <button
      type="button"
      onClick={onExpand}
      title={`Restore Morph Studio (${minimizeKey}) · Toggle Morph (Alt+M)`}
      aria-label={`Restore Morph Studio (${minimizeKey})`}
      style={{
        bottom: 16,
        ...(isRight ? { right: 16 } : { left: 16 }),
        zIndex: Z_LAYERS.DOCKED_CHROME,
      }}
      className="morph-pill-surface morph-enter morph-press pointer-events-auto fixed inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[12px] font-medium text-ink transition-colors hover:text-[var(--morph-primary-fg)]"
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
