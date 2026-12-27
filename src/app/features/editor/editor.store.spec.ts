import { TestBed } from '@angular/core/testing';
import { zipSync } from 'fflate';
import { CONSTANT_TEMPO_OSU, VARIABLE_TIMING_OSU, textBytes } from '../../core/testing/fixtures';
import { LibraryService } from '../../data/library.service';
import { LIBRARY_STORAGE, MemoryLibraryStore } from '../../data/library.store';
import { EditorStore, settingsLabel, uniqueDifficulties } from './editor.store';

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

  it('gives the preview the objects of the edited section, at its settings and speed', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    store.setSection({ startMs: 4000, endMs: 12500 });
    store.leadInMs.set(1000);
    const before = store.previewMap()!;
    expect(before.objects.map((o) => [o.kind, o.startMs])).toEqual([
      ['spinner', 1000],
      ['circle', 9000],
    ]);

    store.setRate(2);
    store.setSettings({ ...store.settings(), circleSize: 7 });
    const after = store.previewMap()!;
    expect(after.objects.map((o) => o.startMs)).toEqual([1000, 5000]);
    expect(after.radius).toBeLessThan(before.radius);

    store.setSection({ startMs: 6000, endMs: 11000 });
    expect(store.previewMap()).toBeNull();
  });

  it('adds 12+ sections without a cap and removes them cleanly', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    store.setSection({ startMs: 1000, endMs: 3000 });

    store.addSection();
    expect(store.sections()).toEqual([
      { startMs: 1000, endMs: 3000 },
      { startMs: 3000, endMs: 5000 },
    ]);
    expect(store.activeIndex()).toBe(1);
    store.setSection({ startMs: 11000, endMs: 13000 });
    // No room after the map ends: the new one goes before.
    store.addSection();
    expect(store.section()).toEqual({ startMs: 9000, endMs: 11000 });
    // Never on top of another section while there is room elsewhere.
    store.addSection();
    expect(store.section()).toEqual({ startMs: 7000, endMs: 9000 });

    for (let i = store.sections().length; i < 12; i++) {
      store.addSection();
    }
    expect(store.sections()).toHaveLength(12);
    expect(store.canAddSection()).toBe(true);
    expect(store.activeIndex()).toBe(11);

    store.selectSection(1);
    store.removeSection();
    expect(store.sections()).toHaveLength(11);
    expect(store.section()).toEqual({ startMs: 9000, endMs: 11000 });
    store.selectSection(10);
    store.removeSection();
    expect(store.activeIndex()).toBe(9);
    while (store.sections().length > 1) {
      store.removeSection();
    }
    expect(store.sections()).toEqual([{ startMs: 1000, endMs: 3000 }]);
    expect(store.canRemoveSection()).toBe(false);
    store.removeSection();
    expect(store.sections()).toHaveLength(1);
  });

  it('duplicates the active section right after it, copying range, settings and rate', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    store.setSection({ startMs: 1000, endMs: 3000 });
    store.setSettings({ ...store.settings(), approachRate: 10 });
    store.setRate(1.25);
    store.addSection();
    store.setSection({ startMs: 4000, endMs: 6000 });

    // Duplicate section 0 (index 0): copy inserts at index 1 and becomes active.
    store.selectSection(0);
    store.duplicateSection();
    expect(store.activeIndex()).toBe(1);
    expect(store.sections()).toEqual([
      { startMs: 1000, endMs: 3000 },
      { startMs: 1000, endMs: 3000 },
      { startMs: 4000, endMs: 6000 },
    ]);
    expect(store.settings().approachRate).toBe(10);
    expect(store.rate()).toBe(1.25);
    // Modifying the duplicate does not mutate the original.
    store.setRate(1.5);
    expect(store.sectionRates()).toEqual([1.25, 1.5, 1.25]);
  });

  it('deduplicates unique audio clip count when sections share window and rate', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    store.setSection({ startMs: 1000, endMs: 5000 });
    store.duplicateSection();
    store.setSettings({ ...store.settings(), approachRate: 10 });
    store.duplicateSection();
    store.setSettings({ ...store.settings(), circleSize: 6 });
    expect(store.sections()).toHaveLength(3);
    expect(store.uniqueAudioClipCount()).toBe(1);

    // Changing speed on one creates a second unique audio clip.
    store.setRate(1.2);
    expect(store.uniqueAudioClipCount()).toBe(2);
    expect(store.estimatedExportBytes()).toBeGreaterThan(0);
    expect(store.largeExportWarning()).toBe(false);
  });

  it('plans every section', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    store.setSection({ startMs: 1000, endMs: 2000 });
    store.addSection();
    store.setSection({ startMs: 6000, endMs: 11000 });
    expect(store.plans().map((p) => p.ok)).toEqual([true, false]);
    expect(store.plan()?.ok).toBe(false);
  });

  it('keeps settings separate for each section', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    const original = store.settings();
    store.setSettings({ ...original, approachRate: 10 });
    store.addSection();
    expect(store.settings()).toEqual(original);
    store.setSettings({ ...original, circleSize: 6 });
    store.selectSection(0);
    expect(store.settings().approachRate).toBe(10);
    store.resetSettings();
    expect(store.settings()).toEqual(original);
    store.selectSection(1);
    expect(store.settings().circleSize).toBe(6);
    store.removeSection(0);
    expect(store.sectionSettings()).toEqual([{ ...original, circleSize: 6 }]);
  });

  it('keeps a rate for each section and converts AR / OD for it', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    expect(store.rate()).toBe(1);
    expect(store.bpm()).toBe(120);

    store.setRate(1.5);
    expect(store.rate()).toBe(1.5);
    // AR 9 at 1.5x = 10.33 (written as 10), OD 8 = 9.78. CS and HP stay.
    expect(store.writtenSettings()).toEqual({ approachRate: 10, circleSize: 4, overallDifficulty: 9.8, drainRate: 5 });
    expect(store.settings().approachRate).toBe(9);

    // The lead-in is heard at 1.5x, so it covers 1.5x as much of the song.
    store.setSection({ startMs: 4000, endMs: 13000 });
    store.leadInMs.set(1000);
    const state = store.plan();
    expect(state?.ok && state.plan.audioStartMs).toBe(2500);

    // Setting a shown value stores the 1x value behind it; the other values keep theirs.
    store.setRate(1.2);
    expect(store.writtenSettings().approachRate).toBe(9.7);
    store.setWrittenSettings({ ...store.writtenSettings(), approachRate: 8 });
    expect(store.writtenSettings()).toEqual({ approachRate: 8, circleSize: 4, overallDifficulty: 8.9, drainRate: 5 });
    expect(store.settings().overallDifficulty).toBe(8);
    // AR 8 = 750 ms at 1.2x, so 900 ms at 1x = AR 7.
    expect(store.settings().approachRate).toBeCloseTo(7);
    store.resetSettings();
    expect(store.settings().approachRate).toBe(9);

    // A new section starts at the rate of the one being edited; each keeps its own.
    store.addSection();
    expect(store.rate()).toBe(1.2);
    store.setRate(0.5);
    store.selectSection(0);
    expect(store.rate()).toBe(1.2);
    store.removeSection(0);
    expect(store.sectionRates()).toEqual([0.5]);
    store.setRate(9);
    expect(store.rate()).toBe(2);
  });

  it('shares settings across sections while locked', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    const original = store.settings();
    store.addSection();
    store.setSettings({ ...original, circleSize: 6 });

    // Locking copies the edited section's settings to every section.
    store.setSettingsLocked(true);
    expect(store.sectionSettings()).toEqual([
      { ...original, circleSize: 6 },
      { ...original, circleSize: 6 },
    ]);
    // Changes and resets apply to all; new sections start with the shared values.
    store.setSettings({ ...original, circleSize: 6, approachRate: 10 });
    store.addSection();
    expect(store.settings()).toEqual({ ...original, circleSize: 6, approachRate: 10 });
    expect(new Set(store.sectionSettings().map((s) => JSON.stringify(s))).size).toBe(1);
    store.resetSettings();
    expect(store.sectionSettings()).toEqual([original, original, original]);

    // Unlocking keeps the shared values; each section can then change on its own.
    store.setSettings({ ...original, drainRate: 7 });
    store.setSettingsLocked(false);
    store.setSettings({ ...original, drainRate: 2 });
    expect(store.sectionSettings().map((s) => s.drainRate)).toEqual([7, 7, 2]);
    store.addSection();
    expect(store.settings()).toEqual(original);
  });

  it('shares the speed across sections while locked', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    store.addSection();
    store.setRate(1.5);
    store.selectSection(0);

    store.setRateLocked(true);
    expect(store.sectionRates()).toEqual([1, 1]);
    store.setRate(1.25);
    store.addSection();
    expect(store.sectionRates()).toEqual([1.25, 1.25, 1.25]);

    store.setRateLocked(false);
    store.setRate(0.75);
    expect(store.sectionRates()).toEqual([1.25, 1.25, 0.75]);
    // Settings stay per section while only the speed is locked.
    expect(store.settingsLocked()).toBe(false);
  });

  it('applies locked settings and speed across 8 sections and new ones', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    for (let i = 1; i < 8; i++) {
      store.addSection();
    }
    expect(store.sections()).toHaveLength(8);
    store.setSettingsLocked(true);
    store.setRateLocked(true);
    store.setSettings({ ...store.settings(), approachRate: 10 });
    store.setRate(1.1);
    store.addSection();
    expect(store.sections()).toHaveLength(9);
    expect(store.sectionSettings().every((s) => s.approachRate === 10)).toBe(true);
    expect(store.sectionRates().every((r) => r === 1.1)).toBe(true);
  });

  it('shares timestamps across sections while sectionLocked is true', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties.find((d) => d.fileName === 'easy.osu')!.difficultyId);
    store.setSection({ startMs: 1000, endMs: 4000 });
    store.addSection();
    store.setSection({ startMs: 5000, endMs: 9000 });
    store.selectSection(0);

    // Locking copies the active section's timestamps to every section.
    store.setSectionLocked(true);
    expect(store.sections()).toEqual([
      { startMs: 1000, endMs: 4000 },
      { startMs: 1000, endMs: 4000 },
    ]);

    // Updating the active section updates all of them; adding a section copies the locked range.
    store.setSection({ startMs: 2000, endMs: 6000 });
    store.addSection();
    expect(store.sections()).toEqual([
      { startMs: 2000, endMs: 6000 },
      { startMs: 2000, endMs: 6000 },
      { startMs: 2000, endMs: 6000 },
    ]);

    // Unlocking lets each section diverge again.
    store.setSectionLocked(false);
    store.setSection({ startMs: 3000, endMs: 7000 });
    expect(store.sections()).toEqual([
      { startMs: 2000, endMs: 6000 },
      { startMs: 2000, endMs: 6000 },
      { startMs: 3000, endMs: 7000 },
    ]);
  });

  it('labels changed settings and keeps same-range sections with other settings', () => {
    const original = { approachRate: 9, circleSize: 4, overallDifficulty: 8, drainRate: 5 };
    expect(settingsLabel(original, original)).toBe('');
    expect(settingsLabel({ ...original, approachRate: 10, drainRate: 6.5 }, original)).toBe('AR10 HP6.5');
    const range = { startMs: 1000, endMs: 3000 };
    const harder = { ...original, approachRate: 10 };
    expect(
      uniqueDifficulties([{ startMs: 5000, endMs: 6000 }, range, range, range], [original, original, harder, original]),
    ).toEqual([
      { section: range, settings: original, rate: 1 },
      { section: range, settings: harder, rate: 1 },
      { section: { startMs: 5000, endMs: 6000 }, settings: original, rate: 1 },
    ]);
    // The same range at another speed is another difficulty.
    expect(uniqueDifficulties([range, range], [original, original], [1, 1.5])).toEqual([
      { section: range, settings: original, rate: 1 },
      { section: range, settings: original, rate: 1.5 },
    ]);
  });

  it('resets settings to the original values', async () => {
    const { store, map } = await setup();
    await store.load(map.difficulties[0].difficultyId);
    const original = store.settings();
    store.setSettings({ ...original, approachRate: 10 });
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
