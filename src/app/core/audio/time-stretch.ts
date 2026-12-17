import { PcmAudio } from './slice-pcm';

/*
 * Pitch-preserving time stretch (WSOLA: waveform similarity overlap-add), like osu!'s DT / HT.
 *
 * The output is built from short Hann-windowed frames; the frame centred at output position p is
 * copied from around input position `p * rate`. Each frame may move up to `SEEK_MS` from that position, to the spot
 * whose waveform best continues the previous frame, so the overlapping frames add up without
 * phasing. Since the frame start never strays further than `SEEK_MS` from its nominal position,
 * the music never drifts away from the map: a beat at input time t is heard at t / rate.
 */

/** Frame length. Long enough to keep bass notes intact, short enough to keep attacks sharp. */
const FRAME_MS = 40;
/** How far a frame may move from its nominal position to find the best fit. */
const SEEK_MS = 10;
/** The coarse search compares every DECIMATION-th sample, then refines around the best match. */
const DECIMATION = 4;

/** Number of output samples for `inputLength` samples at `rate`. */
export function stretchedLength(inputLength: number, rate: number): number {
  return Math.round(inputLength / rate);
}

/**
 * Plays `audio` at `rate` (2 = twice as fast, 0.5 = half speed) without changing its pitch.
 * Returns new arrays; the input is not changed. Rate 1 returns a plain copy.
 */
export function timeStretch(audio: PcmAudio, rate: number): PcmAudio {
  if (!(rate > 0) || !Number.isFinite(rate)) {
    throw new RangeError('The rate must be a positive number.');
  }
  const { sampleRate, channels } = audio;
  const inputLength = channels[0]?.length ?? 0;
  if (rate === 1 || inputLength === 0) {
    return { sampleRate, channels: channels.map((channel) => channel.slice()) };
  }

  const outputLength = stretchedLength(inputLength, rate);
  const frame = Math.max(4, 2 * Math.round((FRAME_MS * sampleRate) / 2000));
  const hop = frame / 2;
  const seek = Math.round((SEEK_MS * sampleRate) / 1000);
  const window = hann(frame);
  const mono = mixDown(channels, inputLength);

  const output = channels.map(() => new Float32Array(outputLength));
  const weight = new Float32Array(outputLength);

  // Input position the previous frame came from; the next frame should continue it.
  let previous = 0;
  for (let outStart = 0; outStart < outputLength; outStart += hop) {
    // Frames are lined up by their centres, so a beat in the middle of a frame lands exactly at
    // t / rate and beats near the edges are off by at most a few ms either way (not always late).
    const nominal = Math.round((outStart + hop) * rate - hop);
    const start =
      outStart === 0 ? nominal : bestMatch(mono, previous + hop, nominal, seek, hop, inputLength);
    for (let c = 0; c < channels.length; c++) {
      const source = channels[c];
      const target = output[c];
      for (let i = 0; i < frame && outStart + i < outputLength; i++) {
        const at = start + i;
        if (at >= 0 && at < inputLength) {
          target[outStart + i] += source[at] * window[i];
        }
      }
    }
    for (let i = 0; i < frame && outStart + i < outputLength; i++) {
      weight[outStart + i] += window[i];
    }
    previous = start;
  }

  // Divide by the summed window. In the middle that is 1; at the edges it undoes the fade-in of
  // the first and the fade-out of the last frame.
  for (let i = 0; i < outputLength; i++) {
    const w = weight[i];
    if (w > 1e-3) {
      for (const target of output) {
        target[i] /= w;
      }
    }
  }
  return { sampleRate, channels: output };
}

/**
 * The start in [nominal - seek, nominal + seek] whose first `length` samples look most like the
 * samples at `natural` (where the previous frame would have continued).
 */
function bestMatch(
  mono: Float32Array,
  natural: number,
  nominal: number,
  seek: number,
  length: number,
  inputLength: number,
): number {
  const low = Math.max(0, nominal - seek);
  const high = Math.min(inputLength - 1, nominal + seek);
  if (high <= low) {
    return nominal;
  }
  let best = nominal;
  let bestScore = Number.NEGATIVE_INFINITY;
  for (let start = low; start <= high; start += DECIMATION) {
    const score = similarity(mono, natural, start, length, DECIMATION);
    if (score > bestScore) {
      bestScore = score;
      best = start;
    }
  }
  const refineLow = Math.max(low, best - DECIMATION);
  const refineHigh = Math.min(high, best + DECIMATION);
  for (let start = refineLow; start <= refineHigh; start++) {
    const score = similarity(mono, natural, start, length, 1);
    if (score > bestScore) {
      bestScore = score;
      best = start;
    }
  }
  return best;
}

/** Normalised cross-correlation of two stretches of `mono`, reading every `step`-th sample. */
function similarity(mono: Float32Array, a: number, b: number, length: number, step: number): number {
  let dot = 0;
  let energy = 1e-9;
  const end = mono.length;
  for (let i = 0; i < length; i += step) {
    const x = a + i < end && a + i >= 0 ? mono[a + i] : 0;
    const y = b + i < end && b + i >= 0 ? mono[b + i] : 0;
    dot += x * y;
    energy += y * y;
  }
  return dot / Math.sqrt(energy);
}

function hann(length: number): Float32Array {
  const window = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    window[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / length);
  }
  return window;
}

function mixDown(channels: readonly Float32Array[], length: number): Float32Array {
  if (channels.length === 1) {
    return channels[0];
  }
  const mono = new Float32Array(length);
  for (const channel of channels) {
    for (let i = 0; i < length; i++) {
      mono[i] += channel[i];
    }
  }
  return mono;
}
