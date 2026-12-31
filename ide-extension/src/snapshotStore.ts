export interface PushSnapshotEntry {
  snapshotId: string;
  timestamp: number;
  /** Map of workspace file path (normalized) -> original UTF-8 content before push. */
  files: Record<string, string>;
}

export const DEFAULT_MAX_SNAPSHOTS = 10;

/**
 * Pure in-memory ring buffer storing original file contents before each Morph push.
 * Keeps up to `maxSnapshots` (default 10) checkpoints keyed by `snapshotId`.
 */
export class PushSnapshotStore {
  private readonly maxSnapshots: number;
  private readonly entries: PushSnapshotEntry[] = [];

  constructor(maxSnapshots = DEFAULT_MAX_SNAPSHOTS) {
    this.maxSnapshots = Math.max(1, Math.floor(maxSnapshots));
  }

  saveSnapshot(
    snapshotId: string,
    files: Record<string, string>,
    timestamp = Date.now()
  ): PushSnapshotEntry {
    const cleanId = snapshotId.trim() || `snap-${timestamp.toString(36)}`;
    const copy: Record<string, string> = {};
    for (const [k, v] of Object.entries(files)) {
      copy[k] = v;
    }

    const existingIdx = this.entries.findIndex((e) => e.snapshotId === cleanId);
    if (existingIdx !== -1) {
      this.entries.splice(existingIdx, 1);
    }

    const entry: PushSnapshotEntry = {
      snapshotId: cleanId,
      timestamp,
      files: copy,
    };
    this.entries.push(entry);

    while (this.entries.length > this.maxSnapshots) {
      this.entries.shift();
    }

    return entry;
  }

  getSnapshot(snapshotId: string): PushSnapshotEntry | undefined {
    return this.entries.find((e) => e.snapshotId === snapshotId);
  }

  getLatest(): PushSnapshotEntry | undefined {
    return this.entries[this.entries.length - 1];
  }

  popSnapshot(snapshotId?: string): PushSnapshotEntry | undefined {
    if (this.entries.length === 0) return undefined;
    if (!snapshotId) {
      return this.entries.pop();
    }
    const idx = this.entries.findIndex((e) => e.snapshotId === snapshotId);
    if (idx === -1) return undefined;
    return this.entries.splice(idx, 1)[0];
  }

  list(): PushSnapshotEntry[] {
    return [...this.entries].reverse();
  }

  size(): number {
    return this.entries.length;
  }

  clear(): void {
    this.entries.length = 0;
  }
}
