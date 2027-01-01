import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUp,
  ChevronRight,
  ClipboardPaste,
  Code2,
  EyeOff,
  LayoutGrid,
  Paintbrush,
  Wand2,
} from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import { getAllSkills, loadSkillsState, type MorphAgentSkill } from '../../core/ai/skillsStore';
import { formatShortcut } from '../../utils/shortcuts';

export interface CanvasContextMenuProps {
  x: number;
  y: number;
  componentName: string;
  hasCopiedStyle: boolean;
  onSelectParent: () => void;
  onCopyStyles: () => void;
  onPasteStyles: () => void;
  onCopySectionDna: () => void;
  onApplySkill: (skill: MorphAgentSkill) => void;
  onHideSection: () => void;
  onJumpToIde: () => void;
  onClose: () => void;
}

/**
 * Viewport-clamped right-click Figma Canvas context menu.
 * Frosted outer shell with 100% solid interactive menu items and Apply Skill submenu.
 */
export const CanvasContextMenu: React.FC<CanvasContextMenuProps> = ({
  x,
  y,
  componentName,
  hasCopiedStyle,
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
  const menuRef = useRef<HTMLDivElement | null>(null);
  const skills = getAllSkills(loadSkillsState().customSkills);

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
        onClose();
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [onClose]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const menuWidth = 236;
  const menuHeight = 264;
  const left = Math.max(8, Math.min(vw - menuWidth - 8, Math.round(x)));
  const top = Math.max(8, Math.min(vh - menuHeight - 8, Math.round(y)));
  const flipSubmenuLeft = left + menuWidth + 196 > vw;

  const itemClass =
    'flex h-8 w-full items-center justify-between gap-2 rounded-[8px] bg-surface-sc-high px-2.5 text-left text-[12px] font-medium text-ink transition-colors duration-[120ms] hover:bg-surface-sc-highest';

  return (
    <div
      ref={menuRef}
      role="menu"
      data-morph-ignore="true"
      aria-label={`Canvas actions for ${componentName}`}
      className="morph-glass pointer-events-auto fixed w-[236px] space-y-1 rounded-[12px] p-1.5 text-ink shadow-2xl"
      style={{
        left,
        top,
        zIndex: Z_LAYERS.OVERLAY_MENUS,
        border: '1px solid var(--morph-hairline)',
      }}
    >
      <div className="px-2 py-1 font-mono text-[11px] font-medium text-ink-subtle truncate">
        &lt;{componentName} /&gt;
      </div>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onSelectParent();
          onClose();
        }}
        className={itemClass}
      >
        <span className="inline-flex items-center gap-2">
          <ArrowUp className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
          <span>Select Parent</span>
        </span>
        <kbd className="font-mono text-[11px] text-ink-subtle">{formatShortcut('Shift+Enter')}</kbd>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onCopyStyles();
          onClose();
        }}
        className={itemClass}
      >
        <span className="inline-flex items-center gap-2">
          <Paintbrush className="h-3.5 w-3.5 text-ink-muted" strokeWidth={1.75} />
          <span>Copy Styles</span>
        </span>
        <kbd className="font-mono text-[11px] text-ink-subtle">{formatShortcut('Mod+Alt+C')}</kbd>
      </button>

      <button
        type="button"
        role="menuitem"
        disabled={!hasCopiedStyle}
        onClick={() => {
          onPasteStyles();
          onClose();
        }}
        className={`${itemClass} disabled:opacity-45`}
      >
        <span className="inline-flex items-center gap-2">
          <ClipboardPaste className="h-3.5 w-3.5 text-[#10B981]" strokeWidth={1.75} />
          <span>Paste Styles</span>
        </span>
        <kbd className="font-mono text-[11px] text-ink-subtle">{formatShortcut('Mod+Alt+V')}</kbd>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onCopySectionDna();
          onClose();
        }}
        className={itemClass}
      >
        <span className="inline-flex items-center gap-2">
          <LayoutGrid className="h-3.5 w-3.5 text-[#2563EB]" strokeWidth={1.75} />
          <span>Copy Section DNA</span>
        </span>
      </button>

      {/* Apply Skill submenu */}
      <div
        className="relative"
        onMouseEnter={() => setSkillSubmenuOpen(true)}
        onMouseLeave={() => setSkillSubmenuOpen(false)}
      >
        <button
          type="button"
          role="menuitem"
          aria-expanded={skillSubmenuOpen}
          onClick={() => setSkillSubmenuOpen((v) => !v)}
          className={itemClass}
        >
          <span className="inline-flex items-center gap-2">
            <Wand2 className="h-3.5 w-3.5 text-[#8B5CF6]" strokeWidth={1.75} />
            <span>Apply Skill…</span>
          </span>
          <ChevronRight className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
        </button>

        {skillSubmenuOpen && (
          <div
            role="menu"
            className={`absolute top-0 w-48 space-y-0.5 rounded-[10px] bg-surface-sc p-1 shadow-xl ${
              flipSubmenuLeft ? 'right-full mr-1.5' : 'left-full ml-1.5'
            }`}
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            {skills.slice(0, 8).map((skill) => (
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

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onHideSection();
          onClose();
        }}
        className={itemClass}
      >
        <span className="inline-flex items-center gap-2">
          <EyeOff className="h-3.5 w-3.5 text-[#F59E0B]" strokeWidth={1.75} />
          <span>Hide Section</span>
        </span>
      </button>

      <button
        type="button"
        role="menuitem"
        onClick={() => {
          onJumpToIde();
          onClose();
        }}
        className={itemClass}
      >
        <span className="inline-flex items-center gap-2">
          <Code2 className="h-3.5 w-3.5 text-[#8B5CF6]" strokeWidth={1.75} />
          <span>Jump to IDE</span>
        </span>
        <kbd className="font-mono text-[11px] text-ink-subtle">&lt;/&gt;</kbd>
      </button>
    </div>
  );
};
