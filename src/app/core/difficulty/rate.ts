import { clampSetting, DifficultySettings } from './apply-settings';

/*
 * Playback rate (speed) of a practice map.
 *
 * A rate-changed map is written so that playing it at 1x feels like playing the original at
 * the rate: every time and beat length is divided by the rate, and AR / OD are converted so the
 * approach time and hit windows in milliseconds are divided by the rate too (the same thing DT
 * and HT do in game). CS and HP don't depend on time and stay the same.
 */

export const RATE_MIN = 0.1;
export const RATE_MAX = 2;
export const DEFAULT_RATE = 1;

/** Clamps a rate to 0.1-2 and rounds it to two decimals. Returns null for values that are not numbers. */
export function clampRate(rate: number): number | null {
  if (!Number.isFinite(rate)) {
    return null;
  }
  return Math.round(Math.min(RATE_MAX, Math.max(RATE_MIN, rate)) * 100) / 100;
}

/** Approach time (preempt) in ms of an AR: 1800 ms at AR 0, 1200 ms at AR 5, 450 ms at AR 10. */
export function approachRateToMs(ar: number): number {
  return ar < 5 ? 1800 - 120 * ar : 1950 - 150 * ar;
}

export function msToApproachRate(ms: number): number {
  return ms > 1200 ? (1800 - ms) / 120 : (1950 - ms) / 150;
}

/** Hit window for a 300 in ms: 80 ms at OD 0, 20 ms at OD 10. */
export function overallDifficultyToMs(od: number): number {
  return 80 - 6 * od;
}

export function msToOverallDifficulty(ms: number): number {
  return (80 - ms) / 6;
}

/** The AR that plays at 1x like `ar` at `rate` (not clamped, e.g. AR 9 at 1.5x is 10.33). */
export function approachRateAtRate(ar: number, rate: number): number {
  return rate === 1 ? ar : msToApproachRate(approachRateToMs(ar) / rate);
}

/** The OD that plays at 1x like `od` at `rate` (not clamped, e.g. OD 10 at 1.5x is 11.11). */
export function overallDifficultyAtRate(od: number, rate: number): number {
  return rate === 1 ? od : msToOverallDifficulty(overallDifficultyToMs(od) / rate);
}

/** The settings a map at `rate` is written with: AR / OD converted, then clamped to 0-10 (step 0.1). */
export function settingsAtRate(settings: DifficultySettings, rate: number): DifficultySettings {
  const clean = (value: number) => clampSetting(value) ?? 0;
  return {
    approachRate: clean(approachRateAtRate(settings.approachRate, rate)),
    circleSize: clean(settings.circleSize),
    overallDifficulty: clean(overallDifficultyAtRate(settings.overallDifficulty, rate)),
    drainRate: clean(settings.drainRate),
  };
}

/**
 * The 1x settings that give `written` at `rate` (the inverse of settingsAtRate before clamping).
 * Used when the player sets a value while a rate is chosen.
 */
export function settingsBeforeRate(written: DifficultySettings, rate: number): DifficultySettings {
  return {
    ...written,
    approachRate: approachRateAtRate(written.approachRate, 1 / rate),
    overallDifficulty: overallDifficultyAtRate(written.overallDifficulty, 1 / rate),
  };
}

/** "1.5x", "0.75x": the rate with up to two decimals. */
export function formatRate(rate: number): string {
  return `${Number(rate.toFixed(2))}x`;
}
