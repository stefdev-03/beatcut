import { Beatmap, HitObject, HitType } from 'osu-classes';
import { ParsedBeatmap } from '../beatmap/parse';
import { rewriteHitObjectLine } from '../beatmap/hit-object-lines';
import { serializeBeatmap } from '../beatmap/serialize';
import { isSpinner } from '../beatmap/timing';
import { applySettings, DifficultySettings } from '../difficulty/apply-settings';
import { formatClock } from '../time-format';
import { carryTiming } from './carry-timing';
import { Section } from './expand-section';
import { CutError, objectSpans, planSection } from './plan-section';
import {
  shiftBookmarks,
  shiftBreaks,
  shiftControlPoints,
  shiftPreviewTime,
  TimeWindow,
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
  /** AR / CS / OD / HP to apply. Missing values keep the original. */
  settings?: Partial<DifficultySettings>;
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
  const plan = planSection(objectSpans(original), requestedSection, options);
  const { section, keptIndexes, firstObjectMs, audioStartMs, audioEndMs } = plan;
  // Every time moves by -audioStartMs. Files older than v5 also get osu!'s 24 ms early-format
  // offset, because the cut map is written as v14, where osu! no longer adds it.
  const formatOffset = original.fileFormat < 5 ? EARLY_FORMAT_OFFSET_MS : 0;
  const shift = formatOffset - audioStartMs;
  const audioWindow: TimeWindow = { startMs: audioStartMs, endMs: audioEndMs };

  // 4. Carry over timing, then 5. shift it.
  const carried = carryTiming(original.controlPoints, { audioStartMs, audioEndMs, firstObjectMs });
  if (!carried) {
    throw new CutError('no-timing', 'This difficulty has no timing points.');
  }

  const beatmap = original.clone();
  beatmap.fileFormat = OUTPUT_FILE_FORMAT;
  beatmap.controlPoints = shiftControlPoints(carried.controlPoints, shift);
  // 8. Difficulty settings.
  beatmap.difficulty = applySettings(original.difficulty, options.settings ?? {});

  // 3 + 5. Kept objects, shifted, first one starts a new combo.
  beatmap.hitObjects = keptIndexes.map((index, i) =>
    shiftObject(original.hitObjects[index], shift, i === 0),
  );
  for (const object of beatmap.hitObjects) {
    // Recalculate slider lengths/ticks against the new timing.
    object.applyDefaults(beatmap.controlPoints, beatmap.difficulty);
  }

  // 6. Events: breaks inside the section only, no storyboard or video, keep the background.
  beatmap.events.breaks = shiftBreaks(original.events.breaks, section, shift);
  beatmap.events.storyboard = null;
  beatmap.general.previewTime = shiftPreviewTime(original.general.previewTime, audioWindow, shift);
  beatmap.editor.bookmarks = shiftBookmarks(original.editor.bookmarks, audioWindow, shift);

  // 7. Metadata so the export can never overwrite the original map.
  beatmap.metadata.version = practiceVersion(original.metadata.version, section, options.versionLabel);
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
  };
}

/** The `.osu` text of a cut map, with the original hitsound settings of every object. */
export function serializeCut(result: CutResult): string {
  return serializeBeatmap(result.beatmap, result.hitObjectLines);
}

/** "<version> [Practice mm:ss–mm:ss]", or "<version> [Practice mm:ss–mm:ss <label>]". */
export function practiceVersion(version: string, section: Section, label = ''): string {
  const range = `${formatClock(section.startMs)}–${formatClock(section.endMs)}`;
  return `${version} [Practice ${range}${label.trim() ? ` ${label.trim()}` : ''}]`;
}

function shiftObject(object: HitObject, shift: number, newCombo: boolean): HitObject {
  const copy = object.clone();
  copy.startTime = object.startTime + shift;
  if (isSpinner(copy) && isSpinner(object)) {
    copy.endTime = object.endTime + shift;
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
