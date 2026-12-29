import type { VisualScanSnapshot } from '../../types/editor';

export interface BrandTokenSpec {
  colors: string[];
  radii: number[];
  spacing: number[];
}

export interface TokenDriftFinding {
  id: string;
  kind: 'color' | 'radius';
  foundValue: string;
  nearestToken: string;
  usageCount?: number;
  vreId?: string;
  componentName?: string;
  quickFix?: Record<string, string>;
}

function normalizeHex(hex: string): string {
  const h = hex.trim().toLowerCase();
  if (/^#[0-9a-f]{6}$/.test(h)) return h;
  if (/^#[0-9a-f]{3}$/.test(h)) {
    return `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}`;
  }
  return h;
}

function hexDistance(a: string, b: string): number {
  const ha = normalizeHex(a).slice(1);
  const hb = normalizeHex(b).slice(1);
  if (ha.length !== 6 || hb.length !== 6) return Infinity;
  const dr = parseInt(ha.slice(0, 2), 16) - parseInt(hb.slice(0, 2), 16);
  const dg = parseInt(ha.slice(2, 4), 16) - parseInt(hb.slice(2, 4), 16);
  const db = parseInt(ha.slice(4, 6), 16) - parseInt(hb.slice(4, 6), 16);
  return Math.sqrt(dr * dr + dg * dg + db * db);
}

export function parseBrandTokensInput(raw: string): BrandTokenSpec {
  const colorSet = new Set<string>();
  const radiusSet = new Set<number>();
  const spacingSet = new Set<number>();

  const hexMatches = raw.match(/#(?:[0-9a-fA-F]{6}|[0-9a-fA-F]{3})\b/g) ?? [];
  for (const h of hexMatches) {
    colorSet.add(normalizeHex(h));
  }

  const lines = raw.split(/\r?\n/);
  for (const line of lines) {
    const lower = line.toLowerCase();
    const pxMatches = line.match(/\b(\d{1,3})px\b/g) ?? [];
    for (const pxTok of pxMatches) {
      const val = parseInt(pxTok, 10);
      if (Number.isNaN(val)) continue;
      if (lower.includes('radius') || lower.includes('rounded')) {
        radiusSet.add(val);
      } else if (lower.includes('space') || lower.includes('gap') || lower.includes('pad')) {
        spacingSet.add(val);
      }
    }
  }

  // Also allow standalone radii list e.g. "radii: 4px, 8px, 12px"
  if (radiusSet.size === 0) {
    for (const line of lines) {
      if (line.toLowerCase().includes('radi')) {
        const pxMatches = line.match(/\b(\d{1,2})px\b/g) ?? [];
        for (const pxTok of pxMatches) radiusSet.add(parseInt(pxTok, 10));
      }
    }
  }

  return {
    colors: Array.from(colorSet),
    radii: Array.from(radiusSet).sort((a, b) => a - b),
    spacing: Array.from(spacingSet).sort((a, b) => a - b),
  };
}

export const DEFAULT_BRAND_BASELINE = `# Brand Token Baseline
--bg-canvas: #0e0f12
--surface: #16181d
--accent-primary: #2563eb
--ink-primary: #fafaf9
--ink-muted: #a1a1aa
--radius-sm: 6px
--radius-md: 12px
--radius-lg: 16px
--space-grid: 8px, 16px, 24px`;

export function analyzeTokenDrift(
  snapshot: VisualScanSnapshot,
  baseline: BrandTokenSpec
): TokenDriftFinding[] {
  const findings: TokenDriftFinding[] = [];

  if (baseline.colors.length > 0) {
    for (const sw of snapshot.palette) {
      const norm = normalizeHex(sw.hex);
      if (baseline.colors.includes(norm)) continue;

      let nearest = baseline.colors[0];
      let bestDist = Infinity;
      for (const candidate of baseline.colors) {
        const d = hexDistance(norm, candidate);
        if (d < bestDist) {
          bestDist = d;
          nearest = candidate;
        }
      }
      if (bestDist > 8) {
        const primaryRegion = snapshot.regions.find((r) => r.role === 'card' || r.role === 'cta');
        findings.push({
          id: `drift-color-${norm}`,
          kind: 'color',
          foundValue: norm,
          nearestToken: nearest,
          usageCount: sw.usageCount,
          vreId: primaryRegion?.vreId,
          componentName: primaryRegion?.componentName,
          quickFix:
            sw.role.toLowerCase().includes('accent') || sw.role.toLowerCase().includes('ink')
              ? { borderColor: nearest }
              : { backgroundColor: nearest },
        });
      }
    }
  }

  if (baseline.radii.length > 0) {
    for (const rStr of snapshot.radiiScale) {
      const rVal = parseInt(rStr, 10);
      if (Number.isNaN(rVal) || baseline.radii.includes(rVal)) continue;

      let nearestR = baseline.radii[0];
      let minDiff = Infinity;
      for (const candidate of baseline.radii) {
        const diff = Math.abs(rVal - candidate);
        if (diff < minDiff) {
          minDiff = diff;
          nearestR = candidate;
        }
      }
      const mismatchedRegion = snapshot.regions.find(
        (reg) => Math.round(parseFloat(reg.borderRadius || '0')) === rVal
      );
      findings.push({
        id: `drift-radius-${rVal}`,
        kind: 'radius',
        foundValue: `${rVal}px`,
        nearestToken: `${nearestR}px`,
        vreId: mismatchedRegion?.vreId,
        componentName: mismatchedRegion?.componentName,
        quickFix: mismatchedRegion ? { borderRadius: `${nearestR}px` } : undefined,
      });
    }
  }

  return findings;
}
