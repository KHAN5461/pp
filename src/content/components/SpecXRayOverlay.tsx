import React, { useMemo } from 'react';
import { Code2 } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import { getContrastRatio } from '../../core/tokens/contrast';

interface SpecXRayOverlayProps {
  active: boolean;
  onCopySpec?: (text: string, label: string) => void;
}

interface SpecChip {
  key: string;
  name: string;
  top: number;
  left: number;
  sizeText: string;
  contrastLabel: string | null;
  contrastPass: boolean;
  copyText: string;
}

export interface SpecChipRect {
  key: string;
  top: number;
  left: number;
  width: number;
  height: number;
  targetWidth: number;
  hovered?: boolean;
}

/**
 * Pure AABB collision culler for Spec X-Ray badges.
 * Skips targets narrower than `minTargetWidth` (default 90px) unless hovered,
 * and drops chips whose bounding box overlaps an already-placed chip.
 */
export function cullSpecChips<T extends SpecChipRect>(
  candidates: readonly T[],
  minTargetWidth = 90,
  gapPx = 4
): T[] {
  const placed: T[] = [];
  for (const c of candidates) {
    if (!c.hovered && c.targetWidth < minTargetWidth) continue;
    const collides = placed.some(
      (p) =>
        !(
          c.left + c.width + gapPx <= p.left ||
          c.left >= p.left + p.width + gapPx ||
          c.top + c.height + gapPx <= p.top ||
          c.top >= p.top + p.height + gapPx
        )
    );
    if (!collides) {
      placed.push(c);
    }
  }
  return placed;
}

/**
 * 1-Click Spec X-Ray Mode (`D` shortcut / `{}` flyout):
 * Non-blocking floating chips over visible components showing name, size,
 * primary font/spacing tokens, and WCAG contrast badge (e.g., `AAA 8.2`).
 */
export const SpecXRayOverlay: React.FC<SpecXRayOverlayProps> = ({ active, onCopySpec }) => {
  const chips = useMemo<SpecChip[]>(() => {
    if (!active || typeof document === 'undefined' || typeof window === 'undefined') return [];
    const candidates: Array<SpecChip & SpecChipRect> = [];
    const nodes = document.querySelectorAll<HTMLElement>('[data-vre-id], section, header, main > div, button');
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 800;

    for (let i = 0; i < nodes.length && candidates.length < 36; i++) {
      const el = nodes[i];
      if (el.id === 'visual-react-editor-root' || el.closest('[data-morph-ignore="true"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 90 || r.height < 24 || r.bottom < 0 || r.top > vh || r.right < 0 || r.left > vw) {
        continue;
      }
      const cs = window.getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;
      const name =
        el.getAttribute('data-morph-component') ||
        el.tagName.toLowerCase();
      const contrast = getContrastRatio(cs.color, cs.backgroundColor);
      const contrastLabel = contrast
        ? contrast.ratio >= 7
          ? `AAA ${contrast.ratio.toFixed(1)}`
          : contrast.ratio >= 4.5
            ? `AA ${contrast.ratio.toFixed(1)}`
            : `${contrast.ratio.toFixed(1)}:1`
        : null;
      const sizeText = `${Math.round(r.width)}×${Math.round(r.height)}`;
      const font = cs.fontSize || '';
      const copyText = `<${name} /> · ${sizeText} · ${font}${contrastLabel ? ` · ${contrastLabel}` : ''}`;
      const estWidth = Math.min(230, Math.max(116, name.length * 7 + sizeText.length * 7 + (contrastLabel ? contrastLabel.length * 7 + 16 : 0) + 28));

      candidates.push({
        key: el.getAttribute('data-vre-id') || `spec-${i}-${name}`,
        name,
        top: Math.max(8, Math.min(vh - 28, r.top + 4)),
        left: Math.max(8, Math.min(vw - estWidth - 8, r.left + 4)),
        width: estWidth,
        height: 22,
        targetWidth: r.width,
        sizeText,
        contrastLabel,
        contrastPass: Boolean(contrast && contrast.ratio >= 4.5),
        copyText,
      });
    }
    return cullSpecChips(candidates, 90, 4).slice(0, 18);
  }, [active]);

  if (!active || chips.length === 0) return null;

  return (
    <div
      data-morph-ignore="true"
      aria-label="Spec X-Ray overlays"
      className="pointer-events-none fixed inset-0"
      style={{ zIndex: Z_LAYERS.CANVAS_OVERLAY + 2 }}
    >
      {chips.map((chip) => (
        <button
          key={chip.key}
          type="button"
          onClick={() => onCopySpec?.(chip.copyText, `Copied spec for ${chip.name}`)}
          className="pointer-events-auto fixed inline-flex h-5 items-center gap-1.5 rounded-[5px] bg-[#141518] px-1.5 font-mono text-[11px] leading-none text-white shadow-md transition-transform hover:scale-105 tabular-nums"
          style={{
            top: chip.top,
            left: chip.left,
            border: '1px solid rgba(139, 92, 246, 0.55)',
          }}
        >
          <Code2 className="h-3 w-3 shrink-0 text-[#A78BFA]" strokeWidth={1.75} />
          <span className="max-w-[100px] truncate">{chip.name}</span>
          <span className="text-zinc-400">{chip.sizeText}</span>
          {chip.contrastLabel && (
            <span
              className="rounded px-1 text-[11px] font-semibold"
              style={{
                color: chip.contrastPass ? '#34D399' : '#FBBF24',
              }}
            >
              {chip.contrastLabel}
            </span>
          )}
        </button>
      ))}
    </div>
  );
};
