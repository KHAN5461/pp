import type { AcceptedCodePlan, AgentJsonManifest } from '../../types/editor';
import type { PreferredIde } from '../../utils/settingsStore';

export type DetectedFramework = 'nextjs' | 'vite-react' | 'react' | 'html';
export type PromptBuildMode = 'compact' | 'json';
export type PromptTargetPreamble = 'cursor-claude' | 'lovable-v0' | 'pr-description';

export const PROMPT_PREAMBLE_OPTIONS: Array<{
  id: PromptTargetPreamble;
  label: string;
}> = [
  { id: 'cursor-claude', label: 'Cursor / Claude Code' },
  { id: 'lovable-v0', label: 'Lovable / v0' },
  { id: 'pr-description', label: 'PR Description' },
];

export const PREFERRED_IDE_OPTIONS: Array<{
  id: PreferredIde;
  label: string;
}> = [
  { id: 'cursor', label: 'Cursor' },
  { id: 'windsurf', label: 'Windsurf' },
  { id: 'vscode', label: 'VS Code' },
  { id: 'claude-code', label: 'Claude Code' },
];

/**
 * Formats a source file path reference for the user's preferred IDE:
 * `@src/components/Hero.tsx` for Cursor/Windsurf vs. plain `src/components/Hero.tsx`
 * for VS Code / Claude Code.
 */
export function formatFileReferenceForIde(
  filePath: string,
  lineNumber?: number | null,
  preferredIde: PreferredIde = 'cursor'
): string {
  const clean = (filePath || '').trim().replace(/^@+/, '');
  if (!clean) return '';
  const withLine = lineNumber ? `${clean}:${lineNumber}` : clean;
  if (preferredIde === 'cursor' || preferredIde === 'windsurf') {
    return `@${withLine}`;
  }
  return withLine;
}

export interface PromptBuildOptions {
  /**
   * `'compact'` (default): token-efficient Markdown omitting the raw JSON manifest (~60% smaller).
   * `'json'`: appends the full `react-visual-intent/v1` JSON manifest block.
   */
  mode?: PromptBuildMode;
  /** Include existing Tailwind classes before the delta when available on target. */
  includeCurrentClasses?: boolean;
  /** Target coding tool / output format preamble. */
  preamble?: PromptTargetPreamble;
  /** Preferred IDE for offline smart clipboard file references (`@file` vs plain). */
  preferredIde?: PreferredIde;
  /** Queued structural redesign plans accepted during companion review. */
  acceptedCodePlans?: AcceptedCodePlan[];
  /** Extracted DESIGN.md token summary merged into section 1. */
  designMdSummary?: string;
  /** Active locked mood label from Theme Remix / Design System. */
  lockedMood?: string;
  /** Session audit score before applying accepted fixes. */
  scoreBefore?: number | null;
  /** Session audit score after applying accepted fixes. */
  scoreAfter?: number | null;
  /** Numbered spatial prompt comments pinned directly on live elements. */
  promptComments?: PromptCommentLike[];
}

export interface PromptCommentLike {
  pinNumber: number;
  componentName: string;
  filePath?: string | null;
  selector: string;
  text: string;
}

/**
 * Formats numbered spatial prompt comments (`#1`, `#2`, ...) with component name,
 * source file path, selector, and instruction text for AI prompts / IDE patches.
 */
export function formatPromptCommentsSection(
  comments: readonly PromptCommentLike[],
  preferredIde?: PreferredIde
): string[] {
  const valid = comments.filter((c) => c.text.trim().length > 0);
  if (valid.length === 0) return [];
  const lines: string[] = [`### Spatial Prompt Comments (${valid.length})`, ''];
  for (const c of valid) {
    const loc = c.filePath
      ? preferredIde
        ? formatFileReferenceForIde(c.filePath, null, preferredIde)
        : c.filePath
      : c.selector;
    lines.push(
      `${c.pinNumber}. **#${c.pinNumber} \`<${c.componentName} />\`** — \`${loc}\` (selector: \`${c.selector}\`)`
    );
    lines.push(`   - Instruction: ${c.text.trim()}`);
  }
  lines.push('');
  return lines;
}

function buildPreambleHeader(preamble: PromptTargetPreamble, fw: string): string[] {
  switch (preamble) {
    case 'lovable-v0':
      return [
        `Update the UI in this **${fw}** app using clean, responsive Tailwind CSS components.`,
        `Keep existing routes, data flow, and copy intact while applying every accepted token, tweak, and layout redesign below.`,
        '',
      ];
    case 'pr-description':
      return [
        `## Summary — UI & UX Polish (${fw})`,
        `This PR applies the approved live visual tweaks and structural redesign plans reviewed in Morph Studio.`,
        '',
      ];
    case 'cursor-claude':
    default:
      return [
        `Apply the following visual UI updates to this **${fw}** project.`,
        `Prefer existing Tailwind CSS utility classes, edit the exact referenced files minimally, and preserve responsive behavior.`,
        '',
      ];
  }
}

function normalizeFilePath(path: string | null | undefined): string {
  return (path || '').trim().replace(/\\/g, '/').toLowerCase();
}

function findOverlappingCodePlan(
  sourceFile: string | null | undefined,
  componentName: string,
  plans: AcceptedCodePlan[]
): AcceptedCodePlan | undefined {
  if (plans.length === 0) return undefined;
  const normSource = normalizeFilePath(sourceFile);
  const normComp = (componentName || '').trim().toLowerCase();
  return plans.find((plan) => {
    const fileMatch =
      normSource.length > 0 &&
      plan.targetFiles.some((tf) => {
        const normTf = normalizeFilePath(tf);
        return (
          normTf.length > 0 &&
          (normSource === normTf || normSource.endsWith(normTf) || normTf.endsWith(normSource))
        );
      });
    if (fileMatch) return true;
    const sectionLower = plan.sectionLabel.toLowerCase();
    return Boolean(
      normComp.length >= 4 &&
        (sectionLower.includes(normComp) ||
          plan.targetFiles.some((tf) => tf.toLowerCase().includes(normComp)))
    );
  });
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
 * Lovable / v0, and PR Descriptions combining locked DESIGN.md tokens, accepted
 * live tweaks (reconciled against overlapping code plans), accepted structural
 * redesigns, and a verification checklist.
 */
export function buildAgentPrompt(
  manifest: AgentJsonManifest,
  framework: DetectedFramework = 'react',
  options?: PromptBuildOptions
): string {
  const mode: PromptBuildMode = options?.mode ?? 'compact';
  const includeCurrentClasses = options?.includeCurrentClasses ?? true;
  const acceptedCodePlans = options?.acceptedCodePlans ?? [];
  const hasUnifiedContext =
    acceptedCodePlans.length > 0 ||
    Boolean(options?.preamble) ||
    Boolean(options?.designMdSummary) ||
    Boolean(options?.lockedMood) ||
    typeof options?.scoreBefore === 'number' ||
    typeof options?.scoreAfter === 'number';
  const fw = frameworkLabel(framework);

  const lines: string[] = options?.preamble
    ? buildPreambleHeader(options.preamble, fw)
    : [
        `Apply the following visual UI updates to this **${fw}** project.`,
        `Prefer existing Tailwind CSS utility classes and preserve responsive behavior.`,
        '',
      ];

  if (manifest.global_instruction && !hasUnifiedContext) {
    lines.push(`**Design Rules:** ${manifest.global_instruction}`, '');
  }

  // Unified Master Engineering Brief layout
  if (hasUnifiedContext) {
    const receiptParts: string[] = [];
    if (typeof options?.scoreBefore === 'number' && typeof options?.scoreAfter === 'number') {
      receiptParts.push(
        options.scoreBefore !== options.scoreAfter
          ? `Score: ${options.scoreBefore} → ${options.scoreAfter}/100`
          : `Score: ${options.scoreAfter}/100`
      );
    } else if (typeof options?.scoreBefore === 'number') {
      receiptParts.push(`Score: ${options.scoreBefore}/100`);
    }
    receiptParts.push(
      `Live fixes: ${manifest.edits.length}`,
      `Code plans: ${acceptedCodePlans.length}`
    );
    if (options?.lockedMood) {
      receiptParts.push(`Locked mood: ${options.lockedMood}`);
    }
    lines.push(`> **Session Design Receipt:** ${receiptParts.join(' · ')}`, '');

    // (1) Locked DESIGN.md Tokens
    lines.push('### 1. Locked DESIGN.md Tokens', '');
    if (options?.designMdSummary?.trim()) {
      lines.push(options.designMdSummary.trim());
    }
    if (options?.lockedMood) {
      lines.push(`- **Locked Mood:** ${options.lockedMood}`);
    }
    if (manifest.global_instruction) {
      lines.push(`- **Design Rules:** ${manifest.global_instruction}`);
    }
    if (manifest.edits.length > 0) {
      const mergedTokens = new Set<string>();
      for (const ed of manifest.edits) {
        for (const d of ed.style_deltas) {
          if (d.tailwind_suggestion?.trim()) {
            mergedTokens.add(d.tailwind_suggestion.trim());
          }
        }
      }
      if (mergedTokens.size > 0) {
        lines.push(
          `- **Merged Live Tokens:** \`${Array.from(mergedTokens).slice(0, 12).join(' ')}\``
        );
      }
    }
    if (
      !options?.designMdSummary?.trim() &&
      !options?.lockedMood &&
      !manifest.global_instruction &&
      manifest.edits.length === 0
    ) {
      lines.push('_Preserve existing repository DESIGN.md palette, typography, and spacing scale._');
    }
    lines.push('');

    // (2) Accepted Live Tweaks (with overlap reconciliation)
    lines.push(`### 2. Accepted Live Tweaks (${manifest.edits.length})`, '');
  } else {
    lines.push(`### Changes (${manifest.edits.length})`, '');
  }

  let reconciledCount = 0;

  if (manifest.edits.length === 0) {
    lines.push(
      hasUnifiedContext ? '_No live CSS/copy tweaks accepted._' : '_No active edits selected._',
      ''
    );
  } else {
    manifest.edits.forEach((ed, idx) => {
      const loc = ed.target.source_file
        ? options?.preferredIde
          ? formatFileReferenceForIde(ed.target.source_file, ed.target.source_line, options.preferredIde)
          : `${ed.target.source_file}${ed.target.source_line ? `:${ed.target.source_line}` : ''}`
        : ed.target.fallback_selector;
      lines.push(`${idx + 1}. **\`<${ed.target.component_name} />\`** — \`${loc}\``);

      const overlappingPlan = hasUnifiedContext
        ? findOverlappingCodePlan(ed.target.source_file, ed.target.component_name, acceptedCodePlans)
        : undefined;
      if (overlappingPlan) {
        reconciledCount += 1;
        lines.push(
          `   - Reconciled: Overlaps queued Code Plan **"${overlappingPlan.title}"** — fold these tweaks into Section 3 instead of applying twice.`
        );
      }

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

  if (hasUnifiedContext) {
    // (3) Accepted Structural Redesigns
    lines.push(`### 3. Accepted Structural Redesigns (${acceptedCodePlans.length})`, '');
    if (acceptedCodePlans.length === 0) {
      lines.push('_No structural code plans queued._', '');
    } else {
      acceptedCodePlans.forEach((plan, idx) => {
        const filesStr =
          plan.targetFiles.length > 0
            ? plan.targetFiles.map((f) => `\`${f}\``).join(', ')
            : `\`${plan.sectionLabel}\``;
        lines.push(
          `${idx + 1}. **${plan.title}** (${plan.sectionLabel}) — ${filesStr} · _${plan.lawBadge}_ · ${plan.blastRadiusLabel}`
        );
        lines.push(`   - Before: ${plan.beforeStructure}`);
        lines.push(`   - After: ${plan.afterStructure}`);
        if (plan.tailwindHints && plan.tailwindHints.length > 0) {
          lines.push(`   - Tailwind hints: \`${plan.tailwindHints.join(' ')}\``);
        }
      });
      lines.push('');
    }

    // (4) Verification Checklist
    lines.push('### 4. Verification Checklist', '');
    lines.push(
      `- [ ] All changes preserve WCAG AA contrast (>= 4.5:1 body, >= 3:1 large text).`,
      `- [ ] No horizontal overflow on desktop (${manifest.page_context.viewport.width}px) or mobile (390px).`
    );
    if (reconciledCount > 0) {
      lines.push(
        `- [ ] ${reconciledCount} overlapping live tweak(s) were merged into the structural redesign cleanly without duplicate styles.`
      );
    }
    lines.push(
      `- [ ] Existing interactions, routes, and TypeScript build pass cleanly.`,
      ''
    );
  }

  if (options?.promptComments && options.promptComments.length > 0) {
    const commentLines = formatPromptCommentsSection(
      options.promptComments,
      options?.preferredIde
    );
    if (commentLines.length > 0) {
      lines.push(...commentLines);
    }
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

export interface HybridRemainderItem {
  label: string;
  reason: string;
  fileName?: string;
  lineNumber?: number;
  jsxStub?: string;
}

export interface AppliedDirectEditLock {
  fileName: string;
  properties: string[];
  componentName?: string;
}

/**
 * Formats the "Apply & Lock" guardrail block appended to Hybrid Push remainder prompts
 * so IDE agents do not revert deterministic CSS/Tailwind edits already written in Stage 1.
 */
export function formatApplyLockBlock(edits: readonly AppliedDirectEditLock[]): string {
  if (edits.length === 0) return '';
  const lines: string[] = [
    '## Applied Direct Edits (DO NOT REVERT)',
    '',
    'The following files and properties were already patched deterministically by Morph. Preserve them as-is:',
    '',
  ];
  for (const entry of edits) {
    const comp = entry.componentName ? ` (\`<${entry.componentName} />\`)` : '';
    const props =
      entry.properties.length > 0
        ? ` — ${entry.properties.map((p) => `\`${p}\``).join(', ')}`
        : '';
    lines.push(`- \`${entry.fileName}\`${comp}${props}`);
  }
  return lines.join('\n').trimEnd();
}

/**
 * Builds a trimmed Stage-2 Agent prompt containing ONLY the remaining structural/agent
 * items after Stage 1 deterministic direct patches have already been written.
 */
export function buildHybridRemainderPrompt(
  agentItems: readonly HybridRemainderItem[],
  appliedDirectCount: number,
  appliedDirectEdits?: readonly AppliedDirectEditLock[]
): string {
  if (agentItems.length === 0) return '';
  const lines: string[] = [
    '## Morph Hybrid Push — Remaining Agent Items',
    '',
  ];
  if (appliedDirectCount > 0) {
    lines.push(
      `> ${appliedDirectCount} direct CSS/text edit${appliedDirectCount === 1 ? ' has' : 's have'} already been applied to source. **Do NOT re-apply them.** Only complete the remaining items below.`,
      ''
    );
  }
  for (let i = 0; i < agentItems.length; i++) {
    const item = agentItems[i];
    const loc = item.fileName
      ? ` (\`${item.fileName}${item.lineNumber ? `:${item.lineNumber}` : ''}\`)`
      : '';
    lines.push(`${i + 1}. **${item.label}**${loc} — ${item.reason}`);
    if (item.jsxStub) {
      lines.push('', '```tsx', item.jsxStub.trim(), '```', '');
    }
  }
  if (appliedDirectEdits && appliedDirectEdits.length > 0) {
    lines.push('', formatApplyLockBlock(appliedDirectEdits));
  }
  return lines.join('\n').trimEnd();
}
