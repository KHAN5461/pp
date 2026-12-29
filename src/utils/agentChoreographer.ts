import type {
  LiveDesignPatch,
  SiteDesignDirectorPlan,
  StructuralRedesignCard,
} from '../types/editor';

export type ChoreographerPhase = 'scanning' | 'editing' | 'done' | 'rolled-back';
export type ChoreographerRunStatus = 'idle' | 'running' | 'paused' | 'completed' | 'stopped';

export interface ChoreographerLiveStep {
  id: string;
  kind: 'live';
  label: string;
  deltaSummary: string;
  patch: LiveDesignPatch;
}

export interface ChoreographerCodeStep {
  id: string;
  kind: 'code';
  label: string;
  fileLabel: string;
  deltaSummary: string;
  card: StructuralRedesignCard;
}

export type ChoreographerStep = ChoreographerLiveStep | ChoreographerCodeStep;

export function isSafeLivePatch(patch: LiveDesignPatch): boolean {
  if (patch.needsTarget) return false;
  const text = `${patch.id} ${patch.title} ${patch.lawBadge} ${patch.rationale}`.toLowerCase();
  const props = Object.keys(patch.cssOverrides || {}).map((k) => k.toLowerCase());
  return (
    /contrast|wcag|\baa\b/.test(text) ||
    /44px|tap|touch|fitts|hit target/.test(text) ||
    props.includes('minheight') ||
    props.includes('min-height') ||
    props.includes('minwidth') ||
    props.includes('min-width') ||
    ((props.includes('whitespace') || props.includes('white-space')) &&
      patch.cssOverrides.whiteSpace === 'nowrap')
  );
}

export function formatChoreographerDelta(cssOverrides: Record<string, string>): string {
  const entries = Object.entries(cssOverrides || {});
  if (entries.length === 0) return 'Live CSS polish';
  const [prop, val] = entries[0];
  const kebab = prop.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
  const shortVal = val.length > 18 ? `${val.slice(0, 17)}…` : val;
  return entries.length > 1
    ? `${kebab}: ${shortVal} (+${entries.length - 1})`
    : `${kebab}: ${shortVal}`;
}

export function getShortFileLabel(targetFiles: string[], fallbackSection: string): string {
  const first = targetFiles[0];
  if (!first) return fallbackSection || 'Export queue';
  const parts = first.split(/[\\/]/);
  return parts[parts.length - 1] || first;
}

export function buildChoreographerSteps(
  plan: SiteDesignDirectorPlan,
  opts?: { onlySafeLive?: boolean; includeCodePlans?: boolean }
): ChoreographerStep[] {
  const livePatches = plan.livePatches.filter((patch) => {
    if (patch.needsTarget) return false;
    return opts?.onlySafeLive ? isSafeLivePatch(patch) : true;
  });

  const liveSteps: ChoreographerLiveStep[] = livePatches.map((patch) => ({
    id: patch.id,
    kind: 'live',
    label: patch.targetLabel || patch.title,
    deltaSummary: formatChoreographerDelta(patch.cssOverrides),
    patch,
  }));

  const includeCode = opts?.includeCodePlans !== false;
  const codeSteps: ChoreographerCodeStep[] = includeCode
    ? plan.redesignBlueprints.map((card) => {
        const fileLabel = getShortFileLabel(card.targetFiles, card.sectionLabel);
        return {
          id: card.id,
          kind: 'code',
          label: card.sectionLabel || card.title,
          fileLabel,
          deltaSummary: `Queued for ${fileLabel}`,
          card,
        };
      })
    : [];

  return [...liveSteps, ...codeSteps];
}

export function isRectOffscreen(
  rect: { top: number; bottom: number; left: number; right: number },
  viewportW: number,
  viewportH: number,
  margin = 64
): boolean {
  if (viewportW <= 0 || viewportH <= 0) return false;
  return (
    rect.bottom < margin ||
    rect.top > viewportH - margin ||
    rect.right < 16 ||
    rect.left > viewportW - 16
  );
}

export function computeCursorPointFromRect(rect: {
  top: number;
  left: number;
  width: number;
  height: number;
}): { x: number; y: number } {
  const offsetX = Math.min(Math.max(rect.width * 0.28, 18), 110);
  const offsetY = Math.min(Math.max(rect.height * 0.35, 14), 56);
  return {
    x: Math.round(rect.left + offsetX),
    y: Math.round(rect.top + offsetY),
  };
}

export function buildHaloBadgeText(
  phase: ChoreographerPhase,
  label: string,
  opts?: { kind?: 'live' | 'code'; deltaSummary?: string; fileLabel?: string }
): string {
  const cleanLabel = label.trim() || 'element';
  if (opts?.kind === 'code') {
    const file = opts.fileLabel || 'Export queue';
    if (phase === 'scanning') return `Morph AI · Reading ${cleanLabel}…`;
    if (phase === 'done') return `Queued for ${file}`;
    return `Morph AI · Queued for ${file}`;
  }
  switch (phase) {
    case 'scanning':
      return `Morph AI · Reading ${cleanLabel}…`;
    case 'editing':
      return `Morph AI · ${opts?.deltaSummary || `Editing ${cleanLabel}…`}`;
    case 'done':
      return '✓ Applied';
    case 'rolled-back':
      return `Rolled back · ${cleanLabel}`;
  }
}

export function formatMicroDeltaBadge(
  cssOverrides: Record<string, string>,
  verificationNote?: string
): string {
  const note = (verificationNote || '').trim();
  const contrastMatch = note.match(/(\d+(?:\.\d+)?)\s*→\s*(\d+(?:\.\d+)?)(?::1)?/);
  if (contrastMatch) {
    const afterVal = parseFloat(contrastMatch[2]);
    const tier = afterVal >= 7 ? ' AAA' : afterVal >= 4.5 ? ' AA' : '';
    return `${contrastMatch[1]} → ${contrastMatch[2]}${tier}`;
  }
  const hitMatch = note.match(/(\d+)\s*px\s*hit/i);
  if (hitMatch) {
    return `${hitMatch[1]}px target`;
  }
  const minH = cssOverrides.minHeight ?? cssOverrides['min-height'];
  if (minH && parseFloat(minH) >= 44) {
    return `${Math.round(parseFloat(minH))}px target`;
  }
  const pad =
    cssOverrides.padding ??
    cssOverrides.paddingTop ??
    cssOverrides.paddingBottom ??
    cssOverrides.paddingLeft ??
    cssOverrides.paddingRight;
  if (pad && Number.isFinite(parseFloat(pad))) {
    return `+${Math.round(parseFloat(pad))}px pad`;
  }
  const gap = cssOverrides.gap;
  if (gap && Number.isFinite(parseFloat(gap))) {
    return `${Math.round(parseFloat(gap))}px gap`;
  }
  const rad = cssOverrides.borderRadius ?? cssOverrides['border-radius'];
  if (rad && Number.isFinite(parseFloat(rad))) {
    return `${Math.round(parseFloat(rad))}px radius`;
  }
  return formatChoreographerDelta(cssOverrides);
}
