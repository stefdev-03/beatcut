import { Beatmap, HitObject, HitType } from 'osu-classes';
import { ParsedBeatmap } from '../beatmap/parse';
import { rewriteHitObjectLine } from '../beatmap/hit-object-lines';
import { serializeBeatmap } from '../beatmap/serialize';
import { isSpinner } from '../beatmap/timing';
import { applySettings, DifficultySettings, readSettings } from '../difficulty/apply-settings';
import { formatRate, settingsAtRate } from '../difficulty/rate';
import { formatClock } from '../time-format';
import { carryTiming } from './carry-timing';
import { Section } from './expand-section';
import { CutError, objectSpans, planSection } from './plan-section';
import {
  shiftBookmarks,
  shiftBreaks,
  shiftControlPoints,
  shiftPreviewTime,
  TimeTransform,
  TimeWindow,
  transformTime,
} from './shift-times';

export type { Section } from './expand-section';
export const PRACTICE_AUDIO_FILENAME = 'practice.wav';
export const PRACTICE_TAG = 'practice';
/** Cut maps are always written in this .osu format version. */
export const OUTPUT_FILE_FORMAT = 14;
/** osu! plays files of format v4 and older 24 ms later than they say. */
export const EARLY_FORMAT_OFFSET_MS = 24;

export interface CutOptions {
  /** Audio before the first object, in ms. Default 2000. */
  leadInMs?: number;
  /** Audio after the last object, in ms. Default 1000. */
  tailMs?: number;
  /** Length of the decoded audio, so the audio window never runs past the song. */
  songLengthMs?: number;
  /**
   * AR / CS / OD / HP to apply, as values at 1x speed (AR and OD are converted for `rate`).
   * Missing values keep the original.
   */
  settings?: Partial<DifficultySettings>;
  /**
   * Playback rate, 1.5 = 1.5x speed. Every time and beat length is divided by it, AR and OD are
   * converted so approach time and hit windows shrink or grow the same way, and lead-in and tail
   * stay as long as asked in game. The audio has to be stretched by the same rate. Default 1.
   */
  rate?: number;
  /** Name of the practice audio file the map plays. Default "practice.wav". */
  audioFileName?: string;
  /** Extra text for the difficulty name, e.g. "AR10 OD9" (see practiceVersion). */
  versionLabel?: string;
}

export interface CutResult {
  /** The new, shifted beatmap (the source beatmap is not changed). */
  beatmap: Beatmap;
  /**
   * Original [HitObjects] lines of the kept objects with shifted times, used by `serializeCut`
   * to keep hitsounds exact. Null if the source lines could not be matched to the objects.
   */
  hitObjectLines: string[] | null;
  /** The section that was asked for. */
  requestedSection: Section;
  /** The section actually used, after growing it so sliders/spinners stay whole. */
  section: Section;
  /** True when `section` differs from `requestedSection`. */
  expanded: boolean;
  /**
   * Audio window to cut, in original song time. Every time in the new map is shifted by
   * -audioStartMs (plus 24 ms for .osu files older than v5).
   */
  audioStartMs: number;
  audioEndMs: number;
  objectCount: number;
  /** Playback rate of the cut map; the audio window must be stretched by it. */
  rate: number;
}

/**
 * Cuts one section out of a beatmap into a new, self-contained practice map
 * (AGENTS.md section 5). Pure: the source is never changed.
 */
export function cutBeatmap(
  source: ParsedBeatmap,
  requestedSection: Section,
  options: CutOptions = {},
): CutResult {
  const { beatmap: original, hitObjectLines } = source;

  // 1-3. Expand the section so sliders and spinners stay whole, keep the objects that start
  // inside it, and choose the audio window (lead-in before, a short tail after the last object).
  const plan = planSection(objectSpans(original), requestedSection, { ...options, rate: options.rate ?? 1 });
  const { section, keptIndexes, firstObjectMs, audioStartMs, audioEndMs } = plan;
  // Every time moves by -audioStartMs. Files older than v5 also get osu!'s 24 ms early-format
  // offset, because the cut map is written as v14, where osu! no longer adds it.
  const formatOffset = original.fileFormat < 5 ? EARLY_FORMAT_OFFSET_MS : 0;
  const rate = options.rate ?? 1;
  if (!(rate > 0) || !Number.isFinite(rate)) {
    throw new RangeError('The rate must be a positive number.');
  }
  const transform: TimeTransform = { shift: formatOffset - audioStartMs, rate };
  const audioWindow: TimeWindow = { startMs: audioStartMs, endMs: audioEndMs };

  // 4. Carry over timing, then 5. shift it.
  const carried = carryTiming(original.controlPoints, { audioStartMs, audioEndMs, firstObjectMs });
  if (!carried) {
    throw new CutError('no-timing', 'This difficulty has no timing points.');
  }

  const beatmap = original.clone();
  beatmap.fileFormat = OUTPUT_FILE_FORMAT;
  beatmap.controlPoints = shiftControlPoints(carried.controlPoints, transform);
  // 8. Difficulty settings.
  // At 1x, settings left out keep the file's exact value (not rounded to 0.1).
  beatmap.difficulty = applySettings(
    original.difficulty,
    rate === 1
      ? (options.settings ?? {})
      : settingsAtRate({ ...readSettings(original.difficulty), ...options.settings }, rate),
  );

  // 3 + 5. Kept objects, shifted, first one starts a new combo.
  beatmap.hitObjects = keptIndexes.map((index, i) =>
    shiftObject(original.hitObjects[index], transform, i === 0),
  );
  for (const object of beatmap.hitObjects) {
    // Recalculate slider lengths/ticks against the new timing.
    object.applyDefaults(beatmap.controlPoints, beatmap.difficulty);
  }

  // 6. Events: breaks inside the section only, no storyboard or video, keep the background.
  beatmap.events.breaks = shiftBreaks(original.events.breaks, section, transform);
  beatmap.events.storyboard = null;
  beatmap.general.previewTime = shiftPreviewTime(original.general.previewTime, audioWindow, transform);
  beatmap.editor.bookmarks = shiftBookmarks(original.editor.bookmarks, audioWindow, transform);

  // 7. Metadata so the export can never overwrite the original map.
  beatmap.metadata.version = practiceVersion(
    original.metadata.version,
    section,
    options.versionLabel,
    rate,
  );
  beatmap.metadata.beatmapId = 0;
  beatmap.metadata.beatmapSetId = -1;
  if (!beatmap.metadata.tags.some((tag) => tag.toLowerCase() === PRACTICE_TAG)) {
    beatmap.metadata.tags = [...beatmap.metadata.tags, PRACTICE_TAG];
  }
  beatmap.general.audioFilename = options.audioFileName ?? PRACTICE_AUDIO_FILENAME;

  return {
    beatmap,
    hitObjectLines: hitObjectLines
      ? keptIndexes.map((index, i) =>
          rewriteHitObjectLine(hitObjectLines[index], {
            startTime: beatmap.hitObjects[i].startTime,
            endTime: endTimeOf(beatmap.hitObjects[i]),
            newCombo: i === 0,
          }),
        )
      : null,
    requestedSection,
    section,
    expanded: plan.expanded,
    audioStartMs,
    audioEndMs,
    objectCount: plan.objectCount,
    rate,
  };
}

/** The `.osu` text of a cut map, with the original hitsound settings of every object. */
export function serializeCut(result: CutResult): string {
  return serializeBeatmap(result.beatmap, result.hitObjectLines);
}

/**
 * "<version> [Practice mm:ss–mm:ss]", with the rate and a label after the range when given:
 * "<version> [Practice mm:ss–mm:ss 1.5x AR10]".
 */
export function practiceVersion(version: string, section: Section, label = '', rate = 1): string {
  const range = `${formatClock(section.startMs)}–${formatClock(section.endMs)}`;
  const extras = [rate !== 1 ? formatRate(rate) : '', label.trim()].filter(Boolean);
  return `${version} [Practice ${[range, ...extras].join(' ')}]`;
}

function shiftObject(object: HitObject, transform: TimeTransform, newCombo: boolean): HitObject {
  const copy = object.clone();
  copy.startTime = transformTime(object.startTime, transform);
  if (isSpinner(copy) && isSpinner(object)) {
    copy.endTime = transformTime(object.endTime, transform);
  }
  if (newCombo) {
    copy.hitType |= HitType.NewCombo;
    if ('isNewCombo' in copy) {
      copy.isNewCombo = true;
    }
  }
  return copy;
}

function endTimeOf(object: HitObject): number | undefined {
  return isSpinner(object) ? object.endTime : undefined;
}
