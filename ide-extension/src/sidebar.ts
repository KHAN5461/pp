import * as vscode from 'vscode';
import * as path from 'path';
import type { MorphProtocolRouter } from './protocol';
import type { ConnectedTab, PendingEdit } from './types';
import { resolveWorkspaceFile } from './sync';
import { applyPendingEditsToSource } from './jsxPatchBridge';
import type { PushSnapshotStore } from './snapshotStore';

interface GitRepository {
  createBranch(name: string, checkout: boolean): Promise<void>;
  checkout(treeish: string): Promise<void>;
  state: {
    HEAD?: { name?: string };
  };
}

interface GitExtensionApi {
  repositories: GitRepository[];
}

type MorphTreeNode =
  | { kind: 'tabs-root'; tabs: ConnectedTab[] }
  | { kind: 'tab'; tab: ConnectedTab }
  | { kind: 'edits-root'; files: Array<{ file: string; edits: PendingEdit[] }> }
  | { kind: 'file'; file: string; edits: PendingEdit[] }
  | { kind: 'edit'; edit: PendingEdit };

function buildStructuralContextMarkdown(edits: PendingEdit[]): string {
  const lines: string[] = [
    '# Morph Visual Edits Context',
    '',
    `Pending edits: ${edits.length}`,
    '',
  ];

  for (const edit of edits) {
    lines.push(`## ${edit.componentName} (\`${edit.sourceFile}:${edit.lineNumber}\`)`);
    if (edit.userIntentNote) {
      lines.push(`- **Intent**: ${edit.userIntentNote}`);
    }
    if (edit.addClasses.length > 0) {
      lines.push(`- **Add classes**: \`${edit.addClasses.join(' ')}\``);
    }
    if (edit.removeClasses.length > 0) {
      lines.push(`- **Remove classes**: \`${edit.removeClasses.join(' ')}\``);
    }
    if (edit.textDelta) {
      lines.push(
        `- **Text change**: "${edit.textDelta.before}" -> "${edit.textDelta.after}"`
      );
    }
    if (edit.styleDeltas && edit.styleDeltas.length > 0) {
      lines.push('- **Style deltas**:');
      for (const delta of edit.styleDeltas) {
        const tw = delta.tailwind ? ` (\`${delta.tailwind}\`)` : '';
        lines.push(`  - \`${delta.property}\`: \`${delta.from}\` -> \`${delta.to}\`${tw}`);
      }
    }
    if (edit.fallbackSelector) {
      lines.push(`- **Fallback selector**: \`${edit.fallbackSelector}\``);
    }
    lines.push('');
  }

  return lines.join('\n');
}

/**
 * Activity bar TreeDataProvider listing connected browser tabs and pending
 * Morph edits grouped by file.
 */
export class MorphSidebarProvider
  implements vscode.TreeDataProvider<MorphTreeNode>, vscode.Disposable
{
  private readonly onDidChangeTreeDataEmitter = new vscode.EventEmitter<
    MorphTreeNode | undefined | void
  >();
  readonly onDidChangeTreeData = this.onDidChangeTreeDataEmitter.event;
  private readonly router: MorphProtocolRouter;
  private readonly snapshotStore: PushSnapshotStore | null;

  constructor(router: MorphProtocolRouter, snapshotStore?: PushSnapshotStore) {
    this.router = router;
    this.snapshotStore = snapshotStore ?? null;
  }

  refresh(): void {
    this.onDidChangeTreeDataEmitter.fire();
  }

  getTreeItem(element: MorphTreeNode): vscode.TreeItem {
    if (element.kind === 'tabs-root') {
      const item = new vscode.TreeItem(
        `Connected Tabs (${element.tabs.length})`,
        vscode.TreeItemCollapsibleState.Expanded
      );
      item.iconPath = new vscode.ThemeIcon('globe');
      return item;
    }

    if (element.kind === 'tab') {
      const label = element.tab.pageKey || 'default';
      const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
      item.description = `tab ${element.tab.tabId}`;
      item.iconPath = new vscode.ThemeIcon('browser');
      return item;
    }

    if (element.kind === 'edits-root') {
      const total = element.files.reduce((sum, f) => sum + f.edits.length, 0);
      const item = new vscode.TreeItem(
        `Pending Edits (${total})`,
        vscode.TreeItemCollapsibleState.Expanded
      );
      item.iconPath = new vscode.ThemeIcon('edit');
      return item;
    }

    if (element.kind === 'file') {
      const item = new vscode.TreeItem(
        path.basename(element.file),
        vscode.TreeItemCollapsibleState.Expanded
      );
      item.description = `${element.edits.length} edit(s)`;
      item.tooltip = element.file;
      item.iconPath = vscode.ThemeIcon.File;
      return item;
    }

    const edit = element.edit;
    const label = `${edit.componentName} :${edit.lineNumber}`;
    const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
    const summaryParts: string[] = [];
    if (edit.addClasses.length > 0) summaryParts.push(`+${edit.addClasses.join(' ')}`);
    if (edit.removeClasses.length > 0) summaryParts.push(`-${edit.removeClasses.join(' ')}`);
    if (edit.userIntentNote) summaryParts.push(edit.userIntentNote);
    if (summaryParts.length === 0 && edit.structural) summaryParts.push('structural morph');
    item.description = summaryParts.join(' · ') || 'visual edit';
    item.tooltip = `${edit.sourceFile}:${edit.lineNumber}`;
    item.iconPath = new vscode.ThemeIcon(edit.structural ? 'sparkle' : 'symbol-color');
    item.command = {
      command: 'morph.openEditSource',
      title: 'Open Source Location',
      arguments: [edit],
    };
    return item;
  }

  getChildren(element?: MorphTreeNode): MorphTreeNode[] {
    if (!element) {
      const tabs = this.router.getConnectedTabs();
      const byFile = this.router.getPendingEditsByFile();
      const files = Array.from(byFile.entries()).map(([file, edits]) => ({
        file,
        edits,
      }));
      return [
        { kind: 'tabs-root', tabs },
        { kind: 'edits-root', files },
      ];
    }

    if (element.kind === 'tabs-root') {
      return element.tabs.map((tab) => ({ kind: 'tab', tab }));
    }
    if (element.kind === 'edits-root') {
      return element.files.map((f) => ({ kind: 'file', file: f.file, edits: f.edits }));
    }
    if (element.kind === 'file') {
      return element.edits.map((edit) => ({ kind: 'edit', edit }));
    }
    return [];
  }

  async openEditSource(edit: PendingEdit): Promise<void> {
    const uri = await resolveWorkspaceFile(edit.sourceFile);
    if (!uri) {
      void vscode.window.showWarningMessage(
        `Morph could not locate ${edit.sourceFile} in workspace.`
      );
      return;
    }
    const doc = await vscode.workspace.openTextDocument(uri);
    const lineIdx = Math.min(
      Math.max(0, (edit.lineNumber || 1) - 1),
      Math.max(0, doc.lineCount - 1)
    );
    const pos = new vscode.Position(lineIdx, 0);
    await vscode.window.showTextDocument(doc, {
      selection: new vscode.Range(pos, pos),
    });
  }

  async applyToNewBranch(overrideBranchName?: string): Promise<void> {
    const byFile = this.router.getPendingEditsByFile();
    if (byFile.size === 0) {
      void vscode.window.showInformationMessage('No pending Morph edits to apply.');
      return;
    }

    const configuredBranch = vscode.workspace
      .getConfiguration('morph')
      .get<string>('branchName', 'morph/ui-polish');
    const branchName = (overrideBranchName && overrideBranchName.trim()) || configuredBranch;

    const gitExt = vscode.extensions.getExtension('vscode.git');
    if (!gitExt) {
      void vscode.window.showInformationMessage(
        'VS Code Git extension is unavailable; applying edits without creating a branch.'
      );
    } else {
      try {
        if (!gitExt.isActive) {
          await gitExt.activate();
        }
        const gitApi = gitExt.exports?.getAPI?.(1) as GitExtensionApi | undefined;
        const repo = gitApi?.repositories?.[0];
        if (!repo) {
          void vscode.window.showInformationMessage(
            'No Git repository detected in workspace; applying edits in place.'
          );
        } else if (repo.state.HEAD?.name !== branchName) {
          try {
            await repo.createBranch(branchName, true);
          } catch {
            await repo.checkout(branchName);
          }
        }
      } catch (err) {
        void vscode.window.showWarningMessage(
          `Could not switch to Git branch "${branchName}": ${err instanceof Error ? err.message : String(err)}`
        );
      }
    }

    let appliedEdits = 0;
    const completedIds: string[] = [];
    const originalFiles: Record<string, string> = {};

    for (const [file, edits] of byFile.entries()) {
      const uri = await resolveWorkspaceFile(file);
      if (!uri) continue;
      const doc = await vscode.workspace.openTextDocument(uri);
      const source = doc.getText();
      const relPath = vscode.workspace.asRelativePath(uri);
      const patched = await applyPendingEditsToSource(source, edits, relPath);
      if (patched.content !== source) {
        originalFiles[relPath] = source;
        const wsEdit = new vscode.WorkspaceEdit();
        wsEdit.replace(
          uri,
          new vscode.Range(doc.positionAt(0), doc.positionAt(source.length)),
          patched.content
        );
        const ok = await vscode.workspace.applyEdit(wsEdit);
        if (ok) {
          appliedEdits += patched.appliedCount;
          completedIds.push(...edits.map((e) => e.id));
        }
      }
    }

    if (Object.keys(originalFiles).length > 0 && this.snapshotStore) {
      this.snapshotStore.saveSnapshot(`branch-${Date.now().toString(36)}`, originalFiles);
    }

    if (completedIds.length > 0) {
      this.router.removePendingEdits(completedIds);
    }
    this.refresh();

    void vscode.window.showInformationMessage(
      `Morph applied ${appliedEdits} edit(s) on branch "${branchName}".`
    );
  }

  async revertLastPush(snapshotId?: string): Promise<{ snapshotId: string; restoredFiles: string[]; success: boolean }> {
    if (!this.snapshotStore) {
      void vscode.window.showWarningMessage('Morph snapshot store is not initialized.');
      return { snapshotId: snapshotId ?? '', restoredFiles: [], success: false };
    }
    const entry = this.snapshotStore.popSnapshot(snapshotId);
    if (!entry) {
      void vscode.window.showInformationMessage('No Morph push snapshot available to revert.');
      return { snapshotId: snapshotId ?? '', restoredFiles: [], success: false };
    }

    const restoredFiles: string[] = [];
    for (const [relPath, originalContent] of Object.entries(entry.files)) {
      const uri = await resolveWorkspaceFile(relPath);
      if (!uri) continue;
      const doc = await vscode.workspace.openTextDocument(uri);
      const current = doc.getText();
      if (current === originalContent) {
        restoredFiles.push(relPath);
        continue;
      }
      const wsEdit = new vscode.WorkspaceEdit();
      wsEdit.replace(
        uri,
        new vscode.Range(doc.positionAt(0), doc.positionAt(current.length)),
        originalContent
      );
      const ok = await vscode.workspace.applyEdit(wsEdit);
      if (ok) {
        restoredFiles.push(relPath);
      }
    }

    this.refresh();
    if (restoredFiles.length > 0) {
      void vscode.window.showInformationMessage(
        `Morph reverted ${restoredFiles.length} file(s) from snapshot ${entry.snapshotId}.`
      );
    }
    return {
      snapshotId: entry.snapshotId,
      restoredFiles,
      success: restoredFiles.length > 0,
    };
  }

  async sendContextToAiChat(): Promise<void> {
    const edits = this.router.getPendingEdits();
    if (edits.length === 0) {
      void vscode.window.showInformationMessage('No pending Morph edits to share.');
      return;
    }

    const markdown = buildStructuralContextMarkdown(edits);
    await vscode.env.clipboard.writeText(markdown);

    try {
      await vscode.commands.executeCommand('workbench.action.chat.open', {
        query: markdown,
      });
    } catch {
      void vscode.window.showInformationMessage(
        'Copied full Morph context to clipboard. Paste it into your IDE AI chat.'
      );
    }
  }

  dispose(): void {
    this.onDidChangeTreeDataEmitter.dispose();
  }
}
