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

const BUG_BOT_KEY = '__morph_bugbot_reports';

export function createScanStore(scansFile = path.join(process.cwd(), '.morph', 'scans.json'), maxPerPage = 10) {
  /** @type {Map<string, any[]>} */
  const scanHistory = new Map();
  /** @type {Map<string, any>} */
  const bugBotReports = new Map();

  try {
    if (fs.existsSync(scansFile)) {
      const raw = JSON.parse(fs.readFileSync(scansFile, 'utf8'));
      if (raw && typeof raw === 'object') {
        for (const [k, val] of Object.entries(raw)) {
          if (k === BUG_BOT_KEY && val && typeof val === 'object' && !Array.isArray(val)) {
            for (const [pk, rep] of Object.entries(val)) {
              if (rep && typeof rep === 'object') bugBotReports.set(pk, rep);
            }
          } else if (Array.isArray(val)) {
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
      if (bugBotReports.size > 0) {
        obj[BUG_BOT_KEY] = Object.fromEntries(bugBotReports.entries());
      }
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
      bugBot: pageKey ? bugBotReports.get(pageKey) || null : null,
    };
  }

  function saveBugBotReport(pageKey, report) {
    const key = pageKey || 'default';
    const prev = bugBotReports.get(key) || null;
    const score = typeof report?.score === 'number' ? report.score : 100;
    const previousScore = typeof report?.previousScore === 'number'
      ? report.previousScore
      : typeof prev?.score === 'number'
        ? prev.score
        : undefined;
    const enriched = {
      ...report,
      pageKey: key,
      score,
      previousScore,
      delta: previousScore !== undefined ? score - previousScore : undefined,
      savedAt: Date.now(),
    };
    bugBotReports.set(key, enriched);
    persist();
    return enriched;
  }

  function getBugBotReport(pageKey) {
    if (pageKey && bugBotReports.has(pageKey)) return bugBotReports.get(pageKey);
    if (!pageKey) {
      let latest = null;
      for (const rep of bugBotReports.values()) {
        if (!latest || (rep.savedAt || 0) >= (latest.savedAt || 0)) latest = rep;
      }
      return latest;
    }
    return null;
  }

  return { save, get, saveBugBotReport, getBugBotReport, computeScanDiff };
}
