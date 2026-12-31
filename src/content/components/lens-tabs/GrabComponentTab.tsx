import React, { useEffect, useState } from 'react';
import { Copy, Crosshair, ExternalLink, FileText, LayoutGrid, SlidersHorizontal, Target } from 'lucide-react';
import type { FiberNodeInfo } from '../../../types/editor';
import { safeQueryVreElement } from '../../../core/dom/domHelpers';
import { extractSectionDna, saveSectionDna } from '../../../core/dom/sectionDna';
import { buildFallbackNodeMarkdown, elementToCleanMarkdown } from '../../../utils/domToMarkdown';
import { buildIdeOpenUrl, formatIdeLabel, type IdeProtocol } from '../../../utils/ideLinks';
import { buildGrabbedComponentSpec } from '../../../core/tokens/visualAnalyzer';
import { loadMorphSettings, subscribeMorphSettings } from '../../../utils/settingsStore';

interface GrabComponentTabProps {
  grabbedNode: FiberNodeInfo | null;
  onStartPickMode: () => void;
  onEditInStudio?: (vreId: string) => void;
  onCopyText: (text: string, label: string) => void;
}

type CodeOutputFormat = 'jsx' | 'tailwind' | 'css';

export const GrabComponentTab: React.FC<GrabComponentTabProps> = ({
  grabbedNode,
  onStartPickMode,
  onEditInStudio,
  onCopyText,
}) => {
  const [format, setFormat] = useState<CodeOutputFormat>('jsx');
  const [repoRoot, setRepoRoot] = useState('');
  const [preferredIde, setPreferredIde] = useState<IdeProtocol>('cursor');

  useEffect(() => {
    let active = true;
    void loadMorphSettings().then((s) => {
      if (!active) return;
      setRepoRoot(s.repoPath);
      setPreferredIde(s.ideProtocol);
    });
    const unsub = subscribeMorphSettings((next) => {
      setRepoRoot(next.repoPath);
      setPreferredIde(next.ideProtocol);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const grabbedSpec = grabbedNode ? buildGrabbedComponentSpec(grabbedNode) : null;
  const sourceFile = grabbedNode?.sourceLocation?.fileName || null;
  const sourceLine = grabbedNode?.sourceLocation?.lineNumber ?? null;
  const preferredIdeUrl = sourceFile
    ? buildIdeOpenUrl(sourceFile, sourceLine, preferredIde, repoRoot)
    : null;

  const activeCode = grabbedSpec
    ? format === 'jsx'
      ? grabbedSpec.jsxSnippet
      : format === 'tailwind'
        ? grabbedSpec.tailwindClasses
        : grabbedSpec.cssSnippet
    : '';

  const activeLabel =
    format === 'jsx' ? 'JSX' : format === 'tailwind' ? 'Tailwind classes' : 'CSS';

  if (!grabbedNode || !grabbedSpec) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-3 rounded-[12px] bg-surface-sc-high px-6 py-10 text-center"
        style={{ border: '1px solid var(--morph-hairline)' }}
      >
        <Crosshair className="h-5 w-5 text-ink-muted" strokeWidth={1.5} />
        <div className="space-y-1">
          <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">
            Pick an element
          </h3>
          <p className="text-[12px] leading-snug text-ink-muted">
            Click any component on the page to inspect its source and copy clean code.
          </p>
        </div>
        <button
          type="button"
          onClick={onStartPickMode}
          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-[#2563EB] px-3.5 text-[12px] font-medium text-white transition-colors duration-[120ms] morph-ease hover:bg-[#1D4ED8]"
        >
          <Target className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>Pick Element</span>
        </button>
      </div>
    );
  }

  return (
    <div className="min-w-0 space-y-4">
      {/* 1. Primary Pick Element action */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] text-ink-muted">Selected component</span>
        <button
          type="button"
          onClick={onStartPickMode}
          className="inline-flex h-8 items-center gap-1.5 rounded-[8px] bg-surface-sc-high px-2.5 text-[12px] font-medium text-ink transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest"
          style={{ border: '1px solid var(--morph-hairline)' }}
        >
          <Target className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>Pick Element</span>
        </button>
      </div>

      {/* 2. Component Card */}
      <section
        className="space-y-1.5 rounded-[12px] bg-surface-sc-high p-3.5"
        style={{ border: '1px solid var(--morph-hairline)' }}
      >
        <div className="flex items-baseline justify-between gap-2">
          <h3 className="truncate font-mono text-[13px] font-semibold tracking-[-0.01em] text-ink">
            &lt;{grabbedSpec.componentName} /&gt;
          </h3>
          <span className="shrink-0 font-mono text-[11px] text-ink-muted tabular-nums">
            {grabbedSpec.dimensions}
          </span>
        </div>

        {preferredIdeUrl ? (
          <a
            href={preferredIdeUrl}
            title={`Open in ${formatIdeLabel(preferredIde)}`}
            className="inline-flex max-w-full items-center gap-1.5 font-mono text-[11px] text-[var(--morph-primary-fg)] transition-opacity duration-[120ms] hover:underline"
          >
            <ExternalLink className="h-3 w-3 shrink-0" strokeWidth={1.5} />
            <span className="truncate">{grabbedSpec.sourceLabel}</span>
          </a>
        ) : (
          <p className="truncate font-mono text-[11px] text-ink-muted">
            {grabbedSpec.sourceLabel}
          </p>
        )}
      </section>

      {/* 3. Code Output */}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-[13px] font-semibold tracking-[-0.01em] text-ink">Code Output</h3>
          <div
            role="tablist"
            aria-label="Code output format"
            className="inline-flex rounded-[12px] bg-surface-sc-high p-0.5 text-[11px]"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            {(
              [
                ['jsx', 'JSX'],
                ['tailwind', 'Tailwind'],
                ['css', 'CSS'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={format === id}
                onClick={() => setFormat(id)}
                className={`h-6 rounded-[8px] px-2 font-medium whitespace-nowrap transition-colors duration-[120ms] morph-ease ${
                  format === id ? 'bg-[#2563EB] text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <pre
          className="max-h-56 overflow-auto whitespace-pre-wrap break-words rounded-[12px] bg-surface-sc-high p-3 font-mono text-[11px] leading-relaxed text-ink"
          style={{ border: '1px solid var(--morph-hairline)' }}
        >
          {activeCode}
        </pre>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onCopyText(activeCode, `Copied ${activeLabel}`)}
            className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[8px] bg-[#2563EB] px-3 text-[12px] font-medium text-white transition-colors duration-[120ms] morph-ease hover:bg-[#1D4ED8]"
          >
            <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Copy Spec</span>
          </button>

          {onEditInStudio && (
            <button
              type="button"
              onClick={() => onEditInStudio(grabbedNode.vreId)}
              className="inline-flex h-8 flex-1 items-center justify-center gap-1.5 rounded-[8px] bg-surface-sc-high px-3 text-[12px] font-medium text-ink transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest"
              style={{ border: '1px solid var(--morph-hairline)' }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>Edit in Studio</span>
            </button>
          )}
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              const liveEl = safeQueryVreElement(grabbedNode.vreId);
              const md = liveEl
                ? elementToCleanMarkdown(liveEl, {
                    componentName: grabbedSpec.componentName,
                    sourceLabel: grabbedSpec.sourceLabel,
                  })
                : buildFallbackNodeMarkdown(grabbedNode);
              onCopyText(md, 'Copied Markdown');
            }}
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[8px] bg-surface-sc-high px-2.5 text-[11px] font-medium text-ink transition-colors duration-[120ms] morph-ease hover:bg-surface-sc-highest"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            <FileText className="h-3.5 w-3.5 shrink-0 text-ink-muted" strokeWidth={1.5} />
            <span className="truncate">Copy Markdown</span>
          </button>
          <button
            type="button"
            onClick={() => {
              const liveEl = safeQueryVreElement(grabbedNode.vreId);
              if (!liveEl) {
                onCopyText('', 'Section element unavailable');
                return;
              }
              const dna = extractSectionDna(liveEl, grabbedSpec.componentName);
              saveSectionDna(dna);
              onCopyText(
                JSON.stringify(dna, null, 2),
                `Copied Section DNA (${dna.display})`
              );
            }}
            className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-[8px] bg-[#2563EB]/12 px-2.5 text-[11px] font-medium text-[var(--morph-pill-active-fg)] transition-colors duration-[120ms] morph-ease hover:bg-[#2563EB]/20"
            style={{ border: '1px solid var(--morph-hairline)' }}
          >
            <LayoutGrid className="h-3.5 w-3.5 shrink-0" strokeWidth={1.6} />
            <span className="truncate">Copy Section DNA</span>
          </button>
        </div>
      </section>
    </div>
  );
};
