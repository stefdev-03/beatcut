/**
 * Counts objects per time bin for the timeline graph.
 * Bin i covers [i * durationMs / binCount, (i + 1) * durationMs / binCount).
 * Times before 0 count in the first bin, times at or after durationMs in the last bin.
 */
export function densityBins(
  startTimes: readonly number[],
  durationMs: number,
  binCount: number,
): number[] {
  const count = Math.max(0, Math.floor(binCount));
  const bins = new Array<number>(count).fill(0);
  if (count === 0 || !(durationMs > 0)) {
    return bins;
  }
  for (const time of startTimes) {
    if (Number.isNaN(time)) {
      continue;
    }
    const index = Math.floor((time / durationMs) * count);
    bins[Math.min(count - 1, Math.max(0, index))]++;
  }
  return bins;
}
