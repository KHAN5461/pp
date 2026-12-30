import type { FiberNodeInfo } from '../types/editor';

const SKIP_TAGS = new Set(['script', 'style', 'noscript', 'template', 'svg', 'path']);

function normalizeText(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

function getKeyClasses(el: Element): string {
  const cls = typeof el.getAttribute === 'function' ? el.getAttribute('class') ?? '' : '';
  const tokens = cls
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t && !t.startsWith('vre-') && !t.startsWith('morph-'));
  return tokens.slice(0, 5).join(' ');
}

function serializeInline(node: Node): string {
  if (node.nodeType === 3) {
    return (node.textContent ?? '').replace(/\s+/g, ' ');
  }
  if (node.nodeType !== 1) return '';
  const el = node as Element;
  const tag = el.tagName.toLowerCase();
  if (SKIP_TAGS.has(tag)) return '';
  if (tag === 'br') return '\n';
  if (tag === 'img') {
    const alt = normalizeText(el.getAttribute('alt') ?? '');
    const src = (el.getAttribute('src') ?? '').trim();
    return src ? `![${alt || 'image'}](${src})` : alt ? `[Image: ${alt}]` : '';
  }
  const inner = normalizeText(Array.from(el.childNodes).map(serializeInline).join(''));
  if (tag === 'a') {
    const href = (el.getAttribute('href') ?? '').trim();
    return href && inner ? `[${inner}](${href})` : inner;
  }
  if (tag === 'button') {
    return inner ? `[Button: ${inner}]` : '';
  }
  if (tag === 'strong' || tag === 'b') {
    return inner ? `**${inner}**` : '';
  }
  if (tag === 'em' || tag === 'i') {
    return inner ? `*${inner}*` : '';
  }
  if (tag === 'code') {
    return inner ? `\`${inner}\`` : '';
  }
  return Array.from(el.childNodes).map(serializeInline).join('');
}

function serializeBlock(el: Element, out: string[], depth = 0): void {
  const tag = el.tagName.toLowerCase();
  if (SKIP_TAGS.has(tag)) return;
  if (el.getAttribute('aria-hidden') === 'true') return;

  if (/^h[1-6]$/.test(tag)) {
    const level = Math.min(6, Math.max(1, Number(tag[1]) || 2));
    const text = normalizeText(Array.from(el.childNodes).map(serializeInline).join(''));
    if (text) out.push(`${'#'.repeat(level)} ${text}`);
    return;
  }

  if (tag === 'pre') {
    const code = (el.textContent ?? '').trim();
    if (code) out.push(`\`\`\`\n${code}\n\`\`\``);
    return;
  }

  if (tag === 'img') {
    const alt = normalizeText(el.getAttribute('alt') ?? '');
    const src = (el.getAttribute('src') ?? '').trim();
    if (src) out.push(`![${alt || 'image'}](${src})`);
    else if (alt) out.push(`![${alt}]()`);
    return;
  }

  if (tag === 'button') {
    const text = normalizeText(Array.from(el.childNodes).map(serializeInline).join(''));
    const label = text || normalizeText(el.getAttribute('aria-label') ?? '');
    if (label) out.push(`- [Button] ${label}`);
    return;
  }

  if (tag === 'a') {
    const text = normalizeText(el.textContent ?? '');
    const href = (el.getAttribute('href') ?? '').trim();
    if (text) out.push(href ? `[${text}](${href})` : text);
    return;
  }

  if (tag === 'ul' || tag === 'ol') {
    const items = Array.from(el.children).filter((c) => c.tagName.toLowerCase() === 'li');
    items.forEach((li, idx) => {
      const marker = tag === 'ol' ? `${idx + 1}.` : '-';
      const text = normalizeText(Array.from(li.childNodes).map(serializeInline).join(''));
      if (text) out.push(`${'  '.repeat(depth)}${marker} ${text}`);
    });
    return;
  }

  if (tag === 'p' || tag === 'blockquote') {
    const text = normalizeText(Array.from(el.childNodes).map(serializeInline).join(''));
    if (text) out.push(tag === 'blockquote' ? `> ${text}` : text);
    return;
  }

  const children = Array.from(el.children);
  if (children.length === 0) {
    const text = normalizeText(el.textContent ?? '');
    if (text) out.push(text);
    return;
  }

  for (const child of children) {
    serializeBlock(child, out, depth);
  }
}

/**
 * Converts a live DOM element's semantic structure (headings, text, links,
 * buttons, lists, image alts, key classes) into clean LLM-ready Markdown.
 */
export function elementToCleanMarkdown(
  el: Element,
  meta?: { componentName?: string; sourceLabel?: string }
): string {
  const blocks: string[] = [];
  serializeBlock(el, blocks, 0);

  const keyClasses = getKeyClasses(el);
  const tag = el.tagName.toLowerCase();
  const headerLines: string[] = [];

  if (meta?.componentName) {
    headerLines.push(`<!-- <${meta.componentName} /> (${tag})${meta.sourceLabel ? ` · ${meta.sourceLabel}` : ''} -->`);
  }
  if (keyClasses) {
    headerLines.push(`<!-- classes: ${keyClasses} -->`);
  }

  const body = blocks.filter(Boolean).join('\n\n');
  if (headerLines.length === 0) return body;
  return body ? `${headerLines.join('\n')}\n\n${body}` : headerLines.join('\n');
}

/**
 * Fallback Markdown generator when the DOM element is unavailable (e.g. detached).
 */
export function buildFallbackNodeMarkdown(node: FiberNodeInfo): string {
  const lines: string[] = [`### <${node.componentName} />`];
  if (node.sourceLocation?.fileName) {
    lines.push(
      `- Source: \`${node.sourceLocation.fileName}:${node.sourceLocation.lineNumber}\``
    );
  }
  if (node.fallbackSelector) {
    lines.push(`- Selector: \`${node.fallbackSelector}\``);
  }
  if (node.textContent?.trim()) lines.push('', normalizeText(node.textContent));
  return lines.join('\n');
}
