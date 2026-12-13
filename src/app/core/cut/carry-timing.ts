import {
  ControlPointInfo,
  DifficultyPoint,
  EffectPoint,
  SamplePoint,
  TimingPoint,
} from 'osu-classes';
import { copyControlPoint, copyControlPointsInto } from '../beatmap/control-points';
import { activeGreenPoint, activeRedPoint } from '../beatmap/timing';

export interface CarryTimingWindow {
  audioStartMs: number;
  audioEndMs: number;
  /** Start time of the first kept hit object. */
  firstObjectMs: number;
}

export interface CarriedTiming {
  /** New control points, still in original song time (not shifted yet). */
  controlPoints: ControlPointInfo;
  /** Where the first red point of the cut map sits, in original song time. */
  anchorMs: number;
}

/**
 * Builds the control points of the cut map so tempo, slider speed, kiai and samples stay in sync.
 *
 * 1. Pick an anchor for the first red point, at or before the first kept object:
 *    - if a red point already sits between the audio start and the first object, use it;
 *    - otherwise copy the red point active at the first object onto its own beat grid
 *      (see `chooseGridAnchor`).
 * 2. At the anchor, write the full state active there in the original map: red point, slider
 *    speed (green point listed after the red one), kiai and sample settings.
 * 3. Copy every original control point after the anchor, up to the audio end.
 *
 * Points between the audio start and the anchor are folded into the state at the anchor
 * (a green point before the first red point would be reset by it anyway).
 *
 * Returns null when the map has no red points.
 */
export function carryTiming(
  source: ControlPointInfo,
  window: CarryTimingWindow,
): CarriedTiming | null {
  const { audioStartMs, audioEndMs, firstObjectMs } = window;
  const redInLeadIn = source.timingPoints.find(
    (point) => point.startTime >= audioStartMs && point.startTime <= firstObjectMs,
  );
  const red = redInLeadIn ?? activeRedPoint(source, firstObjectMs);
  if (!red) {
    return null;
  }
  const anchorMs = redInLeadIn
    ? redInLeadIn.startTime
    : chooseGridAnchor(red, audioStartMs, firstObjectMs);

  const target = new ControlPointInfo();
  target.add(copyControlPoint(red), anchorMs);
  const green = activeGreenPoint(source, anchorMs);
  if (green) {
    target.add(copyControlPoint<DifficultyPoint>(green), anchorMs);
  }
  target.add(copyControlPoint<EffectPoint>(source.effectPointAt(anchorMs)), anchorMs);
  target.add(copyControlPoint<SamplePoint>(source.samplePointAt(anchorMs)), anchorMs);

  copyControlPointsInto(target, source, (time) => time > anchorMs && time <= audioEndMs);
  return { controlPoints: target, anchorMs };
}

/**
 * Places a copied red point on the original beat grid of `red`, at or before the first object:
 * 1. the first bar line (beatLength x meter) at or after the audio start, if it is not after the
 *    first object (keeps measures aligned);
 * 2. else the first beat at or after the audio start, if it is not after the first object;
 * 3. else the last beat at or before the audio start (the lead-in is shorter than one beat; this
 *    may end up slightly before 0 in the cut map, which osu! allows).
 * Times are rounded down to whole milliseconds, as .osu timing lines expect.
 */
export function chooseGridAnchor(
  red: TimingPoint,
  audioStartMs: number,
  firstObjectMs: number,
): number {
  const origin = red.startTime;
  const beat = red.beatLength;
  // Grid times like 132634.99999 are really 132635; round them the same way everywhere.
  const toMs = (time: number) => Math.floor(time + 1e-6);
  const gridAtOrAfter = (step: number) =>
    toMs(origin + Math.ceil((audioStartMs - origin) / step - 1e-9) * step);

  const candidates = [gridAtOrAfter(beat * red.timeSignature), gridAtOrAfter(beat)];
  const fits = candidates.find((time) => time <= firstObjectMs);
  if (fits !== undefined) {
    return fits;
  }
  const lastBeatBefore = toMs(origin + Math.floor((audioStartMs - origin) / beat + 1e-9) * beat);
  // Never after the first object, even if rounding put the grid exactly on top of it.
  return Math.min(lastBeatBefore, Math.floor(firstObjectMs));
}
