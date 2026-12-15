import { TestBed } from '@angular/core/testing';
import { zipSync } from 'fflate';
import { CONSTANT_TEMPO_OSU, VARIABLE_TIMING_OSU, textBytes } from '../../core/testing/fixtures';
import { LibraryService } from '../../data/library.service';
import { LIBRARY_STORAGE, MemoryLibraryStore } from '../../data/library.store';
import { EditorStore } from './editor.store';

async function setup(entries: Record<string, string> = { 'easy.osu': CONSTANT_TEMPO_OSU, 'hard.osu': VARIABLE_TIMING_OSU }) {
  TestBed.configureTestingModule({
    providers: [{ provide: LIBRARY_STORAGE, useValue: new MemoryLibraryStore() }, EditorStore],
  });
  const zipped = zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, textBytes(v)])));
  const result = await TestBed.inject(LibraryService).importFile(
    new File([zipped as Uint8Array<ArrayBuffer>], 'set.osz'),
  );
  if (result.status !== 'imported') throw new Error('import failed');
  return { store: TestBed.inject(EditorStore), map: result.map };
}

describe('EditorStore', () => {
  it('loads a difficulty with its objects, settings and a default section', async () => {
    const { store, map } = await setup();
    const difficulty = map.difficulties.find((d) => d.fileName === 'easy.osu')!;
    await store.load(difficulty.difficultyId);

    expect(store.loadState()).toEqual({ status: 'ready' });
    const session = store.session()!;
    expect(session.difficulty.difficultyId).toBe(difficulty.difficultyId);
    expect(session.startTimes).toEqual([1000, 1500, 4000, 12000]);
    expect(session.timelineEndMs).toBe(13000);
    expect(store.settings()).toEqual({ approachRate: 9, circleSize: 4, overallDifficulty: 8, drainRate: 5 });
    // Densest 20 s window starts at the first object, clamped to the timeline.
    expect(store.section()).toEqual({ startMs: 1000, endMs: 13000 });
  });

  it('reports a missing difficulty as not found', async () => {
    const { store } = await setup();
    await store.load('nope');
    expect(store.loadState()).toEqual({ status: 'not-found' });
    expect(store.session()).toBeNull();
  });

  it('plans the current section and updates with it', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);

    store.setSection({ startMs: 2000, endMs: 4500 });
    store.leadInMs.set(500);
    const state = store.plan();
    expect(state?.ok).toBe(true);
    if (!state?.ok) return;
    expect(state.plan.section).toEqual({ startMs: 1500, endMs: 5000 });
    expect(state.plan.expanded).toBe(true);
    expect(state.plan.objectCount).toBe(2);
    expect(state.plan.audioStartMs).toBe(1000);

    store.setSection({ startMs: 6000, endMs: 11000 });
    expect(store.plan()).toEqual({ ok: false, message: 'There are no hit objects in this section.' });
  });

  it('resets settings to the original values', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties[0].difficultyId);
    const original = store.settings();
    store.settings.set({ ...original, approachRate: 10 });
    store.resetSettings();
    expect(store.settings()).toEqual(original);
  });

  it('remembers the audio offset', async () => {
    const { store } = await setup();
    store.setOffset(-15);
    expect(store.offsetMs()).toBe(-15);
    expect(localStorage.getItem('beatcut.audioOffsetMs')).toBe('-15');
    localStorage.removeItem('beatcut.audioOffsetMs');
  });

  it('shows an export error when the song file is missing', async () => {
    const { store, map } = await setup({ 'easy.osu': CONSTANT_TEMPO_OSU });
    await store.load(map.difficulties[0].difficultyId);
    await store.exportMap();
    expect(store.exportState()).toEqual({
      status: 'error',
      message: 'The song file is missing from this set, so it cannot be cut.',
    });
  });

  it('shows an export error when the song cannot be decoded', async () => {
    const { store, map } = await setup({ 'easy.osu': CONSTANT_TEMPO_OSU, 'audio.mp3': 'not really audio' });
    await store.load(map.difficulties[0].difficultyId);
    await store.exportMap();
    const state = store.exportState();
    expect(state.status).toBe('error');
    // jsdom has no Web Audio API, so decoding fails like an unsupported format would.
    expect(state.status === 'error' && state.message).toMatch(/cannot decode audio|could not be decoded/);
  });
});
