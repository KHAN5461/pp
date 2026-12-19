import type { EditSession } from '../types/editor';
import { buildTrainedAiInstruction, type AiTasteProfile } from './antiSlop';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildShareableHtmlReport(
  edits: EditSession[],
  url: string,
  tasteProfile?: AiTasteProfile
): string {
  const active = edits.filter((e) => e.enabled);
  const generatedAt = new Date().toISOString();
  const tasteText = tasteProfile ? buildTrainedAiInstruction(tasteProfile) : '';

  const editCards = active
    .map((ed, idx) => {
      const deltas = ed.styleDeltas
        .map(
          (d) =>
            `<tr>
              <td><code>${escapeHtml(d.property)}</code></td>
              <td class="before">${escapeHtml(d.before || '—')}</td>
              <td class="after">${escapeHtml(d.after)}</td>
              <td><code class="tw">${escapeHtml(d.tailwindSuggestion)}</code></td>
            </tr>`
        )
        .join('');
      const comments = (ed.comments ?? [])
        .map(
          (c) =>
            `<li><strong>#${c.pinNumber ?? ''} [${escapeHtml(c.category ?? 'Note')}]</strong> ${escapeHtml(c.text)}</li>`
        )
        .join('');
      const scopeTag = ed.applyScope === 'all_instances' ? ' · All .map() Instances' : '';
      return `
        <section class="card">
          <div class="card-head">
            <span class="badge">#${idx + 1}</span>
            <h2>&lt;${escapeHtml(ed.target.component_name)} /&gt;</h2>
            <span class="meta">${escapeHtml(ed.target.source_file ? `${ed.target.source_file}:${ed.target.source_line ?? ''}` : ed.target.fallback_selector)}${scopeTag}</span>
          </div>
          ${ed.userIntentNote ? `<p class="note">${escapeHtml(ed.userIntentNote)}</p>` : ''}
          ${deltas ? `<table><thead><tr><th>Property</th><th>Before</th><th>After</th><th>Tailwind</th></tr></thead><tbody>${deltas}</tbody></table>` : ''}
          ${comments ? `<ul class="comments">${comments}</ul>` : ''}
        </section>`;
    })
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Morph Critique Report — ${escapeHtml(url)}</title>
  <style>
    :root { color-scheme: dark; }
    body { margin: 0; font-family: Inter, system-ui, -apple-system, sans-serif; background: #0e0f12; color: #f4f4f5; line-height: 1.5; }
    main { max-width: 920px; margin: 0 auto; padding: 32px 20px 64px; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; gap: 12px; border-bottom: 1px solid #2e323d; padding-bottom: 16px; margin-bottom: 24px; }
    h1 { margin: 0; font-size: 20px; letter-spacing: -0.02em; }
    .sub { color: #9ca3af; font-size: 12px; }
    .card { background: #16181d; border: 1px solid #2e323d; border-radius: 12px; padding: 16px; margin-bottom: 14px; }
    .card-head { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 10px; }
    .card-head h2 { margin: 0; font-size: 14px; }
    .badge { background: rgba(37,99,235,0.2); color: #93c5fd; border-radius: 6px; padding: 2px 7px; font-size: 11px; font-weight: 600; }
    .meta { color: #9ca3af; font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11px; }
    .note { margin: 6px 0 10px; color: #e4e4e7; font-size: 13px; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 8px; }
    th, td { text-align: left; padding: 6px 8px; border-bottom: 1px solid #232630; }
    th { color: #9ca3af; font-weight: 500; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; }
    .before { color: #fda4af; }
    .after { color: #6ee7b7; }
    .tw { background: #1e2128; padding: 2px 6px; border-radius: 5px; color: #93c5fd; }
    .comments { margin: 10px 0 0; padding-left: 18px; font-size: 12px; color: #d4d4d8; }
    pre { background: #16181d; border: 1px solid #2e323d; border-radius: 10px; padding: 12px; overflow-x: auto; font-size: 11px; color: #a1a1aa; white-space: pre-wrap; }
  </style>
</head>
<body>
  <main>
    <header>
      <div>
        <h1>Morph Visual Critique Report</h1>
        <div class="sub">${escapeHtml(url)} · ${active.length} active edit(s)</div>
      </div>
      <div class="sub">Generated ${escapeHtml(generatedAt)}</div>
    </header>
    ${editCards || '<section class="card"><p class="note">No active visual edits captured yet.</p></section>'}
    ${tasteText ? `<section class="card"><h2>Trained Design Taste &amp; Anti-Slop Rules</h2><pre>${escapeHtml(tasteText)}</pre></section>` : ''}
  </main>
</body>
</html>`;
}
