import React from 'react';
import {
  CheckCircle2,
  FileCode2,
  LayoutGrid,
  Pipette,
  X,
} from 'lucide-react';
import type { QuickActionKind } from '../../types/editor';
import {
  LENS_PILLARS,
  getDefaultActionForPillar,
  resolveLensPillar,
  type LensPillarId,
} from '../lensRegistry';
import { MorphLogo } from '../../components/MorphLogo';

interface MorphLensBarProps {
  activeAction: QuickActionKind | null;
  pickMode: boolean;
  scanning: boolean;
  spotlightOpen: boolean;
  hasSnapshot: boolean;
  theme?: 'dark' | 'light';
  onSelectAction: (action: QuickActionKind) => void;
  onOpenStudio: () => void;
  onOpenCommandPalette?: () => void;
  onCloseStudio: () => void;
}

const PILLAR_ICONS: Record<LensPillarId, React.FC<{ className?: string }>> = {
  inspect: Pipette,
  system: FileCode2,
  audit: CheckCircle2,
  remix: LayoutGrid,
};

export const MorphLensBar: React.FC<MorphLensBarProps> = ({
  activeAction,
  pickMode,
  scanning,
  spotlightOpen,
  hasSnapshot,
  onSelectAction,
  onCloseStudio,
}) => {
  const activePillar = activeAction ? resolveLensPillar(activeAction) : null;

  return (
    <div
      data-morph-ignore="true"
      className="pointer-events-auto morph-surface morph-enter fixed inset-x-2 bottom-4 z-[2147483644] mx-auto flex w-fit max-w-[calc(100vw-16px)] items-center gap-1 rounded-full border border-surface-border bg-surface/95 px-2.5 py-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.18)] backdrop-blur-xl sm:gap-1.5 sm:px-3"
    >
      <div
        className="flex shrink-0 items-center gap-1.5 px-1.5 py-1 text-[11.5px] font-semibold tracking-[-0.02em] text-ink whitespace-nowrap select-none"
        title={hasSnapshot ? 'Morph Visual Lens (snapshot ready)' : 'Morph Visual Lens'}
      >
        <MorphLogo size={18} variant={scanning ? 'wireframe' : 'dual'} title="Morph Lens" />
        <span className="hidden sm:inline">Lens</span>
        {hasSnapshot && !scanning && (
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
        )}
      </div>

      <div className="h-4 w-px shrink-0 bg-surface-border" />

      <nav aria-label="Morph Quick Actions" className="flex shrink-0 items-center gap-0.5">
        {LENS_PILLARS.map((pillar) => {
          const Icon = PILLAR_ICONS[pillar.id];
          const isCurrent =
            (spotlightOpen && activePillar === pillar.id) ||
            (pillar.id === 'inspect' && pickMode);
          return (
            <button
              key={pillar.id}
              type="button"
              disabled={scanning}
              onClick={() => onSelectAction(getDefaultActionForPillar(pillar.id))}
              aria-pressed={isCurrent}
              aria-label={pillar.shortLabel}
              title={pillar.description}
              className={`flex shrink-0 items-center justify-center gap-1.5 rounded-full px-2.5 py-1.5 text-[11px] font-medium whitespace-nowrap transition-all disabled:opacity-50 ${
                isCurrent
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 shrink-0 ${isCurrent ? 'text-white' : 'text-indigo-400'}`} />
              <span>{pillar.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <div className="h-4 w-px shrink-0 bg-surface-border" />

      <button
        type="button"
        onClick={onCloseStudio}
        aria-label="Close Morph Lens"
        title="Hide Morph Lens (Alt+M)"
        className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-rose-500/15 hover:text-rose-400"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
};
