import { useCallback, useMemo } from 'react';
import { useEditHistory } from './useEditHistory';

/**
 * Cohesive Studio history wrapper built on `useEditHistory`, adding derived
 * dirty-edit counts and a clean session reset helper.
 */
export function useStudioHistory() {
  const history = useEditHistory();

  const dirtyCount = useMemo(
    () => history.edits.filter((entry) => entry.enabled).length,
    [history.edits]
  );

  const resetHistory = useCallback(() => {
    history.setEdits([]);
  }, [history]);

  return {
    ...history,
    dirtyCount,
    isDirty: dirtyCount > 0,
    resetHistory,
  };
}
