import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, LayoutGrid, Sparkles, Wand2 } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import {
  getAllSkills,
  loadSkillsState,
  toggleActiveSkill,
  type MorphAgentSkill,
} from '../../core/ai/skillsStore';
import {
  computeViewportSafeArea,
  getStickyHeaderBottom,
  placeFloatingSurface,
  type FloatingPlacement,
  type ViewportSafeArea,
} from '../../core/dom/floatingLayout';
import type { SimpleRect } from '../../core/dom/geometry';
import { isQuietGestureMode, useCanvasUiState } from '../hooks/useCanvasUiState';

export type LandmarkSwapPreset = 'bento' | 'split-60-40' | 'minimal-stack' | 'hide';

interface LandmarkQuickSwapBarProps {
  rect: { top: number; left: number; width: number; height: number };
  toolbarRect?: SimpleRect | null;
  safeArea?: ViewportSafeArea;
  componentName: string;
  onSwapLayout: (preset: LandmarkSwapPreset) => void;
  onTryThreeDirections?: () => void;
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
 * Uses `placeFloatingSurface()` to sit on the opposite edge from `SelectionMiniToolbar`
 * with zero overlap inside `safeArea`, and syncs with the unified One Active Popover bus.
 */
export const LandmarkQuickSwapBar: React.FC<LandmarkQuickSwapBarProps> = ({
  rect,
  toolbarRect = null,
  safeArea: safeAreaProp,
  componentName,
  onSwapLayout,
  onTryThreeDirections,
  onSkillChanged,
}) => {
  const { activePopover, setActivePopover, interactionMode } = useCanvasUiState();
  const [skillsState, setSkillsState] = useState(() => loadSkillsState());
  const rootRef = useRef<HTMLDivElement | null>(null);

  const openMenu: 'none' | 'layout' | 'skill' =
    activePopover === 'landmark-layout'
      ? 'layout'
      : activePopover === 'landmark-skill'
        ? 'skill'
        : 'none';

  const quietHidden =
    isQuietGestureMode(interactionMode) ||
    interactionMode === 'editing-text' ||
    interactionMode === 'play';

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
        setActivePopover('none');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setActivePopover('none');
      }
    };
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [openMenu, setActivePopover]);

  const allSkills = getAllSkills(skillsState.customSkills);
  const activeSkill = allSkills.find((s) => skillsState.activeSkillIds.includes(s.id)) ?? null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const safeArea =
    safeAreaProp ??
    computeViewportSafeArea({
      vw,
      vh,
      stickyHeaderBottom: getStickyHeaderBottom(vh, 64),
    });

  const anchorRect: SimpleRect = {
    top: rect.top,
    left: rect.left,
    right: rect.left + rect.width,
    bottom: rect.top + rect.height,
    width: rect.width,
    height: rect.height,
  };

  // Prefer the opposite vertical edge from SelectionMiniToolbar to eliminate collisions
  const toolbarIsAbove =
    toolbarRect !== null && toolbarRect.top < anchorRect.top + anchorRect.height * 0.4;
  const preferredPlacements: FloatingPlacement[] = toolbarIsAbove
    ? ['bottom-start', 'bottom-center', 'top-start', 'top-center', 'right-start', 'left-start']
    : ['top-start', 'top-center', 'bottom-start', 'bottom-center', 'right-start', 'left-start'];

  const placed = placeFloatingSurface({
    anchorRect,
    surfaceSize: { width: onTryThreeDirections ? 364 : 256, height: 32 },
    safeArea,
    preferredPlacements,
    avoidRects: toolbarRect ? [toolbarRect] : [],
    gap: 10,
  });

  return (
    <div
      ref={rootRef}
      data-morph-ignore="true"
      data-placement={placed.placement}
      aria-label={`Landmark quick-swap for ${componentName}`}
      className={`morph-glass fixed flex h-8 items-center gap-0.5 rounded-[10px] p-1 text-[11px] text-ink shadow-xl transition-opacity duration-150 ${
        quietHidden ? 'pointer-events-none opacity-0' : 'pointer-events-auto opacity-100'
      }`}
      style={{
        top: placed.rect.top,
        left: placed.rect.left,
        zIndex: Z_LAYERS.MINI_TOOLBAR - 1,
        border: '1px solid var(--morph-hairline)',
      }}
    >
      {/* Left Dropdown: Structural Layout Swap */}
      <div className="relative">
        <button
          type="button"
          aria-expanded={openMenu === 'layout'}
          onClick={() =>
            setActivePopover(openMenu === 'layout' ? 'none' : 'landmark-layout')
          }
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
                  setActivePopover('none');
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
          onClick={() =>
            setActivePopover(openMenu === 'skill' ? 'none' : 'landmark-skill')
          }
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
                    setActivePopover('none');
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

      {onTryThreeDirections && (
        <>
          <span className="mx-0.5 h-3.5 w-px bg-[var(--morph-hairline)]" aria-hidden="true" />
          <button
            type="button"
            onClick={() => {
              setActivePopover('none');
              onTryThreeDirections();
            }}
            className="inline-flex h-6 items-center gap-1 rounded-[7px] bg-[#2563EB] px-2 font-medium whitespace-nowrap text-white transition-colors hover:bg-[#1D4ED8]"
          >
            <Sparkles className="h-3 w-3 shrink-0" strokeWidth={1.75} />
            <span>Try 3 Directions</span>
          </button>
        </>
      )}
    </div>
  );
};
