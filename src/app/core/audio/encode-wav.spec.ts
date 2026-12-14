import { encodeWav, toInt16, WAV_HEADER_BYTES, WavEncodeError } from './encode-wav';
import { slicePcm, PcmAudio } from './slice-pcm';

function ascii(bytes: Uint8Array, offset: number, length: number): string {
  return String.fromCharCode(...bytes.subarray(offset, offset + length));
}

describe('encodeWav', () => {
  it('writes a correct 16-bit PCM header', () => {
    const audio: PcmAudio = {
      sampleRate: 44100,
      channels: [new Float32Array(441), new Float32Array(441)],
    };
    const wav = encodeWav(audio);
    const view = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
    const dataBytes = 441 * 2 * 2;

    expect(wav.byteLength).toBe(WAV_HEADER_BYTES + dataBytes);
    expect(ascii(wav, 0, 4)).toBe('RIFF');
    expect(view.getUint32(4, true)).toBe(36 + dataBytes);
    expect(ascii(wav, 8, 4)).toBe('WAVE');
    expect(ascii(wav, 12, 4)).toBe('fmt ');
    expect(view.getUint32(16, true)).toBe(16);
    expect(view.getUint16(20, true)).toBe(1); // PCM
    expect(view.getUint16(22, true)).toBe(2); // channels
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint32(28, true)).toBe(44100 * 4); // byte rate
    expect(view.getUint16(32, true)).toBe(4); // block align
    expect(view.getUint16(34, true)).toBe(16); // bits per sample
    expect(ascii(wav, 36, 4)).toBe('data');
    expect(view.getUint32(40, true)).toBe(dataBytes);
  });

  it('has as many sample frames as the slice', () => {
    const song: PcmAudio = { sampleRate: 48000, channels: [new Float32Array(48000 * 5)] };
    const slice = slicePcm(song, { startMs: 1234, endMs: 3456 });
    const wav = encodeWav(slice);
    const view = new DataView(wav.buffer);
    const frames = view.getUint32(40, true) / view.getUint16(32, true);
    expect(frames).toBe(slice.channels[0].length);
    expect(frames).toBe(Math.round(3456 * 48) - Math.round(1234 * 48));
  });

  it('interleaves channels and converts samples to 16-bit', () => {
    const audio: PcmAudio = {
      sampleRate: 8000,
      channels: [Float32Array.of(1, -1, 0.5), Float32Array.of(0, 2, -2)],
    };
    const wav = encodeWav(audio);
    const samples = new Int16Array(wav.buffer, WAV_HEADER_BYTES, 6);
    expect(Array.from(samples)).toEqual([32767, 0, -32768, 32767, 16384, -32768]);
  });

  it('clamps out-of-range values and treats NaN as silence', () => {
    expect(toInt16(1.5)).toBe(32767);
    expect(toInt16(-3)).toBe(-32768);
    expect(toInt16(Number.NaN)).toBe(0);
    expect(toInt16(-0.5)).toBe(-16384);
  });

  it('rejects invalid audio', () => {
    expect(() => encodeWav({ sampleRate: 44100, channels: [] })).toThrow(WavEncodeError);
    expect(() =>
      encodeWav({ sampleRate: 44100, channels: [new Float32Array(2), new Float32Array(3)] }),
    ).toThrow(WavEncodeError);
    expect(() => encodeWav({ sampleRate: 0, channels: [new Float32Array(2)] })).toThrow(
      WavEncodeError,
    );
  });
});
