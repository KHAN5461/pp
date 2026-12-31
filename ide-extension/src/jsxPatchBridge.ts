import * as path from 'path';
import { pathToFileURL } from 'url';
import type { PendingEdit } from './types';
import { normalizeFilePath } from './protocol';

export interface PatchJsxResult {
  ok: boolean;
  content?: string;
  strategy?: string;
  line?: number;
  diff?: string;
  error?: string;
}

interface JsxPatchModule {
  patchJsxClassName: (
    source: string,
    lineNumber: number,
    addClasses?: string[],
    removeClasses?: string[],
    filePath?: string
  ) => PatchJsxResult;
  createUnifiedDiff: (
    filePath: string,
    before: string,
    after: string,
    contextLines?: number
  ) => string;
}

let cachedModule: JsxPatchModule | null = null;

async function loadJsxPatchModule(): Promise<JsxPatchModule> {
  if (cachedModule) return cachedModule;

  const candidates = [
    path.resolve(__dirname, './vendor/jsx-patch.mjs'),
    path.resolve(__dirname, '../dist/vendor/jsx-patch.mjs'),
    path.resolve(__dirname, '../../mcp-server/jsx-patch.mjs'),
    path.resolve(__dirname, '../mcp-server/jsx-patch.mjs'),
    path.resolve(process.cwd(), 'mcp-server/jsx-patch.mjs'),
  ];

  let lastError: unknown = null;

  for (const candidate of candidates) {
    const fileUrl = pathToFileURL(candidate).href;
    // Try native import() first (works in Vitest and Node 22+ ESM/CJS)
    for (const loader of [
      () => import(/* @vite-ignore */ fileUrl) as Promise<JsxPatchModule>,
      () =>
        (new Function('u', 'return import(u)') as (url: string) => Promise<JsxPatchModule>)(
          fileUrl
        ),
    ]) {
      try {
        const mod = await loader();
        if (typeof mod.patchJsxClassName === 'function') {
          cachedModule = mod;
          return mod;
        }
      } catch (err) {
        lastError = err;
      }
    }
  }

  throw new Error(
    `Unable to load mcp-server/jsx-patch.mjs (${lastError instanceof Error ? lastError.message : String(lastError)})`
  );
}

/**
 * Check if a workspace file path matches a Morph sourceLocation fileName suffix.
 */
export function matchesSourceFileSuffix(workspacePath: string, sourceFile: string): boolean {
  const wsNorm = normalizeFilePath(workspacePath);
  const srcNorm = normalizeFilePath(sourceFile);
  if (!wsNorm || !srcNorm) return false;
  if (wsNorm === srcNorm) return true;
  if (wsNorm.endsWith(`/${srcNorm}`) || srcNorm.endsWith(`/${wsNorm}`)) return true;
  const wsBase = path.posix.basename(wsNorm);
  const srcBase = path.posix.basename(srcNorm);
  return wsBase === srcBase && srcNorm.split('/').length === 1;
}

export interface LineEditGroup {
  lineNumber: number;
  label: string;
  edits: PendingEdit[];
}

/**
 * Format the CodeLens summary label for a group of pending edits on a line.
 */
export function formatCodeLensLabel(count: number): string {
  return `Morph: ${count} visual edit(s)`;
}

/**
 * Filter pending edits matching a document path and group them by 1-indexed line number.
 */
export function groupEditsForFileByLine(
  filePath: string,
  edits: PendingEdit[]
): LineEditGroup[] {
  const matching = edits.filter((e) => matchesSourceFileSuffix(filePath, e.sourceFile));
  const byLine = new Map<number, PendingEdit[]>();

  for (const edit of matching) {
    const line = Math.max(1, edit.lineNumber || 1);
    const list = byLine.get(line) ?? [];
    list.push(edit);
    byLine.set(line, list);
  }

  return Array.from(byLine.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([lineNumber, lineEdits]) => ({
      lineNumber,
      label: formatCodeLensLabel(lineEdits.length),
      edits: lineEdits,
    }));
}

/**
 * Apply one or more pending edits to source text using mcp-server/jsx-patch.mjs.
 * Reads result.ok and result.content (NOT result.changed / result.source).
 */
export async function applyPendingEditsToSource(
  source: string,
  edits: PendingEdit[],
  filePath: string
): Promise<{
  ok: boolean;
  content: string;
  diff: string;
  appliedCount: number;
  appliedEditIds: string[];
  unappliedEditIds: string[];
  errors: string[];
}> {
  const mod = await loadJsxPatchModule();
  let current = source;
  let appliedCount = 0;
  const appliedEditIds: string[] = [];
  const unappliedEditIds: string[] = [];
  const errors: string[] = [];

  for (const edit of edits) {
    const addClasses = Array.isArray(edit.addClasses) ? edit.addClasses : [];
    const removeClasses = Array.isArray(edit.removeClasses) ? edit.removeClasses : [];
    if (addClasses.length === 0 && removeClasses.length === 0) {
      unappliedEditIds.push(edit.id);
      continue;
    }

    const result = mod.patchJsxClassName(
      current,
      Math.max(1, edit.lineNumber || 1),
      addClasses,
      removeClasses,
      filePath
    );

    if (result.ok && typeof result.content === 'string') {
      if (result.content !== current) {
        current = result.content;
        appliedCount += 1;
        appliedEditIds.push(edit.id);
      } else {
        unappliedEditIds.push(edit.id);
      }
    } else {
      unappliedEditIds.push(edit.id);
      if (result.error) {
        errors.push(result.error);
      }
    }
  }

  const diff = mod.createUnifiedDiff(filePath, source, current);
  return {
    ok: appliedCount > 0 || errors.length === 0,
    content: current,
    diff,
    appliedCount,
    appliedEditIds,
    unappliedEditIds,
    errors,
  };
}
