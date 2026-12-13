import { BeatmapBreakEvent, ControlPointInfo } from 'osu-classes';
import { copyControlPointsInto } from '../beatmap/control-points';

/** A time range, inclusive at both ends. */
export interface TimeWindow {
  startMs: number;
  endMs: number;
}

const inside = (time: number, window: TimeWindow) => time >= window.startMs && time <= window.endMs;

/** All control points moved by `offset` ms (new objects; the input is not changed). */
export function shiftControlPoints(source: ControlPointInfo, offset: number): ControlPointInfo {
  return copyControlPointsInto(new ControlPointInfo(), source, () => true, offset);
}

/** Breaks that lie fully inside `window`, moved by `offset` ms. Other breaks are dropped. */
export function shiftBreaks(
  breaks: readonly BeatmapBreakEvent[],
  window: TimeWindow,
  offset: number,
): BeatmapBreakEvent[] {
  return breaks
    .filter((b) => inside(b.startTime, window) && inside(b.endTime, window))
    .map((b) => new BeatmapBreakEvent(b.startTime + offset, b.endTime + offset));
}

/** Bookmarks inside `window`, moved by `offset` ms. Other bookmarks are dropped. */
export function shiftBookmarks(
  bookmarks: readonly number[],
  window: TimeWindow,
  offset: number,
): number[] {
  return bookmarks.filter((time) => inside(time, window)).map((time) => time + offset);
}

/** The preview time moved by `offset` ms if it lies inside `window`, else 0. */
export function shiftPreviewTime(previewTime: number, window: TimeWindow, offset: number): number {
  return inside(previewTime, window) ? previewTime + offset : 0;
}
