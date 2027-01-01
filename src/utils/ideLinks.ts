import type { EditSession } from '../types/editor';

export type IdeProtocol = 'vscode' | 'cursor' | 'windsurf' | 'zed';

export const IDE_PROTOCOL_OPTIONS: Array<{ id: IdeProtocol; label: string }> = [
  { id: 'cursor', label: 'Cursor' },
  { id: 'vscode', label: 'VS Code' },
  { id: 'windsurf', label: 'Windsurf' },
  { id: 'zed', label: 'Zed' },
];

export function formatIdeLabel(protocol: IdeProtocol): string {
  return IDE_PROTOCOL_OPTIONS.find((p) => p.id === protocol)?.label ?? 'Cursor';
}

const VALID_IDE_PROTOCOLS: ReadonlySet<string> = new Set(['vscode', 'cursor', 'windsurf', 'zed']);

function sanitizeIdePath(raw: string): string {
  let cleaned = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) continue;
    const ch = raw[i];
    if (ch === '?' || ch === '#') continue;
    cleaned += ch;
  }
  return cleaned.replace(/\\/g, '/');
}

export function buildIdeOpenUrl(
  sourceFile: string,
  sourceLine?: number | null,
  protocol: IdeProtocol = 'vscode',
  repoRoot?: string
): string | null {
  if (!VALID_IDE_PROTOCOLS.has(protocol)) return null;
  const raw = sourceFile.trim();
  if (!raw) return null;

  const normalizedFile = sanitizeIdePath(raw);
  if (!normalizedFile) return null;
  const root = sanitizeIdePath((repoRoot || '').trim()).replace(/\/+$/, '');
  const isAbsolute = normalizedFile.startsWith('/') || /^[a-zA-Z]:\//.test(normalizedFile);
  const fullPath = isAbsolute || !root ? normalizedFile : `${root}/${normalizedFile.replace(/^\/+/, '')}`;
  const line = typeof sourceLine === 'number' && Number.isFinite(sourceLine) && sourceLine > 0 ? `:${Math.floor(sourceLine)}` : '';
  const pathPart = fullPath.startsWith('/') ? fullPath : `/${fullPath}`;
  return `${protocol}://file${pathPart}${line}`;
}

export interface PrSummaryOptions {
  pageUrl: string;
  scoreBefore?: number | null;
  scoreAfter?: number | null;
  edits: EditSession[];
}

export function buildPrSummaryMarkdown(opts: PrSummaryOptions): string {
  const enabled = opts.edits.filter((e) => e.enabled);
  const files = Array.from(
    new Set(
      enabled
        .map((e) => e.target.source_file)
        .filter((f): f is string => Boolean(f && f.trim().length > 0))
    )
  );
  const totalDeltas = enabled.reduce((acc, e) => acc + e.styleDeltas.length, 0);
  const lines: string[] = [
    '## Visual Update Summary (Morph)',
    '',
    `- **Page:** \`${opts.pageUrl}\``,
    `- **Changes:** ${enabled.length} component${enabled.length === 1 ? '' : 's'} · ${totalDeltas} style delta${totalDeltas === 1 ? '' : 's'}`,
  ];

  if (typeof opts.scoreAfter === 'number') {
    const delta =
      typeof opts.scoreBefore === 'number' ? opts.scoreAfter - opts.scoreBefore : null;
    const scoreLine =
      typeof opts.scoreBefore === 'number'
        ? `${opts.scoreBefore}/100 → **${opts.scoreAfter}/100** (${delta !== null && delta >= 0 ? `+${delta}` : delta})`
        : `**${opts.scoreAfter}/100**`;
    lines.push(`- **Audit Score:** ${scoreLine}`);
  }

  lines.push('');
  lines.push('### Modified Components');
  if (enabled.length === 0) {
    lines.push('- _No live style edits recorded in this session._');
  } else {
    for (const edit of enabled) {
      const loc = edit.target.source_file
        ? ` (\`${edit.target.source_file}${edit.target.source_line ? `:${edit.target.source_line}` : ''}\`)`
        : '';
      const classes = edit.styleDeltas
        .map((d) => d.tailwindSuggestion)
        .filter(Boolean)
        .slice(0, 5)
        .join(' ');
      const detail = classes ? ` — \`${classes}\`` : edit.textDelta ? ` — text updated` : '';
      lines.push(`- \`<${edit.target.component_name} />\`${loc}${detail}`);
      if (edit.userIntentNote?.trim()) {
        lines.push(`  - Note: ${edit.userIntentNote.trim()}`);
      }
    }
  }

  if (files.length > 0) {
    lines.push('');
    lines.push('### Files Touched');
    for (const f of files) {
      lines.push(`- \`${f}\``);
    }
  }

  lines.push('');
  lines.push('### Verification Checklist');
  lines.push('- [ ] Checked desktop (`1440px`), tablet (`768px`), and mobile (`390px`)');
  lines.push('- [ ] Verified contrast passes WCAG AA (`>= 4.5:1`)');
  lines.push('- [ ] Confirmed no horizontal overflow or clipped labels');

  return lines.join('\n');
}
