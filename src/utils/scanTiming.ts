export const SCAN_DURATION_MS = 2000;
export const SCAN_REDUCED_DURATION_MS = 260;

export const SCAN_STAGES = [
  'Sampling palette & surface contrast',
  'Mapping React tree & spacing grid',
  'Extracting assets & layout specs',
] as const;

export function getScanProgress(elapsedMs: number, durationMs = SCAN_DURATION_MS): number {
  if (durationMs <= 0) return 100;
  const clamped = Math.max(0, Math.min(durationMs, elapsedMs));
  return Math.round((clamped / durationMs) * 100);
}

export function getScanStageIndex(elapsedMs: number, durationMs = SCAN_DURATION_MS): number {
  const safeDuration = Math.max(1, durationMs);
  if (elapsedMs >= safeDuration * 0.66) return 2;
  if (elapsedMs >= safeDuration * 0.33) return 1;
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
