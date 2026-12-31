import * as vscode from 'vscode';
import * as path from 'path';
import type { MorphProtocolRouter } from './protocol';
import type { PendingEdit } from './types';
import { applyPendingEditsToSource, groupEditsForFileByLine } from './jsxPatchBridge';

export const MORPH_PREVIEW_SCHEME = 'morph-preview';
const MAX_PREVIEW_CACHE_ENTRIES = 50;

/**
 * Virtual document provider backing morph-preview: URIs for vscode.diff.
 */
export class MorphPreviewContentProvider implements vscode.TextDocumentContentProvider {
  private readonly onDidChangeEmitter = new vscode.EventEmitter<vscode.Uri>();
  readonly onDidChange = this.onDidChangeEmitter.event;
  private readonly contents = new Map<string, string>();

  setContent(uri: vscode.Uri, content: string): void {
    const key = uri.toString();
    if (this.contents.has(key)) {
      this.contents.delete(key);
    }
    this.contents.set(key, content);
    while (this.contents.size > MAX_PREVIEW_CACHE_ENTRIES) {
      const oldestKey = this.contents.keys().next().value;
      if (oldestKey === undefined) break;
      this.contents.delete(oldestKey);
    }
    this.onDidChangeEmitter.fire(uri);
  }

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.contents.get(uri.toString()) ?? '';
  }

  dispose(): void {
    this.contents.clear();
    this.onDidChangeEmitter.dispose();
  }
}

/**
 * Inline CodeLens provider for *.tsx, *.jsx, *.ts, *.js files with pending Morph edits.
 */
export class MorphCodeLensProvider implements vscode.CodeLensProvider, vscode.Disposable {
  private readonly onDidChangeEmitter = new vscode.EventEmitter<void>();
  readonly onDidChangeCodeLenses = this.onDidChangeEmitter.event;
  private readonly router: MorphProtocolRouter;
  private readonly previewProvider: MorphPreviewContentProvider;

  constructor(
    router: MorphProtocolRouter,
    previewProvider: MorphPreviewContentProvider
  ) {
    this.router = router;
    this.previewProvider = previewProvider;
  }

  refresh(): void {
    this.onDidChangeEmitter.fire();
  }

  provideCodeLenses(document: vscode.TextDocument): vscode.CodeLens[] {
    const edits = this.router.getPendingEdits();
    if (edits.length === 0) return [];

    const groups = groupEditsForFileByLine(document.uri.fsPath, edits);
    const lenses: vscode.CodeLens[] = [];

    for (const group of groups) {
      const lineIdx = Math.min(
        Math.max(0, group.lineNumber - 1),
        Math.max(0, document.lineCount - 1)
      );
      const range = new vscode.Range(lineIdx, 0, lineIdx, 0);

      lenses.push(
        new vscode.CodeLens(range, {
          title: group.label,
          command: 'morph.previewDiff',
          arguments: [document.uri, group.edits],
        }),
        new vscode.CodeLens(range, {
          title: 'Preview Diff',
          command: 'morph.previewDiff',
          arguments: [document.uri, group.edits],
        }),
        new vscode.CodeLens(range, {
          title: 'Apply',
          command: 'morph.applyEdit',
          arguments: [document.uri, group.edits],
        }),
        new vscode.CodeLens(range, {
          title: 'Discard',
          command: 'morph.discardEdit',
          arguments: [group.edits],
        })
      );
    }

    return lenses;
  }

  async previewDiff(uri: vscode.Uri, edits: PendingEdit[]): Promise<void> {
    if (!edits || edits.length === 0) return;
    const doc = await vscode.workspace.openTextDocument(uri);
    const source = doc.getText();
    const relPath = vscode.workspace.asRelativePath(uri);
    const patched = await applyPendingEditsToSource(source, edits, relPath);

    if (patched.errors.length > 0 && patched.appliedCount === 0) {
      void vscode.window.showWarningMessage(
        `Morph could not preview patch: ${patched.errors[0]}`
      );
      return;
    }

    const previewUri = vscode.Uri.parse(
      `${MORPH_PREVIEW_SCHEME}:${encodeURIComponent(path.basename(uri.fsPath))}?edit=${encodeURIComponent(edits.map((e) => e.id).join(','))}`
    );
    this.previewProvider.setContent(previewUri, patched.content);

    await vscode.commands.executeCommand(
      'vscode.diff',
      uri,
      previewUri,
      `Morph Preview: ${path.basename(uri.fsPath)} (${edits.length} edit${edits.length === 1 ? '' : 's'})`
    );
  }

  async applyEdits(uri: vscode.Uri, edits: PendingEdit[]): Promise<boolean> {
    if (!edits || edits.length === 0) return false;
    const doc = await vscode.workspace.openTextDocument(uri);
    const source = doc.getText();
    const relPath = vscode.workspace.asRelativePath(uri);
    const patched = await applyPendingEditsToSource(source, edits, relPath);

    if (patched.errors.length > 0 && patched.appliedCount === 0) {
      void vscode.window.showWarningMessage(
        `Morph could not apply patch: ${patched.errors[0]}`
      );
      return false;
    }

    if (patched.appliedEditIds.length === 0 || patched.content === source) {
      void vscode.window.showWarningMessage(
        'No automatic className patch could be applied for these edit(s). Structural/manual edits remain pending — use "Morph: Copy / Send Full Context to IDE AI Chat".'
      );
      return false;
    }

    const fullRange = new vscode.Range(
      doc.positionAt(0),
      doc.positionAt(source.length)
    );
    const wsEdit = new vscode.WorkspaceEdit();
    wsEdit.replace(uri, fullRange, patched.content);
    const applied = await vscode.workspace.applyEdit(wsEdit);
    if (!applied) {
      void vscode.window.showErrorMessage('Morph failed to apply WorkspaceEdit.');
      return false;
    }

    this.router.removePendingEdits(patched.appliedEditIds);
    this.refresh();

    if (patched.unappliedEditIds.length > 0) {
      void vscode.window.showInformationMessage(
        `Morph applied ${patched.appliedEditIds.length} of ${edits.length} edit(s) to ${path.basename(uri.fsPath)} (Ctrl+Z to undo). ${patched.unappliedEditIds.length} structural/manual edit(s) remain pending.`
      );
    } else {
      void vscode.window.showInformationMessage(
        `Morph applied ${patched.appliedEditIds.length} edit(s) to ${path.basename(uri.fsPath)} (Ctrl+Z to undo).`
      );
    }
    return true;
  }

  discardEdits(edits: PendingEdit[]): void {
    if (!edits || edits.length === 0) return;
    const count = this.router.removePendingEdits(edits.map((e) => e.id));
    this.refresh();
    if (count > 0) {
      void vscode.window.showInformationMessage(
        `Discarded ${count} Morph pending edit(s).`
      );
    }
  }

  dispose(): void {
    this.onDidChangeEmitter.dispose();
  }
}
