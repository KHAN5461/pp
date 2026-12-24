import type { AgentJsonManifest } from '../types/editor';

export type DetectedFramework = 'nextjs' | 'vite-react' | 'react' | 'html';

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
 * Windsurf, and Antigravity combining file targets, Tailwind deltas, and JSON manifest.
 */
export function buildAgentPrompt(
  manifest: AgentJsonManifest,
  framework: DetectedFramework = 'react'
): string {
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
        const deltaStr = ed.style_deltas
          .map((d) => `\`${d.property}: ${d.before || 'auto'} → ${d.after}\` (\`${d.tailwind_suggestion}\`)`)
          .join(', ');
        lines.push(`   - Styles: ${deltaStr}`);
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

  lines.push('```json', JSON.stringify(manifest, null, 2), '```');
  return lines.join('\n');
}
