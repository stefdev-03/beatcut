import { parseBeatmapBytes } from '../core/beatmap/parse';
import { calculateStarRating } from '../core/difficulty/star-rating';
import {
  compareDifficulties,
  DifficultySummary,
  findFile,
  OszContents,
  OszFiles,
  SkippedDifficulty,
} from '../core/osz/read-osz';

/** One osu!standard difficulty of an imported set, as kept in the library. */
export interface LibraryDifficulty extends DifficultySummary {
  /** Stable ID used in the editor route (`/map/:difficultyId`). */
  difficultyId: string;
}

/**
 * Metadata of one imported .osz. The archive itself is stored separately (see `LibraryStorage`),
 * so listing the library never loads the archives.
 */
export interface LibraryMap {
  id: string;
  /** Name of the file the user imported. */
  fileName: string;
  /** Size of the imported file in bytes. */
  sizeBytes: number;
  /** SHA-256 of the file (hex), used to spot a set that is imported twice. Empty if unavailable. */
  sha256: string;
  /** Milliseconds since the epoch. */
  importedAt: number;
  title: string;
  artist: string;
  creator: string;
  beatmapSetId: number;
  /** osu!standard difficulties, easiest (lowest star rating) first. */
  difficulties: LibraryDifficulty[];
  /** Copy of `difficulties[].difficultyId`, indexed so the editor can find a difficulty quickly. */
  difficultyIds: string[];
  /** .osu files that were left out (other modes, unreadable). */
  skipped: SkippedDifficulty[];
  /**
   * Scaled-down JPEG of the set's background image, shown behind the set in the library.
   * null when the set has none (or it could not be read); missing on sets imported before
   * thumbnails existed, which get one made later.
   */
  background?: Blob | null;
}

export interface LibraryEntryInput {
  contents: OszContents;
  fileName: string;
  sizeBytes: number;
  sha256: string;
  importedAt: number;
  /** Creates a new unique ID (normally `crypto.randomUUID`). */
  newId: () => string;
}

/** Builds the library record for a freshly read .osz. Pure: the archive files are not included. */
export function createLibraryEntry(input: LibraryEntryInput): LibraryMap {
  const { contents, newId } = input;
  const difficulties = contents.difficulties.map((d) => ({ ...d, difficultyId: newId() }));
  // All difficulties share the set's metadata; the first one is as good as any.
  const first = contents.difficulties[0];
  return {
    id: newId(),
    fileName: input.fileName,
    sizeBytes: input.sizeBytes,
    sha256: input.sha256,
    importedAt: input.importedAt,
    title: first.title,
    artist: first.artist,
    creator: first.creator,
    beatmapSetId: first.beatmapSetId,
    difficulties,
    difficultyIds: difficulties.map((d) => d.difficultyId),
    skipped: contents.skipped.map((s) => ({ ...s })),
  };
}

/** True when a set was imported before star ratings were stored (the field is missing). */
export function needsStarRatings(map: LibraryMap): boolean {
  return map.difficulties.some((d) => d.starRating === undefined);
}

/**
 * Returns a copy of the set with star ratings filled in for difficulties that lack one,
 * re-sorted easiest first. Difficulties whose .osu cannot be found or read get `null`.
 */
export function withStarRatings(map: LibraryMap, files: OszFiles): LibraryMap {
  const difficulties = map.difficulties
    .map((d) => {
      if (d.starRating !== undefined) {
        return d;
      }
      const path = findFile(files, d.fileName);
      let starRating: number | null = null;
      if (path) {
        try {
          starRating = calculateStarRating(parseBeatmapBytes(files[path]));
        } catch {
          starRating = null;
        }
      }
      return { ...d, starRating };
    })
    .sort(compareDifficulties);
  return { ...map, difficulties, difficultyIds: difficulties.map((d) => d.difficultyId) };
}

/** Newest import first; ties broken by artist and title so the order is stable. */
export function sortLibrary(maps: readonly LibraryMap[]): LibraryMap[] {
  return [...maps].sort(
    (a, b) =>
      b.importedAt - a.importedAt ||
      a.artist.localeCompare(b.artist) ||
      a.title.localeCompare(b.title),
  );
}

/** True when the bytes start with a ZIP local file header ("PK\x03\x04") or an empty-archive marker. */
export function looksLikeZip(bytes: Uint8Array): boolean {
  if (bytes.length < 4 || bytes[0] !== 0x50 || bytes[1] !== 0x4b) {
    return false;
  }
  return (bytes[2] === 0x03 && bytes[3] === 0x04) || (bytes[2] === 0x05 && bytes[3] === 0x06);
}

/** Hex SHA-256 of the bytes, or '' when Web Crypto is unavailable (e.g. an insecure context). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    return '';
  }
  const digest = new Uint8Array(await subtle.digest('SHA-256', bytes as Uint8Array<ArrayBuffer>));
  return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
}
