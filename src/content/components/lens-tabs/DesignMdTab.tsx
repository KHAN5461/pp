import React, { useEffect, useRef, useState } from 'react';
import { Code2, Copy, Download, GitCompare, Sparkles, Type, Upload, X } from 'lucide-react';
import type { VisualScanSnapshot } from '../../../types/editor';
import { FONT_PAIRINGS } from '../../../utils/antiSlop';
import {
  parseDesignMdTokens,
  type ParsedDesignMdTokens,
} from '../../../utils/designMdParser';
import { downloadFile } from '../../../utils/download';
import {
  DEFAULT_BRAND_BASELINE,
  analyzeTokenDrift,
  parseBrandTokensInput,
} from '../../../utils/tokenDrift';
import {
  loadDomainBrandBaseline,
  saveDomainBrandBaseline,
} from '../../../utils/tokenMemory';
import { hexToHslString } from '../../../utils/visualAnalyzer';

interface ImportedDesignMdPayload {
  fileName: string;
  rawMarkdown: string;
  parsed: ParsedDesignMdTokens;
}

interface DesignMdTabProps {
  snapshot: VisualScanSnapshot;
  designMdText: string;
  cssVarsText: string;
  isWide?: boolean;
  importedDesignMd?: { fileName: string; parsed: ParsedDesignMdTokens } | null;
  onImportDesignMd?: (payload: ImportedDesignMdPayload) => void;
  onClearImportedDesignMd?: () => void;
  onOpenAssets: () => void;
  onTweakElementStyle: (vreId: string, styles: Record<string, string>) => void;
  onRunAiDesignReview?: () => void;
  onCopyText: (text: string, label: string) => void;
}

export const DesignMdTab: React.FC<DesignMdTabProps> = ({
  snapshot,
  designMdText,
  cssVarsText,
  isWide = false,
  importedDesignMd = null,
  onImportDesignMd,
  onClearImportedDesignMd,
  onOpenAssets,
  onTweakElementStyle,
  onRunAiDesignReview,
  onCopyText,
}) => {
  const hostname = typeof window !== 'undefined' ? window.location.hostname || 'default' : 'default';
  const [colorFormat, setColorFormat] = useState<'hex' | 'rgb' | 'hsl'>('hex');
  const [showDriftPanel, setShowDriftPanel] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const [brandBaselineText, setBrandBaselineText] = useState(() =>
    loadDomainBrandBaseline(hostname, DEFAULT_BRAND_BASELINE)
  );
  const [savedNotice, setSavedNotice] = useState(false);

  const handleImportFile = (file: File | null | undefined) => {
    if (!file) return;
    setImportError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const rawMarkdown = typeof reader.result === 'string' ? reader.result : '';
      const parsed = parseDesignMdTokens(rawMarkdown);
      const total =
        parsed.colors.length +
        parsed.fonts.length +
        parsed.spacingScale.length +
        parsed.radiiScale.length;
      if (total === 0) {
        setImportError('No hex colors, fonts, or spacing/radius tokens found in that file.');
        return;
      }
      onImportDesignMd?.({
        fileName: file.name || 'DESIGN.md',
        rawMarkdown,
        parsed,
      });
    };
    reader.onerror = () => {
      setImportError('Could not read the selected file.');
    };
    reader.readAsText(file);
  };

  useEffect(() => {
    setBrandBaselineText(loadDomainBrandBaseline(hostname, DEFAULT_BRAND_BASELINE));
  }, [hostname]);

  const parsedBaseline = parseBrandTokensInput(brandBaselineText);
  const driftFindings = showDriftPanel ? analyzeTokenDrift(snapshot, parsedBaseline) : [];

  const handleSaveBaseline = () => {
    saveDomainBrandBaseline(hostname, brandBaselineText);
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 1600);
  };

  const formatSwatchColor = (hex: string, rgb: string) => {
    if (colorFormat === 'rgb') return rgb;
    if (colorFormat === 'hsl') return hexToHslString(hex);
    return hex;
  };

  return (
    <div className="min-w-0 space-y-4 overflow-x-hidden">
      <section className="min-w-0 space-y-2 rounded-xl border border-surface-border bg-surface-sc-low p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1.5 text-[12px] font-semibold">
            <Type className="h-3.5 w-3.5 text-indigo-400" />
            <span>Live Font Pairing</span>
          </h3>
          <span className="text-[10px] text-ink-subtle">Preview live on page</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {FONT_PAIRINGS.map((pair) => (
            <button
              key={pair.id}
              type="button"
              onClick={() => {
                if (!document.getElementById(`morph-font-${pair.id}`)) {
                  const link = document.createElement('link');
                  link.id = `morph-font-${pair.id}`;
                  link.rel = 'stylesheet';
                  link.href = pair.googleHref;
                  document.head.appendChild(link);
                }
                const styleId = 'morph-live-font-pairing';
                let styleEl = document.getElementById(styleId) as HTMLStyleElement | null;
                if (!styleEl) {
                  styleEl = document.createElement('style');
                  styleEl.id = styleId;
                  document.head.appendChild(styleEl);
                }
                styleEl.textContent = `h1,h2,h3{font-family:${pair.heading} !important;}body,p,button,a{font-family:${pair.body} !important;}code,pre,kbd{font-family:${pair.mono} !important;}`;
                onCopyText(styleEl.textContent, `Previewing ${pair.label} (+ CSS copied)`);
              }}
              className="rounded-lg border border-surface-border bg-surface-input px-2.5 py-1 text-[11px] font-medium text-ink transition hover:border-indigo-400/60 hover:bg-surface-hover"
            >
              {pair.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => document.getElementById('morph-live-font-pairing')?.remove()}
            className="rounded-lg border border-surface-border px-2 py-1 text-[10px] text-ink-muted hover:text-ink"
          >
            Reset
          </button>
        </div>
      </section>

      <section className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <h3 className="text-[12px] font-semibold">Color Palette</h3>
          <div className="inline-flex rounded-lg border border-surface-border bg-surface-input p-0.5 font-mono text-[10px]">
            {(['hex', 'rgb', 'hsl'] as const).map((fmt) => (
              <button
                key={fmt}
                type="button"
                onClick={() => setColorFormat(fmt)}
                className={`rounded-md px-2 py-0.5 uppercase transition-colors ${
                  colorFormat === fmt ? 'bg-indigo-600 text-white' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {fmt}
              </button>
            ))}
          </div>
        </div>
        <div className={`grid min-w-0 gap-2 ${isWide ? 'grid-cols-2' : 'grid-cols-1'}`}>
          {snapshot.palette.map((sw) => {
            const formatted = formatSwatchColor(sw.hex, sw.rgb);
            return (
              <button
                key={sw.hex}
                type="button"
                onClick={() => onCopyText(formatted, `Copied ${formatted}`)}
                className="flex min-w-0 items-center gap-2 rounded-xl border border-surface-border bg-surface-sc-low p-2 text-left transition-colors hover:border-indigo-500/50"
              >
                <span
                  className="h-7 w-7 shrink-0 rounded-lg border border-white/15"
                  style={{ backgroundColor: sw.hex }}
                />
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold">{sw.role}</p>
                  <p className="truncate font-mono text-[10px] text-ink-muted">{formatted}</p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <div className={`grid min-w-0 gap-3 ${isWide ? 'grid-cols-2' : 'grid-cols-1'}`}>
        <section className="min-w-0 rounded-xl border border-surface-border bg-surface-sc-low p-3">
          <h3 className="mb-2 text-[12px] font-semibold">Typography Scale</h3>
          <div className="space-y-1.5">
            {snapshot.typography.map((t) => (
              <div key={t.role} className="flex min-w-0 items-center justify-between gap-2 text-[11px]">
                <span className="shrink-0 font-medium text-ink">{t.role}</span>
                <span className="truncate font-mono text-[10px] text-ink-muted tabular-nums">
                  {t.fontFamily} · {t.fontSize} · w{t.fontWeight}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="min-w-0 rounded-xl border border-surface-border bg-surface-sc-low p-3">
          <h3 className="mb-2 text-[12px] font-semibold">Spacing, Radii & Media</h3>
          <div className="space-y-2 text-[11px]">
            <div>
              <span className="text-ink-muted">Spacing:</span>
              <div className="mt-1 flex flex-wrap gap-1">
                {snapshot.spacingScale.map((s) => (
                  <span key={s} className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px]">
                    {s}
                  </span>
                ))}
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-ink-muted">Radii:</span>
                {snapshot.radiiScale.map((r) => (
                  <span key={r} className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px]">
                    {r}
                  </span>
                ))}
              </div>
              {snapshot.assets && (
                <button
                  type="button"
                  onClick={onOpenAssets}
                  className="font-mono text-[10px] text-indigo-400 hover:underline tabular-nums"
                >
                  {(() => {
                    const uniqueSvgs = snapshot.extractedAssets
                      ? snapshot.extractedAssets.filter((a) => a.kind === 'svg').length
                      : snapshot.assets.svgCount;
                    const svgLabel =
                      uniqueSvgs < snapshot.assets.svgCount
                        ? `${uniqueSvgs} unique (${snapshot.assets.svgCount} total)`
                        : String(snapshot.assets.svgCount);
                    return `${svgLabel} SVG · ${snapshot.assets.imgCount} Img →`;
                  })()}
                </button>
              )}
            </div>
          </div>
        </section>
      </div>

      <section className="min-w-0 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-1.5">
          <h3 className="text-[12px] font-semibold">DESIGN.md</h3>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => onCopyText(designMdText, 'Copied DESIGN.md')}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap transition hover:bg-indigo-500"
            >
              <Copy className="h-3.5 w-3.5" />
              <span>Copy DESIGN.md</span>
            </button>
            <button
              type="button"
              onClick={() => onCopyText(cssVarsText, 'Copied :root CSS Variables')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1.5 text-[11px] font-medium text-ink whitespace-nowrap transition hover:bg-surface-hover"
            >
              <Code2 className="h-3.5 w-3.5 text-indigo-400" />
              <span>CSS :root</span>
            </button>
            <button
              type="button"
              onClick={() => downloadFile('DESIGN.md', designMdText, 'text/markdown;charset=utf-8')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1.5 text-[11px] font-medium text-ink whitespace-nowrap transition hover:bg-surface-hover"
            >
              <Download className="h-3.5 w-3.5" />
              <span>.md</span>
            </button>
            <input
              ref={importInputRef}
              type="file"
              accept=".md,.txt"
              className="hidden"
              onChange={(e) => {
                handleImportFile(e.target.files?.[0]);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => importInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-surface-border bg-surface-input px-2.5 py-1.5 text-[11px] font-medium text-ink whitespace-nowrap transition hover:bg-surface-hover"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Import .md</span>
            </button>
            {onRunAiDesignReview && (
              <button
                type="button"
                onClick={onRunAiDesignReview}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#2563EB] px-2.5 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap transition-opacity hover:opacity-90"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>Run AI Design Review</span>
              </button>
            )}
          </div>
        </div>
        {importError && (
          <p className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-300">
            {importError}
          </p>
        )}
        {importedDesignMd && (
          <div className="space-y-2 rounded-xl border border-[#10B981]/35 bg-[#10B981]/10 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex min-w-0 items-center gap-1.5">
                <span className="inline-flex shrink-0 items-center rounded-full bg-[#10B981] px-2 py-0.5 text-[10px] font-semibold text-white">
                  Imported System
                </span>
                <span className="truncate font-mono text-[10.5px] text-ink">
                  {importedDesignMd.fileName}
                </span>
              </div>
              {onClearImportedDesignMd && (
                <button
                  type="button"
                  onClick={onClearImportedDesignMd}
                  aria-label="Clear imported DESIGN.md"
                  className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-ink-muted hover:bg-surface-input hover:text-ink"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </div>
            {importedDesignMd.parsed.colors.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {importedDesignMd.parsed.colors.slice(0, 8).map((c) => (
                  <button
                    key={`${c.name}-${c.hex}`}
                    type="button"
                    onClick={() => onCopyText(c.hex, `Copied ${c.hex}`)}
                    title={`${c.name}: ${c.hex}`}
                    className="inline-flex items-center gap-1 rounded-md bg-surface-sc-low px-1.5 py-0.5 font-mono text-[10px] text-ink"
                  >
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-sm border border-white/20"
                      style={{ backgroundColor: c.hex }}
                    />
                    <span>{c.hex}</span>
                  </button>
                ))}
              </div>
            )}
            {importedDesignMd.parsed.fonts.length > 0 && (
              <div className="flex flex-wrap items-center gap-1">
                {importedDesignMd.parsed.fonts.map((font) => (
                  <span
                    key={font}
                    className="rounded-md bg-surface-sc-low px-1.5 py-0.5 font-mono text-[10px] text-ink-muted"
                  >
                    {font}
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
        <pre className="max-h-52 min-w-0 overflow-auto rounded-xl border border-surface-border bg-surface-sc-low p-3 font-mono text-[11px] leading-relaxed text-ink-muted">
          {designMdText}
        </pre>
      </section>

      <section className="min-w-0 space-y-2.5 rounded-xl border border-surface-border bg-surface-sc-low p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-[12px] font-semibold text-ink">Token Drift Auditor</h3>
            <p className="text-[11px] text-ink-muted">
              Saved baseline per domain (<span className="font-mono">{hostname}</span>) flags off-token colors & radii.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowDriftPanel((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap transition-colors ${
              showDriftPanel
                ? 'border-indigo-500 bg-indigo-600 text-white'
                : 'border-surface-border bg-surface-input text-ink hover:bg-surface-hover'
            }`}
          >
            <GitCompare className="h-3 w-3" />
            <span>{showDriftPanel ? 'Hide Drift' : 'Check Drift'}</span>
          </button>
        </div>

        {showDriftPanel && (
          <div className="space-y-2.5 border-t border-surface-border pt-2.5">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="morph-brand-baseline" className="text-[10px] font-medium text-ink-muted">
                  Brand Baseline (CSS variables, DESIGN.md, or hex palette)
                </label>
                <button
                  type="button"
                  onClick={handleSaveBaseline}
                  className="rounded-md border border-surface-border bg-surface-input px-2 py-0.5 text-[10px] font-medium text-ink hover:border-indigo-500/50"
                >
                  {savedNotice ? 'Saved for domain' : `Save for ${hostname}`}
                </button>
              </div>
              <textarea
                id="morph-brand-baseline"
                rows={4}
                value={brandBaselineText}
                onChange={(e) => setBrandBaselineText(e.target.value)}
                className="w-full rounded-lg border border-surface-border bg-surface-input p-2 font-mono text-[10.5px] text-ink focus:border-indigo-500 focus:outline-none"
              />
            </div>

            {driftFindings.length === 0 ? (
              <p className="rounded-lg border border-emerald-500/35 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-300">
                All scanned palette colors and border radii match the baseline tokens.
              </p>
            ) : (
              <div className="space-y-1.5">
                {driftFindings.slice(0, 6).map((finding) => (
                  <div
                    key={finding.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-surface-border bg-surface px-2.5 py-2 text-[11px]"
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      {finding.kind === 'color' && (
                        <span
                          className="h-3.5 w-3.5 shrink-0 rounded border border-white/25"
                          style={{ backgroundColor: finding.foundValue }}
                        />
                      )}
                      <span className="font-mono font-medium text-ink">{finding.foundValue}</span>
                      <span className="text-ink-subtle">→ nearest</span>
                      <span className="font-mono font-semibold text-emerald-400">{finding.nearestToken}</span>
                    </div>
                    {finding.vreId && finding.quickFix && (
                      <button
                        type="button"
                        onClick={() => onTweakElementStyle(finding.vreId!, finding.quickFix!)}
                        className="rounded-md bg-indigo-600 px-2 py-0.5 text-[10px] font-semibold text-white whitespace-nowrap hover:bg-indigo-500"
                      >
                        Snap Live
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
};
