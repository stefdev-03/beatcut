export interface TimeSpan {
  startTime: number;
  endTime: number;
}

export interface Section {
  startMs: number;
  endMs: number;
}

/**
 * Grows a section so no slider or spinner is cut in half:
 * - an object that starts before `startMs` and is still going at `startMs` moves the start back
 *   to its start time;
 * - an object that starts at or before `endMs` and ends after it moves the end forward to its
 *   end time.
 * Repeats until nothing changes (moving one edge can catch another object).
 */
export function expandSection(spans: readonly TimeSpan[], section: Section): Section {
  let { startMs, endMs } = section;
  let changed = true;
  while (changed) {
    changed = false;
    for (const { startTime, endTime } of spans) {
      if (startTime < startMs && endTime > startMs) {
        startMs = startTime;
        changed = true;
      }
      if (startTime <= endMs && endTime > endMs) {
        endMs = endTime;
        changed = true;
      }
    }
  }
  return { startMs, endMs };
}
