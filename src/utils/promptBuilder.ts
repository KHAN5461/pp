import type { AgentJsonManifest } from '../types/editor';

export type DetectedFramework = 'nextjs' | 'vite-react' | 'react' | 'html';
export type PromptBuildMode = 'compact' | 'json';

export interface PromptBuildOptions {
  /**
   * `'compact'` (default): token-efficient Markdown omitting the raw JSON manifest (~60% smaller).
   * `'json'`: appends the full `react-visual-intent/v1` JSON manifest block.
   */
  mode?: PromptBuildMode;
  /** Include existing Tailwind classes before the delta when available on target. */
  includeCurrentClasses?: boolean;
}

/**
 * Rough token estimate (~4 chars/token) for UI badges and budgeting.
 */
export function estimatePromptTokens(text: string): number {
  const len = (text || '').trim().length;
  if (len === 0) return 0;
  return Math.max(1, Math.ceil(len / 4));
}

/**
 * Detects the host app's frontend framework from lightweight DOM signatures.
 */
export function detectFramework(doc: Document | null | undefined): DetectedFramework {
  if (!doc) return 'react';
  if (
    doc.getElementById('__NEXT_DATA__') ||
    doc.querySelector('[data-nextjs-scroll-focus-boundary], script[src*="/_next/"]')
  ) {
    return 'nextjs';
  }
  if (doc.querySelector('script[src*="/@vite/client"], script[type="module"][src*="/src/main."]')) {
    return 'vite-react';
  }
  if (doc.querySelector('#root, #app, [data-reactroot]')) {
    return 'react';
  }
  return 'html';
}

export function frameworkLabel(framework: DetectedFramework): string {
  switch (framework) {
    case 'nextjs':
      return 'Next.js';
    case 'vite-react':
      return 'Vite + React';
    case 'react':
      return 'React';
    default:
      return 'HTML / CSS';
  }
}

/**
 * Builds a concise, direct-paste markdown prompt tuned for Cursor, Claude Code,
 * Windsurf, and Antigravity combining file targets, current → target Tailwind deltas,
 * structural intents, motion, notes, and Taste rules.
 */
export function buildAgentPrompt(
  manifest: AgentJsonManifest,
  framework: DetectedFramework = 'react',
  options?: PromptBuildOptions
): string {
  const mode: PromptBuildMode = options?.mode ?? 'compact';
  const includeCurrentClasses = options?.includeCurrentClasses ?? true;
  const fw = frameworkLabel(framework);

  const lines: string[] = [
    `Apply the following visual UI updates to this **${fw}** project.`,
    `Prefer existing Tailwind CSS utility classes and preserve responsive behavior.`,
    '',
  ];

  if (manifest.global_instruction) {
    lines.push(`**Design Rules:** ${manifest.global_instruction}`, '');
  }

  lines.push(`### Changes (${manifest.edits.length})`, '');

  if (manifest.edits.length === 0) {
    lines.push('_No active edits selected._', '');
  } else {
    manifest.edits.forEach((ed, idx) => {
      const loc = ed.target.source_file
        ? `${ed.target.source_file}${ed.target.source_line ? `:${ed.target.source_line}` : ''}`
        : ed.target.fallback_selector;
      lines.push(`${idx + 1}. **\`<${ed.target.component_name} />\`** — \`${loc}\``);

      if (ed.user_intent_note) {
        lines.push(`   - Intent: ${ed.user_intent_note}`);
      }

      if (ed.style_deltas.length > 0) {
        const formatTw = (d: (typeof ed.style_deltas)[number]) => {
          const raw = (d.tailwind_suggestion || '').trim();
          if (!raw) return '';
          if (d.pseudo_state === 'hover' && !raw.startsWith('hover:')) return `hover:${raw}`;
          if (d.pseudo_state === 'focus' && !raw.startsWith('focus-visible:') && !raw.startsWith('focus:')) {
            return `focus-visible:${raw}`;
          }
          return raw;
        };
        const formatProp = (d: (typeof ed.style_deltas)[number]) =>
          d.pseudo_state === 'hover'
            ? `hover:${d.property}`
            : d.pseudo_state === 'focus'
            ? `focus-visible:${d.property}`
            : d.property;

        const twSuggestions = Array.from(new Set(ed.style_deltas.map(formatTw).filter(Boolean)));
        const currentTw = includeCurrentClasses ? (ed.target.current_tailwind || '').trim() : '';

        if (mode === 'compact') {
          if (currentTw && twSuggestions.length > 0) {
            lines.push(`   - Classes: \`${currentTw}\` → \`${twSuggestions.join(' ')}\``);
          } else if (twSuggestions.length > 0) {
            lines.push(`   - Tailwind: \`${twSuggestions.join(' ')}\``);
          }
          const compactDeltas = ed.style_deltas
            .map((d) => `${formatProp(d)}: ${d.before || 'auto'}→${d.after}`)
            .join(', ');
          lines.push(`   - Delta: ${compactDeltas}`);
        } else {
          if (currentTw) {
            lines.push(`   - Current: \`${currentTw}\``);
          }
          const deltaStr = ed.style_deltas
            .map((d) => `\`${formatProp(d)}: ${d.before || 'auto'} → ${d.after}\` (\`${formatTw(d)}\`)`)
            .join(', ');
          lines.push(`   - Styles: ${deltaStr}`);
        }
      } else if (includeCurrentClasses && ed.target.current_tailwind?.trim()) {
        lines.push(`   - Current: \`${ed.target.current_tailwind.trim()}\``);
      }

      if (ed.text_delta) {
        const beforeText = ed.text_delta.before || '';
        const afterText = ed.text_delta.after || '';
        if (mode === 'compact') {
          lines.push(`   - Text: "${beforeText}" → "${afterText}"`);
        } else {
          lines.push(`   - Text change: \`${beforeText}\` → \`${afterText}\``);
        }
      }

      if (ed.motion_spec) {
        lines.push(
          `   - Motion: \`${ed.motion_spec.trigger}\` (${ed.motion_spec.duration_ms}ms, \`${ed.motion_spec.easing}\`)`
        );
      }
      if (ed.structural_intents && ed.structural_intents.length > 0) {
        lines.push(
          `   - Structure: ${ed.structural_intents.map((si) => `\`${si.type}\` (${si.instruction})`).join('; ')}`
        );
      }
      if (ed.is_detached) {
        lines.push(`   - Scope: **Detached instance** — override only this occurrence.`);
      }
      if (ed.comments && ed.comments.length > 0) {
        lines.push(`   - Notes: ${ed.comments.map((c) => c.text).join(' | ')}`);
      }
    });
    lines.push('');
  }

  if (mode === 'json') {
    lines.push('```json', JSON.stringify(manifest, null, 2), '```');
  }

  return lines.join('\n').trimEnd();
}

export interface IssueFixSummary {
  lens: string;
  severity: string;
  title: string;
  status: string;
  rationale?: string;
}

export interface IssueTicketInput {
  manifest: AgentJsonManifest;
  fixItems?: IssueFixSummary[];
  framework?: DetectedFramework;
  titleOverride?: string;
}

/**
 * Generates a paste-ready Linear / GitHub Issue Markdown ticket with target
 * component `<Name />` & `file:line`, Fix List summary, before/after CSS & Tailwind
 * table, pinned comments, and viewport metadata.
 */
export function buildIssueMarkdown(input: IssueTicketInput): string {
  const { manifest, fixItems = [], framework = 'react', titleOverride } = input;
  const primary = manifest.edits[0];
  const primaryName = primary?.target.component_name || 'UI';
  const primaryLoc = primary?.target.source_file
    ? `${primary.target.source_file}${primary.target.source_line ? `:${primary.target.source_line}` : ''}`
    : primary?.target.fallback_selector || manifest.page_context.url;

  const title =
    titleOverride?.trim() ||
    (primary
      ? `UI polish: <${primaryName} /> (${primaryLoc})`
      : `UI polish review — ${manifest.page_context.url}`);

  const lines: string[] = [
    `## ${title}`,
    '',
    `- **URL:** ${manifest.page_context.url}`,
    `- **Viewport:** \`${manifest.page_context.breakpoint}\` (${manifest.page_context.viewport.width}×${manifest.page_context.viewport.height})`,
    `- **Stack:** ${frameworkLabel(framework)}`,
  ];

  if (primary) {
    lines.push(`- **Target:** \`<${primaryName} />\` (\`${primaryLoc}\`)`);
  }

  lines.push('');

  if (fixItems.length > 0) {
    lines.push('### Fix List Summary', '');
    for (const item of fixItems) {
      const checked = item.status === 'verified' || item.status === 'applied' ? 'x' : ' ';
      lines.push(
        `- [${checked}] **@${item.lens}** (${item.severity}) — ${item.title}${item.rationale ? ` — _${item.rationale}_` : ''}`
      );
    }
    lines.push('');
  }

  lines.push('### Style & Copy Changes', '');
  const styleRows: string[] = [];
  for (const ed of manifest.edits) {
    const loc = ed.target.source_file
      ? `${ed.target.source_file}${ed.target.source_line ? `:${ed.target.source_line}` : ''}`
      : ed.target.fallback_selector;
    for (const d of ed.style_deltas) {
      const propLabel =
        d.pseudo_state === 'hover'
          ? `hover:${d.property}`
          : d.pseudo_state === 'focus'
          ? `focus-visible:${d.property}`
          : d.property;
      const twLabel =
        d.pseudo_state === 'hover' && d.tailwind_suggestion && !d.tailwind_suggestion.startsWith('hover:')
          ? `hover:${d.tailwind_suggestion}`
          : d.pseudo_state === 'focus' &&
            d.tailwind_suggestion &&
            !d.tailwind_suggestion.startsWith('focus-visible:') &&
            !d.tailwind_suggestion.startsWith('focus:')
          ? `focus-visible:${d.tailwind_suggestion}`
          : d.tailwind_suggestion;
      styleRows.push(
        `| \`<${ed.target.component_name} />\` (\`${loc}\`) | \`${propLabel}\` | \`${d.before || 'auto'}\` | \`${d.after}\` | \`${twLabel}\` |`
      );
    }
    if (ed.text_delta) {
      styleRows.push(
        `| \`<${ed.target.component_name} />\` (\`${loc}\`) | \`text\` | ${ed.text_delta.before || '""'} | ${ed.text_delta.after} | — |`
      );
    }
  }

  if (styleRows.length > 0) {
    lines.push(
      '| Component | Property | Before | After | Tailwind |',
      '| --- | --- | --- | --- | --- |',
      ...styleRows,
      ''
    );
  } else {
    lines.push('_No CSS or copy deltas recorded yet._', '');
  }

  const allComments = manifest.edits.flatMap((ed) =>
    (ed.comments || []).map((c) => `- **<${ed.target.component_name} />** (${c.category || 'Polish'}): ${c.text}`)
  );
  const allNotes = manifest.edits
    .filter((ed) => ed.user_intent_note?.trim())
    .map((ed) => `- **<${ed.target.component_name} />:** ${ed.user_intent_note.trim()}`);

  if (allComments.length > 0 || allNotes.length > 0) {
    lines.push('### Pinned Comments & Notes', '');
    lines.push(...allNotes, ...allComments, '');
  }

  if (manifest.global_instruction) {
    lines.push('### Design Rules', '', `> ${manifest.global_instruction}`, '');
  }

  lines.push('### Acceptance Criteria', '', '- [ ] Applied in source matching the target component and file line', '- [ ] Verified visually at the recorded viewport', '');

  return lines.join('\n').trimEnd();
}
