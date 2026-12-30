import type {
  EditSession,
  ExtensionMessage,
  LiveDesignPatch,
  SiteDesignDirectorPlan,
  StructuralRedesignCard,
} from '../../types/editor';
import { autoHealCssOverrides } from './aiAutoHeal';
import { fetchGeminiViaBackgroundOrDirect } from './extensionFetch';
import {
  ALL_DESIGN_RULES,
  SECTION_BLUEPRINTS,
  formatKnowledgePromptBlock,
  selectRelevantDesignRules,
  type WebsiteArchetype,
} from '../../utils/designKnowledge';
import {
  buildOfflineDesignDirectorPlan,
  inferVisualSignature,
  type OfflineDesignDirectorPlan,
  type SiteSectionItem,
  type WholeSiteBrief,
} from '../audit/siteIntelligence';
import { DEFAULT_AI_MODELS } from '../../utils/settingsStore';
import {
  extractJsonObject,
  formatAiHttpError,
  resolveServerGeminiUrl,
  sanitizeCssOverrides,
  sanitizeTailwindList,
  type AiClientSettings,
} from './providers';

// ---------------------------------------------------------------------------
// Whole-Site AI Design Director (Phase 2)
// ---------------------------------------------------------------------------

const VALID_ARCHETYPES = new Set<WebsiteArchetype>([
  'portfolio',
  'saas',
  'ecommerce',
  'dashboard',
  'docs',
  'agency',
]);

function normalizeArchetype(raw: unknown, fallback: WebsiteArchetype): WebsiteArchetype {
  if (typeof raw === 'string' && VALID_ARCHETYPES.has(raw.trim().toLowerCase() as WebsiteArchetype)) {
    return raw.trim().toLowerCase() as WebsiteArchetype;
  }
  return fallback;
}

/**
 * Converts a deterministic Phase 1 `OfflineDesignDirectorPlan` into the unified
 * Phase 2 `SiteDesignDirectorPlan` format (`source: 'local'`).
 */
export function toSiteDesignDirectorPlan(
  offline: OfflineDesignDirectorPlan,
  brief: WholeSiteBrief
): SiteDesignDirectorPlan {
  const livePatches: LiveDesignPatch[] = offline.livePatches.map((patch) => {
    const healed = autoHealCssOverrides(patch.cssOverrides);
    const matchedSection = patch.vreId
      ? brief.sections.find((s) => s.vreId === patch.vreId)
      : undefined;
    return {
      id: patch.id,
      title: patch.title,
      rationale: patch.rationale,
      lawBadge: patch.law,
      targetVreId: patch.vreId,
      targetLabel: matchedSection?.componentName || matchedSection?.label || patch.category,
      cssOverrides: healed.cssOverrides,
    };
  });

  const redesignBlueprints: StructuralRedesignCard[] = offline.redesignBlueprints.map((rec) => {
    const bp = rec.blueprint;
    const targetFiles = rec.targetSection?.sourceFile ? [rec.targetSection.sourceFile] : [];
    return {
      id: `bp-card-${bp.id}`,
      title: bp.name,
      sectionLabel: rec.targetSection?.label || bp.targetSection,
      lawBadge: bp.citedLaws[0] || 'Visual Hierarchy (F/Z-Pattern)',
      rationale: rec.reason,
      beforeStructure: bp.beforePattern,
      afterStructure: bp.afterStructure,
      targetFiles,
      blueprintId: bp.id,
      tailwindHints: [...bp.tailwindHints],
    };
  });

  const estimatedScoreLift =
    brief.auditIssueCounts.total > 0
      ? `+${Math.min(28, brief.auditIssueCounts.total * 4)} pts`
      : undefined;

  return {
    archetype: offline.archetype,
    archetypeSummary: offline.summary,
    estimatedScoreLift,
    livePatches,
    redesignBlueprints,
    matchedRulesCount: offline.citedRules.length,
    source: 'local',
  };
}

const BLOCKED_TRACK_A_CSS_PROPS = new Set([
  'display',
  'position',
  'gridtemplatecolumns',
  'gridtemplaterows',
  'flexdirection',
  'float',
  'top',
  'left',
  'right',
  'bottom',
  'zindex',
  'transform',
]);

function stripBlockedTrackACssProps(overrides: Record<string, string>): Record<string, string> {
  const safe: Record<string, string> = {};
  for (const [key, val] of Object.entries(overrides)) {
    const normalizedKey = key.replace(/-/g, '').toLowerCase();
    if (BLOCKED_TRACK_A_CSS_PROPS.has(normalizedKey)) continue;
    safe[key] = val;
  }
  return safe;
}

const DEFAULT_KNOWN_LAW_NAMES: readonly string[] = Array.from(
  new Set([
    ...ALL_DESIGN_RULES.map((r) => r.law),
    ...SECTION_BLUEPRINTS.flatMap((bp) => bp.citedLaws),
  ])
);

function buildAllowedLawMatcher(allowedLawNames?: ReadonlySet<string> | readonly string[]) {
  const sourceList = allowedLawNames
    ? Array.from(allowedLawNames).filter((name) => typeof name === 'string' && name.trim().length > 0)
    : DEFAULT_KNOWN_LAW_NAMES;
  const lookup = new Map<string, string>();
  for (const name of sourceList) {
    const trimmed = name.trim();
    if (trimmed) lookup.set(trimmed.toLowerCase(), trimmed);
  }
  const fallback = sourceList[0]?.trim() || '4px/8px Spacing Rhythm';
  return {
    validate(rawBadge: unknown, preferredFallback?: string): string {
      if (typeof rawBadge === 'string') {
        const canonical = lookup.get(rawBadge.trim().toLowerCase());
        if (canonical) return canonical;
      }
      if (preferredFallback) {
        const canonicalPref = lookup.get(preferredFallback.trim().toLowerCase());
        if (canonicalPref) return canonicalPref;
      }
      return fallback;
    },
  };
}

/**
 * Safely parses, validates, and auto-heals a BYOK JSON response into a
 * `SiteDesignDirectorPlan` (`source: 'byok'`). Returns `null` if invalid.
 */
export function normalizeSiteReviewResponse(
  rawText: string,
  brief: WholeSiteBrief,
  sectionScope?: SiteSectionItem | null,
  allowedLawNames?: ReadonlySet<string> | readonly string[]
): SiteDesignDirectorPlan | null {
  const parsed = extractJsonObject(rawText);
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const obj = parsed as Record<string, unknown>;

  const allowedVreIds = new Set(
    [
      ...brief.sections.map((s) => s.vreId),
      ...brief.topAuditIssues.map((i) => i.vreId),
      sectionScope?.vreId,
    ].filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
  );
  const lawMatcher = buildAllowedLawMatcher(allowedLawNames);

  const liveRaw = Array.isArray(obj.livePatches) ? obj.livePatches : [];
  const bpRaw = Array.isArray(obj.redesignBlueprints) ? obj.redesignBlueprints : [];

  const livePatches: LiveDesignPatch[] = [];
  for (let i = 0; i < liveRaw.length && livePatches.length < 4; i++) {
    const entry = liveRaw[i];
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const sanitized = stripBlockedTrackACssProps(sanitizeCssOverrides(item.cssOverrides));
    if (Object.keys(sanitized).length === 0) continue;
    const healed = autoHealCssOverrides(sanitized);
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 80) : '';
    const rationale = typeof item.rationale === 'string' ? item.rationale.trim().slice(0, 180) : '';
    if (!title) continue;

    const rawTargetId =
      typeof item.targetVreId === 'string' && item.targetVreId.trim()
        ? item.targetVreId.trim()
        : sectionScope?.vreId;
    const isUnknownTarget = Boolean(rawTargetId && !allowedVreIds.has(rawTargetId));
    const safeTargetVreId = isUnknownTarget ? undefined : rawTargetId || undefined;

    livePatches.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `byok-patch-${i + 1}`,
      title,
      rationale: rationale || 'Safe CSS-only polish aligned with WCAG & spacing rhythm.',
      lawBadge: lawMatcher.validate(item.lawBadge),
      targetVreId: safeTargetVreId,
      targetLabel:
        typeof item.targetLabel === 'string' && item.targetLabel.trim()
          ? item.targetLabel.trim().slice(0, 48)
          : sectionScope?.componentName || sectionScope?.label || 'Page',
      cssOverrides: healed.cssOverrides,
      ...(isUnknownTarget ? { needsTarget: true } : {}),
    });
  }

  const redesignBlueprints: StructuralRedesignCard[] = [];
  for (let i = 0; i < bpRaw.length && redesignBlueprints.length < 2; i++) {
    const entry = bpRaw[i];
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const title = typeof item.title === 'string' ? item.title.trim().slice(0, 80) : '';
    const afterStructure =
      typeof item.afterStructure === 'string' ? item.afterStructure.trim().slice(0, 260) : '';
    if (!title || !afterStructure) continue;
    const bpId =
      typeof item.blueprintId === 'string' && item.blueprintId.trim()
        ? item.blueprintId.trim()
        : undefined;
    const catalogBp = bpId ? SECTION_BLUEPRINTS.find((b) => b.id === bpId) : undefined;
    const targetFilesRaw = Array.isArray(item.targetFiles)
      ? item.targetFiles.filter((f): f is string => typeof f === 'string' && f.trim().length > 0)
      : [];
    const fallbackFiles = sectionScope?.sourceFile ? [sectionScope.sourceFile] : [];
    const twHints = sanitizeTailwindList(item.tailwindHints);

    redesignBlueprints.push({
      id: typeof item.id === 'string' && item.id.trim() ? item.id.trim() : `byok-bp-${i + 1}`,
      title,
      sectionLabel:
        typeof item.sectionLabel === 'string' && item.sectionLabel.trim()
          ? item.sectionLabel.trim().slice(0, 48)
          : sectionScope?.label || catalogBp?.targetSection || 'Section',
      lawBadge: lawMatcher.validate(item.lawBadge, catalogBp?.citedLaws[0]),
      rationale:
        typeof item.rationale === 'string' && item.rationale.trim()
          ? item.rationale.trim().slice(0, 220)
          : 'Restructures layout flow for clearer scanning and stronger conversion.',
      beforeStructure:
        typeof item.beforeStructure === 'string' && item.beforeStructure.trim()
          ? item.beforeStructure.trim().slice(0, 220)
          : catalogBp?.beforePattern || 'Current legacy section structure.',
      afterStructure,
      targetFiles: (targetFilesRaw.length > 0 ? targetFilesRaw : fallbackFiles).slice(0, 4),
      blueprintId: bpId,
      tailwindHints: twHints.length > 0 ? twHints : catalogBp ? [...catalogBp.tailwindHints] : undefined,
    });
  }

  if (livePatches.length === 0 && redesignBlueprints.length === 0) return null;

  return {
    archetype: normalizeArchetype(obj.archetype, brief.archetype),
    archetypeSummary:
      typeof obj.archetypeSummary === 'string' && obj.archetypeSummary.trim()
        ? obj.archetypeSummary.trim().slice(0, 220)
        : `Reviewed as ${brief.archetype} site with ${livePatches.length} live fixes and ${redesignBlueprints.length} structural blueprint${redesignBlueprints.length === 1 ? '' : 's'}.`,
    estimatedScoreLift:
      typeof obj.estimatedScoreLift === 'string' && obj.estimatedScoreLift.trim()
        ? obj.estimatedScoreLift.trim().slice(0, 32)
        : undefined,
    livePatches,
    redesignBlueprints,
    source: 'byok',
  };
}

function serializeCompactBriefForPrompt(
  brief: WholeSiteBrief,
  sectionScope?: SiteSectionItem | null
): string {
  const visualSignature = brief.visualSignature ?? inferVisualSignature(brief);
  const payload = {
    url: brief.url,
    title: brief.title,
    archetype: brief.archetype,
    visualSignature,
    auditScore: brief.auditScore,
    auditIssueCounts: brief.auditIssueCounts,
    topAuditIssues: brief.topAuditIssues.slice(0, 6),
    designMdSummary: brief.designMdSummary,
    paletteHexes: brief.paletteHexes.slice(0, 6),
    fontFamilies: brief.fontFamilies.slice(0, 3),
    sections: brief.sections.slice(0, 10).map((s) => ({
      role: s.role,
      label: s.label,
      componentName: s.componentName,
      sourceFile: s.sourceFile,
      vreId: s.vreId,
    })),
    ...(sectionScope
      ? {
          focusedSection: {
            role: sectionScope.role,
            label: sectionScope.label,
            componentName: sectionScope.componentName,
            sourceFile: sectionScope.sourceFile,
            vreId: sectionScope.vreId,
          },
        }
      : {}),
  };
  return JSON.stringify(payload);
}

/**
 * Generates a Whole-Site (or section-scoped) AI Design Director plan.
 * Grounds BYOK calls in Morph's local Design Knowledge mini-RAG, auto-heals
 * Track A CSS overrides, and falls back seamlessly to `buildOfflineDesignDirectorPlan`.
 */
export async function generateWholeSiteReview(params: {
  brief: WholeSiteBrief;
  sectionScope?: SiteSectionItem | null;
  liveEdits?: EditSession[];
  settings: AiClientSettings;
  userNote?: string;
  tasteInstruction?: string;
  viewportScreenshotDataUrl?: string;
}): Promise<SiteDesignDirectorPlan> {
  const {
    brief,
    sectionScope = null,
    liveEdits = [],
    settings,
    userNote,
    tasteInstruction,
    viewportScreenshotDataUrl,
  } = params;

  const localFallback = (): SiteDesignDirectorPlan => {
    const offline = buildOfflineDesignDirectorPlan(brief, liveEdits);
    const plan = toSiteDesignDirectorPlan(offline, brief);
    if (sectionScope) {
      plan.archetypeSummary = `Scoped review for "${sectionScope.label}" (${brief.archetype}) — ${plan.livePatches.length} safe CSS fix${plan.livePatches.length === 1 ? '' : 'es'} and ${plan.redesignBlueprints.length} blueprint${plan.redesignBlueprints.length === 1 ? '' : 's'}.`;
      plan.livePatches = plan.livePatches.map((p) => ({
        ...p,
        targetVreId: p.targetVreId ?? sectionScope.vreId,
        targetLabel: sectionScope.componentName || sectionScope.label,
      }));
      plan.redesignBlueprints = plan.redesignBlueprints.map((bp) => ({
        ...bp,
        sectionLabel: bp.sectionLabel || sectionScope.label,
        targetFiles:
          bp.targetFiles.length > 0
            ? bp.targetFiles
            : sectionScope.sourceFile
              ? [sectionScope.sourceFile]
              : [],
      }));
    }
    return plan;
  };

  if (settings.aiProvider === 'none') {
    return localFallback();
  }

  const auditTags: string[] = [];
  if (brief.auditIssueCounts.contrast > 0) auditTags.push('contrast');
  if (brief.auditIssueCounts.overflow > 0) auditTags.push('overflow');
  if (brief.auditIssueCounts.typography > 0) auditTags.push('typography');
  if (brief.auditIssueCounts.tapTarget > 0) auditTags.push('tap-target');

  const selection = selectRelevantDesignRules({
    archetype: brief.archetype,
    auditTags,
    auditScore: brief.auditScore,
    elementKind: sectionScope?.role,
    userPrompt: userNote,
    maxRules: 7,
    maxBlueprints: 2,
  });
  const allowedLawNames = new Set<string>([
    ...selection.rules.map((r) => r.law),
    ...selection.blueprints.flatMap((bp) => bp.citedLaws),
  ]);
  const knowledgeBlock = formatKnowledgePromptBlock(selection);
  const siteBriefSummary = serializeCompactBriefForPrompt(brief, sectionScope);
  const supportsVision =
    settings.aiProvider === 'gemini' ||
    settings.aiProvider === 'openai' ||
    settings.aiProvider === 'anthropic';
  const attachedScreenshot =
    supportsVision && viewportScreenshotDataUrl && viewportScreenshotDataUrl.trim().length > 0
      ? viewportScreenshotDataUrl
      : undefined;

  if (typeof chrome !== 'undefined' && typeof chrome.runtime?.sendMessage === 'function') {
    try {
      const msg: ExtensionMessage = {
        type: 'GENERATE_AI_VARIANTS',
        task: 'site-review',
        prompt:
          userNote?.trim() ||
          (sectionScope
            ? `Review the "${sectionScope.label}" (${sectionScope.role}) section and return Track A livePatches and Track B redesignBlueprints.`
            : 'Perform a whole-site design director review and return Track A livePatches and Track B redesignBlueprints.'),
        knowledgeBlock,
        siteBriefSummary,
        ...(attachedScreenshot ? { screenshotDataUrl: attachedScreenshot } : {}),
        nodeSummary: {
          componentName: sectionScope?.componentName || brief.title || 'WholeSite',
        },
        designContext: brief.designMdSummary,
        ...(tasteInstruction?.trim() ? { tasteInstruction: tasteInstruction.trim() } : {}),
        settings,
      };
      const res = (await chrome.runtime.sendMessage(msg)) as
        | { ok: true; rawText?: string }
        | { ok: false; error?: string }
        | undefined;
      if (res?.ok && res.rawText) {
        const normalized = normalizeSiteReviewResponse(
          res.rawText,
          brief,
          sectionScope,
          allowedLawNames
        );
        if (normalized) {
          return {
            ...normalized,
            matchedRulesCount: selection.rules.length,
          };
        }
      }
    } catch {
      // Seamless fallback to deterministic offline director plan
    }
  }

  return localFallback();
}


/**
 * Rewrites a Track B Structural Redesign Blueprint card live using the user's
 * direction note. Uses direct Gemini BYOK (`x-goog-api-key`) when `aiApiKey`
 * is set, `/api/gemini/generate` when no key is set, and falls back cleanly
 * to a deterministic local refinement otherwise.
 */
export async function regenerateBlueprintCard(params: {
  card: StructuralRedesignCard;
  brief: WholeSiteBrief;
  customNote: string;
  settings: AiClientSettings;
}): Promise<{ source: 'server' | 'local'; card: StructuralRedesignCard; error?: string }> {
  const { card, brief, customNote, settings } = params;
  const note = customNote.trim();
  if (!note) return { source: 'local', card };

  const localRewrite = (): StructuralRedesignCard => {
    const lower = note.toLowerCase();
    const extraHints: string[] = [];
    if (/\bbento\b/.test(lower)) extraHints.push('grid grid-cols-1 md:grid-cols-3 gap-4');
    if (/\bminimal|clean|calm|airy\b/.test(lower)) extraHints.push('space-y-8 p-8');
    if (/\bdark|noir|midnight\b/.test(lower)) extraHints.push('bg-zinc-950 text-zinc-50 border-zinc-800');
    if (/\bcontrast|accessible|wcag\b/.test(lower)) extraHints.push('min-h-[44px] text-base');
    const mergedHints = Array.from(new Set([...(card.tailwindHints ?? []), ...extraHints])).slice(0, 6);
    const cleanedDirection = note.replace(/\s+/g, ' ').slice(0, 90);
    return {
      ...card,
      rationale: `Updated for "${cleanedDirection}": ${card.rationale}`.slice(0, 220),
      afterStructure: `${card.afterStructure.replace(/\s*\(Updated:.*?\)\s*$/, '')} — refined with: ${cleanedDirection}`.slice(0, 260),
      ...(mergedHints.length > 0 ? { tailwindHints: mergedHints } : {}),
    };
  };

  if (settings.aiProvider !== 'gemini') {
    return { source: 'local', card: localRewrite() };
  }

  const key = (settings.aiApiKey || '').trim();
  const model = (settings.aiModel || '').trim() || DEFAULT_AI_MODELS.gemini;
  const systemPrompt = [
    'You are Morph AI Design Director. Rewrite ONE structural redesign blueprint card based on the user direction note.',
    'Return ONLY strict JSON matching:',
    '{"title":"<=10 words","rationale":"<=22 words","afterStructure":"<=35 words describing proposed layout","tailwindHints":["class1","class2"]}',
    `Preserve the ${brief.archetype} archetype and cite concrete layout/Tailwind patterns without generic filler.`,
  ].join('\n');
  const userPrompt = JSON.stringify({
    direction: note,
    currentCard: {
      title: card.title,
      sectionLabel: card.sectionLabel,
      lawBadge: card.lawBadge,
      beforeStructure: card.beforeStructure,
      afterStructure: card.afterStructure,
      tailwindHints: card.tailwindHints ?? [],
    },
    paletteHexes: brief.paletteHexes.slice(0, 5),
  });

  try {
    let rawText = '';
    if (key) {
      const directUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetchGeminiViaBackgroundOrDirect({
        url: directUrl,
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key,
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.45,
          },
        }),
      });
      if (!res.ok) {
        return {
          source: 'local',
          card: localRewrite(),
          error: formatAiHttpError('Gemini', res.status),
        };
      }
      try {
        const data = JSON.parse(res.text) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        rawText =
          data.candidates?.[0]?.content?.parts
            ?.map((p) => p.text ?? '')
            .join('') ?? '';
      } catch {
        rawText = '';
      }
      if (!rawText) {
        return {
          source: 'local',
          card: localRewrite(),
          error: 'Empty response from Gemini.',
        };
      }
    } else {
      const res = await fetchGeminiViaBackgroundOrDirect({
        url: resolveServerGeminiUrl('/api/gemini/generate', settings.serverBaseUrl),
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          systemPrompt,
          userPrompt,
          responseMimeType: 'application/json',
        }),
      });
      let data: { ok?: boolean; text?: string; error?: string } | null = null;
      if (res.text) {
        try {
          data = JSON.parse(res.text) as { ok?: boolean; text?: string; error?: string };
        } catch {
          data = null;
        }
      }
      if (!res.ok || data?.ok === false || !data?.text) {
        return {
          source: 'local',
          card: localRewrite(),
          error: data?.error || res.error || formatAiHttpError('Gemini', res.status),
        };
      }
      rawText = data.text;
    }

    const parsed = extractJsonObject(rawText) as Record<string, unknown> | null;
    if (!parsed || typeof parsed !== 'object') {
      return { source: 'local', card: localRewrite(), error: 'Could not parse regenerated blueprint.' };
    }
    const nextTitle =
      typeof parsed.title === 'string' && parsed.title.trim()
        ? parsed.title.trim().slice(0, 80)
        : card.title;
    const nextRationale =
      typeof parsed.rationale === 'string' && parsed.rationale.trim()
        ? parsed.rationale.trim().slice(0, 220)
        : card.rationale;
    const nextAfter =
      typeof parsed.afterStructure === 'string' && parsed.afterStructure.trim()
        ? parsed.afterStructure.trim().slice(0, 260)
        : card.afterStructure;
    const nextHints = sanitizeTailwindList(parsed.tailwindHints);
    return {
      source: 'server',
      card: {
        ...card,
        title: nextTitle,
        rationale: nextRationale,
        afterStructure: nextAfter,
        tailwindHints: nextHints.length > 0 ? nextHints : card.tailwindHints,
      },
    };
  } catch {
    return { source: 'local', card: localRewrite(), error: 'Network error — applied local refinement.' };
  }
}
