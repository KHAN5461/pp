import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Command,
  Crosshair,
  FileCode2,
  GitCompare,
  Layers,
  Moon,
  Palette,
  RefreshCw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Sun,
  X,
  Zap,
} from 'lucide-react';
import type { QuickActionKind } from '../../types/editor';

interface LensCommandItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  icon: React.ReactNode;
  run: () => void;
}

interface LensCommandPaletteProps {
  theme: 'dark' | 'light';
  hasEdits: boolean;
  compareOriginal: boolean;
  onSelectAction: (action: QuickActionKind) => void;
  onRescan: () => void;
  onOpenStudio: () => void;
  onToggleTheme: () => void;
  onToggleCompare: () => void;
  onClose: () => void;
}

export const LensCommandPalette: React.FC<LensCommandPaletteProps> = ({
  theme,
  hasEdits,
  compareOriginal,
  onSelectAction,
  onRescan,
  onOpenStudio,
  onToggleTheme,
  onToggleCompare,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items: LensCommandItem[] = useMemo(() => {
    const base: LensCommandItem[] = [
      {
        id: 'inspect',
        label: 'Inspect — Grab Element & Props',
        category: 'Lens',
        icon: <Crosshair className="h-3.5 w-3.5 text-indigo-400" />,
        run: () => onSelectAction('grab-component'),
      },
      {
        id: 'system-md',
        label: 'System — design.md & Brand Tokens',
        category: 'Lens',
        icon: <FileCode2 className="h-3.5 w-3.5 text-indigo-400" />,
        run: () => onSelectAction('design-md'),
      },
      {
        id: 'system-assets',
        label: 'System — Component Tree & Assets',
        category: 'Lens',
        icon: <Layers className="h-3.5 w-3.5 text-indigo-400" />,
        run: () => onSelectAction('assets'),
      },
      {
        id: 'audit',
        label: 'Audit — Score, Contrast & Deep Scan',
        category: 'Lens',
        icon: <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />,
        run: () => onSelectAction('page-audit'),
      },
      {
        id: 'remix-layouts',
        label: 'Remix — Layout Concepts',
        category: 'Remix',
        icon: <Sparkles className="h-3.5 w-3.5 text-indigo-400" />,
        run: () => onSelectAction('ai-layout'),
      },
      {
        id: 'remix-themes',
        label: 'Remix — Theme Switcher',
        category: 'Remix',
        icon: <Palette className="h-3.5 w-3.5 text-indigo-400" />,
        run: () => onSelectAction('theme-remix'),
      },
      {
        id: 'remix-motion',
        label: 'Remix — Motion Flow Preview',
        category: 'Remix',
        icon: <Zap className="h-3.5 w-3.5 text-indigo-400" />,
        run: () => onSelectAction('motion-flow'),
      },
      {
        id: 'studio',
        label: 'Open Editor Studio',
        category: 'Workspace',
        icon: <SlidersHorizontal className="h-3.5 w-3.5 text-ink-muted" />,
        run: onOpenStudio,
      },
      {
        id: 'rescan',
        label: 'Rescan Current Page',
        category: 'Workspace',
        icon: <RefreshCw className="h-3.5 w-3.5 text-ink-muted" />,
        run: onRescan,
      },
      {
        id: 'theme',
        label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        category: 'Workspace',
        icon: theme === 'dark' ? <Sun className="h-3.5 w-3.5 text-ink-muted" /> : <Moon className="h-3.5 w-3.5 text-ink-muted" />,
        run: onToggleTheme,
      },
    ];
    if (hasEdits) {
      base.splice(8, 0, {
        id: 'compare',
        label: compareOriginal ? 'Show Live Edits' : 'Compare Before / After',
        category: 'Workspace',
        icon: <GitCompare className="h-3.5 w-3.5 text-indigo-400" />,
        run: onToggleCompare,
      });
    }
    return base;
  }, [compareOriginal, hasEdits, onOpenStudio, onRescan, onSelectAction, onToggleCompare, onToggleTheme, theme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) => item.label.toLowerCase().includes(q) || item.category.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => (filtered.length ? (c + 1) % filtered.length : 0));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => (filtered.length ? (c - 1 + filtered.length) % filtered.length : 0));
    } else if (e.key === 'Enter' && filtered[cursor]) {
      e.preventDefault();
      filtered[cursor].run();
      onClose();
    }
  };

  return (
    <div
      data-morph-ignore="true"
      onClick={onClose}
      className="pointer-events-auto fixed inset-0 z-[2147483647] flex items-start justify-center bg-black/50 px-3 pt-[14vh] backdrop-blur-[2px]"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Morph Command Palette"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="morph-surface morph-enter w-full max-w-[460px] overflow-hidden rounded-xl border border-surface-border bg-surface text-ink shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-surface-border px-3 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-ink-subtle" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to inspect, system, audit, remix, or studio..."
            className="min-w-0 flex-1 bg-transparent text-[12px] text-ink outline-none placeholder:text-ink-subtle"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="rounded p-1 text-ink-subtle hover:bg-surface-hover hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-[320px] overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <p className="py-6 text-center text-[11px] text-ink-subtle">No matching commands.</p>
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setCursor(idx)}
                onClick={() => {
                  item.run();
                  onClose();
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[12px] transition ${
                  idx === cursor
                    ? 'bg-indigo-600/15 text-ink'
                    : 'text-ink-muted hover:bg-surface-hover hover:text-ink'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  {item.icon}
                  <span className="truncate font-medium">{item.label}</span>
                </span>
                <span className="shrink-0 font-mono text-[9px] uppercase tracking-wider text-ink-subtle">
                  {item.shortcut || item.category}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-surface-border bg-surface-elevated/60 px-3 py-1.5 text-[10px] text-ink-subtle">
          <span className="inline-flex items-center gap-1">
            <Command className="h-3 w-3" />K to toggle · Esc to close
          </span>
          <span>Arrow keys + Enter</span>
        </div>
      </div>
    </div>
  );
};
