import { Beatmap } from 'osu-classes';
import { Slider, Spinner, StandardRuleset } from 'osu-standard-stable';
import { objectEndTime } from './timing';

type Rgb = readonly [red: number, green: number, blue: number];

/** Colours osu! uses when a map has no combo colours of its own. */
const DEFAULT_COMBO_COLORS: readonly Rgb[] = [
  [255, 192, 0],
  [0, 202, 0],
  [18, 124, 255],
  [242, 24, 57],
];
/** Colours whose channels differ by less than this count as grey or white. */
const GREY_RANGE = 0.08;

const ruleset = new StandardRuleset();

export interface Point {
  x: number;
  y: number;
}

interface PreviewObjectBase extends Point {
  startMs: number;
  endMs: number;
  /** Number shown on the object: its place in the combo, from 1. */
  comboNumber: number;
  /** CSS colour of its combo. */
  color: string;
}

export interface PreviewCircle extends PreviewObjectBase {
  kind: 'circle';
}

export interface PreviewSlider extends PreviewObjectBase {
  kind: 'slider';
  /** The curve from head to tail, in playfield pixels. */
  path: Point[];
  /** CSS colour of its body: a dark shade of the combo colour. */
  trackColor: string;
  /** Times the ball turns around (0 = head to tail once). */
  repeats: number;
}

export interface PreviewSpinner extends PreviewObjectBase {
  kind: 'spinner';
}

export type PreviewObject = PreviewCircle | PreviewSlider | PreviewSpinner;

/** What the object preview draws. Positions are osu! playfield pixels (512 x 384). */
export interface PreviewMap {
  objects: PreviewObject[];
  /** Circle radius, from CS. */
  radius: number;
  /** How long before its time an object appears, from AR. */
  preemptMs: number;
  fadeInMs: number;
}

/**
 * Turns a map into simple shapes to draw, with osu!'s stacking and combo numbers applied.
 * Times stay those of `beatmap`, so a cut map lines up with its own audio. Does not change it.
 */
export function previewObjects(beatmap: Beatmap): PreviewMap {
  const standard = ruleset.applyToBeatmap(beatmap);
  const mapColors = beatmap.colors.comboColors.map((c): Rgb => [c.red, c.green, c.blue]);
  const colors = strongColors(mapColors.length > 0 ? mapColors : DEFAULT_COMBO_COLORS);
  const objects = standard.hitObjects.map((object, i): PreviewObject => {
    const { x, y } = object.stackedStartPosition;
    const { color, trackColor } = colors[object.comboIndexWithOffsets % colors.length];
    const base = {
      x,
      y,
      startMs: object.startTime,
      endMs: objectEndTime(beatmap, beatmap.hitObjects[i]),
      comboNumber: object.currentComboIndex + 1,
      color,
    };
    if (object instanceof Slider) {
      // Curve points are relative to the head.
      const path = object.path.path.map((point) => ({ x: x + point.x, y: y + point.y }));
      return { ...base, kind: 'slider', path, trackColor, repeats: object.repeats };
    }
    return { ...base, kind: object instanceof Spinner ? 'spinner' : 'circle' };
  });
  const first = standard.hitObjects[0];
  return {
    objects,
    radius: first?.radius ?? 0,
    preemptMs: first?.timePreempt ?? 0,
    fadeInMs: first?.timeFadeIn ?? 0,
  };
}

interface StrongColor {
  color: string;
  trackColor: string;
}

/**
 * Vivid versions of the combo colours, each with a dark shade for slider bodies. Pale and dull
 * colours look washed out on the black playfield, so they keep only their hue; grey and white
 * have none, so they become the osu! colour least like the others.
 */
function strongColors(colors: readonly Rgb[]): StrongColor[] {
  const own = colors.map(toHueAndLightness);
  const used = own.flatMap((color) => (color ? [color.hue] : []));
  return own.map((color) => {
    const { hue, lightness } = color ?? unusedColor(used);
    if (!color) used.push(hue);
    const light = Math.round(Math.min(0.55, Math.max(0.45, lightness)) * 100);
    return { color: `hsl(${hue} 95% ${light}%)`, trackColor: `hsl(${hue} 80% 20%)` };
  });
}

interface HueAndLightness {
  /** Degrees, 0-359. */
  hue: number;
  /** 0-1. */
  lightness: number;
}

/** Null for grey and white, which have no hue. */
function toHueAndLightness([red, green, blue]: Rgb): HueAndLightness | null {
  const [r, g, b] = [red / 255, green / 255, blue / 255];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const range = max - min;
  if (range < GREY_RANGE) return null;
  const sector =
    max === r ? ((g - b) / range + 6) % 6 : max === g ? (b - r) / range + 2 : (r - g) / range + 4;
  return { hue: Math.round(sector * 60) % 360, lightness: (max + min) / 2 };
}

/** The default combo colour whose hue is furthest from every hue in `used`. */
function unusedColor(used: readonly number[]): HueAndLightness {
  const distance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));
  const gap = ({ hue }: HueAndLightness) => Math.min(...used.map((other) => distance(hue, other)));
  return DEFAULT_COMBO_COLORS.flatMap((color) => toHueAndLightness(color) ?? []).reduce(
    (best, color) => (gap(color) > gap(best) ? color : best),
  );
}

/** Which pass over the slider the ball is on at `timeMs` (0 = the first), and how far along it. */
function sliderSpan(slider: PreviewSlider, timeMs: number): { span: number; progress: number } {
  const spans = slider.repeats + 1;
  const duration = slider.endMs - slider.startMs;
  const total = duration > 0 ? ((timeMs - slider.startMs) / duration) * spans : 0;
  const passed = Math.max(0, Math.min(spans, total));
  const span = Math.min(spans - 1, Math.floor(passed));
  return { span, progress: passed - span };
}

/** Where the slider ball is at `timeMs`; it stays on the ends before and after the slider. */
export function sliderBallAt(slider: PreviewSlider, timeMs: number): Point {
  const { span, progress } = sliderSpan(slider, timeMs);
  return pointAlong(slider.path, span % 2 === 0 ? progress : 1 - progress) ?? slider;
}

/** Which slider ends still have the ball turning around on them. */
export function reverseArrowsAt(
  slider: PreviewSlider,
  timeMs: number,
): { head: boolean; tail: boolean } {
  const { span } = sliderSpan(slider, timeMs);
  // Turn n (from 0) happens at the end of span n: on the tail when n is even, else on the head.
  const next = (even: boolean) => span + ((span % 2 === 0) === even ? 0 : 1);
  return {
    // The head circle covers this end until the slider starts.
    head: timeMs >= slider.startMs && next(false) < slider.repeats,
    tail: next(true) < slider.repeats,
  };
}

/** The point at a fraction (0-1) of the length of a line through `path`; null when it is empty. */
function pointAlong(path: readonly Point[], fraction: number): Point | null {
  const lengths = path.map((p, i) =>
    i === 0 ? 0 : Math.hypot(p.x - path[i - 1].x, p.y - path[i - 1].y),
  );
  let left = lengths.reduce((sum, length) => sum + length, 0) * fraction;
  for (let i = 1; i < path.length; i++) {
    if (left <= lengths[i] && lengths[i] > 0) {
      const t = left / lengths[i];
      const from = path[i - 1];
      return { x: from.x + (path[i].x - from.x) * t, y: from.y + (path[i].y - from.y) * t };
    }
    left -= lengths[i];
  }
  return path.at(-1) ?? null;
}
