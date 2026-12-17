import { BeatmapBreakEvent, ControlPointInfo } from 'osu-classes';
import { copyControlPointsInto } from '../beatmap/control-points';

/** A time range, inclusive at both ends. */
export interface TimeWindow {
  startMs: number;
  endMs: number;
}

/**
 * How times of the original map become times of the cut map: moved by `shift` ms, then divided
 * by `rate` (1.5 = 1.5x speed). At a rate other than 1 the result is rounded to whole ms.
 */
export interface TimeTransform {
  shift: number;
  rate: number;
}

export function transformTime(time: number, { shift, rate }: TimeTransform): number {
  return rate === 1 ? time + shift : Math.round((time + shift) / rate);
}

const inside = (time: number, window: TimeWindow) => time >= window.startMs && time <= window.endMs;

/** All control points moved (and beat lengths scaled) by `transform`. New objects; the input is not changed. */
export function shiftControlPoints(source: ControlPointInfo, transform: TimeTransform): ControlPointInfo {
  return copyControlPointsInto(
    new ControlPointInfo(),
    source,
    () => true,
    (time) => transformTime(time, transform),
    transform.rate,
  );
}

/** Breaks that lie fully inside `window`, moved by `transform`. Other breaks are dropped. */
export function shiftBreaks(
  breaks: readonly BeatmapBreakEvent[],
  window: TimeWindow,
  transform: TimeTransform,
): BeatmapBreakEvent[] {
  return breaks
    .filter((b) => inside(b.startTime, window) && inside(b.endTime, window))
    .map(
      (b) =>
        new BeatmapBreakEvent(transformTime(b.startTime, transform), transformTime(b.endTime, transform)),
    );
}

/** Bookmarks inside `window`, moved by `transform`. Other bookmarks are dropped. */
export function shiftBookmarks(
  bookmarks: readonly number[],
  window: TimeWindow,
  transform: TimeTransform,
): number[] {
  return bookmarks.filter((time) => inside(time, window)).map((time) => transformTime(time, transform));
}

/** The preview time moved by `transform` if it lies inside `window`, else 0. */
export function shiftPreviewTime(previewTime: number, window: TimeWindow, transform: TimeTransform): number {
  return inside(previewTime, window) ? transformTime(previewTime, transform) : 0;
}
