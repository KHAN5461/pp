import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronRight,
  ClipboardPaste,
  Code2,
  EyeOff,
  LayoutGrid,
  Paintbrush,
  Type,
  Wand2,
} from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import { getAllSkills, loadSkillsState, type MorphAgentSkill } from '../../core/ai/skillsStore';
import { formatShortcut } from '../../utils/shortcuts';
import { clampMenuWithSubmenu, computeViewportSafeArea, type ViewportSafeArea } from '../../core/dom/floatingLayout';
import { clearGlobalActivePopover, setGlobalActivePopover } from '../hooks/useCanvasUiState';

export interface CanvasContextMenuProps {
  x: number;
  y: number;
  componentName: string;
  tagName?: string;
  isReactComponent?: boolean;
  isTextNode?: boolean;
  isContainer?: boolean;
  hasCopiedStyle: boolean;
  safeArea?: ViewportSafeArea;
  onEditText?: () => void;
  onSelectParent: () => void;
  onCopyStyles: () => void;
  onPasteStyles: () => void;
  onCopySectionDna: () => void;
  onApplySkill: (skill: MorphAgentSkill) => void;
  onHideSection: () => void;
  onJumpToIde: () => void;
  onClose: () => void;
}

const TEXT_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'p', 'span', 'button', 'a', 'label', 'li']);

interface MenuEntry {
  id: string;
  group: 'selection' | 'style' | 'structure';
  disabled?: boolean;
  isSubmenu?: boolean;
  run: () => void;
}

/**
 * Pure helper computing next active menu item index while skipping disabled entries.
 */
export function moveActiveMenuIndex(
  entries: ReadonlyArray<{ disabled?: boolean }>,
  currentIndex: number,
  direction: 1 | -1
): number {
  const len = entries.length;
  if (len === 0) return -1;
  let idx = currentIndex < 0 ? (direction === 1 ? -1 : 0) : currentIndex;
  for (let step = 0; step < len; step++) {
    idx = (idx + direction + len) % len;
    if (!entries[idx]?.disabled) return idx;
  }
  return -1;
}

/**
 * Figma-grade right-click Canvas context menu v2.
 * - Measured 2-axis viewport clamping for both menu and nested `Apply Skill` submenu inside `safeArea`.
 * - Full keyboard navigation (`ArrowUp`/`ArrowDown`, `ArrowRight`/`ArrowLeft`, `Enter`, `Escape`).
 * - Context-aware grouping with 1px hairline dividers.
 */
export const CanvasContextMenu: React.FC<CanvasContextMenuProps> = ({
  x,
  y,
  componentName,
  tagName,
  isReactComponent = false,
  isTextNode,
  isContainer = true,
  hasCopiedStyle,
  safeArea,
  onEditText,
  onSelectParent,
  onCopyStyles,
  onPasteStyles,
  onCopySectionDna,
  onApplySkill,
  onHideSection,
  onJumpToIde,
  onClose,
}) => {
  const [skillSubmenuOpen, setSkillSubmenuOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [layout, setLayout] = useState(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const area = safeArea ?? computeViewportSafeArea({ vw, vh });
    return clampMenuWithSubmenu({
      x,
      y,
      menuSize: { width: 236, height: 296 },
      submenuSize: { width: 196, height: 232 },
      safeArea: area,
    });
  });

  const menuRef = useRef<HTMLDivElement | null>(null);
  const submenuRef = useRef<HTMLDivElement | null>(null);
  const skills = useMemo(() => getAllSkills(loadSkillsState().customSkills).slice(0, 8), []);

  const showEditText =
    Boolean(onEditText) &&
    (isTextNode ?? Boolean(tagName && TEXT_TAGS.has(tagName.toLowerCase())));

  const entries = useMemo<MenuEntry[]>(() => {
    const list: MenuEntry[] = [];
    if (showEditText && onEditText) {
      list.push({
        id: 'edit-text',
        group: 'selection',
        run: () => {
          onEditText();
          onClose();
        },
      });
    }
    list.push({
      id: 'select-parent',
      group: 'selection',
      run: () => {
        onSelectParent();
        onClose();
      },
    });
    list.push({
      id: 'copy-styles',
      group: 'style',
      run: () => {
        onCopyStyles();
        onClose();
      },
    });
    list.push({
      id: 'paste-styles',
      group: 'style',
      disabled: !hasCopiedStyle,
      run: () => {
        onPasteStyles();
        onClose();
      },
    });
    if (isContainer) {
      list.push({
        id: 'copy-dna',
        group: 'style',
        run: () => {
          onCopySectionDna();
          onClose();
        },
      });
    }
    list.push({
      id: 'apply-skill',
      group: 'style',
      isSubmenu: true,
      run: () => setSkillSubmenuOpen((v) => !v),
    });
    if (isContainer) {
      list.push({
        id: 'hide-section',
        group: 'structure',
        run: () => {
          onHideSection();
          onClose();
        },
      });
    }
    list.push({
      id: 'jump-ide',
      group: 'structure',
      run: () => {
        onJumpToIde();
        onClose();
      },
    });
    return list;
  }, [
    hasCopiedStyle,
    isContainer,
    onClose,
    onCopySectionDna,
    onCopyStyles,
    onEditText,
    onHideSection,
    onJumpToIde,
    onPasteStyles,
    onSelectParent,
    showEditText,
  ]);

  useEffect(() => {
    setGlobalActivePopover('context-menu');
    return () => clearGlobalActivePopover('context-menu');
  }, []);

  useLayoutEffect(() => {
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
    const area = safeArea ?? computeViewportSafeArea({ vw, vh });
    const menuEl = menuRef.current;
    const subEl = submenuRef.current;
    const menuRect = menuEl?.getBoundingClientRect();
    const subRect = subEl?.getBoundingClientRect();
    const next = clampMenuWithSubmenu({
      x,
      y,
      menuSize: {
        width: menuRect ? Math.ceil(menuRect.width) : 236,
        height: menuRect ? Math.ceil(menuRect.height) : 296,
      },
      submenuSize: {
        width: subRect ? Math.ceil(subRect.width) : 196,
        height: subRect ? Math.ceil(subRect.height) : 232,
      },
      safeArea: area,
    });
    setLayout((prev) =>
      prev.left === next.left &&
      prev.top === next.top &&
      prev.flipSubmenuX === next.flipSubmenuX &&
      prev.flipSubmenuY === next.flipSubmenuY
        ? prev
        : next
    );
  }, [safeArea, skillSubmenuOpen, x, y, entries.length]);

  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const node = menuRef.current;
      if (!node) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (!path.includes(node) && !(e.target instanceof Node && node.contains(e.target))) {
        onClose();
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (skillSubmenuOpen) {
          setSkillSubmenuOpen(false);
        } else {
          onClose();
        }
        return;
      }
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((cur) => moveActiveMenuIndex(entries, cur, 1));
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        e.stopPropagation();
        setActiveIndex((cur) => moveActiveMenuIndex(entries, cur, -1));
        return;
      }
      if (e.key === 'ArrowRight') {
        const current = entries[activeIndex];
        if (current?.isSubmenu) {
          e.preventDefault();
          e.stopPropagation();
          setSkillSubmenuOpen(true);
        }
        return;
      }
      if (e.key === 'ArrowLeft') {
        if (skillSubmenuOpen) {
          e.preventDefault();
          e.stopPropagation();
          setSkillSubmenuOpen(false);
        }
        return;
      }
      if (e.key === 'Enter') {
        const current = entries[activeIndex];
        if (current && !current.disabled) {
          e.preventDefault();
          e.stopPropagation();
          current.run();
        }
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [activeIndex, entries, onClose, skillSubmenuOpen]);

  const itemClass = (idx: number, highlight = false) =>
    `flex h-8 w-full items-center justify-between gap-2 rounded-[8px] px-2.5 text-left text-[12px] font-medium transition-colors duration-[120ms] disabled:opacity-45 ${
      idx === activeIndex
        ? 'bg-surface-sc-highest text-ink'
        : highlight
          ? 'bg-[#8B5CF6]/12 text-ink hover:bg-surface-sc-highest'
          : 'bg-surface-sc-high text-ink hover:bg-surface-sc-highest'
    }`;

  const renderEntry = (entry: MenuEntry, idx: number) => {
    switch (entry.id) {
      case 'edit-text':
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            data-active={idx === activeIndex ? 'true' : undefined}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={entry.run}
            className={itemClass(idx)}
          >
            <span className="inline-flex items-center gap-2">
              <Type className="h-3.5 w-3.5 text-[#2563EB]" strokeWidth={1.75} />
              <span>Edit Text</span>
            </span>
            <kbd className="font-mono text-[11px] text-ink-subtle">Enter</kbd>
          </button>
        );
      case 'select-parent':
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            data-active={idx === activeIndex ? 'true' : undefined}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={entry.run}
            className={itemClass(idx)}
          >
            <span className="inline-flex items-center gap-2">
              <ArrowUp className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
              <span>Select Parent</span>
            </span>
            <kbd className="font-mono text-[11px] text-ink-subtle">{formatShortcut('Shift+Enter')}</kbd>
          </button>
        );
      case 'copy-styles':
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            data-active={idx === activeIndex ? 'true' : undefined}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={entry.run}
            className={itemClass(idx)}
          >
            <span className="inline-flex items-center gap-2">
              <Paintbrush className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
              <span>Copy Styles</span>
            </span>
            <kbd className="font-mono text-[11px] text-ink-subtle">{formatShortcut('Mod+Alt+C')}</kbd>
          </button>
        );
      case 'paste-styles':
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            disabled={entry.disabled}
            data-active={idx === activeIndex ? 'true' : undefined}
            onMouseEnter={() => {
              if (!entry.disabled) setActiveIndex(idx);
            }}
            onClick={entry.run}
            className={itemClass(idx)}
          >
            <span className="inline-flex items-center gap-2">
              <ClipboardPaste className="h-3.5 w-3.5 text-[#10B981]" strokeWidth={1.75} />
              <span>Paste Styles</span>
            </span>
            <kbd className="font-mono text-[11px] text-ink-subtle">{formatShortcut('Mod+Alt+V')}</kbd>
          </button>
        );
      case 'copy-dna':
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            data-active={idx === activeIndex ? 'true' : undefined}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={entry.run}
            className={itemClass(idx)}
          >
            <span className="inline-flex items-center gap-2">
              <LayoutGrid className="h-3.5 w-3.5 text-[#2563EB]" strokeWidth={1.75} />
              <span>Copy Section DNA</span>
            </span>
          </button>
        );
      case 'apply-skill':
        return (
          <div
            key={entry.id}
            className="relative"
            onMouseEnter={() => {
              setActiveIndex(idx);
              setSkillSubmenuOpen(true);
            }}
            onMouseLeave={() => setSkillSubmenuOpen(false)}
          >
            <button
              type="button"
              role="menuitem"
              aria-expanded={skillSubmenuOpen}
              data-active={idx === activeIndex ? 'true' : undefined}
              onClick={entry.run}
              className={itemClass(idx)}
            >
              <span className="inline-flex items-center gap-2">
                <Wand2 className="h-3.5 w-3.5 text-[#8B5CF6]" strokeWidth={1.75} />
                <span>Apply Skill…</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
            </button>

            {skillSubmenuOpen && (
              <div
                ref={submenuRef}
                role="menu"
                data-flip-x={layout.flipSubmenuX ? 'true' : 'false'}
                data-flip-y={layout.flipSubmenuY ? 'true' : 'false'}
                className={`absolute w-48 space-y-0.5 rounded-[10px] bg-surface-sc p-1 shadow-xl ${
                  layout.flipSubmenuX ? 'right-full mr-1.5' : 'left-full ml-1.5'
                } ${layout.flipSubmenuY ? 'bottom-0' : 'top-0'}`}
                style={{ border: '1px solid var(--morph-hairline)' }}
              >
                {skills.map((skill) => (
                  <button
                    key={skill.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      onApplySkill(skill);
                      onClose();
                    }}
                    className="flex h-7 w-full items-center justify-between gap-2 rounded-[7px] bg-surface-sc-high px-2 text-left text-[11px] font-medium text-ink hover:bg-surface-sc-highest"
                  >
                    <span className="truncate">{skill.name}</span>
                    <span className="shrink-0 text-[11px] text-ink-subtle">{skill.scope}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        );
      case 'hide-section':
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            data-active={idx === activeIndex ? 'true' : undefined}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={entry.run}
            className={itemClass(idx)}
          >
            <span className="inline-flex items-center gap-2">
              <EyeOff className="h-3.5 w-3.5 text-[#F59E0B]" strokeWidth={1.75} />
              <span>Hide Section</span>
            </span>
          </button>
        );
      case 'jump-ide':
        return (
          <button
            key={entry.id}
            type="button"
            role="menuitem"
            data-active={idx === activeIndex ? 'true' : undefined}
            onMouseEnter={() => setActiveIndex(idx)}
            onClick={entry.run}
            className={itemClass(idx, isReactComponent)}
          >
            <span className="inline-flex items-center gap-2">
              <Code2 className="h-3.5 w-3.5 text-[#8B5CF6]" strokeWidth={1.75} />
              <span>Jump to IDE</span>
            </span>
            <kbd className="font-mono text-[11px] text-ink-subtle">&lt;/&gt;</kbd>
          </button>
        );
      default:
        return null;
    }
  };

  return (
    <div
      ref={menuRef}
      role="menu"
      data-morph-ignore="true"
      aria-label={`Canvas actions for ${componentName}`}
      className="morph-glass pointer-events-auto fixed w-[236px] space-y-1 rounded-[12px] p-1.5 text-ink shadow-2xl"
      style={{
        left: layout.left,
        top: layout.top,
        zIndex: Z_LAYERS.OVERLAY_MENUS,
        border: '1px solid var(--morph-hairline)',
      }}
    >
      <div className="truncate px-2 py-1 font-mono text-[11px] font-medium text-ink-subtle">
        &lt;{componentName} /&gt;
      </div>

      {entries.map((entry, idx) => {
        const prevGroup = idx > 0 ? entries[idx - 1].group : entry.group;
        return (
          <React.Fragment key={entry.id}>
            {idx > 0 && prevGroup !== entry.group && (
              <div className="my-1 h-px bg-[var(--morph-hairline)]" role="separator" />
            )}
            {renderEntry(entry, idx)}
          </React.Fragment>
        );
      })}
    </div>
  );
};
