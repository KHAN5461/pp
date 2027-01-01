import type {
  CommentPin,
  ConnectedTab,
  DesignToken,
  PendingEdit,
  RepoSkillPayload,
  ResolveCommentPinMessage,
  SelectNodeMessage,
  SpotlightSourceLocationMessage,
} from './types';
import type { CodeDesignAnchor } from './anchorParser';

export interface ProtocolSocket {
  send(data: string): void;
  close(): void;
  isOpen(): boolean;
}

export interface HybridPushAgentItem {
  id: string;
  label: string;
  reason: string;
  fileName?: string;
  lineNumber?: number;
  jsxStub?: string;
}

export interface HybridPushRequest {
  type: 'HYBRID_PUSH';
  snapshotId: string;
  mode: 'smart' | 'direct' | 'agent';
  directEdits: PendingEdit[];
  agentItems: HybridPushAgentItem[];
  remainderPrompt?: string;
  targetBranch?: string;
}

export interface PushSyncAck {
  type: 'PUSH_SYNC_ACK';
  snapshotId: string;
  appliedFiles: string[];
  appliedEditIds: string[];
  promotedCount: number;
  agentDispatched: boolean;
  targetBranch?: string;
}

export interface RevertPushSnapshotRequest {
  type: 'REVERT_PUSH_SNAPSHOT';
  snapshotId?: string;
}

export interface RevertPushAck {
  type: 'REVERT_PUSH_ACK';
  snapshotId: string;
  restoredFiles: string[];
  success: boolean;
}

export interface WriteRepoSkillRequest {
  type: 'WRITE_REPO_SKILL';
  name: string;
  description?: string;
  scope?: 'style' | 'structure' | 'audit';
  trigger?: string;
  instructions: string;
  tokenConstraints?: string[];
  autoMatch?: string[];
}

export interface ProtocolEventHandlers {
  onSelectNode?: (msg: SelectNodeMessage, tab: ConnectedTab) => void;
  onPendingEditsChange?: (editsByFile: Map<string, PendingEdit[]>) => void;
  onCommentPinsSync?: (pageKey: string, pins: CommentPin[]) => void;
  onCommentPinResolved?: (msg: ResolveCommentPinMessage) => void;
  onHybridPush?: (req: HybridPushRequest, sendAck: (ack: PushSyncAck) => void) => void;
  onRevertPushSnapshot?: (req: RevertPushSnapshotRequest, sendAck: (ack: RevertPushAck) => void) => void;
  onWriteRepoSkill?: (req: WriteRepoSkillRequest, sendResult: (payload: { type: 'WRITE_REPO_SKILL_ACK'; fileName: string; success: boolean }) => void) => void;
  onTabsChange?: (tabs: ConnectedTab[]) => void;
  onClientConnected?: (tab: ConnectedTab, send: (payload: unknown) => void) => void;
}

export interface ProtocolStats {
  connectedTabs: number;
  pendingEditCount: number;
  commentPinCount: number;
}

export function makeSocketKey(pageKey: string, tabId: string | number): string {
  const cleanPage = String(pageKey || 'default').trim() || 'default';
  const cleanTab = String(tabId || 'default').trim() || 'default';
  return `${cleanTab}::${cleanPage}`;
}

export function normalizeFilePath(filePath: string): string {
  return String(filePath || '')
    .replace(/\\/g, '/')
    .replace(/[?#].*$/, '')
    .replace(/^file:\/\//i, '')
    .replace(/^webpack:\/\/\/(?:\.\/)?/i, '')
    .replace(/^webpack:\/\/(?:[^/]+\/)?(?:\.\/)?/i, '')
    .replace(/^https?:\/\/[^/]+\/@fs(?=\/)/i, '')
    .replace(/^\/@fs(?=\/)/i, '')
    .replace(/^https?:\/\/[^/]+\//i, '')
    .replace(/^\.\//, '')
    .replace(/:\d+(?::\d+)?$/, '')
    .trim();
}

function parseManifestEdits(raw: Record<string, unknown>): PendingEdit[] {
  const pageCtx = (raw.page_context as Record<string, unknown> | undefined) ?? {};
  const pageKey = typeof pageCtx.url === 'string' ? pageCtx.url : undefined;
  const editsRaw = Array.isArray(raw.edits) ? raw.edits : [];
  const results: PendingEdit[] = [];

  for (let i = 0; i < editsRaw.length; i++) {
    const e = editsRaw[i] as Record<string, unknown> | null;
    if (!e || typeof e !== 'object') continue;
    const target = (e.target as Record<string, unknown> | undefined) ?? {};
    const sourceFile = normalizeFilePath(
      String(target.source_file ?? e.sourceFile ?? '')
    );
    if (!sourceFile) continue;

    const lineNumber = Math.max(
      1,
      Number(target.source_line ?? e.lineNumber ?? 1) || 1
    );
    const vreId = String(e.vre_id ?? e.vreId ?? `edit_${i}`);
    const id = String(e.id ?? `${vreId}:${sourceFile}:${lineNumber}`);
    const componentName = String(
      target.component_name ?? e.componentName ?? 'Component'
    );
    const tw = (e.tailwind_patch as Record<string, unknown> | undefined) ?? {};
    const addClasses = Array.isArray(e.addClasses)
      ? e.addClasses.map(String).filter(Boolean)
      : Array.isArray(tw.add)
        ? tw.add.map(String).filter(Boolean)
        : [];
    const removeClasses = Array.isArray(e.removeClasses)
      ? e.removeClasses.map(String).filter(Boolean)
      : Array.isArray(tw.remove)
        ? tw.remove.map(String).filter(Boolean)
        : [];

    const textRaw = e.text_delta ?? e.textDelta;
    const textDelta =
      textRaw && typeof textRaw === 'object'
        ? {
            before: String((textRaw as Record<string, unknown>).before ?? ''),
            after: String((textRaw as Record<string, unknown>).after ?? ''),
          }
        : null;

    const styleDeltas = Array.isArray(e.style_deltas ?? e.styleDeltas)
      ? ((e.style_deltas ?? e.styleDeltas) as Array<Record<string, unknown>>)
          .filter((d) => d && typeof d === 'object')
          .map((d) => ({
            property: String(d.property ?? ''),
            from: String(d.from ?? ''),
            to: String(d.to ?? ''),
            tailwind: typeof d.tailwind === 'string' ? d.tailwind : undefined,
          }))
      : undefined;

    const structural = Boolean(
      e.structural ||
        e.layout_reorder ||
        e.motion_spec ||
        (styleDeltas && styleDeltas.length > 0 && addClasses.length === 0 && removeClasses.length === 0)
    );

    results.push({
      id,
      vreId,
      pageKey,
      componentName,
      sourceFile,
      lineNumber,
      columnNumber: typeof target.source_column === 'number' ? target.source_column : undefined,
      fallbackSelector: typeof target.fallback_selector === 'string' ? target.fallback_selector : undefined,
      addClasses,
      removeClasses,
      textDelta,
      userIntentNote: typeof e.user_intent_note === 'string'
        ? e.user_intent_note
        : typeof e.userIntentNote === 'string'
          ? e.userIntentNote
          : undefined,
      structural,
      styleDeltas,
      updatedAt: Number(e.updatedAt) || Date.now(),
    });
  }

  return results;
}

/**
 * Pure, VS Code-independent protocol router and in-memory state store.
 */
export class MorphProtocolRouter {
  private readonly tabs = new Map<string, { tab: ConnectedTab; socket: ProtocolSocket }>();
  private readonly socketToKey = new Map<ProtocolSocket, string>();
  private readonly pendingEdits = new Map<string, PendingEdit>();
  private readonly commentPinsByPage = new Map<string, CommentPin[]>();
  private readonly handlers: ProtocolEventHandlers;

  constructor(handlers: ProtocolEventHandlers = {}) {
    this.handlers = handlers;
  }

  registerSocket(socket: ProtocolSocket, pageKey = 'default', tabId = 'default'): ConnectedTab {
    const key = makeSocketKey(pageKey, tabId);
    const existingKey = this.socketToKey.get(socket);
    if (existingKey && existingKey !== key) {
      const prev = this.tabs.get(existingKey);
      if (prev && prev.socket === socket) {
        this.tabs.delete(existingKey);
      }
    }

    const now = Date.now();
    const tab: ConnectedTab = {
      socketKey: key,
      pageKey: String(pageKey || 'default'),
      tabId: String(tabId || 'default'),
      connectedAt: now,
      lastPingAt: now,
    };

    this.tabs.set(key, { tab, socket });
    this.socketToKey.set(socket, key);
    this.handlers.onTabsChange?.(this.getConnectedTabs());
    this.handlers.onClientConnected?.(tab, (payload) => {
      if (socket.isOpen()) {
        socket.send(JSON.stringify(payload));
      }
    });
    return tab;
  }

  unregisterSocket(socket: ProtocolSocket): void {
    const key = this.socketToKey.get(socket);
    if (!key) return;
    this.socketToKey.delete(socket);
    const entry = this.tabs.get(key);
    if (entry && entry.socket === socket) {
      this.tabs.delete(key);
      this.handlers.onTabsChange?.(this.getConnectedTabs());
    }
  }

  pruneDeadSockets(): void {
    let changed = false;
    for (const [key, entry] of this.tabs.entries()) {
      if (!entry.socket.isOpen()) {
        this.tabs.delete(key);
        this.socketToKey.delete(entry.socket);
        changed = true;
      }
    }
    if (changed) {
      this.handlers.onTabsChange?.(this.getConnectedTabs());
    }
  }

  getConnectedTabs(): ConnectedTab[] {
    this.pruneDeadSockets();
    return Array.from(this.tabs.values()).map((e) => ({ ...e.tab }));
  }

  getPendingEdits(): PendingEdit[] {
    return Array.from(this.pendingEdits.values());
  }

  getPendingEditsByFile(): Map<string, PendingEdit[]> {
    const grouped = new Map<string, PendingEdit[]>();
    for (const edit of this.pendingEdits.values()) {
      const key = normalizeFilePath(edit.sourceFile);
      const list = grouped.get(key) ?? [];
      list.push(edit);
      grouped.set(key, list);
    }
    for (const list of grouped.values()) {
      list.sort((a, b) => a.lineNumber - b.lineNumber);
    }
    return grouped;
  }

  getCommentPins(pageKey?: string): CommentPin[] {
    if (pageKey) {
      return [...(this.commentPinsByPage.get(pageKey) ?? [])];
    }
    const all: CommentPin[] = [];
    for (const pins of this.commentPinsByPage.values()) {
      all.push(...pins);
    }
    return all;
  }

  getStats(): ProtocolStats {
    return {
      connectedTabs: this.getConnectedTabs().length,
      pendingEditCount: this.pendingEdits.size,
      commentPinCount: this.getCommentPins().length,
    };
  }

  upsertPendingEdits(edits: PendingEdit[]): void {
    for (const edit of edits) {
      if (
        !edit ||
        typeof edit !== 'object' ||
        typeof edit.sourceFile !== 'string' ||
        !edit.sourceFile.trim()
      ) {
        continue;
      }
      const sourceFile = normalizeFilePath(edit.sourceFile);
      if (!sourceFile) continue;
      this.pendingEdits.set(edit.id, {
        ...edit,
        sourceFile,
      });
    }
    this.handlers.onPendingEditsChange?.(this.getPendingEditsByFile());
  }

  replacePendingEditsForPage(pageKey: string | undefined, edits: PendingEdit[]): void {
    const targetPage = (typeof pageKey === 'string' && pageKey.trim()) || 'default';
    for (const [id, existing] of this.pendingEdits.entries()) {
      const existingPage = (typeof existing.pageKey === 'string' && existing.pageKey.trim()) || 'default';
      if (existingPage === targetPage) {
        this.pendingEdits.delete(id);
      }
    }
    for (const edit of edits) {
      if (
        !edit ||
        typeof edit !== 'object' ||
        typeof edit.sourceFile !== 'string' ||
        !edit.sourceFile.trim()
      ) {
        continue;
      }
      const sourceFile = normalizeFilePath(edit.sourceFile);
      if (!sourceFile) continue;
      this.pendingEdits.set(edit.id, {
        ...edit,
        pageKey: edit.pageKey ?? targetPage,
        sourceFile,
      });
    }
    this.handlers.onPendingEditsChange?.(this.getPendingEditsByFile());
  }

  removePendingEdit(editId: string): boolean {
    const removed = this.pendingEdits.delete(editId);
    if (removed) {
      this.handlers.onPendingEditsChange?.(this.getPendingEditsByFile());
    }
    return removed;
  }

  removePendingEdits(editIds: string[]): number {
    let removed = 0;
    for (const id of editIds) {
      if (this.pendingEdits.delete(id)) removed += 1;
    }
    if (removed > 0) {
      this.handlers.onPendingEditsChange?.(this.getPendingEditsByFile());
    }
    return removed;
  }

  broadcast(payload: unknown): number {
    this.pruneDeadSockets();
    const json = JSON.stringify(payload);
    let sent = 0;
    for (const entry of this.tabs.values()) {
      if (entry.socket.isOpen()) {
        entry.socket.send(json);
        sent += 1;
      }
    }
    return sent;
  }

  sendSpotlight(msg: Omit<SpotlightSourceLocationMessage, 'type'>): number {
    return this.broadcast({
      type: 'SPOTLIGHT_SOURCE_LOCATION',
      fileName: normalizeFilePath(msg.fileName),
      lineNumber: msg.lineNumber,
      columnNumber: msg.columnNumber,
      componentName: msg.componentName,
    });
  }

  sendRepoDesignTokens(tokens: DesignToken[], source?: string): number {
    return this.broadcast({
      type: 'SYNC_REPO_DESIGN_TOKENS',
      tokens,
      source,
    });
  }

  sendRepoSkills(skills: RepoSkillPayload[]): number {
    return this.broadcast({
      type: 'SYNC_REPO_SKILLS',
      skills,
    });
  }

  sendCodeAnchors(anchors: CodeDesignAnchor[]): number {
    return this.broadcast({
      type: 'SYNC_CODE_ANCHORS',
      anchors,
    });
  }

  sendResolveCommentPin(vreId: string, commentId: string, resolved: boolean): number {
    for (const [pageKey, pins] of this.commentPinsByPage.entries()) {
      let updated = false;
      const next = pins.map((pin) => {
        if (pin && pin.comment && pin.vreId === vreId && pin.comment.id === commentId) {
          updated = true;
          return { ...pin, comment: { ...pin.comment, resolved } };
        }
        return pin;
      });
      if (updated) {
        this.commentPinsByPage.set(pageKey, next);
      }
    }
    const payload: ResolveCommentPinMessage = {
      type: 'RESOLVE_COMMENT_PIN',
      vreId,
      commentId,
      resolved,
    };
    return this.broadcast(payload);
  }

  handleRawMessage(socket: ProtocolSocket, rawText: string): { handled: boolean; type?: string } {
    let parsed: Record<string, unknown>;
    try {
      const value = JSON.parse(rawText);
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return { handled: false };
      }
      parsed = value as Record<string, unknown>;
    } catch {
      return { handled: false };
    }

    const type = typeof parsed.type === 'string' ? parsed.type : undefined;

    if (type === 'REGISTER_STUDIO') {
      const pageKey = typeof parsed.pageKey === 'string' ? parsed.pageKey : 'default';
      const tabId = parsed.tabId != null ? String(parsed.tabId) : 'default';
      this.registerSocket(socket, pageKey, tabId);
      return { handled: true, type };
    }

    if (type === 'PING') {
      const key = this.socketToKey.get(socket);
      if (key) {
        const entry = this.tabs.get(key);
        if (entry) entry.tab.lastPingAt = Date.now();
      }
      if (socket.isOpen()) {
        socket.send(JSON.stringify({ type: 'PONG', ts: Date.now() }));
      }
      return { handled: true, type };
    }

    if (type === 'SELECT_NODE') {
      const key = this.socketToKey.get(socket);
      const tab = (key ? this.tabs.get(key)?.tab : undefined) ?? {
        socketKey: 'unknown',
        pageKey: 'default',
        tabId: 'default',
        connectedAt: Date.now(),
        lastPingAt: Date.now(),
      };
      const selectMsg: SelectNodeMessage = {
        type: 'SELECT_NODE',
        vreId: String(parsed.vreId ?? ''),
        componentName: String(parsed.componentName ?? 'Component'),
        sourceLocation:
          parsed.sourceLocation && typeof parsed.sourceLocation === 'object'
            ? {
                fileName: normalizeFilePath(
                  String((parsed.sourceLocation as Record<string, unknown>).fileName ?? '')
                ),
                lineNumber: Math.max(
                  1,
                  Number((parsed.sourceLocation as Record<string, unknown>).lineNumber ?? 1) || 1
                ),
                columnNumber:
                  typeof (parsed.sourceLocation as Record<string, unknown>).columnNumber === 'number'
                    ? ((parsed.sourceLocation as Record<string, unknown>).columnNumber as number)
                    : undefined,
              }
            : null,
        fallbackSelector: String(parsed.fallbackSelector ?? ''),
      };
      this.handlers.onSelectNode?.(selectMsg, tab);
      return { handled: true, type };
    }

    if (type === 'PENDING_EDITS_SYNC') {
      const senderKey = this.socketToKey.get(socket);
      const senderPageKey = senderKey ? this.tabs.get(senderKey)?.tab.pageKey : undefined;
      const pageKey =
        typeof parsed.pageKey === 'string' && parsed.pageKey.trim()
          ? parsed.pageKey.trim()
          : senderPageKey || 'default';
      const incoming = Array.isArray(parsed.edits)
        ? (parsed.edits as unknown[]).filter(
            (e): e is PendingEdit =>
              Boolean(e) &&
              typeof e === 'object' &&
              !Array.isArray(e) &&
              typeof (e as Record<string, unknown>).sourceFile === 'string' &&
              Boolean(String((e as Record<string, unknown>).sourceFile).trim())
          )
        : [];
      this.replacePendingEditsForPage(pageKey, incoming);
      return { handled: true, type };
    }

    if (type === 'SYNC_COMMENT_PINS') {
      const senderKey = this.socketToKey.get(socket);
      const senderPageKey = senderKey ? this.tabs.get(senderKey)?.tab.pageKey : undefined;
      const pageKey =
        typeof parsed.pageKey === 'string' && parsed.pageKey.trim()
          ? parsed.pageKey.trim()
          : senderPageKey || 'default';
      const pins = Array.isArray(parsed.pins)
        ? (parsed.pins as unknown[]).filter((p): p is CommentPin => {
            if (!p || typeof p !== 'object' || Array.isArray(p)) return false;
            const rec = p as Record<string, unknown>;
            if (typeof rec.vreId !== 'string' || !rec.vreId.trim()) return false;
            const comment = rec.comment;
            if (!comment || typeof comment !== 'object' || Array.isArray(comment)) return false;
            return typeof (comment as Record<string, unknown>).id === 'string' &&
              Boolean(String((comment as Record<string, unknown>).id).trim());
          })
        : [];
      this.commentPinsByPage.set(pageKey, pins);
      this.handlers.onCommentPinsSync?.(pageKey, pins);
      return { handled: true, type };
    }

    if (type === 'RESOLVE_COMMENT_PIN') {
      const vreId = String(parsed.vreId ?? '');
      const commentId = String(parsed.commentId ?? '');
      const resolved = Boolean(parsed.resolved);
      if (vreId && commentId) {
        for (const [pageKey, pins] of this.commentPinsByPage.entries()) {
          let changed = false;
          const next = pins.map((pin) => {
            if (pin && pin.comment && pin.vreId === vreId && pin.comment.id === commentId) {
              changed = true;
              return { ...pin, comment: { ...pin.comment, resolved } };
            }
            return pin;
          });
          if (changed) {
            this.commentPinsByPage.set(pageKey, next);
          }
        }
        this.handlers.onCommentPinResolved?.({
          type: 'RESOLVE_COMMENT_PIN',
          vreId,
          commentId,
          resolved,
        });
      }
      return { handled: true, type };
    }

    if (type === 'HYBRID_PUSH') {
      const snapshotId =
        typeof parsed.snapshotId === 'string' && parsed.snapshotId.trim()
          ? parsed.snapshotId.trim()
          : `snap-${Date.now().toString(36)}`;
      const modeRaw = typeof parsed.mode === 'string' ? parsed.mode : 'smart';
      const mode: 'smart' | 'direct' | 'agent' =
        modeRaw === 'direct' || modeRaw === 'agent' ? modeRaw : 'smart';
      const directEdits = Array.isArray(parsed.directEdits)
        ? (parsed.directEdits as PendingEdit[]).filter(
            (e) => Boolean(e) && typeof e === 'object' && typeof e.sourceFile === 'string' && Boolean(e.sourceFile.trim())
          )
        : [];
      const agentItems = Array.isArray(parsed.agentItems)
        ? (parsed.agentItems as HybridPushAgentItem[]).filter(
            (a) => Boolean(a) && typeof a === 'object' && typeof a.label === 'string'
          )
        : [];
      const remainderPrompt =
        typeof parsed.remainderPrompt === 'string' ? parsed.remainderPrompt : undefined;
      const rawBranch = typeof parsed.targetBranch === 'string' ? parsed.targetBranch.trim() : '';
      const targetBranch =
        rawBranch && /^[a-zA-Z0-9._/-]{1,100}$/.test(rawBranch) && !rawBranch.includes('..')
          ? rawBranch
          : undefined;
      if (directEdits.length > 0) {
        this.upsertPendingEdits(directEdits);
      }
      const req: HybridPushRequest = {
        type: 'HYBRID_PUSH',
        snapshotId,
        mode,
        directEdits,
        agentItems,
        remainderPrompt,
        targetBranch,
      };
      this.handlers.onHybridPush?.(req, (ack) => {
        if (socket.isOpen()) {
          socket.send(JSON.stringify(ack));
        }
      });
      return { handled: true, type };
    }

    if (type === 'REVERT_PUSH_SNAPSHOT') {
      const snapshotId =
        typeof parsed.snapshotId === 'string' && parsed.snapshotId.trim()
          ? parsed.snapshotId.trim()
          : undefined;
      this.handlers.onRevertPushSnapshot?.({ type: 'REVERT_PUSH_SNAPSHOT', snapshotId }, (ack) => {
        if (socket.isOpen()) {
          socket.send(JSON.stringify(ack));
        }
      });
      return { handled: true, type };
    }

    if (type === 'WRITE_REPO_SKILL') {
      const name = typeof parsed.name === 'string' ? parsed.name.trim() : '';
      const instructions = typeof parsed.instructions === 'string' ? parsed.instructions.trim() : '';
      if (!name || !instructions) {
        if (socket.isOpen()) {
          socket.send(JSON.stringify({ type: 'WRITE_REPO_SKILL_ACK', fileName: '', success: false }));
        }
        return { handled: true, type };
      }
      const rawScope = typeof parsed.scope === 'string' ? parsed.scope : 'style';
      const scope: 'style' | 'structure' | 'audit' =
        rawScope === 'structure' || rawScope === 'audit' ? rawScope : 'style';
      const req: WriteRepoSkillRequest = {
        type: 'WRITE_REPO_SKILL',
        name,
        description: typeof parsed.description === 'string' ? parsed.description : undefined,
        scope,
        trigger: typeof parsed.trigger === 'string' ? parsed.trigger : undefined,
        instructions,
        tokenConstraints: Array.isArray(parsed.tokenConstraints)
          ? parsed.tokenConstraints.map(String).filter(Boolean)
          : undefined,
        autoMatch: Array.isArray(parsed.autoMatch)
          ? parsed.autoMatch.map(String).filter(Boolean)
          : undefined,
      };
      this.handlers.onWriteRepoSkill?.(req, (res) => {
        if (socket.isOpen()) {
          socket.send(JSON.stringify(res));
        }
      });
      return { handled: true, type };
    }

    // Fallback: treat AgentJsonManifest-shaped payloads as pending edits
    if (Array.isArray(parsed.edits)) {
      const edits = parseManifestEdits(parsed);
      if (edits.length > 0) {
        this.upsertPendingEdits(edits);
      }
      return { handled: true, type: type ?? 'MANIFEST' };
    }

    return { handled: false, type };
  }

  ingestHttpManifest(payload: unknown): number {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return 0;
    const edits = parseManifestEdits(payload as Record<string, unknown>);
    if (edits.length > 0) {
      this.upsertPendingEdits(edits);
    }
    return edits.length;
  }
}
