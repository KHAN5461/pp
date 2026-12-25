export type TasteDensity = 'compact' | 'balanced' | 'airy';
export type TasteCorners = 'sharp' | 'rounded' | 'pill';
export type TasteSurface = 'flat' | 'tonal' | 'bordered';

export interface PassiveTasteProfile {
  hostname: string;
  density: TasteDensity;
  corners: TasteCorners;
  surface: TasteSurface;
  dismissedRuleIds: string[];
  samples: {
    density: Record<TasteDensity, number>;
    corners: Record<TasteCorners, number>;
    surface: Record<TasteSurface, number>;
  };
  updatedAt: number;
}

export type TasteSignal =
  | { kind: 'styles'; styles: Record<string, string> }
  | { kind: 'dismiss-rule'; ruleId: string };

const STORAGE_PREFIX = 'morph_passive_taste:';
const MAX_DISMISSED = 30;
const memoryFallback = new Map<string, PassiveTasteProfile>();

export function createEmptyTasteProfile(hostname: string): PassiveTasteProfile {
  return {
    hostname: hostname.trim().toLowerCase() || 'local',
    density: 'balanced',
    corners: 'rounded',
    surface: 'tonal',
    dismissedRuleIds: [],
    samples: {
      density: { compact: 0, balanced: 0, airy: 0 },
      corners: { sharp: 0, rounded: 0, pill: 0 },
      surface: { flat: 0, tonal: 0, bordered: 0 },
    },
    updatedAt: Date.now(),
  };
}

function dominantKey<T extends string>(counts: Record<T, number>, fallback: T): T {
  let best = fallback;
  let bestCount = -1;
  for (const [k, v] of Object.entries(counts) as Array<[T, number]>) {
    if (v > bestCount) {
      best = k;
      bestCount = v;
    }
  }
  return bestCount > 0 ? best : fallback;
}

export function inferTasteFromStyles(
  styles: Record<string, string>
): { density?: TasteDensity; corners?: TasteCorners; surface?: TasteSurface } {
  const out: { density?: TasteDensity; corners?: TasteCorners; surface?: TasteSurface } = {};

  const padRaw = styles.padding || styles.paddingTop || styles.gap || '';
  const padPx = parseFloat(padRaw);
  if (Number.isFinite(padPx)) {
    if (padPx <= 10) out.density = 'compact';
    else if (padPx <= 18) out.density = 'balanced';
    else out.density = 'airy';
  }

  const radRaw = styles.borderRadius || '';
  const radPx = parseFloat(radRaw);
  if (Number.isFinite(radPx)) {
    if (radPx <= 4) out.corners = 'sharp';
    else if (radPx >= 999 || radPx >= 32) out.corners = 'pill';
    else out.corners = 'rounded';
  }

  if (styles.borderWidth && parseFloat(styles.borderWidth) > 0) {
    out.surface = 'bordered';
  } else if (styles.boxShadow === 'none' && !styles.backgroundColor) {
    out.surface = 'flat';
  } else if (styles.backgroundColor) {
    out.surface = 'tonal';
  }

  return out;
}

export function applyTasteSignal(
  profile: PassiveTasteProfile,
  signal: TasteSignal
): PassiveTasteProfile {
  const next: PassiveTasteProfile = {
    ...profile,
    dismissedRuleIds: profile.dismissedRuleIds.slice(),
    samples: {
      density: { ...profile.samples.density },
      corners: { ...profile.samples.corners },
      surface: { ...profile.samples.surface },
    },
    updatedAt: Date.now(),
  };

  if (signal.kind === 'dismiss-rule') {
    const id = signal.ruleId.trim();
    if (id) {
      next.dismissedRuleIds = [
        id,
        ...next.dismissedRuleIds.filter((r) => r !== id),
      ].slice(0, MAX_DISMISSED);
    }
    return next;
  }

  const inferred = inferTasteFromStyles(signal.styles);
  if (inferred.density) {
    next.samples.density[inferred.density] += 1;
    next.density = dominantKey(next.samples.density, next.density);
  }
  if (inferred.corners) {
    next.samples.corners[inferred.corners] += 1;
    next.corners = dominantKey(next.samples.corners, next.corners);
  }
  if (inferred.surface) {
    next.samples.surface[inferred.surface] += 1;
    next.surface = dominantKey(next.samples.surface, next.surface);
  }
  return next;
}

export async function loadTasteProfile(hostname: string): Promise<PassiveTasteProfile> {
  const host = hostname.trim().toLowerCase() || 'local';
  const key = `${STORAGE_PREFIX}${host}`;

  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local?.get) {
      const data = await chrome.storage.local.get(key);
      const stored = data?.[key] as PassiveTasteProfile | undefined;
      if (stored && typeof stored.hostname === 'string' && stored.samples) {
        return stored;
      }
    }
  } catch {
    // Fall through to memory/default
  }

  return memoryFallback.get(key) ?? createEmptyTasteProfile(host);
}

export async function recordTasteSignal(
  hostname: string,
  signal: TasteSignal
): Promise<PassiveTasteProfile> {
  const host = hostname.trim().toLowerCase() || 'local';
  const key = `${STORAGE_PREFIX}${host}`;
  const current = await loadTasteProfile(host);
  const updated = applyTasteSignal(current, signal);
  memoryFallback.set(key, updated);

  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local?.set) {
      await chrome.storage.local.set({ [key]: updated });
    }
  } catch {
    // Ignore storage quota errors
  }

  return updated;
}

export function formatTastePrompt(profile: PassiveTasteProfile | null | undefined): string {
  if (!profile) return '';
  const totalSamples =
    profile.samples.density.compact +
    profile.samples.density.balanced +
    profile.samples.density.airy +
    profile.samples.corners.sharp +
    profile.samples.corners.rounded +
    profile.samples.corners.pill +
    profile.samples.surface.flat +
    profile.samples.surface.tonal +
    profile.samples.surface.bordered;

  const lines: string[] = [];
  if (totalSamples > 0) {
    lines.push(
      `User Taste Preferences (${profile.hostname}): density=${profile.density}, corners=${profile.corners}, surface=${profile.surface}.`
    );
  }
  if (profile.dismissedRuleIds.length > 0) {
    lines.push(
      `Avoid repeating previously dismissed critique rules: ${profile.dismissedRuleIds.slice(0, 10).join(', ')}.`
    );
  }
  return lines.join('\n');
}
