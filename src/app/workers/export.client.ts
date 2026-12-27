import { PcmAudio, practiceAudioWindow, slicePcm } from '../core/audio/slice-pcm';
import { CutResult } from '../core/cut/cut-beatmap';
import { OszFiles } from '../core/osz/read-osz';
import {
  assignAudioFileNames,
  audioClipKey,
  buildPracticeOsz,
  createExportJob,
  ExportJob,
  ExportProgress,
  ExportStage,
  JobAudioClip,
} from '../core/osz/write-osz';

export type { ExportProgress, ExportStage } from '../core/osz/write-osz';

/** Each export gets its own worker, so messages need no request ID. */
export type ExportWorkerResponse =
  | { type: 'progress'; stage: ExportStage; current?: number; total?: number }
  | { type: 'done'; bytes: Uint8Array }
  | { type: 'error'; message: string };

export type ExportProgressStage = 'slicing-audio' | ExportStage;

export interface ExportClientProgress {
  stage: ExportProgressStage;
  current?: number;
  total?: number;
}

export interface ExportedOsz {
  fileName: string;
  blob: Blob;
}

export class ExportError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'ExportError';
  }
}

export const OSZ_MIME_TYPE = 'application/x-osu-beatmap-archive';

/**
 * Runs an export job in a Web Worker: encodes the WAVs and zips the .osz.
 * The job's audio buffers are transferred (they are unusable here afterwards).
 * Falls back to the main thread where Web Workers are not available (e.g. unit tests).
 */
export function runExportJob(
  job: ExportJob,
  onProgress: (progress: ExportProgress) => void = () => undefined,
): Promise<ExportedOsz> {
  if (typeof Worker === 'undefined') {
    return runInline(job, onProgress);
  }

  return new Promise<ExportedOsz>((resolve, reject) => {
    const worker = new Worker(new URL('./export.worker', import.meta.url), { type: 'module' });
    const finish = () => worker.terminate();

    worker.addEventListener('message', (event: MessageEvent<ExportWorkerResponse>) => {
      const message = event.data;
      switch (message.type) {
        case 'progress':
          onProgress({
            stage: message.stage,
            ...(message.current !== undefined ? { current: message.current } : {}),
            ...(message.total !== undefined ? { total: message.total } : {}),
          });
          break;
        case 'done':
          finish();
          resolve(toResult(job, message.bytes));
          break;
        case 'error':
          finish();
          reject(new ExportError(message.message));
          break;
      }
    });
    worker.addEventListener('error', (event) => {
      finish();
      reject(new ExportError(event.message || 'The export worker failed.'));
    });

    worker.postMessage(
      job,
      job.audioClips.flatMap((clip) => clip.audio.channels.map((channel) => channel.buffer)),
    );
  });
}

async function runInline(
  job: ExportJob,
  onProgress: (progress: ExportProgress) => void,
): Promise<ExportedOsz> {
  try {
    return toResult(job, buildPracticeOsz(job, onProgress));
  } catch (error) {
    throw new ExportError(error instanceof Error ? error.message : String(error), {
      cause: error,
    });
  }
}

function toResult(job: ExportJob, bytes: Uint8Array): ExportedOsz {
  return {
    fileName: job.oszFileName,
    blob: new Blob([bytes as Uint8Array<ArrayBuffer>], { type: OSZ_MIME_TYPE }),
  };
}

export interface PracticeExportInput {
  /** Files of the original .osz. */
  files: OszFiles;
  /** One cut per practice difficulty. */
  cuts: readonly CutResult[];
  /** Archive path of the background image, or null. */
  backgroundFile: string | null;
  /** Archive paths of the song audio of every difficulty (never copied into the export). */
  songFiles: readonly string[];
  /** The decoded song (see decodeAudio). Not changed. */
  song: PcmAudio;
  /** Global audio offset in ms (see practiceAudioWindow). Default 0. */
  offsetMs?: number;
}

/**
 * Full export of a cut: deduplicates audio clips by (audioStartMs, audioEndMs, rate, offsetMs),
 * slices each unique clip once on the main thread, then encodes WAVs and zips the .osz in the worker.
 */
export async function exportPracticeMap(
  input: PracticeExportInput,
  onProgress: (progress: ExportClientProgress) => void = () => undefined,
): Promise<ExportedOsz> {
  onProgress({ stage: 'slicing-audio' });
  const offsetMs = input.offsetMs ?? 0;
  const { fileNames } = assignAudioFileNames(input.cuts, offsetMs);

  const resolvedCuts = input.cuts.map((cut, i) => {
    const fileName = fileNames[i];
    if (cut.beatmap.general.audioFilename === fileName) {
      return cut;
    }
    const cloned = cut.beatmap.clone();
    cloned.general.audioFilename = fileName;
    return { ...cut, beatmap: cloned };
  });

  const seenClips = new Set<string>();
  const audioClips: JobAudioClip[] = [];
  resolvedCuts.forEach((cut, i) => {
    const key = audioClipKey(cut.audioStartMs, cut.audioEndMs, cut.rate, offsetMs);
    if (seenClips.has(key)) {
      return;
    }
    seenClips.add(key);
    // The offset is heard in game, so at another rate it covers rate times as much of the song.
    const audio = slicePcm(
      input.song,
      practiceAudioWindow(cut.audioStartMs, cut.audioEndMs, offsetMs * cut.rate),
    );
    audioClips.push({
      fileName: fileNames[i],
      audio,
      rate: cut.rate,
    });
  });

  const job = createExportJob({
    files: input.files,
    cuts: resolvedCuts,
    backgroundFile: input.backgroundFile,
    songFiles: input.songFiles,
    audioClips,
  });
  return runExportJob(job, onProgress);
}
