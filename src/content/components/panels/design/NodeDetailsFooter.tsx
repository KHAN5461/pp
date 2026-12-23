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
    <div className="space-y-2.5 p-3">
      {!compactMode &&
        (() => {
          const cleanProps = Object.entries(selectedNode.propsSnapshot).filter(([k]) => !k.startsWith('__'));
          if (cleanProps.length === 0) return null;
          return (
            <div className="space-y-1">
              <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
                <Braces className="h-3 w-3 text-figma-violet" />
                <span>React Props</span>
              </div>
              <div className="max-h-20 space-y-0.5 overflow-y-auto rounded-lg bg-surface-elevated p-2 font-mono text-[9px]">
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
        <div className="space-y-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
              <Code2 className="h-3 w-3 text-figma-blue" />
              <span>Tailwind</span>
            </div>
            <button
              type="button"
              onClick={onCopyTailwind}
              className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[9px] font-medium text-figma-blue hover:bg-figma-blue/15"
            >
              <Copy className="h-2.5 w-2.5" />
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
                className="rounded bg-figma-blue/15 px-1.5 py-0.5 font-mono text-[9px] font-medium text-figma-blue hover:bg-figma-blue/25"
              >
                {d.tailwindSuggestion}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-[10px] font-semibold text-ink-muted">
            <MessageSquare className="h-3 w-3 text-ink-subtle" />
            <span>Intent Note</span>
          </div>
          <button
            type="button"
            onClick={onVoiceNote}
            title="Voice-to-Intent (SpeechRecognition)"
            className={`rounded p-1 transition ${
              isListening ? 'animate-pulse bg-figma-red text-white' : 'text-ink-subtle hover:text-figma-blue'
            }`}
          >
            <Mic className="h-3 w-3" />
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
              className="rounded bg-surface-input px-1.5 py-0.5 text-[9px] font-medium text-ink-muted transition hover:bg-figma-blue hover:text-white"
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
          className="w-full resize-none rounded-md bg-surface-input px-2 py-1.5 text-[11px] text-ink placeholder-ink-subtle outline-none focus:ring-1 focus:ring-figma-blue"
        />
      </div>

      <div className="space-y-1.5 border-t border-surface-border pt-2.5">
        <div className="text-[10px] font-semibold text-ink-muted">
          Comments ({activeEdit?.comments?.length ?? 0})
        </div>
        {activeEdit?.comments && activeEdit.comments.length > 0 && (
          <div className="max-h-24 space-y-1 overflow-y-auto">
            {activeEdit.comments.map((c) => (
              <div
                key={c.id}
                className="flex items-start justify-between gap-1.5 rounded bg-surface-elevated px-2 py-1 text-[10px] text-ink-muted"
              >
                <span className="break-words">{c.text}</span>
                <button
                  type="button"
                  onClick={() => onRemoveComment(c.id)}
                  className="shrink-0 text-ink-subtle hover:text-figma-red"
                >
                  <Trash2 className="h-2.5 w-2.5" />
                </button>
              </div>
            ))}
          </div>
        )}
        <div className="flex items-center gap-1">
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
            className="flex-1 rounded-md bg-surface-input px-2 py-1 text-[10px] text-ink placeholder-ink-subtle outline-none focus:ring-1 focus:ring-figma-blue"
          />
          <button
            type="button"
            onClick={() => {
              if (!commentDraft.trim()) return;
              onAddComment(commentDraft.trim());
              setCommentDraft('');
            }}
            className="rounded-md bg-figma-blue p-1 text-white hover:bg-figma-blueHover"
          >
            <Send className="h-3 w-3" />
          </button>
        </div>
      </div>
    </div>
  );
};
