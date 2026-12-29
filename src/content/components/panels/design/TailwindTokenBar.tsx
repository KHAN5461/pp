import React, { useMemo, useState } from 'react';
import { Plus, X } from 'lucide-react';
import type { DesignToken, EditSession, FiberNodeInfo, PseudoStateMode } from '../../../../types/editor';
import {
  extractComputedTailwind,
  parseTailwindClassToCss,
  prefixTailwindForPseudoState,
  suggestTailwindTokens,
} from '../../../../core/tokens/tailwindMapper';

interface TailwindTokenBarProps {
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

    // Edited deltas for the currently active pseudoState (removable via ×)
    if (activeEdit) {
      const relevantDeltas = activeEdit.styleDeltas.filter((d) =>
        pseudoState === 'default'
          ? !d.pseudoState || d.pseudoState === 'default'
          : d.pseudoState === pseudoState
      );
      for (const d of relevantDeltas) {
        const label = prefixTailwindForPseudoState(d.tailwindSuggestion, d.pseudoState);
        if (!label || seen.has(label)) continue;
        seen.add(label);
        out.push({ label, properties: [d.property], editable: true });
      }
    }

    // Baseline computed Tailwind tokens (when viewing default state)
    if (pseudoState === 'default') {
      const computed = extractComputedTailwind(selectedNode.computedBox, snapToScale)
        .split(/\s+/)
        .filter(Boolean);
      for (const tok of computed) {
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
      // If user explicitly typed a complete valid token (e.g. p-[18px] or px-5), apply it directly;
      // otherwise pick the highlighted autocomplete suggestion.
      if (parseTailwindClassToCss(trimmed)) {
        applyToken(trimmed);
      } else if (suggestions[activeIndex]) {
        applyToken(suggestions[activeIndex]);
      } else {
        applyToken(trimmed);
      }
    }
  };

  const showDropdown = focused && suggestions.length > 0 && (query.trim().length > 0 || focused);

  return (
    <div className="space-y-2 border-b border-outline-variant/60 px-3 py-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-ink-muted">
          Tailwind Tokens
          {pseudoState !== 'default' && (
            <span className="ml-1.5 font-mono text-[11px] text-primary">
              ({pseudoState === 'hover' ? ':hover' : ':focus'})
            </span>
          )}
        </span>
        <span className="font-mono text-[11px] text-ink-subtle">Enter to apply</span>
      </div>

      {chips.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {chips.map((chip) => (
            <span
              key={chip.label}
              className={`group inline-flex max-w-full items-center gap-1 rounded-md px-1.5 py-0.5 font-mono text-[11px] ${
                chip.editable
                  ? 'bg-primary-container/75 text-on-primary-container ring-1 ring-primary/35'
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
                  className="inline-flex h-5 w-5 min-h-[20px] min-w-[20px] shrink-0 items-center justify-center rounded opacity-75 transition-opacity hover:bg-black/15 hover:opacity-100"
                >
                  <X className="h-2.5 w-2.5" strokeWidth={2} />
                </button>
              )}
            </span>
          ))}
        </div>
      )}

      <div className="relative">
        <div className="flex items-center gap-1.5 rounded-lg bg-surface-input px-2 ring-1 ring-outline-variant/60 focus-within:ring-primary">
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
            placeholder="Add Tailwind class… (px-5, rounded-2xl)"
            aria-label="Add Tailwind class"
            className="h-7 w-full bg-transparent font-mono text-[11px] text-ink outline-none placeholder:text-ink-subtle"
          />
        </div>

        {showDropdown && (
          <div
            role="listbox"
            aria-label="Tailwind class suggestions"
            className="morph-surface absolute left-0 right-0 top-full z-40 mt-1 max-h-40 overflow-y-auto rounded-lg border border-outline-variant/80 bg-surface py-1 shadow-xl"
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
                className={`flex w-full items-center justify-between px-2.5 py-1 text-left font-mono text-[11px] ${
                  idx === activeIndex
                    ? 'bg-primary text-white'
                    : 'text-ink hover:bg-surface-sc-high'
                }`}
              >
                <span>{token}</span>
                {pseudoState !== 'default' && (
                  <span className="text-[11px] opacity-75">
                    {pseudoState === 'hover' ? 'hover:' : 'focus-visible:'}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {error && <p className="text-[11px] text-figma-red">{error}</p>}
    </div>
  );
};
