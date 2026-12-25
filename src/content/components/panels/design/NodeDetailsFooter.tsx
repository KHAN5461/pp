import React, { useState } from 'react';
import { Braces, Code2, Copy, MessageSquare, Mic, Send, Trash2 } from 'lucide-react';
import type { EditSession, FiberNodeInfo } from '../../../../types/editor';

interface NodeDetailsFooterProps {
  selectedNode: FiberNodeInfo;
  activeEdit: EditSession | null;
  compactMode: boolean;
  isListening: boolean;
  onVoiceNote: () => void;
  onCopyTailwind: () => void;
  onNoteChange: (note: string) => void;
  onAddComment: (text: string) => void;
  onRemoveComment: (commentId: string) => void;
}

export const NodeDetailsFooter: React.FC<NodeDetailsFooterProps> = ({
  selectedNode,
  activeEdit,
  compactMode,
  isListening,
  onVoiceNote,
  onCopyTailwind,
  onNoteChange,
  onAddComment,
  onRemoveComment,
}) => {
  const [commentDraft, setCommentDraft] = useState('');

  return (
    <section className="morph-card-tonal space-y-3 p-3">
      {!compactMode &&
        (() => {
          const cleanProps = Object.entries(selectedNode.propsSnapshot).filter(([k]) => !k.startsWith('__'));
          if (cleanProps.length === 0) return null;
          return (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
                <Braces className="h-3.5 w-3.5 text-figma-violet" strokeWidth={1.75} />
                <span>React Props</span>
              </div>
              <div className="max-h-20 space-y-0.5 overflow-y-auto rounded-[12px] bg-surface-sc-high p-2 font-mono text-[11px]">
                {cleanProps.map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-2 truncate">
                    <span className="text-figma-violet">{k}</span>
                    <span className="truncate text-ink-muted">{JSON.stringify(v)}</span>
                  </div>
                ))}
              </div>
            </div>
          );
        })()}

      {activeEdit && activeEdit.styleDeltas.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
              <Code2 className="h-3.5 w-3.5 text-primary" strokeWidth={1.75} />
              <span>Tailwind</span>
            </div>
            <button
              type="button"
              onClick={onCopyTailwind}
              className="morph-press inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium text-primary hover:bg-surface-sc-high"
            >
              <Copy className="h-3.5 w-3.5" strokeWidth={1.75} />
              Copy All
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {activeEdit.styleDeltas.map((d) => (
              <button
                key={d.property}
                type="button"
                onClick={onCopyTailwind}
                title="Click to copy Tailwind classes"
                className="morph-press morph-pill-active rounded-full px-2 py-0.5 font-mono text-[11px] font-medium"
              >
                {d.tailwindSuggestion}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-ink-muted">
            <MessageSquare className="h-3.5 w-3.5 text-ink-subtle" strokeWidth={1.75} />
            <span>Intent Note</span>
          </div>
          <button
            type="button"
            onClick={onVoiceNote}
            title="Voice-to-Intent (SpeechRecognition)"
            className={`morph-press flex h-6 w-6 items-center justify-center rounded-full ${
              isListening
                ? 'animate-pulse bg-figma-red text-white'
                : 'text-ink-subtle hover:bg-surface-sc-high hover:text-primary'
            }`}
          >
            <Mic className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
        <div className="flex flex-wrap gap-1">
          {[
            { label: 'Responsive', note: 'Make responsive on mobile' },
            { label: 'Center', note: 'Center horizontally and vertically' },
            { label: 'Hover Lift', note: 'Add smooth hover elevation' },
            { label: 'Contrast', note: 'Improve text contrast & readability' },
            { label: 'Glass', note: 'Apply subtle glassmorphism' },
          ].map((chip) => (
            <button
              key={chip.label}
              type="button"
              onClick={() => {
                const cur = activeEdit?.userIntentNote?.trim() ?? '';
                const next = cur ? `${cur}; ${chip.note}` : chip.note;
                onNoteChange(next);
              }}
              className="morph-press rounded-full bg-surface-sc-high px-2.5 py-0.5 text-[11px] font-medium text-ink-muted hover:bg-surface-sc-highest hover:text-ink"
            >
              + {chip.label}
            </button>
          ))}
        </div>
        <textarea
          rows={2}
          placeholder="Describe behavior or responsive intent..."
          value={activeEdit?.userIntentNote ?? ''}
          onChange={(e) => onNoteChange(e.target.value)}
          className="morph-field-tonal w-full resize-none px-2.5 py-2 text-[11px] text-ink placeholder-ink-subtle outline-none"
        />
      </div>

      <div className="space-y-1.5 pt-1">
        <div className="text-[11px] font-semibold text-ink-muted">
          Comments ({activeEdit?.comments?.length ?? 0})
        </div>
        {activeEdit?.comments && activeEdit.comments.length > 0 && (
          <div className="max-h-24 space-y-1 overflow-y-auto">
            {activeEdit.comments.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-1.5 rounded-[12px] bg-surface-sc-high px-2.5 py-1.5 text-[11px] text-ink-muted"
              >
                <span className="break-words">{c.text}</span>
                <button
                  type="button"
                  onClick={() => onRemoveComment(c.id)}
                  className="morph-press shrink-0 text-ink-subtle hover:text-figma-red"
                >
                  <Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1.5">
          <input
            type="text"
            placeholder="Add comment for agent..."
            value={commentDraft}
            onChange={(e) => setCommentDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && commentDraft.trim()) {
                onAddComment(commentDraft.trim());
                setCommentDraft('');
              }
            }}
            className="morph-field-tonal h-8 flex-1 px-2.5 text-[11px] text-ink placeholder-ink-subtle outline-none"
          />
          <button
            type="button"
            aria-label="Send comment"
            onClick={() => {
              if (!commentDraft.trim()) return;
              onAddComment(commentDraft.trim());
              setCommentDraft('');
            }}
            className="morph-press morph-pill-active flex h-8 w-8 shrink-0 items-center justify-center rounded-full"
          >
            <Send className="h-3.5 w-3.5" strokeWidth={1.75} />
          </button>
        </div>
      </div>
    </section>
  );
};
