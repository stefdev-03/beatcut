import {
  ControlPointInfo,
  DifficultyPoint,
  IHitObject,
  HitType,
  IBeatmap,
  TimingPoint,
} from 'osu-classes';
import { SlidableObject, SpinnableObject } from 'osu-parsers';

/*
 * How osu-parsers models the .osu [TimingPoints] section:
 * - a red (uninherited) line becomes a TimingPoint (beatLength, timeSignature),
 * - a green (inherited) line becomes a DifficultyPoint (sliderVelocity),
 * - kiai and sample settings live in separate EffectPoint / SamplePoint lists.
 * All lists are sorted by time.
 */

/** Returns the last item with startTime <= t, or null. Items must be sorted by startTime. */
function lastAtOrBefore<T extends { startTime: number }>(
  points: readonly T[],
  t: number,
): T | null {
  let low = 0;
  let high = points.length - 1;
  let found: T | null = null;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (points[mid].startTime <= t) {
      found = points[mid];
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}

/**
 * The red point active at time t. Before the first red point, the first one applies.
 * Returns null only if the map has no red points at all.
 */
export function activeRedPoint(controlPoints: ControlPointInfo, t: number): TimingPoint | null {
  const points = controlPoints.timingPoints;
  return lastAtOrBefore(points, t) ?? points[0] ?? null;
}

/**
 * The green point active at time t, or null if none applies.
 * A red point resets slider speed, so a green point only counts if it is at or after
 * the active red point (a green point at the same time as the red point counts).
 */
export function activeGreenPoint(
  controlPoints: ControlPointInfo,
  t: number,
): DifficultyPoint | null {
  const green = lastAtOrBefore(controlPoints.difficultyPoints, t);
  if (!green) {
    return null;
  }
  const red = lastAtOrBefore(controlPoints.timingPoints, t);
  return red && green.startTime < red.startTime ? null : green;
}

/** Slider velocity multiplier at time t (1 when no green point applies). */
export function sliderVelocityAt(controlPoints: ControlPointInfo, t: number): number {
  return activeGreenPoint(controlPoints, t)?.sliderVelocity ?? 1;
}

/** Beat length (ms per beat) at time t. Falls back to osu!'s 1000 ms when there is no red point. */
export function beatLengthAt(controlPoints: ControlPointInfo, t: number): number {
  return activeRedPoint(controlPoints, t)?.beatLength ?? TimingPoint.DEFAULT_BEAT_LENGTH;
}

export interface SliderDurationInput {
  /** Pixel length from the .osu file. */
  length: number;
  /** Number of slides (repeats + 1). */
  slides: number;
  sliderMultiplier: number;
  beatLength: number;
  sliderVelocity: number;
}

/** Slider duration = length / (SliderMultiplier * 100 * SV) * beatLength * slides. */
export function sliderDuration(input: SliderDurationInput): number {
  const { length, slides, sliderMultiplier, beatLength, sliderVelocity } = input;
  return (length / (sliderMultiplier * 100 * sliderVelocity)) * beatLength * slides;
}

export function isSlider(object: IHitObject): object is SlidableObject {
  return (object.hitType & HitType.Slider) !== 0 && object instanceof SlidableObject;
}

export function isSpinner(object: IHitObject): object is SpinnableObject {
  return (object.hitType & HitType.Spinner) !== 0 && object instanceof SpinnableObject;
}

/** Slider duration computed from the map's own timing (not the library's cached value). */
export function sliderDurationFor(beatmap: IBeatmap, slider: SlidableObject): number {
  const t = slider.startTime;
  return sliderDuration({
    length: slider.path.expectedDistance,
    slides: slider.repeats + 1,
    sliderMultiplier: beatmap.difficulty.sliderMultiplier,
    beatLength: beatLengthAt(beatmap.controlPoints, t),
    sliderVelocity: sliderVelocityAt(beatmap.controlPoints, t),
  });
}

/** When an object ends: circles at their start, sliders after their duration, spinners at endTime. */
export function objectEndTime(beatmap: IBeatmap, object: IHitObject): number {
  if (isSlider(object)) {
    return object.startTime + sliderDurationFor(beatmap, object);
  }
  if (isSpinner(object)) {
    return object.endTime;
  }
  return object.startTime;
}

/** Time the last object ends, or 0 for an empty map. */
export function lastObjectEndTime(beatmap: IBeatmap): number {
  return beatmap.hitObjects.reduce(
    (end, object) => Math.max(end, objectEndTime(beatmap, object)),
    0,
  );
}
