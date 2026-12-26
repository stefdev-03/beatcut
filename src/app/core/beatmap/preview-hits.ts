import { Beatmap, HitSample } from 'osu-classes';
import { isSlider, isSpinner, objectEndTime } from './timing';

export type HitsoundName = 'normal' | 'whistle' | 'finish' | 'clap';

/** One moment a hitsound plays, in the map's own time. */
export interface PreviewHit {
  timeMs: number;
  sounds: HitsoundName[];
  /** Volume the map gives it, 0-1. */
  volume: number;
}

/** osu! never plays hitsounds quieter than this. */
const MIN_VOLUME = 0.08;
/** osu! reads the volume slightly after the note, so points placed a little late still count. */
const VOLUME_LENIENCY_MS = 5;

/**
 * Every hitsound of a map in order: on circles, on the start, turns and end of sliders, and at
 * the end of spinners.
 */
export function previewHits(beatmap: Beatmap): PreviewHit[] {
  const hits: PreviewHit[] = [];
  const add = (timeMs: number, samples: readonly HitSample[]) => {
    const own = samples.find((sample) => sample.volume > 0)?.volume;
    const volume = own ?? beatmap.controlPoints.samplePointAt(timeMs + VOLUME_LENIENCY_MS).volume;
    hits.push({
      timeMs,
      sounds: soundNames(samples),
      volume: Math.min(1, Math.max(MIN_VOLUME, volume / 100)),
    });
  };
  for (const object of beatmap.hitObjects) {
    const endMs = objectEndTime(beatmap, object);
    if (isSlider(object)) {
      const spans = object.repeats + 1;
      for (let node = 0; node <= spans; node++) {
        const timeMs = object.startTime + ((endMs - object.startTime) * node) / spans;
        add(timeMs, object.nodeSamples[node] ?? object.samples);
      }
    } else {
      add(isSpinner(object) ? endMs : object.startTime, object.samples);
    }
  }
  return hits.sort((a, b) => a.timeMs - b.timeMs);
}

/** The normal sound always plays; the others are added on top of it. */
function soundNames(samples: readonly HitSample[]): HitsoundName[] {
  const has = (name: string) => samples.some((sample) => sample.hitSound === name);
  const names: HitsoundName[] = ['normal'];
  if (has('Whistle')) names.push('whistle');
  if (has('Finish')) names.push('finish');
  if (has('Clap')) names.push('clap');
  return names;
}
