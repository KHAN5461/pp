import React, { useState } from 'react';
import {
  AlignCenterHorizontal,
  AlignEndHorizontal,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignHorizontalSpaceBetween,
  AlignStartHorizontal,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  Columns2,
  EyeOff,
  Grid2x2,
  Layers,
  Link2,
  Square,
  Unlink2,
  WrapText,
} from 'lucide-react';
import {
  buildAlignmentMatrix,
  resolveSizingMode,
  sizingModeToCss,
  type SizingMode,
} from '../../../../core/dom/multiSelect';
import { ScrubLabel, type NumericKeyDownHandler } from './shared';

interface AutoLayoutSectionProps {
  open: boolean;
  linkPadding: boolean;
  linkMargin: boolean;
  modifiedProps?: Set<string>;
  onToggle: () => void;
  onToggleLinkPadding: () => void;
  onToggleLinkMargin: () => void;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
  onResetProperty?: (prop: string) => void;
  onBoxSideChange: (group: 'padding' | 'margin', prop: string, val: string, linked: boolean) => void;
  onNumericKeyDown: NumericKeyDownHandler;
}

export const AutoLayoutSection: React.FC<AutoLayoutSectionProps> = ({
  open,
  linkPadding,
  linkMargin,
  modifiedProps,
  onToggle,
  onToggleLinkPadding,
  onToggleLinkMargin,
  getVal,
  onStyleChange,
  onResetProperty,
  onBoxSideChange,
  onNumericKeyDown,
}) => {
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const isFlex = getVal('display').includes('flex');
  const flexDir = getVal('flexDirection', 'row');
  const flexWrap = getVal('flexWrap', 'nowrap');
  const alignItemsVal = getVal('alignItems', 'flex-start');
  const justifyContentVal = getVal('justifyContent', 'flex-start');
  const alignmentCells = buildAlignmentMatrix(flexDir);
  const widthMode = resolveSizingMode(getVal('width', 'auto'));
  const heightMode = resolveSizingMode(getVal('height', 'auto'));
  const widthPx = parseFloat(getVal('width', '120')) || 120;
  const heightPx = parseFloat(getVal('height', '40')) || 40;

  const emitSpacingHover = (mode: 'padding' | 'margin' | 'none') => {
    if (typeof window === 'undefined') return;
    window.dispatchEvent(new CustomEvent('morph:spacing-hover', { detail: { mode } }));
  };

  return (
    <section className="py-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-2 text-left text-[12px] font-semibold text-ink transition-colors"
      >
        <span className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 shrink-0 text-ink-subtle" strokeWidth={1.75} />
          <span>Spacing</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-200 morph-ease ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.75}
        />
      </button>

      <div
        className="morph-collapse"
        data-open={open ? 'true' : 'false'}
        {...(!open ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
      >
        <div className="morph-collapse-inner">
          <div className="mt-2.5 space-y-2.5">
          {/* Display segmented control */}
          <div className="grid grid-cols-4 gap-1 rounded-[10px] bg-surface-input p-1">
            {[
              { val: 'block', label: 'Block', Icon: Square },
              { val: 'flex', label: 'Flex', Icon: Columns2 },
              { val: 'grid', label: 'Grid', Icon: Grid2x2 },
              { val: 'none', label: 'Hide', Icon: EyeOff },
            ].map(({ val, label, Icon }) => (
              <button
                key={val}
                type="button"
                onClick={() => onStyleChange('display', val)}
                title={label}
                aria-label={`Display: ${label}`}
                aria-pressed={getVal('display') === val}
                className={`morph-press flex h-7 items-center justify-center rounded-[7px] text-[12px] font-medium ${
                  getVal('display') === val
                    ? 'morph-pill-active font-semibold'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            ))}
          </div>

          {/* Hug / Fill / Fixed Width & Height pills */}
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                { axis: 'width' as const, label: 'W', mode: widthMode, px: widthPx },
                { axis: 'height' as const, label: 'H', mode: heightMode, px: heightPx },
              ] as const
            ).map(({ axis, label, mode, px }) => (
              <div key={axis} className="space-y-1">
                <span className="block font-mono text-[11px] font-medium text-ink-subtle">
                  {label} Sizing
                </span>
                <div
                  role="group"
                  aria-label={`${axis} sizing mode`}
                  className="grid grid-cols-3 gap-0.5 rounded-[8px] bg-surface-input p-0.5 ring-1 ring-[var(--morph-hairline)]"
                >
                  {(['hug', 'fill', 'fixed'] as SizingMode[]).map((m) => {
                    const active = mode === m;
                    const title =
                      m === 'hug'
                        ? axis === 'width'
                          ? 'Hug contents (w-fit)'
                          : 'Hug contents (h-fit)'
                        : m === 'fill'
                          ? axis === 'width'
                            ? 'Fill container (w-full)'
                            : 'Fill container (h-full)'
                          : `Fixed ${axis} (${Math.round(px)}px)`;
                    return (
                      <button
                        key={m}
                        type="button"
                        aria-pressed={active}
                        title={title}
                        onClick={() => {
                          const next = sizingModeToCss(m, axis, px);
                          onStyleChange(axis, next.value);
                        }}
                        className={`morph-press h-6 rounded-[6px] text-[11px] font-medium capitalize transition-colors ${
                          active ? 'morph-pill-active font-semibold' : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        {m}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Direction (→ / ↓ / Wrap) + Gap */}
          {isFlex && (
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <div
                  role="group"
                  aria-label="Flex direction and wrap"
                  className="grid flex-1 grid-cols-3 gap-0.5 rounded-[10px] bg-surface-input p-1"
                >
                  {[
                    {
                      id: 'row',
                      Icon: ArrowRight,
                      title: 'Row (flex-row)',
                      active: flexDir.startsWith('row') && flexWrap !== 'wrap',
                      onClick: () => {
                        onStyleChange('flexDirection', 'row');
                        onStyleChange('flexWrap', 'nowrap');
                      },
                    },
                    {
                      id: 'column',
                      Icon: ArrowDown,
                      title: 'Column (flex-col)',
                      active: flexDir.startsWith('column') && flexWrap !== 'wrap',
                      onClick: () => {
                        onStyleChange('flexDirection', 'column');
                        onStyleChange('flexWrap', 'nowrap');
                      },
                    },
                    {
                      id: 'wrap',
                      Icon: WrapText,
                      title: 'Wrap (flex-wrap)',
                      active: flexWrap === 'wrap',
                      onClick: () => {
                        onStyleChange('flexWrap', flexWrap === 'wrap' ? 'nowrap' : 'wrap');
                      },
                    },
                  ].map(({ id, Icon, title, active, onClick }) => (
                    <button
                      key={id}
                      type="button"
                      title={title}
                      aria-label={title}
                      aria-pressed={active}
                      onClick={onClick}
                      className={`morph-press flex h-6 items-center justify-center rounded-[6px] ${
                        active ? 'morph-pill-active' : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  ))}
                </div>
                <label
                  title="Flex Gap (drag G or ↑/↓)"
                  className="group morph-field-tonal flex h-7 w-24 shrink-0 items-center gap-1.5 rounded-[7px] bg-[var(--morph-input-well)] px-2 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]"
                >
                  <ScrubLabel
                    label="G"
                    value={getVal('gap', '0px')}
                    modified={modifiedProps?.has('gap')}
                    onReset={onResetProperty ? () => onResetProperty('gap') : undefined}
                    twProp="gap"
                    onChange={(v) => onStyleChange('gap', v)}
                    title="Drag horizontally to scrub gap (Shift for 10px)"
                  />
                  <input
                    type="text"
                    aria-label="Gap"
                    value={getVal('gap', '0px')}
                    onChange={(e) => onStyleChange('gap', e.target.value)}
                    onKeyDown={(e) => onNumericKeyDown('gap', getVal('gap', '0px'), e)}
                    className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
                  />
                </label>
              </div>

              {/* 3×3 Figma Auto-Layout Alignment Matrix + Space Between */}
              <div className="flex items-start gap-2.5 border-t border-[var(--morph-hairline)] pt-2">
                <div
                  role="grid"
                  aria-label="3x3 auto-layout alignment matrix"
                  className="grid shrink-0 grid-cols-3 gap-0.5 rounded-[8px] bg-[var(--morph-input-well)] p-1 ring-1 ring-[var(--morph-hairline)]"
                >
                  {alignmentCells.map((cell) => {
                    const isSelected =
                      (alignItemsVal === cell.alignItems ||
                        (cell.alignItems === 'flex-start' && (alignItemsVal === 'normal' || alignItemsVal === 'stretch' || alignItemsVal === 'start'))) &&
                      (justifyContentVal === cell.justifyContent ||
                        (cell.justifyContent === 'flex-start' && (justifyContentVal === 'normal' || justifyContentVal === 'start')));
                    return (
                      <button
                        key={cell.id}
                        type="button"
                        role="gridcell"
                        aria-label={`${cell.label} (${cell.tailwindClasses})`}
                        aria-pressed={isSelected}
                        title={`${cell.label} · ${cell.tailwindClasses}`}
                        onClick={() => {
                          onStyleChange('alignItems', cell.alignItems);
                          onStyleChange('justifyContent', cell.justifyContent);
                        }}
                        className={`morph-press flex h-6 w-6 items-center justify-center rounded-[5px] transition-colors ${
                          isSelected
                            ? 'bg-[#2563EB]/20 ring-1 ring-[#2563EB]/60'
                            : 'hover:bg-surface-hover'
                        }`}
                      >
                        <span
                          aria-hidden="true"
                          className={`rounded-full transition-colors duration-[120ms] ${
                            isSelected
                              ? 'h-2.5 w-2.5 bg-[#2563EB]'
                              : 'h-1.5 w-1.5 bg-ink-subtle/60'
                          }`}
                        />
                      </button>
                    );
                  })}
                </div>
                <div className="min-w-0 flex-1 space-y-1.5">
                  <button
                    type="button"
                    aria-pressed={justifyContentVal === 'space-between'}
                    onClick={() =>
                      onStyleChange(
                        'justifyContent',
                        justifyContentVal === 'space-between' ? 'flex-start' : 'space-between'
                      )
                    }
                    className={`morph-press inline-flex h-7 w-full items-center justify-center gap-1.5 rounded-[7px] px-2 text-[11px] font-medium ring-1 transition-colors ${
                      justifyContentVal === 'space-between'
                        ? 'morph-pill-active ring-[#2563EB]/50'
                        : 'bg-[var(--morph-input-well)] text-ink-muted ring-[var(--morph-hairline)] hover:text-ink'
                    }`}
                  >
                    <AlignHorizontalSpaceBetween className="h-3.5 w-3.5" strokeWidth={1.75} />
                    <span>Space Between</span>
                  </button>
                  <p className="truncate font-mono text-[11px] text-ink-subtle">
                    {alignmentCells.find(
                      (c) => c.alignItems === alignItemsVal && c.justifyContent === justifyContentVal
                    )?.tailwindClasses ?? `${alignItemsVal} · ${justifyContentVal}`}
                  </p>
                </div>
              </div>

              {/* Progressive disclosure: Advanced Layout (reverse directions & fine align) */}
              <div className="border-t border-[var(--morph-hairline)] pt-2">
                <button
                  type="button"
                  aria-expanded={advancedOpen}
                  onClick={() => setAdvancedOpen((v) => !v)}
                  className="flex w-full items-center justify-between text-[11px] font-medium text-ink-muted transition-colors duration-[120ms] hover:text-ink"
                >
                  <span>Advanced Layout</span>
                  <ChevronDown
                    className={`h-3 w-3 text-ink-subtle transition-transform duration-150 morph-ease ${
                      advancedOpen ? 'rotate-180' : ''
                    }`}
                    strokeWidth={1.75}
                  />
                </button>
                <div
                  className="morph-collapse"
                  data-open={advancedOpen ? 'true' : 'false'}
                  {...(!advancedOpen ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
                >
                  <div className="morph-collapse-inner">
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <div className="space-y-1">
                        <span className="block text-[11px] font-medium text-ink-subtle">Reverse</span>
                        <div className="grid grid-cols-2 gap-0.5 rounded-[8px] bg-surface-input p-0.5">
                          {[
                            { v: 'row-reverse', Icon: ArrowLeft, title: 'Row Reverse' },
                            { v: 'column-reverse', Icon: ArrowUp, title: 'Column Reverse' },
                          ].map(({ v, Icon, title }) => (
                            <button
                              key={v}
                              type="button"
                              title={title}
                              aria-label={`Flex direction: ${title}`}
                              aria-pressed={flexDir === v}
                              onClick={() => onStyleChange('flexDirection', v)}
                              className={`morph-press flex h-6 items-center justify-center rounded-[6px] ${
                                flexDir === v ? 'morph-pill-active' : 'text-ink-muted hover:text-ink'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="block text-[11px] font-medium text-ink-subtle">Align</span>
                        <div className="grid grid-cols-3 gap-0.5 rounded-[8px] bg-surface-input p-0.5">
                          {[
                            { v: 'flex-start', Icon: AlignStartHorizontal, title: 'Align Start' },
                            { v: 'center', Icon: AlignCenterHorizontal, title: 'Align Center' },
                            { v: 'flex-end', Icon: AlignEndHorizontal, title: 'Align End' },
                          ].map(({ v, Icon, title }) => (
                            <button
                              key={v}
                              type="button"
                              title={title}
                              aria-label={title}
                              aria-pressed={alignItemsVal === v}
                              onClick={() => onStyleChange('alignItems', v)}
                              className={`morph-press flex h-6 items-center justify-center rounded-[6px] ${
                                alignItemsVal === v ? 'morph-pill-active' : 'text-ink-muted hover:text-ink'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          ))}
                        </div>
                      </div>
                      <div className="col-span-2 space-y-1">
                        <span className="block text-[11px] font-medium text-ink-subtle">Justify</span>
                        <div className="grid grid-cols-4 gap-0.5 rounded-[8px] bg-surface-input p-0.5">
                          {[
                            { v: 'flex-start', Icon: AlignHorizontalJustifyStart, title: 'Start' },
                            { v: 'center', Icon: AlignHorizontalJustifyCenter, title: 'Center' },
                            { v: 'flex-end', Icon: AlignHorizontalJustifyEnd, title: 'End' },
                            { v: 'space-between', Icon: AlignHorizontalSpaceBetween, title: 'Space Between' },
                          ].map(({ v, Icon, title }) => (
                            <button
                              key={v}
                              type="button"
                              title={title}
                              aria-label={`Justify: ${title}`}
                              aria-pressed={justifyContentVal === v}
                              onClick={() => onStyleChange('justifyContent', v)}
                              className={`morph-press flex h-6 items-center justify-center rounded-[6px] ${
                                justifyContentVal === v ? 'morph-pill-active' : 'text-ink-muted hover:text-ink'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Padding */}
          <div
            className="space-y-1.5"
            onMouseEnter={() => emitSpacingHover('padding')}
            onMouseLeave={() => emitSpacingHover('none')}
            onFocus={() => emitSpacingHover('padding')}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                emitSpacingHover('none');
              }
            }}
          >
            <div className="flex items-center justify-between">
              <ScrubLabel
                label="Padding"
                value={getVal('paddingTop', '0px')}
                modified={modifiedProps?.has('paddingTop')}
                onReset={onResetProperty ? () => onResetProperty('paddingTop') : undefined}
                twProp="padding"
                onChange={(v) => onBoxSideChange('padding', 'paddingTop', v, true)}
                title="Drag horizontally to scrub all padding sides"
              />
              <button
                type="button"
                onClick={onToggleLinkPadding}
                title={linkPadding ? 'Unlink padding sides' : 'Link all 4 padding sides'}
                aria-label={linkPadding ? 'Unlink padding sides' : 'Link all 4 padding sides'}
                aria-pressed={linkPadding}
                className={`morph-press flex h-6 w-6 items-center justify-center rounded-[7px] ${
                  linkPadding ? 'morph-pill-active' : 'text-ink-subtle hover:bg-surface-hover hover:text-ink'
                }`}
              >
                {linkPadding ? (
                  <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <Unlink2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>
            </div>
            <div className="grid grid-cols-4 gap-[6px]">
              {[
                { label: 'T', prop: 'paddingTop' },
                { label: 'R', prop: 'paddingRight' },
                { label: 'B', prop: 'paddingBottom' },
                { label: 'L', prop: 'paddingLeft' },
              ].map(({ label, prop }) => (
                <label
                  key={prop}
                  className="group morph-field-tonal flex h-7 items-center gap-1 rounded-[7px] bg-[var(--morph-input-well)] px-1.5 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]"
                >
                  <ScrubLabel
                    label={label}
                    value={getVal(prop, '0px')}
                    modified={modifiedProps?.has(prop)}
                    onReset={onResetProperty ? () => onResetProperty(prop) : undefined}
                    twProp={prop}
                    onChange={(v) => onBoxSideChange('padding', prop, v, linkPadding)}
                  />
                  <input
                    type="text"
                    aria-label={`Padding ${label}`}
                    value={getVal(prop, '0px')}
                    onChange={(e) => onBoxSideChange('padding', prop, e.target.value, linkPadding)}
                    onKeyDown={(e) =>
                      onNumericKeyDown(prop, getVal(prop, '0px'), e, {
                        boxGroup: { group: 'padding', linked: linkPadding },
                      })
                    }
                    className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
                  />
                </label>
              ))}
            </div>
          </div>

          {/* Margin */}
          <div
            className="space-y-1.5"
            onMouseEnter={() => emitSpacingHover('margin')}
            onMouseLeave={() => emitSpacingHover('none')}
            onFocus={() => emitSpacingHover('margin')}
            onBlur={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                emitSpacingHover('none');
              }
            }}
          >
            <div className="flex items-center justify-between">
              <ScrubLabel
                label="Margin"
                value={getVal('marginTop', '0px')}
                min={-999}
                modified={modifiedProps?.has('marginTop')}
                onReset={onResetProperty ? () => onResetProperty('marginTop') : undefined}
                twProp="margin"
                onChange={(v) => onBoxSideChange('margin', 'marginTop', v, true)}
                title="Drag horizontally to scrub all margin sides"
              />
              <button
                type="button"
                onClick={onToggleLinkMargin}
                title={linkMargin ? 'Unlink margin sides' : 'Link all 4 margin sides'}
                aria-label={linkMargin ? 'Unlink margin sides' : 'Link all 4 margin sides'}
                aria-pressed={linkMargin}
                className={`morph-press flex h-6 w-6 items-center justify-center rounded-[7px] ${
                  linkMargin ? 'morph-pill-active' : 'text-ink-subtle hover:bg-surface-hover hover:text-ink'
                }`}
              >
                {linkMargin ? (
                  <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                ) : (
                  <Unlink2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                )}
              </button>
            </div>
            <div className="grid grid-cols-4 gap-[6px]">
              {[
                { label: 'T', prop: 'marginTop' },
                { label: 'R', prop: 'marginRight' },
                { label: 'B', prop: 'marginBottom' },
                { label: 'L', prop: 'marginLeft' },
              ].map(({ label, prop }) => (
                <label
                  key={prop}
                  className="group morph-field-tonal flex h-7 items-center gap-1 rounded-[7px] bg-[var(--morph-input-well)] px-1.5 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]"
                >
                  <ScrubLabel
                    label={label}
                    value={getVal(prop, '0px')}
                    min={-999}
                    modified={modifiedProps?.has(prop)}
                    onReset={onResetProperty ? () => onResetProperty(prop) : undefined}
                    twProp={prop}
                    onChange={(v) => onBoxSideChange('margin', prop, v, linkMargin)}
                  />
                  <input
                    type="text"
                    aria-label={`Margin ${label}`}
                    value={getVal(prop, '0px')}
                    onChange={(e) => onBoxSideChange('margin', prop, e.target.value, linkMargin)}
                    onKeyDown={(e) =>
                      onNumericKeyDown(prop, getVal(prop, '0px'), e, {
                        min: -999,
                        boxGroup: { group: 'margin', linked: linkMargin },
                      })
                    }
                    className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none tabular-nums"
                  />
                </label>
              ))}
            </div>
          </div>
          </div>
        </div>
      </div>
    </section>
  );
};
