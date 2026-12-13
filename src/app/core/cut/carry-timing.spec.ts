import { ControlPointInfo, TimingPoint } from 'osu-classes';
import { carryTiming, chooseGridAnchor } from './carry-timing';

function red(time: number, beatLength: number, meter = 4): TimingPoint {
  const info = new ControlPointInfo();
  const point = new TimingPoint();
  point.beatLength = beatLength;
  point.timeSignature = meter;
  info.add(point, time);
  return point;
}

describe('chooseGridAnchor', () => {
  const point = red(1000, 500, 4);

  it('uses the first bar line after the audio start when it fits', () => {
    expect(chooseGridAnchor(point, 9500, 12000)).toBe(11000);
  });

  it('falls back to the first beat after the audio start', () => {
    expect(chooseGridAnchor(point, 9500, 10200)).toBe(9500);
    expect(chooseGridAnchor(point, 9600, 10200)).toBe(10000);
  });

  it('uses the last beat before the audio start when the lead-in is shorter than a beat', () => {
    expect(chooseGridAnchor(point, 1700, 1800)).toBe(1500);
  });

  it('works before the red point (its timing applies backwards)', () => {
    expect(chooseGridAnchor(point, 0, 900)).toBe(0);
  });

  it('rounds down to whole milliseconds without drifting off fractional grids', () => {
    // 180 BPM: beats at 0, 333.33, 666.67, 1000, 1333.33...
    expect(chooseGridAnchor(red(0, 1000 / 3, 4), 1000, 1200)).toBe(1000);
    expect(chooseGridAnchor(red(0, 1000 / 3, 4), 1100, 1400)).toBe(1333);
  });

  it('never lands after the first object when the grid rounds onto it', () => {
    // 180 BPM written as 333.333333333333 (as in real maps): beat 3 falls at 999.999999999999,
    // which is 1000 ms. An object stored at 999 must not end up before the first red point,
    // so the anchor falls back to the previous beat (666).
    const point180 = red(0, 333.333333333333, 4);
    expect(chooseGridAnchor(point180, 900, 999)).toBe(666);
    expect(chooseGridAnchor(point180, 900, 1000)).toBe(1000);
  });
});

describe('carryTiming', () => {
  it('returns null for a map without red points', () => {
    expect(
      carryTiming(new ControlPointInfo(), {
        audioStartMs: 0,
        audioEndMs: 1000,
        firstObjectMs: 500,
      }),
    ).toBeNull();
  });

  it('never places the first red point after the first object, and keeps it on the grid', () => {
    const info = new ControlPointInfo();
    const point = new TimingPoint();
    point.beatLength = 500;
    info.add(point, 1000);
    for (const audioStartMs of [1100, 1600, 2050, 4321]) {
      const firstObjectMs = audioStartMs + 120;
      const carried = carryTiming(info, {
        audioStartMs,
        audioEndMs: audioStartMs + 5000,
        firstObjectMs,
      });
      expect(carried?.anchorMs).toBeLessThanOrEqual(firstObjectMs);
      expect(((carried?.anchorMs ?? 0) - 1000) % 500).toBe(0);
    }
  });
});
