import { IBeatmap } from 'osu-classes';
import { objectEndTime } from '../beatmap/timing';
import { expandSection, Section, TimeSpan } from './expand-section';

export const DEFAULT_LEAD_IN_MS = 2000;
export const DEFAULT_TAIL_MS = 1000;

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

export interface PlanOptions {
  /** Audio before the first object, in ms. Default 2000. */
  leadInMs?: number;
  /** Audio after the last object, in ms. Default 1000. */
  tailMs?: number;
  /** Length of the song, so the audio window never runs past it. Default: no limit. */
  songLengthMs?: number;
  /**
   * Playback rate of the practice map. Lead-in and tail are heard at this rate, so they are
   * multiplied by it here to stay the same length in game. Default 1.
   */
  rate?: number;
}

/** What a cut of a section will contain, without building the new map. */
export interface SectionPlan {
  /** The section that was asked for. */
  requestedSection: Section;
  /** The section actually used, after growing it so sliders/spinners stay whole. */
  section: Section;
  /** True when `section` differs from `requestedSection`. */
  expanded: boolean;
  /** Indexes (into the source hit objects) of the objects that start inside `section`. */
  keptIndexes: number[];
  objectCount: number;
  firstObjectMs: number;
  /** When the last kept object ends. */
  lastObjectEndMs: number;
  /** Audio window to cut, in original song time. */
  audioStartMs: number;
  audioEndMs: number;
}

/** Start and end time of every hit object, in file order. */
export function objectSpans(beatmap: IBeatmap): TimeSpan[] {
  return beatmap.hitObjects.map((object) => ({
    startTime: object.startTime,
    endTime: objectEndTime(beatmap, object),
  }));
}

/**
 * Steps 1-3 of a cut (AGENTS.md section 5): expand the section so objects stay whole, find the
 * objects inside it, and choose the audio window. Cheap enough to run on every timeline drag.
 * @throws CutError `invalid-section` or `empty-section`.
 */
export function planSection(
  spans: readonly TimeSpan[],
  requestedSection: Section,
  options: PlanOptions = {},
): SectionPlan {
  const rate = options.rate ?? 1;
  const leadInMs = Math.max(0, options.leadInMs ?? DEFAULT_LEAD_IN_MS) * rate;
  const tailMs = Math.max(0, options.tailMs ?? DEFAULT_TAIL_MS) * rate;
  const { startMs, endMs } = requestedSection;
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs <= startMs || endMs < 0) {
    throw new CutError('invalid-section', 'The section must end after it starts.');
  }

  const section = expandSection(spans, { startMs: Math.max(0, startMs), endMs });
  const keptIndexes: number[] = [];
  spans.forEach((span, index) => {
    if (span.startTime >= section.startMs && span.startTime <= section.endMs) {
      keptIndexes.push(index);
    }
  });
  if (keptIndexes.length === 0) {
    throw new CutError('empty-section', 'There are no hit objects in this section.');
  }
  const firstObjectMs = spans[keptIndexes[0]].startTime;
  const lastObjectEndMs = Math.max(...keptIndexes.map((i) => spans[i].endTime));

  const audioStartMs = Math.round(Math.max(0, section.startMs - leadInMs));
  const songEnd = options.songLengthMs ?? Number.POSITIVE_INFINITY;
  const audioEndMs = Math.min(songEnd, Math.max(section.endMs, lastObjectEndMs) + tailMs);

  return {
    requestedSection,
    section,
    expanded: section.startMs !== startMs || section.endMs !== endMs,
    keptIndexes,
    objectCount: keptIndexes.length,
    firstObjectMs,
    lastObjectEndMs,
    audioStartMs,
    audioEndMs,
  };
}

/**
 * The `windowMs`-long stretch with the most object starts, beginning at an object.
 * Used as the default selection. Returns null when there are no objects.
 */
export function densestWindow(startTimes: readonly number[], windowMs: number): Section | null {
  const times = [...startTimes].filter(Number.isFinite).sort((a, b) => a - b);
  if (times.length === 0) {
    return null;
  }
  let best = 0;
  let bestCount = 0;
  let end = 0;
  for (let start = 0; start < times.length; start++) {
    while (end < times.length && times[end] <= times[start] + windowMs) {
      end++;
    }
    if (end - start > bestCount) {
      bestCount = end - start;
      best = start;
    }
  }
  return { startMs: times[best], endMs: times[best] + windowMs };
}
