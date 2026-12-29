import React from 'react';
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
} from 'lucide-react';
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
}) => (
  <>
    <section className="morph-card-tonal space-y-2.5 p-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center justify-between text-[11px] font-semibold text-ink-muted transition-colors hover:text-ink"
      >
        <span className="flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
          <span>Auto Layout</span>
        </span>
        <ChevronDown
          className={`h-3.5 w-3.5 text-ink-subtle transition-transform duration-200 morph-ease ${
            open ? 'rotate-180' : ''
          }`}
          strokeWidth={1.75}
        />
      </button>

      {open && (
        <div className="space-y-2.5">
          <div className="grid grid-cols-4 gap-1 rounded-full bg-surface-sc-high p-0.5">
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
                aria-pressed={getVal('display') === val}
                className={`morph-press flex h-8 flex-col items-center justify-center gap-0.5 rounded-full text-[11px] font-medium ${
                  getVal('display') === val
                    ? 'morph-pill-active'
                    : 'text-ink-muted hover:text-ink'
                }`}
              >
                <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            ))}
          </div>

          {getVal('display').includes('flex') && (
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-0.5 rounded-full bg-surface-sc-high p-0.5">
                  {[
                    { v: 'row', Icon: ArrowRight, title: 'Row' },
                    { v: 'column', Icon: ArrowDown, title: 'Column' },
                    { v: 'row-reverse', Icon: ArrowLeft, title: 'Row Reverse' },
                    { v: 'column-reverse', Icon: ArrowUp, title: 'Column Reverse' },
                  ].map(({ v, Icon, title }) => (
                    <button
                      key={v}
                      type="button"
                      title={title}
                      aria-label={`Flex direction: ${title}`}
                      aria-pressed={getVal('flexDirection', 'row') === v}
                      onClick={() => onStyleChange('flexDirection', v)}
                      className={`morph-press flex h-7 w-7 items-center justify-center rounded-full ${
                        getVal('flexDirection', 'row') === v
                          ? 'morph-pill-active'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  ))}
                </div>
                <label
                  title="Flex Gap (drag icon or ↑/↓)"
                  className="morph-field-tonal flex h-8 w-24 items-center gap-1.5 px-2.5"
                >
                  <ScrubLabel
                    label={<span className="font-mono text-[11px] font-semibold">G</span>}
                    value={getVal('gap', '0px')}
                    modified={modifiedProps?.has('gap')}
                    onReset={onResetProperty ? () => onResetProperty('gap') : undefined}
                    twProp="gap"
                    onChange={(v) => onStyleChange('gap', v)}
                    title="Drag horizontally to scrub gap (Shift for 10px)"
                  />
                  <input
                    type="text"
                    value={getVal('gap', '0px')}
                    onChange={(e) => onStyleChange('gap', e.target.value)}
                    onKeyDown={(e) => onNumericKeyDown('gap', getVal('gap', '0px'), e)}
                    className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-ink outline-none"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-ink-subtle">Align</span>
                <div className="flex items-center gap-0.5 rounded-full bg-surface-sc-high p-0.5">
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
                      aria-pressed={getVal('alignItems') === v}
                      onClick={() => onStyleChange('alignItems', v)}
                      className={`morph-press flex h-7 w-8 items-center justify-center rounded-full ${
                        getVal('alignItems') === v
                          ? 'morph-pill-active'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-ink-subtle">Justify</span>
                <div className="flex items-center gap-0.5 rounded-full bg-surface-sc-high p-0.5">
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
                      aria-pressed={getVal('justifyContent') === v}
                      onClick={() => onStyleChange('justifyContent', v)}
                      className={`morph-press flex h-7 w-7 items-center justify-center rounded-full ${
                        getVal('justifyContent') === v
                          ? 'morph-pill-active'
                          : 'text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </section>

    <section className="morph-card-tonal space-y-2 p-3">
      <div className="flex items-center justify-between">
        <ScrubLabel
          label={<span className="font-mono text-[11px] font-semibold">P</span>}
          value={getVal('paddingTop', '0px')}
          modified={modifiedProps?.has('paddingTop')}
          onReset={onResetProperty ? () => onResetProperty('paddingTop') : undefined}
          twProp="padding"
          onChange={(v) => onBoxSideChange('padding', 'paddingTop', v, true)}
          title="Drag horizontally to scrub all padding sides"
        />
        <span className="ml-1.5 mr-auto text-[11px] font-semibold text-ink-muted">Padding</span>
        <button
          type="button"
          onClick={onToggleLinkPadding}
          title={linkPadding ? 'Unlink sides' : 'Link all 4 sides'}
          aria-pressed={linkPadding}
          className={`morph-press flex h-6 w-6 items-center justify-center rounded-full ${
            linkPadding ? 'morph-pill-active' : 'text-ink-subtle hover:bg-surface-sc-high hover:text-ink'
          }`}
        >
          {linkPadding ? (
            <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <Unlink2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {[
          { label: 'T', prop: 'paddingTop' },
          { label: 'R', prop: 'paddingRight' },
          { label: 'B', prop: 'paddingBottom' },
          { label: 'L', prop: 'paddingLeft' },
        ].map(({ label, prop }) => (
          <label key={prop} className="morph-field-tonal flex h-8 flex-col items-center justify-center px-1">
            <ScrubLabel
              label={label}
              value={getVal(prop, '0px')}
              modified={modifiedProps?.has(prop)}
              onReset={onResetProperty ? () => onResetProperty(prop) : undefined}
              twProp={prop}
              onChange={(v) => onBoxSideChange('padding', prop, v, linkPadding)}
              className="leading-none text-[11px]"
            />
            <input
              type="text"
              value={getVal(prop, '0px')}
              onChange={(e) => onBoxSideChange('padding', prop, e.target.value, linkPadding)}
              onKeyDown={(e) =>
                onNumericKeyDown(prop, getVal(prop, '0px'), e, {
                  boxGroup: { group: 'padding', linked: linkPadding },
                })
              }
              className="w-full bg-transparent text-center font-mono text-[11px] leading-tight text-ink outline-none"
            />
          </label>
        ))}
      </div>
    </section>

    <section className="morph-card-tonal space-y-2 p-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold text-ink-muted">Margin</span>
        <button
          type="button"
          onClick={onToggleLinkMargin}
          title={linkMargin ? 'Unlink sides' : 'Link all 4 sides'}
          aria-pressed={linkMargin}
          className={`morph-press flex h-6 w-6 items-center justify-center rounded-full ${
            linkMargin ? 'morph-pill-active' : 'text-ink-subtle hover:bg-surface-sc-high hover:text-ink'
          }`}
        >
          {linkMargin ? (
            <Link2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          ) : (
            <Unlink2 className="h-3.5 w-3.5" strokeWidth={1.75} />
          )}
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1.5">
        {[
          { label: 'T', prop: 'marginTop' },
          { label: 'R', prop: 'marginRight' },
          { label: 'B', prop: 'marginBottom' },
          { label: 'L', prop: 'marginLeft' },
        ].map(({ label, prop }) => (
          <label key={prop} className="morph-field-tonal flex h-8 flex-col items-center justify-center px-1">
            <ScrubLabel
              label={label}
              value={getVal(prop, '0px')}
              min={-999}
              modified={modifiedProps?.has(prop)}
              onReset={onResetProperty ? () => onResetProperty(prop) : undefined}
              twProp={prop}
              onChange={(v) => onBoxSideChange('margin', prop, v, linkMargin)}
              className="leading-none text-[11px]"
            />
            <input
              type="text"
              value={getVal(prop, '0px')}
              onChange={(e) => onBoxSideChange('margin', prop, e.target.value, linkMargin)}
              onKeyDown={(e) =>
                onNumericKeyDown(prop, getVal(prop, '0px'), e, {
                  min: -999,
                  boxGroup: { group: 'margin', linked: linkMargin },
                })
              }
              className="w-full bg-transparent text-center font-mono text-[11px] leading-tight text-ink outline-none"
            />
          </label>
        ))}
      </div>
    </section>
  </>
);
