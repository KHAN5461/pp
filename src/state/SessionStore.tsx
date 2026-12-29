import React, { createContext, useCallback, useContext, useMemo, useReducer } from 'react';
import type { AcceptedCodePlan, EditSession } from '../types/editor';

export type HmrVerifyStatus = 'staged' | 'sent' | 'verified';

export interface SessionState {
  edits: EditSession[];
  undoStack: EditSession[][];
  redoStack: EditSession[][];
  acceptedCodePlans: AcceptedCodePlan[];
  /** Optional standalone comment pin IDs not yet attached to an EditSession. */
  commentPinIds: string[];
  hmrStatuses: Record<string, HmrVerifyStatus>;
}

export type SessionAction =
  | { type: 'SET_EDITS'; edits: EditSession[] }
  | { type: 'COMMIT_EDITS'; edits: EditSession[]; transient?: boolean }
  | { type: 'PUSH_SNAPSHOT' }
  | { type: 'UNDO' }
  | { type: 'REDO' }
  | { type: 'ACCEPT_CODE_PLAN'; plan: AcceptedCodePlan }
  | { type: 'REMOVE_CODE_PLAN'; id: string }
  | { type: 'SET_COMMENT_PINS'; ids: string[] }
  | { type: 'SET_HMR_STATUS'; id: string; status: HmrVerifyStatus }
  | { type: 'MARK_ALL_HMR_STATUS'; ids: string[]; status: HmrVerifyStatus }
  | { type: 'RESET_SESSION' };

export const MAX_UNDO_HISTORY = 25;

export const INITIAL_SESSION_STATE: SessionState = {
  edits: [],
  undoStack: [],
  redoStack: [],
  acceptedCodePlans: [],
  commentPinIds: [],
  hmrStatuses: {},
};

export function selectExportQueueCount(state: Pick<SessionState, 'edits' | 'acceptedCodePlans' | 'commentPinIds'>): number {
  const editCount = state.edits.filter((e) => e.enabled).length;
  const editComments = state.edits.reduce((acc, ed) => acc + (ed.comments?.length ?? 0), 0);
  return editCount + editComments + state.commentPinIds.length + state.acceptedCodePlans.length;
}

export function sessionReducer(state: SessionState, action: SessionAction): SessionState {
  switch (action.type) {
    case 'SET_EDITS':
      return { ...state, edits: action.edits };
    case 'COMMIT_EDITS':
      if (action.transient) {
        return { ...state, edits: action.edits };
      }
      return {
        ...state,
        edits: action.edits,
        undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), state.edits],
        redoStack: [],
      };
    case 'PUSH_SNAPSHOT':
      return {
        ...state,
        undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), state.edits],
        redoStack: [],
      };
    case 'UNDO': {
      if (state.undoStack.length === 0) return state;
      const prev = state.undoStack[state.undoStack.length - 1];
      return {
        ...state,
        edits: prev,
        undoStack: state.undoStack.slice(0, -1),
        redoStack: [...state.redoStack, state.edits],
      };
    }
    case 'REDO': {
      if (state.redoStack.length === 0) return state;
      const next = state.redoStack[state.redoStack.length - 1];
      return {
        ...state,
        edits: next,
        redoStack: state.redoStack.slice(0, -1),
        undoStack: [...state.undoStack, state.edits],
      };
    }
    case 'ACCEPT_CODE_PLAN': {
      if (state.acceptedCodePlans.some((p) => p.id === action.plan.id)) {
        return state;
      }
      return {
        ...state,
        acceptedCodePlans: [...state.acceptedCodePlans, action.plan],
        hmrStatuses: {
          ...state.hmrStatuses,
          [action.plan.id]: state.hmrStatuses[action.plan.id] ?? 'staged',
        },
      };
    }
    case 'REMOVE_CODE_PLAN': {
      const nextStatuses = { ...state.hmrStatuses };
      delete nextStatuses[action.id];
      return {
        ...state,
        acceptedCodePlans: state.acceptedCodePlans.filter((p) => p.id !== action.id),
        hmrStatuses: nextStatuses,
      };
    }
    case 'SET_COMMENT_PINS':
      return { ...state, commentPinIds: action.ids };
    case 'SET_HMR_STATUS':
      return {
        ...state,
        hmrStatuses: { ...state.hmrStatuses, [action.id]: action.status },
      };
    case 'MARK_ALL_HMR_STATUS': {
      if (action.ids.length === 0) return state;
      const next = { ...state.hmrStatuses };
      for (const id of action.ids) {
        next[id] = action.status;
      }
      return { ...state, hmrStatuses: next };
    }
    case 'RESET_SESSION':
      return INITIAL_SESSION_STATE;
    default:
      return state;
  }
}

export interface SessionContextValue {
  state: SessionState;
  dispatch: React.Dispatch<SessionAction>;
  exportQueueCount: number;
  setEdits: (edits: EditSession[]) => void;
  commitEdits: (edits: EditSession[], transient?: boolean) => void;
  acceptCodePlan: (plan: AcceptedCodePlan) => void;
  removeCodePlan: (id: string) => void;
  setHmrStatus: (id: string, status: HmrVerifyStatus) => void;
  markAllHmrStatus: (ids: string[], status: HmrVerifyStatus) => void;
}

const SessionContext = createContext<SessionContextValue | null>(null);

export const SessionProvider: React.FC<{
  children: React.ReactNode;
  initialState?: Partial<SessionState>;
}> = ({ children, initialState }) => {
  const [state, dispatch] = useReducer(
    sessionReducer,
    initialState ? { ...INITIAL_SESSION_STATE, ...initialState } : INITIAL_SESSION_STATE
  );

  const exportQueueCount = useMemo(() => selectExportQueueCount(state), [state]);

  const setEdits = useCallback((edits: EditSession[]) => dispatch({ type: 'SET_EDITS', edits }), []);
  const commitEdits = useCallback(
    (edits: EditSession[], transient?: boolean) =>
      dispatch({ type: 'COMMIT_EDITS', edits, transient }),
    []
  );
  const acceptCodePlan = useCallback(
    (plan: AcceptedCodePlan) => dispatch({ type: 'ACCEPT_CODE_PLAN', plan }),
    []
  );
  const removeCodePlan = useCallback(
    (id: string) => dispatch({ type: 'REMOVE_CODE_PLAN', id }),
    []
  );
  const setHmrStatus = useCallback(
    (id: string, status: HmrVerifyStatus) => dispatch({ type: 'SET_HMR_STATUS', id, status }),
    []
  );
  const markAllHmrStatus = useCallback(
    (ids: string[], status: HmrVerifyStatus) => dispatch({ type: 'MARK_ALL_HMR_STATUS', ids, status }),
    []
  );

  const value = useMemo<SessionContextValue>(
    () => ({
      state,
      dispatch,
      exportQueueCount,
      setEdits,
      commitEdits,
      acceptCodePlan,
      removeCodePlan,
      setHmrStatus,
      markAllHmrStatus,
    }),
    [state, exportQueueCount, setEdits, commitEdits, acceptCodePlan, removeCodePlan, setHmrStatus, markAllHmrStatus]
  );

  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
};

export function useSession(): SessionContextValue {
  const ctx = useContext(SessionContext);
  if (!ctx) {
    throw new Error('useSession must be used inside a SessionProvider');
  }
  return ctx;
}
