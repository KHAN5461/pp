import React, { useState } from 'react';
import { AlertCircle, Check, Copy, Eraser, MessageSquarePlus, PenTool, Send } from 'lucide-react';
import { MorphEmptyState } from '../ui/MorphEmptyState';
import type { CommentCategory, EditSession, FiberNodeInfo, RuntimeErrorEntry } from '../../../types/editor';

interface AnnotatePanelProps {
  selectedNode: FiberNodeInfo | null;
  edits: EditSession[];
  sketchMode: boolean;
  runtimeErrors: RuntimeErrorEntry[];
  onToggleSketchMode: () => void;
  onClearSketches: () => void;
  onAddComment: (text: string, category: CommentCategory) => void;
  onRemoveComment: (vreId: string, commentId: string) => void;
  onSelectEdit: (vreId: string) => void;
  onCopyMarkdownBundle: () => void;
}

const CATEGORIES: CommentCategory[] = ['Layout', 'Polish', 'Bug', 'Copy'];

export const AnnotatePanel: React.FC<AnnotatePanelProps> = ({
  selectedNode,
  edits,
  sketchMode,
  runtimeErrors,
  onToggleSketchMode,
  onClearSketches,
  onAddComment,
  onRemoveComment,
  onSelectEdit,
  onCopyMarkdownBundle,
}) => {
  const [category, setCategory] = useState<CommentCategory>('Polish');
  const [draft, setDraft] = useState('');
  const [copiedMd, setCopiedMd] = useState(false);

  const allPins = edits.flatMap((ed) =>
    (ed.comments ?? []).map((c) => ({
      edit: ed,
      comment: c,
    }))
  );

  return (
    <div className="divide-y divide-surface-border">
      {/* Sketch & Bundle Controls */}
      <div className="space-y-2 p-3">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-ink">
            Annotate &amp; Sketch
          </span>
          {runtimeErrors.length > 0 && (
            <span className="flex items-center gap-1 rounded bg-figma-red/15 px-1.5 py-0.5 text-[9px] font-semibold text-figma-red tabular-nums">
              <AlertCircle className="h-2.5 w-2.5" />
              {runtimeErrors.length} error(s)
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleSketchMode}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1.5 text-[10px] font-semibold transition ${
              sketchMode ? 'bg-amber-500 text-white' : 'bg-surface-input text-ink-muted hover:text-ink'
            }`}
          >
            <PenTool className="h-3 w-3" />
            <span>{sketchMode ? 'Drawing (D)' : 'Sketch (D)'}</span>
          </button>
          <button
            type="button"
            onClick={onClearSketches}
            aria-label="Clear sketches on selected element"
            title="Clear sketches on selected element"
            className="rounded-md bg-surface-input p-1.5 text-ink-muted hover:text-ink"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              onCopyMarkdownBundle();
              setCopiedMd(true);
              window.setTimeout(() => setCopiedMd(false), 1500);
            }}
            title="Copy Markdown PR / Linear Issue Bundle"
            className="flex items-center gap-1 rounded-md bg-surface-input px-2 py-1.5 text-[10px] font-medium text-ink-muted hover:text-ink"
          >
            {copiedMd ? <Check className="h-3 w-3 text-figma-green" /> : <Copy className="h-3 w-3" />}
            <span>PR Bundle</span>
          </button>
        </div>
      </div>

      {/* Add Comment to Selected Element */}
      <div className="space-y-2 p-3">
        <div className="flex items-center justify-between text-[10px] font-semibold text-ink-muted">
          <span className="flex items-center gap-1">
            <MessageSquarePlus className="h-3 w-3" />
            {selectedNode ? `Pin on <${selectedNode.componentName} />` : 'Select an element to pin'}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-0.5 rounded-lg bg-surface-input p-0.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`whitespace-nowrap rounded-md py-1 text-[10px] font-medium transition ${
                category === cat
                  ? 'bg-surface-hover text-ink ring-1 ring-surface-border'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <input
            type="text"
            disabled={!selectedNode}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && draft.trim() && selectedNode) {
                onAddComment(draft.trim(), category);
                setDraft('');
              }
            }}
            placeholder={selectedNode ? `Add ${category} note...` : 'Click element on canvas first...'}
            className="min-w-0 flex-1 rounded-md bg-surface-input px-2 py-1 text-[11px] text-ink outline-none focus:ring-1 focus:ring-amber-500 disabled:opacity-50"
          />
          <button
            type="button"
            disabled={!selectedNode || !draft.trim()}
            onClick={() => {
              if (!draft.trim() || !selectedNode) return;
              onAddComment(draft.trim(), category);
              setDraft('');
            }}
            aria-label="Add pin comment"
            className="rounded-md bg-figma-blue p-1.5 text-white hover:bg-figma-blueHover disabled:opacity-40"
          >
            <Send className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* All Spatial Pins */}
      <div className="space-y-1.5 p-3">
        <div className="text-[11px] font-semibold text-ink tabular-nums">
          Pins ({allPins.length})
        </div>
        {allPins.length === 0 ? (
          <MorphEmptyState
            compact
            icon={MessageSquarePlus}
            title="No pins dropped yet"
            description="Select any element above or press C to pin review notes directly on the canvas."
          />
        ) : (
          <div className="space-y-1.5">
            {allPins.map(({ edit, comment }, idx) => (
              <div
                key={comment.id}
                className="flex items-start justify-between gap-2 rounded-lg border border-surface-border bg-surface-elevated p-2"
              >
                <button
                  type="button"
                  onClick={() => onSelectEdit(edit.vreId)}
                  className="min-w-0 flex-1 text-left"
                >
                  <div className="flex items-center gap-1.5 text-[10px]">
                    <span className="flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-amber-500 text-[9px] font-bold text-white">
                      {comment.pinNumber ?? idx + 1}
                    </span>
                    <span className="truncate font-mono font-semibold text-figma-violet">
                      {edit.target.component_name}
                    </span>
                    {comment.category && (
                      <span className="rounded bg-surface-input px-1 py-0.2 text-[8px] text-ink-muted">
                        {comment.category}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-[10px] text-ink">{comment.text}</p>
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveComment(edit.vreId, comment.id)}
                  aria-label="Remove pin comment"
                  className="text-[11px] text-ink-subtle hover:text-figma-red"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
