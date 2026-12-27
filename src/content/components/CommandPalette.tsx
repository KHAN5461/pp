import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import {
  Command,
  Copy,
  Crosshair,
  Expand,
  Eye,
  FileCode2,
  GitCompare,
  Grid,
  Image as ImageIcon,
  Keyboard,
  Layers,
  MessageSquarePlus,
  Minimize2,
  Monitor,
  Moon,
  MousePointerClick,
  Palette,
  PanelLeft,
  PanelRight,
  Pipette,
  Redo2,
  RefreshCw,
  Search,
  SearchX,
  ShieldCheck,
  Shrink,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Tablet,
  Undo2,
  Ungroup,
  X,
} from 'lucide-react';
import { MorphEmptyState } from './ui/MorphEmptyState';
import type { PseudoStateMode, QuickActionKind } from '../../types/editor';
import {
  COMMAND_GROUP_ORDER,
  groupAndFilterCommands,
  type SearchableCommand,
} from '../../utils/discoveryState';

export interface CommandItem extends SearchableCommand {
  id: string;
  label: string;
  category: string;
  shortcut?: string;
  keywords?: string[];
  active?: boolean;
  icon: React.ReactNode;
  run: () => void;
}

interface StudioPaletteProps {
  mode?: 'studio';
  theme: 'dark' | 'light';
  compactMode: boolean;
  autoPeek?: boolean;
  wireframe: boolean;
  showLayers: boolean;
  viewportMode: 'full' | 'tablet' | 'mobile';
  snapToScale: boolean;
  dockSide: 'left' | 'center' | 'right';
  canUndo: boolean;
  canRedo: boolean;
  systemOpen?: boolean;
  companionOpen?: boolean;
  hasSelection?: boolean;
  pseudoState?: PseudoStateMode;
  onToggleSystem?: () => void;
  onToggleCompanion?: () => void;
  onToggleAutoPeek?: () => void;
  onRemixTheme?: () => void;
  onOpenExport?: () => void;
  onOpenExportPrCard?: () => void;
  onOpenShortcuts?: () => void;
  onEyedropper?: () => void;
  onUngroup?: () => void;
  onDuplicate?: () => void;
  onPinPseudoState?: (state: PseudoStateMode) => void;
  onToggleOverridePeek?: () => void;
  onToggleSpacePeek?: () => void;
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
  onSelectAction: (action: QuickActionKind) => void;
  onRescan: () => void;
  onOpenStudio: () => void;
  onToggleTheme: () => void;
  onToggleCompare: () => void;
  onClose: () => void;
}

export type CommandPaletteProps = StudioPaletteProps | LensPaletteProps;

const LENS_GROUP_ORDER = ['Lens', 'Studio', 'Workspace'] as const;

export const CommandPalette: React.FC<CommandPaletteProps> = (props) => {
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const focusInput = () => {
      inputRef.current?.focus({ preventScroll: true });
    };
    const raf = window.requestAnimationFrame(focusInput);
    const timer = window.setTimeout(focusInput, 16);
    return () => {
      window.cancelAnimationFrame(raf);
      window.clearTimeout(timer);
    };
  }, []);

  const items: CommandItem[] = useMemo(() => {
    if (props.mode === 'lens') {
      const lensItems: CommandItem[] = [
        {
          id: 'inspect',
          label: 'Inspect — Grab Element & Props',
          category: 'Lens',
          keywords: ['grab', 'element', 'inspect', 'component', 'props'],
          icon: <Crosshair className="h-3.5 w-3.5 text-primary" />,
          run: () => props.onSelectAction('grab-component'),
        },
        {
          id: 'system-md',
          label: 'System — design.md & Brand Tokens',
          category: 'Lens',
          keywords: ['tokens', 'brand', 'color', 'typography', 'design system'],
          icon: <FileCode2 className="h-3.5 w-3.5 text-primary" />,
          run: () => props.onSelectAction('design-md'),
        },
        {
          id: 'system-assets',
          label: 'System — Component Tree & Assets',
          category: 'Lens',
          keywords: ['svg', 'image', 'assets', 'tree', 'inventory'],
          icon: <Layers className="h-3.5 w-3.5 text-primary" />,
          run: () => props.onSelectAction('assets'),
        },
        {
          id: 'system-theme',
          label: 'Remix Theme — Live Palette Preview',
          category: 'Lens',
          keywords: ['color', 'palette', 'theme', 'remix', 'dark', 'light'],
          icon: <Palette className="h-3.5 w-3.5 text-primary" />,
          run: () => props.onSelectAction('theme-remix'),
        },
        {
          id: 'audit',
          label: 'Audit — Score, Contrast & Deep Scan',
          category: 'Lens',
          keywords: ['a11y', 'contrast', 'audit', 'mobile', 'accessibility', 'score'],
          icon: <ShieldCheck className="h-3.5 w-3.5 text-primary" />,
          run: () => props.onSelectAction('page-audit'),
        },
        {
          id: 'studio',
          label: 'Open Editor Studio',
          category: 'Studio',
          keywords: ['edit', 'canvas', 'inspector', 'studio'],
          icon: <SlidersHorizontal className="h-3.5 w-3.5 text-ink-muted" />,
          run: props.onOpenStudio,
        },
        ...(props.hasEdits
          ? [
              {
                id: 'compare',
                label: props.compareOriginal ? 'Show Live Edits' : 'Compare Before / After',
                category: 'Studio',
                keywords: ['diff', 'before', 'after', 'original', 'peek', 'compare'],
                active: props.compareOriginal,
                icon: <GitCompare className="h-3.5 w-3.5 text-primary" />,
                run: props.onToggleCompare,
              },
            ]
          : []),
        {
          id: 'rescan',
          label: 'Rescan Current Page',
          category: 'Lens',
          keywords: ['refresh', 'scan', 'rescan', 'reload'],
          icon: <RefreshCw className="h-3.5 w-3.5 text-ink-muted" />,
          run: props.onRescan,
        },
        {
          id: 'theme',
          label: props.theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
          category: 'Workspace',
          keywords: ['theme', 'dark', 'light', 'appearance'],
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

    const studioItems: CommandItem[] = [
      // ── Edit & Layout ───────────────────────────────────────
      ...(props.onUngroup
        ? [
            {
              id: 'ungroup',
              label: 'Ungroup Wrapper Element',
              category: 'Edit & Layout',
              shortcut: '⇧⌘G',
              keywords: ['ungroup', 'unwrap', 'remove wrapper', 'flex', 'div', 'layout'],
              icon: <Ungroup className="h-3.5 w-3.5" />,
              run: props.onUngroup,
            },
          ]
        : []),
      ...(props.onDuplicate
        ? [
            {
              id: 'duplicate',
              label: 'Duplicate Selected Element',
              category: 'Edit & Layout',
              shortcut: '⌘D',
              keywords: ['duplicate', 'clone', 'copy', 'repeat', 'element'],
              icon: <Copy className="h-3.5 w-3.5" />,
              run: props.onDuplicate,
            },
          ]
        : []),
      ...(props.onEyedropper
        ? [
            {
              id: 'eyedropper',
              label: 'Sample Color with EyeDropper',
              category: 'Edit & Layout',
              shortcut: 'I',
              keywords: ['color', 'eyedropper', 'pipette', 'sample', 'pick', 'hex', 'fill'],
              icon: <Pipette className="h-3.5 w-3.5 text-primary" />,
              run: props.onEyedropper,
            },
          ]
        : []),
      ...(props.onPinPseudoState
        ? [
            {
              id: 'pseudo-hover',
              label: 'Pin :hover Interactive State',
              category: 'Edit & Layout',
              active: props.pseudoState === 'hover',
              keywords: ['hover', 'pseudo', 'state', 'interactive', 'css', 'pin'],
              icon: <MousePointerClick className="h-3.5 w-3.5" />,
              run: () => props.onPinPseudoState?.(props.pseudoState === 'hover' ? 'default' : 'hover'),
            },
            {
              id: 'pseudo-focus',
              label: 'Pin :focus Interactive State',
              category: 'Edit & Layout',
              active: props.pseudoState === 'focus',
              keywords: ['focus', 'pseudo', 'state', 'ring', 'outline', 'a11y', 'pin'],
              icon: <MousePointerClick className="h-3.5 w-3.5" />,
              run: () => props.onPinPseudoState?.(props.pseudoState === 'focus' ? 'default' : 'focus'),
            },
          ]
        : []),
      {
        id: 'tw-snap',
        label: props.snapToScale ? 'Tailwind: Switch to Exact [px]' : 'Tailwind: Snap to Scale',
        category: 'Edit & Layout',
        active: props.snapToScale,
        keywords: ['tailwind', 'snap', 'scale', 'spacing', 'tokens', 'exact', 'px'],
        icon: <Command className="h-3.5 w-3.5" />,
        run: props.onToggleSnap,
      },
      ...(props.canUndo
        ? [
            {
              id: 'undo',
              label: 'Undo Last Edit',
              category: 'Edit & Layout',
              shortcut: '⌘Z',
              keywords: ['undo', 'revert', 'back', 'history'],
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
              category: 'Edit & Layout',
              shortcut: '⌘⇧Z',
              keywords: ['redo', 'forward', 'history'],
              icon: <Redo2 className="h-3.5 w-3.5" />,
              run: props.onRedo,
            },
          ]
        : []),

      // ── Inspect & Peek ──────────────────────────────────────
      ...(props.onToggleOverridePeek
        ? [
            {
              id: 'override-peek',
              label: 'Compare Original CSS (Hold \\)',
              category: 'Inspect & Peek',
              shortcut: '\\',
              keywords: ['compare', 'original', 'before', 'after', 'override', 'peek', 'diff', 'css'],
              icon: <GitCompare className="h-3.5 w-3.5 text-primary" />,
              run: props.onToggleOverridePeek,
            },
          ]
        : []),
      ...(props.onToggleAutoPeek
        ? [
            {
              id: 'auto-peek',
              label: props.autoPeek ? 'Disable Auto-Peek on scroll' : 'Toggle Auto-Peek on scroll',
              category: 'Inspect & Peek',
              active: props.autoPeek,
              keywords: ['auto', 'peek', 'scroll', 'dim', 'fade', 'inspector'],
              icon: <Eye className="h-3.5 w-3.5" />,
              run: props.onToggleAutoPeek,
            },
          ]
        : []),
      ...(props.onToggleSpacePeek
        ? [
            {
              id: 'space-peek',
              label: 'Peek Clean App (Hide Studio)',
              category: 'Inspect & Peek',
              shortcut: 'Space',
              keywords: ['peek', 'hide', 'clean', 'preview', 'space'],
              icon: <Eye className="h-3.5 w-3.5" />,
              run: props.onToggleSpacePeek,
            },
          ]
        : []),
      {
        id: 'wireframe',
        label: props.wireframe ? 'Hide Layout Outlines' : 'Show Layout Outlines',
        category: 'Inspect & Peek',
        shortcut: 'G',
        active: props.wireframe,
        keywords: ['wireframe', 'outlines', 'grid', 'boxes', 'layout', 'debug'],
        icon: <Grid className="h-3.5 w-3.5" />,
        run: props.onToggleWireframe,
      },
      {
        id: 'layers',
        label: props.showLayers ? 'Hide Component Layers' : 'Show Component Layers',
        category: 'Inspect & Peek',
        shortcut: 'L',
        active: props.showLayers,
        keywords: ['layers', 'tree', 'dom', 'components', 'hierarchy', 'hidden', 'locked'],
        icon: <Layers className="h-3.5 w-3.5" />,
        run: props.onToggleLayers,
      },
      {
        id: 'vp-mobile',
        label: 'Viewport: Mobile (390px)',
        category: 'Inspect & Peek',
        active: props.viewportMode === 'mobile',
        keywords: ['mobile', 'phone', '390', 'responsive', 'overflow', 'viewport', 'small'],
        icon: <Smartphone className="h-3.5 w-3.5" />,
        run: () => props.onSetViewport('mobile'),
      },
      {
        id: 'vp-tablet',
        label: 'Viewport: Tablet (768px)',
        category: 'Inspect & Peek',
        active: props.viewportMode === 'tablet',
        keywords: ['tablet', 'ipad', '768', 'responsive', 'viewport', 'medium'],
        icon: <Tablet className="h-3.5 w-3.5" />,
        run: () => props.onSetViewport('tablet'),
      },
      {
        id: 'vp-full',
        label: 'Viewport: Full Desktop',
        category: 'Inspect & Peek',
        active: props.viewportMode === 'full',
        keywords: ['desktop', 'full', 'reset', 'responsive', 'viewport', 'wide'],
        icon: <Monitor className="h-3.5 w-3.5" />,
        run: () => props.onSetViewport('full'),
      },
      ...(props.onOpenShortcuts
        ? [
            {
              id: 'shortcuts',
              label: 'Keyboard Shortcuts & Feature Map',
              category: 'Inspect & Peek',
              shortcut: '?',
              keywords: ['help', 'shortcuts', 'keys', 'cheat sheet', 'hotkeys', 'map'],
              icon: <Keyboard className="h-3.5 w-3.5" />,
              run: props.onOpenShortcuts,
            },
          ]
        : []),
      {
        id: 'dock-right',
        label: 'Dock Inspector Right',
        category: 'Inspect & Peek',
        active: props.dockSide === 'right',
        keywords: ['dock', 'right', 'inspector', 'panel', 'side'],
        icon: <PanelRight className="h-3.5 w-3.5" />,
        run: () => props.onChangeDockSide('right'),
      },
      {
        id: 'dock-left',
        label: 'Dock Inspector Left',
        category: 'Inspect & Peek',
        active: props.dockSide === 'left',
        keywords: ['dock', 'left', 'inspector', 'panel', 'side'],
        icon: <PanelLeft className="h-3.5 w-3.5" />,
        run: () => props.onChangeDockSide('left'),
      },
      {
        id: 'compact',
        label: props.compactMode ? 'Expanded Inspector Width' : 'Compact Inspector Mode',
        category: 'Inspect & Peek',
        active: props.compactMode,
        keywords: ['compact', 'narrow', 'wide', 'inspector', 'density'],
        icon: props.compactMode ? <Expand className="h-3.5 w-3.5" /> : <Shrink className="h-3.5 w-3.5" />,
        run: props.onToggleCompact,
      },
      {
        id: 'theme',
        label: props.theme === 'dark' ? 'Switch to Light Studio' : 'Switch to Dark Studio',
        category: 'Inspect & Peek',
        keywords: ['theme', 'dark', 'light', 'studio', 'appearance'],
        icon: props.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />,
        run: props.onToggleTheme,
      },

      // ── AI & Lens ───────────────────────────────────────────
      ...(props.onToggleCompanion
        ? [
            {
              id: 'companion',
              label: props.companionOpen ? 'Hide Morph Companion' : 'Ask Morph (@review, @diff, @issue)',
              category: 'AI & Lens',
              shortcut: '/',
              active: props.companionOpen,
              keywords: ['ai', 'ask', 'companion', 'review', 'diff', 'issue', 'restyle', 'chat', 'screenshot'],
              icon: <MessageSquarePlus className="h-3.5 w-3.5 text-primary" />,
              run: props.onToggleCompanion,
            },
          ]
        : []),
      ...(props.onToggleSystem
        ? [
            {
              id: 'system',
              label: props.systemOpen ? 'Hide Design System & Lens' : 'Open Design System & Lens Audit',
              category: 'AI & Lens',
              shortcut: '⇧E',
              active: props.systemOpen,
              keywords: ['lens', 'system', 'tokens', 'audit', 'assets', 'contrast', 'a11y', 'design.md'],
              icon: <FileCode2 className="h-3.5 w-3.5 text-primary" />,
              run: props.onToggleSystem,
            },
          ]
        : []),
      ...(props.onRemixTheme
        ? [
            {
              id: 'remix-theme',
              label: 'Remix Theme — Live Palette Preview',
              category: 'AI & Lens',
              keywords: ['color', 'palette', 'remix', 'theme', 'brand', 'swap'],
              icon: <Palette className="h-3.5 w-3.5 text-primary" />,
              run: props.onRemixTheme,
            },
          ]
        : []),

      // ── Export & IDE ────────────────────────────────────────
      ...(props.onOpenExport
        ? [
            {
              id: 'export',
              label: 'Export Prompt, Diff & MCP',
              category: 'Export & IDE',
              shortcut: '⌘E',
              keywords: ['export', 'prompt', 'cursor', 'claude', 'json', 'patch', 'diff', 'mcp', 'copy', 'ide'],
              icon: <SlidersHorizontal className="h-3.5 w-3.5 text-primary" />,
              run: props.onOpenExport,
            },
          ]
        : []),
      ...(props.onOpenExportPrCard
        ? [
            {
              id: 'export-pr-card',
              label: 'Copy Visual PR Card (PNG Summary)',
              category: 'Export & IDE',
              keywords: ['pr', 'pull request', 'card', 'png', 'image', 'screenshot', 'summary', 'share', 'github', 'linear'],
              icon: <ImageIcon className="h-3.5 w-3.5 text-[#10B981]" />,
              run: props.onOpenExportPrCard,
            },
          ]
        : []),
      {
        id: 'minimize',
        label: 'Minimize Studio to Edge Pill',
        category: 'Export & IDE',
        shortcut: '⌘\\',
        keywords: ['minimize', 'collapse', 'hide', 'pill', 'workspace'],
        icon: <Minimize2 className="h-3.5 w-3.5" />,
        run: props.onMinimize,
      },
      {
        id: 'exit',
        label: 'Exit Morph Studio',
        category: 'Export & IDE',
        keywords: ['exit', 'close', 'quit', 'stop'],
        icon: <X className="h-3.5 w-3.5 text-figma-red" />,
        run: props.onCloseEditor,
      },
    ];

    return studioItems;
  }, [props]);

  const groupOrder = props.mode === 'lens' ? LENS_GROUP_ORDER : COMMAND_GROUP_ORDER;
  const { groups, flat } = useMemo(
    () => groupAndFilterCommands(items, query, groupOrder),
    [items, query, groupOrder]
  );

  useEffect(() => {
    setCursor(0);
  }, [query]);

  const flatRef = useRef(flat);
  flatRef.current = flat;
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;
  const executedRef = useRef(false);
  const onCloseRef = useRef(props.onClose);
  onCloseRef.current = props.onClose;

  const executeHighlighted = () => {
    if (executedRef.current) return;
    const list = flatRef.current;
    if (list.length === 0) return;
    const safeIdx = Math.max(0, Math.min(cursorRef.current, list.length - 1));
    const target = list[safeIdx];
    if (!target) return;
    executedRef.current = true;
    target.run();
    onCloseRef.current();
  };

  useEffect(() => {
    const onGlobalKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setCursor((c) => (flatRef.current.length > 0 ? (c + 1) % flatRef.current.length : 0));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setCursor((c) =>
          flatRef.current.length > 0 ? (c - 1 + flatRef.current.length) % flatRef.current.length : 0
        );
        return;
      }
      if (e.key === 'Enter' && !e.isComposing && !e.repeat) {
        const list = flatRef.current;
        if (list.length === 0) return;
        e.preventDefault();
        e.stopPropagation();
        executeHighlighted();
      }
    };
    window.addEventListener('keydown', onGlobalKey, true);
    return () => window.removeEventListener('keydown', onGlobalKey, true);
  }, []);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      props.onClose();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setCursor((c) => (flat.length > 0 ? (c + 1) % flat.length : 0));
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setCursor((c) => (flat.length > 0 ? (c - 1 + flat.length) % flat.length : 0));
      return;
    }
    if (e.key === 'Enter' && !e.nativeEvent.isComposing && !e.repeat && flat.length > 0) {
      e.preventDefault();
      e.stopPropagation();
      executeHighlighted();
    }
  };

  const placeholder =
    props.mode === 'lens'
      ? 'Jump to inspect, system, audit, or studio...'
      : 'Try "hover", "mobile", "color", "ungroup", or "PR"...';

  let flatIndex = -1;

  return (
    <div
      data-morph-ignore="true"
      style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
      className="pointer-events-auto fixed inset-0 flex items-start justify-center bg-black/50 px-3 pt-[14vh] backdrop-blur-[2px]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Morph Command Palette"
        onKeyDown={handleKeyDown}
        className="morph-surface morph-enter morph-glass w-full max-w-[488px] overflow-hidden rounded-[24px] text-ink ring-1 ring-outline-variant/75 shadow-2xl"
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

        <div className="max-h-[380px] overflow-y-auto p-2">
          {flat.length === 0 ? (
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
            <div className="space-y-2.5">
              {groups.map((group) => (
                <div key={group.name} className="space-y-0.5">
                  <div className="px-3 pt-1 pb-0.5 text-[10px] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
                    {group.name}
                  </div>
                  {group.items.map((item) => {
                    flatIndex += 1;
                    const idx = flatIndex;
                    return (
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
                        {item.shortcut && (
                          <kbd className="shrink-0 rounded-md bg-surface-sc-high px-1.5 py-0.5 font-mono text-[9.5px] text-ink-muted">
                            {item.shortcut}
                          </kbd>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-outline-variant/60 bg-surface-sc-low/80 px-4 py-2 text-[10px] text-ink-subtle">
          <span className="inline-flex items-center gap-1">
            <Command className="h-3 w-3" />K to toggle · ? for shortcuts · Esc to close
          </span>
          <span>Arrow keys + Enter</span>
        </div>
      </div>
    </div>
  );
};
