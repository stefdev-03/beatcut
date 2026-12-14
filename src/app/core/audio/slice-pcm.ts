/** Decoded audio: one Float32 array per channel, all the same length, samples in [-1, 1]. */
export interface PcmAudio {
  sampleRate: number;
  channels: Float32Array[];
}

export const DEFAULT_FADE_MS = 10;

export interface SliceOptions {
  /** Start of the slice in ms from the start of the audio. May be negative (silence is added). */
  startMs: number;
  /** End of the slice in ms. Past the end of the audio, silence is added. */
  endMs: number;
  /** Length of the linear fade-in and fade-out, to avoid clicks. Default 10 ms. */
  fadeMs?: number;
}

/** Sample index of a time, using the audio's real sample rate. */
export function msToSample(ms: number, sampleRate: number): number {
  return Math.round((ms * sampleRate) / 1000);
}

/**
 * Copies `[startMs, endMs)` out of every channel and fades both ends.
 *
 * Parts of the window outside the audio become silence, so sample 0 of the result is always
 * exactly `startMs` of the original. That keeps the map in sync even when a global offset moves
 * the window before the start of the song. The input is never changed.
 */
export function slicePcm(audio: PcmAudio, options: SliceOptions): PcmAudio {
  const { sampleRate } = audio;
  const start = msToSample(options.startMs, sampleRate);
  const end = msToSample(options.endMs, sampleRate);
  const length = Math.max(0, end - start);
  const fadeLength = Math.min(
    msToSample(Math.max(0, options.fadeMs ?? DEFAULT_FADE_MS), sampleRate),
    Math.floor(length / 2),
  );

  const channels = audio.channels.map((source) => {
    const out = new Float32Array(length);
    const from = Math.max(0, start);
    const to = Math.min(source.length, end);
    if (to > from) {
      out.set(source.subarray(from, to), from - start);
    }
    applyFade(out, fadeLength);
    return out;
  });
  return { sampleRate, channels };
}

/** Length of the audio in ms. */
export function pcmDurationMs(audio: PcmAudio): number {
  const samples = audio.channels[0]?.length ?? 0;
  return (samples / audio.sampleRate) * 1000;
}

function applyFade(samples: Float32Array, fadeLength: number): void {
  if (fadeLength <= 0) {
    return;
  }
  const last = samples.length - 1;
  for (let i = 0; i < fadeLength; i++) {
    const gain = i / fadeLength;
    samples[i] *= gain;
    samples[last - i] *= gain;
  }
}

/**
 * The part of the song to put in the practice audio.
 *
 * `offsetMs` is the global audio offset: positive values cut the audio later in the song, so in
 * game the music plays that much ahead and the notes come later relative to it. It corrects small
 * decoder differences (e.g. MP3 encoder delay) between the browser and osu!.
 */
export function practiceAudioWindow(
  audioStartMs: number,
  audioEndMs: number,
  offsetMs = 0,
): { startMs: number; endMs: number } {
  const offset = Number.isFinite(offsetMs) ? offsetMs : 0;
  return { startMs: audioStartMs + offset, endMs: audioEndMs + offset };
}
