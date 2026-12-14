import { PcmAudio } from './slice-pcm';

/**
 * Sample rate the song is decoded at. Browsers resample to the decoding context's rate anyway,
 * so a fixed rate keeps exports predictable (and smaller than 48 kHz).
 */
export const DECODE_SAMPLE_RATE = 44_100;

export class AudioDecodeError extends Error {
  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = 'AudioDecodeError';
  }
}

/**
 * Decodes an audio file (mp3, ogg, wav…) to PCM with the Web Audio API.
 * Must run on the main thread: `decodeAudioData` is not reliably available in workers.
 * The input bytes are copied, because decodeAudioData detaches the buffer it is given.
 */
export async function decodeAudio(bytes: Uint8Array): Promise<PcmAudio> {
  if (typeof OfflineAudioContext === 'undefined') {
    throw new AudioDecodeError('This browser cannot decode audio (no Web Audio API).');
  }
  const context = new OfflineAudioContext(2, 1, DECODE_SAMPLE_RATE);
  let buffer: AudioBuffer;
  try {
    buffer = await context.decodeAudioData(bytes.slice().buffer);
  } catch (error) {
    throw new AudioDecodeError('The song could not be decoded. Its format may not be supported.', {
      cause: error,
    });
  }
  const channels: Float32Array[] = [];
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }
  return { sampleRate: buffer.sampleRate, channels };
}
