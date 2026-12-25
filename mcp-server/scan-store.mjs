import fs from 'fs';
import path from 'path';

export function computeScanDiff(prev, curr) {
  if (!prev || !curr) return null;
  return {
    scoreDelta: (curr.score ?? 0) - (prev.score ?? 0),
    contrastPassDelta: (curr.contrastPassCount ?? 0) - (prev.contrastPassCount ?? 0),
    overflowDelta: (curr.overflowCount ?? 0) - (prev.overflowCount ?? 0),
    issueCountDelta: (curr.auditIssues?.length ?? 0) - (prev.auditIssues?.length ?? 0),
    previousScannedAt: prev.scannedAt ?? null,
  };
}

export function createScanStore(scansFile = path.join(process.cwd(), '.morph', 'scans.json'), maxPerPage = 10) {
  /** @type {Map<string, any[]>} */
  const scanHistory = new Map();

  try {
    if (fs.existsSync(scansFile)) {
      const raw = JSON.parse(fs.readFileSync(scansFile, 'utf8'));
      if (raw && typeof raw === 'object') {
        for (const [k, val] of Object.entries(raw)) {
          if (Array.isArray(val)) {
            scanHistory.set(k, val.slice(-maxPerPage));
          }
        }
      }
    }
  } catch {
    // Start with empty scan history if file unreadable
  }

  function persist() {
    try {
      fs.mkdirSync(path.dirname(scansFile), { recursive: true });
      const obj = Object.fromEntries(scanHistory.entries());
      fs.writeFileSync(scansFile, JSON.stringify(obj, null, 2), 'utf8');
    } catch {
      // Non-fatal in read-only directories
    }
  }

  function save(pageKey, payload) {
    const list = scanHistory.get(pageKey) || [];
    const prev = list.length > 0 ? list[list.length - 1] : null;
    const entry = {
      ...payload,
      pageKey,
      scannedAt: payload?.scannedAt || Date.now(),
    };
    const diff = computeScanDiff(prev, entry);
    list.push(entry);
    if (list.length > maxPerPage) list.splice(0, list.length - maxPerPage);
    scanHistory.set(pageKey, list);
    persist();
    return { entry, diff, historyCount: list.length };
  }

  function get(pageKey) {
    const list = (pageKey && scanHistory.get(pageKey)) || [];
    const latest = list.length > 0 ? list[list.length - 1] : null;
    const prev = list.length > 1 ? list[list.length - 2] : null;
    return {
      list,
      latest,
      prev,
      diff: computeScanDiff(prev, latest),
    };
  }

  return { save, get, computeScanDiff };
}
