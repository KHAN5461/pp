import type { ExtensionMessage, FiberNodeInfo } from '../types/editor';
import {
  buildLocalStyleVariants,
  type StyleVariantCandidate,
} from './aiIntentParser';
import {
  DEFAULT_AI_MODELS,
  normalizeOllamaBaseUrl,
  type MorphAiProvider,
} from './settingsStore';

export interface AiClientSettings {
  aiProvider: MorphAiProvider;
  aiApiKey: string;
  aiModel: string;
  ollamaBaseUrl: string;
}

export interface GeneratedStyleVariant {
  id: string;
  label: string;
  summary: string;
  cssOverrides: Record<string, string>;
  tailwindClasses: string[];
}

export interface NodeSummaryPayload {
  componentName: string;
  tagName?: string;
  currentClasses?: string;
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
  prompt: string;
  nodeSummary: NodeSummaryPayload;
  tasteInstruction?: string;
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
    // Block CSS injection vectors like url(...) with javascript: or expression()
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
    // Strip markdown code fences if a model wrapped JSON anyway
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
    const cssOverrides = sanitizeCssOverrides(item.cssOverrides ?? item.styles);
    if (Object.keys(cssOverrides).length === 0) continue;
    const labelRaw = typeof item.label === 'string' ? item.label.trim() : '';
    const summaryRaw = typeof item.summary === 'string' ? item.summary.trim() : '';
    const idRaw = typeof item.id === 'string' ? item.id.trim() : '';
    normalized.push({
      id: idRaw || `variant-${i + 1}`,
      label: (labelRaw || `Variant ${String.fromCharCode(65 + i)}`).slice(0, 28),
      summary: (summaryRaw || Object.keys(cssOverrides).slice(0, 3).join(', ')).slice(0, 90),
      cssOverrides,
      tailwindClasses: sanitizeTailwindList(item.tailwindClasses),
    });
  }
  return normalized;
}

function buildSystemPrompt(tasteInstruction?: string): string {
  const lines = [
    'You are a senior UI design engineer generating 3 distinct, tasteful CSS style variants for a live React element.',
    'Respond ONLY with strict JSON matching this schema:',
    '{"variants":[{"id":"a","label":"Subtle","summary":"short rationale","cssOverrides":{"padding":"16px"},"tailwindClasses":["p-4"]}]}',
    'Rules:',
    '- Return exactly 3 variants ranging from restrained to bold.',
    '- Use camelCase CSS property keys inside cssOverrides (e.g. borderRadius, boxShadow, backgroundColor, fontSize, fontWeight, padding, gap).',
    '- Never include url(), @import, javascript:, or expression() in CSS values.',
    '- Keep each summary under 60 characters.',
  ];
  if (tasteInstruction?.trim()) {
    lines.push(`Design Taste rules:\n${tasteInstruction.trim().slice(0, 600)}`);
  }
  return lines.join('\n');
}

function buildUserPrompt(prompt: string, nodeSummary: NodeSummaryPayload): string {
  return JSON.stringify({
    request: prompt.trim().slice(0, 400),
    element: nodeSummary,
  });
}

function buildNodeSummary(node?: FiberNodeInfo | null): NodeSummaryPayload {
  if (!node) return { componentName: 'Element' };
  const b = node.computedBox;
  return {
    componentName: node.componentName,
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

/**
 * Executes a BYOK REST request (intended to run inside `src/background.ts` to avoid page CORS).
 * Never logs API keys or raw headers.
 */
export async function requestRemoteVariants(
  req: RemoteVariantRequest
): Promise<{ ok: true; variants: GeneratedStyleVariant[] } | { ok: false; error: string }> {
  const { aiProvider, aiApiKey, aiModel, ollamaBaseUrl } = req.settings;
  if (aiProvider === 'local') {
    return { ok: false, error: 'Local provider selected' };
  }

  const systemPrompt = buildSystemPrompt(req.tasteInstruction);
  const userPrompt = buildUserPrompt(req.prompt, req.nodeSummary);
  const model = (aiModel || '').trim() || DEFAULT_AI_MODELS[aiProvider];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);

  try {
    let rawText = '';

    if (aiProvider === 'gemini') {
      const key = (aiApiKey || '').trim();
      if (!key) return { ok: false, error: 'Gemini API key is empty' };
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`;
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            responseMimeType: 'application/json',
            temperature: 0.6,
          },
        }),
      });
      if (!res.ok) {
        return { ok: false, error: `Gemini HTTP ${res.status}` };
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      };
      rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
    } else if (aiProvider === 'openai') {
      const key = (aiApiKey || '').trim();
      if (!key) return { ok: false, error: 'OpenAI API key is empty' };
      const res = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${key}`,
        },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          temperature: 0.6,
          response_format: { type: 'json_object' },
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        return { ok: false, error: `OpenAI HTTP ${res.status}` };
      }
      const data = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      rawText = data.choices?.[0]?.message?.content ?? '';
    } else if (aiProvider === 'ollama') {
      const base = normalizeOllamaBaseUrl(ollamaBaseUrl);
      const res = await fetch(`${base}/api/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          model,
          stream: false,
          format: 'json',
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userPrompt },
          ],
        }),
      });
      if (!res.ok) {
        return { ok: false, error: `Ollama HTTP ${res.status}` };
      }
      const data = (await res.json()) as { message?: { content?: string } };
      rawText = data.message?.content ?? '';
    }

    const variants = normalizeVariantResponse(rawText);
    if (variants.length === 0) {
      return { ok: false, error: 'Provider returned no valid style variants' };
    }
    return { ok: true, variants };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error && err.name === 'AbortError' ? 'Request timed out' : 'Network request failed',
    };
  } finally {
    clearTimeout(timer);
  }
}

function toGeneratedVariants(items: StyleVariantCandidate[]): GeneratedStyleVariant[] {
  return items.map((v) => ({
    id: v.id,
    label: v.label,
    summary: v.summary,
    cssOverrides: v.cssOverrides,
    tailwindClasses: v.tailwindClasses,
  }));
}

/**
 * Generates 2–3 live CSS style variants for a selected element.
 * - When `aiProvider === 'local'`, resolves synchronously via local heuristics with zero network calls.
 * - When using BYOK (`gemini` / `openai` / `ollama`), routes through `src/background.ts` to bypass CORS
 *   and falls back cleanly to local variants if unreachable or misconfigured.
 */
export async function generateLiveStyleVariants(params: {
  prompt: string;
  node?: FiberNodeInfo | null;
  tasteInstruction?: string;
  settings: AiClientSettings;
}): Promise<GenerateVariantsResult> {
  const { prompt, node, tasteInstruction, settings } = params;
  const localFallback = () => toGeneratedVariants(buildLocalStyleVariants(prompt, node));

  if (settings.aiProvider === 'local') {
    return {
      source: 'local',
      provider: 'local',
      variants: localFallback(),
    };
  }

  if (typeof chrome !== 'undefined' && typeof chrome.runtime?.sendMessage === 'function') {
    try {
      const msg: ExtensionMessage = {
        type: 'GENERATE_AI_VARIANTS',
        prompt,
        nodeSummary: buildNodeSummary(node),
        tasteInstruction,
        settings,
      };
      const res = (await chrome.runtime.sendMessage(msg)) as
        | { ok: true; variants: GeneratedStyleVariant[] }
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
        fallbackReason: res && !res.ok ? res.error || 'Switched to local preview variants' : 'Switched to local preview variants',
      };
    } catch {
      return {
        source: 'local',
        provider: settings.aiProvider,
        variants: localFallback(),
        fallbackReason: 'Background proxy unavailable — used local variants',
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
