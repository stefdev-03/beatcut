import {
  approachRateAtRate,
  approachRateToMs,
  clampRate,
  formatRate,
  msToApproachRate,
  overallDifficultyAtRate,
  settingsAtRate,
  settingsBeforeRate,
} from './rate';

describe('rate math', () => {
  it('converts AR to approach time and back', () => {
    expect(approachRateToMs(0)).toBe(1800);
    expect(approachRateToMs(5)).toBe(1200);
    expect(approachRateToMs(9)).toBe(600);
    expect(approachRateToMs(10)).toBe(450);
    for (const ar of [0, 2.5, 5, 7.3, 10]) {
      expect(msToApproachRate(approachRateToMs(ar))).toBeCloseTo(ar);
    }
  });

  it('raises AR and OD when sped up and lowers them when slowed down', () => {
    // AR 9 = 600 ms; at 1.5x 400 ms = AR 10.33.
    expect(approachRateAtRate(9, 1.5)).toBeCloseTo(10.333, 3);
    // OD 10 = 20 ms; at 1.5x 13.33 ms = OD 11.11.
    expect(overallDifficultyAtRate(10, 1.5)).toBeCloseTo(11.111, 3);
    // AR 9 at 0.75x: 800 ms = AR 7.67.
    expect(approachRateAtRate(9, 0.75)).toBeCloseTo(7.667, 3);
    // OD 8 = 32 ms; at 0.5x 64 ms = OD 2.67.
    expect(overallDifficultyAtRate(8, 0.5)).toBeCloseTo(2.667, 3);
    expect(approachRateAtRate(7.3, 1)).toBe(7.3);
  });

  it('writes AR / OD for the rate, clamped to 0-10, and keeps CS / HP', () => {
    const settings = { approachRate: 9, circleSize: 4, overallDifficulty: 8, drainRate: 6 };
    // AR 9 = 600 ms -> 500 ms = AR 9.67; OD 8 = 32 ms -> 26.67 ms = OD 8.89.
    expect(settingsAtRate(settings, 1.2)).toEqual({
      approachRate: 9.7,
      circleSize: 4,
      overallDifficulty: 8.9,
      drainRate: 6,
    });
    expect(settingsAtRate(settings, 2)).toEqual({ approachRate: 10, circleSize: 4, overallDifficulty: 10, drainRate: 6 });
    expect(settingsAtRate(settings, 0.1)).toEqual({ approachRate: 0, circleSize: 4, overallDifficulty: 0, drainRate: 6 });
  });

  it('turns written values back into 1x values', () => {
    const written = { approachRate: 9.7, circleSize: 4, overallDifficulty: 8.9, drainRate: 6 };
    const before = settingsBeforeRate(written, 1.2);
    expect(before.circleSize).toBe(4);
    expect(before.drainRate).toBe(6);
    expect(settingsAtRate(before, 1.2)).toEqual(written);
  });

  it('clamps and formats rates', () => {
    expect(clampRate(5)).toBe(2);
    expect(clampRate(0)).toBe(0.1);
    expect(clampRate(1.234)).toBe(1.23);
    expect(clampRate(Number.NaN)).toBeNull();
    expect(formatRate(1.5)).toBe('1.5x');
    expect(formatRate(0.75)).toBe('0.75x');
    expect(formatRate(2)).toBe('2x');
  });
});
