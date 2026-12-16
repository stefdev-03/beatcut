import { Beatmap } from 'osu-classes';
import { StandardRuleset } from 'osu-standard-stable';

const ruleset = new StandardRuleset();

/**
 * osu!standard star rating (no mods), rounded to two decimals.
 * Returns null when the calculator fails or gives a non-finite value.
 * The input beatmap is not changed: the ruleset converts it into a new osu!standard beatmap.
 */
export function calculateStarRating(beatmap: Beatmap): number | null {
  try {
    const standard = ruleset.applyToBeatmap(beatmap);
    const { starRating } = ruleset.createDifficultyCalculator(standard).calculate();
    return Number.isFinite(starRating) ? Math.round(starRating * 100) / 100 : null;
  } catch {
    return null;
  }
}

/** Colour stops of osu!'s star rating spectrum (difficulty colours), as [stars, hex]. */
const SPECTRUM: readonly (readonly [number, string])[] = [
  [0.1, '#4290fb'],
  [1.25, '#4fc0ff'],
  [2.0, '#4fffd5'],
  [2.5, '#7cff4f'],
  [3.3, '#f6f05c'],
  [4.2, '#ff8068'],
  [4.9, '#ff4e6f'],
  [5.8, '#c645b8'],
  [6.7, '#6563de'],
  [7.7, '#18158e'],
  [9.0, '#000000'],
];

/** Colour shown for ratings below the spectrum's first stop. */
const BELOW_SPECTRUM = '#aaaaaa';

/** Gamma used when blending between stops (matches osu!'s gradient). */
const GAMMA = 2.2;

/**
 * Difficulty colour for a star rating, as `#rrggbb`: grey below 0.1★, then osu!'s spectrum
 * (blue → cyan → green → yellow → red → pink → purple → navy), black from 9★ up.
 */
export function starRatingColor(stars: number): string {
  if (!Number.isFinite(stars) || stars < SPECTRUM[0][0]) {
    return BELOW_SPECTRUM;
  }
  const last = SPECTRUM[SPECTRUM.length - 1];
  if (stars >= last[0]) {
    return last[1];
  }
  // Ratings are shown with two decimals, so blend at that precision.
  const value = Math.round(stars * 100) / 100;
  for (let i = 1; i < SPECTRUM.length; i++) {
    const [toStars, toHex] = SPECTRUM[i];
    if (value < toStars) {
      const [fromStars, fromHex] = SPECTRUM[i - 1];
      return mixGamma(fromHex, toHex, (value - fromStars) / (toStars - fromStars));
    }
  }
  return last[1];
}

/** True when white text or an outline is needed to see this colour on a dark background. */
export function isDarkColor(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  // Rec. 709 luma on 0–255 channels.
  return 0.2126 * r + 0.7152 * g + 0.0722 * b < 60;
}

/**
 * The difficulty colour for use as text on the dark theme: the spectrum colour itself, or for the
 * near-black end (about 7.5★ and up) the same hue mixed 60% towards white so it stays readable.
 */
export function starRatingTextColor(stars: number): string {
  const color = starRatingColor(stars);
  if (!isDarkColor(color)) {
    return color;
  }
  const mixed = hexToRgb(color).map((c) => Math.round(c + (255 - c) * 0.6));
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function mixGamma(fromHex: string, toHex: string, t: number): string {
  const from = hexToRgb(fromHex);
  const to = hexToRgb(toHex);
  const mixed = from.map((a, i) => {
    const ga = a ** GAMMA;
    const gb = to[i] ** GAMMA;
    return Math.round((ga + (gb - ga) * t) ** (1 / GAMMA));
  });
  return `#${mixed.map((c) => c.toString(16).padStart(2, '0')).join('')}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff];
}
