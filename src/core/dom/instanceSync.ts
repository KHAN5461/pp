import type { EditSession, StyleDelta } from '../../types/editor';

export interface InstanceCandidate {
  vreId: string;
  componentName: string;
  tagName?: string;
  rect: { top: number; left: number; width: number; height: number };
}

export interface InstanceSyncGroup {
  componentName: string;
  primaryVreId: string;
  instanceVreIds: string[];
  count: number;
  rects: Array<{ vreId: string; top: number; left: number; width: number; height: number }>;
}

const GENERIC_HTML_NAMES = new Set([
  'div',
  'span',
  'p',
  'a',
  'button',
  'input',
  'label',
  'textarea',
  'select',
  'img',
  'svg',
  'path',
  'section',
  'article',
  'main',
  'header',
  'footer',
  'nav',
  'aside',
  'ul',
  'ol',
  'li',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'form',
  'table',
  'tr',
  'td',
  'th',
]);

/**
 * Returns true when `name` looks like a user-defined React component name
 * (PascalCase / capitalized and not a bare lowercase HTML tag).
 */
export function isReactComponentName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return false;
  if (GENERIC_HTML_NAMES.has(trimmed.toLowerCase()) && trimmed === trimmed.toLowerCase()) {
    return false;
  }
  return /^[A-Z][A-Za-z0-9_]*$/.test(trimmed);
}

/**
 * Pure helper: finds all rendered instances matching `targetComponentName`
 * across a list of candidates, deduplicated by `vreId`, always placing
 * `targetVreId` first in `instanceVreIds`.
 */
export function findComponentInstances(
  targetComponentName: string,
  targetVreId: string,
  candidates: InstanceCandidate[]
): InstanceSyncGroup {
  const normalizedTarget = targetComponentName.trim();
  if (!isReactComponentName(normalizedTarget)) {
    const self = candidates.find((c) => c.vreId === targetVreId);
    return {
      componentName: normalizedTarget,
      primaryVreId: targetVreId,
      instanceVreIds: targetVreId ? [targetVreId] : [],
      count: targetVreId ? 1 : 0,
      rects: self ? [{ vreId: self.vreId, ...self.rect }] : [],
    };
  }

  const seen = new Set<string>();
  const instanceVreIds: string[] = [];
  const rects: InstanceSyncGroup['rects'] = [];

  if (targetVreId) {
    seen.add(targetVreId);
    instanceVreIds.push(targetVreId);
    const primary = candidates.find((c) => c.vreId === targetVreId);
    if (primary) {
      rects.push({ vreId: primary.vreId, ...primary.rect });
    }
  }

  for (const candidate of candidates) {
    if (!candidate.vreId || seen.has(candidate.vreId)) continue;
    if (candidate.componentName.trim() !== normalizedTarget) continue;
    seen.add(candidate.vreId);
    instanceVreIds.push(candidate.vreId);
    if (candidate.rect.width > 0 && candidate.rect.height > 0) {
      rects.push({ vreId: candidate.vreId, ...candidate.rect });
    }
  }

  return {
    componentName: normalizedTarget,
    primaryVreId: targetVreId,
    instanceVreIds,
    count: instanceVreIds.length,
    rects,
  };
}

function readFiberComponentName(el: Element): string | null {
  const rec = el as unknown as Record<string, unknown>;
  const key = Object.keys(rec).find(
    (k) => k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')
  );
  if (!key) return null;
  let fiber = rec[key] as {
    type?: unknown;
    return?: unknown;
  } | null;
  let depth = 0;
  while (fiber && depth < 12) {
    const t = fiber.type;
    if (typeof t === 'function') {
      const fn = t as { displayName?: string; name?: string };
      const label = fn.displayName || fn.name;
      if (label && isReactComponentName(label)) return label;
    } else if (t && typeof t === 'object') {
      const obj = t as { displayName?: string; render?: { displayName?: string; name?: string } };
      const label = obj.displayName || obj.render?.displayName || obj.render?.name;
      if (label && isReactComponentName(label)) return label;
    }
    fiber = (fiber.return as typeof fiber) ?? null;
    depth += 1;
  }
  return null;
}

/**
 * DOM-aware instance discovery helper: inspects `[data-vre-id]` and matching
 * React Fiber / `data-morph-component` nodes inside `root`.
 */
export function discoverDomComponentInstances(
  root: ParentNode,
  targetEl: Element | null,
  targetComponentName: string,
  targetVreId: string
): InstanceSyncGroup {
  if (!isReactComponentName(targetComponentName)) {
    const r = targetEl?.getBoundingClientRect();
    return {
      componentName: targetComponentName,
      primaryVreId: targetVreId,
      instanceVreIds: targetVreId ? [targetVreId] : [],
      count: targetVreId ? 1 : 0,
      rects: r ? [{ vreId: targetVreId, top: r.top, left: r.left, width: r.width, height: r.height }] : [],
    };
  }

  const elements = Array.from(root.querySelectorAll('[data-vre-id], [data-morph-component]'));
  if (targetEl && !elements.includes(targetEl)) {
    elements.unshift(targetEl);
  }

  const candidates: InstanceCandidate[] = [];
  for (const el of elements) {
    const vreId = el.getAttribute('data-vre-id') || '';
    if (!vreId) continue;
    const explicitName = el.getAttribute('data-morph-component') || readFiberComponentName(el) || '';
    if (!explicitName) continue;
    const r = el.getBoundingClientRect();
    candidates.push({
      vreId,
      componentName: explicitName,
      tagName: el.tagName.toLowerCase(),
      rect: { top: r.top, left: r.left, width: r.width, height: r.height },
    });
  }

  return findComponentInstances(targetComponentName, targetVreId, candidates);
}

/**
 * Consolidates edits across all synced instances of a React component into a
 * single clean `.tsx` component patch for export or IDE push.
 */
export function consolidateInstancePatch(
  edits: EditSession[],
  componentName: string,
  instanceVreIds: string[]
): EditSession | null {
  const idSet = new Set(instanceVreIds);
  const matching = edits.filter(
    (e) =>
      e.enabled &&
      (idSet.has(e.vreId) ||
        (isReactComponentName(componentName) && e.target.component_name === componentName))
  );
  if (matching.length === 0) return null;

  const primary = matching[0];
  const mergedOverrides: Record<string, string> = {};
  const deltaMap = new Map<string, StyleDelta>();

  for (const session of matching) {
    for (const [k, v] of Object.entries(session.overrides || {})) {
      mergedOverrides[k] = v;
    }
    for (const d of session.styleDeltas) {
      const key = `${d.pseudoState ?? 'default'}:${d.property}`;
      const existing = deltaMap.get(key);
      deltaMap.set(
        key,
        existing
          ? { ...d, before: existing.before }
          : d
      );
    }
  }

  const instanceCount = Math.max(instanceVreIds.length, matching.length);
  const scopeNote =
    instanceCount >= 2
      ? `Apply once to <${componentName} /> source (${instanceCount} synced instances).`
      : primary.userIntentNote;

  return {
    ...primary,
    overrides: mergedOverrides,
    styleDeltas: Array.from(deltaMap.values()),
    userIntentNote: primary.userIntentNote
      ? `${primary.userIntentNote} — ${scopeNote}`
      : scopeNote,
    updatedAt: Math.max(...matching.map((m) => m.updatedAt)),
  };
}
