import type { EditSession } from '../types/editor';
import { prefixTailwindForPseudoState } from './tailwindMapper';

export interface RenderVisualPrCardOptions {
  edits: EditSession[];
  pageUrl: string;
  previewDataUrl?: string | null;
  contrastPass?: boolean;
  overflowCount?: number;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function drawSplitDiamond(ctx: CanvasRenderingContext2D, cx: number, cy: number, size: number) {
  const half = size / 2;
  // Left facet (Human Cobalt #2563EB)
  ctx.beginPath();
  ctx.moveTo(cx, cy - half);
  ctx.lineTo(cx - half, cy);
  ctx.lineTo(cx, cy + half);
  ctx.closePath();
  ctx.fillStyle = '#2563EB';
  ctx.fill();

  // Right facet (Agent Emerald #10B981)
  ctx.beginPath();
  ctx.moveTo(cx, cy - half);
  ctx.lineTo(cx + half, cy);
  ctx.lineTo(cx, cy + half);
  ctx.closePath();
  ctx.fillStyle = '#10B981';
  ctx.fill();

  // Subtle crisp divider
  ctx.beginPath();
  ctx.moveTo(cx, cy - half);
  ctx.lineTo(cx, cy + half);
  ctx.strokeStyle = '#111318';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let out = text;
  while (out.length > 3 && ctx.measureText(`${out}…`).width > maxWidth) {
    out = out.slice(0, -1);
  }
  return `${out}…`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/**
 * Pure HTML5 <canvas> renderer (2x HiDPI retina) producing a dark matte `#111318`
 * Visual PR Card PNG blob summarizing enabled edits with zero external dependencies.
 */
export async function renderVisualPrCardBlob(
  opts: RenderVisualPrCardOptions
): Promise<Blob | null> {
  if (typeof document === 'undefined') return null;
  const activeEdits = opts.edits.filter((e) => e.enabled);
  const primary = activeEdits[0] ?? null;

  const rows: Array<{
    component: string;
    prop: string;
    before: string;
    after: string;
    tailwind: string;
  }> = [];

  for (const ed of activeEdits) {
    for (const d of ed.styleDeltas) {
      const propLabel =
        d.pseudoState === 'hover'
          ? `hover:${d.property}`
          : d.pseudoState === 'focus'
          ? `focus-visible:${d.property}`
          : d.property;
      rows.push({
        component: ed.target.component_name,
        prop: propLabel,
        before: d.before || 'auto',
        after: d.after,
        tailwind: prefixTailwindForPseudoState(d.tailwindSuggestion, d.pseudoState),
      });
    }
    if (ed.textDelta) {
      rows.push({
        component: ed.target.component_name,
        prop: 'text',
        before: ed.textDelta.before || '""',
        after: ed.textDelta.after,
        tailwind: 'copy-update',
      });
    }
  }

  const maxRows = 8;
  const shownRows = rows.slice(0, maxRows);
  const extraCount = Math.max(0, rows.length - shownRows.length);

  const previewImg = opts.previewDataUrl ? await loadImage(opts.previewDataUrl) : null;

  const W = 760;
  const PAD = 32;
  const headerH = 88;
  const previewH = previewImg ? 186 : 0;
  const tableHeaderH = 30;
  const rowH = 36;
  const rowsSectionH =
    shownRows.length > 0 ? tableHeaderH + shownRows.length * rowH + (extraCount > 0 ? 28 : 0) : 58;
  const footerH = 48;
  const H = PAD + headerH + (previewH ? previewH + 20 : 0) + rowsSectionH + 24 + footerH;

  const scale = 2;
  const canvas = document.createElement('canvas');
  canvas.width = W * scale;
  canvas.height = H * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  ctx.scale(scale, scale);

  // Outer dark matte background
  ctx.fillStyle = '#0B0D12';
  ctx.fillRect(0, 0, W, H);

  // Card surface
  drawRoundedRect(ctx, 12, 12, W - 24, H - 24, 20);
  ctx.fillStyle = '#111318';
  ctx.fill();
  ctx.strokeStyle = '#262B36';
  ctx.lineWidth = 1.25;
  ctx.stroke();

  // Header: Morph Split-Diamond badge + brand label
  const innerX = PAD + 4;
  const innerW = W - (PAD + 4) * 2;
  let y = PAD + 6;

  drawSplitDiamond(ctx, innerX + 10, y + 10, 18);
  ctx.font = '600 12px ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillStyle = '#94A3B8';
  ctx.fillText('MORPH VISUAL PR CARD', innerX + 26, y + 14);

  // Status badge on top-right
  const allPass = (opts.contrastPass ?? true) && (opts.overflowCount ?? 0) === 0;
  const badgeText = allPass
    ? 'WCAG AA Pass'
    : `${opts.overflowCount ?? 0} Overflow · Check AA`;
  ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  const badgeW = ctx.measureText(badgeText).width + 26;
  drawRoundedRect(ctx, innerX + innerW - badgeW, y - 2, badgeW, 24, 12);
  ctx.fillStyle = allPass ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.14)';
  ctx.fill();
  ctx.strokeStyle = allPass ? 'rgba(16, 185, 129, 0.35)' : 'rgba(245, 158, 11, 0.35)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(innerX + innerW - badgeW + 11, y + 10, 3.5, 0, Math.PI * 2);
  ctx.fillStyle = allPass ? '#10B981' : '#F59E0B';
  ctx.fill();
  ctx.fillStyle = allPass ? '#34D399' : '#FBBF24';
  ctx.fillText(badgeText, innerX + innerW - badgeW + 20, y + 14);

  y += 38;

  // Component title + source chip
  const titleText = primary
    ? `<${primary.target.component_name} />`
    : 'UI Visual Updates';
  ctx.font = '700 22px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#F8FAFC';
  const clippedTitle = truncateText(ctx, titleText, innerW - 220);
  ctx.fillText(clippedTitle, innerX, y + 20);

  if (primary) {
    const srcLabel = primary.target.source_file
      ? `${primary.target.source_file.split(/[\\/]/).pop()}${primary.target.source_line ? `:${primary.target.source_line}` : ''}`
      : primary.target.fallback_selector;
    ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
    const srcW = Math.min(240, ctx.measureText(srcLabel).width + 20);
    const chipX = innerX + Math.min(ctx.measureText(clippedTitle).width + 14, innerW - srcW);
    drawRoundedRect(ctx, chipX, y + 1, srcW, 24, 8);
    ctx.fillStyle = '#1B202B';
    ctx.fill();
    ctx.strokeStyle = '#2B3242';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = '#60A5FA';
    ctx.fillText(truncateText(ctx, srcLabel, srcW - 18), chipX + 10, y + 17);
  }

  y += 42;

  // Optional cropped component preview image
  if (previewImg) {
    drawRoundedRect(ctx, innerX, y, innerW, previewH, 12);
    ctx.save();
    ctx.fillStyle = '#0D1016';
    ctx.fill();
    ctx.strokeStyle = '#232836';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.clip();

    const ratio = Math.min(
      (innerW - 24) / Math.max(1, previewImg.width),
      (previewH - 24) / Math.max(1, previewImg.height)
    );
    const dw = previewImg.width * ratio;
    const dh = previewImg.height * ratio;
    ctx.drawImage(previewImg, innerX + (innerW - dw) / 2, y + (previewH - dh) / 2, dw, dh);
    ctx.restore();
    y += previewH + 20;
  }

  // Diff Table Card
  drawRoundedRect(ctx, innerX, y, innerW, rowsSectionH, 12);
  ctx.fillStyle = '#161A22';
  ctx.fill();
  ctx.strokeStyle = '#232836';
  ctx.lineWidth = 1;
  ctx.stroke();

  if (shownRows.length === 0) {
    ctx.font = '500 13px ui-sans-serif, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = '#94A3B8';
    ctx.fillText('No style or copy deltas enabled yet.', innerX + 16, y + 34);
    y += rowsSectionH;
  } else {
    ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillStyle = '#64748B';
    ctx.fillText('PROPERTY', innerX + 16, y + 20);
    ctx.fillText('BEFORE → AFTER', innerX + 190, y + 20);
    ctx.fillText('TAILWIND', innerX + innerW - 190, y + 20);

    y += tableHeaderH;

    shownRows.forEach((row, i) => {
      if (i > 0) {
        ctx.beginPath();
        ctx.moveTo(innerX + 12, y);
        ctx.lineTo(innerX + innerW - 12, y);
        ctx.strokeStyle = '#202633';
        ctx.lineWidth = 1;
        ctx.stroke();
      }

      const midY = y + 22;
      ctx.font = '500 12px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#CBD5E1';
      ctx.fillText(truncateText(ctx, row.prop, 165), innerX + 16, midY);

      // Before chip (muted rose)
      const beforeTxt = truncateText(ctx, row.before, 110);
      ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      const bw = ctx.measureText(beforeTxt).width + 12;
      drawRoundedRect(ctx, innerX + 190, y + 8, bw, 20, 5);
      ctx.fillStyle = 'rgba(244, 63, 94, 0.14)';
      ctx.fill();
      ctx.fillStyle = '#FDA4AF';
      ctx.fillText(beforeTxt, innerX + 196, midY);

      // Arrow
      ctx.fillStyle = '#64748B';
      ctx.fillText('→', innerX + 190 + bw + 6, midY);

      // After chip (emerald)
      const afterX = innerX + 190 + bw + 22;
      const maxAfterW = Math.max(48, innerW - 190 - 20 - (bw + 22) - 180);
      const afterTxt = truncateText(ctx, row.after, maxAfterW);
      const aw = ctx.measureText(afterTxt).width + 12;
      drawRoundedRect(ctx, afterX, y + 8, aw, 20, 5);
      ctx.fillStyle = 'rgba(16, 185, 129, 0.14)';
      ctx.fill();
      ctx.fillStyle = '#6EE7B7';
      ctx.fillText(afterTxt, afterX + 6, midY);

      // Tailwind suggestion chip (Human Cobalt tint)
      const twTxt = truncateText(ctx, row.tailwind || '—', 166);
      const twW = ctx.measureText(twTxt).width + 14;
      const twX = innerX + innerW - 14 - twW;
      drawRoundedRect(ctx, twX, y + 8, twW, 20, 10);
      ctx.fillStyle = 'rgba(37, 99, 235, 0.18)';
      ctx.fill();
      ctx.fillStyle = '#93C5FD';
      ctx.fillText(twTxt, twX + 7, midY);

      y += rowH;
    });

    if (extraCount > 0) {
      ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#64748B';
      ctx.fillText(`+ ${extraCount} more delta(s) included in exported PR summary`, innerX + 16, y + 18);
      y += 28;
    }
  }

  // Footer
  y += 24;
  ctx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillStyle = '#64748B';
  const host = (() => {
    try {
      return new URL(opts.pageUrl).host + new URL(opts.pageUrl).pathname;
    } catch {
      return opts.pageUrl;
    }
  })();
  ctx.fillText(truncateText(ctx, host, innerW - 190), innerX, y + 18);
  const summaryRight = `${activeEdits.length} component${activeEdits.length === 1 ? '' : 's'} · ${rows.length} delta${rows.length === 1 ? '' : 's'}`;
  const rw = ctx.measureText(summaryRight).width;
  ctx.fillStyle = '#94A3B8';
  ctx.fillText(summaryRight, innerX + innerW - rw, y + 18);

  return new Promise<Blob | null>((resolve) => {
    canvas.toBlob((blob) => resolve(blob), 'image/png');
  });
}

/**
 * Copies a PNG Blob to the system clipboard using ClipboardItem, falling back
 * automatically to a `.png` file download if clipboard image write is blocked.
 */
export async function copyPrCardToClipboard(
  blob: Blob | null,
  filename = `morph-pr-card-${Date.now()}.png`
): Promise<'copied' | 'downloaded' | 'failed'> {
  if (!blob) return 'failed';

  if (
    typeof navigator !== 'undefined' &&
    navigator.clipboard?.write &&
    typeof ClipboardItem !== 'undefined'
  ) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      return 'copied';
    } catch {
      // Fall through to PNG download fallback
    }
  }

  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'downloaded';
  } catch {
    return 'failed';
  }
}
