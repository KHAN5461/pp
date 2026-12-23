import React from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ChevronDown,
  ChevronUp,
  Columns2,
  EyeOff,
  Grid2x2,
  Layers,
  Link2,
  Square,
  Unlink2,
} from 'lucide-react';
import type { NumericKeyDownHandler } from './shared';

interface AutoLayoutSectionProps {
  open: boolean;
  linkPadding: boolean;
  linkMargin: boolean;
  onToggle: () => void;
  onToggleLinkPadding: () => void;
  onToggleLinkMargin: () => void;
  getVal: (prop: string, fallback?: string) => string;
  onStyleChange: (prop: string, value: string) => void;
  onBoxSideChange: (group: 'padding' | 'margin', prop: string, val: string, linked: boolean) => void;
  onNumericKeyDown: NumericKeyDownHandler;
}

export const AutoLayoutSection: React.FC<AutoLayoutSectionProps> = ({
  open,
  linkPadding,
  linkMargin,
  onToggle,
  onToggleLinkPadding,
  onToggleLinkMargin,
  getVal,
  onStyleChange,
  onBoxSideChange,
  onNumericKeyDown,
}) => (
  <>
    <div className="space-y-2 p-3">
      <button
        type="button"
        onClick={onToggle}
        className="flex w-full items-center justify-between text-[10px] font-semibold text-ink-muted hover:text-ink"
      >
        <span className="flex items-center gap-1.5">
          <Layers className="h-3 w-3 text-ink-subtle" />
          <span>Auto Layout</span>
        </span>
        {open ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
      </button>
      {open && (
        <>
          <div className="grid grid-cols-4 gap-1">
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
                className={`flex flex-col items-center justify-center gap-0.5 rounded-md py-1.5 text-[9px] font-medium transition ${
                  getVal('display') === val
                    ? 'bg-figma-blue text-white'
                    : 'bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink'
                }`}
              >
                <Icon className="h-3 w-3" />
                <span>{label}</span>
              </button>
            ))}
          </div>

          {getVal('display').includes('flex') && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-1.5">
                <div className="flex gap-1">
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
                      onClick={() => onStyleChange('flexDirection', v)}
                      className={`rounded p-1.5 transition ${
                        getVal('flexDirection', 'row') === v
                          ? 'bg-figma-blue text-white'
                          : 'bg-surface-input text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-3 w-3" />
                    </button>
                  ))}
                </div>
                <label
                  title="Flex Gap (↑/↓ to adjust)"
                  className="flex w-20 items-center gap-1 rounded-md bg-surface-input px-2 py-1 focus-within:ring-1 focus-within:ring-figma-blue"
                >
                  <span className="text-[9px] text-ink-subtle">Gap</span>
                  <input
                    type="text"
                    value={getVal('gap', '0px')}
                    onChange={(e) => onStyleChange('gap', e.target.value)}
                    onKeyDown={(e) => onNumericKeyDown('gap', getVal('gap', '0px'), e)}
                    className="w-full bg-transparent font-mono text-[10px] text-ink outline-none"
                  />
                </label>
              </div>

              <div className="flex items-center justify-between">
                <span className="text-[10px] text-ink-subtle">Justify</span>
                <div className="flex gap-1">
                  {[
                    { v: 'flex-start', Icon: AlignLeft, title: 'Start' },
                    { v: 'center', Icon: AlignCenter, title: 'Center' },
                    { v: 'flex-end', Icon: AlignRight, title: 'End' },
                    { v: 'space-between', Icon: AlignJustify, title: 'Space Between' },
                  ].map(({ v, Icon, title }) => (
                    <button
                      key={v}
                      type="button"
                      title={title}
                      onClick={() => onStyleChange('justifyContent', v)}
                      className={`rounded p-1 transition ${
                        getVal('justifyContent') === v
                          ? 'bg-figma-blue text-white'
                          : 'bg-surface-input text-ink-muted hover:text-ink'
                      }`}
                    >
                      <Icon className="h-3 w-3" />
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>

    <div className="space-y-1.5 p-3">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold text-ink-muted">Padding</span>
        <button
          type="button"
          onClick={onToggleLinkPadding}
          title={linkPadding ? 'Unlink sides' : 'Link all 4 sides'}
          className={`rounded p-1 transition ${
            linkPadding ? 'bg-figma-blue/20 text-figma-blue' : 'text-ink-subtle hover:text-ink'
          }`}
        >
          {linkPadding ? <Link2 className="h-3 w-3" /> : <Unlink2 className="h-3 w-3" />}
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {[
          { label: 'T', prop: 'paddingTop' },
          { label: 'R', prop: 'paddingRight' },
          { label: 'B', prop: 'paddingBottom' },
          { label: 'L', prop: 'paddingLeft' },
        ].map(({ label, prop }) => (
          <label key={prop} className="flex flex-col gap-0.5">
            <span className="text-center text-[9px] text-ink-subtle">{label}</span>
            <input
              type="text"
              value={getVal(prop, '0px')}
              onChange={(e) => onBoxSideChange('padding', prop, e.target.value, linkPadding)}
              onKeyDown={(e) =>
                onNumericKeyDown(prop, getVal(prop, '0px'), e, {
                  boxGroup: { group: 'padding', linked: linkPadding },
                })
              }
              className="w-full rounded bg-surface-input px-1 py-1 text-center font-mono text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
            />
          </label>
        ))}
      </div>
    </div>

    <div className="space-y-1.5 p-3">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-semibold text-ink-muted">Margin</span>
        <button
          type="button"
          onClick={onToggleLinkMargin}
          title={linkMargin ? 'Unlink sides' : 'Link all 4 sides'}
          className={`rounded p-1 transition ${
            linkMargin ? 'bg-figma-blue/20 text-figma-blue' : 'text-ink-subtle hover:text-ink'
          }`}
        >
          {linkMargin ? <Link2 className="h-3 w-3" /> : <Unlink2 className="h-3 w-3" />}
        </button>
      </div>
      <div className="grid grid-cols-4 gap-1">
        {[
          { label: 'T', prop: 'marginTop' },
          { label: 'R', prop: 'marginRight' },
          { label: 'B', prop: 'marginBottom' },
          { label: 'L', prop: 'marginLeft' },
        ].map(({ label, prop }) => (
          <label key={prop} className="flex flex-col gap-0.5">
            <span className="text-center text-[9px] text-ink-subtle">{label}</span>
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
              className="w-full rounded bg-surface-input px-1 py-1 text-center font-mono text-[10px] text-ink outline-none focus:ring-1 focus:ring-figma-blue"
            />
          </label>
        ))}
      </div>
    </div>
  </>
);
