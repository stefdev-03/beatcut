import { HitsoundName } from '../../core/beatmap/preview-hits';

export type Hitsounds = Partial<Record<HitsoundName, AudioBuffer>>;

const NAMES: readonly HitsoundName[] = ['normal', 'whistle', 'finish', 'clap'];

/** Loads the hitsounds in public/hitsounds. One that fails is left out, so the music still plays. */
export async function loadHitsounds(context: AudioContext): Promise<Hitsounds> {
  const sounds: Hitsounds = {};
  await Promise.all(
    NAMES.map(async (name) => {
      try {
        const response = await fetch(`/hitsounds/hit${name}.wav`);
        if (!response.ok) return;
        sounds[name] = await context.decodeAudioData(await response.arrayBuffer());
      } catch {
        // Left out.
      }
    }),
  );
  return sounds;
}
