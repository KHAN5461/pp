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
        <div className="inline-flex rounded-full bg-surface-sc-high/80 p-0.5 text-[10px]">
          <button
            type="button"
            onClick={() => onSetMotionFormat('framer')}
            className={`rounded-full px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
              motionFormat === 'framer' ? 'bg-surface-sc-lowest text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Framer Motion
          </button>
          <button
            type="button"
            onClick={() => onSetMotionFormat('css')}
            className={`rounded-full px-2.5 py-1 font-medium whitespace-nowrap transition-colors ${
              motionFormat === 'css' ? 'bg-surface-sc-lowest text-ink shadow-sm' : 'text-ink-muted hover:text-ink'
            }`}
          >
            Pure CSS
          </button>
        </div>
        <button
          type="button"
          onClick={() => onPlayAllMotion(motionItems)}
          className="inline-flex items-center gap-1.5 rounded-full bg-primary px-3 py-1.5 text-[11px] font-semibold text-white whitespace-nowrap transition-colors hover:bg-primary-hover"
        >
          <Play className="h-3.5 w-3.5" />
          <span>Play All</span>
        </button>
      </div>
    </div>

    <div className="space-y-2">
      {motionItems.map((item) => {
        const snippet = motionFormat === 'framer' ? item.framerHint : item.cssHint;
        return (
          <div
            key={item.id}
            className="flex flex-col gap-2.5 rounded-2xl bg-surface-sc-low p-3.5 ring-1 ring-outline-variant/60"
          >
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[12px] font-semibold text-ink">{item.roleLabel}</span>
                <span className="font-mono text-[10px] text-primary">
                  &lt;{item.componentName} /&gt;
                </span>
                <span className="font-mono text-[10px] text-ink-subtle tabular-nums">
                  {item.trigger} · {item.durationMs}ms
                </span>
              </div>
              <p className="text-[11px] text-ink-muted">{item.rationale}</p>
              <p className="truncate font-mono text-[10px] text-ink-subtle">{snippet}</p>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onPlayMotion(item)}
                className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-primary-container/50 px-3 py-1.5 text-[11px] font-semibold text-primary-on-container whitespace-nowrap transition-colors hover:bg-primary-container/80"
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
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-surface-sc-high text-ink-muted transition-colors hover:bg-surface-sc-highest hover:text-ink"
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
