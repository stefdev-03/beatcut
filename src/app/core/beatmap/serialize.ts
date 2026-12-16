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
 * Encodes a beatmap back into `.osu` text with osu-parsers, with four fixes:
 *
 * 1. The [TimingPoints] section is written by `encodeTimingPoints` below. osu-parsers 4.1.7
 *    keeps the "last SV / kiai / sample" state of its timing point encoder in static fields
 *    that are never reset, so encoding one map can leak slider speed, kiai or volume into
 *    the next map it encodes.
 * 2. An empty `Bookmarks:` line is dropped (osu-parsers reads it back as a bookmark at 0).
 * 3. When `hitObjectLines` is given, it becomes the [HitObjects] section as-is. osu-parsers
 *    loses some hit object sample settings (custom sample index, slider edge addition sets,
 *    slider default sample set), so callers that have the original lines (see
 *    `parseBeatmapSource`) pass them here to keep hitsounds exactly as the mapper set them.
 * 4. [Difficulty] values are written cleanly: osu-parsers stores them as 32-bit floats, so
 *    CS 3.3 would otherwise be written as `CircleSize:3.299999952316284`.
 */
export function serializeBeatmap(
  beatmap: IBeatmap,
  hitObjectLines: readonly string[] | null = null,
): string {
  let lines = new BeatmapEncoder().encodeToString(beatmap).split(/\r?\n/);
  lines = replaceSection(lines, 'TimingPoints', encodeTimingPoints(beatmap.controlPoints));
  if (hitObjectLines) {
    lines = replaceSection(lines, 'HitObjects', [...hitObjectLines]);
  }
  return lines
    .filter((line) => line.trim() !== 'Bookmarks:')
    .map(cleanDifficultyLine)
    .join('\n');
}

const DIFFICULTY_LINE =
  /^(HPDrainRate|CircleSize|OverallDifficulty|ApproachRate|SliderMultiplier|SliderTickRate):(.+)$/;

function cleanDifficultyLine(line: string): string {
  const match = DIFFICULTY_LINE.exec(line);
  const value = match ? Number(match[2]) : Number.NaN;
  return match && Number.isFinite(value) ? `${match[1]}:${cleanFloat(value)}` : line;
}

/** The shortest decimal that is the same 32-bit float (3.299999952316284 -> 3.3). */
export function cleanFloat(value: number): number {
  return Number(Math.fround(value).toPrecision(7));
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
