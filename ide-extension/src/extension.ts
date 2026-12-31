import * as vscode from 'vscode';
import { MorphProtocolRouter } from './protocol';
import { MorphBridgeServer } from './server';
import { MorphCodeLensProvider, MORPH_PREVIEW_SCHEME, MorphPreviewContentProvider } from './codeLens';
import { TwoWaySyncController } from './sync';
import { RepoContextWatcher } from './repoContext';
import { MorphSidebarProvider } from './sidebar';
import { MorphCommentsController } from './comments';
import type { PendingEdit, ServerStatus } from './types';

let activeServer: MorphBridgeServer | null = null;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  const statusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 100);
  statusBar.text = 'Morph: Starting…';
  statusBar.tooltip = 'Morph Visual React Editor Bridge';
  statusBar.command = 'morph.restartServer';
  statusBar.show();

  let lastServerStatus: ServerStatus = 'stopped';

  const previewProvider = new MorphPreviewContentProvider();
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
  });

  codeLensProvider = new MorphCodeLensProvider(router, previewProvider);
  sidebarProvider = new MorphSidebarProvider(router);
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
