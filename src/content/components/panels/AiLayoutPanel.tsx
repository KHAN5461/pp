import React from 'react';
import { Sparkles, Wand2 } from 'lucide-react';

interface AiLayoutPanelProps {
  onOpenExport: () => void;
}

export const AiLayoutPanel: React.FC<AiLayoutPanelProps> = ({ onOpenExport }) => {
  return (
    <div className="space-y-3 p-3">
      <div className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
        <Wand2 className="h-3 w-3 text-figma-violet" />
        <span>AI Page Analyzer</span>
      </div>
      <div className="rounded-lg border border-surface-border bg-surface-elevated p-2.5 text-[10px] leading-relaxed text-ink-muted">
        Push your edits or connect your IDE via <span className="font-mono text-ink">morph-mcp</span> to analyze page hierarchy and preview AI layout upgrades live.
      </div>
      <button
        type="button"
        onClick={onOpenExport}
        className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-figma-blue py-2 text-[11px] font-semibold text-white hover:bg-figma-blueHover"
      >
        <Sparkles className="h-3.5 w-3.5" />
        <span>Open MCP Bridge &amp; Export</span>
      </button>
    </div>
  );
};
