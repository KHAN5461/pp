export type CompanionCommandId = 'review' | 'diff' | 'issue';
export type CompanionRouteAction = CompanionCommandId | 'style' | 'copy';

export interface CompanionCommandDef {
  id: CompanionCommandId;
  handle: `@${CompanionCommandId}`;
  label: string;
  placeholder: string;
}

export const COMPANION_COMMANDS: CompanionCommandDef[] = [
  {
    id: 'review',
    handle: '@review',
    label: 'Top 3 UX, copy & a11y fixes',
    placeholder: 'Ask to review or push back on a fix…',
  },
  {
    id: 'diff',
    handle: '@diff',
    label: 'Compare screenshot overlay',
    placeholder: 'Paste a screenshot or adjust diff…',
  },
  {
    id: 'issue',
    handle: '@issue',
    label: 'Copy Markdown issue ticket',
    placeholder: 'Add ticket context or press Enter…',
  },
];

export const COMMAND_BY_ID: Record<CompanionCommandId, CompanionCommandDef> = {
  review: COMPANION_COMMANDS[0],
  diff: COMPANION_COMMANDS[1],
  issue: COMPANION_COMMANDS[2],
};

export function filterMentionCommands(query: string): CompanionCommandDef[] {
  const q = (query || '').trim().toLowerCase();
  if (!q) return COMPANION_COMMANDS;
  return COMPANION_COMMANDS.filter(
    (cmd) =>
      cmd.id.includes(q) ||
      cmd.handle.toLowerCase().includes(q) ||
      cmd.label.toLowerCase().includes(q)
  );
}

export interface MentionTriggerMatch {
  start: number;
  end: number;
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

export interface ParsedPromptMention {
  command: CompanionCommandId | null;
  cleanedPrompt: string;
}

const VALID_COMMAND_IDS = new Set<string>(COMPANION_COMMANDS.map((c) => c.id));

/**
 * Extracts a leading/inline `@review`, `@diff`, or `@issue` command token from raw text.
 */
export function parsePromptMention(raw: string): ParsedPromptMention {
  let command: CompanionCommandId | null = null;
  const cleaned = raw
    .replace(/@([a-zA-Z0-9_-]+)/g, (full, nameRaw: string) => {
      const name = nameRaw.toLowerCase();
      if (VALID_COMMAND_IDS.has(name)) {
        if (!command) command = name as CompanionCommandId;
        return '';
      }
      return full;
    })
    .replace(/\s{2,}/g, ' ')
    .trim();

  return { command, cleanedPrompt: cleaned };
}

export interface RoutedCompanionTurn {
  action: CompanionRouteAction;
  command: CompanionCommandId | null;
  cleanedPrompt: string;
  autoRouted: boolean;
}

/**
 * Resolves which action runs for a Companion turn:
 * - Explicit `@review` | `@diff` | `@issue` wins first.
 * - Active pinned command chip handles follow-ups / push-back.
 * - Pasted or dropped image auto-routes to `@diff`.
 * - Default (no `@`): copy intent → `'copy'`, otherwise natural-language `'style'` + 3 live variants.
 */
export function routeCompanionPrompt(params: {
  prompt: string;
  pinnedCommand?: CompanionCommandId | null;
  hasPastedImage?: boolean;
}): RoutedCompanionTurn {
  const parsed = parsePromptMention(params.prompt);

  if (parsed.command) {
    return {
      action: parsed.command,
      command: parsed.command,
      cleanedPrompt: parsed.cleanedPrompt,
      autoRouted: false,
    };
  }

  if (params.pinnedCommand) {
    return {
      action: params.pinnedCommand,
      command: params.pinnedCommand,
      cleanedPrompt: parsed.cleanedPrompt,
      autoRouted: false,
    };
  }

  if (params.hasPastedImage) {
    return {
      action: 'diff',
      command: 'diff',
      cleanedPrompt: parsed.cleanedPrompt,
      autoRouted: true,
    };
  }

  const q = parsed.cleanedPrompt.toLowerCase();
  if (/\b(?:rewrite|copy|headline|cta|wording|microcopy|shorter\s+text|tone|punchier)\b/.test(q)) {
    return {
      action: 'copy',
      command: null,
      cleanedPrompt: parsed.cleanedPrompt,
      autoRouted: true,
    };
  }

  return {
    action: 'style',
    command: null,
    cleanedPrompt: parsed.cleanedPrompt,
    autoRouted: true,
  };
}

export interface CompanionFollowUpChip {
  label: string;
  prompt: string;
  command?: CompanionCommandId;
  forceWholePageReview?: boolean;
}

export interface VibeQuickChip {
  id: 'editorial' | 'minimal' | 'bold' | 'warm';
  label: string;
  prompt: string;
}

/**
 * Quiet intent-first style mood presets aligned with Morph's VisualSignature moods.
 */
export const VIBE_QUICK_CHIPS: readonly VibeQuickChip[] = [
  {
    id: 'editorial',
    label: 'Editorial',
    prompt: 'Restyle with editorial serif poise, hairline borders, and calm contrast',
  },
  {
    id: 'minimal',
    label: 'Minimal',
    prompt: 'Restyle with airy minimal spacing, monochrome restraint, and soft radii',
  },
  {
    id: 'bold',
    label: 'Bold',
    prompt: 'Restyle with bold display hierarchy, crisp contrast, and confident accents',
  },
  {
    id: 'warm',
    label: 'Warm',
    prompt: 'Restyle with warm matte surfaces, inviting rounded corners, and gentle depth',
  },
];

/**
 * Builds concise numbered trace lines shown inside the collapsible Agent log after whole-site @review.
 */
export function buildWholeSiteAgentTrace(params: {
  paletteCount: number;
  fontCount: number;
  rulesCount: number;
  archetype: string;
  blueprintsCount: number;
  liveCount: number;
}): string[] {
  const { paletteCount, fontCount, rulesCount, archetype, blueprintsCount, liveCount } = params;
  return [
    `Extracted DESIGN.md (${paletteCount} color${paletteCount === 1 ? '' : 's'} · ${fontCount} font${fontCount === 1 ? '' : 's'})`,
    `Matched ${rulesCount} ${archetype} rule${rulesCount === 1 ? '' : 's'} + ${blueprintsCount} blueprint${blueprintsCount === 1 ? '' : 's'}`,
    `Prepared ${liveCount} Safe Live Fix${liveCount === 1 ? '' : 'es'} & verified CSS safety`,
  ];
}

/**
 * Returns contextual 1-click next-step chips for the active Companion response.
 */
export function buildCompanionFollowUpChips(params: {
  action: CompanionRouteAction;
  isWholeSiteReview?: boolean;
}): CompanionFollowUpChip[] {
  if (params.action === 'review' && params.isWholeSiteReview) {
    return [
      {
        label: 'Tighten spacing',
        prompt: 'Tighten spacing and vertical rhythm across sections',
        command: 'review',
        forceWholePageReview: true,
      },
      {
        label: 'Check contrast',
        prompt: 'Check WCAG contrast issues and surface readability',
        command: 'review',
        forceWholePageReview: true,
      },
      {
        label: 'Review mobile',
        prompt: 'Review mobile layout, tap targets, and overflow risks',
        command: 'review',
        forceWholePageReview: true,
      },
    ];
  }
  if (params.action === 'style') {
    return [
      {
        label: 'Match sibling cards',
        prompt: 'Match all sibling instances with consistent spacing and radius',
      },
      {
        label: 'Try calmer contrast',
        prompt: 'Try calmer contrast with softer borders and balanced surfaces',
      },
      {
        label: 'Check mobile',
        prompt: 'Check mobile sizing and tap targets',
        command: 'review',
      },
    ];
  }
  if (params.action === 'diff') {
    return [
      {
        label: 'Copy visual brief',
        prompt: 'Generate a visual diff ticket for this page',
        command: 'issue',
      },
      {
        label: 'Review selected',
        prompt: 'Review the selected element against the reference screenshot',
        command: 'review',
      },
    ];
  }
  return [];
}

