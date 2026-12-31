import type { EditSession, SourceLocation } from '../../types/editor';

export interface ClassifiableStructuralOp {
  id?: string;
  kind: 'reorder' | 'hide' | 'layout' | 'copy' | 'css-vars' | 'ghost' | 'archetype';
  vreId?: string;
  label?: string;
  sourceLocation?: SourceLocation | null;
  jsxStub?: string;
}

export interface ClassifiableGhostSlot {
  id: string;
  title: string;
  sectionLabel: string;
  targetFiles?: string[];
  jsxStub?: string;
}

export interface ClassifiedAgentItem {
  id: string;
  kind: 'edit' | 'structural-op' | 'ghost-slot' | 'responsive';
  label: string;
  reason: string;
  fileName?: string;
  lineNumber?: number;
  jsxStub?: string;
  editId?: string;
}

export interface ClassifiedSessionChanges {
  directEdits: EditSession[];
  agentItems: ClassifiedAgentItem[];
  summary: {
    directCount: number;
    agentCount: number;
  };
}

/**
 * Classifies session changes into deterministic `directEdits` (zero-AI JSX/CSS patches)
 * vs. `agentItems` (requiring an LLM / new JSX / structural refactor).
 */
export function classifySessionChanges(
  edits: readonly EditSession[],
  structuralOps: readonly ClassifiableStructuralOp[] = [],
  ghostSlots: readonly ClassifiableGhostSlot[] = []
): ClassifiedSessionChanges {
  const directEdits: EditSession[] = [];
  const agentItems: ClassifiedAgentItem[] = [];

  for (const edit of edits) {
    if (!edit.enabled) continue;
    const compName = edit.target.component_name || 'Component';
    const fileName = edit.target.source_file || undefined;
    const lineNumber = edit.target.source_line ?? undefined;
    const hasSource = Boolean(fileName);

    // Responsive breakpoint refactors always require agent review
    if (edit.viewportContext === 'mobile' || edit.viewportContext === 'tablet') {
      agentItems.push({
        id: `agent-resp-${edit.id}`,
        kind: 'responsive',
        label: `<${compName} /> (${edit.viewportContext})`,
        reason: `Responsive ${edit.viewportContext} breakpoint refactor`,
        fileName,
        lineNumber,
        editId: edit.id,
      });
      continue;
    }

    // Complex structural/layout reorder or motion specs require agent
    if (edit.layoutReorder || edit.motionSpec || (edit.structuralIntents && edit.structuralIntents.length > 0)) {
      agentItems.push({
        id: `agent-struct-${edit.id}`,
        kind: 'structural-op',
        label: `<${compName} />`,
        reason: edit.layoutReorder
          ? 'Layout reorder requires JSX restructuring'
          : edit.motionSpec
            ? 'Motion spec requires animation code'
            : 'Structural intent requires JSX change',
        fileName,
        lineNumber,
        editId: edit.id,
      });
      continue;
    }

    // Edits missing a deterministic source file target cannot be patched directly
    if (!hasSource) {
      agentItems.push({
        id: `agent-nosrc-${edit.id}`,
        kind: 'edit',
        label: `<${compName} />`,
        reason: 'Missing deterministic sourceLocation file/line',
        editId: edit.id,
      });
      continue;
    }

    // Deterministic style/token overrides or inline text updates with sourceLocation -> DIRECT
    directEdits.push(edit);
  }

  for (let i = 0; i < structuralOps.length; i++) {
    const op = structuralOps[i];
    const hasSource = Boolean(op.sourceLocation?.fileName);
    if ((op.kind === 'hide' || op.kind === 'reorder') && hasSource) {
      // Handled deterministically when a mapped sourceLocation is attached
      continue;
    }
    agentItems.push({
      id: op.id || `agent-op-${i}`,
      kind: op.kind === 'ghost' ? 'ghost-slot' : 'structural-op',
      label: op.label || `Structural ${op.kind}`,
      reason:
        op.kind === 'archetype'
          ? 'Full-page archetype morph requires structural JSX updates'
          : op.kind === 'ghost'
            ? 'New Ghost Blueprint section requires new component JSX'
            : hasSource
              ? `Structural ${op.kind} requires JSX refactor`
              : `Missing deterministic sourceLocation for ${op.kind}`,
      fileName: op.sourceLocation?.fileName,
      lineNumber: op.sourceLocation?.lineNumber,
      jsxStub: op.jsxStub,
    });
  }

  for (const slot of ghostSlots) {
    agentItems.push({
      id: `agent-ghost-${slot.id}`,
      kind: 'ghost-slot',
      label: slot.sectionLabel || slot.title,
      reason: 'New Ghost Preview Slot component',
      fileName: slot.targetFiles?.[0],
      jsxStub: slot.jsxStub,
    });
  }

  return {
    directEdits,
    agentItems,
    summary: {
      directCount: directEdits.length,
      agentCount: agentItems.length,
    },
  };
}

/**
 * Promotes any direct edit whose ID was not applied by Stage 1 (`jsxPatchBridge`)
 * into `agentItems` so Stage 2 includes it cleanly without data loss.
 */
export function promoteFailedDirectEdits(
  directEdits: readonly EditSession[],
  appliedEditIds: ReadonlySet<string> | readonly string[],
  existingAgentItems: readonly ClassifiedAgentItem[]
): { remainingAgentItems: ClassifiedAgentItem[]; promotedCount: number } {
  const appliedSet = appliedEditIds instanceof Set ? appliedEditIds : new Set(appliedEditIds);
  const promoted: ClassifiedAgentItem[] = [];

  for (const edit of directEdits) {
    if (appliedSet.has(edit.id)) continue;
    const compName = edit.target.component_name || 'Component';
    promoted.push({
      id: `promoted-${edit.id}`,
      kind: 'edit',
      label: `<${compName} />`,
      reason: 'Direct patch could not be applied deterministically — promoted to Agent',
      fileName: edit.target.source_file || undefined,
      lineNumber: edit.target.source_line ?? undefined,
      editId: edit.id,
    });
  }

  return {
    remainingAgentItems: [...existingAgentItems, ...promoted],
    promotedCount: promoted.length,
  };
}
