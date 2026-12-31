import { MIN_TAP_TARGET_PX } from './auditStandards';

export type ResponsiveOverflowKind = 'overflow-x' | 'tap-target';

export interface ResponsiveOverflowFinding {
  vreId?: string;
  element: HTMLElement;
  kind: ResponsiveOverflowKind;
  overflowX: number;
  height: number;
  componentName: string;
  patch: Record<string, string>;
}

/**
 * Computes safe, minimal CSS fixes for horizontal overflow or cramped mobile tap targets.
 */
export function computeSafeResponsivePatch(info: {
  kind: ResponsiveOverflowKind;
  display?: string;
  flexDirection?: string;
  flexWrap?: string;
  paddingLeft?: number;
  paddingRight?: number;
  height?: number;
}): Record<string, string> {
  if (info.kind === 'tap-target') {
    if (info.display === 'inline') {
      return {
        minHeight: `${MIN_TAP_TARGET_PX}px`,
        display: 'inline-flex',
        alignItems: 'center',
      };
    }
    return { minHeight: `${MIN_TAP_TARGET_PX}px` };
  }

  const patch: Record<string, string> = {
    maxWidth: '100%',
    minWidth: '0',
    overflowWrap: 'anywhere',
  };

  const isFlex = info.display === 'flex' || info.display === 'inline-flex';
  const isRow = !info.flexDirection || info.flexDirection.startsWith('row');
  if (isFlex && isRow && info.flexWrap !== 'wrap') {
    patch.flexWrap = 'wrap';
  }

  if (typeof info.paddingLeft === 'number' && info.paddingLeft >= 24) {
    patch.paddingLeft = '12px';
  }
  if (typeof info.paddingRight === 'number' && info.paddingRight >= 24) {
    patch.paddingRight = '12px';
  }

  return patch;
}

function isMorphElement(el: Element): boolean {
  if (el.id === 'visual-react-editor-root') return true;
  if (el.closest('#visual-react-editor-root')) return true;
  if (el.closest('[data-morph-ignore="true"]')) return true;
  return false;
}

function inferLabel(el: HTMLElement): string {
  const explicit = el.getAttribute('data-morph-component');
  if (explicit) return explicit;
  const tag = el.tagName.toLowerCase();
  if (el.id) return `${tag}#${el.id}`;
  return tag;
}

/**
 * Scans the live document for visible horizontal overflows or cramped interactive controls.
 * Intended to run debounced in responsive viewport modes (`mobile` / `tablet`).
 */
export function scanResponsiveOverflows(
  doc: Document = document,
  win: Window = window,
  maxResults = 16
): ResponsiveOverflowFinding[] {
  const findings: ResponsiveOverflowFinding[] = [];
  const seen = new Set<HTMLElement>();
  const body = doc.body;
  if (!body) return findings;

  const candidates = body.querySelectorAll<HTMLElement>(
    'section, article, main, header, nav, div, ul, ol, table, pre, code, button, a, input, select'
  );

  const limit = Math.min(candidates.length, 320);
  for (let i = 0; i < limit && findings.length < maxResults; i++) {
    const el = candidates[i];
    if (seen.has(el) || isMorphElement(el)) continue;

    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;

    const rect = el.getBoundingClientRect?.();
    if (!rect || rect.width <= 0 || rect.height <= 0) continue;

    const overflowX = el.scrollWidth - el.clientWidth;
    const isScrollableContainer = cs.overflowX === 'auto' || cs.overflowX === 'scroll';

    if (!isScrollableContainer && el.clientWidth > 0 && overflowX > 2) {
      seen.add(el);
      findings.push({
        vreId: el.getAttribute('data-vre-id') || undefined,
        element: el,
        kind: 'overflow-x',
        overflowX: Math.round(overflowX),
        height: Math.round(rect.height),
        componentName: inferLabel(el),
        patch: computeSafeResponsivePatch({
          kind: 'overflow-x',
          display: cs.display,
          flexDirection: cs.flexDirection,
          flexWrap: cs.flexWrap,
          paddingLeft: parseFloat(cs.paddingLeft) || 0,
          paddingRight: parseFloat(cs.paddingRight) || 0,
        }),
      });
      continue;
    }

    const tag = el.tagName.toLowerCase();
    const isInteractive = tag === 'button' || el.getAttribute('role') === 'button';
    if (isInteractive && rect.height > 0 && rect.height < MIN_TAP_TARGET_PX) {
      seen.add(el);
      findings.push({
        vreId: el.getAttribute('data-vre-id') || undefined,
        element: el,
        kind: 'tap-target',
        overflowX: 0,
        height: Math.round(rect.height),
        componentName: inferLabel(el),
        patch: computeSafeResponsivePatch({
          kind: 'tap-target',
          display: cs.display,
          height: rect.height,
        }),
      });
    }
  }

  return findings;
}

export interface MobileReflowRule {
  vreId?: string;
  componentName: string;
  kind: 'overflow-x' | 'crushed-grid' | 'tap-target';
  cssOverrides: Record<string, string>;
  tailwindClasses: string[];
}

function countGridColumns(template: string): number {
  const trimmed = (template || '').trim();
  if (!trimmed || trimmed === 'none') return 0;
  const repeatMatch = trimmed.match(/repeat\(\s*(\d+)\s*,/i);
  if (repeatMatch) return Number(repeatMatch[1]) || 0;
  return trimmed.split(/\s+/).filter((tok) => tok && tok !== '/').length;
}

/**
 * Generates a single undoable batch of responsive mobile reflow rules (`grid-cols-1`,
 * `flex-col`, overflow clamp, tap targets) for `390px` Mobile previews.
 */
export function buildMobileReflowPlan(
  doc: Document = document,
  win: Window = window,
  maxResults = 16
): MobileReflowRule[] {
  const rules: MobileReflowRule[] = [];
  const seen = new Set<HTMLElement>();
  const body = doc.body;
  if (!body) return rules;

  const candidates = body.querySelectorAll<HTMLElement>(
    'section, article, main, header, nav, div, ul, ol, table, pre, code, button, a'
  );
  const limit = Math.min(candidates.length, 320);

  for (let i = 0; i < limit && rules.length < maxResults; i++) {
    const el = candidates[i];
    if (seen.has(el) || isMorphElement(el)) continue;

    const cs = win.getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.opacity === '0') continue;

    const rect = el.getBoundingClientRect?.();
    if (!rect || rect.width <= 0 || rect.height <= 0) continue;

    // 1. Crushed multi-column grid on narrow mobile viewport
    if (cs.display === 'grid' || cs.display === 'inline-grid') {
      const colCount = countGridColumns(cs.gridTemplateColumns);
      if (colCount >= 2 && rect.width <= 460) {
        seen.add(el);
        rules.push({
          vreId: el.getAttribute('data-vre-id') || undefined,
          componentName: inferLabel(el),
          kind: 'crushed-grid',
          cssOverrides: {
            gridTemplateColumns: 'minmax(0, 1fr)',
            gap: '16px',
            maxWidth: '100%',
            minWidth: '0',
          },
          tailwindClasses: ['grid-cols-1', 'gap-4', 'max-w-full', 'min-w-0'],
        });
        continue;
      }
    }

    // 2. Horizontal overflow clamp (and stack cramped flex rows)
    const overflowX = el.scrollWidth - el.clientWidth;
    const isScrollableContainer = cs.overflowX === 'auto' || cs.overflowX === 'scroll';
    if (!isScrollableContainer && el.clientWidth > 0 && overflowX > 2) {
      seen.add(el);
      const isFlexRow =
        (cs.display === 'flex' || cs.display === 'inline-flex') &&
        (!cs.flexDirection || cs.flexDirection.startsWith('row'));
      const cssOverrides = computeSafeResponsivePatch({
        kind: 'overflow-x',
        display: cs.display,
        flexDirection: cs.flexDirection,
        flexWrap: cs.flexWrap,
        paddingLeft: parseFloat(cs.paddingLeft) || 0,
        paddingRight: parseFloat(cs.paddingRight) || 0,
      });
      if (isFlexRow) {
        cssOverrides.flexDirection = 'column';
      }
      rules.push({
        vreId: el.getAttribute('data-vre-id') || undefined,
        componentName: inferLabel(el),
        kind: 'overflow-x',
        cssOverrides,
        tailwindClasses: isFlexRow
          ? ['flex-col', 'max-w-full', 'min-w-0', 'break-words']
          : ['max-w-full', 'min-w-0', 'break-words'],
      });
      continue;
    }

    // 3. Cramped interactive tap target
    const tag = el.tagName.toLowerCase();
    if ((tag === 'button' || el.getAttribute('role') === 'button') && rect.height < MIN_TAP_TARGET_PX) {
      seen.add(el);
      rules.push({
        vreId: el.getAttribute('data-vre-id') || undefined,
        componentName: inferLabel(el),
        kind: 'tap-target',
        cssOverrides: computeSafeResponsivePatch({
          kind: 'tap-target',
          display: cs.display,
          height: rect.height,
        }),
        tailwindClasses: ['min-h-[44px]'],
      });
    }
  }

  return rules;
}
