import { safeInsertBefore, safeQueryVreElement } from '../dom/domHelpers';
import type { PageSkeleton } from '../../types/editor';

export type StructuralGhostVariant = 'split-hero' | 'bento-grid' | 'social-proof' | 'section';

export type StructuralOp =
  | {
      kind: 'reorder';
      vreId: string;
      parentVreId?: string;
      beforeVreId?: string | null;
      flexOrder?: number;
    }
  | {
      kind: 'hide';
      vreId: string;
      hidden: boolean;
    }
  | {
      kind: 'layout';
      vreId: string;
      styles: Record<string, string>;
      childStyles?: Array<{ vreId: string; styles: Record<string, string> }>;
    }
  | {
      kind: 'copy';
      vreId: string;
      text: string;
    }
  | {
      kind: 'css-vars';
      vars: Record<string, string>;
    }
  | {
      kind: 'ghost';
      id: string;
      sectionLabel: string;
      title: string;
      variant: StructuralGhostVariant;
      targetVreId?: string;
      jsxStub: string;
    };

export interface StructuralMorphBatch {
  id: string;
  label: string;
  ops: StructuralOp[];
}

export interface IdentitySeed {
  name?: string;
  role?: string;
  projects?: string[];
}

export type PageMorphArchetype = 'portfolio' | 'bento' | 'editorial' | 'waitlist';

interface DomMoveBackup {
  el: HTMLElement;
  originalParent: Node;
  originalNextSibling: Node | null;
  prevOrder: string;
}

interface HideBackup {
  el: HTMLElement;
  prevAttr: string | null;
  prevDisplay: string;
  prevHidden: boolean;
}

interface StyleBackup {
  el: HTMLElement;
  entries: Array<{ prop: string; prevValue: string; prevPriority: string }>;
}

interface CopyBackup {
  el: HTMLElement;
  prevText: string;
}

interface CssVarBackup {
  name: string;
  prevValue: string;
}

export interface StructuralUndoSnapshot {
  batchId: string;
  moves: DomMoveBackup[];
  hides: HideBackup[];
  styles: StyleBackup[];
  copies: CopyBackup[];
  cssVars: CssVarBackup[];
}

function camelToKebab(prop: string): string {
  if (prop.startsWith('--')) return prop;
  return prop.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

function resolveVre(doc: Document, vreId: string): HTMLElement | null {
  if (doc === document) {
    return safeQueryVreElement(vreId);
  }
  const escaped = vreId.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return doc.querySelector<HTMLElement>(`[data-vre-id="${escaped}"]`);
}

/**
 * Applies reversible DOM/CSS structural operations strictly without `innerHTML`.
 * Captures original parent + nextSibling references, inline styles, `data-morph-hidden`,
 * `textContent`, and `:root` CSS variables so `revertStructuralOpsOnDom` is 100% lossless.
 */
export function applyStructuralOpsToDom(
  doc: Document,
  batchId: string,
  ops: readonly StructuralOp[]
): StructuralUndoSnapshot {
  const snapshot: StructuralUndoSnapshot = {
    batchId,
    moves: [],
    hides: [],
    styles: [],
    copies: [],
    cssVars: [],
  };

  const movedEls = new Set<HTMLElement>();
  const hiddenEls = new Set<HTMLElement>();
  const copiedEls = new Set<HTMLElement>();
  const styledProps = new Map<HTMLElement, Set<string>>();
  const seenCssVars = new Set<string>();

  const recordStyleBackup = (el: HTMLElement, prop: string) => {
    const kebab = camelToKebab(prop);
    let set = styledProps.get(el);
    if (!set) {
      set = new Set<string>();
      styledProps.set(el, set);
    }
    if (set.has(kebab)) return;
    set.add(kebab);
    const existing = snapshot.styles.find((s) => s.el === el);
    const entry = {
      prop: kebab,
      prevValue: el.style.getPropertyValue(kebab),
      prevPriority: el.style.getPropertyPriority(kebab),
    };
    if (existing) {
      existing.entries.push(entry);
    } else {
      snapshot.styles.push({ el, entries: [entry] });
    }
  };

  for (const op of ops) {
    if (op.kind === 'reorder') {
      const el = resolveVre(doc, op.vreId);
      if (!el || !el.parentNode) continue;
      if (!movedEls.has(el)) {
        movedEls.add(el);
        snapshot.moves.push({
          el,
          originalParent: el.parentNode,
          originalNextSibling: el.nextSibling,
          prevOrder: el.style.order,
        });
      }
      if (typeof op.flexOrder === 'number' && Number.isFinite(op.flexOrder)) {
        el.style.order = String(op.flexOrder);
      }
      if (op.parentVreId !== undefined || op.beforeVreId !== undefined) {
        const targetParent = op.parentVreId ? resolveVre(doc, op.parentVreId) : el.parentNode;
        const beforeEl = op.beforeVreId ? resolveVre(doc, op.beforeVreId) : null;
        if (targetParent && targetParent !== el && !el.contains(targetParent)) {
          safeInsertBefore(targetParent, el, beforeEl && beforeEl.parentNode === targetParent ? beforeEl : null);
        }
      }
      continue;
    }

    if (op.kind === 'hide') {
      const el = resolveVre(doc, op.vreId);
      if (!el) continue;
      if (!hiddenEls.has(el)) {
        hiddenEls.add(el);
        snapshot.hides.push({
          el,
          prevAttr: el.getAttribute('data-morph-hidden'),
          prevDisplay: el.style.display,
          prevHidden: el.hidden,
        });
      }
      if (op.hidden) {
        el.setAttribute('data-morph-hidden', 'true');
        el.hidden = true;
        el.style.display = 'none';
      } else {
        el.removeAttribute('data-morph-hidden');
        el.hidden = false;
        el.style.display = '';
      }
      continue;
    }

    if (op.kind === 'layout') {
      const el = resolveVre(doc, op.vreId);
      if (el) {
        for (const [k, v] of Object.entries(op.styles)) {
          if (typeof v !== 'string') continue;
          recordStyleBackup(el, k);
          if (v === '') el.style.removeProperty(camelToKebab(k));
          else el.style.setProperty(camelToKebab(k), v);
        }
      }
      if (op.childStyles) {
        for (const cs of op.childStyles) {
          const childEl = resolveVre(doc, cs.vreId);
          if (!childEl) continue;
          for (const [k, v] of Object.entries(cs.styles)) {
            if (typeof v !== 'string') continue;
            recordStyleBackup(childEl, k);
            if (v === '') childEl.style.removeProperty(camelToKebab(k));
            else childEl.style.setProperty(camelToKebab(k), v);
          }
        }
      }
      continue;
    }

    if (op.kind === 'copy') {
      const el = resolveVre(doc, op.vreId);
      if (!el) continue;
      if (!copiedEls.has(el)) {
        copiedEls.add(el);
        snapshot.copies.push({ el, prevText: el.textContent ?? '' });
      }
      el.textContent = op.text;
      continue;
    }

    if (op.kind === 'css-vars') {
      const root = doc.documentElement;
      if (!root) continue;
      for (const [name, value] of Object.entries(op.vars)) {
        if (!name.startsWith('--') || typeof value !== 'string') continue;
        if (!seenCssVars.has(name)) {
          seenCssVars.add(name);
          snapshot.cssVars.push({ name, prevValue: root.style.getPropertyValue(name) });
        }
        root.style.setProperty(name, value);
      }
    }
  }

  return snapshot;
}

/**
 * Losslessly reverts a `StructuralUndoSnapshot` in reverse order.
 */
export function revertStructuralOpsOnDom(
  doc: Document,
  snapshot: StructuralUndoSnapshot
): void {
  const root = doc.documentElement;
  if (root) {
    for (let i = snapshot.cssVars.length - 1; i >= 0; i--) {
      const entry = snapshot.cssVars[i];
      if (entry.prevValue) root.style.setProperty(entry.name, entry.prevValue);
      else root.style.removeProperty(entry.name);
    }
  }

  for (let i = snapshot.copies.length - 1; i >= 0; i--) {
    const entry = snapshot.copies[i];
    entry.el.textContent = entry.prevText;
  }

  for (let i = snapshot.styles.length - 1; i >= 0; i--) {
    const item = snapshot.styles[i];
    for (let j = item.entries.length - 1; j >= 0; j--) {
      const entry = item.entries[j];
      if (entry.prevValue) {
        item.el.style.setProperty(entry.prop, entry.prevValue, entry.prevPriority);
      } else {
        item.el.style.removeProperty(entry.prop);
      }
    }
  }

  for (let i = snapshot.hides.length - 1; i >= 0; i--) {
    const entry = snapshot.hides[i];
    if (entry.prevAttr === null) entry.el.removeAttribute('data-morph-hidden');
    else entry.el.setAttribute('data-morph-hidden', entry.prevAttr);
    entry.el.hidden = entry.prevHidden;
    entry.el.style.display = entry.prevDisplay;
  }

  // Restore DOM order in reverse sequence so sibling anchors remain valid
  for (let i = snapshot.moves.length - 1; i >= 0; i--) {
    const entry = snapshot.moves[i];
    entry.el.style.order = entry.prevOrder;
    const refNode =
      entry.originalNextSibling && entry.originalNextSibling.parentNode === entry.originalParent
        ? entry.originalNextSibling
        : null;
    safeInsertBefore(entry.originalParent, entry.el, refNode);
  }
}

/**
 * Parses an optional 2-line Identity Seed entered in StitchCompanion.
 * Example:
 *   "Alex Rivera · Product Designer"
 *   "Projects: Atlas, Pulse, Frame"
 */
export function parseIdentitySeed(raw: string): IdentitySeed {
  const lines = (raw || '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return {};

  const out: IdentitySeed = {};
  const first = lines[0];
  if (first.includes('·') || first.includes('|') || first.includes('—') || first.includes('-')) {
    const [namePart, rolePart] = first.split(/\s*[·|—-]\s*/);
    if (namePart?.trim()) out.name = namePart.trim().slice(0, 60);
    if (rolePart?.trim()) out.role = rolePart.trim().slice(0, 80);
  } else {
    out.name = first.slice(0, 60);
  }

  if (lines[1]) {
    const cleaned = lines[1].replace(/^projects?:\s*/i, '');
    const items = cleaned
      .split(/[,•|]+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 4);
    if (items.length > 0) out.projects = items;
  }
  return out;
}

/**
 * Generates a clean React + Tailwind JSX stub for a missing section Ghost Blueprint.
 */
export function generateGhostSectionStub(
  variant: StructuralGhostVariant,
  title: string,
  sectionLabel: string
): string {
  const compName =
    sectionLabel
      .replace(/[^a-zA-Z0-9]+/g, ' ')
      .trim()
      .split(/\s+/)
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
      .join('') || 'MorphSection';

  if (variant === 'bento-grid') {
    return `export function ${compName}() {\n  return (\n    <section className="mx-auto max-w-6xl px-6 py-16">\n      <h2 className="mb-8 text-2xl font-semibold tracking-tight">${title}</h2>\n      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">\n        <article className="rounded-2xl border border-border bg-card p-6 md:col-span-2">Featured Case Study</article>\n        <article className="rounded-2xl border border-border bg-card p-6">Project Two</article>\n        <article className="rounded-2xl border border-border bg-card p-6">Project Three</article>\n        <article className="rounded-2xl border border-border bg-card p-6 md:col-span-2">Project Four</article>\n      </div>\n    </section>\n  );\n}`;
  }
  if (variant === 'split-hero') {
    return `export function ${compName}() {\n  return (\n    <section className="mx-auto grid max-w-6xl grid-cols-1 items-center gap-10 px-6 py-20 md:grid-cols-12">\n      <div className="space-y-4 md:col-span-7">\n        <h1 className="text-4xl font-semibold tracking-tight">${title}</h1>\n        <p className="max-w-[60ch] text-base text-muted-foreground">Short positioning statement and primary work call-to-action.</p>\n      </div>\n      <div className="aspect-[4/3] rounded-2xl border border-border bg-muted md:col-span-5" />\n    </section>\n  );\n}`;
  }
  if (variant === 'social-proof') {
    return `export function ${compName}() {\n  return (\n    <section className="mx-auto max-w-5xl px-6 py-10">\n      <p className="mb-4 text-xs font-medium uppercase tracking-wider text-muted-foreground">${title}</p>\n      <div className="flex flex-wrap items-center justify-between gap-6 opacity-80">\n        <span>Company A</span><span>Company B</span><span>Company C</span><span>Company D</span>\n      </div>\n    </section>\n  );\n}`;
  }
  return `export function ${compName}() {\n  return (\n    <section className="mx-auto max-w-4xl px-6 py-16">\n      <h2 className="mb-6 text-2xl font-semibold tracking-tight">${title}</h2>\n      <ol className="space-y-6 border-l border-border pl-6">\n        <li><h3 className="text-base font-medium">2025 — Role / Milestone</h3><p className="text-sm text-muted-foreground">Concise impact summary.</p></li>\n        <li><h3 className="text-base font-medium">2023 — Prior Role</h3><p className="text-sm text-muted-foreground">Key shipped outcomes.</p></li>\n      </ol>\n    </section>\n  );\n}`;
}

/**
 * Builds a reversible full-structure page morph preset from a `PageSkeleton`.
 */
export function buildPageMorphPreset(
  archetype: PageMorphArchetype,
  skeleton: PageSkeleton,
  identitySeed?: IdentitySeed
): StructuralMorphBatch {
  const ops: StructuralOp[] = [];
  const labelMap: Record<PageMorphArchetype, string> = {
    portfolio: 'Morph → Portfolio',
    bento: 'Morph → Bento',
    editorial: 'Morph → Editorial',
    waitlist: 'Morph → Waitlist',
  };

  const nodes = skeleton.nodes;
  const hero = nodes.find((n) => /hero|banner|intro|h1/i.test(`${n.componentName} ${n.tag}`)) ?? nodes[0];
  const pricing = nodes.find((n) => /pricing|plan|tier/i.test(`${n.componentName} ${n.tag}`));
  const features = nodes.find((n) => /feature|grid|cards|work|project/i.test(`${n.componentName} ${n.tag}`));

  if (archetype === 'portfolio') {
    if (pricing?.vreId) {
      ops.push({ kind: 'hide', vreId: pricing.vreId, hidden: true });
    }
    if (hero?.vreId) {
      ops.push({
        kind: 'layout',
        vreId: hero.vreId,
        styles: {
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))',
          alignItems: 'center',
          textAlign: 'left',
          gap: '40px',
        },
      });
      if (identitySeed?.name) {
        const text = identitySeed.role ? `${identitySeed.name} — ${identitySeed.role}` : identitySeed.name;
        ops.push({ kind: 'copy', vreId: hero.vreId, text });
      }
    }
    if (features?.vreId) {
      ops.push({
        kind: 'layout',
        vreId: features.vreId,
        styles: {
          display: 'grid',
          gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
          gap: '24px',
        },
      });
    }
    const stub = generateGhostSectionStub('section', 'Experience Timeline', 'ExperienceTimeline');
    ops.push({
      kind: 'ghost',
      id: 'ghost-experience-timeline',
      sectionLabel: 'Experience Timeline',
      title: identitySeed?.name ? `${identitySeed.name}'s Experience` : 'Experience Timeline',
      variant: 'section',
      targetVreId: features?.vreId ?? hero?.vreId,
      jsxStub: stub,
    });
  } else if (archetype === 'bento') {
    if (features?.vreId) {
      ops.push({
        kind: 'layout',
        vreId: features.vreId,
        styles: {
          display: 'grid',
          gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
          gap: '16px',
        },
      });
    }
    const stub = generateGhostSectionStub('bento-grid', 'Selected Work Bento', 'BentoShowcase');
    ops.push({
      kind: 'ghost',
      id: 'ghost-bento-showcase',
      sectionLabel: 'Bento Grid',
      title: identitySeed?.projects?.length ? identitySeed.projects.join(' · ') : 'Case-Study Grid',
      variant: 'bento-grid',
      targetVreId: features?.vreId ?? hero?.vreId,
      jsxStub: stub,
    });
  } else if (archetype === 'editorial') {
    if (hero?.vreId) {
      ops.push({
        kind: 'layout',
        vreId: hero.vreId,
        styles: { maxWidth: '720px', marginLeft: 'auto', marginRight: 'auto', textAlign: 'left' },
      });
    }
    ops.push({
      kind: 'css-vars',
      vars: { '--morph-measure': '68ch' },
    });
  } else {
    if (pricing?.vreId) ops.push({ kind: 'hide', vreId: pricing.vreId, hidden: true });
    if (features?.vreId) ops.push({ kind: 'hide', vreId: features.vreId, hidden: true });
    if (hero?.vreId) {
      ops.push({
        kind: 'layout',
        vreId: hero.vreId,
        styles: { maxWidth: '640px', marginLeft: 'auto', marginRight: 'auto', textAlign: 'center' },
      });
    }
    const stub = generateGhostSectionStub('social-proof', 'Early Access Proof', 'WaitlistProof');
    ops.push({
      kind: 'ghost',
      id: 'ghost-waitlist-proof',
      sectionLabel: 'Social Proof',
      title: 'Join early access',
      variant: 'social-proof',
      targetVreId: hero?.vreId,
      jsxStub: stub,
    });
  }

  return {
    id: `morph-${archetype}-${Date.now().toString(36)}`,
    label: labelMap[archetype],
    ops,
  };
}
