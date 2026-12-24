import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bot,
  Command,
  Crosshair,
  Expand,
  FileCode2,
  GitCompare,
  Grid,
  Layers,
  Minimize2,
  Monitor,
  Moon,
  Palette,
  PanelLeft,
  PanelRight,
  Redo2,
  RefreshCw,
  Search,
  SearchX,
  ShieldCheck,
  Shrink,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Tablet,
  Undo2,
  X,
  Zap,
} from 'lucide-react';
import { MorphEmptyState } from './ui/MorphEmptyState';
import type { QuickActionKind } from '../../types/editor';

export interface CommandItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  active?: boolean;
  icon: React.ReactNode;
  run: () => void;
}

interface StudioPaletteProps {
  mode?: 'studio';
  theme: 'dark' | 'light';
  compactMode: boolean;
  wireframe: boolean;
  showLayers: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  snapToScale: boolean;
  dockSide: 'left' | 'center' | 'right';
  canUndo: boolean;
  canRedo: boolean;
  bugBotOpen?: boolean;
  onToggleBugBot?: () => void;
  systemOpen?: boolean;
  onToggleSystem?: () => void;
  sketchMode?: boolean;
  onToggleSketch?: () => void;
  showTimeline?: boolean;
  onToggleTimeline?: () => void;
  onOpenExport?: () => void;
  onToggleWireframe: () => void;
  onToggleLayers: () => void;
  onSetViewport: (mode: 'full' | 'tablet' | 'mobile') => void;
  onToggleSnap: () => void;
  onToggleTheme: () => void;
  onToggleCompact: () => void;
  onChangeDockSide: (side: 'left' | 'center' | 'right') => void;
  onUndo: () => void;
  onRedo: () => void;
  onMinimize: () => void;
  onCloseEditor: () => void;
  onClose: () => void;
}

interface LensPaletteProps {
  mode: 'lens';
  theme: 'dark' | 'light';
  hasEdits: boolean;
  compareOriginal: boolean;
  bugBotOpen?: boolean;
  onToggleBugBot?: () => void;
  onSelectAction: (action: QuickActionKind) => void;
  onRescan: () => void;
  onOpenStudio: () => void;
  onToggleTheme: () => void;
  onToggleCompare: () => void;
  onClose: () => void;
}

export type CommandPaletteProps = StudioPaletteProps | LensPaletteProps;

export const CommandPalette: React.FC<CommandPaletteProps> = (props) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items: CommandItem[] = useMemo(() => {
    const bugBotItems: CommandItem[] = props.onToggleBugBot
      ? [
          {
            id: 'bug-bot',
            label: props.bugBotOpen ? 'Hide Design Bug Bot' : 'Open Design Bug Bot (QA)',
            category: 'Bug Bot',
            active: props.bugBotOpen,
            icon: <Bot className="h-3.5 w-3.5 text-emerald-400" />,
            run: props.onToggleBugBot,
          },
        ]
      : [];

    if (props.mode === 'lens') {
      const lensItems: CommandItem[] = [
        {
          id: 'inspect',
          label: 'Inspect — Grab Element & Props',
          category: 'Lens',
          icon: <Crosshair className="h-3.5 w-3.5 text-indigo-400" />,
          run: () => props.onSelectAction('grab-component'),
        },
        {
          id: 'system-md',
          label: 'System — design.md & Brand Tokens',
          category: 'Lens',
          icon: <FileCode2 className="h-3.5 w-3.5 text-indigo-400" />,
          run: () => props.onSelectAction('design-md'),
        },
        {
          id: 'system-assets',
          label: 'System — Component Tree & Assets',
          category: 'Lens',
          icon: <Layers className="h-3.5 w-3.5 text-indigo-400" />,
          run: () => props.onSelectAction('assets'),
        },
        {
          id: 'audit',
          label: 'Audit — Score, Contrast & Deep Scan',
          category: 'Lens',
          icon: <ShieldCheck className="h-3.5 w-3.5 text-indigo-400" />,
          run: () => props.onSelectAction('page-audit'),
        },
        ...bugBotItems,
        {
          id: 'remix-layouts',
          label: 'Remix — Layout Concepts',
          category: 'Remix',
          icon: <Sparkles className="h-3.5 w-3.5 text-indigo-400" />,
          run: () => props.onSelectAction('ai-layout'),
        },
        {
          id: 'remix-themes',
          label: 'Remix — Theme Switcher',
          category: 'Remix',
          icon: <Palette className="h-3.5 w-3.5 text-indigo-400" />,
          run: () => props.onSelectAction('theme-remix'),
        },
        {
          id: 'remix-motion',
          label: 'Remix — Motion Flow Preview',
          category: 'Remix',
          icon: <Zap className="h-3.5 w-3.5 text-indigo-400" />,
          run: () => props.onSelectAction('motion-flow'),
        },
        {
          id: 'studio',
          label: 'Open Editor Studio',
          category: 'Studio',
          icon: <SlidersHorizontal className="h-3.5 w-3.5 text-ink-muted" />,
          run: props.onOpenStudio,
        },
        ...(props.hasEdits
          ? [
              {
                id: 'compare',
                label: props.compareOriginal ? 'Show Live Edits' : 'Compare Before / After',
                category: 'Studio',
                active: props.compareOriginal,
                icon: <GitCompare className="h-3.5 w-3.5 text-indigo-400" />,
                run: props.onToggleCompare,
              },
            ]
          : []),
        {
          id: 'rescan',
          label: 'Rescan Current Page',
          category: 'Lens',
          icon: <RefreshCw className="h-3.5 w-3.5 text-ink-muted" />,
          run: props.onRescan,
        },
        {
          id: 'theme',
          label: props.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
          category: 'Workspace',
          icon:
            props.theme === 'dark' ? (
              <Sun className="h-3.5 w-3.5 text-ink-muted" />
            ) : (
              <Moon className="h-3.5 w-3.5 text-ink-muted" />
            ),
          run: props.onToggleTheme,
        },
      ];
      return lensItems;
    }

    return [
      ...(props.onToggleSystem
        ? [
            {
              id: 'system',
              label: props.systemOpen ? 'Hide Design System' : 'Open Design System (Tokens, Assets, Audit)',
              category: 'System',
              active: props.systemOpen,
              icon: <FileCode2 className="h-3.5 w-3.5 text-primary" />,
              run: props.onToggleSystem,
            },
          ]
        : []),
      ...bugBotItems,
      {
        id: 'wireframe',
        label: props.wireframe ? 'Hide Layout Outlines' : 'Show Layout Outlines',
        category: 'Canvas',
        shortcut: 'G',
        active: props.wireframe,
        icon: <Grid className="h-3.5 w-3.5" />,
        run: props.onToggleWireframe,
      },
      {
        id: 'layers',
        label: props.showLayers ? 'Hide Component Layers' : 'Show Component Layers',
        category: 'Canvas',
        shortcut: 'L',
        active: props.showLayers,
        icon: <Layers className="h-3.5 w-3.5" />,
        run: props.onToggleLayers,
      },
      ...(props.onToggleSketch
        ? [
            {
              id: 'sketch',
              label: props.sketchMode ? 'Disable Freehand Sketch' : 'Freehand Sketch Overlay',
              category: 'Canvas',
              shortcut: 'D',
              active: props.sketchMode,
              icon: <Palette className="h-3.5 w-3.5" />,
              run: props.onToggleSketch,
            },
          ]
        : []),
      ...(props.onToggleTimeline
        ? [
            {
              id: 'timeline',
              label: props.showTimeline ? 'Close Motion Timeline' : 'Open Motion Timeline',
              category: 'Canvas',
              shortcut: 'M',
              active: props.showTimeline,
              icon: <Zap className="h-3.5 w-3.5" />,
              run: props.onToggleTimeline,
            },
          ]
        : []),
      ...(props.onOpenExport
        ? [
            {
              id: 'export',
              label: 'Export Prompt, Diff & MCP',
              category: 'Export',
              shortcut: '⌘E',
              icon: <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />,
              run: props.onOpenExport,
            },
          ]
        : []),
      {
        id: 'vp-full',
        label: 'Viewport: Full Desktop',
        category: 'Responsive',
        active: props.viewportMode === 'full',
        icon: <Monitor className="h-3.5 w-3.5" />,
        run: () => props.onSetViewport('full'),
      },
      {
        id: 'vp-tablet',
        label: 'Viewport: Tablet (768px)',
        category: 'Responsive',
        active: props.viewportMode === 'tablet',
        icon: <Tablet className="h-3.5 w-3.5" />,
        run: () => props.onSetViewport('tablet'),
      },
      {
        id: 'vp-mobile',
        label: 'Viewport: Mobile (390px)',
        category: 'Responsive',
        active: props.viewportMode === 'mobile',
        icon: <Smartphone className="h-3.5 w-3.5" />,
        run: () => props.onSetViewport('mobile'),
      },
      {
        id: 'tw-snap',
        label: props.snapToScale ? 'Tailwind: Switch to Exact [px]' : 'Tailwind: Snap to Scale',
        category: 'Compiler',
        active: props.snapToScale,
        icon: <Command className="h-3.5 w-3.5" />,
        run: props.onToggleSnap,
      },
      {
        id: 'theme',
        label: props.theme === 'dark' ? 'Switch to Light Studio' : 'Switch to Dark Studio',
        category: 'Studio',
        icon: props.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />,
        run: props.onToggleTheme,
      },
      {
        id: 'compact',
        label: props.compactMode ? 'Expanded Inspector Width' : 'Compact Inspector Mode',
        category: 'Studio',
        active: props.compactMode,
        icon: props.compactMode ? <Expand className="h-3.5 w-3.5" /> : <Shrink className="h-3.5 w-3.5" />,
        run: props.onToggleCompact,
      },
      {
        id: 'dock-right',
        label: 'Dock Inspector Right',
        category: 'Studio',
        active: props.dockSide === 'right',
        icon: <PanelRight className="h-3.5 w-3.5" />,
        run: () => props.onChangeDockSide('right'),
      },
      {
        id: 'dock-left',
        label: 'Dock Inspector Left',
        category: 'Studio',
        active: props.dockSide === 'left',
        icon: <PanelLeft className="h-3.5 w-3.5" />,
        run: () => props.onChangeDockSide('left'),
      },
      ...(props.canUndo
        ? [
            {
              id: 'undo',
              label: 'Undo Last Edit',
              category: 'History',
              shortcut: '⌘Z',
              icon: <Undo2 className="h-3.5 w-3.5" />,
              run: props.onUndo,
            },
          ]
        : []),
      ...(props.canRedo
        ? [
            {
              id: 'redo',
              label: 'Redo Edit',
              category: 'History',
              shortcut: '⌘⇧Z',
              icon: <Redo2 className="h-3.5 w-3.5" />,
              run: props.onRedo,
            },
          ]
        : []),
      {
        id: 'minimize',
        label: 'Minimize Studio to Edge Pill',
        category: 'Studio',
        shortcut: '⌘\\',
        icon: <Minimize2 className="h-3.5 w-3.5" />,
        run: props.onMinimize,
      },
      {
        id: 'exit',
        label: 'Exit Morph Studio',
        category: 'Studio',
        icon: <X className="h-3.5 w-3.5 text-figma-red" />,
        run: props.onCloseEditor,
      },
    ];
  }, [props]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q) ||
        (item.shortcut && item.shortcut.toLowerCase().includes(q))
    );
  }, [items, query]);

  useEffect(() => {
    setCursor(0);
  }, [query]);

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        props.onClose();
      }
    };
    window.addEventListener('keydown', onGlobalKey, true);
    return () => window.removeEventListener('keydown', onGlobalKey, true);
  }, [props.onClose]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      props.onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => (filtered.length > 0 ? (c + 1) % filtered.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => (filtered.length > 0 ? (c - 1 + filtered.length) % filtered.length : 0));
      return;
    }
    if (e.key === 'Enter' && filtered[cursor]) {
      e.preventDefault();
      filtered[cursor].run();
      props.onClose();
    }
  };

  const placeholder =
    props.mode === 'lens'
      ? 'Jump to inspect, system, audit, bug bot, remix, or studio...'
      : 'Search Morph commands (bug bot, wireframe, viewport, theme...)';

  return (
    <div
      data-morph-ignore="true"
      className="pointer-events-auto fixed inset-0 z-[2147483647] flex items-start justify-center bg-black/50 px-3 pt-[14vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Morph Command Palette"
        onKeyDown={handleKeyDown}
        className="morph-surface morph-enter w-full max-w-[468px] overflow-hidden rounded-[24px] bg-surface-sc/96 text-ink ring-1 ring-outline-variant/75 backdrop-blur-xl shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-outline-variant/60 px-4 py-3 transition-colors focus-within:border-primary/65">
          <Search className="h-4 w-4 shrink-0 text-ink-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent text-[12.5px] text-ink outline-none focus-visible:outline-none placeholder:text-ink-muted"
          />
          <button
            type="button"
            onClick={props.onClose}
            aria-label="Close command palette"
            className="flex h-7 w-7 items-center justify-center rounded-full text-ink-muted transition-colors hover:bg-surface-sc-high hover:text-ink"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-[340px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <MorphEmptyState
              compact
              icon={SearchX}
              title="No matching commands"
              description={`No tools or shortcuts match "${query.trim()}".`}
              action={{
                label: 'Clear search',
                variant: 'tonal',
                onClick: () => {
                  setQuery('');
                  inputRef.current?.focus();
                },
              }}
            />
          ) : (
            filtered.map((item, idx) => (
              <button
                key={item.id}
                type="button"
                onMouseEnter={() => setCursor(idx)}
                onClick={() => {
                  item.run();
                  props.onClose();
                }}
                className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[11.5px] transition-colors ${
                  idx === cursor
                    ? 'bg-primary-container/55 text-ink'
                    : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
                }`}
              >
                <span className="flex min-w-0 items-center gap-2.5">
                  <span className="shrink-0 text-ink-muted">{item.icon}</span>
                  <span className="truncate font-medium text-ink">{item.label}</span>
                  {item.active && (
                    <span className="rounded-full bg-primary-container px-2 py-0.5 text-[9px] font-semibold text-on-primary-container">
                      ON
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-2">
                  <span className="text-[10px] text-ink-subtle">{item.category}</span>
                  {item.shortcut && (
                    <kbd className="rounded-md bg-surface-sc-high px-1.5 py-0.5 font-mono text-[9px] text-ink-muted">
                      {item.shortcut}
                    </kbd>
                  )}
                </span>
              </button>
            ))
          )}
        </div>

        <div className="flex items-center justify-between border-t border-outline-variant/60 bg-surface-sc-low/80 px-4 py-2 text-[10px] text-ink-subtle">
          <span className="inline-flex items-center gap-1">
            <Command className="h-3 w-3" />K to toggle · Esc to close
          </span>
          <span>Arrow keys + Enter</span>
        </div>
      </div>
    </div>
  );
};
