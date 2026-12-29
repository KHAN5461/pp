import React, { useEffect } from 'react';
import { Check, Undo2 } from 'lucide-react';

interface StreamingResponseProps {
  text: string;
  streaming?: boolean;
  wordCount?: number;
  appliedSummary?: string;
  tailwindClasses?: string[];
  canUndo?: boolean;
  onSkipStreaming?: () => void;
  onUndo?: () => void;
}

/**
 * Lean @beui/streaming-response primitive.
 * Renders calm 13px prose with a 2px Cobalt caret while streaming, Escape/click to skip,
 * and quiet Undo when canUndo is true. Issue/PR output lives inside Export → PR Description.
 */
export const StreamingResponse: React.FC<StreamingResponseProps> = ({
  text,
  streaming = false,
  wordCount,
  appliedSummary,
  tailwindClasses,
  canUndo = false,
  onSkipStreaming,
  onUndo,
}) => {
  useEffect(() => {
    if (!streaming || !onSkipStreaming) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onSkipStreaming();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [streaming, onSkipStreaming]);

  const words = text.split(/\s+/).filter(Boolean);
  const visibleText =
    streaming && typeof wordCount === 'number'
      ? words.slice(0, Math.max(1, wordCount)).join(' ')
      : text;

  return (
    <div
      onClick={streaming ? onSkipStreaming : undefined}
      title={streaming ? 'Click or press Esc to reveal full response' : undefined}
      className={`space-y-2 ${streaming ? 'cursor-pointer' : ''}`}
    >
      {appliedSummary && (
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[#10B981]">
          <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2} />
          <span className="truncate" title={appliedSummary}>{appliedSummary}</span>
        </div>
      )}

      {visibleText && (
        <p className="text-[13px] leading-relaxed text-ink">
          {visibleText}
          {streaming && (
            <span
              aria-hidden="true"
              className="morph-caret-blink ml-0.5 inline-block h-[13px] w-[2px] align-middle bg-[#2563EB]"
            />
          )}
        </p>
      )}

      {tailwindClasses && tailwindClasses.length > 0 && (
        <code
          className="block break-words rounded-[12px] bg-surface-sc-high px-2.5 py-1.5 font-mono text-[11px] leading-snug text-[#2563EB]"
          style={{ border: '1px solid var(--morph-hairline)' }}
        >
          {tailwindClasses.join(' ')}
        </code>
      )}

      {canUndo && onUndo && (
        <div className="flex items-center">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onUndo();
            }}
            className="morph-press inline-flex items-center gap-1 rounded-[8px] px-1 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-surface-sc-high hover:text-ink"
          >
            <Undo2 className="h-3 w-3" strokeWidth={1.5} />
            <span>Undo</span>
          </button>
        </div>
      )}
    </div>
  );
};
