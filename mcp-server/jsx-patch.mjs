/**
 * Zero-dependency AST-safe Tailwind className patcher for Morph MCP Server.
 * Supports:
 *   - Static double/single-quoted attributes: className="a b" / className='a b'
 *   - Utility wrapper calls (single or multi-line): className={cn(...)} / clsx(...) / twMerge(...)
 *   - Template literals: className={`a ${cond ? 'b' : 'c'}`}
 * Preserves indentation, quotes, and surrounding JSX formatting, and returns a unified diff preview.
 */

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function splitClasses(str) {
  return str
    .split(/\s+/)
    .map((c) => c.trim())
    .filter(Boolean);
}

function updateClassList(existingClasses, addClasses, removeClasses) {
  const removeSet = new Set(removeClasses.map((c) => c.trim()).filter(Boolean));
  const next = [];
  const seen = new Set();

  for (const cls of existingClasses) {
    if (removeSet.has(cls) || seen.has(cls)) continue;
    seen.add(cls);
    next.push(cls);
  }
  for (const cls of addClasses) {
    const clean = cls.trim();
    if (!clean || seen.has(clean)) continue;
    seen.add(clean);
    next.push(clean);
  }
  return next;
}

/**
 * Find the matching closing delimiter index starting from an opening brace/paren.
 * Skips string literals, template literals, and JS comments safely.
 */
function findMatchingDelimiter(source, openIdx, openChar, closeChar) {
  let depth = 0;
  let i = openIdx;
  while (i < source.length) {
    const ch = source[i];
    const next = source[i + 1];

    // Line comment
    if (ch === '/' && next === '/') {
      i += 2;
      while (i < source.length && source[i] !== '\n') i++;
      continue;
    }
    // Block comment
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < source.length && !(source[i] === '*' && source[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    // Single or double quoted string
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      while (i < source.length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    // Template literal
    if (ch === '`') {
      i++;
      while (i < source.length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === '$' && source[i + 1] === '{') {
          const endExpr = findMatchingDelimiter(source, i + 1, '{', '}');
          if (endExpr === -1) return -1;
          i = endExpr + 1;
          continue;
        }
        if (source[i] === '`') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === openChar) depth++;
    else if (ch === closeChar) {
      depth--;
      if (depth === 0) return i;
    }
    i++;
  }
  return -1;
}

/**
 * Find the first string literal argument inside a cn(...) / clsx(...) / twMerge(...) call,
 * removing `removeClasses` from ALL top-level string literals and adding `addClasses` to the first
 * static string literal (or appending a new argument preserving multi-line indentation).
 */
function patchWrapperCall(inner, addClasses, removeClasses) {
  const removeSet = new Set(removeClasses.map((c) => c.trim()).filter(Boolean));
  const pendingAdd = [];
  const existingGlobal = new Set();

  // First pass: collect top-level string literal ranges (depth 0 inside call parens)
  const literals = [];
  let i = 0;
  let parenDepth = 0;
  let braceDepth = 0;
  let bracketDepth = 0;

  while (i < inner.length) {
    const ch = inner[i];
    const next = inner[i + 1];

    if (ch === '/' && next === '/') {
      i += 2;
      while (i < inner.length && inner[i] !== '\n') i++;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < inner.length && !(inner[i] === '*' && inner[i + 1] === '/')) i++;
      i += 2;
      continue;
    }
    if ((ch === '"' || ch === "'") && parenDepth === 0 && braceDepth === 0 && bracketDepth === 0) {
      const quote = ch;
      const start = i;
      i++;
      while (i < inner.length) {
        if (inner[i] === '\\') {
          i += 2;
          continue;
        }
        if (inner[i] === quote) {
          literals.push({ start, end: i + 1, quote, content: inner.slice(start + 1, i) });
          i++;
          break;
        }
        i++;
      }
      continue;
    }
    if (ch === '`') {
      i++;
      while (i < inner.length) {
        if (inner[i] === '\\') {
          i += 2;
          continue;
        }
        if (inner[i] === '`') {
          i++;
          break;
        }
        i++;
      }
      continue;
    }

    if (ch === '(') parenDepth++;
    else if (ch === ')') parenDepth = Math.max(0, parenDepth - 1);
    else if (ch === '{') braceDepth++;
    else if (ch === '}') braceDepth = Math.max(0, braceDepth - 1);
    else if (ch === '[') bracketDepth++;
    else if (ch === ']') bracketDepth = Math.max(0, bracketDepth - 1);
    i++;
  }

  for (const lit of literals) {
    for (const cls of splitClasses(lit.content)) {
      if (!removeSet.has(cls)) existingGlobal.add(cls);
    }
  }
  for (const cls of addClasses) {
    const clean = cls.trim();
    if (clean && !existingGlobal.has(clean)) {
      pendingAdd.push(clean);
      existingGlobal.add(clean);
    }
  }

  if (literals.length > 0) {
    // Rewrite from end to start so offsets stay valid
    let out = inner;
    for (let idx = literals.length - 1; idx >= 0; idx--) {
      const lit = literals[idx];
      const filtered = splitClasses(lit.content).filter((c) => !removeSet.has(c));
      const nextClasses = idx === 0 ? updateClassList(filtered, pendingAdd, []) : filtered;
      const replacement = `${lit.quote}${nextClasses.join(' ')}${lit.quote}`;
      out = out.slice(0, lit.start) + replacement + out.slice(lit.end);
    }
    return { updated: out, strategy: 'wrapper-literal' };
  }

  // No top-level static string literal: append new string argument cleanly
  if (pendingAdd.length === 0) return { updated: inner, strategy: 'wrapper-noop' };
  const isMultiline = inner.includes('\n');
  const trimmedEnd = inner.replace(/\s+$/, '');
  const trailing = inner.slice(trimmedEnd.length);
  const needsComma = trimmedEnd.trim().length > 0 && !trimmedEnd.endsWith(',');

  if (isMultiline) {
    const indentMatch = inner.match(/\n([ \t]+)\S/);
    const indent = indentMatch ? indentMatch[1] : '  ';
    const nextInner = `${trimmedEnd}${needsComma ? ',' : ''}\n${indent}'${pendingAdd.join(' ')}'${trailing}`;
    return { updated: nextInner, strategy: 'wrapper-append-multiline' };
  }
  const sep = trimmedEnd.trim().length > 0 ? (needsComma ? ', ' : ' ') : '';
  return { updated: `${trimmedEnd}${sep}'${pendingAdd.join(' ')}'${trailing}`, strategy: 'wrapper-append' };
}

/**
 * Patch the static leading/trailing segments of a template literal className={`... ${expr} ...`}.
 */
function patchTemplateLiteral(rawTemplate, addClasses, removeClasses) {
  const inner = rawTemplate.slice(1, -1);
  // Find first `${` if any
  const firstExprIdx = inner.indexOf('${');
  if (firstExprIdx === -1) {
    const updated = updateClassList(splitClasses(inner), addClasses, removeClasses).join(' ');
    return `\`${updated}\``;
  }

  // Extract static chunks outside ${...}
  const parts = [];
  let cursor = 0;
  while (cursor < inner.length) {
    const exprStart = inner.indexOf('${', cursor);
    if (exprStart === -1) {
      parts.push({ isExpr: false, text: inner.slice(cursor) });
      break;
    }
    parts.push({ isExpr: false, text: inner.slice(cursor, exprStart) });
    const exprEnd = findMatchingDelimiter(inner, exprStart + 1, '{', '}');
    if (exprEnd === -1) {
      parts.push({ isExpr: true, text: inner.slice(exprStart) });
      break;
    }
    parts.push({ isExpr: true, text: inner.slice(exprStart, exprEnd + 1) });
    cursor = exprEnd + 1;
  }

  const removeSet = new Set(removeClasses.map((c) => c.trim()).filter(Boolean));
  const seen = new Set();
  for (const part of parts) {
    if (part.isExpr) continue;
    for (const c of splitClasses(part.text)) {
      if (!removeSet.has(c)) seen.add(c);
    }
  }
  const toAdd = addClasses.map((c) => c.trim()).filter((c) => c && !seen.has(c));

  let added = false;
  const rebuilt = parts.map((part) => {
    if (part.isExpr) return part.text;
    const filtered = splitClasses(part.text).filter((c) => !removeSet.has(c));
    const hadLeadingSpace = /^\s/.test(part.text);
    const hadTrailingSpace = /\s$/.test(part.text);
    let nextClasses = filtered;
    if (!added) {
      nextClasses = [...filtered, ...toAdd];
      added = true;
    }
    const core = nextClasses.join(' ');
    if (!core) return hadLeadingSpace || hadTrailingSpace ? ' ' : '';
    return `${hadLeadingSpace ? ' ' : ''}${core}${hadTrailingSpace ? ' ' : ''}`;
  });

  // Normalize double spaces directly adjacent to ${} without collapsing indentation
  const joined = rebuilt.join('').replace(/ {2,}/g, ' ').trim();
  return `\`${joined}\``;
}

/**
 * Generates a compact unified diff preview between two file contents.
 */
export function createUnifiedDiff(filePath, before, after, contextLines = 2) {
  if (before === after) return '';
  const a = before.split('\n');
  const b = after.split('\n');
  const maxLen = Math.max(a.length, b.length);

  let firstDiff = -1;
  let lastDiff = -1;
  for (let i = 0; i < maxLen; i++) {
    if (a[i] !== b[i]) {
      if (firstDiff === -1) firstDiff = i;
      lastDiff = i;
    }
  }
  if (firstDiff === -1) return '';

  const start = Math.max(0, firstDiff - contextLines);
  const endA = Math.min(a.length, lastDiff + 1 + contextLines);
  const endB = Math.min(b.length, lastDiff + 1 + contextLines);

  const lines = [
    `--- a/${filePath}`,
    `+++ b/${filePath}`,
    `@@ -${start + 1},${endA - start} +${start + 1},${endB - start} @@`,
  ];

  // Emit prefix context
  for (let i = start; i < firstDiff; i++) {
    lines.push(` ${a[i]}`);
  }
  // Emit removed lines
  const diffEndA = Math.min(a.length, lastDiff + 1);
  for (let i = firstDiff; i < diffEndA; i++) {
    lines.push(`-${a[i]}`);
  }
  // Emit added lines
  const diffEndB = Math.min(b.length, lastDiff + 1);
  for (let i = firstDiff; i < diffEndB; i++) {
    lines.push(`+${b[i]}`);
  }
  // Emit suffix context
  for (let i = lastDiff + 1; i < endA; i++) {
    lines.push(` ${a[i]}`);
  }

  return lines.join('\n');
}

/**
 * Patches the nearest JSX `className` attribute starting at or near `lineNumber` (1-indexed).
 * Handles static strings, `cn(...)`/`clsx(...)`/`twMerge(...)` (single or multi-line), and template literals.
 * If no `className` attribute exists on the target JSX opening tag, safely injects `className="..."`.
 */
export function patchJsxClassName(source, lineNumber, addClasses = [], removeClasses = [], filePath = 'component.tsx') {
  const cleanAdd = (Array.isArray(addClasses) ? addClasses : []).map((c) => String(c).trim()).filter(Boolean);
  const cleanRemove = (Array.isArray(removeClasses) ? removeClasses : []).map((c) => String(c).trim()).filter(Boolean);

  if (cleanAdd.length === 0 && cleanRemove.length === 0) {
    return { ok: true, content: source, strategy: 'noop', line: lineNumber, diff: '' };
  }

  const lines = source.split('\n');
  const startLineIdx = Math.max(0, Math.min(lines.length - 1, (Number(lineNumber) || 1) - 1));
  const searchEndIdx = Math.min(lines.length, startLineIdx + 20);

  // Convert line index to character offset
  let startOffset = 0;
  for (let i = 0; i < startLineIdx; i++) startOffset += lines[i].length + 1;
  let endOffset = startOffset;
  for (let i = startLineIdx; i < searchEndIdx; i++) endOffset += lines[i].length + 1;

  const windowSlice = source.slice(startOffset, endOffset);
  const classAttrMatch = /\bclassName\s*=\s*/.exec(windowSlice);

  if (classAttrMatch) {
    const valueStart = startOffset + classAttrMatch.index + classAttrMatch[0].length;
    const firstChar = source[valueStart];

    // Case 1: className="..." or className='...'
    if (firstChar === '"' || firstChar === "'") {
      const quote = firstChar;
      let i = valueStart + 1;
      while (i < source.length) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (source[i] === quote) break;
        i++;
      }
      if (i >= source.length) {
        return { ok: false, error: 'Unterminated className string literal' };
      }
      const existing = source.slice(valueStart + 1, i);
      const nextClasses = updateClassList(splitClasses(existing), cleanAdd, cleanRemove);
      const updated = `${source.slice(0, valueStart)}${quote}${nextClasses.join(' ')}${quote}${source.slice(i + 1)}`;
      return {
        ok: true,
        content: updated,
        strategy: 'static-string',
        line: startLineIdx + 1,
        diff: createUnifiedDiff(filePath, source, updated),
      };
    }

    // Case 2: className={ ... }
    if (firstChar === '{') {
      const braceClose = findMatchingDelimiter(source, valueStart, '{', '}');
      if (braceClose === -1) {
        return { ok: false, error: 'Unterminated className JSX expression' };
      }
      const expr = source.slice(valueStart + 1, braceClose);
      const trimmedExpr = expr.trim();

      // Case 2a: className={`...`}
      if (trimmedExpr.startsWith('`') && trimmedExpr.endsWith('`')) {
        const leadingWs = expr.match(/^\s*/)?.[0] ?? '';
        const trailingWs = expr.match(/\s*$/)?.[0] ?? '';
        const patchedTpl = patchTemplateLiteral(trimmedExpr, cleanAdd, cleanRemove);
        const updated = `${source.slice(0, valueStart + 1)}${leadingWs}${patchedTpl}${trailingWs}${source.slice(braceClose)}`;
        return {
          ok: true,
          content: updated,
          strategy: 'template-literal',
          line: startLineIdx + 1,
          diff: createUnifiedDiff(filePath, source, updated),
        };
      }

      // Case 2b: className={cn(...)} / clsx(...) / twMerge(...) / cva(...) / cx(...)
      const wrapperMatch = /^(\s*)(cn|clsx|twMerge|cx|classNames)\s*\(/.exec(expr);
      if (wrapperMatch) {
        const openParenOffset = expr.indexOf('(', wrapperMatch[0].length - 1);
        const closeParenOffset = findMatchingDelimiter(expr, openParenOffset, '(', ')');
        if (closeParenOffset === -1) {
          return { ok: false, error: `Unterminated ${wrapperMatch[2]}(...) call` };
        }
        const callInner = expr.slice(openParenOffset + 1, closeParenOffset);
        const { updated: nextInner, strategy } = patchWrapperCall(callInner, cleanAdd, cleanRemove);
        const nextExpr = expr.slice(0, openParenOffset + 1) + nextInner + expr.slice(closeParenOffset);
        const updated = source.slice(0, valueStart + 1) + nextExpr + source.slice(braceClose);
        return {
          ok: true,
          content: updated,
          strategy,
          line: startLineIdx + 1,
          diff: createUnifiedDiff(filePath, source, updated),
        };
      }

      // Case 2c: className={"..."} or className={'...'}
      if (
        (trimmedExpr.startsWith('"') && trimmedExpr.endsWith('"')) ||
        (trimmedExpr.startsWith("'") && trimmedExpr.endsWith("'"))
      ) {
        const quote = trimmedExpr[0];
        const existing = trimmedExpr.slice(1, -1);
        const nextClasses = updateClassList(splitClasses(existing), cleanAdd, cleanRemove);
        const updated = `${source.slice(0, valueStart)}${quote}${nextClasses.join(' ')}${quote}${source.slice(braceClose + 1)}`;
        return {
          ok: true,
          content: updated,
          strategy: 'static-expr-string',
          line: startLineIdx + 1,
          diff: createUnifiedDiff(filePath, source, updated),
        };
      }

      return {
        ok: false,
        error: 'Unsupported dynamic className expression; wrap with cn(...) or apply manually.',
      };
    }
  }

  // Case 3: No className attribute found -> inject onto the first JSX opening tag near lineNumber
  const tagRegex = /<([A-Za-z][A-Za-z0-9._-]*)\b/;
  const tagMatch = tagRegex.exec(windowSlice);
  if (!tagMatch) {
    return { ok: false, error: `No JSX opening tag or className found near line ${lineNumber}` };
  }
  const insertAt = startOffset + tagMatch.index + tagMatch[0].length;
  const updated = `${source.slice(0, insertAt)} className="${cleanAdd.join(' ')}"${source.slice(insertAt)}`;
  return {
    ok: true,
    content: updated,
    strategy: 'injected',
    line: startLineIdx + 1,
    diff: createUnifiedDiff(filePath, source, updated),
  };
}
