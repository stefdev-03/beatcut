import { parseBeatmap } from '../beatmap/parse';
import { CONSTANT_TEMPO_OSU } from '../testing/fixtures';
import { applySettings, clampSetting, readSettings } from './apply-settings';

describe('clampSetting', () => {
  it('clamps to 0-10 and rounds to one decimal', () => {
    expect(clampSetting(-1)).toBe(0);
    expect(clampSetting(10.5)).toBe(10);
    expect(clampSetting(7.25)).toBe(7.3);
    expect(clampSetting(9.04)).toBe(9);
    expect(clampSetting(0)).toBe(0);
    expect(clampSetting(10)).toBe(10);
  });

  it('returns null for values that are not numbers', () => {
    expect(clampSetting(Number.NaN)).toBeNull();
    expect(clampSetting(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe('applySettings', () => {
  const difficulty = parseBeatmap(CONSTANT_TEMPO_OSU).difficulty;

  it('reads the current settings', () => {
    expect(readSettings(difficulty)).toEqual({
      approachRate: 9,
      circleSize: 4,
      overallDifficulty: 8,
      drainRate: 5,
    });
  });

  it('applies clamped values and keeps missing or invalid ones', () => {
    const result = applySettings(difficulty, {
      approachRate: 10.4,
      circleSize: 3.33,
      drainRate: Number.NaN,
    });
    expect(readSettings(result)).toEqual({
      approachRate: 10,
      circleSize: 3.3,
      overallDifficulty: 8,
      drainRate: 5,
    });
  });

  it('returns a copy and keeps slider settings', () => {
    const result = applySettings(difficulty, { circleSize: 6 });
    expect(result).not.toBe(difficulty);
    expect(difficulty.circleSize).toBe(4);
    expect(result.sliderMultiplier).toBe(1.4);
  });

  it('keeps AR fixed when only OD changes on a map without ApproachRate', () => {
    const old = parseBeatmap(CONSTANT_TEMPO_OSU.replace('ApproachRate:9\n', '')).difficulty;
    expect(old.approachRate).toBe(8); // falls back to OD
    const result = applySettings(old, { overallDifficulty: 5 });
    expect(result.approachRate).toBe(8);
    expect(result.overallDifficulty).toBe(5);
  });
});
