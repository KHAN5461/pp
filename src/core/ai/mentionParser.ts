import type { MorphAgentSkill } from './skillsStore';
import type { PageSkeletonNode } from '../../types/editor';

export type ContextMentionKind = 'landmark' | 'skill' | 'tokens';

export interface ContextMentionItem {
  id: string;
  kind: ContextMentionKind;
  label: string;
  token: string;
  detail?: string;
}

/**
 * Parses `@<mention>` tokens from a composer prompt string.
 * Supports `@<Landmark>`, `@<skill>`, and `@tokens`.
 */
export function parseContextMentions(prompt: string): string[] {
  const matches = (prompt || '').match(/@([a-zA-Z0-9][a-zA-Z0-9_-]{0,40})/g);
  if (!matches) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of matches) {
    const clean = raw.slice(1).toLowerCase();
    if (!seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  }
  return out;
}

/**
 * Builds autocomplete mention suggestions across page landmarks, installed Agent Skills,
 * and Lens `DESIGN.md` `@tokens`.
 */
export function buildContextMentionCatalog(params: {
  landmarks?: readonly PageSkeletonNode[];
  skills?: readonly MorphAgentSkill[];
  tokenCount?: number;
}): ContextMentionItem[] {
  const { landmarks = [], skills = [], tokenCount = 0 } = params;
  const items: ContextMentionItem[] = [
    {
      id: 'mention-tokens',
      kind: 'tokens',
      label: 'Design Tokens',
      token: '@tokens',
      detail: tokenCount > 0 ? `${tokenCount} DESIGN.md tokens` : 'Lens palette & scale',
    },
  ];

  for (const lm of landmarks.slice(0, 8)) {
    const slug = lm.componentName.replace(/[^a-zA-Z0-9_-]/g, '');
    if (!slug) continue;
    items.push({
      id: `mention-lm-${lm.vreId}`,
      kind: 'landmark',
      label: lm.componentName,
      token: `@${slug}`,
      detail: `<${lm.tag}>`,
    });
  }

  for (const skill of skills.slice(0, 8)) {
    const triggerSlug = (skill.trigger || skill.name)
      .replace(/^\//, '')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    if (!triggerSlug) continue;
    items.push({
      id: `mention-skill-${skill.id}`,
      kind: 'skill',
      label: skill.name,
      token: `@${triggerSlug}`,
      detail: skill.scope,
    });
  }

  return items;
}

export function filterContextMentions(
  catalog: readonly ContextMentionItem[],
  query: string
): ContextMentionItem[] {
  const q = (query || '').trim().toLowerCase().replace(/^@/, '');
  if (!q) return catalog.slice(0, 10);
  return catalog
    .filter(
      (item) =>
        item.token.toLowerCase().includes(q) ||
        item.label.toLowerCase().includes(q) ||
        item.kind.includes(q)
    )
    .slice(0, 10);
}

/**
 * Parses a Canvas Pin Comment for an inline `@morph <instruction>` AI command.
 */
export function parsePinCommentCommand(text: string): {
  isMorphCommand: boolean;
  instruction: string;
} {
  const trimmed = (text || '').trim();
  const match = trimmed.match(/^@morph\s+([\s\S]+)$/i);
  if (!match) {
    return { isMorphCommand: false, instruction: trimmed };
  }
  return {
    isMorphCommand: true,
    instruction: match[1].trim(),
  };
}

export interface TokenBlastRadiusResult {
  tokenName: string;
  tokenValue: string;
  affectedCount: number;
  affectedVreIds: string[];
}

function normalizeColorOrValue(raw: string): string {
  return (raw || '').trim().toLowerCase().replace(/\s+/g, '');
}

/**
 * Computes how many visible elements share a computed CSS property value matching a
 * semantic design token (for `InspectorDock` "Affects N elements" blast-radius preview).
 */
export function matchTokenBlastRadius(params: {
  tokenName: string;
  tokenValue: string;
  property: 'color' | 'backgroundColor' | 'borderRadius' | 'boxShadow';
  doc: Document;
  win: Window;
  maxElements?: number;
}): TokenBlastRadiusResult {
  const { tokenName, tokenValue, property, doc, win, maxElements = 240 } = params;
  const target = normalizeColorOrValue(tokenValue);
  if (!target || !doc.body) {
    return { tokenName, tokenValue, affectedCount: 0, affectedVreIds: [] };
  }

  const affectedVreIds: string[] = [];
  let affectedCount = 0;
  const nodes = doc.body.querySelectorAll<HTMLElement>(
    'section, article, div, p, h1, h2, h3, h4, button, a, span, input, header, footer'
  );
  const limit = Math.min(nodes.length, maxElements);
  for (let i = 0; i < limit; i++) {
    const el = nodes[i];
    if (el.id === 'visual-react-editor-root' || el.closest?.('[data-morph-ignore="true"]')) {
      continue;
    }
    const cs = win.getComputedStyle(el);
    const val = normalizeColorOrValue(cs[property] || '');
    if (val && val === target) {
      affectedCount += 1;
      const vreId = el.getAttribute('data-vre-id');
      if (vreId) affectedVreIds.push(vreId);
    }
  }
  return { tokenName, tokenValue, affectedCount, affectedVreIds };
}

export interface PinCommentSyncPayload {
  type: 'COMMENT_PIN_SYNC';
  pinId: string;
  vreId: string;
  selector: string;
  text: string;
  resolved: boolean;
  fileName?: string;
  lineNumber?: number;
  updatedAt: number;
}

/**
 * Serializes a Canvas Pin Comment thread update for bidirectional sync with
 * `ide-extension/src/comments.ts`.
 */
export function serializePinCommentSync(payload: Omit<PinCommentSyncPayload, 'type' | 'updatedAt'>): PinCommentSyncPayload {
  return {
    type: 'COMMENT_PIN_SYNC',
    ...payload,
    updatedAt: Date.now(),
  };
}
