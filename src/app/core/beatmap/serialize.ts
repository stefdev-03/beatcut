import {
  ControlPointInfo,
  ControlPointType,
  EffectType,
  IBeatmap,
  SampleSet,
  TimeSignature,
} from 'osu-classes';
import { BeatmapEncoder } from 'osu-parsers';
import { activeGreenPoint, activeRedPoint } from './timing';

/**
 * Encodes a beatmap back into `.osu` text with osu-parsers, with two fixes:
 *
 * 1. The [TimingPoints] section is written by `encodeTimingPoints` below. osu-parsers 4.1.7
 *    keeps the "last SV / kiai / sample" state of its timing point encoder in static fields
 *    that are never reset, so encoding one map can leak slider speed, kiai or volume into
 *    the next map it encodes.
 * 2. An empty `Bookmarks:` line is dropped (osu-parsers reads it back as a bookmark at 0).
 *
 * Known remaining difference (see parse.spec.ts): some hit object sample settings are not
 * kept exactly (custom sample index, slider edge addition sets, slider default sample set).
 */
export function serializeBeatmap(beatmap: IBeatmap): string {
  const lines = new BeatmapEncoder().encodeToString(beatmap).split(/\r?\n/);
  const withTiming = replaceSection(
    lines,
    'TimingPoints',
    encodeTimingPoints(beatmap.controlPoints),
  );
  return withTiming.filter((line) => line.trim() !== 'Bookmarks:').join('\n');
}

/**
 * Writes .osu timing lines: `time,beatLength,meter,sampleSet,sampleIndex,volume,uninherited,effects`.
 * - A group with a red point gets a red line.
 * - A green line follows when the group sets slider speed (other than the reset to x1 that a
 *   red point already does), or when a group without a red point changes kiai or samples.
 */
export function encodeTimingPoints(controlPoints: ControlPointInfo): string[] {
  const lines: string[] = [];
  for (const group of controlPoints.groups) {
    const time = group.startTime;
    const types = new Set(group.controlPoints.map((point) => point.pointType));
    const hasRed = types.has(ControlPointType.TimingPoint);
    const red = activeRedPoint(controlPoints, time);
    const sample = controlPoints.samplePointAt(time);
    const effect = controlPoints.effectPointAt(time);
    const shared = [
      SampleSet[sample.sampleSet as keyof typeof SampleSet] ?? SampleSet.None,
      sample.customIndex,
      sample.volume,
    ];
    const effects =
      (effect.kiai ? EffectType.Kiai : EffectType.None) |
      (effect.omitFirstBarLine ? EffectType.OmitFirstBarLine : EffectType.None);

    if (hasRed && red) {
      lines.push(
        [time, red.beatLengthUnlimited, red.timeSignature, ...shared, 1, effects].join(','),
      );
    }

    const greenPoint = group.controlPoints.find(
      (point) => point.pointType === ControlPointType.DifficultyPoint,
    );
    // The unclamped value keeps the file's own number (osu-parsers clamps SV to 0.1-10).
    const sv = activeGreenPoint(controlPoints, time)?.sliderVelocityUnlimited ?? 1;
    const needsGreen = hasRed ? greenPoint !== undefined && sv !== 1 : types.size > 0;
    if (needsGreen) {
      const meter = red?.timeSignature ?? TimeSignature.SimpleQuadruple;
      lines.push([time, -100 / sv, meter, ...shared, 0, effects].join(','));
    }
  }
  return lines;
}

/** Replaces the body of `[name]` (up to the next section header) with `body`. */
function replaceSection(lines: string[], name: string, body: string[]): string[] {
  const start = lines.findIndex((line) => line.trim() === `[${name}]`);
  if (start === -1) {
    return lines;
  }
  let end = start + 1;
  while (end < lines.length && !lines[end].trim().startsWith('[')) {
    end++;
  }
  return [...lines.slice(0, start + 1), ...body, '', ...lines.slice(end)];
}
