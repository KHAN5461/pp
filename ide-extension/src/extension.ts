import * as vscode from 'vscode';
import { MorphProtocolRouter } from './protocol';
import { MorphBridgeServer } from './server';
import { MorphCodeLensProvider, MORPH_PREVIEW_SCHEME, MorphPreviewContentProvider } from './codeLens';
import { TwoWaySyncController } from './sync';
import { RepoContextWatcher } from './repoContext';
import { MorphSidebarProvider } from './sidebar';
import { MorphCommentsController } from './comments';
import { PushSnapshotStore } from './snapshotStore';
import { serializeRepoSkillMarkdown, skillSlug } from './skillsSync';
import type { PendingEdit, ServerStatus } from './types';

let activeServer: MorphBridgeServer | null = null;

function sanitizeRelativeSourceFile(raw: string): string | null {
  const normalized = raw.replace(/\\/g, '/').replace(/^\/+/, '').trim();
  if (!normalized || normalized.length > 512) return null;
  if (/^[a-zA-Z]:/.test(normalized)) return null;
  if (/[*?{}\[\]]/.test(normalized)) return null;
  const parts = normalized.split('/');
  if (parts.some((p) => !p || p === '.' || p === '..')) return null;
  return normalized;
}

function isWithinWorkspace(uri: vscode.Uri): boolean {
  const folders = vscode.workspace.workspaceFolders ?? [];
  const target = uri.fsPath;
  return folders.some((f) => target === f.uri.fsPath || target.startsWith(`${f.uri.fsPath}${target.includes('\\') ? '\\' : '/'}`));
}

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.text = 'Morph: Starting…';
  statusBar.tooltip = 'Morph Visual React Editor Bridge';
  statusBar.command = 'morph.restartServer';
  statusBar.show();

  let lastServerStatus: ServerStatus = 'stopped';

  const previewProvider = new MorphPreviewContentProvider();
  const snapshotStore = new PushSnapshotStore();
  let codeLensProvider: MorphCodeLensProvider;
  let sidebarProvider: MorphSidebarProvider;
  let syncController: TwoWaySyncController;
  let repoWatcher: RepoContextWatcher;
  let commentsController: MorphCommentsController;

  const updateStatusBar = () => {
    const stats = router.getStats();
    if (lastServerStatus === 'backoff') {
      statusBar.text = 'Morph: MCP Active';
      statusBar.tooltip = 'Another Morph server/MCP already holds the configured port; retrying in background.';
    } else if (stats.connectedTabs > 0) {
      statusBar.text = `Morph: Connected (${stats.pendingEditCount} edit${stats.pendingEditCount === 1 ? '' : 's'})`;
      statusBar.tooltip = `${stats.connectedTabs} connected browser tab(s) · ${stats.commentPinCount} pin(s)`;
    } else if (lastServerStatus === 'listening') {
      statusBar.text = 'Morph: Listening';
      statusBar.tooltip = `Listening on 127.0.0.1:${activeServer?.getPort() ?? 4567}`;
    } else {
      statusBar.text = 'Morph: Stopped';
      statusBar.tooltip = 'Click to restart the Morph bridge server';
    }
  };

  const router = new MorphProtocolRouter({
    onSelectNode: (msg) => {
      void syncController.handleSelectNode(msg);
    },
    onPendingEditsChange: () => {
      codeLensProvider.refresh();
      sidebarProvider.refresh();
      updateStatusBar();
    },
    onCommentPinsSync: (_pageKey, pins) => {
      void commentsController.syncPins(pins);
      updateStatusBar();
    },
    onCommentPinResolved: (msg) => {
      commentsController.handleRemoteResolve(msg);
      updateStatusBar();
    },
    onTabsChange: () => {
      sidebarProvider.refresh();
      updateStatusBar();
    },
    onClientConnected: (_tab, send) => {
      void repoWatcher.pushCachedToClient(send);
    },
    onRevertPushSnapshot: (req, sendAck) => {
      void (async () => {
        const result = await sidebarProvider.revertLastPush(req.snapshotId);
        sendAck({
          type: 'REVERT_PUSH_ACK',
          ...result,
        });
      })();
    },
    onWriteRepoSkill: (req, sendResult) => {
      void (async () => {
        const folder = vscode.workspace.workspaceFolders?.[0];
        if (!folder) {
          sendResult({ type: 'WRITE_REPO_SKILL_ACK', fileName: '', success: false });
          return;
        }
        const fileName = `${skillSlug(req.name)}.md`;
        const dirUri = vscode.Uri.joinPath(folder.uri, '.morph', 'skills');
        const fileUri = vscode.Uri.joinPath(dirUri, fileName);
        try {
          await vscode.workspace.fs.createDirectory(dirUri);
          const content = serializeRepoSkillMarkdown(req);
          await vscode.workspace.fs.writeFile(fileUri, Buffer.from(content, 'utf8'));
          void repoWatcher.refreshAndPushSkills();
          void vscode.window.showInformationMessage(`Morph saved repo skill: .morph/skills/${fileName}`);
          sendResult({ type: 'WRITE_REPO_SKILL_ACK', fileName: `.morph/skills/${fileName}`, success: true });
        } catch (err) {
          void vscode.window.showWarningMessage(
            `Morph could not save skill "${fileName}": ${err instanceof Error ? err.message : String(err)}`
          );
          sendResult({ type: 'WRITE_REPO_SKILL_ACK', fileName, success: false });
        }
      })();
    },
    onHybridPush: (req, sendAck) => {
      void (async () => {
        const appliedFiles: string[] = [];
        const appliedEditIds: string[] = [];
        const originalFiles: Record<string, string> = {};
        const promotedItems: Array<{ label: string; reason: string; fileName?: string; lineNumber?: number }> = [];

        // Stage 1: Deterministic Direct edits via codeLensProvider / jsxPatchBridge
        if (req.mode !== 'agent' && req.directEdits.length > 0) {
          const byFile = new Map<string, PendingEdit[]>();
          for (const edit of req.directEdits) {
            const list = byFile.get(edit.sourceFile) ?? [];
            list.push(edit);
            byFile.set(edit.sourceFile, list);
          }
          for (const [sourceFile, fileEdits] of byFile.entries()) {
            const safeRelative = sanitizeRelativeSourceFile(sourceFile);
            if (!safeRelative) {
              for (const missed of fileEdits) {
                promotedItems.push({
                  label: missed.componentName || 'Component',
                  reason: `Invalid or unsafe workspace path: ${sourceFile}`,
                  fileName: sourceFile,
                  lineNumber: missed.lineNumber,
                });
              }
              continue;
            }
            const uris = await vscode.workspace.findFiles(`**/${safeRelative}`, '**/node_modules/**', 1);
            const matchedUri = uris.find((u) => isWithinWorkspace(u));
            if (!matchedUri) {
              for (const missed of fileEdits) {
                promotedItems.push({
                  label: missed.componentName || 'Component',
                  reason: `File not found in workspace: ${sourceFile}`,
                  fileName: sourceFile,
                  lineNumber: missed.lineNumber,
                });
              }
              continue;
            }
            const doc = await vscode.workspace.openTextDocument(matchedUri);
            const beforeText = doc.getText();
            const ok = await codeLensProvider.applyEdits(matchedUri, fileEdits);
            if (ok) {
              originalFiles[sourceFile] = beforeText;
              appliedFiles.push(sourceFile);
              for (const e of fileEdits) appliedEditIds.push(e.id);
            } else {
              for (const missed of fileEdits) {
                promotedItems.push({
                  label: missed.componentName || 'Component',
                  reason: 'Direct JSX patch could not apply deterministically — promoted to Agent',
                  fileName: sourceFile,
                  lineNumber: missed.lineNumber,
                });
              }
            }
          }
        }

        if (Object.keys(originalFiles).length > 0) {
          snapshotStore.saveSnapshot(req.snapshotId, originalFiles);
        }

        // Stage 2: Agent Remainder prompt when structural or promoted items remain
        const remaining = [...req.agentItems, ...promotedItems];
        let agentDispatched = false;
        if (req.targetBranch) {
          await sidebarProvider.applyToNewBranch(req.targetBranch);
        } else if (req.mode !== 'direct' && remaining.length > 0) {
          const lines = [
            req.remainderPrompt?.trim() || '## Morph Hybrid Push — Remaining Agent Items',
            '',
            ...remaining.map(
              (item, idx) =>
                `${idx + 1}. **${item.label}**${item.fileName ? ` (\`${item.fileName}${item.lineNumber ? `:${item.lineNumber}` : ''}\`)` : ''} — ${item.reason}`
            ),
          ];
          await vscode.env.clipboard.writeText(lines.join('\n'));
          agentDispatched = true;
          void vscode.window.showInformationMessage(
            `${appliedEditIds.length} direct edit(s) applied · Run ${remaining.length} structural item(s) in Agent (copied to clipboard)`
          );
        } else if (appliedFiles.length > 0) {
          void vscode.window.showInformationMessage(
            `Morph synced ${appliedEditIds.length} direct edit(s) to ${appliedFiles.join(', ')} ✓`
          );
        }

        sendAck({
          type: 'PUSH_SYNC_ACK',
          snapshotId: req.snapshotId,
          appliedFiles,
          appliedEditIds,
          promotedCount: promotedItems.length,
          agentDispatched,
          targetBranch: req.targetBranch,
        });
      })();
    },
  });

  codeLensProvider = new MorphCodeLensProvider(router, previewProvider);
  sidebarProvider = new MorphSidebarProvider(router, snapshotStore);
  syncController = new TwoWaySyncController(router);
  repoWatcher = new RepoContextWatcher(router);
  commentsController = new MorphCommentsController(router);

  syncController.start();
  repoWatcher.start();

  const startServer = async () => {
    const cfg = vscode.workspace.getConfiguration('morph');
    const port = cfg.get<number>('port', 4567);
    if (activeServer) {
      await activeServer.stop();
    }
    activeServer = new MorphBridgeServer({
      port,
      router,
      onStatusChange: (status, message) => {
        lastServerStatus = status;
        if (message) {
          statusBar.tooltip = message;
        }
        updateStatusBar();
      },
    });
    await activeServer.start();
    updateStatusBar();
  };

  context.subscriptions.push(
    statusBar,
    previewProvider,
    codeLensProvider,
    sidebarProvider,
    syncController,
    repoWatcher,
    commentsController,
    vscode.workspace.registerTextDocumentContentProvider(
      MORPH_PREVIEW_SCHEME,
      previewProvider
    ),
    vscode.languages.registerCodeLensProvider(
      [
        { scheme: 'file', pattern: '**/*.{tsx,jsx,ts,js}' },
      ],
      codeLensProvider
    ),
    vscode.window.registerTreeDataProvider('morphPendingEdits', sidebarProvider),
    vscode.commands.registerCommand(
      'morph.previewDiff',
      (uri: vscode.Uri, edits: PendingEdit[]) => codeLensProvider.previewDiff(uri, edits)
    ),
    vscode.commands.registerCommand(
      'morph.applyEdit',
      (uri: vscode.Uri, edits: PendingEdit[]) => codeLensProvider.applyEdits(uri, edits)
    ),
    vscode.commands.registerCommand(
      'morph.discardEdit',
      (edits: PendingEdit[]) => codeLensProvider.discardEdits(edits)
    ),
    vscode.commands.registerCommand('morph.applyToNewBranch', () =>
      sidebarProvider.applyToNewBranch()
    ),
    vscode.commands.registerCommand('morph.revertLastPush', () =>
      sidebarProvider.revertLastPush()
    ),
    vscode.commands.registerCommand('morph.sendContextToAiChat', () =>
      sidebarProvider.sendContextToAiChat()
    ),
    vscode.commands.registerCommand('morph.refreshSidebar', () => {
      sidebarProvider.refresh();
      codeLensProvider.refresh();
    }),
    vscode.commands.registerCommand('morph.openEditSource', (edit: PendingEdit) =>
      sidebarProvider.openEditSource(edit)
    ),
    vscode.commands.registerCommand(
      'morph.resolveComment',
      (thread: vscode.CommentThread) => commentsController.setThreadResolved(thread, true)
    ),
    vscode.commands.registerCommand(
      'morph.reopenComment',
      (thread: vscode.CommentThread) => commentsController.setThreadResolved(thread, false)
    ),
    vscode.commands.registerCommand('morph.restartServer', () => startServer())
  );

  const autoStart = vscode.workspace
    .getConfiguration('morph')
    .get<boolean>('autoStart', true);

  if (autoStart) {
    await startServer();
  } else {
    lastServerStatus = 'stopped';
    updateStatusBar();
  }
}

export async function deactivate(): Promise<void> {
  if (activeServer) {
    await activeServer.stop();
    activeServer = null;
  }
}
