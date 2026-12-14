import { useCallback, useState } from 'react';
import type { EditSession } from '../../types/editor';

export function useEditHistory() {
  const [edits, setEdits] = useState<EditSession[]>([]);
  const [undoStack, setUndoStack] = useState<EditSession[][]>([]);
  const [redoStack, setRedoStack] = useState<EditSession[][]>([]);

  const commitEdits = useCallback((updater: (prev: EditSession[]) => EditSession[], transient = false) => {
    setEdits((prev) => {
      const next = updater(prev);
      if (!transient) {
        setUndoStack((u) => [...u.slice(-24), prev]);
        setRedoStack([]);
      }
      return next;
    });
  }, []);

  const pushGestureSnapshot = useCallback(() => {
    setEdits((prev) => {
      setUndoStack((u) => [...u.slice(-24), prev]);
      setRedoStack([]);
      return prev;
    });
  }, []);

  const popUndo = useCallback((): { prev: EditSession[]; current: EditSession[] } | null => {
    if (undoStack.length === 0) return null;
    const prev = undoStack[undoStack.length - 1];
    const current = edits;
    setUndoStack((u) => u.slice(0, -1));
    setRedoStack((r) => [...r, current]);
    setEdits(prev);
    return { prev, current };
  }, [undoStack, edits]);

  const popRedo = useCallback((): { next: EditSession[]; current: EditSession[] } | null => {
    if (redoStack.length === 0) return null;
    const next = redoStack[redoStack.length - 1];
    const current = edits;
    setRedoStack((r) => r.slice(0, -1));
    setUndoStack((u) => [...u, current]);
    setEdits(next);
    return { next, current };
  }, [redoStack, edits]);

  return {
    edits,
    setEdits,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    commitEdits,
    pushGestureSnapshot,
    popUndo,
    popRedo,
  };
}
