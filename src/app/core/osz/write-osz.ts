import { zipSync, Zippable } from 'fflate';
import { encodeWav } from '../audio/encode-wav';
import { timeStretch } from '../audio/time-stretch';
import { formatRate } from '../difficulty/rate';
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

/** A section of the export with the rate it is played at (1 when left out). */
export type RatedSection = Section & { rate?: number };

/**
 * "<Artist> - <Title> (Practice mm-ss to mm-ss).osz", with every range when there are several
 * and the rate after a range that isn't played at 1x ("01-38 to 03-23 1.5x").
 */
export function practiceOszFileName(artist: string, title: string, sections: readonly RatedSection[]): string {
  const ranges = sections
    .map((section) => {
      const range = `${formatClock(section.startMs, '-')} to ${formatClock(section.endMs, '-')}`;
      const rate = section.rate ?? 1;
      return rate === 1 ? range : `${range} ${formatRate(rate)}`;
    })
    .join(', ');
  return `${sanitizeFileName(`${artist} - ${title} (Practice ${ranges})`)}.osz`;
}

/** "<Artist> - <Title> (<Creator>) [<Version>].osu", the name osu! itself gives difficulty files. */
export function practiceOsuFileName(result: CutResult): string {
  const { artist, title, creator, version } = result.beatmap.metadata;
  return `${sanitizeFileName(`${artist} - ${title} (${creator}) [${version}]`)}.osu`;
}

export type JobAudio = { sampleRate: number; channels: Float32Array[] };

/** One practice difficulty of the export: its .osu and its own slice of the song. */
export interface JobDifficulty {
  osuFileName: string;
  osuText: string;
  audioFileName: string;
  /** Sliced song, already faded, in original speed. Its buffers are transferred to the worker. */
  audio: JobAudio;
  /** Playback rate: the audio is stretched by it (pitch kept) before encoding. */
  rate: number;
}

/** Everything the export worker needs to build the practice .osz. */
export interface ExportJob {
  oszFileName: string;
  difficulties: JobDifficulty[];
  assets: OszEntries;
}

export interface ExportJobInput {
  files: OszFiles;
  /** One cut per practice difficulty, each with its own audio file name. */
  cuts: readonly CutResult[];
  /** Archive path of the background image, or null. */
  backgroundFile: string | null;
  songFiles: readonly string[];
  /** The audio of each cut, in the same order. */
  audio: readonly JobAudio[];
}

/** Puts together the .osu texts, file names and assets of a practice export. */
export function createExportJob(input: ExportJobInput): ExportJob {
  const { cuts } = input;
  if (cuts.length === 0 || cuts.length !== input.audio.length) {
    throw new Error('Every practice difficulty needs its own audio.');
  }
  const difficulties = cuts.map((cut, i) => ({
    osuFileName: practiceOsuFileName(cut),
    osuText: serializeCut(cut),
    audioFileName: cut.beatmap.general.audioFilename,
    audio: input.audio[i],
    rate: cut.rate,
  }));
  const assets: OszEntries = {};
  for (const cut of cuts) {
    Object.assign(
      assets,
      selectPracticeAssets(input.files, {
        backgroundFile: input.backgroundFile,
        hitObjectLines: cut.hitObjectLines,
        songFiles: input.songFiles,
      }),
    );
  }
  // Never let an asset replace a new .osu or a practice audio file.
  const reserved = new Set(difficulties.flatMap((d) => [d.osuFileName, d.audioFileName].map(normalizePath)));
  for (const path of Object.keys(assets)) {
    if (reserved.has(normalizePath(path))) {
      delete assets[path];
    }
  }
  const { artist, title } = cuts[0].beatmap.metadata;
  return {
    oszFileName: practiceOszFileName(
      artist,
      title,
      cuts.map((cut) => ({ ...cut.section, rate: cut.rate })),
    ),
    difficulties,
    assets,
  };
}

export type ExportStage = 'changing-speed' | 'encoding-audio' | 'packaging';

/**
 * Builds the practice .osz from a job: changes the speed of the audio where a rate is set,
 * encodes the WAV, then zips it with the .osu and assets.
 * Runs inside the export worker (or on the main thread as a fallback).
 */
export function buildPracticeOsz(
  job: ExportJob,
  onStage: (stage: ExportStage) => void = () => undefined,
): Uint8Array {
  const audio = job.difficulties.map((difficulty) => difficulty.audio);
  if (job.difficulties.some((difficulty) => difficulty.rate !== 1)) {
    onStage('changing-speed');
    job.difficulties.forEach((difficulty, i) => {
      audio[i] = difficulty.rate === 1 ? difficulty.audio : timeStretch(difficulty.audio, difficulty.rate);
    });
  }
  onStage('encoding-audio');
  const entries: OszEntries = { ...job.assets };
  const encoder = new TextEncoder();
  job.difficulties.forEach((difficulty, i) => {
    entries[difficulty.audioFileName] = encodeWav(audio[i]);
  });
  onStage('packaging');
  for (const difficulty of job.difficulties) {
    entries[difficulty.osuFileName] = encoder.encode(difficulty.osuText);
  }
  return writeOsz(entries);
}

function extension(path: string): string {
  const dot = path.lastIndexOf('.');
  return dot < 0 ? '' : path.slice(dot + 1).toLowerCase();
}
