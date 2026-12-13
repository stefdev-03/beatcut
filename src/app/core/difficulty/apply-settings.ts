import { BeatmapDifficultySection } from 'osu-classes';
import { cleanFloat } from '../beatmap/serialize';

/** The four difficulty settings a player can change. Range 0-10, step 0.1. */
export interface DifficultySettings {
  approachRate: number;
  circleSize: number;
  overallDifficulty: number;
  drainRate: number;
}

export const SETTING_MIN = 0;
export const SETTING_MAX = 10;

/** Clamps to 0-10 and rounds to one decimal. Returns null for values that are not numbers. */
export function clampSetting(value: number): number | null {
  if (!Number.isFinite(value)) {
    return null;
  }
  const clamped = Math.min(SETTING_MAX, Math.max(SETTING_MIN, value));
  return Math.round(clamped * 10) / 10;
}

/**
 * The current settings as clean decimals. osu-parsers stores them as 32-bit floats
 * (7.3 reads back as 7.300000190734863), so they are tidied for display and comparison.
 */
export function readSettings(difficulty: BeatmapDifficultySection): DifficultySettings {
  return {
    approachRate: cleanFloat(difficulty.approachRate),
    circleSize: cleanFloat(difficulty.circleSize),
    overallDifficulty: cleanFloat(difficulty.overallDifficulty),
    drainRate: cleanFloat(difficulty.drainRate),
  };
}

/**
 * Returns a copy of `difficulty` with the given settings applied (clamped to 0-10, step 0.1).
 * Missing or invalid values keep the original. AR is always written explicitly, because old maps
 * without an ApproachRate use OD for AR and would otherwise change AR when OD changes.
 */
export function applySettings(
  difficulty: BeatmapDifficultySection,
  settings: Partial<DifficultySettings>,
): BeatmapDifficultySection {
  const result = difficulty.clone();
  const pick = (key: keyof DifficultySettings) => {
    const value = settings[key];
    return (value === undefined ? null : clampSetting(value)) ?? difficulty[key];
  };
  result.approachRate = pick('approachRate');
  result.circleSize = pick('circleSize');
  result.overallDifficulty = pick('overallDifficulty');
  result.drainRate = pick('drainRate');
  return result;
}
