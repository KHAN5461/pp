import React, { useMemo, useState } from 'react';
import { ChevronDown, Plus, X } from 'lucide-react';
import type { DesignToken, EditSession, FiberNodeInfo, PseudoStateMode } from '../../../../types/editor';
import {
  extractComputedTailwind,
  isTailwindFontSizeClass,
  parseTailwindClassToCss,
  prefixTailwindForPseudoState,
  suggestTailwindTokens,
} from '../../../../core/tokens/tailwindMapper';

interface TailwindTokenBarProps {
  open?: boolean;
  onToggle?: () => void;
  selectedNode: FiberNodeInfo;
  activeEdit: EditSession | null;
  pseudoState: PseudoStateMode;
  snapToScale: boolean;
  designTokens?: DesignToken[];
  onStyleChange: (property: string, value: string) => void;
  onResetProperty?: (property: string) => void;
}

interface TokenChipItem {
  label: string;
  properties: string[];
  editable: boolean;
}

export const TailwindTokenBar: React.FC<TailwindTokenBarProps> = ({
  open = true,
  onToggle,
  selectedNode,
  activeEdit,
  pseudoState,
  snapToScale,
  designTokens = [],
  onStyleChange,
  onResetProperty,
}) => {
  const [query, setQuery] = useState('');
  const [focused, setFocused] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const sitePaletteHexes = useMemo(
    () =>
      designTokens
        .filter((t) => t.category === 'color' && /^#[0-9a-f]{3,6}$/i.test(t.value.trim()))
        .map((t) => t.value.trim()),
    [designTokens]
  );

  const suggestions = useMemo(
    () => suggestTailwindTokens(query, sitePaletteHexes),
    [query, sitePaletteHexes]
  );

  const chips = useMemo<TokenChipItem[]>(() => {
    const out: TokenChipItem[] = [];
    const seen = new Set<string>();
    let hasEditedFontSize = false;

    if (activeEdit) {
      const relevantDeltas = activeEdit.styleDeltas.filter((d) =>
        pseudoState === 'default'
          ? !d.pseudoState || d.pseudoState === 'default'
          : d.pseudoState === pseudoState
      );
      for (const d of relevantDeltas) {
        if (d.property === 'fontSize') hasEditedFontSize = true;
        const label = prefixTailwindForPseudoState(d.tailwindSuggestion, d.pseudoState);
        if (!label || seen.has(label)) continue;
        seen.add(label);
        out.push({ label, properties: [d.property], editable: true });
      }
    }

    if (pseudoState === 'default') {
      const computed = extractComputedTailwind(selectedNode.computedBox, snapToScale)
        .split(/\s+/)
        .filter(Boolean);
      for (const tok of computed) {
        if (hasEditedFontSize && isTailwindFontSizeClass(tok)) continue;
        if (seen.has(tok)) continue;
        seen.add(tok);
        out.push({ label: tok, properties: [], editable: false });
      }
    }

    return out;
  }, [activeEdit, pseudoState, selectedNode.computedBox, snapToScale]);

  const applyToken = (rawToken: string) => {
    const trimmed = rawToken.trim();
    if (!trimmed) return;
    const css = parseTailwindClassToCss(trimmed);
    if (!css || Object.keys(css).length === 0) {
      setError(`Unknown class "${trimmed}"`);
      return;
    }
    setError(null);
    for (const [prop, val] of Object.entries(css)) {
      onStyleChange(prop, val);
    }
    setQuery('');
    setActiveIndex(0);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setActiveIndex((i) => (i + 1) % suggestions.length);
      }
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (suggestions.length > 0) {
        setActiveIndex((i) => (i - 1 + suggestions.length) % suggestions.length);
      }
      return;
    }
    if (e.key === 'Escape') {
      setFocused(false);
      setError(null);
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const trimmed = query.trim();
      if (!trimmed) return;
      if (parseTailwindClassToCss(trimmed)) {
        applyToken(trimmed);
      } else if (suggestions[activeIndex]) {
        applyToken(suggestions[activeIndex]);
      } else {
        applyToken(trimmed);
      }
    }
  };

  const showDropdown = focused && suggestions.length > 0;

  return (
    <section className="py-3">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`flex w-full items-center justify-between gap-2 text-left text-[12px] font-semibold text-ink transition-colors ${
          onToggle ? 'cursor-pointer hover:text-ink' : 'cursor-default'
        }`}
      >
        <span className="flex items-center gap-1.5">
          <span>Tailwind Classes</span>
          {pseudoState !== 'default' && (
            <span className="font-mono text-[11px] font-medium text-[var(--morph-primary-fg)]">
              {pseudoState === 'hover' ? ':hover' : ':focus'}
            </span>
          )}
          {chips.length > 0 && (
            <span className="font-mono text-[11px] font-medium text-ink-subtle tabular-nums">
              {chips.length}
            </span>
          )}
        </span>
        {onToggle && (
          <ChevronDown
            className={`h-3.5 w-3.5 shrink-0 text-ink-subtle transition-transform duration-200 morph-ease ${
              open ? 'rotate-180' : ''
            }`}
            strokeWidth={1.75}
          />
        )}
      </button>

      <div
        className="morph-collapse"
        data-open={open ? 'true' : 'false'}
        {...(!open ? ({ inert: '' } as React.HTMLAttributes<HTMLDivElement>) : {})}
      >
        <div
          className="morph-collapse-inner"
          style={open ? { overflow: 'visible' } : undefined}
        >
        <div className="mt-2.5 space-y-2">
          <div className="relative">
            <div className="flex h-7 items-center gap-1.5 rounded-[7px] bg-[var(--morph-input-well)] px-2.5 ring-1 ring-[var(--morph-hairline)] focus-within:ring-[1.5px] focus-within:ring-[#2563EB]">
              <Plus className="h-3.5 w-3.5 shrink-0 text-ink-subtle" strokeWidth={1.75} />
              <input
                type="text"
                value={query}
                onFocus={() => setFocused(true)}
                onBlur={() => window.setTimeout(() => setFocused(false), 120)}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                  if (error) setError(null);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Add class… (px-5, rounded-xl)"
                aria-label="Add Tailwind class"
                className="min-w-0 flex-1 bg-transparent font-mono text-[12px] text-ink outline-none placeholder:font-sans placeholder:text-ink-subtle"
              />
            </div>

            {showDropdown && (
              <div
                role="listbox"
                aria-label="Tailwind class suggestions"
                className="absolute left-0 right-0 top-full z-40 mt-1 max-h-40 overflow-y-auto rounded-[12px] bg-surface-input py-1 shadow-xl ring-1 ring-[var(--morph-hairline)]"
              >
                {suggestions.map((token, idx) => (
                  <button
                    key={token}
                    type="button"
                    role="option"
                    aria-selected={idx === activeIndex}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      applyToken(token);
                    }}
                    onMouseEnter={() => setActiveIndex(idx)}
                    className={`flex w-full items-center justify-between px-2.5 py-1.5 text-left font-mono text-[11px] ${
                      idx === activeIndex
                        ? 'bg-[#2563EB] text-white'
                        : 'text-ink hover:bg-surface-hover'
                    }`}
                  >
                    <span>{token}</span>
                    {pseudoState !== 'default' && (
                      <span className="text-[11px] opacity-80">
                        {pseudoState === 'hover' ? 'hover:' : 'focus-visible:'}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {chips.length > 0 && (
            <div className="flex flex-wrap gap-1">
              {chips.map((chip) => (
                <span
                  key={chip.label}
                  className={`inline-flex max-w-full items-center gap-0.5 rounded-[8px] px-1.5 py-0.5 font-mono text-[11px] ${
                    chip.editable
                      ? 'bg-[#2563EB]/15 text-[var(--morph-pill-active-fg)] ring-1 ring-[#2563EB]/30'
                      : 'bg-surface-input text-ink-muted'
                  }`}
                >
                  <span className="truncate">{chip.label}</span>
                  {chip.editable && onResetProperty && (
                    <button
                      type="button"
                      aria-label={`Remove ${chip.label}`}
                      title={`Remove ${chip.label}`}
                      onClick={() => {
                        for (const p of chip.properties) onResetProperty(p);
                      }}
                      className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded opacity-75 hover:bg-black/15 hover:opacity-100"
                    >
                      <X className="h-3 w-3" strokeWidth={1.75} />
                    </button>
                  )}
                </span>
              ))}
            </div>
          )}

          {error && <p className="text-[11px] text-[var(--morph-danger-fg)]">{error}</p>}
        </div>
        </div>
      </div>
    </section>
  );
};
