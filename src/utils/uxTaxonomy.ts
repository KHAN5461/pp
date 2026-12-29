import { MIN_TAP_TARGET_PX } from '../core/audit/auditStandards';

export type UxComponentCategory =
  | 'navigation'
  | 'buttons'
  | 'forms'
  | 'containers'
  | 'feedback';

export interface UxComponentItem {
  vreId: string;
  category: UxComponentCategory;
  subtype: string;
  label: string;
  tag: string;
  width: number;
  height: number;
  borderRadius: string;
  hasAccessibleName: boolean;
  issue?: string;
  quickFix?: Record<string, string>;
}

export interface UxCategorySummary {
  category: UxComponentCategory;
  label: string;
  description: string;
  count: number;
  issuesCount: number;
  items: UxComponentItem[];
  consistencyNote: string;
  fixableCount: number;
}

export interface UxIaNode {
  vreId: string;
  landmark: string;
  label: string;
  linksCount: number;
  children: Array<{ label: string; href: string }>;
}

export interface UxHeadingNode {
  vreId?: string;
  level: number;
  text: string;
  skippedFrom?: number;
}

export interface UxFlowStep {
  order: number;
  stage: 'Entry' | 'Navigate' | 'Action' | 'Input' | 'Confirm';
  title: string;
  detail: string;
  vreId?: string;
  status: 'ok' | 'warn';
}

export interface UxStructureReport {
  iaNodes: UxIaNode[];
  headings: UxHeadingNode[];
  headingWarnings: string[];
  flowSteps: UxFlowStep[];
  landmarkCount: number;
  navLinkCount: number;
  tree?: UxIaTreeNode[];
}

export interface UxIaTreeNode {
  id: string;
  vreId: string;
  kind: 'landmark' | 'section' | 'heading';
  tag: string;
  label: string;
  depth: number;
  headingLevel?: number;
  skippedFrom?: number;
  linksCount: number;
  buttonsCount: number;
  inputsCount: number;
  weight: number;
  flowStages: Array<UxFlowStep['stage']>;
  status: 'ok' | 'warn';
  children: UxIaTreeNode[];
}

export interface AiUxJsonChecklistItem {
  id: string;
  area: 'component' | 'ia' | 'flow' | 'audit' | 'seo' | 'images';
  severity: 'high' | 'medium' | 'low';
  title: string;
  detail: string;
  targetTag?: string;
  targetLabel?: string;
  vreId?: string;
  quickFix?: Record<string, string>;
}

export interface AiUxJsonPrompt {
  schema: 'morph.ux-analysis.v1';
  generatedAt: string;
  page: {
    url: string;
    title: string;
    viewport: { width: number; height: number };
  };
  scores: {
    healthScore: number | null;
    contrastPass: number;
    contrastTotal: number;
    overflowCount: number;
    h1BodyRatio: number;
  };
  deepScan: {
    domNodeCount: number;
    fontsLoaded: string[];
    images: { total: number; broken: number; missingAlt: number; unsized: number };
    links: { total: number; deadHash: number };
    duplicateIds: string[];
    seo: {
      lang: string | null;
      hasDescription: boolean;
      hasCanonical: boolean;
      hasOgTitle: boolean;
      hasOgImage: boolean;
    };
    vitals: {
      ttfbMs: number | null;
      fcpMs: number | null;
      lcpMs: number | null;
      jsKb: number;
      cssKb: number;
    };
  } | null;
  componentInventory: Array<{
    category: UxComponentCategory;
    label: string;
    count: number;
    issuesCount: number;
    consistencyNote: string;
  }>;
  informationArchitecture: {
    landmarkCount: number;
    navLinkCount: number;
    headingWarnings: string[];
    headings: UxHeadingNode[];
    tree: UxIaTreeNode[];
  };
  userFlow: UxFlowStep[];
  checklist: AiUxJsonChecklistItem[];
  aiPrompt: string;
}

const UX_CATEGORY_META: Record<
  UxComponentCategory,
  { label: string; description: string }
> = {
  navigation: {
    label: 'Navigation',
    description: 'Navbars, breadcrumbs, tabs, pagination & footers',
  },
  buttons: {
    label: 'Buttons & Links',
    description: 'Primary CTAs, secondary actions & ghost buttons',
  },
  forms: {
    label: 'Forms & Inputs',
    description: 'Text fields, selects, checkboxes, toggles & search',
  },
  containers: {
    label: 'Containers & Cards',
    description: 'Cards, dialogs, accordions & tables',
  },
  feedback: {
    label: 'Feedback & Status',
    description: 'Alerts, toasts, progress bars, badges & tooltips',
  },
};

function isMorphElement(el: Element): boolean {
  try {
    return Boolean(el.closest('#visual-react-editor-root') || el.closest('[data-morph-ignore="true"]'));
  } catch {
    return false;
  }
}

function escapeCssIdent(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  return value.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
}

function safeRadius(el: Element): string {
  try {
    return getComputedStyle(el).borderRadius || '0px';
  } catch {
    return '0px';
  }
}

function safeRect(el: Element): { width: number; height: number } {
  try {
    const r = el.getBoundingClientRect();
    return {
      width: Number.isFinite(r.width) ? r.width : 0,
      height: Number.isFinite(r.height) ? r.height : 0,
    };
  } catch {
    return { width: 0, height: 0 };
  }
}

function ensureVreId(el: Element, prefix: string, index: number): string {
  const existing = el.getAttribute('data-vre-id');
  if (existing) return existing;
  const id = `vre-ux-${prefix}-${index + 1}`;
  try {
    el.setAttribute('data-vre-id', id);
  } catch {
    // Ignore readonly elements
  }
  return id;
}

function getAccessibleLabel(el: HTMLElement): string {
  try {
    const aria = el.getAttribute('aria-label')?.trim();
    if (aria) return aria;
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy && el.ownerDocument) {
      const ref = el.ownerDocument.getElementById(labelledBy);
      if (ref?.textContent?.trim()) return ref.textContent.trim();
    }
    const id = el.getAttribute('id');
    if (id && el.ownerDocument && ['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) {
      const label = el.ownerDocument.querySelector(`label[for="${escapeCssIdent(id)}"]`);
      if (label?.textContent?.trim()) return label.textContent.trim();
    }
    const parentLabel = el.closest('label');
    if (parentLabel?.textContent?.trim()) return parentLabel.textContent.trim();
    const title = el.getAttribute('title')?.trim();
    if (title) return title;
    const rawText = ((el as HTMLElement).innerText || el.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();
    if (rawText) return rawText.slice(0, 48);
    const alt = el.getAttribute('alt')?.trim();
    if (alt) return alt;
    const placeholder = el.getAttribute('placeholder')?.trim();
    if (placeholder) return placeholder;
  } catch {
    // Ignore malformed DOM
  }
  return '';
}

function hasExplicitLabel(el: HTMLElement): boolean {
  try {
    const aria = el.getAttribute('aria-label')?.trim();
    if (aria) return true;
    if (el.getAttribute('aria-labelledby')) return true;
    if (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName)) {
      const id = el.getAttribute('id');
      if (id && el.ownerDocument) {
        if (el.ownerDocument.querySelector(`label[for="${escapeCssIdent(id)}"]`)) return true;
      }
      if (el.closest('label')) return true;
      return false;
    }
    return Boolean((el.textContent || '').replace(/\s+/g, ' ').trim() || el.getAttribute('title')?.trim());
  } catch {
    return false;
  }
}

function modeValue(values: string[]): string | null {
  if (values.length === 0) return null;
  const counts = new Map<string, number>();
  for (const v of values) {
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  let best = values[0];
  let bestCount = 0;
  for (const [val, count] of counts.entries()) {
    if (count > bestCount) {
      best = val;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Pure consistency summarizer & optional drift patch generator (unit-testable).
 */
export function summarizeInventoryConsistency(
  category: UxComponentCategory,
  items: UxComponentItem[]
): { consistencyNote: string; items: UxComponentItem[] } {
  if (items.length === 0) {
    return { consistencyNote: 'None detected on this view', items };
  }

  const next = items.map((item) => ({ ...item }));

  if (category === 'buttons') {
    const radii = next.map((i) => i.borderRadius).filter(Boolean);
    const uniqueRadii = Array.from(new Set(radii));
    const targetRadius = modeValue(radii) || '8px';
    const smallTargets = next.filter((i) => i.height > 0 && i.height < MIN_TAP_TARGET_PX);
    for (const item of next) {
      if (!item.issue && item.height > 0 && item.height < MIN_TAP_TARGET_PX) {
        item.issue = `Compact tap target (${item.height}px < ${MIN_TAP_TARGET_PX}px)`;
        item.quickFix = {
          minHeight: `${MIN_TAP_TARGET_PX}px`,
          display: 'inline-flex',
          alignItems: 'center',
        };
      } else if (!item.issue && uniqueRadii.length >= 3 && item.borderRadius !== targetRadius) {
        item.issue = `Radius drift (${item.borderRadius} vs ${targetRadius})`;
        item.quickFix = { borderRadius: targetRadius };
      }
    }
    if (smallTargets.length > 0) {
      return {
        consistencyNote: `${smallTargets.length} compact target${smallTargets.length === 1 ? '' : 's'} (< ${MIN_TAP_TARGET_PX}px)`,
        items: next,
      };
    }
    if (uniqueRadii.length >= 3) {
      return {
        consistencyNote: `${uniqueRadii.length} distinct button radii — unify to ${targetRadius}`,
        items: next,
      };
    }
    return {
      consistencyNote: `Consistent radius (${uniqueRadii[0] || targetRadius})`,
      items: next,
    };
  }

  if (category === 'forms') {
    const unlabeled = next.filter((i) => !i.hasAccessibleName);
    const radii = Array.from(new Set(next.map((i) => i.borderRadius).filter(Boolean)));
    const targetRadius = modeValue(next.map((i) => i.borderRadius).filter(Boolean)) || '8px';
    for (const item of next) {
      if (!item.hasAccessibleName) {
        item.issue = 'Missing <label> or aria-label';
      } else if (radii.length >= 3 && item.borderRadius !== targetRadius) {
        item.issue = `Input radius drift (${item.borderRadius} vs ${targetRadius})`;
        item.quickFix = { borderRadius: targetRadius };
      }
    }
    if (unlabeled.length > 0) {
      return {
        consistencyNote: `${unlabeled.length} field${unlabeled.length === 1 ? '' : 's'} missing label`,
        items: next,
      };
    }
    return { consistencyNote: 'All inputs have accessible labels', items: next };
  }

  if (category === 'containers') {
    const radii = next.map((i) => i.borderRadius).filter(Boolean);
    const uniqueRadii = Array.from(new Set(radii));
    const targetRadius = modeValue(radii) || '12px';
    for (const item of next) {
      if (!item.issue && uniqueRadii.length >= 3 && item.borderRadius !== targetRadius) {
        item.issue = `Card radius drift (${item.borderRadius} vs ${targetRadius})`;
        item.quickFix = { borderRadius: targetRadius };
      }
    }
    return uniqueRadii.length >= 3
      ? {
          consistencyNote: `${uniqueRadii.length} corner styles — harmonize to ${targetRadius}`,
          items: next,
        }
      : {
          consistencyNote: `Uniform containers (${uniqueRadii[0] || 'flat'})`,
          items: next,
        };
  }

  if (category === 'feedback') {
    const silent = next.filter((i) => !i.hasAccessibleName && i.subtype === 'status');
    return silent.length > 0
      ? { consistencyNote: `${silent.length} status element(s) lack readable text`, items: next }
      : { consistencyNote: `${next.length} status/feedback cue${next.length === 1 ? '' : 's'} active`, items: next };
  }

  const unlabeledNav = next.filter((i) => !i.hasAccessibleName);
  return unlabeledNav.length > 0
    ? { consistencyNote: `${unlabeledNav.length} nav landmark(s) lack aria-label`, items: next }
    : { consistencyNote: 'Landmarks properly labelled', items: next };
}

/**
 * Pure heading hierarchy analyzer (unit-testable).
 */
export function analyzeHeadingOutline(
  raw: Array<{ level: number; text: string; vreId?: string }>
): { headings: UxHeadingNode[]; warnings: string[] } {
  const warnings: string[] = [];
  const headings: UxHeadingNode[] = [];
  let prevLevel = 0;
  let h1Count = 0;

  for (const h of raw) {
    if (h.level === 1) h1Count += 1;
    const node: UxHeadingNode = {
      level: h.level,
      text: h.text.trim() || `(empty h${h.level})`,
      vreId: h.vreId,
    };
    if (prevLevel > 0 && h.level > prevLevel + 1) {
      node.skippedFrom = prevLevel;
      warnings.push(`Heading jumps from H${prevLevel} to H${h.level} ("${node.text.slice(0, 32)}")`);
    }
    headings.push(node);
    prevLevel = h.level;
  }

  if (raw.length > 0 && h1Count === 0) {
    warnings.unshift('Missing top-level H1 heading');
  } else if (h1Count > 1) {
    warnings.unshift(`Multiple H1 headings detected (${h1Count})`);
  }

  return { headings, warnings };
}

/**
 * Pure user-flow inference builder from page landmarks, headings, buttons & forms.
 */
export function inferUserFlowSteps(input: {
  hasHeroHeading: boolean;
  heroText?: string;
  heroVreId?: string;
  navLinkCount: number;
  navVreId?: string;
  primaryCtaLabel?: string;
  primaryCtaVreId?: string;
  formFieldCount: number;
  formVreId?: string;
  feedbackCount: number;
  feedbackVreId?: string;
}): UxFlowStep[] {
  const steps: UxFlowStep[] = [];
  steps.push({
    order: 1,
    stage: 'Entry',
    title: input.hasHeroHeading ? `Orient via "${(input.heroText || 'Hero H1').slice(0, 36)}"` : 'Missing clear H1 entry headline',
    detail: input.hasHeroHeading
      ? 'Primary value proposition is declared cleanly.'
      : 'Add a single H1 so visitors immediately grasp the page purpose.',
    vreId: input.heroVreId,
    status: input.hasHeroHeading ? 'ok' : 'warn',
  });

  if (input.navLinkCount > 0) {
    steps.push({
      order: steps.length + 1,
      stage: 'Navigate',
      title: `Explore ${input.navLinkCount} navigation link${input.navLinkCount === 1 ? '' : 's'}`,
      detail:
        input.navLinkCount > 9
          ? 'High link density — consider grouping secondary links into a menu.'
          : 'Focused navigation count supports fast orientation.',
      vreId: input.navVreId,
      status: input.navLinkCount > 9 ? 'warn' : 'ok',
    });
  }

  steps.push({
    order: steps.length + 1,
    stage: 'Action',
    title: input.primaryCtaLabel
      ? `Trigger CTA: "${input.primaryCtaLabel.slice(0, 32)}"`
      : 'No prominent primary CTA detected',
    detail: input.primaryCtaLabel
      ? 'Users have a clear next action to move forward.'
      : 'Highlight one unmistakable primary button above the fold.',
    vreId: input.primaryCtaVreId,
    status: input.primaryCtaLabel ? 'ok' : 'warn',
  });

  if (input.formFieldCount > 0) {
    steps.push({
      order: steps.length + 1,
      stage: 'Input',
      title: `Complete ${input.formFieldCount} interactive field${input.formFieldCount === 1 ? '' : 's'}`,
      detail:
        input.formFieldCount > 6
          ? 'Long form — split into steps or trim optional fields.'
          : 'Manageable input friction for quick completion.',
      vreId: input.formVreId,
      status: input.formFieldCount > 6 ? 'warn' : 'ok',
    });
  }

  steps.push({
    order: steps.length + 1,
    stage: 'Confirm',
    title: input.feedbackCount > 0 ? `${input.feedbackCount} status/feedback cue(s) present` : 'No inline status/feedback region',
    detail:
      input.feedbackCount > 0
        ? 'Feedback cues help confirm user actions.'
        : 'Add toast/alert/loading states so actions never feel silent.',
    vreId: input.feedbackVreId,
    status: input.feedbackCount > 0 ? 'ok' : 'warn',
  });

  return steps;
}

/**
 * Live DOM Component Inventory scanner across the 5 interactive UX building blocks.
 */
export function scanComponentInventory(doc: Document): UxCategorySummary[] {
  const buckets: Record<UxComponentCategory, UxComponentItem[]> = {
    navigation: [],
    buttons: [],
    forms: [],
    containers: [],
    feedback: [],
  };

  // 1. Navigation
  const navEls = Array.from(
    doc.querySelectorAll<HTMLElement>(
      'nav, header, footer, [role="tablist"], [role="navigation"], [aria-label*="breadcrumb" i]'
    )
  ).filter((el) => !isMorphElement(el));
  navEls.slice(0, 14).forEach((el, idx) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 && r.height === 0) return;
    const tag = el.tagName.toLowerCase();
    const role = el.getAttribute('role') || '';
    const subtype =
      role === 'tablist'
        ? 'tabs'
        : tag === 'footer'
        ? 'footer'
        : tag === 'header'
        ? 'header'
        : (el.getAttribute('aria-label') || '').toLowerCase().includes('breadcrumb')
        ? 'breadcrumb'
        : 'nav';
    const links = el.querySelectorAll('a, button').length;
    const explicit = tag === 'nav' ? hasExplicitLabel(el) : true;
    buckets.navigation.push({
      vreId: ensureVreId(el, 'nav', idx),
      category: 'navigation',
      subtype,
      label: getAccessibleLabel(el) || `${subtype} (${links} items)`,
      tag,
      width: Math.round(r.width),
      height: Math.round(r.height),
      borderRadius: getComputedStyle(el).borderRadius || '0px',
      hasAccessibleName: explicit,
      issue: tag === 'nav' && !explicit ? 'Add aria-label to distinguish <nav>' : undefined,
    });
  });

  // 2. Buttons & prominent action links
  const btnEls = Array.from(
    doc.querySelectorAll<HTMLElement>('button, [role="button"], a[class*="btn"], a[class*="button"]')
  ).filter((el) => !isMorphElement(el));
  btnEls.slice(0, 24).forEach((el, idx) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const cs = getComputedStyle(el);
    const label = getAccessibleLabel(el);
    const hasName = hasExplicitLabel(el);
    buckets.buttons.push({
      vreId: ensureVreId(el, 'btn', idx),
      category: 'buttons',
      subtype: el.tagName.toLowerCase() === 'a' ? 'cta-link' : 'button',
      label: label || '(icon button)',
      tag: el.tagName.toLowerCase(),
      width: Math.round(r.width),
      height: Math.round(r.height),
      borderRadius: cs.borderRadius || '0px',
      hasAccessibleName: hasName,
      issue: !hasName ? 'Missing accessible text / aria-label' : undefined,
    });
  });

  // 3. Forms & Inputs
  const formEls = Array.from(
    doc.querySelectorAll<HTMLElement>(
      'input:not([type="hidden"]), select, textarea, [role="switch"], [role="checkbox"], [role="slider"]'
    )
  ).filter((el) => !isMorphElement(el));
  formEls.slice(0, 20).forEach((el, idx) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const input = el as HTMLInputElement;
    const subtype =
      el.getAttribute('role') ||
      (el.tagName === 'INPUT' ? input.type || 'text' : el.tagName.toLowerCase());
    const hasName = hasExplicitLabel(el);
    buckets.forms.push({
      vreId: ensureVreId(el, 'form', idx),
      category: 'forms',
      subtype,
      label: getAccessibleLabel(el) || subtype,
      tag: el.tagName.toLowerCase(),
      width: Math.round(r.width),
      height: Math.round(r.height),
      borderRadius: getComputedStyle(el).borderRadius || '0px',
      hasAccessibleName: hasName,
    });
  });

  // 4. Containers & Cards
  const containerEls = Array.from(
    doc.querySelectorAll<HTMLElement>(
      'article, dialog, [role="dialog"], details, table, [class*="card" i]'
    )
  ).filter((el) => !isMorphElement(el));
  const seenContainers = new Set<Element>();
  containerEls.slice(0, 18).forEach((el, idx) => {
    if (seenContainers.has(el)) return;
    seenContainers.add(el);
    const r = el.getBoundingClientRect();
    if (r.width < 80 || r.height < 40) return;
    const tag = el.tagName.toLowerCase();
    const subtype =
      tag === 'dialog' || el.getAttribute('role') === 'dialog'
        ? 'modal'
        : tag === 'details'
        ? 'accordion'
        : tag === 'table'
        ? 'table'
        : 'card';
    const cs = getComputedStyle(el);
    const heading = el.querySelector('h1,h2,h3,h4,summary')?.textContent?.trim();
    buckets.containers.push({
      vreId: ensureVreId(el, 'card', idx),
      category: 'containers',
      subtype,
      label: heading?.slice(0, 42) || `${subtype} (${Math.round(r.width)}×${Math.round(r.height)})`,
      tag,
      width: Math.round(r.width),
      height: Math.round(r.height),
      borderRadius: cs.borderRadius || '0px',
      hasAccessibleName: true,
    });
  });

  // 5. Feedback & Status
  const feedbackEls = Array.from(
    doc.querySelectorAll<HTMLElement>(
      '[role="alert"], [role="status"], [role="progressbar"], progress, [role="tooltip"], [class*="badge" i], [class*="toast" i]'
    )
  ).filter((el) => !isMorphElement(el));
  feedbackEls.slice(0, 16).forEach((el, idx) => {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const role = el.getAttribute('role') || '';
    const subtype =
      role === 'alert' || el.className.toString().toLowerCase().includes('toast')
        ? 'alert'
        : role === 'progressbar' || el.tagName === 'PROGRESS'
        ? 'progress'
        : role === 'tooltip'
        ? 'tooltip'
        : el.className.toString().toLowerCase().includes('badge')
        ? 'badge'
        : 'status';
    const label = getAccessibleLabel(el);
    buckets.feedback.push({
      vreId: ensureVreId(el, 'fb', idx),
      category: 'feedback',
      subtype,
      label: label || subtype,
      tag: el.tagName.toLowerCase(),
      width: Math.round(r.width),
      height: Math.round(r.height),
      borderRadius: getComputedStyle(el).borderRadius || '0px',
      hasAccessibleName: Boolean(label),
    });
  });

  return (['navigation', 'buttons', 'forms', 'containers', 'feedback'] as UxComponentCategory[]).map(
    (category) => {
      const { consistencyNote, items } = summarizeInventoryConsistency(category, buckets[category]);
      const meta = UX_CATEGORY_META[category];
      return {
        category,
        label: meta.label,
        description: meta.description,
        count: items.length,
        issuesCount: items.filter((i) => Boolean(i.issue)).length,
        fixableCount: items.filter((i) => Boolean(i.quickFix)).length,
        items,
        consistencyNote,
      };
    }
  );
}

/**
 * Live DOM UX Structure scanner: IA landmark tree, heading outline & primary user flow steps.
 */
export function scanUxStructure(doc: Document): UxStructureReport {
  const landmarkEls = Array.from(
    doc.querySelectorAll<HTMLElement>('header, nav, main, aside, footer')
  ).filter((el) => !isMorphElement(el));

  const uniqueLandmarkLinks = new Set<HTMLAnchorElement>();
  let primaryNavVreId: string | undefined;

  const iaNodes: UxIaNode[] = landmarkEls.slice(0, 12).map((el, idx) => {
    const landmark = el.tagName.toLowerCase();
    const vreId = ensureVreId(el, 'ia', idx);
    const allLandmarkLinks = Array.from(el.querySelectorAll<HTMLAnchorElement>('a[href]')).filter(
      (a) => !isMorphElement(a)
    );
    for (const a of allLandmarkLinks) uniqueLandmarkLinks.add(a);
    const links = allLandmarkLinks
      .slice(0, 8)
      .map((a) => ({
        label: (a.textContent || a.getAttribute('aria-label') || a.getAttribute('href') || '').trim().slice(0, 28),
        href: a.getAttribute('href') || '#',
      }))
      .filter((l) => Boolean(l.label));

    if (landmark === 'nav' && !primaryNavVreId) {
      primaryNavVreId = vreId;
    }

    return {
      vreId,
      landmark,
      label: getAccessibleLabel(el) || landmark,
      linksCount: allLandmarkLinks.length,
      children: links,
    };
  });
  const navLinkCount = uniqueLandmarkLinks.size;

  const rawHeadings = Array.from(doc.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'))
    .filter((el) => !isMorphElement(el))
    .slice(0, 28)
    .map((el, idx) => ({
      level: parseInt(el.tagName.slice(1), 10) || 2,
      text: (el.textContent || '').replace(/\s+/g, ' ').trim(),
      vreId: ensureVreId(el, 'h', idx),
    }));

  const { headings, warnings } = analyzeHeadingOutline(rawHeadings);

  const heroH1 = headings.find((h) => h.level === 1);
  const firstBtn = Array.from(doc.querySelectorAll<HTMLElement>('main button, section button, header button, button'))
    .filter((el) => !isMorphElement(el))
    .find((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 40 && r.height > 24 && Boolean(getAccessibleLabel(el));
    });
  const formFields = Array.from(
    doc.querySelectorAll<HTMLElement>('input:not([type="hidden"]), select, textarea')
  ).filter((el) => !isMorphElement(el));
  const feedbacks = Array.from(
    doc.querySelectorAll<HTMLElement>('[role="alert"], [role="status"], progress, [role="progressbar"]')
  ).filter((el) => !isMorphElement(el));

  const flowSteps = inferUserFlowSteps({
    hasHeroHeading: Boolean(heroH1),
    heroText: heroH1?.text,
    heroVreId: heroH1?.vreId,
    navLinkCount,
    navVreId: primaryNavVreId,
    primaryCtaLabel: firstBtn ? getAccessibleLabel(firstBtn) : undefined,
    primaryCtaVreId: firstBtn ? ensureVreId(firstBtn, 'cta', 0) : undefined,
    formFieldCount: formFields.length,
    formVreId: formFields[0] ? ensureVreId(formFields[0], 'fld', 0) : undefined,
    feedbackCount: feedbacks.length,
    feedbackVreId: feedbacks[0] ? ensureVreId(feedbacks[0], 'fbc', 0) : undefined,
  });

  const tree = buildIaTree(doc, headings, flowSteps);

  return {
    iaNodes,
    headings,
    headingWarnings: warnings,
    flowSteps,
    landmarkCount: iaNodes.length,
    navLinkCount,
    tree,
  };
}

/**
 * Pure helper to attach user flow stage markers onto IA tree nodes based on matching vreIds.
 */
export function attachFlowStagesToTree(
  nodes: UxIaTreeNode[],
  flowSteps: UxFlowStep[]
): UxIaTreeNode[] {
  const stageByVreId = new Map<string, Array<UxFlowStep['stage']>>();
  for (const step of flowSteps) {
    if (!step.vreId) continue;
    const list = stageByVreId.get(step.vreId) ?? [];
    if (!list.includes(step.stage)) list.push(step.stage);
    stageByVreId.set(step.vreId, list);
  }

  const walk = (node: UxIaTreeNode): UxIaTreeNode => {
    const children = node.children.map(walk);
    const ownStages = stageByVreId.get(node.vreId) ?? [];
    const childStages = children.flatMap((c) => c.flowStages);
    const combined = Array.from(new Set([...ownStages, ...childStages]));
    return {
      ...node,
      flowStages: combined,
      children,
    };
  };

  return nodes.map(walk);
}

/**
 * Builds a real hierarchical Information Architecture tree mapping page landmarks ->
 * nested sections -> heading hierarchy (H1-H6) -> mapped user flow stages.
 */
function buildIaTree(
  doc: Document,
  analyzedHeadings: UxHeadingNode[],
  flowSteps: UxFlowStep[]
): UxIaTreeNode[] {
  const skippedByVreId = new Map<string, number>();
  for (const h of analyzedHeadings) {
    if (h.vreId && h.skippedFrom) {
      skippedByVreId.set(h.vreId, h.skippedFrom);
    }
  }

  const isTopLandmark = (el: HTMLElement): boolean => {
    const parent = el.parentElement?.closest('header, nav, main, aside, footer');
    return !parent || isMorphElement(parent);
  };

  const rootEls = Array.from(
    doc.querySelectorAll<HTMLElement>('header, nav, main, aside, footer')
  )
    .filter((el) => !isMorphElement(el) && isTopLandmark(el))
    .slice(0, 10);

  let sectionCounter = 0;

  const mapNode = (el: HTMLElement, depth: number, idx: number): UxIaTreeNode | null => {
    const rect = safeRect(el);
    if (rect.width === 0 && rect.height === 0) return null;
    const tag = el.tagName.toLowerCase();
    const isLandmark = ['header', 'nav', 'main', 'aside', 'footer'].includes(tag);
    const vreId = ensureVreId(el, isLandmark ? 'ia' : 'sec', isLandmark ? idx : sectionCounter++);

    const links = Array.from(el.querySelectorAll('a[href]')).filter((n) => !isMorphElement(n));
    const buttons = Array.from(el.querySelectorAll('button, [role="button"]')).filter(
      (n) => !isMorphElement(n)
    );
    const inputs = Array.from(
      el.querySelectorAll('input:not([type="hidden"]), select, textarea')
    ).filter((n) => !isMorphElement(n));

    const children: UxIaTreeNode[] = [];

    // Direct/nested semantic sub-sections (max depth 2 to stay readable inside inspector)
    if (depth < 2) {
      const subEls = Array.from(
        el.querySelectorAll<HTMLElement>('section, article, nav, aside')
      ).filter((sub) => {
        if (isMorphElement(sub) || sub === el) return false;
        const nearestOwner = sub.parentElement?.closest('header, nav, main, section, article, aside, footer');
        return nearestOwner === el;
      });
      subEls.slice(0, 8).forEach((sub, sIdx) => {
        const mapped = mapNode(sub, depth + 1, sIdx);
        if (mapped) children.push(mapped);
      });
    }

    // Attach headings owned directly by this landmark/section (not already inside a nested child section)
    const ownedHeadings = Array.from(el.querySelectorAll<HTMLElement>('h1, h2, h3, h4, h5, h6'))
      .filter((h) => {
        if (isMorphElement(h)) return false;
        if (depth >= 2) return true;
        const nearestOwner = h.parentElement?.closest('header, nav, main, section, article, aside, footer');
        return nearestOwner === el;
      })
      .slice(0, 28);

    let hasWarning = false;
    ownedHeadings.forEach((h, hIdx) => {
      const hVreId = ensureVreId(h, 'h', hIdx);
      const level = parseInt(h.tagName.slice(1), 10) || 2;
      const skippedFrom = skippedByVreId.get(hVreId);
      if (skippedFrom) hasWarning = true;
      children.unshift({
        id: `node-${hVreId}`,
        vreId: hVreId,
        kind: 'heading',
        tag: `h${level}`,
        label: (h.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 52) || `(empty h${level})`,
        depth: depth + 1,
        headingLevel: level,
        skippedFrom,
        linksCount: 0,
        buttonsCount: 0,
        inputsCount: 0,
        weight: 1,
        flowStages: [],
        status: skippedFrom ? 'warn' : 'ok',
        children: [],
      });
    });

    const firstHeading = children.find((c) => c.kind === 'heading');
    const fallbackLabel =
      tag === 'header'
        ? 'Site Header'
        : tag === 'footer'
        ? 'Site Footer'
        : tag === 'main'
        ? 'Main Content'
        : tag === 'nav'
        ? 'Navigation'
        : tag === 'aside'
        ? 'Sidebar'
        : `${tag.charAt(0).toUpperCase()}${tag.slice(1)} ${idx + 1}`;
    const rawLabel =
      el.getAttribute('aria-label')?.trim() ||
      firstHeading?.label ||
      fallbackLabel;

    if (children.some((c) => c.status === 'warn')) hasWarning = true;
    const areaWeight = Math.max(1, Math.min(10, Math.round((rect.width * rect.height) / 60000) || 1));

    return {
      id: `node-${vreId}-${idx}`,
      vreId,
      kind: isLandmark ? 'landmark' : 'section',
      tag,
      label: rawLabel.slice(0, 48),
      depth,
      linksCount: links.length,
      buttonsCount: buttons.length,
      inputsCount: inputs.length,
      weight: areaWeight,
      flowStages: [],
      status: hasWarning ? 'warn' : 'ok',
      children,
    };
  };

  const built = rootEls
    .map((el, idx) => mapNode(el, 0, idx))
    .filter((n): n is UxIaTreeNode => Boolean(n));

  // If the page has no semantic landmarks at all, synthesize a fallback view from top-level sections/headings
  if (built.length === 0 && analyzedHeadings.length > 0) {
    return attachFlowStagesToTree(
      [
        {
          id: 'node-page-root',
          vreId: analyzedHeadings[0].vreId || '',
          kind: 'landmark',
          tag: 'body',
          label: 'Page Document',
          depth: 0,
          linksCount: doc.querySelectorAll('a[href]').length,
          buttonsCount: doc.querySelectorAll('button').length,
          inputsCount: doc.querySelectorAll('input:not([type="hidden"]), select, textarea').length,
          weight: 4,
          flowStages: [],
          status: analyzedHeadings.some((h) => Boolean(h.skippedFrom)) ? 'warn' : 'ok',
          children: analyzedHeadings.slice(0, 12).map((h, i) => ({
            id: `node-h-${i}`,
            vreId: h.vreId || '',
            kind: 'heading',
            tag: `h${h.level}`,
            label: h.text.slice(0, 52),
            depth: 1,
            headingLevel: h.level,
            skippedFrom: h.skippedFrom,
            linksCount: 0,
            buttonsCount: 0,
            inputsCount: 0,
            weight: 1,
            flowStages: [],
            status: h.skippedFrom ? 'warn' : 'ok',
            children: [],
          })),
        },
      ],
      flowSteps
    );
  }

  // Note: safeRadius kept referenced if future card stats expand
  void safeRadius;

  return attachFlowStagesToTree(built, flowSteps);
}

/**
 * Generates an AI-ready Markdown UI/UX checklist covering inventory drift, IA & flow.
 */
export function buildUxChecklistMarkdown(
  inventory: UxCategorySummary[],
  structure: UxStructureReport,
  pageUrl = ''
): string {
  const lines: string[] = [
    '# Morph UI/UX Architecture & Component Checklist',
    pageUrl ? `Page: ${pageUrl}` : '',
    '',
    '## Interactive Component Inventory',
  ].filter(Boolean);

  for (const cat of inventory) {
    lines.push(`- **${cat.label}** (${cat.count}): ${cat.consistencyNote}`);
    for (const item of cat.items.filter((i) => i.issue).slice(0, 5)) {
      lines.push(`  - [ ] Fix \`<${item.tag}>\` "${item.label}" — ${item.issue}`);
    }
  }

  lines.push('', '## UX Structure (IA & Heading Hierarchy)');
  lines.push(`- Landmarks mapped: ${structure.landmarkCount} · Nav links: ${structure.navLinkCount}`);
  for (const warn of structure.headingWarnings) {
    lines.push(`- [ ] ${warn}`);
  }
  if (structure.headings.length > 0) {
    lines.push('', '### Heading Map');
    for (const h of structure.headings.slice(0, 14)) {
      const indent = '  '.repeat(Math.max(0, h.level - 1));
      lines.push(`${indent}- H${h.level}: ${h.text}${h.skippedFrom ? ` *(jumped from H${h.skippedFrom})*` : ''}`);
    }
  }

  lines.push('', '## Primary User Flow');
  for (const step of structure.flowSteps) {
    lines.push(`${step.order}. [${step.status === 'ok' ? 'x' : ' '}] **${step.stage}** — ${step.title} (${step.detail})`);
  }

  return lines.join('\n');
}

export interface BuildAiUxJsonInput {
  url: string;
  title: string;
  viewport: { width: number; height: number };
  healthScore: number | null;
  contrastPass: number;
  contrastTotal: number;
  overflowCount: number;
  h1BodyRatio: number;
  auditIssues: Array<{
    id: string;
    severity: 'high' | 'medium' | 'low' | 'info';
    category: string;
    title: string;
    detail: string;
    vreId?: string;
    componentName?: string;
    quickFix?: Record<string, string>;
  }>;
  deepScan: AiUxJsonPrompt['deepScan'];
  inventory: UxCategorySummary[];
  structure: UxStructureReport;
}

/**
 * Generates a strictly structured AI-ready JSON prompt containing the full scanned
 * UI/UX analysis, IA tree, component inventory, user flow steps, and actionable checklist.
 */
export function buildAiUxJsonPrompt(input: BuildAiUxJsonInput): AiUxJsonPrompt {
  const checklist: AiUxJsonChecklistItem[] = [];

  for (const issue of input.auditIssues) {
    checklist.push({
      id: `audit-${issue.id}`,
      area: 'audit',
      severity: issue.severity === 'info' ? 'low' : issue.severity,
      title: issue.title,
      detail: issue.detail,
      targetLabel: issue.componentName,
      vreId: issue.vreId,
      quickFix: issue.quickFix,
    });
  }

  for (const cat of input.inventory) {
    for (const item of cat.items) {
      if (!item.issue) continue;
      checklist.push({
        id: `comp-${item.vreId}`,
        area: 'component',
        severity: item.issue.toLowerCase().includes('missing') ? 'high' : 'medium',
        title: `${cat.label}: ${item.issue}`,
        detail: `Update <${item.tag}> "${item.label}" (${item.width}x${item.height}px, radius ${item.borderRadius}).`,
        targetTag: item.tag,
        targetLabel: item.label,
        vreId: item.vreId,
        quickFix: item.quickFix,
      });
    }
  }

  for (let i = 0; i < input.structure.headingWarnings.length; i++) {
    checklist.push({
      id: `ia-heading-${i + 1}`,
      area: 'ia',
      severity: 'medium',
      title: input.structure.headingWarnings[i],
      detail: 'Maintain a clean single-H1 semantic heading ladder with zero skipped levels.',
    });
  }

  for (const step of input.structure.flowSteps) {
    if (step.status !== 'warn') continue;
    checklist.push({
      id: `flow-${step.order}`,
      area: 'flow',
      severity: step.stage === 'Entry' || step.stage === 'Action' ? 'high' : 'low',
      title: `User flow gap at ${step.stage}: ${step.title}`,
      detail: step.detail,
      vreId: step.vreId,
    });
  }

  if (input.deepScan) {
    if (input.deepScan.images.broken > 0) {
      checklist.push({
        id: 'img-broken',
        area: 'images',
        severity: 'high',
        title: `${input.deepScan.images.broken} broken image(s) detected`,
        detail: 'Replace broken asset URLs or add resilient SVG/CSS fallbacks.',
      });
    }
    if (input.deepScan.images.missingAlt > 0) {
      checklist.push({
        id: 'img-alt',
        area: 'images',
        severity: 'medium',
        title: `${input.deepScan.images.missingAlt} image(s) missing alt text`,
        detail: 'Add descriptive alt attributes or empty alt="" for purely decorative media.',
      });
    }
    if (!input.deepScan.seo.lang) {
      checklist.push({
        id: 'seo-lang',
        area: 'seo',
        severity: 'medium',
        title: 'Missing <html lang="..."> attribute',
        detail: 'Declare the primary document language for screen readers and search engines.',
      });
    }
    if (!input.deepScan.seo.hasDescription) {
      checklist.push({
        id: 'seo-desc',
        area: 'seo',
        severity: 'low',
        title: 'Missing meta description',
        detail: 'Add <meta name="description" content="..."> summarizing the page.',
      });
    }
  }

  const highCount = checklist.filter((c) => c.severity === 'high').length;
  const promptLines = [
    `Review and fix the ${checklist.length} UI/UX checklist item(s) (${highCount} high priority) scanned from "${input.title || input.url}" (${input.url || 'local page'}).`,
    `Preserve existing design tokens, brand voice, and working interactive handlers.`,
    `Fix in order: (1) high-severity accessibility, contrast, and broken-media issues, (2) component consistency drift & compact tap targets, (3) IA heading hierarchy & user-flow clarity.`,
  ];

  return {
    schema: 'morph.ux-analysis.v1',
    generatedAt: new Date().toISOString(),
    page: {
      url: input.url,
      title: input.title,
      viewport: input.viewport,
    },
    scores: {
      healthScore: input.healthScore,
      contrastPass: input.contrastPass,
      contrastTotal: input.contrastTotal,
      overflowCount: input.overflowCount,
      h1BodyRatio: input.h1BodyRatio,
    },
    deepScan: input.deepScan,
    componentInventory: input.inventory.map((c) => ({
      category: c.category,
      label: c.label,
      count: c.count,
      issuesCount: c.issuesCount,
      consistencyNote: c.consistencyNote,
    })),
    informationArchitecture: {
      landmarkCount: input.structure.landmarkCount,
      navLinkCount: input.structure.navLinkCount,
      headingWarnings: input.structure.headingWarnings,
      headings: input.structure.headings,
      tree: input.structure.tree ?? [],
    },
    userFlow: input.structure.flowSteps,
    checklist,
    aiPrompt: promptLines.join(' '),
  };
}
