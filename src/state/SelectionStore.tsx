import React, { createContext, useCallback, useContext, useMemo, useReducer } from 'react';
import type { FiberNodeInfo, PseudoStateMode } from '../types/editor';

export type SelectionTool = 'select' | 'move' | 'comment';

export interface SelectionState {
  activeTool: SelectionTool;
  hoveredNode: FiberNodeInfo | null;
  selectedNode: FiberNodeInfo | null;
  multiSelectIds: string[];
  activePseudoState: PseudoStateMode;
}

export type SelectionAction =
  | { type: 'SET_TOOL'; tool: SelectionTool }
  | { type: 'SET_HOVERED'; node: FiberNodeInfo | null }
  | { type: 'SET_SELECTED'; node: FiberNodeInfo | null }
  | { type: 'TOGGLE_MULTI_SELECT'; vreId: string }
  | { type: 'CLEAR_MULTI_SELECT' }
  | { type: 'SET_PSEUDO_STATE'; mode: PseudoStateMode }
  | { type: 'RESET_SELECTION' };

export const INITIAL_SELECTION_STATE: SelectionState = {
  activeTool: 'select',
  hoveredNode: null,
  selectedNode: null,
  multiSelectIds: [],
  activePseudoState: 'default',
};

export function selectionReducer(state: SelectionState, action: SelectionAction): SelectionState {
  switch (action.type) {
    case 'SET_TOOL':
      return { ...state, activeTool: action.tool };
    case 'SET_HOVERED':
      return { ...state, hoveredNode: action.node };
    case 'SET_SELECTED':
      return {
        ...state,
        selectedNode: action.node,
        activePseudoState: action.node?.vreId === state.selectedNode?.vreId ? state.activePseudoState : 'default',
      };
    case 'TOGGLE_MULTI_SELECT': {
      const exists = state.multiSelectIds.includes(action.vreId);
      return {
        ...state,
        multiSelectIds: exists
          ? state.multiSelectIds.filter((id) => id !== action.vreId)
          : [...state.multiSelectIds, action.vreId],
      };
    }
    case 'CLEAR_MULTI_SELECT':
      return state.multiSelectIds.length === 0 ? state : { ...state, multiSelectIds: [] };
    case 'SET_PSEUDO_STATE':
      return { ...state, activePseudoState: action.mode };
    case 'RESET_SELECTION':
      return INITIAL_SELECTION_STATE;
    default:
      return state;
  }
}

export interface SelectionContextValue {
  state: SelectionState;
  dispatch: React.Dispatch<SelectionAction>;
  setTool: (tool: SelectionTool) => void;
  setHoveredNode: (node: FiberNodeInfo | null) => void;
  setSelectedNode: (node: FiberNodeInfo | null) => void;
  toggleMultiSelect: (vreId: string) => void;
  clearMultiSelect: () => void;
  setPseudoState: (mode: PseudoStateMode) => void;
}

const SelectionContext = createContext<SelectionContextValue | null>(null);

export const SelectionProvider: React.FC<{
  children: React.ReactNode;
  initialState?: Partial<SelectionState>;
}> = ({ children, initialState }) => {
  const [state, dispatch] = useReducer(
    selectionReducer,
    initialState ? { ...INITIAL_SELECTION_STATE, ...initialState } : INITIAL_SELECTION_STATE
  );

  const setTool = useCallback((tool: SelectionTool) => dispatch({ type: 'SET_TOOL', tool }), []);
  const setHoveredNode = useCallback((node: FiberNodeInfo | null) => dispatch({ type: 'SET_HOVERED', node }), []);
  const setSelectedNode = useCallback((node: FiberNodeInfo | null) => dispatch({ type: 'SET_SELECTED', node }), []);
  const toggleMultiSelect = useCallback((vreId: string) => dispatch({ type: 'TOGGLE_MULTI_SELECT', vreId }), []);
  const clearMultiSelect = useCallback(() => dispatch({ type: 'CLEAR_MULTI_SELECT' }), []);
  const setPseudoState = useCallback((mode: PseudoStateMode) => dispatch({ type: 'SET_PSEUDO_STATE', mode }), []);

  const value = useMemo<SelectionContextValue>(
    () => ({
      state,
      dispatch,
      setTool,
      setHoveredNode,
      setSelectedNode,
      toggleMultiSelect,
      clearMultiSelect,
      setPseudoState,
    }),
    [state, setTool, setHoveredNode, setSelectedNode, toggleMultiSelect, clearMultiSelect, setPseudoState]
  );

  return <SelectionContext.Provider value={value}>{children}</SelectionContext.Provider>;
};

export function useSelection(): SelectionContextValue {
  const ctx = useContext(SelectionContext);
  if (!ctx) {
    throw new Error('useSelection must be used inside a SelectionProvider');
  }
  return ctx;
}
