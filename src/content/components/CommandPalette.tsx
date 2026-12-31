import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Z_LAYERS } from '../zLayers';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';
import {
  Command,
  Copy,
  Crosshair,
  FileCode2,
  GitCompare,
  Grid,
  Keyboard,
  Layers,
  MessageSquarePlus,
  Minimize2,
  Monitor,
  Moon,
  MousePointerClick,
  PanelLeft,
  PanelRight,
  Pipette,
  Redo2,
  RefreshCw,
  Ruler,
  Search,
  SearchX,
  ShieldCheck,
  SlidersHorizontal,
  Smartphone,
  Sun,
  Tablet,
  Undo2,
  Ungroup,
  Wand2,
  X,
} from 'lucide-react';
import { MorphEmptyState } from './ui/MorphEmptyState';
import { formatShortcut } from '../../utils/shortcuts';
import type { PseudoStateMode, QuickActionKind } from '../../types/editor';
import {
  COMMAND_GROUP_ORDER,
  groupAndFilterCommands,
  type SearchableCommand,
} from '../../utils/discoveryState';
import {
  getAllSkills,
  loadSkillsState,
  toggleActiveSkill,
} from '../../core/ai/skillsStore';
import { loadSectionDna } from '../../core/dom/sectionDna';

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
  aiAutonomyMode?: 'autopilot' | 'review-first';
  interactionMode?: 'design' | 'action';
  onToggleInteractionMode?: () => void;
  onToggleAiAutonomyMode?: () => void;
  onAskAiPrompt?: (prompt: string) => void;
  onToggleSystem?: () => void;
  onToggleCompanion?: () => void;
  onOpenExport?: () => void;
  onOpenShortcuts?: () => void;
  onEyedropper?: () => void;
  onUngroup?: () => void;
  onDuplicate?: () => void;
  onMorphIntoDna?: () => void;
  onPinPseudoState?: (state: PseudoStateMode) => void;
  onToggleWireframe: () => void;
  onToggleLayers: () => void;
  onSetViewport: (mode: 'full' | 'tablet' | 'mobile') => void;
  onToggleSnap: () => void;
  onToggleTheme: () => void;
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
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const onCloseRef = useRef(props.onClose);
  onCloseRef.current = props.onClose;
  const handleEscape = useCallback(() => {
    onCloseRef.current();
  }, []);

  useDialogFocusTrap(dialogRef, true, handleEscape);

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
          label: 'Grab — Element & Props',
          category: 'Lens',
          keywords: ['grab', 'element', 'inspect', 'component', 'props'],
          icon: <Crosshair className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />,
          run: () => props.onSelectAction('grab-component'),
        },
        {
          id: 'system',
          label: 'System — DESIGN.md, Tokens & Assets',
          category: 'Lens',
          keywords: ['tokens', 'brand', 'color', 'typography', 'design system', 'svg', 'image', 'assets', 'fonts', 'design.md'],
          icon: <FileCode2 className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />,
          run: () => props.onSelectAction('design-md'),
        },
        {
          id: 'audit',
          label: 'Audit — Score, Contrast & Deep Scan',
          category: 'Lens',
          keywords: ['a11y', 'contrast', 'audit', 'mobile', 'accessibility', 'score'],
          icon: <ShieldCheck className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />,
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
                icon: <GitCompare className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />,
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
      // ── Selection (only when an element is selected) ────────
      ...(props.hasSelection
        ? [
            ...(props.onDuplicate
              ? [
                  {
                    id: 'duplicate',
                    label: 'Duplicate Selected Element',
                    category: 'Selection',
                    shortcut: formatShortcut('Mod+D'),
                    keywords: ['duplicate', 'clone', 'copy', 'repeat', 'element'],
                    icon: <Copy className="h-3.5 w-3.5" />,
                    run: props.onDuplicate,
                  },
                ]
              : []),
            ...(props.onUngroup
              ? [
                  {
                    id: 'ungroup',
                    label: 'Ungroup Wrapper Element',
                    category: 'Selection',
                    shortcut: formatShortcut('Shift+Mod+G'),
                    keywords: ['ungroup', 'unwrap', 'remove wrapper', 'flex', 'div', 'layout'],
                    icon: <Ungroup className="h-3.5 w-3.5" />,
                    run: props.onUngroup,
                  },
                ]
              : []),
            ...(props.onEyedropper
              ? [
                  {
                    id: 'eyedropper',
                    label: 'Sample Color with EyeDropper',
                    category: 'Selection',
                    shortcut: 'I',
                    keywords: ['color', 'eyedropper', 'pipette', 'sample', 'pick', 'hex', 'fill'],
                    icon: <Pipette className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />,
                    run: props.onEyedropper,
                  },
                ]
              : []),
            ...(props.onPinPseudoState
              ? [
                  {
                    id: 'pseudo-hover',
                    label: 'Pin :hover Interactive State',
                    category: 'Selection',
                    active: props.pseudoState === 'hover',
                    keywords: ['hover', 'pseudo', 'state', 'interactive', 'css', 'pin'],
                    icon: <MousePointerClick className="h-3.5 w-3.5" />,
                    run: () => props.onPinPseudoState?.(props.pseudoState === 'hover' ? 'default' : 'hover'),
                  },
                  {
                    id: 'pseudo-focus',
                    label: 'Pin :focus Interactive State',
                    category: 'Selection',
                    active: props.pseudoState === 'focus',
                    keywords: ['focus', 'pseudo', 'state', 'ring', 'outline', 'a11y', 'pin'],
                    icon: <MousePointerClick className="h-3.5 w-3.5" />,
                    run: () => props.onPinPseudoState?.(props.pseudoState === 'focus' ? 'default' : 'focus'),
                  },
                ]
              : []),
          ]
        : []),

      // ── AI & Lens ───────────────────────────────────────────
      ...(props.onToggleCompanion
        ? [
            {
              id: 'companion',
              label: props.companionOpen ? 'Hide Morph Companion' : 'Ask Morph AI',
              category: 'AI & Lens',
              shortcut: '/',
              active: props.companionOpen,
              keywords: ['ai', 'ask', 'companion', 'review', 'diff', 'restyle', 'chat', 'screenshot'],
              icon: <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />,
              run: props.onToggleCompanion,
            },
          ]
        : []),
      ...(props.onToggleAiAutonomyMode
        ? [
            {
              id: 'ai-autonomy',
              label:
                props.aiAutonomyMode === 'autopilot'
                  ? 'AI Mode: Autopilot (Switch to Review First)'
                  : 'AI Mode: Review First (Switch to Autopilot)',
              category: 'AI & Lens',
              active: props.aiAutonomyMode === 'autopilot',
              keywords: ['ai', 'autopilot', 'review', 'autonomy', 'mode', 'confirm', 'auto'],
              icon: <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--morph-emerald-fg)]" />,
              run: props.onToggleAiAutonomyMode,
            },
          ]
        : []),
      ...(props.onToggleSystem
        ? [
            {
              id: 'system',
              label: props.systemOpen ? 'Hide Morph Lens' : 'Open Morph Lens',
              category: 'AI & Lens',
              shortcut: formatShortcut('Shift+E'),
              active: props.systemOpen,
              keywords: ['lens', 'system', 'tokens', 'audit', 'assets', 'contrast', 'a11y', 'design.md'],
              icon: <FileCode2 className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />,
              run: props.onToggleSystem,
            },
          ]
        : []),
      ...(() => {
        const dna = loadSectionDna();
        if (!dna || !props.onMorphIntoDna) return [];
        return [
          {
            id: 'morph-section-dna',
            label: `Morph into Grabbed Layout (${dna.name})`,
            category: 'AI & Lens',
            keywords: ['dna', 'section', 'layout', 'morph', 'steal', 'blueprint', 'grid'],
            icon: <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />,
            run: props.onMorphIntoDna,
          },
        ];
      })(),
      ...(() => {
        const skillsState = loadSkillsState();
        const activeSet = new Set(skillsState.activeSkillIds);
        return getAllSkills(skillsState.customSkills).map((skill) => ({
          id: `skill-${skill.id}`,
          label: `${activeSet.has(skill.id) ? 'Disable' : 'Enable'} Skill: ${skill.name}`,
          category: 'AI & Lens',
          active: activeSet.has(skill.id),
          keywords: [
            'skill',
            'agent',
            skill.scope,
            skill.name.toLowerCase(),
            ...(skill.trigger ? [skill.trigger.replace('/', '')] : []),
            ...(skill.autoMatch ?? []),
          ],
          icon: <Wand2 className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />,
          run: () => {
            toggleActiveSkill(loadSkillsState(), skill.id);
          },
        }));
      })(),

      // ── Canvas & View ───────────────────────────────────────
      ...(props.onToggleInteractionMode
        ? [
            {
              id: 'interaction-mode',
              label:
                props.interactionMode === 'action'
                  ? 'Switch to Design Mode (Edit Canvas)'
                  : 'Switch to Action Mode (Interact with Page)',
              category: 'Canvas & View',
              shortcut: formatShortcut('Shift+A'),
              active: props.interactionMode === 'action',
              keywords: ['action', 'design', 'play', 'interact', 'click', 'mode', 'dropdown', 'modal'],
              icon: <MousePointerClick className="h-3.5 w-3.5 text-amber-400" />,
              run: props.onToggleInteractionMode,
            },
          ]
        : []),
      {
        id: 'wireframe',
        label: props.wireframe ? 'Hide Layout Outlines' : 'Show Layout Outlines',
        category: 'Canvas & View',
        shortcut: 'G',
        active: props.wireframe,
        keywords: ['wireframe', 'outlines', 'grid', 'boxes', 'layout', 'debug'],
        icon: <Grid className="h-3.5 w-3.5" />,
        run: props.onToggleWireframe,
      },
      {
        id: 'layers',
        label: props.showLayers ? 'Hide Component Layers' : 'Show Component Layers',
        category: 'Canvas & View',
        shortcut: 'L',
        active: props.showLayers,
        keywords: ['layers', 'tree', 'dom', 'components', 'hierarchy', 'hidden', 'locked'],
        icon: <Layers className="h-3.5 w-3.5" />,
        run: props.onToggleLayers,
      },
      {
        id: 'vp-mobile',
        label: 'Viewport: Mobile (390px)',
        category: 'Canvas & View',
        active: props.viewportMode === 'mobile',
        keywords: ['mobile', 'phone', '390', 'responsive', 'overflow', 'viewport', 'small'],
        icon: <Smartphone className="h-3.5 w-3.5" />,
        run: () => props.onSetViewport('mobile'),
      },
      {
        id: 'vp-tablet',
        label: 'Viewport: Tablet (768px)',
        category: 'Canvas & View',
        active: props.viewportMode === 'tablet',
        keywords: ['tablet', 'ipad', '768', 'responsive', 'viewport', 'medium'],
        icon: <Tablet className="h-3.5 w-3.5" />,
        run: () => props.onSetViewport('tablet'),
      },
      {
        id: 'vp-full',
        label: 'Viewport: Full Desktop',
        category: 'Canvas & View',
        active: props.viewportMode === 'full',
        keywords: ['desktop', 'full', 'reset', 'responsive', 'viewport', 'wide'],
        icon: <Monitor className="h-3.5 w-3.5" />,
        run: () => props.onSetViewport('full'),
      },
      {
        id: 'tw-snap',
        label: props.snapToScale ? 'Tailwind: Switch to Exact [px]' : 'Tailwind: Snap to Scale',
        category: 'Canvas & View',
        active: props.snapToScale,
        keywords: ['tailwind', 'snap', 'scale', 'spacing', 'tokens', 'exact', 'px'],
        icon: <Ruler className="h-3.5 w-3.5" />,
        run: props.onToggleSnap,
      },
      ...(props.canUndo
        ? [
            {
              id: 'undo',
              label: 'Undo Last Edit',
              category: 'Canvas & View',
              shortcut: formatShortcut('Mod+Z'),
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
              category: 'Canvas & View',
              shortcut: formatShortcut('Mod+Shift+Z'),
              keywords: ['redo', 'forward', 'history'],
              icon: <Redo2 className="h-3.5 w-3.5" />,
              run: props.onRedo,
            },
          ]
        : []),

      // ── Export & Workspace ──────────────────────────────────
      ...(props.onOpenExport
        ? [
            {
              id: 'export',
              label: 'Export Prompt, Diff & MCP',
              category: 'Export & Workspace',
              shortcut: formatShortcut('Mod+E'),
              keywords: ['export', 'prompt', 'cursor', 'claude', 'json', 'patch', 'diff', 'mcp', 'copy', 'ide'],
              icon: <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--morph-primary-fg)]" />,
              run: props.onOpenExport,
            },
          ]
        : []),
      {
        id: 'flip-dock',
        label: props.dockSide === 'right' ? 'Flip Inspector to Left' : 'Flip Inspector to Right',
        category: 'Export & Workspace',
        keywords: ['dock', 'flip', 'left', 'right', 'inspector', 'panel', 'side'],
        icon:
          props.dockSide === 'right' ? (
            <PanelLeft className="h-3.5 w-3.5" />
          ) : (
            <PanelRight className="h-3.5 w-3.5" />
          ),
        run: () => props.onChangeDockSide(props.dockSide === 'right' ? 'left' : 'right'),
      },
      {
        id: 'theme',
        label: props.theme === 'dark' ? 'Switch to Light Studio' : 'Switch to Dark Studio',
        category: 'Export & Workspace',
        keywords: ['theme', 'dark', 'light', 'studio', 'appearance'],
        icon: props.theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />,
        run: props.onToggleTheme,
      },
      ...(props.onOpenShortcuts
        ? [
            {
              id: 'shortcuts',
              label: 'Keyboard Shortcuts & Feature Map',
              category: 'Export & Workspace',
              shortcut: '?',
              keywords: ['help', 'shortcuts', 'keys', 'cheat sheet', 'hotkeys', 'map'],
              icon: <Keyboard className="h-3.5 w-3.5" />,
              run: props.onOpenShortcuts,
            },
          ]
        : []),
      {
        id: 'minimize',
        label: 'Minimize Studio to Edge Pill',
        category: 'Export & Workspace',
        shortcut: formatShortcut('Mod+\\'),
        keywords: ['minimize', 'collapse', 'hide', 'pill', 'workspace'],
        icon: <Minimize2 className="h-3.5 w-3.5" />,
        run: props.onMinimize,
      },
      {
        id: 'exit',
        label: 'Exit Morph Studio',
        category: 'Export & Workspace',
        keywords: ['exit', 'close', 'quit', 'stop'],
        icon: <X className="h-3.5 w-3.5 text-[var(--morph-danger-fg)]" />,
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

  const trimmedQuery = query.trim();
  const spotlightItem: CommandItem | null = useMemo(() => {
    if (props.mode === 'lens' || !props.onAskAiPrompt || trimmedQuery.length < 3) return null;
    return {
      id: 'ask-ai-query',
      label: `Ask Morph AI: "${trimmedQuery}"`,
      category: 'AI & Lens',
      shortcut: 'Enter',
      icon: <MessageSquarePlus className="h-3.5 w-3.5 text-[var(--morph-emerald-fg)]" />,
      run: () => props.onAskAiPrompt?.(trimmedQuery),
    };
  }, [props, trimmedQuery]);

  const effectiveFlat = useMemo(
    () => (spotlightItem ? [...flat, spotlightItem] : flat),
    [flat, spotlightItem]
  );

  useEffect(() => {
    setCursor(0);
  }, [query]);

  const flatRef = useRef(effectiveFlat);
  flatRef.current = effectiveFlat;
  const cursorRef = useRef(cursor);
  cursorRef.current = cursor;
  const executedRef = useRef(false);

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

  const placeholder =
    props.mode === 'lens'
      ? 'Jump to grab, system, audit, or studio…'
      : 'Search actions or ask Morph AI…';

  let flatIndex = -1;

  return (
    <div
      data-morph-ignore="true"
      style={{ zIndex: Z_LAYERS.OVERLAY_MENUS }}
      className="pointer-events-auto fixed inset-0 flex items-start justify-center bg-black/60 px-3 pt-[14vh]"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) props.onClose();
      }}
    >
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label="Morph Command Palette"
        className="morph-surface morph-popover-enter morph-glass w-full max-w-[488px] overflow-hidden rounded-[20px] text-ink ring-1 ring-outline-variant/75 shadow-2xl"
      >
        <div className="flex items-center gap-2.5 border-b border-outline-variant/60 px-4 py-3 transition-colors focus-within:border-primary/65">
          <Search className="h-4 w-4 shrink-0 text-ink-muted" />
          <input
            ref={inputRef}
            data-autofocus="true"
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={placeholder}
            className="min-w-0 flex-1 bg-transparent text-[12px] text-ink outline-none focus-visible:outline-none placeholder:text-ink-muted"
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
          {effectiveFlat.length === 0 ? (
            <MorphEmptyState
              compact
              icon={SearchX}
              title="No matching commands"
              description={`No tools or shortcuts match "${trimmedQuery}".`}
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
                  <div className="px-3 pt-1 pb-0.5 text-[11px] font-semibold uppercase tracking-[0.06em] text-ink-subtle">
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
                        className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[11px] transition-colors ${
                          idx === cursor
                            ? 'bg-primary-container/55 text-ink'
                            : 'text-ink-muted hover:bg-surface-sc-high hover:text-ink'
                        }`}
                      >
                        <span className="flex min-w-0 items-center gap-2.5">
                          <span className="shrink-0 text-ink-muted">{item.icon}</span>
                          <span className="truncate font-medium text-ink">{item.label}</span>
                          {item.active && (
                            <span className="rounded-full bg-primary-container px-2 py-0.5 text-[11px] font-semibold text-primary-on-container">
                              ON
                            </span>
                          )}
                        </span>
                        {item.shortcut && (
                          <kbd className="shrink-0 rounded-md bg-surface-sc-high px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                            {item.shortcut}
                          </kbd>
                        )}
                      </button>
                    );
                  })}
                </div>
              ))}
              {spotlightItem && (() => {
                flatIndex += 1;
                const idx = flatIndex;
                return (
                  <div className={groups.length > 0 ? 'border-t border-outline-variant/60 pt-2' : ''}>
                    <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.06em] text-[var(--morph-emerald-fg)]">
                      AI & Lens
                    </div>
                    <button
                      key={spotlightItem.id}
                      type="button"
                      onMouseEnter={() => setCursor(idx)}
                      onClick={() => {
                        spotlightItem.run();
                        props.onClose();
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-[11px] transition-colors ${
                        idx === cursor
                          ? 'bg-[#10B981]/15 text-ink ring-1 ring-[#10B981]/45'
                          : 'bg-[#10B981]/8 text-ink hover:bg-[#10B981]/15'
                      }`}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="shrink-0">{spotlightItem.icon}</span>
                        <span className="truncate font-medium text-ink">{spotlightItem.label}</span>
                      </span>
                      {spotlightItem.shortcut && (
                        <kbd className="shrink-0 rounded-md bg-[#10B981]/15 px-1.5 py-0.5 font-mono text-[11px] text-[var(--morph-emerald-fg)]">
                          {spotlightItem.shortcut}
                        </kbd>
                      )}
                    </button>
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-outline-variant/60 bg-surface-sc-high px-4 py-2 text-[11px] text-ink-subtle">
          <span className="inline-flex items-center gap-1">
            <Command className="h-3 w-3" />K to toggle · ? for shortcuts
          </span>
          <span>Esc to close · ↑↓ Enter</span>
        </div>
      </div>
    </div>
  );
};
