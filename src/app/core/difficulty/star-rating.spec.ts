import { describe, expect, it } from 'vitest';
import { parseBeatmap } from '../beatmap/parse';
import { CONSTANT_TEMPO_OSU } from '../testing/fixtures';
import { calculateStarRating, isDarkColor, starRatingColor, starRatingTextColor } from './star-rating';

describe('starRatingColor', () => {
  it('uses the exact colour at each spectrum stop', () => {
    expect(starRatingColor(0.1)).toBe('#4290fb');
    expect(starRatingColor(2)).toBe('#4fffd5');
    expect(starRatingColor(4.2)).toBe('#ff8068');
    expect(starRatingColor(6.7)).toBe('#6563de');
  });

  it('is grey below 0.1 stars and black from 9 stars', () => {
    expect(starRatingColor(0)).toBe('#aaaaaa');
    expect(starRatingColor(0.05)).toBe('#aaaaaa');
    expect(starRatingColor(9)).toBe('#000000');
    expect(starRatingColor(12.5)).toBe('#000000');
    expect(starRatingColor(Number.NaN)).toBe('#aaaaaa');
  });

  it('blends between stops with gamma 2.2', () => {
    // Halfway between #4fffd5 (2.0) and #7cff4f (2.5).
    const mix = (a: number, b: number) => Math.round(((a ** 2.2 + b ** 2.2) / 2) ** (1 / 2.2));
    const hex = (n: number) => n.toString(16).padStart(2, '0');
    expect(starRatingColor(2.25)).toBe(`#${hex(mix(0x4f, 0x7c))}ff${hex(mix(0xd5, 0x4f))}`);
  });
});

describe('isDarkColor', () => {
  it('flags the navy/black end only', () => {
    expect(isDarkColor(starRatingColor(8.5))).toBe(true);
    expect(isDarkColor(starRatingColor(9))).toBe(true);
    expect(isDarkColor(starRatingColor(5))).toBe(false);
    expect(isDarkColor(starRatingColor(1))).toBe(false);
  });
});

describe('starRatingTextColor', () => {
  it('keeps bright colours and lightens the near-black end', () => {
    expect(starRatingTextColor(4.2)).toBe('#ff8068');
    expect(starRatingTextColor(9)).toBe('#999999');
    expect(starRatingTextColor(7.7)).toBe('#a3a1d2');
    expect(isDarkColor(starRatingTextColor(12))).toBe(false);
  });
});

describe('calculateStarRating', () => {
  it('returns a positive rating with two decimals and leaves the beatmap unchanged', () => {
    const beatmap = parseBeatmap(CONSTANT_TEMPO_OSU);
    const before = beatmap.hitObjects.map((h) => h.startTime);
    const stars = calculateStarRating(beatmap);
    expect(stars).not.toBeNull();
    expect(stars!).toBeGreaterThan(0);
    expect(Math.round(stars! * 100) / 100).toBe(stars);
    expect(beatmap.hitObjects.map((h) => h.startTime)).toEqual(before);
  });
});
