import * as vscode from 'vscode';
import * as path from 'path';
import type { MorphProtocolRouter } from './protocol';
import { normalizeFilePath } from './protocol';
import type { SelectNodeMessage } from './types';

const COMPONENT_DECL_RE =
  /(?:export\s+(?:default\s+)?)?(?:function|const|class)\s+([A-Z][A-Za-z0-9_]*)\b/;

/**
 * Resolve a Morph sourceLocation fileName against open workspace folders.
 */
export async function resolveWorkspaceFile(fileName: string): Promise<vscode.Uri | null> {
  const norm = normalizeFilePath(fileName);
  if (!norm) return null;

  // Direct absolute path check
  if (path.isAbsolute(norm)) {
    const uri = vscode.Uri.file(norm);
    try {
      await vscode.workspace.fs.stat(uri);
      return uri;
    } catch {
      // Fall through to workspace search
    }
  }

  const base = path.posix.basename(norm);
  const matches = await vscode.workspace.findFiles(
    `**/${base}`,
    '{**/node_modules/**,**/.git/**,**/dist/**}',
    15
  );
  if (matches.length === 0) return null;

  const exactSuffix = matches.find((m) =>
    normalizeFilePath(m.fsPath).endsWith(`/${norm}`) ||
    normalizeFilePath(m.fsPath) === norm
  );
  return exactSuffix ?? matches[0];
}

function findEnclosingComponentName(
  document: vscode.TextDocument,
  cursorLine: number
): string | undefined {
  for (let line = cursorLine; line >= Math.max(0, cursorLine - 120); line--) {
    const text = document.lineAt(line).text;
    const match = COMPONENT_DECL_RE.exec(text);
    if (match?.[1]) {
      return match[1];
    }
  }
  return undefined;
}

/**
 * True two-way sync between Chrome and the IDE:
 * - Chrome -> IDE: SELECT_NODE opens source file + Cobalt gutter highlight.
 * - IDE -> Chrome: debounced cursor movement emits SPOTLIGHT_SOURCE_LOCATION.
 */
export class TwoWaySyncController implements vscode.Disposable {
  private readonly router: MorphProtocolRouter;
  private readonly gutterDecoration: vscode.TextEditorDecorationType;
  private readonly disposables: vscode.Disposable[] = [];
  private cursorTimer: NodeJS.Timeout | null = null;
  private clearHighlightTimer: NodeJS.Timeout | null = null;
  private activeEditor: vscode.TextEditor | null = null;

  constructor(router: MorphProtocolRouter) {
    this.router = router;
    this.gutterDecoration = vscode.window.createTextEditorDecorationType({
      isWholeLine: true,
      backgroundColor: 'rgba(37, 99, 235, 0.12)',
      borderWidth: '0 0 0 3px',
      borderStyle: 'solid',
      borderColor: '#3b82f6',
      overviewRulerColor: '#2563eb',
      overviewRulerLane: vscode.OverviewRulerLane.Left,
    });
  }

  start(): void {
    this.disposables.push(
      vscode.window.onDidChangeTextEditorSelection((ev) => {
        if (!ev.textEditor) return;
        const fsPath = ev.textEditor.document.uri.fsPath;
        if (!/\.(tsx|jsx)$/i.test(fsPath)) return;
        if (this.router.getConnectedTabs().length === 0) return;

        const pos = ev.selections[0]?.active;
        if (!pos) return;

        if (this.cursorTimer) clearTimeout(this.cursorTimer);
        this.cursorTimer = setTimeout(() => {
          this.cursorTimer = null;
          const componentName = findEnclosingComponentName(
            ev.textEditor.document,
            pos.line
          );
          if (!componentName) return;
          const relFile = vscode.workspace.asRelativePath(ev.textEditor.document.uri);
          this.router.sendSpotlight({
            fileName: relFile,
            lineNumber: pos.line + 1,
            columnNumber: pos.character + 1,
            componentName,
          });
        }, 250);
      })
    );
  }

  async handleSelectNode(msg: SelectNodeMessage): Promise<void> {
    if (!msg.sourceLocation?.fileName) return;
    const uri = await resolveWorkspaceFile(msg.sourceLocation.fileName);
    if (!uri) return;

    const doc = await vscode.workspace.openTextDocument(uri);
    const editor = await vscode.window.showTextDocument(doc, {
      preserveFocus: true,
      preview: true,
    });

    const lineIdx = Math.min(
      Math.max(0, (msg.sourceLocation.lineNumber || 1) - 1),
      Math.max(0, doc.lineCount - 1)
    );
    const colIdx = Math.max(0, (msg.sourceLocation.columnNumber || 1) - 1);
    const range = new vscode.Range(lineIdx, colIdx, lineIdx, colIdx);

    editor.revealRange(range, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    editor.setDecorations(this.gutterDecoration, [new vscode.Range(lineIdx, 0, lineIdx, 0)]);

    if (this.activeEditor && this.activeEditor !== editor) {
      try {
        if (vscode.window.visibleTextEditors.includes(this.activeEditor)) {
          this.activeEditor.setDecorations(this.gutterDecoration, []);
        }
      } catch {
        // Editor may already be disposed
      }
    }
    this.activeEditor = editor;

    if (this.clearHighlightTimer) clearTimeout(this.clearHighlightTimer);
    this.clearHighlightTimer = setTimeout(() => {
      this.clearHighlightTimer = null;
      if (this.activeEditor !== editor) return;
      try {
        if (!editor.document.isClosed && vscode.window.visibleTextEditors.includes(editor)) {
          editor.setDecorations(this.gutterDecoration, []);
        }
      } catch {
        // Editor may have been closed or disposed before timer fired
      }
    }, 3500);
  }

  dispose(): void {
    if (this.cursorTimer) {
      clearTimeout(this.cursorTimer);
      this.cursorTimer = null;
    }
    if (this.clearHighlightTimer) {
      clearTimeout(this.clearHighlightTimer);
      this.clearHighlightTimer = null;
    }
    this.gutterDecoration.dispose();
    for (const d of this.disposables) {
      d.dispose();
    }
    this.disposables.length = 0;
  }
}
