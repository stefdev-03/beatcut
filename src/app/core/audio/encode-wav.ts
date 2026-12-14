import { PcmAudio } from './slice-pcm';

export const WAV_HEADER_BYTES = 44;
const BYTES_PER_SAMPLE = 2;

export class WavEncodeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WavEncodeError';
  }
}

/** Encodes Float32 PCM as a 16-bit little-endian PCM WAV file (RIFF, 44-byte header). */
export function encodeWav(audio: PcmAudio): Uint8Array {
  const { sampleRate, channels } = audio;
  const channelCount = channels.length;
  if (channelCount === 0) {
    throw new WavEncodeError('Audio has no channels.');
  }
  if (!Number.isInteger(sampleRate) || sampleRate <= 0) {
    throw new WavEncodeError(`Invalid sample rate: ${sampleRate}.`);
  }
  const frames = channels[0].length;
  if (channels.some((channel) => channel.length !== frames)) {
    throw new WavEncodeError('All channels must have the same length.');
  }

  const blockAlign = channelCount * BYTES_PER_SAMPLE;
  const dataBytes = frames * blockAlign;
  const buffer = new ArrayBuffer(WAV_HEADER_BYTES + dataBytes);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true); // byte rate
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, BYTES_PER_SAMPLE * 8, true); // bits per sample
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataBytes, true);

  // Interleave channels into an Int16 view (WAV is little-endian, as are all browser platforms;
  // DataView would be endian-safe but is much slower for long songs).
  const samples = new Int16Array(buffer, WAV_HEADER_BYTES, frames * channelCount);
  for (let c = 0; c < channelCount; c++) {
    const channel = channels[c];
    for (let i = 0, o = c; i < frames; i++, o += channelCount) {
      samples[o] = toInt16(channel[i]);
    }
  }
  return new Uint8Array(buffer);
}

export function toInt16(sample: number): number {
  const s = Number.isNaN(sample) ? 0 : Math.max(-1, Math.min(1, sample));
  return s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
}

function writeAscii(view: DataView, offset: number, text: string): void {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}
