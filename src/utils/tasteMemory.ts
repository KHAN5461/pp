export type TasteDensity = 'compact' | 'balanced' | 'airy';
export type TasteCorners = 'sharp' | 'rounded' | 'pill';
export type TasteSurface = 'flat' | 'tonal' | 'bordered';

export interface RejectedTastePattern {
  pattern: string;
  properties: string[];
  label: string;
  count: number;
  updatedAt: number;
}

export interface PassiveTasteProfile {
  hostname: string;
  density: TasteDensity;
  corners: TasteCorners;
  surface: TasteSurface;
  dismissedRuleIds: string[];
  rejectedPatterns?: RejectedTastePattern[];
  samples: {
    density: Record<TasteDensity, number>;
    corners: Record<TasteCorners, number>;
    surface: Record<TasteSurface, number>;
  };
  updatedAt: number;
}

export type TasteSignal =
  | { kind: 'styles'; styles: Record<string, string> }
  | { kind: 'dismiss-rule'; ruleId: string }
  | { kind: 'reject-styles'; styles: Record<string, string>; label?: string };

const STORAGE_PREFIX = 'morph_passive_taste:';
const MAX_DISMISSED = 30;
const MAX_REJECTED_PATTERNS = 12;
const memoryFallback = new Map<string, PassiveTasteProfile>();

export function createEmptyTasteProfile(hostname: string): PassiveTasteProfile {
  return {
    hostname: hostname.trim().toLowerCase() || 'local',
    density: 'balanced',
    corners: 'rounded',
    surface: 'tonal',
    dismissedRuleIds: [],
    rejectedPatterns: [],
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

function toKebab(prop: string): string {
  return prop.replace(/([a-z])([A-Z])/g, '$1-$2').toLowerCase();
}

export function describeRejectedStylePattern(
  styles: Record<string, string>,
  fallbackLabel?: string
): { pattern: string; label: string; properties: string[] } {
  const entries = Object.entries(styles || {}).filter(([, v]) => String(v ?? '').trim().length > 0);
  const properties = entries.map(([k]) => toKebab(k));

  const inferred = inferTasteFromStyles(styles);
  if (entries.length === 1) {
    const [k, v] = entries[0];
    const kebab = toKebab(k);
    const shortVal = String(v).length > 18 ? `${String(v).slice(0, 17)}…` : String(v);
    return {
      pattern: `${kebab}:${String(v).toLowerCase().trim()}`,
      label: `${kebab}: ${shortVal}`,
      properties,
    };
  }

  if (inferred.corners && (styles.borderRadius !== undefined)) {
    return {
      pattern: `corners:${inferred.corners}`,
      label: `${inferred.corners} corners`,
      properties,
    };
  }

  if (inferred.density && (styles.padding !== undefined || styles.paddingTop !== undefined || styles.gap !== undefined)) {
    return {
      pattern: `density:${inferred.density}`,
      label: `${inferred.density} spacing`,
      properties,
    };
  }

  if (inferred.surface && (styles.backgroundColor !== undefined || styles.borderWidth !== undefined || styles.boxShadow !== undefined)) {
    return {
      pattern: `surface:${inferred.surface}`,
      label: `${inferred.surface} surfaces`,
      properties,
    };
  }

  if (properties.length > 0) {
    const primary = properties[0];
    const extra = properties.length > 1 ? ` (+${properties.length - 1})` : '';
    return {
      pattern: properties.slice(0, 2).sort().join('+'),
      label: fallbackLabel?.trim() || `${primary}${extra}`,
      properties,
    };
  }

  const cleanFallback = fallbackLabel?.trim() || 'that style tweak';
  return {
    pattern: cleanFallback.toLowerCase(),
    label: cleanFallback,
    properties: [],
  };
}

export function applyTasteSignal(
  profile: PassiveTasteProfile,
  signal: TasteSignal
): PassiveTasteProfile {
  const next: PassiveTasteProfile = {
    ...profile,
    dismissedRuleIds: profile.dismissedRuleIds.slice(),
    rejectedPatterns: (profile.rejectedPatterns ?? []).map((p) => ({
      ...p,
      properties: p.properties.slice(),
    })),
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

  if (signal.kind === 'reject-styles') {
    const desc = describeRejectedStylePattern(signal.styles, signal.label);
    const list = next.rejectedPatterns ?? [];
    const existing = list.find((p) => p.pattern === desc.pattern);
    const updatedItem: RejectedTastePattern = existing
      ? {
          ...existing,
          count: existing.count + 1,
          label: desc.label,
          properties: Array.from(new Set([...existing.properties, ...desc.properties])),
          updatedAt: Date.now(),
        }
      : {
          pattern: desc.pattern,
          properties: desc.properties,
          label: desc.label,
          count: 1,
          updatedAt: Date.now(),
        };
    next.rejectedPatterns = [
      updatedItem,
      ...list.filter((p) => p.pattern !== desc.pattern),
    ].slice(0, MAX_REJECTED_PATTERNS);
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
        return {
          ...stored,
          rejectedPatterns: Array.isArray(stored.rejectedPatterns) ? stored.rejectedPatterns : [],
        };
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
  const rejected = profile.rejectedPatterns ?? [];
  if (rejected.length > 0) {
    const items = rejected.slice(0, 6).map((p) => p.label).join(', ');
    lines.push(`Avoid repeating recently undone/rejected style patterns: ${items}.`);
  }
  if (profile.dismissedRuleIds.length > 0) {
    lines.push(
      `Avoid repeating previously dismissed critique rules: ${profile.dismissedRuleIds.slice(0, 10).join(', ')}.`
    );
  }
  return lines.join('\n');
}
