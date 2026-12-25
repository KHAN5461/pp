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
