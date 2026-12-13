import { HitType, IHitObject } from 'osu-classes';

/*
 * The original [HitObjects] lines are kept so exports reproduce hitsounds exactly
 * (osu-parsers' encoder loses some sample settings). Only the time fields are rewritten.
 *
 * Line format: x,y,time,type,hitSound,objectParams...,hitSample
 * - field 2: start time
 * - field 3: type bits (4 = new combo)
 * - field 5: spinner end time
 */

const TIME_FIELD = 2;
const TYPE_FIELD = 3;
const SPINNER_END_FIELD = 5;

interface RawLine {
  text: string;
  x: number;
  y: number;
  time: number;
  type: number;
}

/** What is needed to recognise the line a decoded object came from. */
type DecodedObject = IHitObject & { startX: number; startY: number };

/**
 * Reads the [HitObjects] lines of a .osu file and matches them to the decoded objects.
 *
 * osu-parsers sorts objects by time (stable sort) and silently drops lines it cannot parse
 * (for example extreme coordinates in some experimental maps), so lines are matched by
 * walking both lists in time order and skipping raw lines that have no decoded object.
 * A line matches an object when start time, type bits and position are equal.
 *
 * Returns one line per object, in the same order as `objects`, or null when some object has
 * no matching line (callers then fall back to the library's encoder).
 */
export function readHitObjectLines(
  text: string,
  objects: readonly DecodedObject[],
): string[] | null {
  const raw = sectionLines(text, 'HitObjects')
    .map(toRawLine)
    .filter((line): line is RawLine => line !== null)
    .sort((a, b) => a.time - b.time);

  const result: string[] = [];
  let next = 0;
  for (const object of objects) {
    while (next < raw.length && !matches(raw[next], object)) {
      next++;
    }
    if (next === raw.length) {
      return null;
    }
    result.push(raw[next].text);
    next++;
  }
  return result;
}

function matches(line: RawLine, object: DecodedObject): boolean {
  return (
    Math.abs(line.time - object.startTime) < 1e-6 &&
    line.type === object.hitType &&
    line.x === object.startX &&
    line.y === object.startY
  );
}

export interface HitObjectLineChanges {
  startTime: number;
  /** Spinner end time; ignored for other objects. */
  endTime?: number;
  newCombo?: boolean;
}

/** Rewrites the time fields (and optionally the new-combo bit) of one hit object line. */
export function rewriteHitObjectLine(line: string, changes: HitObjectLineChanges): string {
  const fields = line.split(',');
  fields[TIME_FIELD] = formatTime(changes.startTime);
  const type = Number.parseInt(fields[TYPE_FIELD], 10);
  if (changes.newCombo) {
    fields[TYPE_FIELD] = String(type | HitType.NewCombo);
  }
  if (type & HitType.Spinner && changes.endTime !== undefined) {
    fields[SPINNER_END_FIELD] = formatTime(changes.endTime);
  }
  return fields.join(',');
}

/** Hit object times are whole milliseconds in .osu files. */
function formatTime(ms: number): string {
  return String(Math.round(ms));
}

/** Data lines of one section, preprocessed the way osu-parsers does it. */
function sectionLines(text: string, section: string): string[] {
  const result: string[] = [];
  let inSection = false;
  for (const rawLine of text.split(/\r?\n/)) {
    const commentAt = rawLine.indexOf('//');
    const line = (commentAt > 0 ? rawLine.substring(0, commentAt) : rawLine).trimEnd();
    if (!line || line.startsWith('//')) {
      continue;
    }
    const header = /^\[(\w+)\]$/.exec(line.trim());
    if (header) {
      inSection = header[1] === section;
      continue;
    }
    if (inSection) {
      result.push(line);
    }
  }
  return result;
}

function toRawLine(text: string): RawLine | null {
  const fields = text.split(',');
  const values = {
    x: Number.parseInt(fields[0], 10),
    y: Number.parseInt(fields[1], 10),
    time: Number.parseFloat(fields[TIME_FIELD]),
    type: Number.parseInt(fields[TYPE_FIELD], 10),
  };
  return Object.values(values).every(Number.isFinite) ? { text, ...values } : null;
}
