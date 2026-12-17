import {
  ControlPoint,
  ControlPointInfo,
  DifficultyPoint,
  EffectPoint,
  SamplePoint,
  TimingPoint,
} from 'osu-classes';

/** A detached copy of a control point (same settings, no group), so the source map is never touched. */
export function copyControlPoint<T extends ControlPoint>(point: T): T;
export function copyControlPoint(point: ControlPoint): ControlPoint {
  if (point instanceof TimingPoint) {
    const copy = new TimingPoint();
    copy.beatLengthUnlimited = point.beatLengthUnlimited;
    copy.timeSignature = point.timeSignature;
    return copy;
  }
  if (point instanceof DifficultyPoint) {
    const copy = new DifficultyPoint();
    copy.sliderVelocityUnlimited = point.sliderVelocityUnlimited;
    copy.generateTicks = point.generateTicks;
    copy.isLegacy = point.isLegacy;
    copy.bpmMultiplier = point.bpmMultiplier;
    return copy;
  }
  if (point instanceof EffectPoint) {
    const copy = new EffectPoint();
    copy.kiai = point.kiai;
    copy.omitFirstBarLine = point.omitFirstBarLine;
    copy.scrollSpeedUnlimited = point.scrollSpeedUnlimited;
    return copy;
  }
  if (point instanceof SamplePoint) {
    const copy = new SamplePoint();
    copy.sampleSet = point.sampleSet;
    copy.customIndex = point.customIndex;
    copy.volume = point.volume;
    return copy;
  }
  throw new TypeError('Unknown control point type.');
}

/**
 * Copies every control point whose time passes `include` into `target`, at `moveTime(time)`.
 * `rate` divides red point beat lengths (a map sped up 1.5x has beats 1.5x shorter).
 * Points are added in time order; the library drops ones that change nothing.
 */
export function copyControlPointsInto(
  target: ControlPointInfo,
  source: ControlPointInfo,
  include: (time: number) => boolean,
  moveTime: (time: number) => number = (time) => time,
  rate = 1,
): ControlPointInfo {
  for (const group of source.groups) {
    if (!include(group.startTime)) {
      continue;
    }
    for (const point of group.controlPoints) {
      const copy = copyControlPoint(point);
      if (copy instanceof TimingPoint && rate !== 1) {
        copy.beatLengthUnlimited /= rate;
      }
      target.add(copy, moveTime(group.startTime));
    }
  }
  return target;
}
