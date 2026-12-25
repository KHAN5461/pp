import { useCallback, useRef, useState } from 'react';
import type { EditSession } from '../../types/editor';

export function useEditHistory() {
  const [edits, setEditsState] = useState<EditSession[]>([]);
  const editsRef = useRef<EditSession[]>([]);
  editsRef.current = edits;

  const [undoStack, setUndoStack] = useState<EditSession[][]>([]);
  const undoRef = useRef<EditSession[][]>([]);
  undoRef.current = undoStack;

  const [redoStack, setRedoStack] = useState<EditSession[][]>([]);
  const redoRef = useRef<EditSession[][]>([]);
  redoRef.current = redoStack;

  const setEdits = useCallback(
    (next: EditSession[] | ((prev: EditSession[]) => EditSession[])) => {
      const resolved = typeof next === 'function' ? next(editsRef.current) : next;
      editsRef.current = resolved;
      setEditsState(resolved);
    },
    []
  );

  const commitEdits = useCallback(
    (updater: (prev: EditSession[]) => EditSession[], transient = false) => {
      const prev = editsRef.current;
      const next = updater(prev);
      if (!transient) {
        const nextUndo = [...undoRef.current.slice(-24), prev];
        undoRef.current = nextUndo;
        redoRef.current = [];
        setUndoStack(nextUndo);
        setRedoStack([]);
      }
      editsRef.current = next;
      setEditsState(next);
    },
    []
  );

  const pushGestureSnapshot = useCallback(() => {
    const prev = editsRef.current;
    const nextUndo = [...undoRef.current.slice(-24), prev];
    undoRef.current = nextUndo;
    redoRef.current = [];
    setUndoStack(nextUndo);
    setRedoStack([]);
  }, []);

  const popUndo = useCallback((): { prev: EditSession[]; current: EditSession[] } | null => {
    if (undoRef.current.length === 0) return null;
    const prev = undoRef.current[undoRef.current.length - 1];
    const current = editsRef.current;
    const nextUndo = undoRef.current.slice(0, -1);
    const nextRedo = [...redoRef.current, current];
    undoRef.current = nextUndo;
    redoRef.current = nextRedo;
    editsRef.current = prev;
    setUndoStack(nextUndo);
    setRedoStack(nextRedo);
    setEditsState(prev);
    return { prev, current };
  }, []);

  const popRedo = useCallback((): { next: EditSession[]; current: EditSession[] } | null => {
    if (redoRef.current.length === 0) return null;
    const next = redoRef.current[redoRef.current.length - 1];
    const current = editsRef.current;
    const nextRedo = redoRef.current.slice(0, -1);
    const nextUndo = [...undoRef.current, current];
    redoRef.current = nextRedo;
    undoRef.current = nextUndo;
    editsRef.current = next;
    setRedoStack(nextRedo);
    setUndoStack(nextUndo);
    setEditsState(next);
    return { next, current };
  }, []);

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
