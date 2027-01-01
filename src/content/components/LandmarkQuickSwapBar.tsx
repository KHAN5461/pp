import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, LayoutGrid, Wand2 } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import {
  getAllSkills,
  loadSkillsState,
  toggleActiveSkill,
  type MorphAgentSkill,
} from '../../core/ai/skillsStore';

export type LandmarkSwapPreset = 'bento' | 'split-60-40' | 'minimal-stack' | 'hide';

interface LandmarkQuickSwapBarProps {
  rect: { top: number; left: number; width: number; height: number };
  toolbarAvoidTop?: number | null;
  componentName: string;
  onSwapLayout: (preset: LandmarkSwapPreset) => void;
  onSkillChanged?: (skill: MorphAgentSkill) => void;
}

const LAYOUT_OPTIONS: ReadonlyArray<{ id: LandmarkSwapPreset; label: string }> = [
  { id: 'bento', label: 'Bento Grid' },
  { id: 'split-60-40', label: 'Split 60/40' },
  { id: 'minimal-stack', label: 'Minimal Stack' },
  { id: 'hide', label: 'Hide Section' },
];

/**
 * Floating dual-dropdown Landmark Quick-Swap pill bar for selected top-level landmarks.
 * Left dropdown: structural layout swap (wired to `structuralMorph.ts`).
 * Right dropdown: active Agent Skill switcher (wired to `skillsStore.ts`).
 */
export const LandmarkQuickSwapBar: React.FC<LandmarkQuickSwapBarProps> = ({
  rect,
  toolbarAvoidTop = null,
  componentName,
  onSwapLayout,
  onSkillChanged,
}) => {
  const [openMenu, setOpenMenu] = useState<'none' | 'layout' | 'skill'>('none');
  const [skillsState, setSkillsState] = useState(() => loadSkillsState());
  const rootRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const sync = () => setSkillsState(loadSkillsState());
    window.addEventListener('morph:skills-updated', sync);
    return () => window.removeEventListener('morph:skills-updated', sync);
  }, []);

  useEffect(() => {
    if (openMenu === 'none') return;
    const onPointerDown = (e: PointerEvent) => {
      const node = rootRef.current;
      if (!node) return;
      const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
      if (!path.includes(node) && !(e.target instanceof Node && node.contains(e.target))) {
        setOpenMenu('none');
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    return () => window.removeEventListener('pointerdown', onPointerDown, true);
  }, [openMenu]);

  const allSkills = getAllSkills(skillsState.customSkills);
  const activeSkill = allSkills.find((s) => skillsState.activeSkillIds.includes(s.id)) ?? null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  let stickyHeaderBottom = 64;
  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    const headers = document.querySelectorAll<HTMLElement>('header, nav');
    for (const el of headers) {
      if (el.closest('#visual-react-editor-root, [data-morph-ignore="true"]')) continue;
      const cs = window.getComputedStyle(el);
      if (cs.position !== 'sticky' && cs.position !== 'fixed') continue;
      const r = el.getBoundingClientRect();
      if (r.top <= 4 && r.bottom > stickyHeaderBottom && r.bottom < vh * 0.25) {
        stickyHeaderBottom = Math.ceil(r.bottom) + 8;
      }
    }
  }
  let top = Math.max(stickyHeaderBottom, rect.top - 42);
  if (toolbarAvoidTop !== null && Math.abs(top - toolbarAvoidTop) < 42) {
    top = Math.min(Math.max(stickyHeaderBottom, rect.top + 10), vh - 56);
  }
  top = Math.min(top, vh - 56);
  const left = Math.max(12, Math.min(vw - 320, rect.left));

  return (
    <div
      ref={rootRef}
      data-morph-ignore="true"
      aria-label={`Landmark quick-swap for ${componentName}`}
      className="morph-glass pointer-events-auto fixed flex h-8 items-center gap-0.5 rounded-[10px] p-1 text-[11px] text-ink shadow-xl"
      style={{
        top,
        left,
        zIndex: Z_LAYERS.MINI_TOOLBAR - 1,
        border: '1px solid var(--morph-hairline)',
      }}
    >
      {/* Left Dropdown: Structural Layout Swap */}
      <div className="relative">
        <button
          type="button"
          aria-expanded={openMenu === 'layout'}
          onClick={() => setOpenMenu((m) => (m === 'layout' ? 'none' : 'layout'))}
          className="inline-flex h-6 items-center gap-1 rounded-[7px] bg-surface-sc-high px-2 font-medium text-ink transition-colors hover:bg-surface-sc-highest"
        >
          <LayoutGrid className="h-3 w-3 shrink-0 text-[var(--morph-primary-fg)]" strokeWidth={1.75} />
          <span className="max-w-[96px] truncate">Layout</span>
          <ChevronDown className="h-3 w-3 shrink-0 text-ink-muted" strokeWidth={1.75} />
        </button>
        {openMenu === 'layout' && (
          <div
            className="morph-glass morph-popover-enter absolute left-0 top-full mt-1.5 w-40 rounded-[10px] p-1 shadow-xl"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            {LAYOUT_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => {
                  onSwapLayout(opt.id);
                  setOpenMenu('none');
                }}
                className={`flex h-7 w-full items-center rounded-[7px] px-2 text-left text-[11px] font-medium transition-colors hover:bg-surface-sc-highest ${
                  opt.id === 'hide' ? 'text-[var(--morph-warning-fg)]' : 'text-ink'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      <span className="mx-0.5 h-3.5 w-px bg-[var(--morph-hairline)]" aria-hidden="true" />

      {/* Right Dropdown: Active Skill Switcher */}
      <div className="relative">
        <button
          type="button"
          aria-expanded={openMenu === 'skill'}
          onClick={() => setOpenMenu((m) => (m === 'skill' ? 'none' : 'skill'))}
          className="inline-flex h-6 items-center gap-1 rounded-[7px] bg-surface-sc-high px-2 font-medium text-ink transition-colors hover:bg-surface-sc-highest"
        >
          <Wand2 className="h-3 w-3 shrink-0 text-[#8B5CF6]" strokeWidth={1.75} />
          <span className="max-w-[110px] truncate">{activeSkill ? activeSkill.name : 'Skill'}</span>
          <ChevronDown className="h-3 w-3 shrink-0 text-ink-muted" strokeWidth={1.75} />
        </button>
        {openMenu === 'skill' && (
          <div
            className="morph-glass morph-popover-enter absolute right-0 top-full mt-1.5 w-48 rounded-[10px] p-1 shadow-xl"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            {allSkills.slice(0, 8).map((skill) => {
              const active = skillsState.activeSkillIds.includes(skill.id);
              return (
                <button
                  key={skill.id}
                  type="button"
                  onClick={() => {
                    const next = toggleActiveSkill(loadSkillsState(), skill.id);
                    setSkillsState(next);
                    onSkillChanged?.(skill);
                    setOpenMenu('none');
                  }}
                  className={`flex h-7 w-full items-center justify-between gap-2 rounded-[7px] px-2 text-left text-[11px] font-medium transition-colors hover:bg-surface-sc-highest ${
                    active ? 'bg-[#2563EB]/15 text-[var(--morph-pill-active-fg)]' : 'text-ink'
                  }`}
                >
                  <span className="truncate">{skill.name}</span>
                  <span className="shrink-0 text-[11px] text-ink-subtle">{active ? 'On' : skill.scope}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
