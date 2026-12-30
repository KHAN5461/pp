import { useCallback, useEffect, useRef, useState } from 'react';
import { safeQueryVreElement } from '../../core/dom/domHelpers';
import { parseCssColor } from '../../utils/companionCritique';

export interface HmrExpectation {
  id: string;
  vreId?: string;
  selector?: string;
  expectedStyles?: Record<string, string>;
  expectedText?: string;
  status: 'pending-hmr' | 'verified';
  registeredAt: number;
  verifiedAt?: number;
}

function normalizeStyleValue(raw: string): string {
  return (raw || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function valuesMatch(actual: string, expected: string): boolean {
  const a = normalizeStyleValue(actual);
  const b = normalizeStyleValue(expected);
  if (!a || !b) return false;
  if (a === b) return true;
  if (b.startsWith('var(')) {
    const fallback = b.match(/,\s*([^)]+)\)$/)?.[1]?.trim();
    if (fallback && valuesMatch(actual, fallback)) return true;
  }
  const pxA = a.match(/^(-?\d+(?:\.\d+)?)px$/);
  const pxB = b.match(/^(-?\d+(?:\.\d+)?)px$/);
  if (pxA && pxB && Math.abs(Number(pxA[1]) - Number(pxB[1])) <= 1) return true;

  const colA = parseCssColor(actual);
  const colB = parseCssColor(expected);
  if (colA && colB) {
    return (
      Math.abs(colA.r - colB.r) <= 4 &&
      Math.abs(colA.g - colB.g) <= 4 &&
      Math.abs(colA.b - colB.b) <= 4
    );
  }
  return false;
}

function camelToKebab(prop: string): string {
  return prop.replace(/([A-Z])/g, '-$1').toLowerCase();
}

export function checkExpectationAgainstElement(
  el: HTMLElement | null,
  exp: HmrExpectation
): boolean {
  if (!el || typeof getComputedStyle !== 'function') return false;
  if (exp.expectedText !== undefined) {
    const actualText = (el.textContent || '').trim();
    if (actualText !== exp.expectedText.trim()) return false;
  }
  if (exp.expectedStyles && Object.keys(exp.expectedStyles).length > 0) {
    const cs = getComputedStyle(el);
    for (const [prop, expected] of Object.entries(exp.expectedStyles)) {
      const actual = cs.getPropertyValue(camelToKebab(prop));
      if (!valuesMatch(actual, expected)) return false;
    }
  }
  return true;
}

/**
 * Watches `document.body` via a debounced `MutationObserver` and flips applied
 * Companion/Fix List edits from `pending-hmr` to `verified` once HMR updates the DOM.
 */
export function useHmrVerifier(onVerified?: (ids: string[]) => void) {
  const [expectations, setExpectations] = useState<Record<string, HmrExpectation>>({});
  const expRef = useRef(expectations);
  expRef.current = expectations;
  const onVerifiedRef = useRef(onVerified);
  onVerifiedRef.current = onVerified;

  const registerExpectation = useCallback(
    (entry: Omit<HmrExpectation, 'status' | 'registeredAt' | 'verifiedAt'>) => {
      if (!entry.expectedStyles && entry.expectedText === undefined) return;
      setExpectations((prev) => ({
        ...prev,
        [entry.id]: {
          ...entry,
          status: 'pending-hmr',
          registeredAt: Date.now(),
        },
      }));
    },
    []
  );

  const clearExpectations = useCallback(() => {
    setExpectations({});
  }, []);

  const getStatus = useCallback(
    (id: string): 'pending-hmr' | 'verified' | undefined => expectations[id]?.status,
    [expectations]
  );

  const hasPending = Object.values(expectations).some((e) => e.status === 'pending-hmr');

  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return;
    if (!hasPending) return;

    let timer: number | null = null;
    const verifyPending = () => {
      const current = Object.values(expRef.current).filter((e) => e.status === 'pending-hmr');
      if (current.length === 0) return;
      const verifiedIds: string[] = [];

      for (const exp of current) {
        const el = exp.vreId
          ? safeQueryVreElement(exp.vreId)
          : exp.selector
            ? document.querySelector<HTMLElement>(exp.selector)
            : null;
        if (checkExpectationAgainstElement(el, exp)) {
          verifiedIds.push(exp.id);
        }
      }

      if (verifiedIds.length > 0) {
        const now = Date.now();
        setExpectations((prev) => {
          const next = { ...prev };
          for (const id of verifiedIds) {
            if (next[id]) {
              next[id] = { ...next[id], status: 'verified', verifiedAt: now };
            }
          }
          return next;
        });
        onVerifiedRef.current?.(verifiedIds);
      }
    };

    const observer = new MutationObserver((mutations) => {
      const meaningful = mutations.some((m) => {
        const target = m.target as HTMLElement | null;
        if (target?.closest?.('[data-morph-ignore="true"]')) return false;
        return m.type === 'childList' || m.type === 'characterData' || m.attributeName === 'class' || m.attributeName === 'style';
      });
      if (!meaningful) return;
      if (timer !== null) window.clearTimeout(timer);
      timer = window.setTimeout(verifyPending, 350);
    });

    observer.observe(document.body, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class', 'style'],
    });

    return () => {
      observer.disconnect();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [hasPending]);

  return {
    expectations,
    registerExpectation,
    clearExpectations,
    getStatus,
  };
}
