import React, { useEffect, useRef } from 'react';
import {
  CheckCircle2,
  FileCode2,
  Images,
  LayoutGrid,
  Moon,
  Palette,
  Pipette,
  RefreshCw,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
} from 'lucide-react';
import type { QuickActionKind } from '../../types/editor';

interface MorphLensBarProps {
  activeAction: QuickActionKind | null;
  spotlightOpen: boolean;
  pickMode: boolean;
  scanning: boolean;
  theme: 'dark' | 'light';
  hasSnapshot: boolean;
  onSelectAction: (action: QuickActionKind) => void;
  onRescan: () => void;
  onOpenStudio: () => void;
  onToggleTheme: () => void;
  onCloseStudio: () => void;
}

const LENS_ACTIONS: Array<{
  id: QuickActionKind;
  label: string;
  Icon: React.FC<{ className?: string }>;
  accentClass: string;
}> = [
  { id: 'design-md', label: 'design.md', Icon: FileCode2, accentClass: 'text-sky-400' },
  { id: 'grab-component', label: 'Grab', Icon: Pipette, accentClass: 'text-violet-400' },
  { id: 'ai-layout', label: 'AI Layout', Icon: LayoutGrid, accentClass: 'text-emerald-400' },
  { id: 'page-audit', label: 'Audit', Icon: CheckCircle2, accentClass: 'text-amber-400' },
  { id: 'assets', label: 'Assets', Icon: Images, accentClass: 'text-orange-400' },
  { id: 'motion-flow', label: 'Motion', Icon: Sparkles, accentClass: 'text-pink-400' },
  { id: 'theme-remix', label: 'Remix', Icon: Palette, accentClass: 'text-cyan-400' },
];

export const MorphLensBar: React.FC<MorphLensBarProps> = ({
  activeAction,
  spotlightOpen,
  pickMode,
  scanning,
  theme,
  hasSnapshot,
  onSelectAction,
  onRescan,
  onOpenStudio,
  onToggleTheme,
  onCloseStudio,
}) => {
  const navRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const centerActive = () => {
      const nav = navRef.current;
      const activeBtn = nav?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
      if (nav && activeBtn) {
        const targetLeft = activeBtn.offsetLeft - (nav.clientWidth - activeBtn.clientWidth) / 2;
        nav.scrollLeft = Math.max(0, targetLeft);
      }
    };
    centerActive();
    window.addEventListener('resize', centerActive, { passive: true });
    return () => window.removeEventListener('resize', centerActive);
  }, [activeAction, spotlightOpen, pickMode]);

  return (
    <div
      data-morph-ignore="true"
      className="pointer-events-auto morph-surface morph-enter fixed inset-x-2 bottom-4 z-[2147483644] mx-auto flex w-fit max-w-[calc(100vw-16px)] items-center gap-1 rounded-2xl border border-surface-border bg-surface/95 px-2 py-1.5 backdrop-blur-xl"
    >
      {/* Prism brand indicator */}
      <button
        type="button"
        onClick={onRescan}
        title={hasSnapshot ? 'Re-run Gemini visual scan' : 'Analyze page with Gemini Lens'}
        className="flex shrink-0 items-center gap-1.5 rounded-xl px-1.5 py-1.5 text-[11px] font-semibold text-ink whitespace-nowrap transition-colors hover:bg-surface-hover sm:px-2"
      >
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M12 2L4.5 9.5L12 17L14.5 14.5L9.5 9.5L14.5 4.5L12 2Z" fill="#2563EB" />
          <path d="M12 22L19.5 14.5L12 7L9.5 9.5L14.5 14.5L9.5 19.5L12 22Z" fill="#10B981" />
        </svg>
        <span className="hidden sm:inline">Lens</span>
      </button>

      <div className="h-4 w-px shrink-0 bg-surface-border" />

      {/* 4 Core + 2 Ideated Quick Actions */}
      <nav ref={navRef} aria-label="Morph Quick Actions" className="flex min-w-0 items-center gap-0.5 overflow-x-auto">
        {LENS_ACTIONS.map(({ id, label, Icon, accentClass }) => {
          const isCurrent = (spotlightOpen && activeAction === id) || (id === 'grab-component' && pickMode);
          return (
            <button
              key={id}
              type="button"
              disabled={scanning}
              onClick={() => onSelectAction(id)}
              aria-pressed={isCurrent}
              className={`flex shrink-0 items-center gap-1.5 rounded-xl px-2 py-1.5 text-[11px] font-medium whitespace-nowrap transition-colors disabled:opacity-50 sm:px-2.5 ${
                isCurrent
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
              }`}
            >
              <Icon className={`h-3.5 w-3.5 shrink-0 ${isCurrent ? 'text-white' : accentClass}`} />
              <span>{label}</span>
            </button>
          );
        })}
      </nav>

      <div className="h-4 w-px shrink-0 bg-surface-border" />

      {/* Open Full Editor Studio */}
      <button
        type="button"
        onClick={onOpenStudio}
        title="Open Full Editor Studio (Inspector Dock, Canvas Resize, Layers & Timeline)"
        className="flex shrink-0 items-center gap-1.5 rounded-xl border border-surface-border bg-surface-input px-2 py-1.5 text-[11px] font-medium text-ink whitespace-nowrap transition-colors hover:border-blue-500/50 hover:bg-surface-hover sm:px-2.5"
      >
        <SlidersHorizontal className="h-3.5 w-3.5 shrink-0 text-sky-400" />
        <span>Studio</span>
      </button>

      {/* Utility controls */}
      <div className="flex shrink-0 items-center gap-0.5">
        <button
          type="button"
          disabled={scanning}
          onClick={onRescan}
          aria-label="Rescan page"
          title="Rescan page with Gemini animation"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink disabled:opacity-40"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${scanning ? 'animate-spin text-sky-400' : ''}`} />
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label="Switch studio theme"
          title="Switch studio theme"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-surface-hover hover:text-ink"
        >
          {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
        </button>

        <button
          type="button"
          onClick={onCloseStudio}
          aria-label="Close Morph Lens"
          title="Hide Morph Lens"
          className="flex h-7 w-7 shrink-0 items-center justify-center rounded-xl text-ink-muted transition-colors hover:bg-rose-500/15 hover:text-rose-400"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
};
