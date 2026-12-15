import { unzipSync } from 'fflate';
import { Beatmap } from 'osu-classes';
import { parseBeatmapBytes } from '../beatmap/parse';
import { lastObjectEndTime } from '../beatmap/timing';

/** osu!standard. Other modes (taiko 1, catch 2, mania 3) are skipped. */
export const STANDARD_MODE = 0;

export type OszErrorCode = 'not-a-zip' | 'no-osu-files' | 'no-standard-difficulties';

export class OszReadError extends Error {
  constructor(
    readonly code: OszErrorCode,
    message: string,
  ) {
    super(message);
    this.name = 'OszReadError';
  }
}

/** Raw archive contents, keyed by the path stored in the archive. */
export type OszFiles = Readonly<Record<string, Uint8Array>>;

export interface DifficultySummary {
  /** Path of the .osu file inside the archive. */
  fileName: string;
  title: string;
  artist: string;
  creator: string;
  /** Difficulty name. */
  version: string;
  beatmapId: number;
  beatmapSetId: number;
  objectCount: number;
  /** When the last hit object ends, in ms from the start of the audio. */
  lengthMs: number;
  /** Archive path of the audio file, or null if the archive does not contain it. */
  audioFile: string | null;
  /** Archive path of the background image, or null if none is set or it is missing. */
  backgroundFile: string | null;
}

export type SkipReason = 'not-standard' | 'parse-error';

export interface SkippedDifficulty {
  fileName: string;
  reason: SkipReason;
}

export interface OszContents {
  files: OszFiles;
  /** osu!standard difficulties, sorted by object count (a rough difficulty order). */
  difficulties: DifficultySummary[];
  /** .osu files that were left out, and why. */
  skipped: SkippedDifficulty[];
}

/** Normalises an archive or .osu path for comparison: forward slashes, no leading "./" or "/", lower case. */
export function normalizePath(path: string): string {
  return path
    .trim()
    .replace(/\\/g, '/')
    .replace(/^(\.\/|\/)+/, '')
    .toLowerCase();
}

/**
 * Finds a file in the archive by the name a .osu file uses for it.
 * osu! matches names case-insensitively, and maps made on Windows may use backslashes.
 */
export function findFile(files: OszFiles, name: string): string | null {
  const wanted = normalizePath(name);
  if (!wanted) {
    return null;
  }
  return Object.keys(files).find((path) => normalizePath(path) === wanted) ?? null;
}

export function isOsuFile(path: string): boolean {
  return normalizePath(path).endsWith('.osu');
}

/**
 * Unzips an .osz archive and lists its osu!standard difficulties.
 * @throws OszReadError when the file is not a ZIP, has no .osu files, or has no osu!standard difficulty.
 */
export function readOsz(bytes: Uint8Array): OszContents {
  const files = unzipOsz(bytes);
  const osuPaths = Object.keys(files).filter(isOsuFile);
  if (osuPaths.length === 0) {
    throw new OszReadError('no-osu-files', 'This archive does not contain any .osu files.');
  }

  const difficulties: DifficultySummary[] = [];
  const skipped: SkippedDifficulty[] = [];
  for (const fileName of osuPaths) {
    let beatmap: Beatmap;
    try {
      beatmap = parseBeatmapBytes(files[fileName]);
    } catch {
      skipped.push({ fileName, reason: 'parse-error' });
      continue;
    }
    if (beatmap.originalMode !== STANDARD_MODE) {
      skipped.push({ fileName, reason: 'not-standard' });
      continue;
    }
    difficulties.push(summarize(fileName, beatmap, files));
  }

  if (difficulties.length === 0) {
    throw new OszReadError(
      'no-standard-difficulties',
      'This archive has no osu!standard difficulties that could be read.',
    );
  }
  difficulties.sort((a, b) => a.objectCount - b.objectCount);
  return { files, difficulties, skipped };
}

/**
 * Unzips an .osz without reading its difficulties (folder entries are dropped).
 * @throws OszReadError `not-a-zip`.
 */
export function unzipOsz(bytes: Uint8Array): OszFiles {
  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(bytes);
  } catch {
    throw new OszReadError('not-a-zip', 'This file is not a valid .osz (ZIP) archive.');
  }
  // Drop folder entries ("songs/"), which have no content of their own.
  const files: Record<string, Uint8Array> = {};
  for (const [path, data] of Object.entries(entries)) {
    if (!path.endsWith('/')) {
      files[path] = data;
    }
  }
  return files;
}

function summarize(fileName: string, beatmap: Beatmap, files: OszFiles): DifficultySummary {
  const { metadata, general, events } = beatmap;
  return {
    fileName,
    title: metadata.title,
    artist: metadata.artist,
    creator: metadata.creator,
    version: metadata.version,
    beatmapId: metadata.beatmapId,
    beatmapSetId: metadata.beatmapSetId,
    objectCount: beatmap.hitObjects.length,
    lengthMs: lastObjectEndTime(beatmap),
    audioFile: findFile(files, general.audioFilename),
    backgroundFile: events.backgroundPath ? findFile(files, events.backgroundPath) : null,
  };
}
