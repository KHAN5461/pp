import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Command,
  Expand,
  Grid,
  Layers,
  Minimize2,
  Monitor,
  Moon,
  PanelLeft,
  PanelRight,
  Redo2,
  Search,
  Shrink,
  Smartphone,
  Sun,
  Tablet,
  Undo2,
  X,
} from 'lucide-react';

export interface CommandItem {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  active?: boolean;
  icon: React.ReactNode;
  run: () => void;
}

interface CommandPaletteProps {
  theme: 'dark' | 'light';
  compactMode: boolean;
  wireframe: boolean;
  showLayers: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  snapToScale: boolean;
  dockSide: 'left' | 'center' | 'right';
  canUndo: boolean;
  canRedo: boolean;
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

export const CommandPalette: React.FC<CommandPaletteProps> = ({
  theme,
  compactMode,
  wireframe,
  showLayers,
  viewportMode,
  snapToScale,
  dockSide,
  canUndo,
  canRedo,
  onToggleWireframe,
  onToggleLayers,
  onSetViewport,
  onToggleSnap,
  onToggleTheme,
  onToggleCompact,
  onChangeDockSide,
  onUndo,
  onRedo,
  onMinimize,
  onCloseEditor,
  onClose,
}) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const items: CommandItem[] = useMemo(
    () => [
      {
        id: 'wireframe',
        label: wireframe ? 'Hide Layout Outlines' : 'Show Layout Outlines',
        category: 'Canvas',
        shortcut: 'G',
        active: wireframe,
        icon: <Grid className="h-3.5 w-3.5" />,
        run: onToggleWireframe,
      },
      {
        id: 'layers',
        label: showLayers ? 'Hide Component Layers' : 'Show Component Layers',
        category: 'Canvas',
        shortcut: 'L',
        active: showLayers,
        icon: <Layers className="h-3.5 w-3.5" />,
        run: onToggleLayers,
      },
      {
        id: 'vp-full',
        label: 'Viewport: Full Desktop',
        category: 'Responsive',
        active: viewportMode === 'full',
        icon: <Monitor className="h-3.5 w-3.5" />,
        run: () => onSetViewport('full'),
      },
      {
        id: 'vp-tablet',
        label: 'Viewport: Tablet (768px)',
        category: 'Responsive',
        active: viewportMode === 'tablet',
        icon: <Tablet className="h-3.5 w-3.5" />,
        run: () => onSetViewport('tablet'),
      },
      {
        id: 'vp-mobile',
        label: 'Viewport: Mobile (390px)',
        category: 'Responsive',
        active: viewportMode === 'mobile',
        icon: <Smartphone className="h-3.5 w-3.5" />,
        run: () => onSetViewport('mobile'),
      },
      {
        id: 'tw-snap',
        label: snapToScale ? 'Tailwind: Switch to Exact [px]' : 'Tailwind: Snap to Scale',
        category: 'Compiler',
        active: snapToScale,
        icon: <Command className="h-3.5 w-3.5" />,
        run: onToggleSnap,
      },
      {
        id: 'theme',
        label: theme === 'dark' ? 'Switch to Light Studio' : 'Switch to Dark Studio',
        category: 'Studio',
        icon: theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />,
        run: onToggleTheme,
      },
      {
        id: 'compact',
        label: compactMode ? 'Expanded Inspector Width' : 'Compact Inspector Mode',
        category: 'Studio',
        active: compactMode,
        icon: compactMode ? <Expand className="h-3.5 w-3.5" /> : <Shrink className="h-3.5 w-3.5" />,
        run: onToggleCompact,
      },
      {
        id: 'dock-right',
        label: 'Dock Inspector Right',
        category: 'Studio',
        active: dockSide === 'right',
        icon: <PanelRight className="h-3.5 w-3.5" />,
        run: () => onChangeDockSide('right'),
      },
      {
        id: 'dock-left',
        label: 'Dock Inspector Left',
        category: 'Studio',
        active: dockSide === 'left',
        icon: <PanelLeft className="h-3.5 w-3.5" />,
        run: () => onChangeDockSide('left'),
      },
      ...(canUndo
        ? [
            {
              id: 'undo',
              label: 'Undo Last Edit',
              category: 'History',
              shortcut: '⌘Z',
              icon: <Undo2 className="h-3.5 w-3.5" />,
              run: onUndo,
            },
          ]
        : []),
      ...(canRedo
        ? [
            {
              id: 'redo',
              label: 'Redo Edit',
              category: 'History',
              shortcut: '⌘⇧Z',
              icon: <Redo2 className="h-3.5 w-3.5" />,
              run: onRedo,
            },
          ]
        : []),
      {
        id: 'minimize',
        label: 'Minimize Studio to Edge Pill',
        category: 'Studio',
        shortcut: '⌘\\',
        icon: <Minimize2 className="h-3.5 w-3.5" />,
        run: onMinimize,
      },
      {
        id: 'exit',
        label: 'Exit Morph Studio',
        category: 'Studio',
        icon: <X className="h-3.5 w-3.5 text-figma-red" />,
        run: onCloseEditor,
      },
    ],
    [
      wireframe,
      showLayers,
      viewportMode,
      snapToScale,
      theme,
      compactMode,
      dockSide,
      canUndo,
      canRedo,
      onToggleWireframe,
      onToggleLayers,
      onSetViewport,
      onToggleSnap,
      onToggleTheme,
      onToggleCompact,
      onChangeDockSide,
      onUndo,
      onRedo,
      onMinimize,
      onCloseEditor,
    ]
  );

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

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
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
      onClose();
    }
  };

  return (
    <div
      className="pointer-events-auto fixed inset-0 z-[2147483647] flex items-start justify-center bg-black/45 px-3 pt-16 backdrop-blur-[2px] sm:pt-24"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="morph-surface morph-enter w-full max-w-md overflow-hidden rounded-xl border border-surface-border bg-surface text-ink">
        <div className="flex items-center gap-2 border-b border-surface-border px-3 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-ink-muted" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Search Morph commands (wireframe, viewport, theme...)"
            className="flex-1 bg-transparent text-xs text-ink outline-none placeholder:text-ink-muted"
          />
          <kbd className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">Esc</kbd>
        </div>

        <div className="max-h-72 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="px-3 py-6 text-center text-[11px] text-ink-muted">No matching commands</div>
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
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[11px] transition-colors ${
                  idx === cursor ? 'bg-figma-blue/15 text-ink' : 'text-ink hover:bg-surface-hover'
                }`}
              >
                <span className="flex items-center gap-2.5">
                  <span className="text-ink-muted">{item.icon}</span>
                  <span className="font-medium">{item.label}</span>
                  {item.active && (
                    <span className="rounded bg-figma-blue/20 px-1.5 py-0.5 text-[9px] font-semibold text-figma-blue">
                      ON
                    </span>
                  )}
                </span>
                <span className="flex items-center gap-2">
                  <span className="text-[10px] text-ink-subtle">{item.category}</span>
                  {item.shortcut && (
                    <kbd className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[9px] text-ink-muted">
                      {item.shortcut}
                    </kbd>
                  )}
                </span>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
};
