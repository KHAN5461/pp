export const SCAN_DURATION_MS = 2000;
export const SCAN_REDUCED_DURATION_MS = 260;

export const SCAN_STAGES = [
  'Sampling palette & surface contrast',
  'Mapping React tree & spacing grid',
  'Extracting assets & layout specs',
] as const;

const SCAN_STAGE_THRESHOLDS_MS = [0, 650, 1320] as const;

export function getScanProgress(elapsedMs: number, durationMs = SCAN_DURATION_MS): number {
  if (durationMs <= 0) return 100;
  const clamped = Math.max(0, Math.min(durationMs, elapsedMs));
  return Math.round((clamped / durationMs) * 100);
}

export function getScanStageIndex(elapsedMs: number): number {
  if (elapsedMs >= SCAN_STAGE_THRESHOLDS_MS[2]) return 2;
  if (elapsedMs >= SCAN_STAGE_THRESHOLDS_MS[1]) return 1;
  return 0;
}

export function getRevealedRegionCount(
  elapsedMs: number,
  totalRegions: number,
  durationMs = SCAN_DURATION_MS
): number {
  if (totalRegions <= 0) return 0;
  if (elapsedMs <= 0) return 0;
  const ratio = Math.min(1, elapsedMs / Math.max(1, durationMs * 0.88));
  return Math.min(totalRegions, Math.max(1, Math.ceil(ratio * totalRegions)));
}
