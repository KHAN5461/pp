import React, { useEffect, useMemo } from 'react';
import { Check, Undo2 } from 'lucide-react';
import { tokenizeCompanionProse } from '../../../utils/companionProse';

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
 * Renders borderless 13px editorial prose directly on the lite frosted sheet with inline
 * 10px color swatch dots beside hex codes and quiet monospace chips for <ComponentName />.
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

  const words = useMemo(() => text.split(/\s+/).filter(Boolean), [text]);
  const visibleText =
    streaming && typeof wordCount === 'number'
      ? words.slice(0, Math.max(1, wordCount)).join(' ')
      : text;

  const tokens = useMemo(() => tokenizeCompanionProse(visibleText), [visibleText]);

  return (
    <div
      onClick={streaming ? onSkipStreaming : undefined}
      title={streaming ? 'Click or press Esc to reveal full response' : undefined}
      className={`space-y-2 ${streaming ? 'cursor-pointer' : ''}`}
    >
      {appliedSummary && (
        <div className="flex items-center gap-1.5 text-[11px] font-medium text-[var(--morph-emerald-fg)]">
          <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
          <span className="truncate" title={appliedSummary}>
            {appliedSummary}
          </span>
        </div>
      )}

      {visibleText && (
        <p className="text-[13px] leading-[1.55] text-ink">
          {tokens.map((tok, i) => {
            if (tok.kind === 'hex') {
              return (
                <span key={`hex-${i}`} className="inline-flex items-baseline gap-1 align-baseline">
                  <span
                    aria-hidden="true"
                    className="inline-block h-[10px] w-[10px] shrink-0 translate-y-[1px] rounded-full"
                    style={{
                      backgroundColor: tok.value,
                      border: '1px solid var(--morph-hairline)',
                    }}
                  />
                  <code className="font-mono text-[12px] tabular-nums text-ink">{tok.value}</code>
                </span>
              );
            }
            if (tok.kind === 'component') {
              return (
                <code
                  key={`cmp-${i}`}
                  className="mx-0.5 inline-block rounded-[6px] bg-surface-sc-high px-1.5 py-[1px] font-mono text-[11px] font-medium text-ink-muted"
                  style={{ border: '1px solid var(--morph-hairline)' }}
                >
                  {tok.value}
                </code>
              );
            }
            return <React.Fragment key={`txt-${i}`}>{tok.value}</React.Fragment>;
          })}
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
          className="block break-words rounded-[12px] bg-surface-sc-high px-2.5 py-1.5 font-mono text-[11px] leading-snug text-[var(--morph-primary-fg)]"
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
            className="morph-press inline-flex items-center gap-1 rounded-[8px] px-1.5 py-0.5 text-[11px] font-medium text-ink-muted transition-colors duration-[120ms] hover:bg-surface-sc-high hover:text-ink"
          >
            <Undo2 className="h-3.5 w-3.5" strokeWidth={1.75} />
            <span>Undo</span>
          </button>
        </div>
      )}
    </div>
  );
};
