import type { FiberNodeInfo } from '../types/editor';

export type CompanionPartnerId =
  | 'style'
  | 'critic'
  | 'copy'
  | 'a11y'
  | 'diff'
  | 'brand'
  | 'issue';

export type CompanionScopeId = 'selected' | 'parent' | 'page';

export interface CompanionPartnerDef {
  id: CompanionPartnerId;
  handle: `@${CompanionPartnerId}`;
  label: string;
  description: string;
  placeholder: string;
  group: 'partner';
}

export interface CompanionScopeOption {
  id: CompanionScopeId;
  handle: string;
  label: string;
  description: string;
  group: 'scope';
}

export type MentionMenuItem =
  | { kind: 'partner'; def: CompanionPartnerDef }
  | { kind: 'scope'; def: CompanionScopeOption };

export const COMPANION_PARTNERS: CompanionPartnerDef[] = [
  {
    id: 'style',
    handle: '@style',
    label: 'Style',
    description: 'Live CSS edits + Crisp / Editorial / Compact variants',
    placeholder: 'Try “more padding, pill shape, glass card”…',
    group: 'partner',
  },
  {
    id: 'critic',
    handle: '@critic',
    label: 'Critic',
    description: '3-lens review (usability, copy, a11y) with Fix List',
    placeholder: 'Ask to critique or push back on a fix…',
    group: 'partner',
  },
  {
    id: 'copy',
    handle: '@copy',
    label: 'Copy',
    description: 'Microcopy & CTA rewrites with live preview',
    placeholder: 'e.g. “shorter CTA”, “more confident”, “clearer”…',
    group: 'partner',
  },
  {
    id: 'a11y',
    handle: '@a11y',
    label: 'A11y',
    description: 'Contrast, tap target, aria-label & clipped text fixes',
    placeholder: 'Audit accessibility or ask about a specific issue…',
    group: 'partner',
  },
  {
    id: 'diff',
    handle: '@diff',
    label: 'Diff',
    description: 'Design diff overlay (Opacity, Split, Difference)',
    placeholder: 'Paste a screenshot or describe diff alignment…',
    group: 'partner',
  },
  {
    id: 'brand',
    handle: '@brand',
    label: 'Brand',
    description: 'Compare colors & radii against page tokens',
    placeholder: 'Check token drift or snap to brand tokens…',
    group: 'partner',
  },
  {
    id: 'issue',
    handle: '@issue',
    label: 'Issue',
    description: 'Copy Linear / GitHub Markdown ticket or open Issue tab',
    placeholder: 'Add ticket context or press Enter to generate…',
    group: 'partner',
  },
];

export const PARTNER_BY_ID: Record<CompanionPartnerId, CompanionPartnerDef> =
  COMPANION_PARTNERS.reduce(
    (acc, item) => {
      acc[item.id] = item;
      return acc;
    },
    {} as Record<CompanionPartnerId, CompanionPartnerDef>
  );

export function buildScopeOptions(selectedNode?: FiberNodeInfo | null): CompanionScopeOption[] {
  const options: CompanionScopeOption[] = [];
  if (selectedNode) {
    options.push({
      id: 'selected',
      handle: `@${selectedNode.componentName}`,
      label: `<${selectedNode.componentName} />`,
      description: 'Focus strictly on selected component',
      group: 'scope',
    });
  }
  options.push(
    {
      id: 'parent',
      handle: '@parent',
      label: 'Parent container',
      description: 'Expand review to enclosing container',
      group: 'scope',
    },
    {
      id: 'page',
      handle: '@page',
      label: 'Full page',
      description: 'Scan visible regions across the page',
      group: 'scope',
    }
  );
  return options;
}

export function filterMentionItems(
  query: string,
  selectedNode?: FiberNodeInfo | null
): MentionMenuItem[] {
  const q = (query || '').trim().toLowerCase();
  const partners = COMPANION_PARTNERS.filter(
    (p) =>
      !q ||
      p.id.includes(q) ||
      p.label.toLowerCase().includes(q) ||
      p.description.toLowerCase().includes(q)
  ).map((def): MentionMenuItem => ({ kind: 'partner', def }));

  const scopes = buildScopeOptions(selectedNode)
    .filter(
      (s) =>
        !q ||
        s.id.includes(q) ||
        s.handle.toLowerCase().includes(q) ||
        s.label.toLowerCase().includes(q)
    )
    .map((def): MentionMenuItem => ({ kind: 'scope', def }));

  return [...partners, ...scopes];
}

export interface MentionTriggerMatch {
  /** Index of the `@` character in the input string */
  start: number;
  /** End index (cursor position) */
  end: number;
  /** Text immediately after `@` up to cursor */
  query: string;
}

/**
 * Detects an active `@query` mention token right before the textarea cursor.
 */
export function detectMentionTrigger(text: string, cursorPos: number): MentionTriggerMatch | null {
  const safeCursor = Math.max(0, Math.min(text.length, cursorPos));
  const before = text.slice(0, safeCursor);
  const match = before.match(/(?:^|\s)(@([a-zA-Z0-9_-]*))$/);
  if (!match) return null;
  const token = match[1];
  const query = match[2] ?? '';
  const start = safeCursor - token.length;
  return { start, end: safeCursor, query };
}

export interface ParsedPromptMentions {
  partners: CompanionPartnerId[];
  scope: CompanionScopeId | null;
  cleanedPrompt: string;
}

const VALID_PARTNER_IDS = new Set<string>(COMPANION_PARTNERS.map((p) => p.id));

/**
 * Extracts chained `@partner` tokens (e.g. `@critic @copy tighten header`) and optional
 * scope tags (`@parent`, `@page`, `@ComponentName`) from a prompt string.
 */
export function parsePromptMentions(
  raw: string,
  selectedComponentName?: string | null
): ParsedPromptMentions {
  const partners: CompanionPartnerId[] = [];
  let scope: CompanionScopeId | null = null;
  const selectedLower = (selectedComponentName || '').toLowerCase();

  const cleaned = raw
    .replace(/@([a-zA-Z0-9_-]+)/g, (full, nameRaw: string) => {
      const name = nameRaw.toLowerCase();
      if (VALID_PARTNER_IDS.has(name)) {
        const id = name as CompanionPartnerId;
        if (!partners.includes(id)) partners.push(id);
        return '';
      }
      if (name === 'parent') {
        scope = 'parent';
        return '';
      }
      if (name === 'page') {
        scope = 'page';
        return '';
      }
      if (selectedLower && name === selectedLower) {
        scope = 'selected';
        return '';
      }
      return full;
    })
    .replace(/\s{2,}/g, ' ')
    .trim();

  return { partners, scope, cleanedPrompt: cleaned };
}

export interface RoutedCompanionTurn {
  partners: CompanionPartnerId[];
  scope: CompanionScopeId;
  cleanedPrompt: string;
  autoRouted: boolean;
}

/**
 * Resolves which partner(s) should execute a turn, supporting explicit `@mentions`,
 * sticky pinned partner chips, chained mentions, and smart auto-routing when no `@` is used.
 */
export function routeCompanionPrompt(params: {
  prompt: string;
  pinnedPartners: CompanionPartnerId[];
  pinnedScope?: CompanionScopeId | null;
  hasPastedImage?: boolean;
  selectedComponentName?: string | null;
}): RoutedCompanionTurn {
  const parsed = parsePromptMentions(params.prompt, params.selectedComponentName);
  const scope: CompanionScopeId =
    parsed.scope ?? params.pinnedScope ?? (params.selectedComponentName ? 'selected' : 'page');

  if (parsed.partners.length > 0) {
    return {
      partners: parsed.partners,
      scope,
      cleanedPrompt: parsed.cleanedPrompt,
      autoRouted: false,
    };
  }

  if (params.pinnedPartners.length > 0) {
    return {
      partners: [...params.pinnedPartners],
      scope,
      cleanedPrompt: parsed.cleanedPrompt,
      autoRouted: false,
    };
  }

  if (params.hasPastedImage) {
    return {
      partners: ['diff'],
      scope,
      cleanedPrompt: parsed.cleanedPrompt,
      autoRouted: true,
    };
  }

  const q = parsed.cleanedPrompt.toLowerCase();
  if (/\b(?:ticket|linear|github\s+issue|file\s+(?:an?\s+)?issue|bug\s+report)\b/.test(q)) {
    return { partners: ['issue'], scope, cleanedPrompt: parsed.cleanedPrompt, autoRouted: true };
  }
  if (/\b(?:wcag|contrast|aria|tap\s*target|screen\s*reader|a11y|accessib|clipped)\b/.test(q)) {
    return { partners: ['a11y'], scope, cleanedPrompt: parsed.cleanedPrompt, autoRouted: true };
  }
  if (/\b(?:token|off-token|brand|design\s+system|drift|palette)\b/.test(q)) {
    return { partners: ['brand'], scope, cleanedPrompt: parsed.cleanedPrompt, autoRouted: true };
  }
  if (/\b(?:rewrite|copy|headline|cta|wording|microcopy|label|shorter\s+text|tone|punchier)\b/.test(q)) {
    return { partners: ['copy'], scope, cleanedPrompt: parsed.cleanedPrompt, autoRouted: true };
  }
  if (/\b(?:critique|review|audit|feedback|what(?:'s|\s+is)\s+wrong|roast|ux|usability|improve\s+this)\b/.test(q)) {
    return { partners: ['critic'], scope, cleanedPrompt: parsed.cleanedPrompt, autoRouted: true };
  }
  if (/\b(?:compare|diff|overlay|reference|match\s+figma|pixel)\b/.test(q)) {
    return { partners: ['diff'], scope, cleanedPrompt: parsed.cleanedPrompt, autoRouted: true };
  }

  return {
    partners: ['style'],
    scope,
    cleanedPrompt: parsed.cleanedPrompt,
    autoRouted: true,
  };
}
