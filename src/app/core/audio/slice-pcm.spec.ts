import {
  msToSample,
  pcmDurationMs,
  PcmAudio,
  practiceAudioWindow,
  slicePcm,
} from './slice-pcm';

/** 1 kHz "audio" where sample i has value (i + 1) / 10000, so positions are easy to check. */
function ramp(length: number, sampleRate = 1000, channelCount = 2): PcmAudio {
  const channels = Array.from({ length: channelCount }, (_, c) =>
    Float32Array.from({ length }, (_, i) => ((c === 0 ? 1 : -1) * (i + 1)) / 10000),
  );
  return { sampleRate, channels };
}

describe('msToSample', () => {
  it('uses the real sample rate', () => {
    expect(msToSample(1000, 44100)).toBe(44100);
    expect(msToSample(1500, 48000)).toBe(72000);
    expect(msToSample(0.01, 44100)).toBe(0);
  });
});

describe('slicePcm', () => {
  it('copies exactly [start, end) of every channel', () => {
    const audio = ramp(5000);
    const slice = slicePcm(audio, { startMs: 1000, endMs: 3000, fadeMs: 0 });
    expect(slice.sampleRate).toBe(1000);
    expect(slice.channels).toHaveLength(2);
    expect(slice.channels[0]).toHaveLength(2000);
    expect(slice.channels[0][0]).toBeCloseTo(audio.channels[0][1000]);
    expect(slice.channels[0][1999]).toBeCloseTo(audio.channels[0][2999]);
    expect(slice.channels[1][0]).toBeCloseTo(audio.channels[1][1000]);
    expect(pcmDurationMs(slice)).toBe(2000);
  });

  it('converts times with a non-integer samples-per-ms rate', () => {
    const audio = ramp(44100 * 3, 44100, 1);
    const slice = slicePcm(audio, { startMs: 1234.5, endMs: 2000, fadeMs: 0 });
    const start = msToSample(1234.5, 44100);
    expect(slice.channels[0]).toHaveLength(msToSample(2000, 44100) - start);
    expect(slice.channels[0][0]).toBeCloseTo(audio.channels[0][start]);
  });

  it('pads with silence before the start and after the end of the audio', () => {
    const audio = ramp(1000);
    const slice = slicePcm(audio, { startMs: -200, endMs: 1300, fadeMs: 0 });
    const [left] = slice.channels;
    expect(left).toHaveLength(1500);
    expect(left[199]).toBe(0);
    expect(left[200]).toBeCloseTo(audio.channels[0][0]);
    expect(left[1199]).toBeCloseTo(audio.channels[0][999]);
    expect(left[1200]).toBe(0);
    expect(left[1499]).toBe(0);
  });

  it('fades both ends linearly', () => {
    const audio: PcmAudio = { sampleRate: 1000, channels: [new Float32Array(1000).fill(1)] };
    const [out] = slicePcm(audio, { startMs: 0, endMs: 1000, fadeMs: 10 }).channels;
    expect(out[0]).toBe(0);
    expect(out[5]).toBeCloseTo(0.5);
    expect(out[10]).toBe(1);
    expect(out[500]).toBe(1);
    expect(out[989]).toBe(1);
    expect(out[994]).toBeCloseTo(0.5);
    expect(out[999]).toBe(0);
  });

  it('uses a 10 ms fade by default and never fades more than half the slice', () => {
    const audio: PcmAudio = { sampleRate: 1000, channels: [new Float32Array(100).fill(1)] };
    expect(slicePcm(audio, { startMs: 0, endMs: 100 }).channels[0][10]).toBe(1);
    const short = slicePcm(audio, { startMs: 0, endMs: 6, fadeMs: 50 }).channels[0];
    expect(Array.from(short)).toEqual([0, 1 / 3, 2 / 3, 2 / 3, 1 / 3, 0].map(Math.fround));
  });

  it('returns an empty slice when end is not after start', () => {
    const slice = slicePcm(ramp(100), { startMs: 50, endMs: 50 });
    expect(slice.channels.map((c) => c.length)).toEqual([0, 0]);
  });

  it('does not change the input', () => {
    const audio = ramp(1000);
    const before = Array.from(audio.channels[0]);
    slicePcm(audio, { startMs: 0, endMs: 1000 });
    expect(Array.from(audio.channels[0])).toEqual(before);
  });
});

describe('practiceAudioWindow', () => {
  it('moves both ends of the audio window by the global offset', () => {
    expect(practiceAudioWindow(1000, 5000)).toEqual({ startMs: 1000, endMs: 5000 });
    expect(practiceAudioWindow(1000, 5000, 25)).toEqual({ startMs: 1025, endMs: 5025 });
    expect(practiceAudioWindow(0, 5000, -30)).toEqual({ startMs: -30, endMs: 4970 });
    expect(practiceAudioWindow(0, 5000, Number.NaN)).toEqual({ startMs: 0, endMs: 5000 });
  });
});
