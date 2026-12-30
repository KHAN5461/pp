import { useCallback, useRef, useState } from 'react';
import type { EditSession } from '../../types/editor';
import { describeEditTransition } from '../../utils/historyLabels';

export function useEditHistory() {
  const [edits, setEditsState] = useState<EditSession[]>([]);
  const editsRef = useRef<EditSession[]>([]);
  editsRef.current = edits;

  const [undoStack, setUndoStack] = useState<EditSession[][]>([]);
  const undoRef = useRef<EditSession[][]>([]);
  undoRef.current = undoStack;

  const [undoLabels, setUndoLabels] = useState<string[]>([]);
  const undoLabelsRef = useRef<string[]>([]);
  undoLabelsRef.current = undoLabels;

  const [redoStack, setRedoStack] = useState<EditSession[][]>([]);
  const redoRef = useRef<EditSession[][]>([]);
  redoRef.current = redoStack;

  const [redoLabels, setRedoLabels] = useState<string[]>([]);
  const redoLabelsRef = useRef<string[]>([]);
  redoLabelsRef.current = redoLabels;

  const setEdits = useCallback(
    (next: EditSession[] | ((prev: EditSession[]) => EditSession[])) => {
      const resolved = typeof next === 'function' ? next(editsRef.current) : next;
      editsRef.current = resolved;
      setEditsState(resolved);
    },
    []
  );

  const commitEdits = useCallback(
    (updater: (prev: EditSession[]) => EditSession[], transient = false, label?: string) => {
      const prev = editsRef.current;
      const next = updater(prev);
      if (!transient) {
        const stepLabel = describeEditTransition(prev, next, label);
        const nextUndo = [...undoRef.current.slice(-24), prev];
        const nextUndoLabels = [...undoLabelsRef.current.slice(-24), stepLabel];
        undoRef.current = nextUndo;
        undoLabelsRef.current = nextUndoLabels;
        redoRef.current = [];
        redoLabelsRef.current = [];
        setUndoStack(nextUndo);
        setUndoLabels(nextUndoLabels);
        setRedoStack([]);
        setRedoLabels([]);
      }
      editsRef.current = next;
      setEditsState(next);
    },
    []
  );

  const pushGestureSnapshot = useCallback((label?: string) => {
    const prev = editsRef.current;
    const nextUndo = [...undoRef.current.slice(-24), prev];
    const nextUndoLabels = [...undoLabelsRef.current.slice(-24), label || 'edit'];
    undoRef.current = nextUndo;
    undoLabelsRef.current = nextUndoLabels;
    redoRef.current = [];
    redoLabelsRef.current = [];
    setUndoStack(nextUndo);
    setUndoLabels(nextUndoLabels);
    setRedoStack([]);
    setRedoLabels([]);
  }, []);

  const popUndo = useCallback((): { prev: EditSession[]; current: EditSession[]; label: string } | null => {
    if (undoRef.current.length === 0) return null;
    const prev = undoRef.current[undoRef.current.length - 1];
    const current = editsRef.current;
    const label = undoLabelsRef.current[undoLabelsRef.current.length - 1] ?? 'edit';
    const nextUndo = undoRef.current.slice(0, -1);
    const nextUndoLabels = undoLabelsRef.current.slice(0, -1);
    const nextRedo = [...redoRef.current, current];
    const nextRedoLabels = [...redoLabelsRef.current, label];
    undoRef.current = nextUndo;
    undoLabelsRef.current = nextUndoLabels;
    redoRef.current = nextRedo;
    redoLabelsRef.current = nextRedoLabels;
    editsRef.current = prev;
    setUndoStack(nextUndo);
    setUndoLabels(nextUndoLabels);
    setRedoStack(nextRedo);
    setRedoLabels(nextRedoLabels);
    setEditsState(prev);
    return { prev, current, label };
  }, []);

  const popRedo = useCallback((): { next: EditSession[]; current: EditSession[]; label: string } | null => {
    if (redoRef.current.length === 0) return null;
    const next = redoRef.current[redoRef.current.length - 1];
    const current = editsRef.current;
    const label = redoLabelsRef.current[redoLabelsRef.current.length - 1] ?? 'edit';
    const nextRedo = redoRef.current.slice(0, -1);
    const nextRedoLabels = redoLabelsRef.current.slice(0, -1);
    const nextUndo = [...undoRef.current, current];
    const nextUndoLabels = [...undoLabelsRef.current, label];
    redoRef.current = nextRedo;
    redoLabelsRef.current = nextRedoLabels;
    undoRef.current = nextUndo;
    undoLabelsRef.current = nextUndoLabels;
    editsRef.current = next;
    setRedoStack(nextRedo);
    setRedoLabels(nextRedoLabels);
    setUndoStack(nextUndo);
    setUndoLabels(nextUndoLabels);
    setEditsState(next);
    return { next, current, label };
  }, []);

  return {
    edits,
    setEdits,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    lastUndoLabel: undoLabels[undoLabels.length - 1],
    lastRedoLabel: redoLabels[redoLabels.length - 1],
    commitEdits,
    pushGestureSnapshot,
    popUndo,
    popRedo,
  };
}
