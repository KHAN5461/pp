import type { AcceptedCodePlan, EditSession } from '../../types/editor';

export interface ReviewSnapshotPin {
  vreId: string;
  componentName: string;
  sourceLocation: {
    fileName: string;
    lineNumber: number;
    columnNumber?: number;
  } | null;
  fallbackSelector: string;
  comment: {
    id: string;
    text: string;
    category?: string;
    pinNumber?: number;
    resolved?: boolean;
    createdAt: number;
  };
}

export interface ReviewSnapshotInput {
  pageUrl: string;
  pageTitle?: string;
  createdAt?: number;
  edits: EditSession[];
  acceptedCodePlans?: AcceptedCodePlan[];
  beforeSnapshots?: Record<string, string>;
}

/**
 * Strictly escape untrusted text for safe static HTML serialization without DOM `innerHTML`.
 */
export function escapeSnapshotHtml(value: string): string {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function sanitizeImageDataUrl(value: string | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,[a-zA-Z0-9+/=]+$/.test(trimmed)) {
    return trimmed;
  }
  return null;
}

/**
 * Extract anchored comment pins in the exact `CommentPin[]` schema consumed by
 * `ide-extension/src/comments.ts` (`MorphCommentsController.syncPins`).
 */
export function extractSnapshotCommentPins(edits: readonly EditSession[]): ReviewSnapshotPin[] {
  const pins: ReviewSnapshotPin[] = [];
  for (const ed of edits) {
    for (const c of ed.comments ?? []) {
      pins.push({
        vreId: ed.vreId,
        componentName: ed.target.component_name,
        sourceLocation: ed.target.source_file
          ? {
              fileName: ed.target.source_file,
              lineNumber: ed.target.source_line || 1,
            }
          : null,
        fallbackSelector: ed.target.fallback_selector || '',
        comment: {
          id: c.id,
          text: c.text,
          category: c.category,
          pinNumber: c.pinNumber,
          resolved: c.resolved,
          createdAt: c.createdAt,
        },
      });
    }
  }
  return pins;
}

/**
 * Generate a single self-contained, static HTML review snapshot containing
 * before/after visual deltas, queued code plans, and anchored comment pins.
 * Embedded client script uses safe DOM APIs only (`textContent`, `createElement`)
 * so teammates can review offline and export JSON comments back into Morph's IDE bridge.
 */
export function buildReviewSnapshotHtml(input: ReviewSnapshotInput): string {
  const enabledEdits = input.edits.filter((e) => e.enabled);
  const codePlans = input.acceptedCodePlans ?? [];
  const pins = extractSnapshotCommentPins(input.edits);
  const createdIso = new Date(input.createdAt ?? Date.now()).toISOString();
  const safeTitle = escapeSnapshotHtml(input.pageTitle || 'Morph Review Snapshot');
  const safeUrl = escapeSnapshotHtml(input.pageUrl || 'about:blank');

  const editCardsHtml = enabledEdits.length
    ? enabledEdits
        .map((ed) => {
          const fileMeta = ed.target.source_file
            ? `${ed.target.source_file}:${ed.target.source_line || 1}`
            : ed.target.fallback_selector || 'DOM element';
          const beforeImg = sanitizeImageDataUrl(input.beforeSnapshots?.[ed.vreId]);
          const rows = ed.styleDeltas
            .map(
              (d) =>
                `<tr><td class="mono prop">${escapeSnapshotHtml(d.property)}</td><td class="mono before">${escapeSnapshotHtml(d.before || '—')}</td><td class="mono after">${escapeSnapshotHtml(d.after || '—')}</td><td class="mono tw">${escapeSnapshotHtml(d.tailwindSuggestion || '—')}</td></tr>`,
            )
            .join('');
          const textDiff = ed.textDelta
            ? `<div class="text-diff"><span class="label">Text</span> <span class="before">${escapeSnapshotHtml(ed.textDelta.before)}</span> &rarr; <span class="after">${escapeSnapshotHtml(ed.textDelta.after)}</span></div>`
            : '';
          const shotHtml = beforeImg
            ? `<figure class="shot"><img src="${beforeImg}" alt="Before snapshot of ${escapeSnapshotHtml(ed.target.component_name)}" /><figcaption>Before snapshot</figcaption></figure>`
            : '';
          return [
            `<article class="card">`,
            `<header class="card-head"><div><h2>&lt;${escapeSnapshotHtml(ed.target.component_name)} /&gt;</h2><div class="meta mono">${escapeSnapshotHtml(fileMeta)}</div></div><span class="badge">${ed.styleDeltas.length} delta${ed.styleDeltas.length === 1 ? '' : 's'}</span></header>`,
            shotHtml,
            textDiff,
            rows
              ? `<table><thead><tr><th>Property</th><th>Before</th><th>After</th><th>Tailwind</th></tr></thead><tbody>${rows}</tbody></table>`
              : '',
            `</article>`,
          ].join('');
        })
        .join('\n')
    : '<p class="empty">No active style edits were captured in this snapshot.</p>';

  const planCardsHtml = codePlans
    .map(
      (p) =>
        `<article class="card"><header class="card-head"><div><h3>${escapeSnapshotHtml(p.title)}</h3><div class="meta">${escapeSnapshotHtml(p.sectionLabel)} · ${escapeSnapshotHtml(p.targetFiles.join(', ') || p.blastRadiusLabel)}</div></div><span class="badge">${escapeSnapshotHtml(p.lawBadge)}</span></header><div class="text-diff"><span class="before">${escapeSnapshotHtml(p.beforeStructure)}</span> &rarr; <span class="after">${escapeSnapshotHtml(p.afterStructure)}</span></div></article>`,
    )
    .join('\n');

  const serializedPinsJson = JSON.stringify(pins).replace(/</g, '\\u003c');

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${safeTitle} · Morph Review Snapshot</title>
  <style>
    :root { color-scheme: dark; --bg: #0f1013; --surface: #181a20; --surface-2: #20232b; --border: rgba(255,255,255,0.10); --ink: #f4f4f5; --muted: #a1a1aa; --cobalt: #2563eb; --emerald: #10b981; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Inter, system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); line-height: 1.5; font-size: 13px; }
    header.page-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; padding: 18px 24px; border-bottom: 1px solid var(--border); background: var(--surface); }
    header.page-head h1 { margin: 0; font-size: 16px; font-weight: 600; }
    .meta { font-size: 12px; color: var(--muted); }
    .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; }
    main { max-width: 1040px; margin: 0 auto; padding: 24px; display: grid; gap: 18px; }
    .summary { display: flex; flex-wrap: wrap; gap: 10px; }
    .pill { background: var(--surface); border: 1px solid var(--border); border-radius: 999px; padding: 4px 10px; font-size: 11px; color: var(--muted); }
    .card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 16px; display: grid; gap: 12px; }
    .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
    .card h2, .card h3 { margin: 0; font-size: 14px; font-weight: 600; }
    .badge { background: rgba(37,99,235,0.16); color: #93c5fd; border-radius: 8px; padding: 2px 8px; font-size: 11px; font-weight: 500; white-space: nowrap; }
    table { width: 100%; border-collapse: collapse; background: var(--surface-2); border-radius: 10px; overflow: hidden; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--border); font-size: 12px; }
    th { color: var(--muted); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; }
    tr:last-child td { border-bottom: 0; }
    .before { color: #fca5a5; }
    .after { color: #6ee7b7; }
    .tw { color: #93c5fd; }
    .shot { margin: 0; }
    .shot img { max-width: 100%; border-radius: 10px; border: 1px solid var(--border); display: block; }
    .shot figcaption { margin-top: 6px; font-size: 11px; color: var(--muted); }
    .btn { background: var(--cobalt); color: #fff; border: 0; border-radius: 8px; padding: 7px 12px; font-size: 12px; font-weight: 500; cursor: pointer; }
    .btn-ghost { background: var(--surface-2); color: var(--ink); border: 1px solid var(--border); }
    .pin-list { display: grid; gap: 8px; }
    .pin-item { background: var(--surface-2); border: 1px solid var(--border); border-radius: 10px; padding: 10px 12px; }
    .pin-meta { font-size: 11px; color: var(--muted); margin-bottom: 2px; }
    .pin-form { display: flex; flex-wrap: wrap; gap: 8px; }
    .pin-form input, .pin-form select { background: var(--surface-2); color: var(--ink); border: 1px solid var(--border); border-radius: 8px; padding: 7px 10px; font-size: 12px; }
    .pin-form input[type="text"] { flex: 1; min-width: 200px; }
    .empty { color: var(--muted); font-size: 12px; margin: 0; }
  </style>
</head>
<body>
  <header class="page-head">
    <div>
      <h1>${safeTitle}</h1>
      <div class="meta">${safeUrl} · Frozen ${escapeSnapshotHtml(createdIso)}</div>
    </div>
    <button type="button" class="btn" id="export-comments-btn">Export Comments JSON</button>
  </header>
  <main>
    <section class="summary" aria-label="Snapshot summary">
      <span class="pill">${enabledEdits.length} live edit${enabledEdits.length === 1 ? '' : 's'}</span>
      <span class="pill">${codePlans.length} code plan${codePlans.length === 1 ? '' : 's'}</span>
      <span class="pill" id="pin-count-pill">${pins.length} pin${pins.length === 1 ? '' : 's'}</span>
    </section>

    <section aria-label="Visual diffs" style="display:grid;gap:14px;">
      ${editCardsHtml}
      ${planCardsHtml}
    </section>

    <section class="card" aria-label="Review comments">
      <header class="card-head">
        <div>
          <h2>Anchored Comments</h2>
          <div class="meta">Offline notes export directly as CommentPin[] JSON for Morph's VS Code extension.</div>
        </div>
      </header>
      <div class="pin-list" id="pin-list"></div>
      <form class="pin-form" id="add-pin-form">
        <select id="pin-category" aria-label="Comment category">
          <option value="Polish">Polish</option>
          <option value="Layout">Layout</option>
          <option value="Bug">Bug</option>
          <option value="Copy">Copy</option>
        </select>
        <input type="text" id="pin-component" placeholder="Component (e.g. HeroSection)" />
        <input type="text" id="pin-text" placeholder="Add review comment..." required />
        <button type="submit" class="btn btn-ghost">Add Pin</button>
      </form>
    </section>
  </main>
  <script id="morph-pins-data" type="application/json">${serializedPinsJson}</script>
  <script>
    (function () {
      var dataEl = document.getElementById('morph-pins-data');
      var pins = [];
      try { pins = JSON.parse(dataEl ? dataEl.textContent || '[]' : '[]'); } catch (e) { pins = []; }
      var listEl = document.getElementById('pin-list');
      var countEl = document.getElementById('pin-count-pill');

      function renderPins() {
        while (listEl.firstChild) listEl.removeChild(listEl.firstChild);
        countEl.textContent = pins.length + ' pin' + (pins.length === 1 ? '' : 's');
        if (pins.length === 0) {
          var empty = document.createElement('p');
          empty.className = 'empty';
          empty.textContent = 'No review comments yet.';
          listEl.appendChild(empty);
          return;
        }
        pins.forEach(function (pin, idx) {
          var row = document.createElement('div');
          row.className = 'pin-item';
          var meta = document.createElement('div');
          meta.className = 'pin-meta mono';
          var num = (pin.comment && pin.comment.pinNumber) ? '#' + pin.comment.pinNumber + ' · ' : '#' + (idx + 1) + ' · ';
          var cat = (pin.comment && pin.comment.category) ? '[' + pin.comment.category + '] ' : '';
          var loc = pin.sourceLocation ? ' · ' + pin.sourceLocation.fileName + ':' + pin.sourceLocation.lineNumber : '';
          meta.textContent = num + cat + '<' + pin.componentName + ' />' + loc;
          var body = document.createElement('div');
          body.textContent = (pin.comment && pin.comment.text) ? pin.comment.text : '';
          row.appendChild(meta);
          row.appendChild(body);
          listEl.appendChild(row);
        });
      }

      document.getElementById('add-pin-form').addEventListener('submit', function (ev) {
        ev.preventDefault();
        var textInput = document.getElementById('pin-text');
        var compInput = document.getElementById('pin-component');
        var catInput = document.getElementById('pin-category');
        var text = (textInput.value || '').trim();
        if (!text) return;
        pins.push({
          vreId: 'snapshot-pin-' + Date.now(),
          componentName: (compInput.value || '').trim() || 'Page',
          sourceLocation: null,
          fallbackSelector: '',
          comment: {
            id: 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
            text: text,
            category: catInput.value || 'Polish',
            pinNumber: pins.length + 1,
            resolved: false,
            createdAt: Date.now()
          }
        });
        textInput.value = '';
        renderPins();
      });

      document.getElementById('export-comments-btn').addEventListener('click', function () {
        var blob = new Blob([JSON.stringify(pins, null, 2)], { type: 'application/json;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = 'morph-review-comments.json';
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
      });

      renderPins();
    })();
  </script>
</body>
</html>`;
}
