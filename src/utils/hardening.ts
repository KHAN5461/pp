export type MorphEnvironmentKind = 'local' | 'staging' | 'prod';

export interface MorphEnvironmentInfo {
  kind: MorphEnvironmentKind;
  label: 'LOCAL' | 'STAGING' | 'PROD';
  dotClass: string;
  badgeClass: string;
}

/**
 * Computes a safe targetOrigin for `window.postMessage` between MAIN world
 * (`page-bridge.ts`) and ISOLATED world (`content.js`).
 */
export function getSafePostMessageOrigin(origin?: string): string {
  const raw =
    origin !== undefined
      ? origin
      : typeof window !== 'undefined' && window.location
        ? window.location.origin
        : '';
  return raw && raw !== 'null' ? raw : '*';
}

/**
 * Validates that proxied MV3 AI requests strictly target Google's Generative Language API.
 */
export function isAllowedGeminiProxyUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'https:' && parsed.hostname === 'generativelanguage.googleapis.com';
  } catch {
    return false;
  }
}

export interface ElementFlashRecord {
  prev: string;
  timer: number;
}

/**
 * Creates a race-safe element outline flasher backed by a `WeakMap`.
 * Repeated flashes while active cancel the previous timer and preserve
 * the original `prev` outline so elements never get stuck with a green border.
 */
export function createElementFlasher(options?: {
  durationMs?: number;
  outlineValue?: string;
  shouldSkip?: (el: HTMLElement) => boolean;
  setTimer?: (fn: () => void, ms: number) => number;
  clearTimer?: (id: number) => void;
}) {
  const durationMs = options?.durationMs ?? 240;
  const outlineValue = options?.outlineValue ?? '2px solid rgba(16, 185, 129, 0.85)';
  const shouldSkip = options?.shouldSkip ?? (() => false);
  const setTimer =
    options?.setTimer ?? ((fn: () => void, ms: number) => window.setTimeout(fn, ms));
  const clearTimer = options?.clearTimer ?? ((id: number) => window.clearTimeout(id));

  const stateMap = new WeakMap<HTMLElement, ElementFlashRecord>();

  const flash = (el: HTMLElement): void => {
    if (shouldSkip(el)) return;
    const existing = stateMap.get(el);
    const prev = existing ? existing.prev : el.style.outline;
    if (existing) {
      clearTimer(existing.timer);
    }
    el.style.outline = outlineValue;
    const timer = setTimer(() => {
      el.style.outline = prev;
      stateMap.delete(el);
    }, durationMs);
    stateMap.set(el, { prev, timer });
  };

  return {
    flash,
    hasActiveFlash: (el: HTMLElement) => stateMap.has(el),
  };
}

/**
 * Classifies a host into LOCAL (amber), STAGING (blue), or PROD (red)
 * so developers always know which environment they are inspecting or editing.
 */
export function classifyEnvironmentHost(rawHostname?: string): MorphEnvironmentInfo {
  const host = (
    rawHostname !== undefined
      ? rawHostname
      : typeof window !== 'undefined' && window.location
        ? window.location.hostname
        : ''
  )
    .trim()
    .toLowerCase();

  if (
    !host ||
    host === 'localhost' ||
    host === '127.0.0.1' ||
    host === '::1' ||
    host === '0.0.0.0' ||
    host.endsWith('.local') ||
    host.endsWith('.localhost')
  ) {
    return {
      kind: 'local',
      label: 'LOCAL',
      dotClass: 'bg-amber-400',
      badgeClass: 'bg-amber-500/12 text-amber-400 border-amber-500/25',
    };
  }

  if (
    /(^|[.-])(staging|stage|preview|dev|qa|sandbox|test)([.-]|$)/.test(host) ||
    host.endsWith('.netlify.app') ||
    host.endsWith('.vercel.app') ||
    host.endsWith('.pages.dev') ||
    host.endsWith('.run.app')
  ) {
    return {
      kind: 'staging',
      label: 'STAGING',
      dotClass: 'bg-[#3B82F6]',
      badgeClass: 'bg-[#3B82F6]/12 text-[#60A5FA] border-[#3B82F6]/25',
    };
  }

  return {
    kind: 'prod',
    label: 'PROD',
    dotClass: 'bg-rose-500',
    badgeClass: 'bg-rose-500/12 text-rose-400 border-rose-500/25',
  };
}

/**
 * One-time guard check for MAIN-world page-bridge injection.
 */
export function shouldBootstrapPageBridge(target: Record<string, unknown>, version = 1): boolean {
  if (target.__MORPH_BRIDGE_VERSION__ === version) return false;
  target.__MORPH_BRIDGE_VERSION__ = version;
  return true;
}
