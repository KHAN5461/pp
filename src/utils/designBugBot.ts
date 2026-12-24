import type {
  BugBotCategory,
  BugBotSeverity,
  DesignBugFinding,
  DesignBugReport,
  OverflowCulprit,
  RuntimeErrorEntry,
  SourceLocation,
  VisualScanSnapshot,
} from '../types/editor';
import {
  DEFAULT_ANTI_SLOP_RULES,
  TASTE_PRESETS,
  detectSlopFromSnapshot,
  exportTasteAsAgentsMd,
  exportTasteAsCursorRules,
  saveTasteProfile,
  type AiTasteProfile,
  type SlopIssue,
} from './antiSlop';
import { getContrastRatio } from './contrast';
import type { DeepScanReport } from './deepScan';
import { mapCssToTailwind } from './tailwindMapper';
import {
  DEFAULT_BRAND_BASELINE,
  analyzeTokenDrift,
  parseBrandTokensInput,
  type BrandTokenSpec,
  type TokenDriftFinding,
} from './tokenDrift';
import {
  diffSnapshotAgainstBaseline,
  extractHostname,
  type BrandTokenBaseline,
} from './tokenMemory';

const BUG_BOT_DISMISSED_PREFIX = 'morph_bugbot_dismissed:';
export const BUG_BOT_AUTOHMR_KEY = 'morph_bugbot_auto_hmr';

const SEVERITY_WEIGHT: Record<BugBotSeverity, number> = {
  critical: 12,
  warning: 5,
  suggestion: 2,
};

export interface DesignBugBotInput {
  pageKey?: string;
  snapshot: VisualScanSnapshot;
  deepScan?: DeepScanReport | null;
  tokenBaselineSpec?: BrandTokenSpec | null;
  domainBaseline?: BrandTokenBaseline | null;
  slopIssues?: SlopIssue[];
  tasteProfile?: AiTasteProfile;
  runtimeErrors?: RuntimeErrorEntry[];
  overflows?: OverflowCulprit[];
  componentReuseFindings?: DesignBugFinding[];
  previousReport?: DesignBugReport | null;
  dismissedIds?: string[] | Set<string>;
  previewingIds?: string[] | Set<string>;
  fixedIds?: string[] | Set<string>;
  now?: number;
}

export function normalizePageKey(urlOrKey: string): string {
  try {
    const u = new URL(urlOrKey);
    const path = u.pathname.replace(/\/+$/, '') || '/';
    return `${u.origin}${path}`.toLowerCase();
  } catch {
    return (urlOrKey || 'default').trim().toLowerCase() || 'default';
  }
}

function computePassingForeground(bgColor: string): string {
  const onDark = getContrastRatio('#f8fafc', bgColor);
  const onLight = getContrastRatio('#0f172a', bgColor);
  if (!onDark && !onLight) return '#f8fafc';
  if (!onDark) return '#0f172a';
  if (!onLight) return '#f8fafc';
  return onDark.ratio >= onLight.ratio ? '#f8fafc' : '#0f172a';
}

function buildSuggestedTailwindPatch(
  currentCss?: Record<string, string>,
  fixedCss?: Record<string, string>
): { add: string[]; remove: string[] } | undefined {
  if (!fixedCss || Object.keys(fixedCss).length === 0) return undefined;
  const add: string[] = [];
  const remove: string[] = [];
  for (const [prop, value] of Object.entries(fixedCss)) {
    const addTok = mapCssToTailwind(prop, value, true);
    if (addTok && !addTok.startsWith('/*') && !add.includes(addTok)) {
      add.push(addTok);
    }
    const prevVal = currentCss?.[prop];
    if (prevVal && prevVal !== value) {
      const remTok = mapCssToTailwind(prop, prevVal, true);
      if (remTok && !remTok.startsWith('/*') && remTok !== addTok && !remove.includes(remTok)) {
        remove.push(remTok);
      }
    }
  }
  if (add.length === 0 && remove.length === 0) return undefined;
  return { add, remove };
}

function normalizeSeverity(sev: 'high' | 'medium' | 'info' | 'low'): BugBotSeverity {
  if (sev === 'high') return 'critical';
  if (sev === 'medium') return 'warning';
  return 'suggestion';
}

function normalizeAuditCategory(cat: string): BugBotCategory {
  if (cat === 'contrast') return 'contrast';
  if (cat === 'overflow') return 'layout-overflow';
  if (cat === 'typography' || cat === 'tap-target') return 'typography';
  return 'anti-slop';
}

/**
 * Deterministic 0–100 Design QA score.
 * Dismissed and fixed findings do not deduct points.
 */
export function computeDesignBugScore(findings: DesignBugFinding[]): number {
  let penalty = 0;
  for (const f of findings) {
    if (f.status === 'dismissed' || f.status === 'fixed') continue;
    penalty += SEVERITY_WEIGHT[f.severity];
  }
  return Math.max(0, Math.min(100, Math.round(100 - Math.min(100, penalty))));
}

function findRegionLocation(
  snapshot: VisualScanSnapshot,
  vreId?: string
): { sourceLocation?: SourceLocation; componentName?: string } {
  if (!vreId) return {};
  const region = snapshot.regions.find((r) => r.vreId === vreId);
  return {
    sourceLocation: region?.sourceLocation ?? undefined,
    componentName: region?.componentName,
  };
}

function defaultTasteProfile(): AiTasteProfile {
  return {
    preset: 'linear-craft',
    antiSlopRules: DEFAULT_ANTI_SLOP_RULES.slice(0, 5),
    customPrompt: '',
  };
}

function tokenDriftToFinding(
  d: TokenDriftFinding,
  snapshot: VisualScanSnapshot
): DesignBugFinding {
  const regionMeta = findRegionLocation(snapshot, d.vreId);
  const prop = d.kind === 'color' ? Object.keys(d.quickFix || {})[0] || 'color' : 'borderRadius';
  const currentCss =
    d.kind === 'color' ? { [prop]: d.foundValue } : { borderRadius: d.foundValue };
  const fixedCss =
    d.quickFix ||
    (d.kind === 'color' ? { [prop]: d.nearestToken } : { borderRadius: d.nearestToken });

  return {
    id: `bug-${d.id}`,
    vreId: d.vreId,
    componentName: d.componentName || regionMeta.componentName,
    sourceLocation: regionMeta.sourceLocation,
    category: 'token-drift',
    severity: d.kind === 'color' ? 'warning' : 'suggestion',
    title:
      d.kind === 'color'
        ? `Color drift: ${d.foundValue} (nearest token ${d.nearestToken})`
        : `Radius drift: ${d.foundValue} (nearest token ${d.nearestToken})`,
    detail:
      d.kind === 'color'
        ? `Off-token color ${d.foundValue} detected${d.usageCount ? ` across ${d.usageCount} element(s)` : ''}. Replace with brand token ${d.nearestToken}.`
        : `Corner radius ${d.foundValue} is outside the baseline scale. Snap to ${d.nearestToken}.`,
    currentCss,
    fixedCss,
    suggestedTailwind: buildSuggestedTailwindPatch(currentCss, fixedCss),
    suggestedTasteRule:
      d.kind === 'color'
        ? `Use brand token ${d.nearestToken} instead of arbitrary ${d.foundValue}`
        : `Standardize container radii to ${d.nearestToken} instead of ${d.foundValue}`,
    status: 'open',
  };
}

/**
 * Pure aggregator building a unified DesignBugReport from Morph's live DOM scan,
 * deep scan, token drift, anti-slop, layout overflow, runtime errors, and reuse checks.
 */
export function runDesignBugBot(input: DesignBugBotInput): DesignBugReport {
  const {
    snapshot,
    deepScan = null,
    domainBaseline = null,
    runtimeErrors = [],
    overflows = [],
    componentReuseFindings = [],
    previousReport = null,
    now = Date.now(),
  } = input;

  const pageKey = input.pageKey || normalizePageKey(snapshot.url);
  const taste = input.tasteProfile ?? defaultTasteProfile();
  const presetTargets =
    TASTE_PRESETS.find((p) => p.id === taste.preset)?.styleTargets ??
    TASTE_PRESETS[0].styleTargets;
  const baselineSpec =
    input.tokenBaselineSpec ?? parseBrandTokensInput(DEFAULT_BRAND_BASELINE);

  const dismissedSet = new Set(input.dismissedIds ?? []);
  const previewingSet = new Set(input.previewingIds ?? []);
  const fixedSet = new Set(input.fixedIds ?? []);

  const findings: DesignBugFinding[] = [];
  const seenIds = new Set<string>();
  const push = (f: DesignBugFinding) => {
    if (seenIds.has(f.id)) return;
    seenIds.add(f.id);
    const status: DesignBugFinding['status'] = dismissedSet.has(f.id)
      ? 'dismissed'
      : fixedSet.has(f.id)
      ? 'fixed'
      : previewingSet.has(f.id)
      ? 'previewing'
      : f.status;
    findings.push({ ...f, status });
  };

  // 1. Live DOM audit issues (contrast, overflow, typography, tap-target, a11y)
  for (const issue of snapshot.auditIssues) {
    const regionMeta = findRegionLocation(snapshot, issue.vreId);
    const category = normalizeAuditCategory(issue.category);
    let fixedCss = issue.quickFix ? { ...issue.quickFix } : undefined;
    if (category === 'contrast' && (!fixedCss || Object.keys(fixedCss).length === 0)) {
      const bg =
        snapshot.regions.find((r) => r.vreId === issue.vreId)?.backgroundColor ||
        snapshot.palette[0]?.hex ||
        '#0e0f12';
      fixedCss = { color: computePassingForeground(bg) };
    }
    if (category === 'layout-overflow' && (!fixedCss || Object.keys(fixedCss).length === 0)) {
      fixedCss = { minWidth: '0', maxWidth: '100%', overflowX: 'hidden' };
    }
    push({
      id: `bug-audit-${issue.id}`,
      vreId: issue.vreId,
      componentName: issue.componentName || regionMeta.componentName,
      sourceLocation: issue.sourceLocation ?? regionMeta.sourceLocation,
      category,
      severity: normalizeSeverity(issue.severity),
      title: issue.title,
      detail: issue.detail,
      fixedCss,
      suggestedTailwind: buildSuggestedTailwindPatch(undefined, fixedCss),
      suggestedTasteRule:
        category === 'contrast'
          ? 'Maintain WCAG AA (>= 4.5:1) contrast on all text and interactive controls'
          : category === 'layout-overflow'
          ? 'Prevent horizontal overflow with min-w-0 and constrained flex/grid children'
          : category === 'typography'
          ? 'Keep interactive text >= 12px and tap targets >= 32px tall'
          : undefined,
      status: 'open',
    });
  }

  // 2. Explicit overflow culprits (from page-bridge layout debug)
  for (const ov of overflows.slice(0, 6)) {
    const regionMeta = findRegionLocation(snapshot, ov.vreId);
    const fixedCss = { minWidth: '0', maxWidth: '100%', overflowX: 'hidden' };
    push({
      id: `bug-ov-${ov.vreId}`,
      vreId: ov.vreId,
      componentName: ov.componentName || regionMeta.componentName,
      sourceLocation: regionMeta.sourceLocation,
      category: 'layout-overflow',
      severity: 'critical',
      title: `Horizontal overflow (+${Math.round(ov.overflowX)}px)`,
      detail: `<${ov.componentName}> extends ${Math.round(ov.overflowX)}px past its viewport container.`,
      fixedCss,
      suggestedTailwind: buildSuggestedTailwindPatch(undefined, fixedCss),
      suggestedTasteRule: 'Avoid fixed widths wider than mobile/tablet viewports; prefer min-w-0 max-w-full',
      status: 'open',
    });
  }

  // 3. Typography & font-family sprawl outside Taste
  const fonts = Array.from(
    new Set(
      [
        ...(snapshot.loadedFonts?.map((f) => f.family) ?? []),
        ...(snapshot.assets?.fonts ?? []),
        ...snapshot.typography.map((t) => t.fontFamily),
      ]
        .map((f) => f.replace(/["']/g, '').split(',')[0].trim())
        .filter((f) => f.length > 0)
    )
  );
  if (fonts.length > 3) {
    push({
      id: 'bug-type-font-sprawl',
      category: 'typography',
      severity: 'warning',
      title: `${fonts.length} font families loaded (max 3 recommended)`,
      detail: `Active fonts: ${fonts.slice(0, 5).join(', ')}. Consolidate to 1–2 core families plus monospace.`,
      suggestedTasteRule: `Limit active typeface families to 2 plus monospace (${fonts.slice(0, 2).join(', ')})`,
      status: 'open',
    });
  }

  for (const spec of snapshot.typography) {
    const px = parseFloat(spec.fontSize);
    const roleLower = spec.role.toLowerCase();
    if (
      Number.isFinite(px) &&
      px > 0 &&
      px < 12 &&
      (roleLower.includes('button') || roleLower.includes('input') || roleLower.includes('body'))
    ) {
      const fixedCss = { fontSize: '12px' };
      push({
        id: `bug-type-small-${roleLower.replace(/\s+/g, '-')}`,
        category: 'typography',
        severity: 'warning',
        title: `${spec.role} text is ${Math.round(px)}px (minimum is 12px)`,
        detail: `Measured font-size ${spec.fontSize} on ${spec.role} falls below the 12px readability floor.`,
        currentCss: { fontSize: spec.fontSize },
        fixedCss,
        suggestedTailwind: buildSuggestedTailwindPatch({ fontSize: spec.fontSize }, fixedCss),
        suggestedTasteRule: 'Enforce 12px minimum font size for buttons, inputs, and body copy',
        status: 'open',
      });
    }
  }

  // 4. Token drift against baseline spec + optional domain memory snapshot
  const tokenDrift = analyzeTokenDrift(snapshot, baselineSpec);
  for (const d of tokenDrift.slice(0, 6)) {
    push(tokenDriftToFinding(d, snapshot));
  }
  if (domainBaseline) {
    const memReport = diffSnapshotAgainstBaseline(snapshot, domainBaseline);
    if (memReport.newColors.length > 0) {
      push({
        id: `bug-mem-colors-${extractHostname(snapshot.url)}`,
        category: 'token-drift',
        severity: 'suggestion',
        title: `${memReport.newColors.length} new color(s) vs saved baseline`,
        detail: `New colors introduced since baseline: ${memReport.newColors.slice(0, 4).join(', ')}.`,
        suggestedTasteRule: `Stay within saved ${domainBaseline.hostname} palette tokens unless intentionally extending the system`,
        status: 'open',
      });
    }
    if (memReport.newFonts.length > 0) {
      push({
        id: `bug-mem-fonts-${extractHostname(snapshot.url)}`,
        category: 'typography',
        severity: 'warning',
        title: `New font outside baseline: ${memReport.newFonts[0]}`,
        detail: `Detected ${memReport.newFonts.join(', ')}, which was not in the saved ${domainBaseline.hostname} baseline.`,
        suggestedTasteRule: `Use only saved baseline fonts (${domainBaseline.fonts.slice(0, 3).join(', ')})`,
        status: 'open',
      });
    }
  }

  // 5. Anti-Slop findings (prefer live DOM slop issues when supplied, fallback to snapshot)
  const slopList =
    input.slopIssues !== undefined
      ? input.slopIssues
      : detectSlopFromSnapshot(snapshot, taste);
  for (const s of slopList.slice(0, 8)) {
    const regionMeta = findRegionLocation(snapshot, s.vreId);
    const fixedCss = s.quickFix ? { ...s.quickFix } : undefined;
    push({
      id: `bug-slop-${s.id}`,
      vreId: s.vreId,
      componentName: s.componentName || regionMeta.componentName,
      sourceLocation: regionMeta.sourceLocation,
      category: s.category === 'overflow' ? 'layout-overflow' : 'anti-slop',
      severity: normalizeSeverity(s.severity),
      title: s.label,
      detail: s.snippet ? `${s.detail} ("${s.snippet}")` : s.detail,
      fixedCss,
      suggestedTailwind: buildSuggestedTailwindPatch(undefined, fixedCss),
      suggestedTasteRule:
        s.category === 'radius-drift'
          ? `Normalize card radii to ${presetTargets.cardRadius}`
          : s.category === 'heavy-glow'
          ? 'Avoid heavy neon glow shadows; use 1px hairline borders'
          : s.category === 'gradient-overuse'
          ? 'Avoid unrequested purple/indigo gradients on surfaces or headings'
          : s.category === 'buzzword-copy'
          ? 'Avoid generic AI buzzword copy in headings and marketing text'
          : undefined,
      status: 'open',
    });
  }

  // 6. Deep scan image/a11y regressions
  if (deepScan) {
    if (deepScan.images.broken > 0) {
      push({
        id: 'bug-img-broken',
        category: 'runtime-error',
        severity: 'critical',
        title: `${deepScan.images.broken} broken image(s) failed to load`,
        detail: 'Broken <img> elements damage visual trust. Restore the asset path or add a fallback.',
        status: 'open',
      });
    }
    if (deepScan.images.missingAlt > 0) {
      push({
        id: 'bug-img-missing-alt',
        category: 'anti-slop',
        severity: 'suggestion',
        title: `${deepScan.images.missingAlt} image(s) missing alt text`,
        detail: 'Add descriptive alt text or empty alt="" for decorative imagery.',
        status: 'open',
      });
    }
  }

  // 7. Runtime & React hydration errors captured by page-bridge since last HMR
  for (let i = 0; i < Math.min(runtimeErrors.length, 6); i++) {
    const err = runtimeErrors[i];
    const msg = (err.message || '').trim();
    if (!msg) continue;
    const isHydration = /hydrat|did not match|nested/i.test(msg);
    push({
      id: `bug-runtime-${i}-${msg.slice(0, 24).replace(/[^a-z0-9]/gi, '_')}`,
      category: 'runtime-error',
      severity: isHydration ? 'critical' : 'warning',
      title: isHydration ? 'React hydration mismatch' : 'Runtime console error',
      detail: msg.slice(0, 220),
      status: 'open',
    });
  }

  // 8. Component reuse findings (from MCP / repo scan)
  for (const reuse of componentReuseFindings) {
    push({
      ...reuse,
      category: 'component-reuse',
    });
  }

  // Sort: critical -> warning -> suggestion, open/previewing first, dismissed last
  const sevRank: Record<BugBotSeverity, number> = { critical: 0, warning: 1, suggestion: 2 };
  const statusRank: Record<DesignBugFinding['status'], number> = {
    previewing: 0,
    open: 1,
    fixed: 2,
    dismissed: 3,
  };
  findings.sort(
    (a, b) =>
      statusRank[a.status] - statusRank[b.status] || sevRank[a.severity] - sevRank[b.severity]
  );

  const score = computeDesignBugScore(findings);
  const previousScore =
    previousReport && previousReport.pageKey === pageKey
      ? previousReport.score
      : undefined;
  const delta = previousScore !== undefined ? score - previousScore : undefined;

  return {
    score,
    previousScore,
    delta,
    timestamp: now,
    pageKey,
    findings,
  };
}

export interface PromoteTasteResult {
  rule: string;
  profile: AiTasteProfile;
  agentsMd: string;
  cursorRules: string;
}

/**
 * Converts a DesignBugFinding (or intentional exception) into a crisp one-line Taste rule,
 * persists it via saveTasteProfile, and returns updated AGENTS.md and .cursorrules output.
 */
export function promoteFindingToTasteRule(
  finding: DesignBugFinding,
  taste: AiTasteProfile,
  options: { exception?: boolean; origin?: string; persist?: boolean } = {}
): PromoteTasteResult {
  const rule = options.exception
    ? `Allow intentional exception for ${finding.componentName || finding.category}: ${finding.title}`
    : finding.suggestedTasteRule?.trim() || `${finding.title} (${finding.category})`;

  const alreadyHas = taste.antiSlopRules.some(
    (r) => r.trim().toLowerCase() === rule.trim().toLowerCase()
  );
  const nextProfile: AiTasteProfile = alreadyHas
    ? taste
    : {
        ...taste,
        antiSlopRules: [...taste.antiSlopRules, rule],
      };

  if (options.persist !== false) {
    saveTasteProfile(nextProfile, options.origin);
  }

  return {
    rule,
    profile: nextProfile,
    agentsMd: exportTasteAsAgentsMd(nextProfile, options.origin),
    cursorRules: exportTasteAsCursorRules(nextProfile),
  };
}

export function buildBugFixAgentPrompt(finding: DesignBugFinding, pageUrl = ''): string {
  const loc = finding.sourceLocation
    ? `${finding.sourceLocation.fileName}:${finding.sourceLocation.lineNumber}`
    : finding.componentName || finding.vreId || 'target element';
  const tw = finding.suggestedTailwind
    ? [
        finding.suggestedTailwind.remove.length > 0
          ? `Remove: ${finding.suggestedTailwind.remove.join(' ')}`
          : '',
        finding.suggestedTailwind.add.length > 0
          ? `Add: ${finding.suggestedTailwind.add.join(' ')}`
          : '',
      ]
        .filter(Boolean)
        .join(' | ')
    : '';
  const cssLine = finding.fixedCss
    ? `Target CSS: ${Object.entries(finding.fixedCss)
        .map(([k, v]) => `${k}: ${v}`)
        .join('; ')}`
    : '';
  return [
    `Fix Design Bug [${finding.severity.toUpperCase()} · ${finding.category}]: ${finding.title}`,
    pageUrl ? `Page: ${pageUrl}` : '',
    `Location: ${loc}`,
    `Detail: ${finding.detail}`,
    tw ? `Tailwind patch: ${tw}` : '',
    cssLine,
    'Preserve existing behavior and design tokens; verify after HMR.',
  ]
    .filter(Boolean)
    .join('\n');
}

export function getDismissedBugStorageKey(pageKey: string): string {
  return `${BUG_BOT_DISMISSED_PREFIX}${pageKey}`;
}

export function loadDismissedBugIds(pageKey: string): string[] {
  if (typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(getDismissedBugStorageKey(pageKey));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function saveDismissedBugIds(pageKey: string, ids: string[]): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(getDismissedBugStorageKey(pageKey), JSON.stringify(Array.from(new Set(ids))));
  } catch {
    // ignore storage quota errors
  }
}

export function clearDismissedBugIds(pageKey: string): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(getDismissedBugStorageKey(pageKey));
  } catch {
    // ignore storage errors
  }
}

const PRIMITIVE_TO_COMPONENT_MAP: Array<{
  tag: string;
  candidates: string[];
  label: string;
}> = [
  { tag: 'button', candidates: ['Button', 'IconButton', 'ActionButton'], label: 'button' },
  { tag: 'input', candidates: ['Input', 'TextField', 'SearchInput'], label: 'input' },
  { tag: 'select', candidates: ['Select', 'Dropdown'], label: 'select' },
  { tag: 'textarea', candidates: ['Textarea', 'TextArea'], label: 'textarea' },
  { tag: 'dialog', candidates: ['Dialog', 'Modal', 'Sheet'], label: 'modal/dialog' },
];

/**
 * Pure JSX component-reuse checker mirroring mcp-server/morph-mcp.mjs `check_component_reuse`.
 * Flags raw HTML/Tailwind primitives when a matching shared component already exists in the repo.
 */
export function detectComponentReuseInCode(
  source: string,
  filePath: string,
  sharedComponents: string[]
): DesignBugFinding[] {
  const findings: DesignBugFinding[] = [];
  const lowerSet = new Map<string, string>();
  for (const name of sharedComponents) {
    lowerSet.set(name.toLowerCase(), name);
  }
  const normalizedPath = filePath.replace(/\\/g, '/');
  const lines = source.split(/\r?\n/);

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    // Skip lines defining or importing the shared component itself
    if (/^\s*(import|export\s+(default\s+)?(function|const|class))/.test(line)) continue;

    for (const rule of PRIMITIVE_TO_COMPONENT_MAP) {
      const matchedShared = rule.candidates.find((c) => lowerSet.has(c.toLowerCase()));
      if (!matchedShared) continue;
      // Don't flag inside the component's own definition file (e.g. Button.tsx)
      if (normalizedPath.toLowerCase().endsWith(`/${matchedShared.toLowerCase()}.tsx`)) continue;
      const re = new RegExp(`<${rule.tag}\\b[^>]*className=`, 'i');
      if (re.test(line)) {
        const lineNumber = i + 1;
        findings.push({
          id: `reuse-${normalizedPath}-${lineNumber}-${rule.tag}`,
          category: 'component-reuse',
          severity: 'suggestion',
          title: `Raw <${rule.tag}> used instead of shared <${matchedShared} />`,
          detail: `Line ${lineNumber} in ${normalizedPath} styles a raw <${rule.tag}> with className when <${matchedShared} /> already exists in shared components.`,
          sourceLocation: { fileName: normalizedPath, lineNumber },
          componentName: matchedShared,
          suggestedTasteRule: `Reuse shared <${matchedShared} /> instead of hand-rolled <${rule.tag} className="...">`,
          status: 'open',
        });
      }
    }
  }
  return findings;
}
