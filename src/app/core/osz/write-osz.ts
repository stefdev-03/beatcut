import { zipSync, Zippable } from 'fflate';
import { encodeWav } from '../audio/encode-wav';
import { CutResult, serializeCut } from '../cut/cut-beatmap';
import { Section } from '../cut/expand-section';
import { formatClock } from '../time-format';
import { findFile, normalizePath, OszFiles } from './read-osz';

/** Files of the new archive, keyed by their path inside it. */
export type OszEntries = Record<string, Uint8Array>;

/** Already-compressed formats are stored as they are; deflating them only costs time. */
const STORE_EXTENSIONS = new Set(['mp3', 'ogg', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'flac']);
const AUDIO_EXTENSIONS = new Set(['wav', 'ogg', 'mp3']);

/**
 * File names osu! looks up for beatmap hitsounds, e.g. "soft-hitclap2.wav", "drum-sliderslide.ogg".
 * Index 0 or 1 has no number.
 */
const HITSOUND_PATTERN =
  /^(normal|soft|drum)-(hitnormal|hitclap|hitwhistle|hitfinish|slidertick|sliderslide|sliderwhistle)\d*\.(wav|ogg|mp3)$/i;

/** Zips files into an .osz archive. */
export function writeOsz(entries: OszEntries): Uint8Array {
  const zippable: Zippable = {};
  for (const [path, data] of Object.entries(entries)) {
    zippable[path] = [data, { level: STORE_EXTENSIONS.has(extension(path)) ? 0 : 6 }];
  }
  return zipSync(zippable);
}

export interface AssetSelection {
  /** Archive path of the background image, or null. */
  backgroundFile: string | null;
  /** Hit object lines of the cut map (for custom per-object sample file names). */
  hitObjectLines: readonly string[] | null;
  /** Archive paths of song files (the audio of every difficulty): never copied. */
  songFiles: readonly string[];
}

/**
 * Picks the files of the original set that belong in the practice .osz:
 * the background image and custom hitsound samples. Song audio, videos, storyboards,
 * other images and other difficulties are left out.
 */
export function selectPracticeAssets(files: OszFiles, selection: AssetSelection): OszEntries {
  const excluded = new Set(selection.songFiles.map(normalizePath));
  const wanted = new Set<string>();

  if (selection.backgroundFile) {
    wanted.add(selection.backgroundFile);
  }
  for (const path of Object.keys(files)) {
    const name = normalizePath(path);
    // osu! only reads beatmap hitsounds from the top folder of the set.
    if (!name.includes('/') && HITSOUND_PATTERN.test(name)) {
      wanted.add(path);
    }
  }
  for (const sampleName of customSampleFiles(selection.hitObjectLines ?? [])) {
    const path = findFile(files, sampleName);
    if (path) {
      wanted.add(path);
    }
  }

  const assets: OszEntries = {};
  for (const path of wanted) {
    if (!excluded.has(normalizePath(path)) && files[path]) {
      assets[path] = files[path];
    }
  }
  return assets;
}

/** Index of the hitSample field ("normal:addition:index:volume:filename") by object type. */
function hitSampleField(type: number): number | null {
  if (type & 1) return 5; // circle
  if (type & 2) return 10; // slider
  if (type & 8) return 6; // spinner
  return null;
}

/** File names set in the hitSample field of hit object lines (custom per-object samples). */
export function customSampleFiles(lines: readonly string[]): string[] {
  const names = new Set<string>();
  for (const line of lines) {
    const fields = line.split(',');
    const index = hitSampleField(Number.parseInt(fields[3], 10));
    const sample = index === null ? undefined : fields[index];
    const fileName = sample?.split(':')[4]?.trim();
    if (fileName && AUDIO_EXTENSIONS.has(extension(fileName))) {
      names.add(fileName);
    }
  }
  return [...names];
}

/**
 * Makes text safe as a file name on Windows, macOS and Linux: no reserved characters,
 * no control characters, no trailing dots or spaces, not empty.
 */
export function sanitizeFileName(name: string, fallback = 'beatmap'): string {
  const clean = name
    .replace(/\s+/g, ' ')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-')
    .trim()
    .replace(/[. ]+$/, '');
  return clean || fallback;
}

/** "<Artist> - <Title> (Practice mm-ss to mm-ss).osz" */
export function practiceOszFileName(artist: string, title: string, section: Section): string {
  const range = `${formatClock(section.startMs, '-')} to ${formatClock(section.endMs, '-')}`;
  return `${sanitizeFileName(`${artist} - ${title} (Practice ${range})`)}.osz`;
}

/** "<Artist> - <Title> (<Creator>) [<Version>].osu", the name osu! itself gives difficulty files. */
export function practiceOsuFileName(result: CutResult): string {
  const { artist, title, creator, version } = result.beatmap.metadata;
  return `${sanitizeFileName(`${artist} - ${title} (${creator}) [${version}]`)}.osu`;
}

/** Everything the export worker needs to build the practice .osz. */
export interface ExportJob {
  oszFileName: string;
  osuFileName: string;
  osuText: string;
  audioFileName: string;
  /** Sliced song, already faded. Its buffers are transferred to the worker. */
  audio: { sampleRate: number; channels: Float32Array[] };
  assets: OszEntries;
}

export interface ExportJobInput {
  files: OszFiles;
  cut: CutResult;
  /** Archive path of the background image, or null. */
  backgroundFile: string | null;
  songFiles: readonly string[];
  audio: ExportJob['audio'];
}

/** Puts together the .osu text, file names and assets of a practice export. */
export function createExportJob(input: ExportJobInput): ExportJob {
  const { cut } = input;
  const audioFileName = cut.beatmap.general.audioFilename;
  const assets = selectPracticeAssets(input.files, {
    backgroundFile: input.backgroundFile,
    hitObjectLines: cut.hitObjectLines,
    songFiles: input.songFiles,
  });
  // Never let an asset replace the new .osu or the practice audio.
  const osuFileName = practiceOsuFileName(cut);
  for (const path of Object.keys(assets)) {
    const name = normalizePath(path);
    if (name === normalizePath(audioFileName) || name === normalizePath(osuFileName)) {
      delete assets[path];
    }
  }
  return {
    oszFileName: practiceOszFileName(
      cut.beatmap.metadata.artist,
      cut.beatmap.metadata.title,
      cut.section,
    ),
    osuFileName,
    osuText: serializeCut(cut),
    audioFileName,
    audio: input.audio,
    assets,
  };
}

export type ExportStage = 'encoding-audio' | 'packaging';

/**
 * Builds the practice .osz from a job: encodes the WAV, then zips it with the .osu and assets.
 * Runs inside the export worker (or on the main thread as a fallback).
 */
export function buildPracticeOsz(
  job: ExportJob,
  onStage: (stage: ExportStage) => void = () => undefined,
): Uint8Array {
  onStage('encoding-audio');
  const wav = encodeWav(job.audio);
  onStage('packaging');
  return writeOsz({
    ...job.assets,
    [job.osuFileName]: new TextEncoder().encode(job.osuText),
    [job.audioFileName]: wav,
  });
}

function extension(path: string): string {
  const dot = path.lastIndexOf('.');
  return dot < 0 ? '' : path.slice(dot + 1).toLowerCase();
}
