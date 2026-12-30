import type { EditSession } from '../types/editor';

function toShortProp(prop: string): string {
  return prop.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

/**
 * Generates a concise human-readable label for a history step so Undo/Redo
 * tooltips communicate the exact next action (e.g. "<PlanCard /> padding").
 */
export function describeEditTransition(
  before: readonly EditSession[],
  after: readonly EditSession[],
  explicitLabel?: string
): string {
  if (explicitLabel && explicitLabel.trim()) {
    return explicitLabel.trim();
  }

  if (before.length > 0 && after.length === 0) {
    return `Cleared ${before.length} edit${before.length === 1 ? '' : 's'}`;
  }

  const beforeById = new Map<string, EditSession>();
  for (const ed of before) beforeById.set(ed.id, ed);

  const afterById = new Map<string, EditSession>();
  for (const ed of after) afterById.set(ed.id, ed);

  const changedSessions: EditSession[] = [];
  for (const ed of after) {
    const prev = beforeById.get(ed.id);
    if (!prev) {
      changedSessions.push(ed);
      continue;
    }
    if (
      prev.enabled !== ed.enabled ||
      prev.updatedAt !== ed.updatedAt ||
      prev.styleDeltas.length !== ed.styleDeltas.length ||
      prev.textDelta?.after !== ed.textDelta?.after ||
      JSON.stringify(prev.overrides) !== JSON.stringify(ed.overrides)
    ) {
      changedSessions.push(ed);
    }
  }

  if (changedSessions.length === 0) {
    // Removal of a subset of edits
    const removedSessions: EditSession[] = [];
    for (const prev of before) {
      if (!afterById.has(prev.id)) removedSessions.push(prev);
    }
    if (removedSessions.length === 1) {
      return `Removed <${removedSessions[0].target.component_name} />`;
    }
    if (removedSessions.length > 1) {
      return `Removed ${removedSessions.length} edits`;
    }
    return 'edit';
  }

  if (changedSessions.length > 1) {
    return `${changedSessions.length} edits`;
  }

  const target = changedSessions[0];
  const comp = `<${target.target.component_name} />`;
  const prev = beforeById.get(target.id);

  if (prev && prev.enabled !== target.enabled) {
    return `${target.enabled ? 'Enabled' : 'Disabled'} ${comp}`;
  }

  if (target.textDelta && target.textDelta.after !== prev?.textDelta?.after) {
    return `${comp} text`;
  }

  const prevOverrides = prev?.overrides ?? {};
  const changedProp = Object.keys(target.overrides).find(
    (k) => prevOverrides[k] !== target.overrides[k]
  );
  if (changedProp) {
    return `${comp} ${toShortProp(changedProp)}`;
  }

  const lastDelta = target.styleDeltas[target.styleDeltas.length - 1];
  if (lastDelta) {
    return `${comp} ${toShortProp(lastDelta.property)}`;
  }

  return `${comp} style`;
}
