export interface PatchJsxResult {
  ok: boolean;
  content?: string;
  strategy?: string;
  line?: number;
  diff?: string;
  error?: string;
}

export function createUnifiedDiff(
  filePath: string,
  before: string,
  after: string,
  contextLines?: number
): string;

export function patchJsxClassName(
  source: string,
  lineNumber: number,
  addClasses?: string[],
  removeClasses?: string[],
  filePath?: string
): PatchJsxResult;
