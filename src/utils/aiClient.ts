import type {
  EditSession,
  ExtensionMessage,
  FiberNodeInfo,
  LiveDesignPatch,
  SiteDesignDirectorPlan,
  StructuralRedesignCard,
} from '../types/editor';
import type { ChildSlotSummary } from './aiDesignContext';
import { autoHealCssOverrides } from './aiAutoHeal';
import {
  buildCopyRewrites,
  buildLocalStyleVariants,
  type CopyRewriteCandidate,
  type StyleVariantCandidate,
  type StyleVariantChildPatch,
} from './aiIntentParser';
import type { CompanionFixItem } from './companionCritique';
import {
  ALL_DESIGN_RULES,
  SECTION_BLUEPRINTS,
  formatKnowledgePromptBlock,
  selectRelevantDesignRules,
  type WebsiteArchetype,
} from './designKnowledge';
import {
  buildOfflineDesignDirectorPlan,
  inferVisualSignature,
  type OfflineDesignDirectorPlan,
  type SiteSectionItem,
  type VisualSignature,
  type WholeSiteBrief,
} from './siteIntelligence';
import {
  DEFAULT_AI_MODELS,
  DEFAULT_CUSTOM_AI_BASE_URL,
  normalizeAiBaseUrl,
  type MorphAiProvider,
} from './settingsStore';

export interface AiClientSettings {
  aiProvider: MorphAiProvider;
  aiApiKey: string;
  aiModel: string;
  aiBaseUrl?: string;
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
  designContext?: string;
  childSlots?: ChildSlotSummary[];
  settings: AiClientSettings;
}

export interface GenerateVariantsResult {
  source: 'local' | 'remote';
  provider: MorphAiProvider;
  variants: GeneratedStyleVariant[];
  fallbackReason?: string;
}

const ALLOWED_CSS_PROP_RE = /^[a-zA-Z][a-zA-Z0-9-]{0,40}$/;

function sanitizeCssOverrides(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (!ALLOWED_CSS_PROP_RE.test(k)) continue;
    if (typeof v !== 'string') continue;
    const trimmed = v.trim();
    if (!trimmed || trimmed.length > 200) continue;
    if (/javascript:|expression\s*\(|@import|url\s*\(/i.test(trimmed)) continue;
    out[k] = trimmed;
  }
  return out;
}

function sanitizeTailwindList(raw: unknown): string[] {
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

function extractJsonObject(text: string): unknown {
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

export function normalizeVariantResponse(rawText: string): GeneratedStyleVariant[] {
  const parsed = extractJsonObject(rawText);
  if (!parsed || typeof parsed !== 'object') return [];
  const rawList = Array.isArray((parsed as { variants?: unknown }).variants)
    ? (parsed as { variants: unknown[] }).variants
    : Array.isArray(parsed)
      ? parsed
      : [];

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
      for (let j = 0; j < item.childPatches.length && sanitizedPatches.length < 6; j++) {
        const cp = item.childPatches[j] as Record<string, unknown> | null;
        if (!cp || typeof cp !== 'object') continue;
        const slot = typeof cp.slot === 'string' ? cp.slot.trim().slice(0, 32) : '';
        if (!slot) continue;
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
          ...(typeof cp.vreId === 'string' && cp.vreId.trim() ? { vreId: cp.vreId.trim() } : {}),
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
  visualSignature?: VisualSignature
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
    base.push(`Design Taste rules:\n${tasteInstruction.trim().slice(0, 600)}`);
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

function parseDataUrlParts(dataUrl?: string): { mimeType: string; base64: string } | null {
  if (!dataUrl || typeof dataUrl !== 'string') return null;
  const m = dataUrl.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return null;
  return { mimeType: m[1], base64: m[2] };
}

function resolveServerGeminiUrl(
  path: '/api/gemini/generate' | '/api/gemini/test' | '/api/gemini/stream'
): string {
  if (typeof window !== 'undefined' && window.location?.protocol === 'chrome-extension:') {
    return `http://localhost:3000${path}`;
  }
  return path;
}

async function callByokText(req: RemoteVariantRequest): Promise<AiTransportResult> {
  const { aiProvider, aiApiKey, aiModel, aiBaseUrl } = req.settings;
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
    parsedVisualSignature
  );
  const userPrompt =
    task === 'site-review' && req.siteBriefSummary
      ? JSON.stringify({
          request: req.prompt.trim().slice(0, 450),
          brief: req.siteBriefSummary.slice(0, 3200),
        })
      : JSON.stringify({
          request: req.prompt.trim().slice(0, 450),
          element: req.nodeSummary,
          ...(req.childSlots && req.childSlots.length > 0 ? { childSlots: req.childSlots } : {}),
        });
  const model = (aiModel || '').trim() || DEFAULT_AI_MODELS[aiProvider];
  const img = parseDataUrlParts(req.screenshotDataUrl);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), task === 'site-review' ? 25000 : 16000);

  try {
    if (aiProvider === 'gemini') {
      if (key) {
        const directUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        const parts: Array<Record<string, unknown>> = img
          ? [{ inlineData: { mimeType: img.mimeType, data: img.base64 } }, { text: userPrompt }]
          : [{ text: userPrompt }];
        const res = await fetch(directUrl, {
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
        });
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

      const res = await fetch(resolveServerGeminiUrl('/api/gemini/generate'), {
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
      });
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
      const res = await fetch(url, {
        method: 'POST',
        headers,
        signal: controller.signal,
        body: JSON.stringify(bodyPayload),
      });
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
        max_tokens: task === 'site-review' ? 1600 : 900,
        system: systemPrompt,
        messages: [{ role: 'user', content: contentBlocks }],
      }),
    });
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
          ? 'Request timed out'
          : 'Network request failed',
    };
  } finally {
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

function formatAiHttpError(provider: string, status: number): string {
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

      const res = await fetch(resolveServerGeminiUrl('/api/gemini/test'), {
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

  const variants = normalizeVariantResponse(res.text);
  if (variants.length === 0) {
    return { ok: false, error: 'Provider returned no valid style variants' };
  }
  return { ok: true, variants };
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
    settings,
  } = params;
  const localFallback = () => toGeneratedVariants(buildLocalStyleVariants(prompt, node));

  if (settings.aiProvider === 'none') {
    return {
      source: 'local',
      provider: 'none',
      variants: localFallback(),
    };
  }

  if (typeof chrome !== 'undefined' && typeof chrome.runtime?.sendMessage === 'function') {
    try {
      const msg: ExtensionMessage = {
        type: 'GENERATE_AI_VARIANTS',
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
      const res = (await chrome.runtime.sendMessage(msg)) as
        | { ok: true; variants?: GeneratedStyleVariant[] }
        | { ok: false; error?: string }
        | undefined;
      if (res?.ok && Array.isArray(res.variants) && res.variants.length > 0) {
        return {
          source: 'remote',
          provider: settings.aiProvider,
          variants: res.variants,
        };
      }
      return {
        source: 'local',
        provider: settings.aiProvider,
        variants: localFallback(),
        fallbackReason: res && !res.ok ? res.error || 'Used local Crisp / Editorial / Compact variants' : 'Used local variants',
      };
    } catch {
      return {
        source: 'local',
        provider: settings.aiProvider,
        variants: localFallback(),
        fallbackReason: 'Used local Crisp / Editorial / Compact variants',
      };
    }
  }

  return {
    source: 'local',
    provider: settings.aiProvider,
    variants: localFallback(),
  };
}

export async function generateCopyRewrites(params: {
  prompt: string;
  node?: FiberNodeInfo | null;
  tasteInstruction?: string;
  settings: AiClientSettings;
}): Promise<{ source: 'local' | 'remote'; rewrites: CopyRewriteCandidate[] }> {
  const { prompt, node, tasteInstruction, settings } = params;
  const localFallback = () => buildCopyRewrites(node?.textContent, prompt);

  if (settings.aiProvider === 'none') {
    const rawOnDevice = await tryOnDeviceLanguageModel(
      buildSystemPrompt('copy', tasteInstruction),
      JSON.stringify({ request: prompt.trim().slice(0, 320), element: buildNodeSummary(node) })
    );
    if (rawOnDevice) {
      const rewrites = normalizeCopyResponse(rawOnDevice);
      if (rewrites.length > 0) return { source: 'local', rewrites };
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
        return { source: 'remote', rewrites: res.rewrites };
      }
    } catch {
      // Fallback silently to local copy tightening
    }
  }
  return { source: 'local', rewrites: localFallback() };
}

export async function generateByokCritiqueFixes(params: {
  prompt: string;
  node?: FiberNodeInfo | null;
  tasteInstruction?: string;
  designContext?: string;
  childSlots?: ChildSlotSummary[];
  screenshotDataUrl?: string;
  settings: AiClientSettings;
}): Promise<CompanionFixItem[]> {
  const { prompt, node, tasteInstruction, designContext, childSlots, screenshotDataUrl, settings } = params;
  if (settings.aiProvider === 'none') {
    const rawOnDevice = await tryOnDeviceLanguageModel(
      buildSystemPrompt('critic', tasteInstruction, designContext),
      JSON.stringify({ request: prompt.trim().slice(0, 320), element: buildNodeSummary(node) })
    );
    if (rawOnDevice) {
      const fixes = normalizeCritiqueResponse(rawOnDevice, node?.vreId);
      if (fixes.length > 0) {
        return fixes.map((f) => ({ ...f, componentName: node?.componentName }));
      }
    }
    return [];
  }
  if (typeof chrome === 'undefined' || typeof chrome.runtime?.sendMessage !== 'function') return [];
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
      return res.fixes.map((f) => ({
        ...f,
        vreId: node?.vreId,
        componentName: node?.componentName,
      }));
    }
  } catch {
    // Graceful fallback to local critique
  }
  return [];
}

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
  viewportScreenshotDataUrl?: string;
}): Promise<SiteDesignDirectorPlan> {
  const {
    brief,
    sectionScope = null,
    liveEdits = [],
    settings,
    userNote,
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
 * Streams plain text deltas from Gemini directly via BYOK (`x-goog-api-key`
 * header) when `apiKey` is provided, falling back to `/api/gemini/stream`
 * when no key is set.
 */
export async function streamGeminiText(params: {
  userPrompt: string;
  systemPrompt?: string;
  model?: string;
  apiKey?: string;
  onDelta?: (delta: string, accumulated: string) => void;
  signal?: AbortSignal;
}): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const { userPrompt, systemPrompt, model, apiKey, onDelta, signal } = params;
  const key = (apiKey || '').trim();
  const effectiveModel = (model || '').trim() || DEFAULT_AI_MODELS.gemini;

  try {
    if (key) {
      const directUrl = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(effectiveModel)}:streamGenerateContent?alt=sse`;
      const res = await fetch(directUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': key,
        },
        signal,
        body: JSON.stringify({
          ...(systemPrompt
            ? { systemInstruction: { parts: [{ text: systemPrompt }] } }
            : {}),
          contents: [{ parts: [{ text: userPrompt }] }],
        }),
      });
      if (!res.ok || !res.body) {
        return { ok: false, error: formatAiHttpError('Gemini', res.status) };
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split(/\r?\n/);
        buffer = lines.pop() ?? '';
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed.startsWith('data:')) continue;
          const raw = trimmed.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          let chunk: {
            error?: { message?: string };
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          };
          try {
            chunk = JSON.parse(raw) as typeof chunk;
          } catch {
            continue;
          }
          if (chunk.error?.message) {
            return { ok: false, error: chunk.error.message };
          }
          const delta =
            chunk.candidates?.[0]?.content?.parts
              ?.map((p) => p.text ?? '')
              .join('') ?? '';
          if (delta) {
            accumulated += delta;
            onDelta?.(delta, accumulated);
          }
        }
      }
      return { ok: true, text: accumulated };
    }

    const res = await fetch(resolveServerGeminiUrl('/api/gemini/stream'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        userPrompt,
        ...(systemPrompt ? { systemPrompt } : {}),
        ...(model ? { model } : {}),
      }),
    });
    if (!res.ok || !res.body) {
      const errJson = (await res.json().catch(() => null)) as { error?: string } | null;
      return { ok: false, error: errJson?.error || formatAiHttpError('Gemini', res.status) };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let accumulated = '';

    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split('\n\n');
      buffer = blocks.pop() ?? '';
      for (const block of blocks) {
        const line = block
          .split('\n')
          .find((l) => l.startsWith('data:'));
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
          return { ok: false, error: evt.error || 'Streaming failed' };
        } else if (evt.type === 'done' && typeof evt.text === 'string' && !accumulated) {
          accumulated = evt.text;
        }
      }
    }
    return { ok: true, text: accumulated };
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
      const res = await fetch(directUrl, {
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
      const data = (await res.json().catch(() => null)) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      } | null;
      rawText =
        data?.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? '')
          .join('') ?? '';
      if (!rawText) {
        return {
          source: 'local',
          card: localRewrite(),
          error: 'Empty response from Gemini.',
        };
      }
    } else {
      const res = await fetch(resolveServerGeminiUrl('/api/gemini/generate'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model,
          systemPrompt,
          userPrompt,
          responseMimeType: 'application/json',
        }),
      });
      const data = (await res.json().catch(() => null)) as {
        ok?: boolean;
        text?: string;
        error?: string;
      } | null;
      if (!res.ok || data?.ok === false || !data?.text) {
        return {
          source: 'local',
          card: localRewrite(),
          error: data?.error || formatAiHttpError('Gemini', res.status),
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

export type GeminiModelTier = 'fast' | 'deep';

export const GEMINI_TIER_MODELS: Readonly<Record<GeminiModelTier, string>> = {
  fast: 'gemini-2.5-flash',
  deep: 'gemini-2.5-pro',
};

export function resolveGeminiModelForTier(tier: GeminiModelTier): string {
  return GEMINI_TIER_MODELS[tier];
}

function rgbToHex(r: number, g: number, b: number): string {
  const clamp = (n: number) => Math.max(0, Math.min(255, Math.round(n)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
  );
}

async function samplePaletteFromImageDataUrl(dataUrl: string): Promise<string[]> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') {
    return ['#0E0F12', '#18191F', '#2563EB', '#F4F4F5'];
  }
  return new Promise<string[]>((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timeout = window.setTimeout(() => resolve(['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']), 1200);
    img.onload = () => {
      window.clearTimeout(timeout);
      try {
        const w = 32;
        const h = Math.max(18, Math.round((img.naturalHeight / Math.max(1, img.naturalWidth)) * w));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']);
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const data = ctx.getImageData(0, 0, w, h).data;
        const buckets = new Map<string, { r: number; g: number; b: number; count: number }>();
        for (let i = 0; i < data.length; i += 4) {
          if (data[i + 3] < 180) continue;
          const qr = Math.round(data[i] / 24) * 24;
          const qg = Math.round(data[i + 1] / 24) * 24;
          const qb = Math.round(data[i + 2] / 24) * 24;
          const key = `${qr},${qg},${qb}`;
          const prev = buckets.get(key);
          if (prev) {
            prev.r += data[i];
            prev.g += data[i + 1];
            prev.b += data[i + 2];
            prev.count += 1;
          } else {
            buckets.set(key, { r: data[i], g: data[i + 1], b: data[i + 2], count: 1 });
          }
        }
        const sorted = Array.from(buckets.values())
          .sort((a, b) => b.count - a.count)
          .slice(0, 6)
          .map((b) => rgbToHex(b.r / b.count, b.g / b.count, b.b / b.count));
        resolve(sorted.length >= 2 ? sorted : ['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']);
      } catch {
        resolve(['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']);
      }
    };
    img.onerror = () => {
      window.clearTimeout(timeout);
      resolve(['#0E0F12', '#18191F', '#2563EB', '#F4F4F5']);
    };
    img.src = dataUrl;
  });
}

function buildLocalScreenshotDesignMd(name: string, hexes: string[]): string {
  const canvas = hexes[0] || '#0E0F12';
  const surface = hexes[1] || '#18191F';
  const primary = hexes[2] || '#2563EB';
  const ink = hexes[3] || '#F4F4F5';
  const extraHexes = hexes.slice(4);
  return [
    '---',
    'version: alpha',
    `name: "${name.replace(/"/g, "'")}"`,
    'colors:',
    `  canvas: "${canvas}"`,
    `  surface: "${surface}"`,
    `  primary: "${primary}"`,
    `  ink: "${ink}"`,
    ...extraHexes.map((h, i) => `  accent_${i + 1}: "${h}"`),
    '  accent: "{colors.primary}"',
    'typography:',
    '  display: "Inter"',
    '  body: "Inter"',
    '  mono: "JetBrains Mono"',
    'rounded:',
    '  sm: "6px"',
    '  md: "12px"',
    '  lg: "16px"',
    'spacing:',
    '  sm: "8px"',
    '  md: "16px"',
    '  lg: "24px"',
    '  xl: "32px"',
    'motion:',
    '  duration_fast: "150ms"',
    '  duration_base: "240ms"',
    '  easing: "cubic-bezier(0.2, 0, 0, 1)"',
    'components:',
    '  card:',
    '    background: "{colors.surface}"',
    '    radius: "{rounded.md}"',
    '    padding: "{spacing.md}"',
    '  button:',
    '    background: "{colors.primary}"',
    '    color: "{colors.ink}"',
    '    radius: "{rounded.md}"',
    '---',
    '',
    `# DESIGN.md — ${name}`,
    '',
    '## Overview',
    `- Extracted semantic tokens from reference screenshot \`${name}\` (palette, surface mood, spacing cadence, and corner radii only — existing DOM structure untouched).`,
    '',
    '## Colors',
    `- **Canvas** (\`{colors.canvas}\`): \`${canvas}\``,
    `- **Surface** (\`{colors.surface}\`): \`${surface}\``,
    `- **Primary** (\`{colors.primary}\`): \`${primary}\``,
    `- **Ink** (\`{colors.ink}\`): \`${ink}\``,
    ...extraHexes.map((h, i) => `- **Accent ${i + 1}** (\`{colors.accent_${i + 1}}\`): \`${h}\``),
    '',
    '## Typography',
    '- **Display**: `Inter`',
    '- **Body**: `Inter`',
    '- **Mono**: `JetBrains Mono`',
    '',
    '## Layout',
    '- Spacing scale: `8px` · `16px` · `24px` · `32px`',
    '',
    '## Elevation & Depth',
    '- Tonal matte layering using `{colors.surface}` over `{colors.canvas}` with crisp hairline borders.',
    '',
    '## Shapes',
    '- Border radii: `6px` · `12px` · `16px`',
    '',
    '## Motion & Micro-interaction',
    '- Fast `150ms` hover/press feedback, `240ms` surface transitions.',
    '',
    '## Voice & Content Strategy',
    '- Preserve the host app’s original copy and information hierarchy.',
    '',
    '## Components',
    '- Card uses `{colors.surface}`, `{rounded.md}`, `{spacing.md}`.',
    '- Button uses `{colors.primary}`, `{colors.ink}`, `{rounded.md}`.',
    '',
    "## Do's and Don'ts",
    '- **Do** borrow palette, radius, shadow, and tonal mood only.',
    "- **Don't** mutate existing DOM layout structure when applying style tokens.",
  ].join('\n');
}

export async function extractDesignMdFromScreenshot(params: {
  dataUrl: string;
  fileName?: string;
  settings: AiClientSettings;
  tier?: GeminiModelTier;
}): Promise<{ rawMarkdown: string; fileName: string; source: 'gemini' | 'local' }> {
  const cleanName = (params.fileName || 'reference-style').replace(/\.[^.]+$/, '');
  const outFileName = `${cleanName}.DESIGN.md`;

  if (params.settings.aiProvider === 'gemini') {
    const model = resolveGeminiModelForTier(params.tier ?? 'deep');
    const systemPrompt = [
      'Extract ONLY semantic design tokens (colors, typography, rounded, spacing, motion, mood) from this UI reference screenshot.',
      'Ignore the layout structure and copy; output a valid dual-layer DESIGN.md starting with YAML front-matter (`---`, `version: alpha`, `name`, `colors`, `typography`, `rounded`, `spacing`, `motion`, `components`) using dot-path references like `"{colors.primary}"`, `"{rounded.md}"`, `"{spacing.md}"`, followed by all 10 Markdown `##` sections: Overview, Colors, Typography, Layout, Elevation & Depth, Shapes, Motion & Micro-interaction, Voice & Content Strategy, Components, Do\'s and Don\'ts.',
      'Return ONLY the Markdown file content with no surrounding code fences.',
    ].join('\n');

    const imgPart = parseDataUrlParts(params.dataUrl);
    const key = (params.settings.aiApiKey || '').trim();
    try {
      let text = '';
      if (key) {
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [
                {
                  role: 'user',
                  parts: [
                    { text: `Extract a dual-layer DESIGN.md from reference "${cleanName}".` },
                    ...(imgPart
                      ? [{ inlineData: { mimeType: imgPart.mimeType, data: imgPart.base64 } }]
                      : []),
                  ],
                },
              ],
            }),
          }
        );
        if (res.ok) {
          const json = (await res.json().catch(() => null)) as {
            candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          } | null;
          text = json?.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
        }
      } else {
        const res = await fetch(resolveServerGeminiUrl('/api/gemini/generate'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model,
            systemPrompt,
            userPrompt: `Extract a dual-layer DESIGN.md from reference "${cleanName}".`,
            screenshotDataUrl: params.dataUrl,
          }),
        });
        if (res.ok) {
          const json = (await res.json().catch(() => null)) as { text?: string } | null;
          text = json?.text ?? '';
        }
      }
      const trimmed = text.trim().replace(/^```(?:markdown|md)?\s*/i, '').replace(/\s*```$/, '');
      if (trimmed.includes('---') && /##\s+Colors/i.test(trimmed)) {
        return { rawMarkdown: trimmed, fileName: outFileName, source: 'gemini' };
      }
    } catch {
      // fall through to local canvas palette extraction
    }
  }

  const sampled = await samplePaletteFromImageDataUrl(params.dataUrl);
  return {
    rawMarkdown: buildLocalScreenshotDesignMd(cleanName, sampled),
    fileName: outFileName,
    source: 'local',
  };
}
