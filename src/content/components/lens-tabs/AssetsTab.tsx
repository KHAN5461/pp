import React from 'react';
import { Archive, Copy, Download, ListTree, LocateFixed, Type } from 'lucide-react';
import type { VisualScanSnapshot } from '../../../types/editor';

interface AssetsTabProps {
  snapshot: VisualScanSnapshot;
  extractedAssets: NonNullable<VisualScanSnapshot['extractedAssets']>;
  headingOutline: NonNullable<VisualScanSnapshot['headingOutline']>;
  loadedFonts: NonNullable<VisualScanSnapshot['loadedFonts']>;
  onDownloadAssetZip: () => void;
  onDownloadFile: (filename: string, content: string, mime: string) => void;
  onLocateElement: (vreId: string) => void;
  onCopyText: (text: string, label: string) => void;
}

export const AssetsTab: React.FC<AssetsTabProps> = ({
  snapshot,
  extractedAssets,
  headingOutline,
  loadedFonts,
  onDownloadAssetZip,
  onDownloadFile,
  onLocateElement,
  onCopyText,
}) => (
  <div className="space-y-4">
    <section className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[12px] font-semibold">Extracted SVG & Image Assets</h3>
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-ink-muted tabular-nums">
            {extractedAssets.length} harvested from live DOM
          </span>
          <button
            type="button"
            onClick={onDownloadAssetZip}
            className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1 text-[10px] font-semibold text-white whitespace-nowrap hover:bg-blue-500"
          >
            <Archive className="h-3 w-3" />
            <span>Export Pack (.zip)</span>
          </button>
        </div>
      </div>

      {extractedAssets.length === 0 ? (
        <div className="rounded-xl border border-surface-border bg-surface-elevated p-4 text-center text-[11px] text-ink-muted">
          No inline SVG graphics or rendered images found in visible page sections.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          {extractedAssets.map((asset) => {
            const previewSrc =
              asset.kind === 'svg'
                ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(asset.content)}`
                : asset.content;
            return (
              <div
                key={asset.id}
                className="flex items-center gap-3 rounded-xl border border-surface-border bg-surface-elevated p-2.5"
              >
                <div
                  className={`flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-lg border p-1.5 ${
                    asset.kind === 'svg'
                      ? 'border-[#d6d3cb] bg-[#f4f3ef]'
                      : 'border-surface-border bg-surface-input'
                  }`}
                >
                  <img
                    src={previewSrc}
                    alt={asset.label}
                    className="max-h-full max-w-full object-contain"
                  />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span className="truncate text-[11px] font-semibold text-ink">{asset.label}</span>
                    {asset.kind === 'img' && asset.alt === undefined && (
                      <span className="shrink-0 rounded bg-amber-500/20 px-1 py-0.5 font-mono text-[9px] text-amber-300">
                        no alt
                      </span>
                    )}
                  </div>
                  <p className="font-mono text-[10px] text-ink-muted tabular-nums">
                    {asset.kind.toUpperCase()} · {asset.width}×{asset.height}
                  </p>
                  <div className="mt-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onCopyText(asset.content, `Copied ${asset.kind === 'svg' ? 'SVG markup' : 'image URL'}`)
                      }
                      className="inline-flex items-center gap-1 rounded bg-blue-600 px-2 py-0.5 text-[10px] font-semibold text-white hover:bg-blue-500"
                    >
                      <Copy className="h-2.5 w-2.5" />
                      <span>{asset.kind === 'svg' ? 'Copy SVG' : 'Copy URL'}</span>
                    </button>
                    {asset.kind === 'svg' && (
                      <button
                        type="button"
                        onClick={() =>
                          onDownloadFile(
                            `${asset.label.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'asset'}.svg`,
                            asset.content,
                            'image/svg+xml;charset=utf-8'
                          )
                        }
                        className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-input px-1.5 py-0.5 text-[10px] text-ink-muted hover:text-ink"
                        title="Download .svg file"
                      >
                        <Download className="h-2.5 w-2.5" />
                        <span>.svg</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onLocateElement(asset.vreId)}
                      className="inline-flex items-center gap-1 rounded border border-surface-border bg-surface-input px-1.5 py-0.5 text-[10px] text-ink-muted hover:text-ink"
                      title="Locate on page"
                    >
                      <LocateFixed className="h-2.5 w-2.5 text-sky-400" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>

    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
          <ListTree className="h-3.5 w-3.5 text-sky-400" />
          <span>Document Heading Outline (H1–H4)</span>
        </h3>
        <span className="font-mono text-[10px] text-ink-muted tabular-nums">
          {headingOutline.length} headings
        </span>
      </div>
      {headingOutline.length === 0 ? (
        <p className="rounded-xl border border-surface-border bg-surface-elevated p-3 text-[11px] text-ink-muted">
          No H1–H4 headings found in main document body.
        </p>
      ) : (
        <div className="divide-y divide-surface-border overflow-hidden rounded-xl border border-surface-border bg-surface-elevated">
          {headingOutline.map((h) => {
            const indent = h.level === 1 ? 'pl-3' : h.level === 2 ? 'pl-6' : h.level === 3 ? 'pl-9' : 'pl-12';
            return (
              <div key={h.vreId} className={`flex items-center justify-between gap-2 py-2 pr-3 ${indent}`}>
                <div className="flex min-w-0 items-center gap-2">
                  <span className="shrink-0 rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] font-bold text-sky-400">
                    H{h.level}
                  </span>
                  <span className="truncate text-[11px] font-medium text-ink">{h.text}</span>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <span className="font-mono text-[10px] text-ink-subtle tabular-nums">{h.fontSize}</span>
                  <button
                    type="button"
                    onClick={() => onLocateElement(h.vreId)}
                    className="rounded border border-surface-border bg-surface-input px-2 py-0.5 text-[10px] text-ink-muted hover:text-ink"
                  >
                    Locate
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>

    <section className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <h3 className="inline-flex items-center gap-1.5 text-[12px] font-semibold">
          <Type className="h-3.5 w-3.5 text-emerald-400" />
          <span>Loaded Web Fonts</span>
        </h3>
        <span className="font-mono text-[10px] text-ink-muted tabular-nums">
          {loadedFonts.length > 0
            ? `${loadedFonts.length} font faces`
            : `${snapshot.assets?.fonts.length ?? 0} system stack`}
        </span>
      </div>
      {loadedFonts.length === 0 ? (
        <p className="rounded-xl border border-surface-border bg-surface-elevated p-3 text-[11px] text-ink-muted">
          Using system font stack ({snapshot.assets?.fonts.join(', ') || 'system-ui'}).
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {loadedFonts.map((font, idx) => (
            <div
              key={`${font.family}-${font.weight}-${idx}`}
              className="flex items-center justify-between gap-2 rounded-xl border border-surface-border bg-surface-elevated px-3 py-2"
            >
              <div className="min-w-0">
                <p className="truncate text-[11px] font-semibold text-ink">{font.family}</p>
                <p className="font-mono text-[10px] text-ink-muted tabular-nums">
                  {font.weight} · {font.style}
                </p>
              </div>
              <span
                className={`shrink-0 rounded px-1.5 py-0.5 font-mono text-[9.5px] font-medium ${
                  font.status === 'loaded'
                    ? 'bg-emerald-500/15 text-emerald-300'
                    : 'bg-amber-500/15 text-amber-300'
                }`}
              >
                {font.status}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  </div>
);
