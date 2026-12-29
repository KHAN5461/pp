import type { VisualScanSnapshot } from '../../types/editor';

const TOKEN_BASELINE_STORAGE_PREFIX = 'morph_brand_snapshot:';
const BRAND_BASELINE_TEXT_PREFIX = 'morph_brand_baseline:';

export interface BrandTokenBaseline {
  hostname: string;
  colors: string[];
  fonts: string[];
  radii: string[];
  spacing: string[];
  savedAt: number;
}

export interface BrandTokenDriftReport {
  baseline: BrandTokenBaseline;
  newColors: string[];
  missingColors: string[];
  newFonts: string[];
  newRadii: string[];
  driftCount: number;
  hasDrift: boolean;
  summary: string;
}

export function extractHostname(url: string): string {
  try {
    const parsed = new URL(url);
    return parsed.hostname || 'local';
  } catch {
    return typeof window !== 'undefined' && window.location?.hostname
      ? window.location.hostname
      : 'local';
  }
}

function normalizeColor(raw: string): string {
  return raw.trim().toLowerCase();
}

function normalizeFont(raw: string): string {
  return raw.replace(/["']/g, '').split(',')[0].trim();
}

function uniqueSorted(values: string[]): string[] {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

export function buildBrandBaseline(snapshot: VisualScanSnapshot): BrandTokenBaseline {
  const hostname = extractHostname(snapshot.url);
  const colors = uniqueSorted(snapshot.palette.map((c) => normalizeColor(c.hex)));
  const rawFonts = [
    ...(snapshot.loadedFonts?.map((f) => f.family) ?? []),
    ...(snapshot.assets?.fonts ?? []),
    ...snapshot.typography.map((t) => t.fontFamily),
  ];
  const fonts = uniqueSorted(rawFonts.map(normalizeFont).filter((f) => f.length > 0));
  const radii = uniqueSorted(snapshot.radiiScale.map((r) => r.trim().toLowerCase()));
  const spacing = uniqueSorted(snapshot.spacingScale.map((s) => s.trim().toLowerCase()));

  return {
    hostname,
    colors,
    fonts,
    radii,
    spacing,
    savedAt: Date.now(),
  };
}

export function diffSnapshotAgainstBaseline(
  snapshot: VisualScanSnapshot,
  baseline: BrandTokenBaseline
): BrandTokenDriftReport {
  const current = buildBrandBaseline(snapshot);
  const baseColors = new Set(baseline.colors.map(normalizeColor));
  const curColors = new Set(current.colors.map(normalizeColor));
  const baseFonts = new Set(baseline.fonts.map((f) => normalizeFont(f).toLowerCase()));
  const baseRadii = new Set(baseline.radii.map((r) => r.trim().toLowerCase()));

  const newColors = current.colors.filter((c) => !baseColors.has(c));
  const missingColors = baseline.colors.filter((c) => !curColors.has(normalizeColor(c)));
  const newFonts = current.fonts.filter((f) => !baseFonts.has(f.toLowerCase()));
  const newRadii = current.radii.filter((r) => !baseRadii.has(r));

  const driftCount = newColors.length + newFonts.length + newRadii.length;
  const hasDrift = driftCount > 0;

  let summary = 'Matches saved brand baseline';
  if (hasDrift) {
    const parts: string[] = [];
    if (newColors.length > 0) parts.push(`${newColors.length} new color${newColors.length === 1 ? '' : 's'}`);
    if (newFonts.length > 0) parts.push(`${newFonts.length} new font${newFonts.length === 1 ? '' : 's'}`);
    if (newRadii.length > 0) parts.push(`${newRadii.length} new radi${newRadii.length === 1 ? 'us' : 'i'}`);
    summary = parts.join(' · ');
  }

  return {
    baseline,
    newColors,
    missingColors,
    newFonts,
    newRadii,
    driftCount,
    hasDrift,
    summary,
  };
}

function getStorageKey(hostname: string): string {
  return `${TOKEN_BASELINE_STORAGE_PREFIX}${hostname.trim().toLowerCase()}`;
}

export function loadDomainBaseline(hostname: string): BrandTokenBaseline | null {
  try {
    const raw = window.localStorage.getItem(getStorageKey(hostname));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as BrandTokenBaseline;
    if (!parsed || typeof parsed.hostname !== 'string' || !Array.isArray(parsed.colors)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function saveDomainBaseline(snapshot: VisualScanSnapshot): BrandTokenBaseline {
  const baseline = buildBrandBaseline(snapshot);
  const key = getStorageKey(baseline.hostname);
  try {
    window.localStorage.setItem(key, JSON.stringify(baseline));
  } catch {
    // ignore quota/sandbox restrictions
  }
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.set({ [key]: baseline });
    }
  } catch {
    // ignore in non-extension contexts
  }
  return baseline;
}

export function clearDomainBaseline(hostname: string): void {
  const key = getStorageKey(hostname);
  try {
    window.localStorage.removeItem(key);
  } catch {
    // ignore
  }
  try {
    if (typeof chrome !== 'undefined' && chrome.storage?.local) {
      chrome.storage.local.remove(key);
    }
  } catch {
    // ignore
  }
}

export function getBrandBaselineStorageKey(hostname: string): string {
  const clean = (hostname || 'default').toLowerCase().trim();
  return `${BRAND_BASELINE_TEXT_PREFIX}${clean}`;
}

export function loadDomainBrandBaseline(hostname: string, fallback: string): string {
  try {
    const saved = localStorage.getItem(getBrandBaselineStorageKey(hostname));
    if (saved && saved.trim().length > 0) return saved;
  } catch {
    // Ignore storage access errors
  }
  return fallback;
}

export function saveDomainBrandBaseline(hostname: string, text: string): void {
  try {
    const key = getBrandBaselineStorageKey(hostname);
    if (text.trim().length === 0) {
      localStorage.removeItem(key);
    } else {
      localStorage.setItem(key, text);
    }
  } catch {
    // Ignore storage quota errors
  }
}
