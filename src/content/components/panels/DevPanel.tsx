import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Box,
  Check,
  Code2,
  Copy,
  ExternalLink,
  Image as ImageIcon,
  Layers,
  Zap,
} from 'lucide-react';
import type { FiberNodeInfo } from '../../../types/editor';
import { extractComputedTailwind } from '../../../core/tokens/tailwindMapper';
import {
  IDE_PROTOCOL_OPTIONS,
  buildIdeOpenUrl,
  formatIdeLabel,
  type IdeProtocol,
} from '../../../utils/ideLinks';
import { loadMorphSettings, saveMorphSettings, subscribeMorphSettings } from '../../../utils/settingsStore';

interface DevPanelProps {
  selectedNode: FiberNodeInfo | null;
  snapToScale: boolean;
  zIndexMap: boolean;
  overflowAudit: boolean;
  renderFlash: boolean;
  onToggleZIndexMap: () => void;
  onToggleOverflowAudit: () => void;
  onToggleRenderFlash: () => void;
  onExtractAsset: () => void;
  onCopyText: (label: string, text: string) => void;
}

export const DevPanel: React.FC<DevPanelProps> = ({
  selectedNode,
  snapToScale,
  zIndexMap,
  overflowAudit,
  renderFlash,
  onToggleZIndexMap,
  onToggleOverflowAudit,
  onToggleRenderFlash,
  onExtractAsset,
  onCopyText,
}) => {
  const [ideProtocol, setIdeProtocol] = useState<IdeProtocol>('cursor');
  const [repoPath, setRepoPath] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void loadMorphSettings().then((s) => {
      if (!active) return;
      setIdeProtocol(s.ideProtocol);
      setRepoPath(s.repoPath);
    });
    const unsub = subscribeMorphSettings((next) => {
      setIdeProtocol(next.ideProtocol);
      setRepoPath(next.repoPath);
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  const toggleIde = (next: IdeProtocol) => {
    setIdeProtocol(next);
    void saveMorphSettings({ ideProtocol: next });
  };

  const copyWithFeedback = (key: string, label: string, text: string) => {
    onCopyText(label, text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  return (
    <div className="divide-y divide-surface-border">
      {/* Layout Debugger Overlays */}
      <div className="space-y-2 p-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-ink">
            Layout Debuggers
          </span>
          <div className="flex items-center rounded-md bg-surface-input p-0.5 text-[11px]">
            {IDE_PROTOCOL_OPTIONS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => toggleIde(p.id)}
                className={`whitespace-nowrap rounded px-1.5 py-0.5 font-medium transition ${
                  ideProtocol === p.id ? 'bg-surface-hover text-ink ring-1 ring-surface-border' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-3 gap-1">
          <button
            type="button"
            onClick={onToggleZIndexMap}
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-medium transition ${
              zIndexMap ? 'bg-emerald-600 text-white' : 'bg-surface-input text-ink-muted hover:text-ink'
            }`}
          >
            <Layers className="h-3 w-3" />
            <span>Z-Index</span>
          </button>
          <button
            type="button"
            onClick={onToggleOverflowAudit}
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-medium transition ${
              overflowAudit ? 'bg-figma-red text-white' : 'bg-surface-input text-ink-muted hover:text-ink'
            }`}
          >
            <AlertTriangle className="h-3 w-3" />
            <span>Overflow</span>
          </button>
          <button
            type="button"
            onClick={onToggleRenderFlash}
            className={`flex items-center justify-center gap-1 rounded-md py-1.5 text-[11px] font-medium transition ${
              renderFlash ? 'bg-figma-violet text-white' : 'bg-surface-input text-ink-muted hover:text-ink'
            }`}
          >
            <Zap className="h-3 w-3" />
            <span>Re-render</span>
          </button>
        </div>
        <p className="text-[11px] text-ink-subtle">
          Tip: Select an element, then hover any other element to view any-to-any redline distances.
        </p>
      </div>

      {!selectedNode ? (
        <div className="p-4 text-center text-[11px] text-ink-muted">
          Click any React element to inspect its box model, props, and deep link.
        </div>
      ) : (
        <>
          {/* Source Deep Link */}
          <div className="space-y-1.5 p-3">
            <div className="flex items-center justify-between text-[11px] font-semibold text-ink-muted">
              <span>Source &amp; Selector</span>
              {selectedNode.sourceLocation && (
                <a
                  href={
                    buildIdeOpenUrl(
                      selectedNode.sourceLocation.fileName,
                      selectedNode.sourceLocation.lineNumber,
                      ideProtocol,
                      repoPath
                    ) || '#'
                  }
                  className="flex items-center gap-1 font-mono text-[11px] text-emerald-400 hover:underline"
                >
                  <span>Open in {formatIdeLabel(ideProtocol)}</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              )}
            </div>
            <div className="rounded-md bg-surface-input px-2 py-1.5 font-mono text-[11px] text-ink-muted">
              {selectedNode.sourceLocation
                ? `${selectedNode.sourceLocation.fileName}:${selectedNode.sourceLocation.lineNumber}`
                : selectedNode.fallbackSelector}
            </div>
          </div>

          {/* Interactive 4-Layer Box Model */}
          <div className="space-y-1.5 p-3">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink">
              <Box className="h-3 w-3 text-ink-muted" />
              <span>Computed Box Model</span>
            </div>
            <div className="rounded-lg border border-amber-500/25 bg-amber-500/5 p-2 text-center font-mono text-[11px] tabular-nums">
              <div className="mb-1 flex justify-between text-ink-muted">
                <span>margin</span>
                <span>
                  {selectedNode.computedBox.margin.top} {selectedNode.computedBox.margin.right}{' '}
                  {selectedNode.computedBox.margin.bottom} {selectedNode.computedBox.margin.left}
                </span>
              </div>
              <div className="rounded border border-emerald-500/25 bg-emerald-500/5 p-2">
                <div className="mb-1 flex justify-between text-ink-muted">
                  <span>padding</span>
                  <span>
                    {selectedNode.computedBox.padding.top} {selectedNode.computedBox.padding.right}{' '}
                    {selectedNode.computedBox.padding.bottom} {selectedNode.computedBox.padding.left}
                  </span>
                </div>
                <div className="rounded border border-figma-blue/35 bg-figma-blue/10 px-2 py-1.5 text-[11px] font-semibold text-ink">
                  {Math.round(selectedNode.computedBox.rect.width)} ×{' '}
                  {Math.round(selectedNode.computedBox.rect.height)}
                </div>
              </div>
            </div>
          </div>

          {/* Computed Tailwind & Raw CSS */}
          <div className="space-y-1.5 p-3">
            <div className="flex items-center justify-between">
              <span className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                <Code2 className="h-3 w-3" />
                Computed Tailwind
              </span>
              <button
                type="button"
                onClick={() =>
                  copyWithFeedback(
                    'tw',
                    'Copied computed Tailwind',
                    extractComputedTailwind(selectedNode.computedBox, snapToScale)
                  )
                }
                className="flex items-center gap-1 rounded bg-surface-input px-1.5 py-0.5 text-[11px] text-ink-muted hover:text-ink"
              >
                {copiedKey === 'tw' ? <Check className="h-2.5 w-2.5 text-figma-green" /> : <Copy className="h-2.5 w-2.5" />}
                <span>Copy</span>
              </button>
            </div>
            <div className="max-h-20 overflow-y-auto rounded-md bg-surface-input p-2 font-mono text-[11px] text-ink">
              {extractComputedTailwind(selectedNode.computedBox, snapToScale) || 'block'}
            </div>
            <div className="flex gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => {
                  const b = selectedNode.computedBox;
                  const rawCss = [
                    `display: ${b.display};`,
                    `width: ${b.width};`,
                    `height: ${b.height};`,
                    `padding: ${b.padding.top} ${b.padding.right} ${b.padding.bottom} ${b.padding.left};`,
                    `border-radius: ${b.borderRadius};`,
                    `background-color: ${b.backgroundColor};`,
                    `color: ${b.color};`,
                    `font-size: ${b.fontSize};`,
                  ].join('\n');
                  copyWithFeedback('css', 'Copied raw CSS', rawCss);
                }}
                className="flex h-8 flex-1 items-center justify-center gap-1 rounded-md bg-surface-input text-[11px] text-ink-muted hover:text-ink"
              >
                <Copy className="h-3 w-3" />
                <span>Copy Raw CSS</span>
              </button>
              <button
                type="button"
                onClick={onExtractAsset}
                className="flex h-8 flex-1 items-center justify-center gap-1 rounded-md bg-surface-input text-[11px] text-ink-muted hover:text-ink"
              >
                <ImageIcon className="h-3 w-3" />
                <span>Copy SVG/Img</span>
              </button>
            </div>
          </div>

          {/* React Props Snapshot */}
          {Object.keys(selectedNode.propsSnapshot).length > 0 && (
            <div className="space-y-1.5 p-3">
              <div className="text-[11px] font-semibold text-ink-muted">React Props</div>
              <pre className="max-h-28 overflow-auto rounded-md bg-surface-input p-2 font-mono text-[11px] text-ink-muted">
                {JSON.stringify(selectedNode.propsSnapshot, null, 2)}
              </pre>
            </div>
          )}
        </>
      )}
    </div>
  );
};
