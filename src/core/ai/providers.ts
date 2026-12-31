import type {
  ExtensionMessage,
  FiberNodeInfo,
} from '../../types/editor';
import { FORBIDDEN_CSS_KEYS, sanitizeCssDeclarationValue } from '../dom/domHelpers';
import type { VisualSignature } from '../audit/siteIntelligence';
import type { ChildSlotSummary } from './aiDesignContext';
import { autoHealCssOverrides } from './aiAutoHeal';
import {
  buildCopyRewrites,
  buildLocalStyleVariants,
  type CopyRewriteCandidate,
  type StyleVariantCandidate,
  type StyleVariantChildPatch,
} from './aiIntentParser';
import type { CompanionFixItem } from '../../utils/companionCritique';
import { isExtensionContextValid } from '../../utils/morphErrors';
import {
  DEFAULT_AI_MODELS,
  DEFAULT_CUSTOM_AI_BASE_URL,
  normalizeAiBaseUrl,
  type MorphAiProvider,
} from '../../utils/settingsStore';

export type AiResultSource = 'ai' | 'server' | 'on-device' | 'local' | 'remote';

export type CritiqueFixesResult = CompanionFixItem[] & {
  source?: AiResultSource;
  fallbackReason?: string;
};

export interface AiClientSettings {
  aiProvider: MorphAiProvider;
  aiApiKey: string;
  aiModel: string;
  aiBaseUrl?: string;
  serverBaseUrl?: string;
}

export type AiTransportResult =
  | { ok: true; text: string }
  | { ok: false; error: string };

export interface AiTransport {
  readonly id: string;
  execute(req: RemoteVariantRequest): Promise<AiTransportResult>;
}

/**
 * Builds the OpenAI-compatible `/chat/completions` URL from a custom base URL.
 */
export function buildOpenAiCompatibleChatUrl(baseUrl?: string): string {
  const normalized = normalizeAiBaseUrl(baseUrl || DEFAULT_CUSTOM_AI_BASE_URL);
  if (normalized.endsWith('/chat/completions')) return normalized;
  return `${normalized}/chat/completions`;
}

/**
 * Builds request headers for OpenAI-compatible endpoints, omitting Authorization
 * when the API key is blank (e.g., local Ollama / LM Studio).
 */
export function buildOpenAiCompatibleHeaders(apiKey?: string): Record<string, string> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  const trimmed = (apiKey || '').trim();
  if (trimmed) {
    headers.Authorization = `Bearer ${trimmed}`;
  }
  return headers;
}

const REFERENCE_RESTYLE_RE =
  /\b(match this|make it look like|restyle|copy (?:this|the) style|same style|like (?:the|this) screenshot|match (?:the )?reference|inspired by this)\b/i;

/**
 * Detects whether an attached screenshot should trigger a live reference-restyle
 * instead of a passive diff overlay.
 */
export function detectReferenceRestyleIntent(
  prompt: string,
  hasImage: boolean,
  hasSelectedNode: boolean
): boolean {
  if (!hasImage || !hasSelectedNode) return false;
  const trimmed = (prompt || '').trim();
  if (!trimmed) return true;
  return REFERENCE_RESTYLE_RE.test(trimmed);
}

export interface GeneratedStyleVariant {
  id: string;
  label: string;
  summary: string;
  diagnosis?: string;
  plan?: string;
  healedReasons?: string[];
  cssOverrides: Record<string, string>;
  tailwindClasses: string[];
  childPatches?: StyleVariantChildPatch[];
}

export interface NodeSummaryPayload {
  componentName: string;
  currentClasses?: string;
  textContent?: string;
  padding?: string;
  fontSize?: string;
  fontWeight?: string;
  borderRadius?: string;
  gap?: string;
  display?: string;
  color?: string;
  backgroundColor?: string;
}

export interface RemoteVariantRequest {
  task?: 'style' | 'critic' | 'copy' | 'site-review';
  prompt: string;
  knowledgeBlock?: string;
  siteBriefSummary?: string;
  nodeSummary: NodeSummaryPayload;
  screenshotDataUrl?: string;
  referenceRestyle?: boolean;
  tasteInstruction?: string;
  skillsInstruction?: string;
  designContext?: string;
  childSlots?: ChildSlotSummary[];
  settings: AiClientSettings;
  signal?: AbortSignal;
}

export interface GenerateVariantsResult {
  source: AiResultSource;
  provider: MorphAiProvider;
  variants: GeneratedStyleVariant[];
  fallbackReason?: string;
}

const ALLOWED_CSS_PROP_RE = /^[a-zA-Z][a-zA-Z0-9-]{0,40}$/;
const SAFE_VRE_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9:._-]{0,127}$/;

function isSafeChildVreId(raw: string): boolean {
  if (!raw || FORBIDDEN_CSS_KEYS.has(raw)) return false;
  return SAFE_VRE_ID_RE.test(raw);
}

export function sanitizeCssOverrides(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (FORBIDDEN_CSS_KEYS.has(k)) continue;
    if (!ALLOWED_CSS_PROP_RE.test(k)) continue;
    if (typeof v !== 'string') continue;
    if (/[\r\n\0\f]/.test(v)) continue;
    const safe = sanitizeCssDeclarationValue(v);
    if (!safe || safe.length > 200) continue;
    if (/url\s*\(/i.test(safe)) continue;
    out[k] = safe;
  }
  return out;
}

export function sanitizeTailwindList(raw: unknown): string[] {
  if (typeof raw === 'string') {
    return raw
      .split(/\s+/)
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is string => typeof item === 'string')
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && s.length <= 64)
    .slice(0, 20);
}

export function extractJsonObject(text: string): unknown {
  const trimmed = (text || '').trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
    if (fence?.[1]) {
      try {
        return JSON.parse(fence[1].trim());
      } catch {
        return null;
      }
    }
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(trimmed.slice(start, end + 1));
      } catch {
        return null;
      }
    }
    return null;
  }
}

export function normalizeVariantResponse(
  rawText: string,
  allowedChildVreIds?: ReadonlySet<string> | readonly string[]
): GeneratedStyleVariant[] {
  const parsed = extractJsonObject(rawText);
  if (!parsed || typeof parsed !== 'object') return [];
  const rawList = Array.isArray((parsed as { variants?: unknown }).variants)
    ? (parsed as { variants: unknown[] }).variants
    : Array.isArray(parsed)
      ? parsed
      : [];
  const allowedVreSet =
    allowedChildVreIds !== undefined
      ? new Set(
          Array.from(allowedChildVreIds)
            .map((id) => id.trim())
            .filter(Boolean)
        )
      : null;

  const normalized: GeneratedStyleVariant[] = [];
  for (let i = 0; i < rawList.length && normalized.length < 3; i++) {
    const item = rawList[i] as Record<string, unknown> | null;
    if (!item || typeof item !== 'object') continue;
    const rawCss = sanitizeCssOverrides(item.cssOverrides ?? item.styles);
    if (Object.keys(rawCss).length === 0) continue;
    const healedRoot = autoHealCssOverrides(rawCss);
    const cssOverrides = healedRoot.cssOverrides;
    const healedReasons = new Set<string>(healedRoot.healedReasons);
    const labelRaw = typeof item.label === 'string' ? item.label.trim() : '';
    const summaryRaw = typeof item.summary === 'string' ? item.summary.trim() : '';
    const diagnosisRaw = typeof item.diagnosis === 'string' ? item.diagnosis.trim().slice(0, 100) : '';
    const planRaw = typeof item.plan === 'string' ? item.plan.trim().slice(0, 100) : '';
    const idRaw = typeof item.id === 'string' ? item.id.trim() : '';
    let childPatches: StyleVariantChildPatch[] | undefined;
    if (Array.isArray(item.childPatches)) {
      const sanitizedPatches: StyleVariantChildPatch[] = [];
      const seenChildVreIds = new Set<string>();
      for (let j = 0; j < item.childPatches.length && sanitizedPatches.length < 6; j++) {
        const cp = item.childPatches[j] as Record<string, unknown> | null;
        if (!cp || typeof cp !== 'object') continue;
        const slot = typeof cp.slot === 'string' ? cp.slot.trim().slice(0, 32) : '';
        if (!slot) continue;
        const cpVreId = typeof cp.vreId === 'string' ? cp.vreId.trim() : '';
        if (!isSafeChildVreId(cpVreId)) continue;
        if (allowedVreSet !== null && !allowedVreSet.has(cpVreId)) {
          continue;
        }
        if (seenChildVreIds.has(cpVreId)) continue;
        seenChildVreIds.add(cpVreId);
        const cpRawCss = sanitizeCssOverrides(cp.cssOverrides ?? cp.styles);
        const cpHealed = autoHealCssOverrides(cpRawCss);
        for (const r of cpHealed.healedReasons) healedReasons.add(r);
        const textOverride =
          typeof cp.textOverride === 'string' && cp.textOverride.trim()
            ? cp.textOverride.trim().slice(0, 220)
            : undefined;
        if (Object.keys(cpHealed.cssOverrides).length === 0 && !textOverride) continue;
        sanitizedPatches.push({
          slot,
          vreId: cpVreId,
          cssOverrides: cpHealed.cssOverrides,
          ...(textOverride ? { textOverride } : {}),
          tailwindClasses: sanitizeTailwindList(cp.tailwindClasses),
        });
      }
      if (sanitizedPatches.length > 0) childPatches = sanitizedPatches;
    }
    normalized.push({
      id: idRaw || `variant-${i + 1}`,
      label: (labelRaw || ['Refined', 'Editorial', 'Bold'][i] || `Variant ${i + 1}`).slice(0, 28),
      summary: (summaryRaw || Object.keys(cssOverrides).slice(0, 3).join(', ')).slice(0, 90),
      ...(diagnosisRaw ? { diagnosis: diagnosisRaw } : {}),
      ...(planRaw ? { plan: planRaw } : {}),
      ...(healedReasons.size > 0 ? { healedReasons: Array.from(healedReasons) } : {}),
      cssOverrides,
      tailwindClasses: sanitizeTailwindList(item.tailwindClasses),
      ...(childPatches ? { childPatches } : {}),
    });
  }
  return normalized;
}

export function normalizeCopyResponse(rawText: string): CopyRewriteCandidate[] {
  const parsed = extractJsonObject(rawText);
  if (!parsed || typeof parsed !== 'object') return [];
  const rawList = Array.isArray((parsed as { rewrites?: unknown }).rewrites)
    ? (parsed as { rewrites: unknown[] }).rewrites
    : [];
  const tones: Array<'Crisp' | 'Action' | 'Calm'> = ['Crisp', 'Action', 'Calm'];
  const out: CopyRewriteCandidate[] = [];
  for (let i = 0; i < rawList.length && out.length < 3; i++) {
    const item = rawList[i] as Record<string, unknown> | null;
    if (!item || typeof item.text !== 'string' || !item.text.trim()) continue;
    const toneRaw = typeof item.tone === 'string' ? item.tone.trim() : '';
    const tone = tones.includes(toneRaw as 'Crisp' | 'Action' | 'Calm')
      ? (toneRaw as 'Crisp' | 'Action' | 'Calm')
      : tones[i] ?? 'Crisp';
    out.push({
      id: `byok-copy-${i + 1}`,
      tone,
      text: item.text.trim().slice(0, 220),
      rationale: typeof item.rationale === 'string' ? item.rationale.trim().slice(0, 90) : 'AI rewrite',
    });
  }
  return out;
}

export function normalizeCritiqueResponse(rawText: string, vreId?: string): CompanionFixItem[] {
  const parsed = extractJsonObject(rawText);
  if (!parsed || typeof parsed !== 'object') return [];
  const rawList = Array.isArray((parsed as { fixes?: unknown }).fixes)
    ? (parsed as { fixes: unknown[] }).fixes
    : [];
  const out: CompanionFixItem[] = [];
  for (let i = 0; i < rawList.length && out.length < 5; i++) {
    const item = rawList[i] as Record<string, unknown> | null;
    if (!item || typeof item.title !== 'string' || !item.title.trim()) continue;
    const lensRaw = typeof item.lens === 'string' ? item.lens.trim().toLowerCase() : 'usability';
    const lens =
      lensRaw === 'copy' || lensRaw === 'a11y' || lensRaw === 'brand' ? lensRaw : 'usability';
    const sevRaw = typeof item.severity === 'string' ? item.severity.trim().toLowerCase() : 'medium';
    const severity = sevRaw === 'high' || sevRaw === 'low' ? sevRaw : 'medium';
    const cssOverrides = sanitizeCssOverrides(item.cssOverrides);
    out.push({
      id: `byok_fix_${i + 1}`,
      lens,
      severity,
      title: item.title.trim().slice(0, 80),
      rationale:
        typeof item.rationale === 'string' ? item.rationale.trim().slice(0, 140) : 'Suggested refinement',
      vreId,
      ...(Object.keys(cssOverrides).length > 0 ? { cssOverrides } : {}),
      tailwindClasses: sanitizeTailwindList(item.tailwindClasses),
      ...(typeof item.textOverride === 'string' && item.textOverride.trim()
        ? { textOverride: item.textOverride.trim().slice(0, 220) }
        : {}),
      status: 'open',
    });
  }
  return out;
}

function buildSystemPrompt(
  task: 'style' | 'critic' | 'copy' | 'site-review' = 'style',
  tasteInstruction?: string,
  designContext?: string,
  hasChildSlots = false,
  referenceRestyle = false,
  knowledgeBlock?: string,
  visualSignature?: VisualSignature,
  skillsInstruction?: string
): string {
  const antiSlopLine = visualSignature
    ? `- Preserve the site's visual signature (aesthetic: ${visualSignature.aesthetic}, density: ${visualSignature.density}) instead of defaulting to generic SaaS rounded cards.`
    : "- Preserve the site's brief visualSignature (aesthetic and density) instead of defaulting to generic SaaS rounded cards.";
  const base =
    task === 'site-review'
      ? [
          'You are Morph Whole-Site AI Design Director — a principal product designer and frontend architect.',
          'Triage every recommendation strictly into two tracks and respond ONLY with strict JSON:',
          '{"archetype":"saas","archetypeSummary":"1 concise sentence","estimatedScoreLift":"+8 to +14 pts","livePatches":[{"id":"p1","title":"<=10 words","rationale":"<=20 words","lawBadge":"WCAG AA Contrast","targetVreId":"optional","targetLabel":"Hero CTA","cssOverrides":{"color":"#0F172A"}}],"redesignBlueprints":[{"id":"b1","title":"<=10 words","sectionLabel":"Hero","lawBadge":"Visual Hierarchy (F/Z-Pattern)","rationale":"<=22 words","beforeStructure":"short current pattern","afterStructure":"short proposed layout","targetFiles":["src/Hero.tsx"],"blueprintId":"optional-id","tailwindHints":["grid lg:grid-cols-12 gap-10"]}]}',
          'Rules:',
          '- Track A (`livePatches`): CSS-only safe fixes (contrast, tap target >=44px, type scale, overflow, 4px/8px spacing). NEVER propose DOM restructuring in livePatches.',
          '- Track B (`redesignBlueprints`): Structural layout/JSX redesigns (never fake CSS hacks). Cite exact source file paths when provided in the brief.',
          '- Every item MUST include an exact `lawBadge` name from the Design Knowledge Grounding below.',
          antiSlopLine,
          '- Max 4 livePatches and max 2 redesignBlueprints. Never include url(), @import, javascript:, or expression() in CSS values.',
        ]
      : task === 'copy'
      ? [
          'You are a senior UX writer. Return 3 microcopy/CTA rewrites as strict JSON:',
          '{"rewrites":[{"tone":"Crisp","text":"...","rationale":"short note"},{"tone":"Action","text":"...","rationale":"..."},{"tone":"Calm","text":"...","rationale":"..."}]}',
        ]
      : task === 'critic'
        ? [
            'You are a principal product designer doing a 3-lens critique (usability, copy, a11y). Return strict JSON:',
            '{"fixes":[{"lens":"usability","severity":"medium","title":"short title","rationale":"why","cssOverrides":{},"tailwindClasses":[],"textOverride":""}]}',
            'Keep max 4 concrete, actionable fixes. Never include url(), @import, javascript:, or expression() in CSS values.',
          ]
        : [
            'You are a principal UI design engineer crafting 3 cohesive live style variants with prompt-tailored direction names (not generic labels).',
            'Respond ONLY with strict JSON:',
            hasChildSlots
              ? '{"variants":[{"id":"v1","label":"Direction Name","diagnosis":"<=12 words on what looks weak","plan":"<=12 words on hierarchy/spacing fix","summary":"<=10 words on hierarchy & WCAG AA contrast","cssOverrides":{"padding":"24px"},"tailwindClasses":["p-6"],"childPatches":[{"slot":"heading","vreId":"...","cssOverrides":{"fontSize":"28px"},"tailwindClasses":["text-[28px]"]}]}]}'
              : '{"variants":[{"id":"v1","label":"Direction Name","diagnosis":"<=12 words on what looks weak","plan":"<=12 words on hierarchy/spacing fix","summary":"<=10 words on hierarchy & WCAG AA contrast","cssOverrides":{"padding":"16px"},"tailwindClasses":["p-4"]}]}',
            'Rules:',
            '- camelCase CSS keys only. Never include url(), @import, javascript:, or expression().',
            '- Enforce WCAG AA contrast (>= 4.5:1) and clear typographic hierarchy.',
            '- Snap spacing and border-radius values to 4px, 8px, 12px, 16px, 24px, 32px.',
            ...(referenceRestyle
              ? [
                  '- Reference Restyle Mode: Carefully analyze the attached reference screenshot and extract its surface palette, border/shadow depth, corner radius, spacing rhythm, and typography hierarchy. Map those tokens directly into structured cssOverrides and childPatches matching the live childSlots.',
                ]
              : []),
            ...(hasChildSlots
              ? ['- When childSlots are provided, include childPatches so container, heading, subtext, and CTA button refine cohesively together (include the matching vreId).']
              : []),
          ];

  if (knowledgeBlock?.trim()) {
    base.push(knowledgeBlock.trim().slice(0, 2600));
  }
  if (designContext?.trim()) {
    base.push(`Strict Host Design System (stay on-brand with these colors, fonts, and radii):\n${designContext.trim().slice(0, 1400)}`);
  }
  if (tasteInstruction?.trim()) {
    base.push(`Design Taste rules:\n${tasteInstruction.trim().slice(0, 1400)}`);
  }
  if (skillsInstruction?.trim()) {
    base.push(skillsInstruction.trim().slice(0, 2200));
  }
  return base.join('\n');
}

function buildNodeSummary(node?: FiberNodeInfo | null): NodeSummaryPayload {
  if (!node) return { componentName: 'Element' };
  const b = node.computedBox;
  return {
    componentName: node.componentName,
    textContent: node.textContent?.slice(0, 240) || undefined,
    padding: `${b.padding.top} ${b.padding.right} ${b.padding.bottom} ${b.padding.left}`,
    fontSize: b.fontSize,
    fontWeight: b.fontWeight,
    borderRadius: b.borderRadius,
    gap: b.gap,
    display: b.display,
    color: b.color,
    backgroundColor: b.backgroundColor,
  };
}

export function parseDataUrlParts(dataUrl?: string): { mimeType: string; base64: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  return { mimeType: m[1], base64: m[2] };
}

function normalizeServerBaseUrl(raw?: string): string {
  const trimmed = (raw || '').trim().replace(/\/+$/, '');
  if (trimmed) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return `${parsed.protocol}//${parsed.host}${parsed.pathname === '/' ? '' : parsed.pathname}`.replace(/\/+$/, '');
      }
    } catch {
      // Fall back to default local server
    }
  }
  return 'http://localhost:3000';
}

export function resolveServerGeminiUrl(
  path: '/api/gemini/generate' | '/api/gemini/test' | '/api/gemini/stream',
  serverBaseUrl?: string
): string {
  const isWindowExtension =
    typeof window !== 'undefined' && window.location?.protocol === 'chrome-extension:';
  const isWorkerExtension =
    typeof self !== 'undefined' &&
    (self as { location?: { protocol?: string } }).location?.protocol === 'chrome-extension:';
  if (isWindowExtension || isWorkerExtension) {
    return `${normalizeServerBaseUrl(serverBaseUrl)}${path}`;
  }
  return path;
}

/**
 * Safely trims a serialized JSON site brief to `maxChars` without ever slicing
 * mid-JSON syntax. Progressively shrinks secondary arrays and long string fields,
 * guaranteeing valid JSON output.
 */
export function truncateSiteBriefSummary(rawBrief: string, maxChars = 3200): string {
  const trimmed = (rawBrief || '').trim();
  if (!trimmed) return '{}';
  if (trimmed.length <= maxChars) {
    try {
      JSON.parse(trimmed);
      return trimmed;
    } catch {
      return JSON.stringify({ truncated: true, preview: trimmed.slice(0, Math.max(0, maxChars - 40)) });
    }
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return JSON.stringify({ truncated: true, preview: trimmed.slice(0, Math.max(0, maxChars - 40)) });
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return JSON.stringify({ truncated: true });
  }

  const clone = JSON.parse(JSON.stringify(parsed)) as Record<string, unknown>;
  const trySerialize = () => {
    const out = JSON.stringify(clone);
    return out.length <= maxChars ? out : null;
  };

  // Step 1: Trim verbose string fields first
  const stringTrimSteps: Array<[string, number]> = [
    ['designMdSummary', 600],
    ['archetypeSummary', 220],
    ['designMdSummary', 260],
    ['title', 120],
    ['url', 160],
    ['designMdSummary', 100],
  ];
  for (const [key, limit] of stringTrimSteps) {
    if (typeof clone[key] === 'string' && (clone[key] as string).length > limit) {
      clone[key] = (clone[key] as string).slice(0, limit);
    }
    const ok = trySerialize();
    if (ok) return ok;
  }

  // Step 2: Progressively shrink secondary arrays
  const arrayKeys = ['topAuditIssues', 'sections', 'paletteHexes', 'fontFamilies'];
  for (const limit of [4, 2, 1, 0]) {
    for (const key of arrayKeys) {
      if (Array.isArray(clone[key]) && (clone[key] as unknown[]).length > limit) {
        clone[key] = (clone[key] as unknown[]).slice(0, limit);
      }
      const ok = trySerialize();
      if (ok) return ok;
    }
  }

  // Step 3: Keep only core identity fields
  const minimal: Record<string, unknown> = { truncated: true };
  for (const key of ['archetype', 'auditScore', 'auditIssueCounts', 'visualSignature', 'focusedSection']) {
    if (clone[key] !== undefined) {
      minimal[key] = clone[key];
      const serialized = JSON.stringify(minimal);
      if (serialized.length > maxChars) {
        delete minimal[key];
      }
    }
  }
  const finalMinimal = JSON.stringify(minimal);
  if (finalMinimal.length <= maxChars) return finalMinimal;
  return JSON.stringify({ truncated: true });
}

const RETRYABLE_HTTP_STATUSES = new Set([429, 502, 503]);
const MAX_RETRY_DELAY_MS = 2000;

function parseRetryAfterHeaderMs(res: Response): number {
  const raw = res.headers?.get?.('retry-after');
  if (!raw) return 250;
  const trimmed = raw.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(0, Math.round(seconds * 1000)));
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return Math.min(MAX_RETRY_DELAY_MS, Math.max(0, dateMs - Date.now()));
  }
  return 250;
}

function waitWithAbort(delayMs: number, signal?: AbortSignal): Promise<void> {
  if (delayMs <= 0) return Promise.resolve();
  if (signal?.aborted) {
    return Promise.reject(new DOMException('Request aborted', 'AbortError'));
  }
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, delayMs);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException('Request aborted', 'AbortError'));
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

async function fetchWithSingleRetry(
  url: string,
  init: RequestInit,
  signal?: AbortSignal
): Promise<Response> {
  const firstRes = await fetch(url, init);
  if (!RETRYABLE_HTTP_STATUSES.has(firstRes.status)) {
    return firstRes;
  }
  const delayMs = parseRetryAfterHeaderMs(firstRes);
  await waitWithAbort(delayMs, signal);
  return fetch(url, init);
}

export async function callByokText(req: RemoteVariantRequest): Promise<AiTransportResult> {
  const { aiProvider, aiApiKey, aiModel, aiBaseUrl, serverBaseUrl } = req.settings;
  if (aiProvider === 'none') {
    return { ok: false, error: 'BYOK disabled' };
  }
  const key = (aiApiKey || '').trim();
  if (aiProvider !== 'custom' && aiProvider !== 'gemini' && !key) {
    return { ok: false, error: `${aiProvider} API key is empty` };
  }

  const task = req.task ?? 'style';
  let parsedVisualSignature: VisualSignature | undefined;
  if (task === 'site-review' && req.siteBriefSummary) {
    try {
      const briefObj = JSON.parse(req.siteBriefSummary) as { visualSignature?: VisualSignature };
      if (
        briefObj?.visualSignature &&
        typeof briefObj.visualSignature.aesthetic === 'string' &&
        typeof briefObj.visualSignature.density === 'string'
      ) {
        parsedVisualSignature = briefObj.visualSignature;
      }
    } catch {
      // Ignore malformed brief summary; prompt still enforces generic anti-slop line
    }
  }
  const systemPrompt = buildSystemPrompt(
    task,
    req.tasteInstruction,
    req.designContext,
    Boolean(req.childSlots && req.childSlots.length > 0),
    Boolean(req.referenceRestyle),
    req.knowledgeBlock,
    parsedVisualSignature,
    req.skillsInstruction
  );
  const userPrompt =
    task === 'site-review' && req.siteBriefSummary
      ? JSON.stringify({
          request: req.prompt.trim().slice(0, 450),
          brief: truncateSiteBriefSummary(req.siteBriefSummary, 3200),
        })
      : JSON.stringify({
          request: req.prompt.trim().slice(0, 450),
          element: req.nodeSummary,
          ...(req.childSlots && req.childSlots.length > 0 ? { childSlots: req.childSlots } : {}),
        });
  const model = (aiModel || '').trim() || DEFAULT_AI_MODELS[aiProvider];
  const img = parseDataUrlParts(req.screenshotDataUrl);
  const controller = new AbortController();
  const externalSignal = req.signal;
  if (externalSignal?.aborted) {
    return { ok: false, error: 'Request aborted' };
  }
  const onExternalAbort = () => controller.abort();
  externalSignal?.addEventListener('abort', onExternalAbort, { once: true });
  const timer = setTimeout(() => controller.abort(), task === 'site-review' ? 25000 : 16000);

  try {
    if (aiProvider === 'gemini') {
      if (key) {
        const directUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const parts: Array<Record<string, unknown>> = img
          ? [{ inlineData: { mimeType: img.mimeType, data: img.base64 } }, { text: userPrompt }]
          : [{ text: userPrompt }];
        const res = await fetchWithSingleRetry(
          directUrl,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key,
            },
            signal: controller.signal,
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ parts }],
              generationConfig: {
                responseMimeType: 'application/json',
                temperature: 0.55,
              },
            }),
          },
          controller.signal
        );
        if (!res.ok) {
          return { ok: false, error: formatAiHttpError('Gemini', res.status) };
        }
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        };
        const text =
          data.candidates?.[0]?.content?.parts
            ?.map((p) => p.text ?? '')
            .join('') ?? '';
        return { ok: true, text };
      }

      const res = await fetchWithSingleRetry(
        resolveServerGeminiUrl('/api/gemini/generate', serverBaseUrl),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: controller.signal,
          body: JSON.stringify({
            model,
            systemPrompt,
            userPrompt,
            responseMimeType: 'application/json',
            ...(req.screenshotDataUrl ? { screenshotDataUrl: req.screenshotDataUrl } : {}),
          }),
        },
        controller.signal
      );
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        text?: string;
        error?: string;
      } | null;
      if (!res.ok || data?.ok === false) {
        return { ok: false, error: data?.error || formatAiHttpError('Gemini', res.status) };
      }
      return { ok: true, text: data?.text ?? '' };
    }

    if (aiProvider === 'openai' || aiProvider === 'custom') {
      const isCustom = aiProvider === 'custom';
      const url = isCustom
        ? buildOpenAiCompatibleChatUrl(aiBaseUrl)
        : 'https://api.openai.com/v1/chat/completions';
      const headers = buildOpenAiCompatibleHeaders(key);
      const userContent: string | Array<Record<string, unknown>> = img
        ? [
            { type: 'text', text: userPrompt },
            { type: 'image_url', image_url: { url: req.screenshotDataUrl } },
          ]
        : userPrompt;
      const bodyPayload: Record<string, unknown> = {
        model,
        temperature: 0.55,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userContent },
        ],
      };
      if (!isCustom) {
        bodyPayload.response_format = { type: 'json_object' };
      }
      const res = await fetchWithSingleRetry(
        url,
        {
          method: 'POST',
          headers,
          signal: controller.signal,
          body: JSON.stringify(bodyPayload),
        },
        controller.signal
      );
      if (!res.ok) {
        return { ok: false, error: formatAiHttpError(isCustom ? 'Custom AI' : 'OpenAI', res.status) };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      return { ok: true, text: data.choices?.[0]?.message?.content ?? '' };
    }

    // Anthropic Messages API
    const contentBlocks: Array<Record<string, unknown>> = img
      ? [
          {
            type: 'image',
            source: { type: 'base64', media_type: img.mimeType, data: img.base64 },
          },
          { type: 'text', text: userPrompt },
        ]
      : [{ type: 'text', text: userPrompt }];

    const res = await fetchWithSingleRetry(
      'https://api.anthropic.com/v1/messages',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          max_tokens: task === 'site-review' ? 1600 : 900,
          system: systemPrompt,
          messages: [{ role: 'user', content: contentBlocks }],
        }),
      },
      controller.signal
    );
    if (!res.ok) {
      return { ok: false, error: formatAiHttpError('Anthropic', res.status) };
    }
    const data = (await res.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const text = data.content?.find((b) => b.type === 'text')?.text ?? '';
    return { ok: true, text };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? externalSignal?.aborted
            ? 'Request aborted'
            : 'Request timed out'
          : 'Network request failed',
    };
  } finally {
    externalSignal?.removeEventListener('abort', onExternalAbort);
    clearTimeout(timer);
  }
}

export const ByokTransport: AiTransport = {
  id: 'byok',
  execute: callByokText,
};

interface BuiltInLanguageModelSession {
  prompt(input: string): Promise<string>;
  destroy?: () => void;
}

interface BuiltInLanguageModelApi {
  availability?: () => Promise<string>;
  create(options?: { systemPrompt?: string }): Promise<BuiltInLanguageModelSession>;
}

/**
 * Progressive offline fallback using Chrome's built-in on-device `LanguageModel` API
 * when available and `aiProvider === 'none'`.
 */
async function tryOnDeviceLanguageModel(
  systemPrompt: string,
  userPrompt: string
): Promise<string | null> {
  if (typeof globalThis === 'undefined' || !('LanguageModel' in globalThis)) {
    return null;
  }
  try {
    const api = (globalThis as unknown as { LanguageModel?: BuiltInLanguageModelApi }).LanguageModel;
    if (!api || typeof api.create !== 'function') return null;
    if (typeof api.availability === 'function') {
      const state = await api.availability();
      if (state === 'unavailable' || state === 'no') return null;
    }
    const session = await api.create({ systemPrompt });
    try {
      const out = await session.prompt(userPrompt);
      return typeof out === 'string' && out.trim() ? out : null;
    } finally {
      session.destroy?.();
    }
  } catch {
    return null;
  }
}

export function formatAiHttpError(provider: string, status: number): string {
  const hint =
    status === 401
      ? ' (invalid API key)'
      : status === 403
        ? ' (check host permission or key access)'
        : status === 429
          ? ' (rate limit reached — try again shortly)'
          : status >= 500
            ? ' (provider temporarily unavailable)'
            : '';
  return `${provider} HTTP ${status}${hint}`;
}

/**
 * Lightweight connectivity check for AI provider settings (`10000ms` timeout).
 * Gemini uses direct BYOK (`x-goog-api-key`) when a key is provided, and falls
 * back to the optional local `/api/gemini/test` server route when left empty.
 */
export async function testAiConnection(
  settings: AiClientSettings
): Promise<{ ok: true; model: string } | { ok: false; error: string }> {
  const { aiProvider, aiApiKey, aiModel, aiBaseUrl } = settings;
  if (aiProvider === 'none') {
    return { ok: false, error: 'Local engine is active — no API key needed.' };
  }
  const key = (aiApiKey || '').trim();
  if (aiProvider !== 'custom' && aiProvider !== 'gemini' && !key) {
    return { ok: false, error: 'API key is empty.' };
  }
  const model = (aiModel || '').trim() || DEFAULT_AI_MODELS[aiProvider];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);

  try {
    if (aiProvider === 'gemini') {
      if (key) {
        const directUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const res = await fetch(directUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': key,
          },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: 'Reply with OK' }] }],
            generationConfig: { maxOutputTokens: 8, temperature: 0 },
          }),
        });
        if (!res.ok) {
          return { ok: false, error: formatAiHttpError('Gemini', res.status) };
        }
        return { ok: true, model };
      }

      const res = await fetch(resolveServerGeminiUrl('/api/gemini/test', settings.serverBaseUrl), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({ model }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        model?: string;
        error?: string;
      } | null;
      if (!res.ok || data?.ok === false) {
        return { ok: false, error: data?.error || formatAiHttpError('Gemini', res.status) };
      }
      return { ok: true, model: data?.model || model };
    }

    if (aiProvider === 'openai' || aiProvider === 'custom') {
      const isCustom = aiProvider === 'custom';
      const url = isCustom
        ? buildOpenAiCompatibleChatUrl(aiBaseUrl)
        : 'https://api.openai.com/v1/chat/completions';
      const res = await fetch(url, {
        method: 'POST',
        headers: buildOpenAiCompatibleHeaders(key),
        signal: controller.signal,
        body: JSON.stringify({
          model,
          max_tokens: 8,
          temperature: 0,
          messages: [{ role: 'user', content: 'Reply with OK' }],
        }),
      });
      if (!res.ok) {
        return { ok: false, error: formatAiHttpError(isCustom ? 'Custom AI' : 'OpenAI', res.status) };
      }
      return { ok: true, model };
    }

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      signal: controller.signal,
      body: JSON.stringify({
        model,
        max_tokens: 8,
        messages: [{ role: 'user', content: 'Reply with OK' }],
      }),
    });
    if (!res.ok) return { ok: false, error: formatAiHttpError('Anthropic', res.status) };
    return { ok: true, model };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      error: isAbort ? 'Request timed out (10s)' : err instanceof Error ? err.message : 'Network error',
    };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Executes a BYOK request inside `src/background.ts` to avoid page CORS issues.
 * Never logs API keys or headers.
 */
export async function requestRemoteVariants(
  req: RemoteVariantRequest,
  transport: AiTransport = ByokTransport
): Promise<
  | {
      ok: true;
      variants?: GeneratedStyleVariant[];
      rewrites?: CopyRewriteCandidate[];
      fixes?: CompanionFixItem[];
      rawText?: string;
    }
  | { ok: false; error: string }
> {
  const res = await transport.execute(req);
  if (!res.ok) return res;
  const task = req.task ?? 'style';

  if (task === 'site-review') {
    if (!res.text.trim()) return { ok: false, error: 'Provider returned empty site review' };
    return { ok: true, rawText: res.text };
  }

  if (task === 'copy') {
    const rewrites = normalizeCopyResponse(res.text);
    if (rewrites.length === 0) return { ok: false, error: 'Provider returned no valid rewrites' };
    return { ok: true, rewrites };
  }

  if (task === 'critic') {
    const fixes = normalizeCritiqueResponse(res.text);
    if (fixes.length === 0) return { ok: false, error: 'Provider returned no valid fixes' };
    return { ok: true, fixes };
  }

  const allowedChildVreIds = req.childSlots
    ? req.childSlots
        .map((s) => s.vreId)
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    : undefined;
  const variants = normalizeVariantResponse(res.text, allowedChildVreIds);
  if (variants.length === 0) {
    return { ok: false, error: 'Provider returned no valid style variants' };
  }
  return { ok: true, variants };
}

let variantRequestCounter = 0;
function createVariantRequestId(prefix: string): string {
  variantRequestCounter += 1;
  return `${prefix}-${Date.now()}-${variantRequestCounter}`;
}

function resolveRemoteSource(settings: AiClientSettings): AiResultSource {
  return settings.aiProvider === 'gemini' && !(settings.aiApiKey || '').trim() ? 'server' : 'ai';
}

function sendAbortAiRequestSafe(requestId: string): void {
  try {
    if (isExtensionContextValid() && typeof chrome.runtime.sendMessage === 'function') {
      void chrome.runtime.sendMessage({
        type: 'ABORT_AI_REQUEST',
        requestId,
      } satisfies ExtensionMessage);
    }
  } catch {
    // Ignore abort errors during extension teardown
  }
}

function attachCritiqueMeta(
  items: CompanionFixItem[],
  source: AiResultSource,
  fallbackReason?: string
): CritiqueFixesResult {
  const out = items as CritiqueFixesResult;
  Object.defineProperty(out, 'source', {
    value: source,
    enumerable: false,
    configurable: true,
  });
  if (fallbackReason) {
    Object.defineProperty(out, 'fallbackReason', {
      value: fallbackReason,
      enumerable: false,
      configurable: true,
    });
  }
  return out;
}

function toGeneratedVariants(items: StyleVariantCandidate[]): GeneratedStyleVariant[] {
  return items.map((v) => {
    const healed = autoHealCssOverrides(v.cssOverrides);
    return {
      id: v.id,
      label: v.label,
      summary: v.summary,
      ...(v.diagnosis ? { diagnosis: v.diagnosis } : {}),
      ...(v.plan ? { plan: v.plan } : {}),
      ...(healed.healedReasons.length > 0 ? { healedReasons: healed.healedReasons } : {}),
      cssOverrides: healed.cssOverrides,
      tailwindClasses: v.tailwindClasses,
      ...(v.childPatches ? { childPatches: v.childPatches } : {}),
    };
  });
}

export async function generateLiveStyleVariants(params: {
  prompt: string;
  node?: FiberNodeInfo | null;
  tasteInstruction?: string;
  designContext?: string;
  childSlots?: ChildSlotSummary[];
  screenshotDataUrl?: string;
  referenceRestyle?: boolean;
  signal?: AbortSignal;
  requestId?: string;
  settings: AiClientSettings;
}): Promise<GenerateVariantsResult> {
  const {
    prompt,
    node,
    tasteInstruction,
    designContext,
    childSlots,
    screenshotDataUrl,
    referenceRestyle,
    signal,
    requestId,
    settings,
  } = params;
  if (signal?.aborted) {
    throw new DOMException('Request aborted', 'AbortError');
  }
  const localFallback = () => toGeneratedVariants(buildLocalStyleVariants(prompt, node));

  if (settings.aiProvider === 'none') {
    return {
      source: 'local',
      provider: 'none',
      variants: localFallback(),
    };
  }

  if (typeof chrome !== 'undefined' && typeof chrome.runtime?.sendMessage === 'function') {
    const activeRequestId = requestId || createVariantRequestId('morph-var');
    try {
      const msg: ExtensionMessage = {
        type: 'GENERATE_AI_VARIANTS',
        requestId: activeRequestId,
        task: 'style',
        prompt,
        nodeSummary: buildNodeSummary(node),
        screenshotDataUrl,
        referenceRestyle,
        tasteInstruction,
        designContext,
        childSlots,
        settings,
      };
      const res = await new Promise<
        { ok: true; variants?: GeneratedStyleVariant[] } | { ok: false; error?: string } | undefined
      >((resolve, reject) => {
        if (signal?.aborted) {
          sendAbortAiRequestSafe(activeRequestId);
          reject(new DOMException('Request aborted', 'AbortError'));
          return;
        }
        const onAbort = () => {
          sendAbortAiRequestSafe(activeRequestId);
          reject(new DOMException('Request aborted', 'AbortError'));
        };
        signal?.addEventListener('abort', onAbort, { once: true });
        Promise.resolve(chrome.runtime.sendMessage(msg))
          .then((result) => {
            signal?.removeEventListener('abort', onAbort);
            resolve(
              result as
                | { ok: true; variants?: GeneratedStyleVariant[] }
                | { ok: false; error?: string }
                | undefined
            );
          })
          .catch((err) => {
            signal?.removeEventListener('abort', onAbort);
            reject(err);
          });
      });
      if (signal?.aborted) {
        throw new DOMException('Request aborted', 'AbortError');
      }
      if (res?.ok && Array.isArray(res.variants) && res.variants.length > 0) {
        return {
          source: resolveRemoteSource(settings),
          provider: settings.aiProvider,
          variants: res.variants,
        };
      }
      return {
        source: 'local',
        provider: settings.aiProvider,
        variants: localFallback(),
        fallbackReason:
          res && !res.ok
            ? res.error || 'Provider request failed — used local variants'
            : 'Provider returned no style variants — used local variants',
      };
    } catch (err) {
      if (signal?.aborted || (err instanceof DOMException && err.name === 'AbortError')) {
        throw err;
      }
      const errMsg = err instanceof Error && err.message ? err.message : 'Network or extension proxy error';
      return {
        source: 'local',
        provider: settings.aiProvider,
        variants: localFallback(),
        fallbackReason: errMsg,
      };
    }
  }

  return {
    source: 'local',
    provider: settings.aiProvider,
    variants: localFallback(),
    fallbackReason: 'Extension runtime unavailable — used local variants',
  };
}

export async function generateCopyRewrites(params: {
  prompt: string;
  node?: FiberNodeInfo | null;
  tasteInstruction?: string;
  settings: AiClientSettings;
}): Promise<{ source: AiResultSource; rewrites: CopyRewriteCandidate[]; fallbackReason?: string }> {
  const { prompt, node, tasteInstruction, settings } = params;
  const localFallback = () => buildCopyRewrites(node?.textContent, prompt);

  if (settings.aiProvider === 'none') {
    const rawOnDevice = await tryOnDeviceLanguageModel(
      buildSystemPrompt('copy', tasteInstruction),
      JSON.stringify({ request: prompt.trim().slice(0, 320), element: buildNodeSummary(node) })
    );
    if (rawOnDevice) {
      const rewrites = normalizeCopyResponse(rawOnDevice);
      if (rewrites.length > 0) return { source: 'on-device', rewrites };
    }
    return { source: 'local', rewrites: localFallback() };
  }

  if (typeof chrome !== 'undefined' && typeof chrome.runtime?.sendMessage === 'function') {
    try {
      const msg: ExtensionMessage = {
        type: 'GENERATE_AI_VARIANTS',
        task: 'copy',
        prompt,
        nodeSummary: buildNodeSummary(node),
        tasteInstruction,
        settings,
      };
      const res = (await chrome.runtime.sendMessage(msg)) as
        | { ok: true; rewrites?: CopyRewriteCandidate[] }
        | { ok: false; error?: string }
        | undefined;
      if (res?.ok && Array.isArray(res.rewrites) && res.rewrites.length > 0) {
        return { source: resolveRemoteSource(settings), rewrites: res.rewrites };
      }
      return {
        source: 'local',
        rewrites: localFallback(),
        fallbackReason:
          res && !res.ok
            ? res.error || 'Copy rewrite provider request failed'
            : 'Provider returned no valid copy rewrites',
      };
    } catch (err) {
      return {
        source: 'local',
        rewrites: localFallback(),
        fallbackReason:
          err instanceof Error && err.message ? err.message : 'Copy rewrite request failed',
      };
    }
  }
  return {
    source: 'local',
    rewrites: localFallback(),
    fallbackReason: 'Extension runtime unavailable — used local copy rewrites',
  };
}

export async function generateByokCritiqueFixes(params: {
  prompt: string;
  node?: FiberNodeInfo | null;
  tasteInstruction?: string;
  designContext?: string;
  childSlots?: ChildSlotSummary[];
  screenshotDataUrl?: string;
  settings: AiClientSettings;
}): Promise<CritiqueFixesResult> {
  const { prompt, node, tasteInstruction, designContext, childSlots, screenshotDataUrl, settings } = params;
  if (settings.aiProvider === 'none') {
    const rawOnDevice = await tryOnDeviceLanguageModel(
      buildSystemPrompt('critic', tasteInstruction, designContext),
      JSON.stringify({ request: prompt.trim().slice(0, 320), element: buildNodeSummary(node) })
    );
    if (rawOnDevice) {
      const fixes = normalizeCritiqueResponse(rawOnDevice, node?.vreId);
      if (fixes.length > 0) {
        return attachCritiqueMeta(
          fixes.map((f) => ({ ...f, componentName: node?.componentName })),
          'on-device'
        );
      }
    }
    return attachCritiqueMeta([], 'local');
  }
  if (typeof chrome === 'undefined' || typeof chrome.runtime?.sendMessage !== 'function') {
    return attachCritiqueMeta([], 'local', 'Extension runtime unavailable');
  }
  try {
    const msg: ExtensionMessage = {
      type: 'GENERATE_AI_VARIANTS',
      task: 'critic',
      prompt,
      nodeSummary: buildNodeSummary(node),
      screenshotDataUrl,
      tasteInstruction,
      designContext,
      childSlots,
      settings,
    };
    const res = (await chrome.runtime.sendMessage(msg)) as
      | { ok: true; fixes?: CompanionFixItem[] }
      | { ok: false; error?: string }
      | undefined;
    if (res?.ok && Array.isArray(res.fixes)) {
      return attachCritiqueMeta(
        res.fixes.map((f) => ({
          ...f,
          vreId: node?.vreId,
          componentName: node?.componentName,
        })),
        resolveRemoteSource(settings)
      );
    }
    return attachCritiqueMeta(
      [],
      'local',
      res && !res.ok
        ? res.error || 'Critique provider request failed'
        : 'Provider returned no valid critique fixes'
    );
  } catch (err) {
    return attachCritiqueMeta(
      [],
      'local',
      err instanceof Error && err.message ? err.message : 'Critique request failed'
    );
  }
}


export type GeminiModelTier = 'fast' | 'deep';

export const GEMINI_TIER_MODELS: Readonly<Record<GeminiModelTier, string>> = {
  fast: 'gemini-2.5-flash',
  deep: 'gemini-2.5-pro',
};

export function resolveGeminiModelForTier(tier: GeminiModelTier): string {
  return GEMINI_TIER_MODELS[tier];
}

interface StreamPortEvent {
  type?: 'STREAM_CHUNK' | 'STREAM_DONE' | 'STREAM_ERROR';
  requestId?: string;
  chunk?: string;
  status?: number;
  error?: string;
}

function createSseAccumulator(
  mode: 'direct' | 'server',
  onDelta?: (delta: string, accumulated: string) => void
): {
  push: (chunk: string) => { error?: string } | null;
  getText: () => string;
} {
  let buffer = '';
  let accumulated = '';

  return {
    push(chunk: string) {
      buffer += chunk;
      if (mode === 'direct') {
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const raw = trimmed.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          let parsed: {
            error?: { message?: string };
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          try {
            parsed = JSON.parse(raw) as typeof parsed;
          } catch {
            continue;
          }
          if (parsed.error?.message) {
            return { error: parsed.error.message };
          }
          const delta =
            parsed.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
          if (delta) {
            accumulated += delta;
            onDelta?.(delta, accumulated);
          }
        }
        return null;
      }

      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        const line = block.split('\n').find((l) => l.startsWith('data:'));
        if (!line) continue;
        const raw = line.slice(5).trim();
        if (!raw) continue;
        let evt: { type?: string; text?: string; error?: string };
        try {
          evt = JSON.parse(raw) as { type?: string; text?: string; error?: string };
        } catch {
          continue;
        }
        if (evt.type === 'delta' && typeof evt.text === 'string' && evt.text) {
          accumulated += evt.text;
          onDelta?.(evt.text, accumulated);
        } else if (evt.type === 'error') {
          return { error: evt.error || 'Streaming failed' };
        } else if (evt.type === 'done' && typeof evt.text === 'string' && !accumulated) {
          accumulated = evt.text;
        }
      }
      return null;
    },
    getText() {
      return accumulated;
    },
  };
}

function streamViaExtensionPort(params: {
  url: string;
  headers: Record<string, string>;
  body: string;
  mode: 'direct' | 'server';
  onDelta?: (delta: string, accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  return new Promise((resolve) => {
    if (params.signal?.aborted) {
      resolve({ ok: false, error: 'Stream canceled' });
      return;
    }

    const requestId = createVariantRequestId('morph-stream');
    const parser = createSseAccumulator(params.mode, params.onDelta);
    let settled = false;
    let port: chrome.runtime.Port | null = null;

    const cleanup = () => {
      params.signal?.removeEventListener('abort', onAbort);
      if (port) {
        try {
          port.disconnect();
        } catch {
          // Ignore disconnect errors
        }
        port = null;
      }
    };

    const finish = (result: { ok: true; text: string } | { ok: false; error: string }) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(result);
    };

    const onAbort = () => {
      try {
        port?.postMessage({ type: 'ABORT_STREAM', requestId });
      } catch {
        // Ignore abort send errors
      }
      finish({ ok: false, error: 'Stream canceled' });
    };

    try {
      port = chrome.runtime.connect({ name: 'morph-ai-stream' });
    } catch (err) {
      finish({
        ok: false,
        error: err instanceof Error ? err.message : 'Could not open AI stream port',
      });
      return;
    }

    params.signal?.addEventListener('abort', onAbort, { once: true });

    port.onMessage.addListener((msg: StreamPortEvent) => {
      if (!msg || msg.requestId !== requestId) return;
      if (msg.type === 'STREAM_CHUNK' && typeof msg.chunk === 'string') {
        const parseErr = parser.push(msg.chunk);
        if (parseErr?.error) {
          try {
            port?.postMessage({ type: 'ABORT_STREAM', requestId });
          } catch {
            // Ignore abort send errors
          }
          finish({ ok: false, error: parseErr.error });
        }
      } else if (msg.type === 'STREAM_ERROR') {
        const errMsg =
          typeof msg.status === 'number' && msg.status >= 400
            ? msg.error || formatAiHttpError('Gemini', msg.status)
            : msg.error || 'Streaming failed';
        finish({ ok: false, error: errMsg });
      } else if (msg.type === 'STREAM_DONE') {
        finish({ ok: true, text: parser.getText() });
      }
    });

    port.onDisconnect.addListener(() => {
      if (!settled) {
        const lastErr = chrome.runtime?.lastError?.message;
        finish({ ok: false, error: lastErr || 'AI stream disconnected' });
      }
    });

    try {
      port.postMessage({
        type: 'START_STREAM',
        requestId,
        url: params.url,
        init: {
          method: 'POST',
          headers: params.headers,
          body: params.body,
        },
      });
    } catch (err) {
      finish({
        ok: false,
        error: err instanceof Error ? err.message : 'Failed to start AI stream',
      });
    }
  });
}

/**
 * Streams plain text deltas from Gemini directly via BYOK (`x-goog-api-key`
 * header) when `apiKey` is provided, falling back to `/api/gemini/stream`
 * when no key is set. Routes through the MV3 `morph-ai-stream` port inside
 * extension content scripts to bypass host CSP `connect-src`.
 */
export async function streamGeminiText(params: {
  userPrompt: string;
  systemPrompt?: string;
  model?: string;
  apiKey?: string;
  serverBaseUrl?: string;
  screenshotDataUrl?: string;
  onDelta?: (delta: string, accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const { userPrompt, systemPrompt, model, apiKey, serverBaseUrl, screenshotDataUrl, onDelta, signal } =
    params;
  const key = (apiKey || '').trim();
  const effectiveModel = (model || '').trim() || DEFAULT_AI_MODELS.gemini;
  const img = parseDataUrlParts(screenshotDataUrl);

  const isDirect = Boolean(key);
  const url = isDirect
    ? `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(effectiveModel)}:streamGenerateContent?alt=sse`
    : resolveServerGeminiUrl('/api/gemini/stream', serverBaseUrl);
  const headers: Record<string, string> = isDirect
    ? {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
      }
    : { 'Content-Type': 'application/json' };
  const body = isDirect
    ? JSON.stringify({
        ...(systemPrompt
          ? { systemInstruction: { parts: [{ text: systemPrompt }] } }
          : {}),
        contents: [
          {
            parts: img
              ? [{ inlineData: { mimeType: img.mimeType, data: img.base64 } }, { text: userPrompt }]
              : [{ text: userPrompt }],
          },
        ],
      })
    : JSON.stringify({
        userPrompt,
        ...(systemPrompt ? { systemPrompt } : {}),
        ...(model ? { model } : {}),
        ...(screenshotDataUrl ? { screenshotDataUrl } : {}),
      });

  if (isExtensionContextValid() && typeof chrome.runtime.connect === 'function') {
    return streamViaExtensionPort({
      url,
      headers,
      body,
      mode: isDirect ? 'direct' : 'server',
      onDelta,
      signal,
    });
  }

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers,
      signal,
      body,
    });
    if (!res.ok || !res.body) {
      if (!isDirect) {
        const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
        return { ok: false, error: errJson?.error || formatAiHttpError('Gemini', res.status) };
      }
      return { ok: false, error: formatAiHttpError('Gemini', res.status) };
    }

    const parser = createSseAccumulator(isDirect ? 'direct' : 'server', onDelta);
    const reader = res.body.getReader();
    const decoder = new TextDecoder();

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      const parseErr = parser.push(decoder.decode(value, { stream: true }));
      if (parseErr?.error) {
        return { ok: false, error: parseErr.error };
      }
    }
    const tail = decoder.decode();
    if (tail) {
      const parseErr = parser.push(tail);
      if (parseErr?.error) {
        return { ok: false, error: parseErr.error };
      }
    }
    return { ok: true, text: parser.getText() };
  } catch (err) {
    return {
      ok: false,
      error:
        err instanceof Error && err.name === 'AbortError'
          ? 'Stream canceled'
          : 'Network error during stream',
    };
  }
}


