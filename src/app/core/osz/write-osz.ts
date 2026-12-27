import { Zip, ZipDeflate, ZipPassThrough, zipSync, Zippable } from 'fflate';
import { encodeWav } from '../audio/encode-wav';
import { timeStretch } from '../audio/time-stretch';
import { formatRate } from '../difficulty/rate';
import { CutResult, PRACTICE_AUDIO_FILENAME, serializeCut } from '../cut/cut-beatmap';
import { Section } from '../cut/expand-section';
import { formatClock } from '../time-format';
import { findFile, normalizePath, OszFiles } from './read-osz';

/** Files of the new archive, keyed by their path inside it. */
export type OszEntries = Record<string, Uint8Array>;

/** Already-compressed formats and raw WAV PCM are stored as they are; deflating them only costs time. */
const STORE_EXTENSIONS = new Set(['mp3', 'ogg', 'jpg', 'jpeg', 'png', 'gif', 'webp', 'flac', 'wav']);
const AUDIO_EXTENSIONS = new Set(['wav', 'ogg', 'mp3']);
/** Maximum base name length for detailed time-range .osz names before switching to compact format. */
const MAX_DETAILED_OSZ_BASE = 140;
/** Maximum base name length for compact .osz names so the full name stays well under 255 bytes. */
const MAX_COMPACT_OSZ_BASE = 180;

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
 * "<Artist> - <Title> (Practice mm-ss to mm-ss).osz" for 1-2 sections (with the rate when not 1x),
 * or "<Artist> - <Title> (Practice - N difficulties).osz" for 3+ sections or very long names.
 */
export function practiceOszFileName(artist: string, title: string, sections: readonly RatedSection[]): string {
  if (sections.length <= 2) {
    const ranges = sections
      .map((section) => {
        const range = `${formatClock(section.startMs, '-')} to ${formatClock(section.endMs, '-')}`;
        const rate = section.rate ?? 1;
        return rate === 1 ? range : `${range} ${formatRate(rate)}`;
      })
      .join(', ');
    const detailed = sanitizeFileName(`${artist} - ${title} (Practice ${ranges})`);
    if (detailed.length <= MAX_DETAILED_OSZ_BASE) {
      return `${detailed}.osz`;
    }
  }
  const countLabel = sections.length === 1 ? '1 difficulty' : `${sections.length} difficulties`;
  const suffix = `(Practice - ${countLabel})`;
  const prefixMax = Math.max(1, MAX_COMPACT_OSZ_BASE - suffix.length - 1);
  let prefix = sanitizeFileName(`${artist} - ${title}`);
  if (prefix.length > prefixMax) {
    prefix = sanitizeFileName(prefix.slice(0, prefixMax));
  }
  return `${sanitizeFileName(`${prefix} ${suffix}`)}.osz`;
}

/** "<Artist> - <Title> (<Creator>) [<Version>].osu", the name osu! itself gives difficulty files. */
export function practiceOsuFileName(result: CutResult): string {
  const { artist, title, creator, version } = result.beatmap.metadata;
  return `${sanitizeFileName(`${artist} - ${title} (${creator}) [${version}]`)}.osu`;
}

/**
 * Ensures every cut has a unique Version and .osu filename (case-insensitive).
 * Colliding cuts get " (2)", " (3)", etc. appended to their Version on a cloned beatmap.
 */
export function disambiguateDifficultyNames(cuts: readonly CutResult[]): CutResult[] {
  const seenVersions = new Set<string>();
  const seenFiles = new Set<string>();
  return cuts.map((cut) => {
    const baseVersion = cut.beatmap.metadata.version;
    const baseFile = normalizePath(practiceOsuFileName(cut));
    if (!seenVersions.has(baseVersion.toLowerCase()) && !seenFiles.has(baseFile)) {
      seenVersions.add(baseVersion.toLowerCase());
      seenFiles.add(baseFile);
      return cut;
    }
    let suffix = 2;
    while (true) {
      const candidateVersion = `${baseVersion} (${suffix})`;
      const cloned = cut.beatmap.clone();
      cloned.metadata.version = candidateVersion;
      const candidateCut: CutResult = { ...cut, beatmap: cloned };
      const candidateFile = normalizePath(practiceOsuFileName(candidateCut));
      if (!seenVersions.has(candidateVersion.toLowerCase()) && !seenFiles.has(candidateFile)) {
        seenVersions.add(candidateVersion.toLowerCase());
        seenFiles.add(candidateFile);
        return candidateCut;
      }
      suffix++;
    }
  });
}

/** Key identifying an audio slice so identical slices at the same rate share one WAV file. */
export function audioClipKey(
  audioStartMs: number,
  audioEndMs: number,
  rate: number,
  offsetMs = 0,
): string {
  return `${Math.round(audioStartMs)}|${Math.round(audioEndMs)}|${rate}|${Math.round(offsetMs)}`;
}

/**
 * Assigns a deduplicated WAV filename to each item based on `(audioStartMs, audioEndMs, rate, offsetMs)`.
 * Uses "practice.wav" when there is only 1 unique clip, otherwise "practice-1.wav", "practice-2.wav", etc.
 */
export function assignAudioFileNames<
  T extends { audioStartMs: number; audioEndMs: number; rate: number },
>(items: readonly T[], offsetMs = 0): { fileNames: string[]; uniqueCount: number } {
  const keyToIndex = new Map<string, number>();
  const indices = items.map((item) => {
    const key = audioClipKey(item.audioStartMs, item.audioEndMs, item.rate, offsetMs);
    let idx = keyToIndex.get(key);
    if (idx === undefined) {
      idx = keyToIndex.size;
      keyToIndex.set(key, idx);
    }
    return idx;
  });
  const uniqueCount = keyToIndex.size;
  const fileNames = indices.map((idx) =>
    uniqueCount === 1 ? PRACTICE_AUDIO_FILENAME : `practice-${idx + 1}.wav`,
  );
  return { fileNames, uniqueCount };
}

export type JobAudio = { sampleRate: number; channels: Float32Array[] };

/** One practice difficulty of the export: its .osu file name and serialized text. */
export interface JobDifficulty {
  osuFileName: string;
  osuText: string;
}

/** One unique audio clip to stretch (if rate !== 1) and encode as WAV inside the worker. */
export interface JobAudioClip {
  fileName: string;
  /** Sliced song, already faded, in original speed. Its buffers are transferred to the worker. */
  audio: JobAudio;
  /** Playback rate: the audio is stretched by it (pitch kept) before encoding. */
  rate: number;
}

/** Everything the export worker needs to build the practice .osz. */
export interface ExportJob {
  oszFileName: string;
  difficulties: JobDifficulty[];
  audioClips: JobAudioClip[];
  assets: OszEntries;
}

export interface ExportJobInput {
  files: OszFiles;
  /** One cut per practice difficulty. */
  cuts: readonly CutResult[];
  /** Archive path of the background image, or null. */
  backgroundFile: string | null;
  songFiles: readonly string[];
  /** Unique audio clips referenced by the cuts. */
  audioClips: readonly JobAudioClip[];
}

/** Puts together the .osu texts, file names and assets of a practice export. */
export function createExportJob(input: ExportJobInput): ExportJob {
  if (input.cuts.length === 0 || input.audioClips.length === 0) {
    throw new Error('Every practice export needs at least one difficulty and audio clip.');
  }
  const cuts = disambiguateDifficultyNames(input.cuts);
  const difficulties: JobDifficulty[] = cuts.map((cut) => ({
    osuFileName: practiceOsuFileName(cut),
    osuText: serializeCut(cut),
  }));
  const audioClips: JobAudioClip[] = input.audioClips.map((clip) => ({ ...clip }));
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
  const reserved = new Set(
    [...difficulties.map((d) => d.osuFileName), ...audioClips.map((c) => c.fileName)].map(
      normalizePath,
    ),
  );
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
    audioClips,
    assets,
  };
}

export type ExportStage = 'changing-speed' | 'encoding-audio' | 'packaging';

export interface ExportProgress {
  stage: ExportStage;
  current?: number;
  total?: number;
}

/**
 * Builds the practice .osz from a job: processes one unique audio clip at a time (time-stretching
 * if needed, encoding WAV, streaming into the ZIP and releasing PCM buffers immediately), then
 * adds the .osu files and assets.
 * Runs inside the export worker (or on the main thread as a fallback).
 */
export function buildPracticeOsz(
  job: ExportJob,
  onProgress: (progress: ExportProgress) => void = () => undefined,
): Uint8Array {
  const chunks: Uint8Array[] = [];
  let zipError: Error | null = null;
  const zip = new Zip((err, chunk) => {
    if (err) {
      zipError = err;
      return;
    }
    if (chunk.byteLength > 0) {
      chunks.push(chunk);
    }
  });

  const addEntry = (path: string, data: Uint8Array): void => {
    const entry = STORE_EXTENSIONS.has(extension(path))
      ? new ZipPassThrough(path)
      : new ZipDeflate(path, { level: 6 });
    zip.add(entry);
    entry.push(data, true);
    if (zipError) {
      throw zipError;
    }
  };

  const total = job.audioClips.length;
  for (let i = 0; i < total; i++) {
    const clip = job.audioClips[i];
    const current = i + 1;
    let pcm = clip.audio;
    if (clip.rate !== 1) {
      onProgress({ stage: 'changing-speed', current, total });
      pcm = timeStretch(pcm, clip.rate);
    }
    onProgress({ stage: 'encoding-audio', current, total });
    const wav = encodeWav(pcm);
    addEntry(clip.fileName, wav);
    // Release channel references so GC can reclaim PCM buffers before the next clip.
    clip.audio.channels.length = 0;
  }

  onProgress({ stage: 'packaging' });
  const encoder = new TextEncoder();
  for (const difficulty of job.difficulties) {
    addEntry(difficulty.osuFileName, encoder.encode(difficulty.osuText));
  }
  for (const [path, data] of Object.entries(job.assets)) {
    addEntry(path, data);
  }
  zip.end();
  if (zipError) {
    throw zipError;
  }

  return concatChunks(chunks);
}

function concatChunks(chunks: readonly Uint8Array[]): Uint8Array {
  let totalLength = 0;
  for (const chunk of chunks) {
    totalLength += chunk.byteLength;
  }
  const out = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}

function extension(path: string): string {
  const dot = path.lastIndexOf('.');
  return dot < 0 ? '' : path.slice(dot + 1).toLowerCase();
}
