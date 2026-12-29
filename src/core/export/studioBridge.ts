import type {
  EditSession,
  FiberNodeInfo,
  OverflowCulprit,
  PseudoStateMode,
  StyleDelta,
  ZIndexBadge,
} from '../../types/editor';
import {
  computeStyleDeltas,
  extractComputedTailwind,
  mapCssToTailwind,
  prefixTailwindForPseudoState,
} from '../tokens/tailwindMapper';
import { inferSemanticComponentName } from '../dom/domScanner';

export interface LiveOverrideRule {
  vreId: string;
  styles: Record<string, string>;
  pseudoState?: PseudoStateMode;
  pinned?: boolean;
}

/**
 * Formats live override rules into CSS blocks with pseudo-state support.
 * When `rule.pinned` is true for `'hover'` or `'focus'`, the styles are also
 * applied directly to `[data-vre-id="..."]` so the user can inspect and tweak
 * interactive states live without keeping the cursor on the element.
 */
export function formatOverrideRulesCss(rules: LiveOverrideRule[]): string {
  const cssBlocks: string[] = [];
  for (const rule of rules) {
    const entries = Object.entries(rule.styles).filter(([, v]) => v !== '');
    if (entries.length === 0) continue;
    const decls = entries
      .map(([prop, val]) => {
        const kebab = prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`);
        return `  ${kebab}: ${val} !important;`;
      })
      .join('\n');

    const baseSelector = `[data-vre-id="${rule.vreId}"]`;
    const state = rule.pseudoState ?? 'default';

    if (state === 'hover') {
      const sel = rule.pinned ? `${baseSelector}:hover,\n${baseSelector}` : `${baseSelector}:hover`;
      cssBlocks.push(`${sel} {\n${decls}\n}`);
    } else if (state === 'focus') {
      const sel = rule.pinned
        ? `${baseSelector}:focus,\n${baseSelector}:focus-visible,\n${baseSelector}`
        : `${baseSelector}:focus,\n${baseSelector}:focus-visible`;
      cssBlocks.push(`${sel} {\n${decls}\n}`);
    } else {
      cssBlocks.push(`${baseSelector} {\n${decls}\n}`);
    }
  }
  return cssBlocks.join('\n');
}

/**
 * Converts Visual Lens live override rules into structured EditSession records
 * so edits created in Lens carry seamlessly into the full Editor Studio & ExportModal.
 */
export function convertOverridesToEditSessions(
  rules: LiveOverrideRule[],
  resolveNode: (vreId: string) => FiberNodeInfo | null,
  existingSessions: EditSession[] = [],
  viewportContext: 'full' | 'tablet' | 'mobile' = 'full',
  snapToScale = true
): EditSession[] {
  const byVreId = new Map<string, EditSession>();
  for (const s of existingSessions) {
    byVreId.set(s.vreId, s);
  }

  for (const rule of rules) {
    const cleanEntries = Object.entries(rule.styles).filter(([, v]) => v !== '');
    if (cleanEntries.length === 0) continue;

    const existing = byVreId.get(rule.vreId);
    if (existing) {
      if (rule.pseudoState && rule.pseudoState !== 'default') continue;
      const mergedOverrides = { ...existing.overrides, ...Object.fromEntries(cleanEntries) };
      const pseudoDeltas = existing.styleDeltas.filter(
        (d) => d.pseudoState && d.pseudoState !== 'default'
      );
      const styleDeltas = [
        ...computeStyleDeltas(existing.baselineBox, mergedOverrides, snapToScale),
        ...pseudoDeltas,
      ];
      byVreId.set(rule.vreId, {
        ...existing,
        enabled: true,
        overrides: mergedOverrides,
        styleDeltas,
        viewportContext: existing.viewportContext ?? viewportContext,
        updatedAt: Date.now(),
      });
      continue;
    }

    const node = resolveNode(rule.vreId);
    if (!node) continue;

    const overrides = Object.fromEntries(cleanEntries);
    const styleDeltas: StyleDelta[] = computeStyleDeltas(node.computedBox, overrides, snapToScale);
    byVreId.set(rule.vreId, {
      id: `session_${rule.vreId}_${Date.now()}`,
      vreId: rule.vreId,
      enabled: true,
      viewportContext,
      applyScope: 'single',
      target: {
        component_name: node.componentName,
        source_file: node.sourceLocation?.fileName ?? null,
        source_line: node.sourceLocation?.lineNumber ?? null,
        fallback_selector: node.fallbackSelector,
        props_context: node.propsSnapshot,
      },
      userIntentNote: '',
      comments: [],
      styleDeltas,
      layoutReorder: null,
      motionSpec: null,
      overrides,
      baselineBox: node.computedBox,
      updatedAt: Date.now(),
    });
  }

  return Array.from(byVreId.values());
}

/**
 * Reconciles Studio EditSessions against the authoritative shared LiveOverrideRule[]
 * after external Lens mutations, unified Undo/Redo, or Restore.
 * Preserves non-style metadata (comments, textDelta, motionSpec, notes, structuralIntents)
 * while removing stale style overrides that are no longer in `rules`.
 */
export function reconcileSessionsWithOverrides(
  existingSessions: EditSession[],
  rules: LiveOverrideRule[],
  resolveNode: (vreId: string) => FiberNodeInfo | null,
  viewportContext: 'full' | 'tablet' | 'mobile' = 'full',
  snapToScale = true
): EditSession[] {
  const nextByVreId = new Map<string, Record<string, string>>();
  for (const rule of rules) {
    if (rule.pseudoState && rule.pseudoState !== 'default') continue;
    const cleanEntries = Object.entries(rule.styles).filter(([, v]) => v !== '');
    if (cleanEntries.length > 0) {
      nextByVreId.set(rule.vreId, Object.fromEntries(cleanEntries));
    }
  }

  const reconciled: EditSession[] = [];

  for (const session of existingSessions) {
    const pseudoDeltas = session.styleDeltas.filter(
      (d) => d.pseudoState && d.pseudoState !== 'default'
    );
    const nextStyles = nextByVreId.get(session.vreId);
    if (nextStyles) {
      nextByVreId.delete(session.vreId);
      const styleDeltas = [
        ...computeStyleDeltas(session.baselineBox, nextStyles, snapToScale),
        ...pseudoDeltas,
      ];
      const isDeleted = nextStyles.display === 'none' && Boolean(session.deleted);
      const layoutReorder =
        session.layoutReorder?.mode === 'transform' && !nextStyles.transform
          ? null
          : session.layoutReorder;
      reconciled.push({
        ...session,
        enabled: true,
        deleted: isDeleted,
        overrides: nextStyles,
        styleDeltas,
        layoutReorder,
        updatedAt: Date.now(),
      });
      continue;
    }

    const hasMetadata =
      pseudoDeltas.length > 0 ||
      (session.comments?.length ?? 0) > 0 ||
      Boolean(session.textDelta) ||
      Boolean(session.motionSpec) ||
      Boolean(session.userIntentNote.trim()) ||
      Boolean(session.structuralIntents?.length);

    if (hasMetadata) {
      reconciled.push({
        ...session,
        deleted: false,
        overrides: {},
        styleDeltas: pseudoDeltas,
        layoutReorder:
          session.layoutReorder?.mode === 'transform' ? null : session.layoutReorder,
        updatedAt: Date.now(),
      });
    }
  }

  for (const [vreId, styles] of nextByVreId.entries()) {
    const node = resolveNode(vreId);
    if (!node) continue;
    const styleDeltas = computeStyleDeltas(node.computedBox, styles, snapToScale);
    reconciled.push({
      id: `session_${vreId}_${Date.now()}`,
      vreId,
      enabled: true,
      viewportContext,
      applyScope: 'single',
      target: {
        component_name: node.componentName,
        source_file: node.sourceLocation?.fileName ?? null,
        source_line: node.sourceLocation?.lineNumber ?? null,
        fallback_selector: node.fallbackSelector,
        props_context: node.propsSnapshot,
      },
      userIntentNote: '',
      comments: [],
      styleDeltas,
      layoutReorder: null,
      motionSpec: null,
      overrides: styles,
      baselineBox: node.computedBox,
      updatedAt: Date.now(),
    });
  }

  return reconciled;
}

/**
 * Produces merged live CSS override rules from active Editor Studio sessions,
 * including separate `:hover` and `:focus` rules (pinned when currently active in Studio).
 */
export function buildOverrideRulesFromSessions(
  edits: EditSession[],
  pinnedState?: { vreId: string; pseudoState: PseudoStateMode } | null
): LiveOverrideRule[] {
  const rules: LiveOverrideRule[] = [];
  for (const ed of edits) {
    if (!ed.enabled) continue;
    const styles: Record<string, string> = { ...ed.overrides };
    if (ed.deleted) {
      styles.display = 'none';
    }
    if (ed.layoutReorder?.mode === 'transform') {
      const tx = ed.layoutReorder.translateX ?? 0;
      const ty = ed.layoutReorder.translateY ?? 0;
      if (tx !== 0 || ty !== 0) {
        styles.transform = `translate(${tx}px, ${ty}px)`;
      }
    }
    if (Object.keys(styles).length > 0) {
      rules.push({ vreId: ed.vreId, styles });
      if (ed.applyScope === 'all_instances' && ed.batchSiblingVreIds?.length) {
        for (const sibId of ed.batchSiblingVreIds) {
          if (sibId && sibId !== ed.vreId) {
            rules.push({ vreId: sibId, styles });
          }
        }
      }
    }

    for (const state of ['hover', 'focus'] as const) {
      const stateStyles: Record<string, string> = {};
      for (const d of ed.styleDeltas) {
        if (d.pseudoState === state && d.after) {
          stateStyles[d.property] = d.after;
        }
      }
      if (Object.keys(stateStyles).length > 0) {
        const pinned = Boolean(
          pinnedState && pinnedState.vreId === ed.vreId && pinnedState.pseudoState === state
        );
        rules.push({ vreId: ed.vreId, styles: stateStyles, pseudoState: state, pinned });
        if (ed.applyScope === 'all_instances' && ed.batchSiblingVreIds?.length) {
          for (const sibId of ed.batchSiblingVreIds) {
            if (sibId && sibId !== ed.vreId) {
              rules.push({ vreId: sibId, styles: stateStyles, pseudoState: state });
            }
          }
        }
      }
    }
  }
  return rules;
}

/**
 * Applies a single CSS property tweak to an EditSession or creates one from a selected FiberNodeInfo.
 * When `pseudoState` is `'hover'` or `'focus'`, the edit is stored as a prefixed `StyleDelta`
 * without mutating the element's default `overrides` map.
 */
export function upsertSessionStyle(
  edits: EditSession[],
  node: FiberNodeInfo,
  property: string,
  value: string,
  viewportContext: 'full' | 'tablet' | 'mobile',
  snapToScale: boolean,
  pseudoState: PseudoStateMode = 'default'
): EditSession[] {
  const isPseudo = pseudoState === 'hover' || pseudoState === 'focus';
  const idx = edits.findIndex((e) => e.vreId === node.vreId);

  if (idx >= 0) {
    const cur = edits[idx];
    if (isPseudo) {
      const others = cur.styleDeltas.filter(
        (d) => !(d.property === property && d.pseudoState === pseudoState)
      );
      if (value === '') {
        const next = edits.slice();
        next[idx] = { ...cur, enabled: true, viewportContext, styleDeltas: others, updatedAt: Date.now() };
        return next;
      }
      const before = cur.overrides[property] || computeStyleDeltas(cur.baselineBox, { [property]: value }, snapToScale)[0]?.before || '';
      const rawTw = mapCssToTailwind(property, value, snapToScale);
      const newDelta: StyleDelta = {
        property,
        before,
        after: value,
        tailwindSuggestion: prefixTailwindForPseudoState(rawTw, pseudoState),
        pseudoState,
      };
      const next = edits.slice();
      next[idx] = {
        ...cur,
        enabled: true,
        viewportContext,
        styleDeltas: [...others, newDelta],
        updatedAt: Date.now(),
      };
      return next;
    }

    const nextOverrides = { ...cur.overrides };
    if (value === '') {
      delete nextOverrides[property];
    } else {
      nextOverrides[property] = value;
    }
    const pseudoDeltas = cur.styleDeltas.filter(
      (d) => d.pseudoState && d.pseudoState !== 'default'
    );
    const nextDeltas = [
      ...computeStyleDeltas(cur.baselineBox, nextOverrides, snapToScale),
      ...pseudoDeltas,
    ];
    const updated: EditSession = {
      ...cur,
      enabled: true,
      viewportContext,
      overrides: nextOverrides,
      styleDeltas: nextDeltas,
      updatedAt: Date.now(),
    };
    const next = edits.slice();
    next[idx] = updated;
    return next;
  }

  if (isPseudo) {
    if (value === '') return edits;
    const before = computeStyleDeltas(node.computedBox, { [property]: value }, snapToScale)[0]?.before || '';
    const rawTw = mapCssToTailwind(property, value, snapToScale);
    const created: EditSession = {
      id: `session_${node.vreId}_${Date.now()}`,
      vreId: node.vreId,
      enabled: true,
      viewportContext,
      applyScope: 'single',
      target: {
        component_name: node.componentName,
        source_file: node.sourceLocation?.fileName ?? null,
        source_line: node.sourceLocation?.lineNumber ?? null,
        fallback_selector: node.fallbackSelector,
        props_context: node.propsSnapshot,
      },
      userIntentNote: '',
      comments: [],
      styleDeltas: [
        {
          property,
          before,
          after: value,
          tailwindSuggestion: prefixTailwindForPseudoState(rawTw, pseudoState),
          pseudoState,
        },
      ],
      layoutReorder: null,
      motionSpec: null,
      overrides: {},
      baselineBox: node.computedBox,
      updatedAt: Date.now(),
    };
    return [...edits, created];
  }

  const overrides = value === '' ? {} : { [property]: value };
  const styleDeltas = computeStyleDeltas(node.computedBox, overrides, snapToScale);
  const created: EditSession = {
    id: `session_${node.vreId}_${Date.now()}`,
    vreId: node.vreId,
    enabled: true,
    viewportContext,
    applyScope: 'single',
    target: {
      component_name: node.componentName,
      source_file: node.sourceLocation?.fileName ?? null,
      source_line: node.sourceLocation?.lineNumber ?? null,
      fallback_selector: node.fallbackSelector,
      props_context: node.propsSnapshot,
    },
    userIntentNote: '',
    comments: [],
    styleDeltas,
    layoutReorder: null,
    motionSpec: null,
    overrides,
    baselineBox: node.computedBox,
    updatedAt: Date.now(),
  };
  return [...edits, created];
}

/**
 * Removes a single CSS property override (or pseudo-state delta) from an element's EditSession
 * without touching other edited properties on the same element. Drops the session completely only
 * when no overrides, pseudo-state deltas, notes, comments, text deltas, motion specs, or intents remain.
 */
export function resetSessionProperty(
  edits: EditSession[],
  vreId: string,
  property: string,
  snapToScale = true,
  pseudoState: PseudoStateMode = 'default'
): EditSession[] {
  const idx = edits.findIndex((e) => e.vreId === vreId);
  if (idx < 0) return edits;

  const cur = edits[idx];
  if (pseudoState === 'hover' || pseudoState === 'focus') {
    const nextDeltas = cur.styleDeltas.filter(
      (d) => !(d.property === property && d.pseudoState === pseudoState)
    );
    if (nextDeltas.length === cur.styleDeltas.length) return edits;
    const hasRemaining =
      Object.keys(cur.overrides).length > 0 ||
      nextDeltas.length > 0 ||
      (cur.comments?.length ?? 0) > 0 ||
      Boolean(cur.textDelta) ||
      Boolean(cur.deleted) ||
      Boolean(cur.duplicated) ||
      Boolean(cur.layoutReorder) ||
      Boolean(cur.motionSpec) ||
      Boolean(cur.userIntentNote?.trim()) ||
      Boolean(cur.structuralIntents?.length);
    if (!hasRemaining) return edits.filter((_, i) => i !== idx);
    const next = edits.slice();
    next[idx] = { ...cur, styleDeltas: nextDeltas, updatedAt: Date.now() };
    return next;
  }

  const hasOverride = Object.prototype.hasOwnProperty.call(cur.overrides, property);
  const clearsTransformReorder = property === 'transform' && cur.layoutReorder?.mode === 'transform';
  const clearsDeleted = property === 'display' && Boolean(cur.deleted);
  if (!hasOverride && !clearsTransformReorder && !clearsDeleted) {
    return edits;
  }

  const nextOverrides = { ...cur.overrides };
  delete nextOverrides[property];

  const pseudoDeltas = cur.styleDeltas.filter(
    (d) => d.pseudoState && d.pseudoState !== 'default'
  );
  const nextDeltas = [
    ...computeStyleDeltas(cur.baselineBox, nextOverrides, snapToScale),
    ...pseudoDeltas,
  ];
  const nextLayoutReorder = clearsTransformReorder ? null : cur.layoutReorder;
  const nextDeleted = clearsDeleted ? false : cur.deleted;

  const hasRemaining =
    Object.keys(nextOverrides).length > 0 ||
    nextDeltas.length > 0 ||
    (cur.comments?.length ?? 0) > 0 ||
    Boolean(cur.textDelta) ||
    Boolean(nextDeleted) ||
    Boolean(cur.duplicated) ||
    Boolean(nextLayoutReorder) ||
    Boolean(cur.motionSpec) ||
    Boolean(cur.userIntentNote?.trim()) ||
    Boolean(cur.structuralIntents?.length);

  if (!hasRemaining) {
    return edits.filter((_, i) => i !== idx);
  }

  const updated: EditSession = {
    ...cur,
    overrides: nextOverrides,
    styleDeltas: nextDeltas,
    layoutReorder: nextLayoutReorder,
    deleted: nextDeleted,
    updatedAt: Date.now(),
  };
  const next = edits.slice();
  next[idx] = updated;
  return next;
}

/**
 * Isolated-world fallback scanner for Z-Index stacking contexts and horizontal overflow culprits
 * when strict CSP prevents MAIN-world page-bridge.ts execution.
 */
export function scanLayoutDebugFallback(
  getOrAssignVreId: (el: HTMLElement) => string
): { zIndices: ZIndexBadge[]; overflows: OverflowCulprit[] } {
  const zIndices: ZIndexBadge[] = [];
  const overflows: OverflowCulprit[] = [];
  if (typeof document === 'undefined') return { zIndices, overflows };

  const vw = window.innerWidth;
  const all = document.querySelectorAll<HTMLElement>('body *');
  let inspected = 0;

  for (let i = 0; i < all.length && inspected < 450; i++) {
    const el = all[i];
    if (el.id === 'visual-react-editor-root' || el.closest('#visual-react-editor-root')) continue;
    if (el.closest('[data-morph-ignore="true"]')) continue;
    inspected += 1;

    const cs = getComputedStyle(el);
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) continue;

    if (cs.zIndex !== 'auto' && cs.position !== 'static') {
      const zNum = parseInt(cs.zIndex, 10);
      if (!Number.isNaN(zNum) && zNum !== 0 && zIndices.length < 36) {
        zIndices.push({
          vreId: getOrAssignVreId(el),
          zIndex: cs.zIndex,
          rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
        });
      }
    }

    const overflowX = Math.round(el.scrollWidth - el.clientWidth);
    const clips = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
    if (!clips && (overflowX > 4 || rect.right > vw + 4) && overflows.length < 24) {
      overflows.push({
        vreId: getOrAssignVreId(el),
        componentName: inferSemanticComponentName(el, null),
        overflowX: Math.max(overflowX, Math.round(rect.right - vw)),
        rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
      });
    }
  }

  return { zIndices, overflows };
}

/**
 * Formats all Studio comments + Tailwind deltas into a clean Markdown review bundle.
 */
export function buildStudioCommentsMarkdown(edits: EditSession[], pageUrl: string): string {
  const withComments = edits.filter((e) => (e.comments?.length ?? 0) > 0 || e.userIntentNote.trim() !== '');
  const lines: string[] = [
    `# Morph Review & Annotation Bundle`,
    `URL: ${pageUrl}`,
    `Edited Components: ${edits.filter((e) => e.enabled).length}`,
    '',
  ];

  if (withComments.length === 0) {
    lines.push('_No pinned comments or intent notes yet._');
    return lines.join('\n');
  }

  for (const ed of withComments) {
    lines.push(`## <${ed.target.component_name} /> (\`${ed.target.fallback_selector}\`)`);
    if (ed.userIntentNote.trim()) {
      lines.push(`- **Intent**: ${ed.userIntentNote.trim()}`);
    }
    if (ed.styleDeltas.length > 0) {
      lines.push(`- **Tailwind**: \`${ed.styleDeltas.map((d) => d.tailwindSuggestion).join(' ')}\``);
    }
    for (const c of ed.comments ?? []) {
      lines.push(`- **#${c.pinNumber ?? '?'} [${c.category ?? 'Polish'}]**: ${c.text}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Summarizes responsive edits grouped by desktop / tablet / mobile breakpoint.
 */
export function compileResponsiveSummary(edits: EditSession[]): {
  desktop: number;
  tablet: number;
  mobile: number;
  tailwindClasses: string[];
} {
  let desktop = 0;
  let tablet = 0;
  let mobile = 0;
  const classes: string[] = [];

  for (const ed of edits) {
    if (!ed.enabled) continue;
    const ctx = ed.viewportContext ?? 'full';
    if (ctx === 'tablet') tablet += 1;
    else if (ctx === 'mobile') mobile += 1;
    else desktop += 1;

    const prefix = ctx === 'tablet' ? 'md:' : ctx === 'mobile' ? 'max-sm:' : '';
    for (const d of ed.styleDeltas) {
      if (d.tailwindSuggestion) {
        classes.push(`${prefix}${d.tailwindSuggestion}`);
      }
    }
    if (classes.length === 0) {
      const baseTw = extractComputedTailwind(ed.baselineBox, true);
      if (baseTw) classes.push(baseTw);
    }
  }

  return { desktop, tablet, mobile, tailwindClasses: Array.from(new Set(classes)) };
}
