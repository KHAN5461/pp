import React from 'react';
import {
  CheckCircle2,
  Command,
  FileCode2,
  LayoutGrid,
  Pipette,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { MorphLogo } from '../../components/MorphLogo';
import type { QuickActionKind } from '../../types/editor';
import {
  LENS_PILLARS,
  getDefaultActionForPillar,
  resolveLensPillar,
  type LensPillarId,
} from '../lensRegistry';

interface MorphLensBarProps {
  activeAction: QuickActionKind | null;
  spotlightOpen: boolean;
  pickMode: boolean;
  scanning: boolean;
  hasSnapshot: boolean;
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
  spotlightOpen,
  pickMode,
  scanning,
  hasSnapshot,
  onSelectAction,
  onOpenStudio,
  onOpenCommandPalette,
  onCloseStudio,
}) => {
  const activePillar = activeAction ? resolveLensPillar(activeAction) : null;

  return (
    <div
      data-morph-ignore="true"
      className="pointer-events-auto morph-surface morph-enter fixed inset-x-2 bottom-4 z-[2147483644] mx-auto flex w-fit max-w-[calc(100vw-16px)] items-center gap-1 rounded-full border border-surface-border bg-surface/95 px-2.5 py-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.18)] backdrop-blur-xl sm:gap-1.5 sm:px-3"
    >
      {/* Calm Morph Brand Book mark (no reload trigger) */}
      <div
        className="flex shrink-0 items-center gap-1.5 px-1.5 py-1 text-[11.5px] font-semibold tracking-[-0.02em] text-ink whitespace-nowrap select-none"
        title={hasSnapshot ? 'Morph Visual Lens (snapshot ready)' : 'Morph Visual Lens'}
      >
        <MorphLogo size={18} variant={scanning ? 'wireframe' : 'dual'} title="Morph Studio" />
        <span className="hidden sm:inline">Lens</span>
        {hasSnapshot && !scanning && (
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 rounded-full bg-emerald-500"
          />
        )}
      </div>

      <div className="h-4 w-px shrink-0 bg-surface-border" />

      {/* 4 Unified Intent Pillars */}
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
              className={`flex shrink-0 items-center justify-center gap-1.5 rounded-xl px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-all disabled:opacity-50 sm:px-2.5 ${
                isCurrent
                  ? 'bg-indigo-600 text-white shadow-sm'
                  : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 shrink-0 ${isCurrent ? 'text-white' : 'text-indigo-400'}`} />
              <span className="hidden sm:inline">{pillar.shortLabel}</span>
            </button>
          );
        })}
      </nav>

      <div className="h-4 w-px shrink-0 bg-surface-border" />

      <div className="flex shrink-0 items-center gap-1">
        <button
          type="button"
          onClick={onOpenStudio}
          aria-label="Open Editor Studio"
          title="Open Full Editor Studio"
          className="flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-surface-border bg-surface-input px-2 py-1.5 text-[11px] font-medium text-ink whitespace-nowrap transition-colors hover:border-indigo-500/50 hover:bg-surface-hover sm:px-2.5"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-indigo-400" />
          <span className="hidden sm:inline">Studio</span>
        </button>

        {onOpenCommandPalette && (
          <button
            type="button"
            onClick={onOpenCommandPalette}
            aria-label="Command Palette"
            title="Command Palette (Cmd/Ctrl+K) — rescan, theme & shortcuts"
            className="hidden h-7 items-center gap-0.5 rounded-xl px-2 font-mono text-[10px] text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink sm:flex"
          >
            <Command className="h-3 w-3" />
            <span>K</span>
          </button>
        )}

        <button
          type="button"
          onClick={onCloseStudio}
          aria-label="Close Morph Lens"
          title="Hide Morph Lens (Alt+M)"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-rose-500/15 hover:text-rose-400"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
