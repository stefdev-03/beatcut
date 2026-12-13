import { Beatmap, HitObject, HitType } from 'osu-classes';
import { ParsedBeatmap } from '../beatmap/parse';
import { rewriteHitObjectLine } from '../beatmap/hit-object-lines';
import { serializeBeatmap } from '../beatmap/serialize';
import { isSpinner, objectEndTime } from '../beatmap/timing';
import { applySettings, DifficultySettings } from '../difficulty/apply-settings';
import { formatClock } from '../time-format';
import { carryTiming } from './carry-timing';
import { expandSection, Section } from './expand-section';
import {
  shiftBookmarks,
  shiftBreaks,
  shiftControlPoints,
  shiftPreviewTime,
  TimeWindow,
} from './shift-times';

export type { Section } from './expand-section';

export const DEFAULT_LEAD_IN_MS = 2000;
export const DEFAULT_TAIL_MS = 1000;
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
  /** Audio file name written into the new map. Default "practice.wav". */
  audioFilename?: string;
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

export type CutErrorCode = 'invalid-section' | 'empty-section' | 'no-timing';

export class CutError extends Error {
  constructor(
    readonly code: CutErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'CutError';
  }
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
  const leadInMs = Math.max(0, options.leadInMs ?? DEFAULT_LEAD_IN_MS);
  const tailMs = Math.max(0, options.tailMs ?? DEFAULT_TAIL_MS);
  validateSection(requestedSection);

  // 1. Expand the section so sliders and spinners stay whole.
  const spans = original.hitObjects.map((object) => ({
    startTime: object.startTime,
    endTime: objectEndTime(original, object),
  }));
  const section = expandSection(spans, {
    startMs: Math.max(0, requestedSection.startMs),
    endMs: requestedSection.endMs,
  });

  // 3. Keep objects that start inside the section.
  const keptIndexes = original.hitObjects
    .map((object, index) => ({ object, index }))
    .filter(
      ({ object }) => object.startTime >= section.startMs && object.startTime <= section.endMs,
    )
    .map(({ index }) => index);
  if (keptIndexes.length === 0) {
    throw new CutError('empty-section', 'There are no hit objects in this section.');
  }
  const firstObjectMs = original.hitObjects[keptIndexes[0]].startTime;
  const lastObjectEndMs = Math.max(...keptIndexes.map((i) => spans[i].endTime));

  // 2. Audio window: lead-in before the section, a short tail after the last object.
  const audioStartMs = Math.round(Math.max(0, section.startMs - leadInMs));
  const songEnd = options.songLengthMs ?? Number.POSITIVE_INFINITY;
  const audioEndMs = Math.min(songEnd, Math.max(section.endMs, lastObjectEndMs) + tailMs);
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
  beatmap.metadata.version = practiceVersion(original.metadata.version, section);
  beatmap.metadata.beatmapId = 0;
  beatmap.metadata.beatmapSetId = -1;
  if (!beatmap.metadata.tags.some((tag) => tag.toLowerCase() === PRACTICE_TAG)) {
    beatmap.metadata.tags = [...beatmap.metadata.tags, PRACTICE_TAG];
  }
  beatmap.general.audioFilename = options.audioFilename ?? PRACTICE_AUDIO_FILENAME;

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
    expanded:
      section.startMs !== requestedSection.startMs || section.endMs !== requestedSection.endMs,
    audioStartMs,
    audioEndMs,
    objectCount: keptIndexes.length,
  };
}

/** The `.osu` text of a cut map, with the original hitsound settings of every object. */
export function serializeCut(result: CutResult): string {
  return serializeBeatmap(result.beatmap, result.hitObjectLines);
}

/** "<version> [Practice mm:ss–mm:ss]" */
export function practiceVersion(version: string, section: Section): string {
  return `${version} [Practice ${formatClock(section.startMs)}–${formatClock(section.endMs)}]`;
}

function validateSection({ startMs, endMs }: Section): void {
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || endMs < 0) {
    throw new CutError('invalid-section', 'The section must end after it starts.');
  }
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
