import { stretchedLength, timeStretch } from './time-stretch';

const RATE = 8000;

function sine(seconds: number, frequency: number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * RATE));
  samples.forEach((_, i) => (samples[i] = 0.5 * Math.sin((2 * Math.PI * frequency * i) / RATE)));
  return samples;
}

/** Decaying 1 kHz hits every `everyMs` from 250 ms on, with silence between them (like drum hits). */
function clicks(seconds: number, everyMs: number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * RATE));
  const every = Math.round((everyMs * RATE) / 1000);
  for (let start = RATE / 4; start < samples.length; start += every) {
    for (let i = 0; i < RATE / 8 && start + i < samples.length; i++) {
      samples[start + i] = Math.exp(-i / (0.03 * RATE)) * Math.sin((2 * Math.PI * 1000 * i) / RATE);
    }
  }
  return samples;
}

function zeroCrossings(samples: Float32Array, from: number, to: number): number {
  let count = 0;
  for (let i = from + 1; i < to; i++) {
    if (samples[i - 1] < 0 !== samples[i] < 0) count++;
  }
  return count;
}

/** Sample index where each hit starts: the first loud sample at least `minGap` after the last hit. */
function onsets(samples: Float32Array, threshold: number, minGap: number): number[] {
  const found: number[] = [];
  for (let i = 0; i < samples.length; i++) {
    if (Math.abs(samples[i]) > threshold && (found.length === 0 || i - found[found.length - 1] > minGap)) {
      found.push(i);
    }
  }
  return found;
}

describe('timeStretch', () => {
  it('makes the audio shorter when sped up and longer when slowed down', () => {
    const audio = { sampleRate: RATE, channels: [sine(2, 440), sine(2, 440)] };
    expect(timeStretch(audio, 1.5).channels[0].length).toBe(stretchedLength(16000, 1.5));
    expect(timeStretch(audio, 1.5).channels[1].length).toBe(10667);
    expect(timeStretch(audio, 0.5).channels[0].length).toBe(32000);
    expect(timeStretch(audio, 0.1).channels[0].length).toBe(160000);
  });

  it('copies the audio at 1x and never changes the input', () => {
    const channel = sine(0.5, 440);
    const copy = channel.slice();
    const result = timeStretch({ sampleRate: RATE, channels: [channel] }, 1);
    expect(result.channels[0]).toEqual(channel);
    expect(result.channels[0]).not.toBe(channel);
    timeStretch({ sampleRate: RATE, channels: [channel] }, 1.7);
    expect(channel).toEqual(copy);
  });

  it('keeps the pitch', () => {
    const input = sine(2, 440);
    for (const rate of [0.5, 1.5, 2]) {
      const output = timeStretch({ sampleRate: RATE, channels: [input] }, rate).channels[0];
      // Count over one second in the middle: 440 Hz has 880 zero crossings per second.
      const from = Math.round(output.length / 2 - RATE / 2);
      expect(zeroCrossings(output, from, from + RATE), `rate ${rate}`).toBeGreaterThan(860);
      expect(zeroCrossings(output, from, from + RATE), `rate ${rate}`).toBeLessThan(900);
    }
  });

  it('keeps beats in time: a hit at t is heard at t / rate, without drifting', () => {
    const input = clicks(4, 500);
    // Hits move by a few ms either way (frames are 40 ms long), but never drift apart.
    // At very slow rates the start of a hit is smeared over a longer stretch and heard earlier.
    for (const [rate, toleranceMs] of [
      [0.5, 15],
      [0.75, 15],
      [1.5, 15],
      [2, 15],
      [0.1, 80],
    ]) {
      const output = timeStretch({ sampleRate: RATE, channels: [input] }, rate).channels[0];
      const expected = onsets(input, 0.3, 2000).map((at) => at / rate);
      const heard = onsets(output, 0.3, 2000 / rate);
      expect(heard.length, `rate ${rate}`).toBe(expected.length);
      heard.forEach((at, i) =>
        expect(Math.abs(at - expected[i]) / RATE, `rate ${rate} hit ${i}`).toBeLessThan(toleranceMs / 1000),
      );
    }
  });

  it('rejects rates that are not positive', () => {
    const audio = { sampleRate: RATE, channels: [sine(0.1, 440)] };
    expect(() => timeStretch(audio, 0)).toThrow(RangeError);
    expect(() => timeStretch(audio, Number.NaN)).toThrow(RangeError);
  });
});
