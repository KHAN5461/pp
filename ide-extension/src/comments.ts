import * as vscode from 'vscode';
import type { MorphProtocolRouter } from './protocol';
import type { CommentPin, ResolveCommentPinMessage } from './types';
import { resolveWorkspaceFile } from './sync';

interface TrackedThread {
  vreId: string;
  commentId: string;
  thread: vscode.CommentThread;
  pin: CommentPin;
}

class MorphCommentItem implements vscode.Comment {
  readonly mode = vscode.CommentMode.Preview;
  readonly author: vscode.CommentAuthorInformation;
  readonly body: vscode.MarkdownString;
  readonly label?: string;
  readonly timestamp?: Date;

  constructor(pin: CommentPin) {
    const tag = pin.comment.category ? `[${pin.comment.category}] ` : '';
    const num = pin.comment.pinNumber ? `#${pin.comment.pinNumber} ` : '';
    this.author = { name: `Morph ${num}${pin.componentName}`.trim() };
    this.body = new vscode.MarkdownString(`${tag}${pin.comment.text}`);
    this.label = pin.comment.resolved ? 'Resolved' : 'Open';
    this.timestamp = new Date(pin.comment.createdAt || Date.now());
  }
}

/**
 * Mirrors Morph canvas comment pins as native VS Code comment threads
 * and syncs Resolve / Reopen back to Chrome over WebSocket.
 */
export class MorphCommentsController implements vscode.Disposable {
  private readonly router: MorphProtocolRouter;
  private readonly controller: vscode.CommentController;
  private readonly threads = new Map<string, TrackedThread>();

  constructor(router: MorphProtocolRouter) {
    this.router = router;
    this.controller = vscode.comments.createCommentController(
      'morph',
      'Morph Visual Pins'
    );
  }

  private threadKey(vreId: string, commentId: string): string {
    return `${vreId}::${commentId}`;
  }

  async syncPins(pins: CommentPin[]): Promise<void> {
    const nextKeys = new Set<string>();

    for (const pin of pins) {
      if (!pin.sourceLocation?.fileName || !pin.comment?.id) continue;
      const key = this.threadKey(pin.vreId, pin.comment.id);
      nextKeys.add(key);

      const uri = await resolveWorkspaceFile(pin.sourceLocation.fileName);
      if (!uri) continue;

      const lineIdx = Math.max(0, (pin.sourceLocation.lineNumber || 1) - 1);
      const range = new vscode.Range(lineIdx, 0, lineIdx, 0);
      const resolved = Boolean(pin.comment.resolved);

      const existing = this.threads.get(key);
      if (existing) {
        existing.pin = pin;
        existing.thread.range = range;
        existing.thread.comments = [new MorphCommentItem(pin)];
        existing.thread.state = resolved
          ? vscode.CommentThreadState.Resolved
          : vscode.CommentThreadState.Unresolved;
        existing.thread.contextValue = resolved ? 'morph-resolved' : 'morph-open';
        continue;
      }

      const thread = this.controller.createCommentThread(uri, range, [
        new MorphCommentItem(pin),
      ]);
      thread.canReply = false;
      thread.collapsibleState = resolved
        ? vscode.CommentThreadCollapsibleState.Collapsed
        : vscode.CommentThreadCollapsibleState.Expanded;
      thread.state = resolved
        ? vscode.CommentThreadState.Resolved
        : vscode.CommentThreadState.Unresolved;
      thread.contextValue = resolved ? 'morph-resolved' : 'morph-open';
      thread.label = `Morph Pin${pin.comment.pinNumber ? ` #${pin.comment.pinNumber}` : ''}`;

      this.threads.set(key, {
        vreId: pin.vreId,
        commentId: pin.comment.id,
        thread,
        pin,
      });
    }

    for (const [key, tracked] of this.threads.entries()) {
      if (!nextKeys.has(key)) {
        tracked.thread.dispose();
        this.threads.delete(key);
      }
    }
  }

  handleRemoteResolve(msg: ResolveCommentPinMessage): void {
    const key = this.threadKey(msg.vreId, msg.commentId);
    const tracked = this.threads.get(key);
    if (!tracked) return;
    tracked.pin = {
      ...tracked.pin,
      comment: { ...tracked.pin.comment, resolved: msg.resolved },
    };
    tracked.thread.comments = [new MorphCommentItem(tracked.pin)];
    tracked.thread.state = msg.resolved
      ? vscode.CommentThreadState.Resolved
      : vscode.CommentThreadState.Unresolved;
    tracked.thread.contextValue = msg.resolved ? 'morph-resolved' : 'morph-open';
    tracked.thread.collapsibleState = msg.resolved
      ? vscode.CommentThreadCollapsibleState.Collapsed
      : vscode.CommentThreadCollapsibleState.Expanded;
  }

  setThreadResolved(thread: vscode.CommentThread, resolved: boolean): void {
    for (const tracked of this.threads.values()) {
      if (tracked.thread === thread) {
        this.handleRemoteResolve({
          type: 'RESOLVE_COMMENT_PIN',
          vreId: tracked.vreId,
          commentId: tracked.commentId,
          resolved,
        });
        this.router.sendResolveCommentPin(tracked.vreId, tracked.commentId, resolved);
        return;
      }
    }
  }

  dispose(): void {
    for (const tracked of this.threads.values()) {
      tracked.thread.dispose();
    }
    this.threads.clear();
    this.controller.dispose();
  }
}
