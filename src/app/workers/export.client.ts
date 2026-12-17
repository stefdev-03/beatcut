import { PcmAudio, practiceAudioWindow, slicePcm } from '../core/audio/slice-pcm';
import { CutResult } from '../core/cut/cut-beatmap';
import { OszFiles } from '../core/osz/read-osz';
import { buildPracticeOsz, createExportJob, ExportJob, ExportStage } from '../core/osz/write-osz';

export type { ExportStage } from '../core/osz/write-osz';

/** Each export gets its own worker, so messages need no request ID. */
export type ExportWorkerResponse =
  | { type: 'progress'; stage: ExportStage }
  | { type: 'done'; bytes: Uint8Array }
  | { type: 'error'; message: string };

export type ExportProgressStage = 'slicing-audio' | ExportStage;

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
 * Runs an export job in a Web Worker: encodes the WAV and zips the .osz.
 * The job's audio buffers are transferred (they are unusable here afterwards).
 * Falls back to the main thread where Web Workers are not available (e.g. unit tests).
 */
export function runExportJob(
  job: ExportJob,
  onProgress: (stage: ExportStage) => void = () => undefined,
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
          onProgress(message.stage);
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
      job.difficulties.flatMap((difficulty) => difficulty.audio.channels.map((channel) => channel.buffer)),
    );
  });
}

async function runInline(
  job: ExportJob,
  onProgress: (stage: ExportStage) => void,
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
 * Full export of a cut: slices the song on the main thread (a quick copy), then encodes the
 * WAV and zips the .osz in the worker.
 */
export async function exportPracticeMap(
  input: PracticeExportInput,
  onProgress: (stage: ExportProgressStage) => void = () => undefined,
): Promise<ExportedOsz> {
  onProgress('slicing-audio');
  // The offset is heard in game, so at another rate it covers rate times as much of the song.
  const audio = input.cuts.map((cut) =>
    slicePcm(
      input.song,
      practiceAudioWindow(cut.audioStartMs, cut.audioEndMs, (input.offsetMs ?? 0) * cut.rate),
    ),
  );
  const job = createExportJob({
    files: input.files,
    cuts: input.cuts,
    backgroundFile: input.backgroundFile,
    songFiles: input.songFiles,
    audio,
  });
  return runExportJob(job, onProgress);
}
