import React, { useEffect, useRef, useState } from 'react';
import { Check, Trash2, X } from 'lucide-react';
import { Z_LAYERS } from '../zLayers';
import type { PromptComment } from '../hooks/useCanvasUiState';

interface PromptCommentPinsOverlayProps {
  comments: PromptComment[];
  activeCommentId: string | null;
  onSelectComment: (id: string | null) => void;
  onSaveComment: (id: string, text: string) => void;
  onDeleteComment: (id: string) => void;
}

/**
 * Renders numbered spatial prompt comment pins (`#1`, `#2`, ...) anchored to DOM
 * elements/components, with a solid inline instruction editor popover.
 * Editing sets `activeCommentId` in `useCanvasUiState` so single-key shortcuts are guarded.
 */
export const PromptCommentPinsOverlay: React.FC<PromptCommentPinsOverlayProps> = ({
  comments,
  activeCommentId,
  onSelectComment,
  onSaveComment,
  onDeleteComment,
}) => {
  const [draft, setDraft] = useState('');
  const [, setLayoutTick] = useState(0);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const activeComment = activeCommentId
    ? comments.find((c) => c.id === activeCommentId) ?? null
    : null;

  useEffect(() => {
    if (!activeComment) return;
    setDraft(activeComment.text);
    const id = window.requestAnimationFrame(() => {
      textareaRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, [activeComment?.id]);

  useEffect(() => {
    if (comments.length === 0) return;
    const bump = () => setLayoutTick((n) => n + 1);
    window.addEventListener('resize', bump, { passive: true });
    window.addEventListener('scroll', bump, { passive: true, capture: true });
    return () => {
      window.removeEventListener('resize', bump);
      window.removeEventListener('scroll', bump, true);
    };
  }, [comments.length]);

  if (comments.length === 0) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;

  return (
    <div
      data-morph-ignore="true"
      data-morph-prompt-pins="true"
      style={{ zIndex: Z_LAYERS.CANVAS_OVERLAY + 2 }}
      className="pointer-events-none fixed inset-0"
    >
      {comments.map((pin) => {
        const isEditing = pin.id === activeCommentId;
        let anchorLeft = pin.left;
        let anchorTop = pin.top;
        if (typeof document !== 'undefined' && pin.vreId) {
          const escaped =
            typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
              ? CSS.escape(pin.vreId)
              : pin.vreId.replace(/"/g, '\\"');
          const el = document.querySelector(`[data-vre-id="${escaped}"]`);
          if (el) {
            const r = el.getBoundingClientRect();
            if (r.width > 0 || r.height > 0) {
              anchorLeft = r.left - 8;
              anchorTop = r.top - 8;
            }
          }
        }
        const pinLeft = Math.max(12, Math.min(vw - 36, anchorLeft));
        const pinTop = Math.max(12, Math.min(vh - 76, anchorTop));

        const cardWidth = 264;
        const cardHeight = 148;
        const cardLeft = Math.max(12, Math.min(vw - cardWidth - 12, pinLeft + 28));
        const cardTop = Math.max(12, Math.min(vh - cardHeight - 76, pinTop - 8));

        return (
          <React.Fragment key={pin.id}>
            <button
              type="button"
              data-morph-prompt-pin={pin.pinNumber}
              aria-label={`Prompt comment #${pin.pinNumber} on ${pin.componentName}`}
              onClick={(e) => {
                e.stopPropagation();
                onSelectComment(isEditing ? null : pin.id);
              }}
              style={{ left: pinLeft, top: pinTop }}
              className={`morph-tool-btn pointer-events-auto fixed flex h-6 min-w-[24px] items-center justify-center rounded-full px-1.5 font-mono text-[11px] font-semibold tabular-nums shadow-lg ring-2 ring-white/90 ${
                isEditing
                  ? 'bg-[#8B5CF6] text-white'
                  : 'bg-[#2563EB] text-white hover:bg-[#1D4ED8]'
              }`}
            >
              #{pin.pinNumber}
            </button>

            {isEditing && (
              <div
                role="dialog"
                aria-label={`Edit prompt comment #${pin.pinNumber}`}
                data-morph-prompt-comment-editor={pin.pinNumber}
                style={{ left: cardLeft, top: cardTop, width: cardWidth }}
                className="pointer-events-auto fixed rounded-[12px] border border-[var(--morph-dock-border)] bg-surface-sc p-2.5 text-ink shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <div className="flex min-w-0 items-center gap-1.5">
                    <span className="inline-flex h-5 shrink-0 items-center rounded bg-[#2563EB] px-1.5 font-mono text-[11px] font-semibold text-white tabular-nums">
                      #{pin.pinNumber}
                    </span>
                    <span className="truncate font-mono text-[11px] font-medium text-ink-muted">
                      &lt;{pin.componentName} /&gt;
                    </span>
                  </div>
                  <button
                    type="button"
                    aria-label="Close comment editor"
                    onClick={() => onSelectComment(null)}
                    className="morph-tool-btn flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-ink-subtle hover:bg-surface-sc-high hover:text-ink"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.75} />
                  </button>
                </div>

                {pin.filePath && (
                  <div className="mb-1.5 truncate font-mono text-[11px] text-ink-subtle">
                    {pin.filePath}
                  </div>
                )}

                <textarea
                  ref={textareaRef}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === 'Escape') {
                      e.preventDefault();
                      if (!pin.text.trim() && !draft.trim()) {
                        onDeleteComment(pin.id);
                      } else {
                        onSelectComment(null);
                      }
                    } else if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                      e.preventDefault();
                      if (draft.trim()) {
                        onSaveComment(pin.id, draft.trim());
                        onSelectComment(null);
                      }
                    }
                  }}
                  rows={3}
                  placeholder="Describe the change for your AI prompt..."
                  className="w-full resize-none rounded-lg border border-[var(--morph-dock-border)] bg-surface-sc-low px-2.5 py-1.5 text-[12px] text-ink placeholder:text-ink-subtle focus:border-[#2563EB] focus:outline-none"
                />

                <div className="mt-2 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onDeleteComment(pin.id)}
                    aria-label={`Delete prompt comment #${pin.pinNumber}`}
                    className="morph-tool-btn inline-flex h-7 items-center gap-1 rounded-md px-2 text-[11px] font-medium text-ink-muted hover:bg-rose-500/15 hover:text-rose-400"
                  >
                    <Trash2 className="h-3 w-3" strokeWidth={1.75} />
                    <span>Remove</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const clean = draft.trim();
                      if (clean) {
                        onSaveComment(pin.id, clean);
                        onSelectComment(null);
                      } else {
                        onDeleteComment(pin.id);
                      }
                    }}
                    className="morph-tool-btn inline-flex h-7 items-center gap-1 rounded-md bg-[#2563EB] px-2.5 text-[11px] font-medium text-white hover:bg-[#1D4ED8]"
                  >
                    <Check className="h-3 w-3" strokeWidth={2.5} />
                    <span>Save</span>
                  </button>
                </div>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
};
