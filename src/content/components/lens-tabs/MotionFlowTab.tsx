import React from 'react';
import { Copy, Play } from 'lucide-react';
import type { MotionChoreographyItem } from '../../../utils/visualAnalyzer';

interface MotionFlowTabProps {
  motionItems: MotionChoreographyItem[];
  motionFormat: 'framer' | 'css';
  onSetMotionFormat: (format: 'framer' | 'css') => void;
  onPlayMotion: (item: MotionChoreographyItem) => void;
  onPlayAllMotion: (items: MotionChoreographyItem[]) => void;
  onCopyText: (text: string, label: string) => void;
}

export const MotionFlowTab: React.FC<MotionFlowTabProps> = ({
  motionItems,
  motionFormat,
  onSetMotionFormat,
  onPlayMotion,
  onPlayAllMotion,
  onCopyText,
}) => (
  <div className="space-y-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p className="text-[11px] text-ink-muted">
        Per-landmark micro-choreography inferred from visible sections. Preview WAAPI motion live.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-lg border border-surface-border bg-surface-input p-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => onSetMotionFormat('framer')}
            className={`rounded-md px-2 py-1 font-medium whitespace-nowrap ${
              motionFormat === 'framer' ? 'bg-blue-600 text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Framer Motion
          </button>
          <button
            type="button"
            onClick={() => onSetMotionFormat('css')}
            className={`rounded-md px-2 py-1 font-medium whitespace-nowrap ${
              motionFormat === 'css' ? 'bg-blue-600 text-white' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Pure CSS
          </button>
        </div>
        <button
          type="button"
          onClick={() => onPlayAllMotion(motionItems)}
          className="inline-flex items-center gap-1.5 rounded-lg bg-pink-600 px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-pink-500"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Play All Sequence</span>
        </button>
      </div>
    </div>

    <div className="space-y-2">
      {motionItems.map((item) => {
        const snippet = motionFormat === 'framer' ? item.framerHint : item.cssHint;
        return (
          <div
            key={item.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-surface-border bg-surface-elevated p-3"
          >
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-semibold">{item.roleLabel}</span>
                <span className="rounded bg-surface-input px-1.5 py-0.5 font-mono text-[10px] text-pink-400">
                  &lt;{item.componentName} /&gt;
                </span>
                <span className="font-mono text-[10px] text-ink-muted tabular-nums">
                  {item.trigger} · {item.durationMs}ms
                </span>
              </div>
              <p className="text-[11px] text-ink-muted">{item.rationale}</p>
              <p className="truncate font-mono text-[10px] text-sky-400">{snippet}</p>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => onPlayMotion(item)}
                className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap hover:bg-blue-500"
              >
                <Play className="h-3 w-3" />
                <span>Preview</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  onCopyText(
                    snippet,
                    `Copied ${item.roleLabel} (${motionFormat === 'framer' ? 'Framer' : 'CSS'})`
                  )
                }
                className="flex h-7 w-7 items-center justify-center rounded-lg border border-surface-border bg-surface-input text-ink-muted hover:bg-surface-hover hover:text-ink"
                title="Copy animation snippet"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  </div>
);
