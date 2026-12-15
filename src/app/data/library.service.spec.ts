import { TestBed } from '@angular/core/testing';
import { zipSync } from 'fflate';
import { CONSTANT_TEMPO_OSU, NON_STANDARD_OSU, VARIABLE_TIMING_OSU, textBytes } from '../core/testing/fixtures';
import { LibraryService } from './library.service';
import { LIBRARY_STORAGE, LibraryStorage, LibraryStorageError, MemoryLibraryStore } from './library.store';

function oszFile(name: string, entries: Record<string, string>): File {
  const zipped = zipSync(Object.fromEntries(Object.entries(entries).map(([k, v]) => [k, textBytes(v)])));
  return new File([zipped as Uint8Array<ArrayBuffer>], name);
}

function setup(storage: LibraryStorage = new MemoryLibraryStore()) {
  TestBed.configureTestingModule({ providers: [{ provide: LIBRARY_STORAGE, useValue: storage }] });
  return { service: TestBed.inject(LibraryService), storage };
}

describe('LibraryService', () => {
  it('imports a valid .osz, stores it and lists it', async () => {
    const { service, storage } = setup();
    await service.load();
    const result = await service.importFile(
      oszFile('set.osz', { 'easy.osu': CONSTANT_TEMPO_OSU, 'hard.osu': VARIABLE_TIMING_OSU }),
    );

    expect(result.status).toBe('imported');
    expect(service.maps()).toHaveLength(1);
    expect(service.difficultyCount()).toBe(2);
    const map = service.maps()[0];
    expect(await storage.get(map.id)).toEqual(map);
    expect(await service.readArchive(map.id)).toBeInstanceOf(Uint8Array);
  });

  it('keeps maps after a "refresh" (a new service reading the same storage)', async () => {
    const storage = new MemoryLibraryStore();
    const first = setup(storage).service;
    await first.importFile(oszFile('set.osz', { 'easy.osu': CONSTANT_TEMPO_OSU }));

    TestBed.resetTestingModule();
    const second = setup(storage).service;
    expect(second.loaded()).toBe(false);
    await second.load();
    expect(second.loaded()).toBe(true);
    expect(second.maps().map((m) => m.fileName)).toEqual(['set.osz']);
  });

  it('reports the same file imported twice as a duplicate', async () => {
    const { service } = setup();
    const file = oszFile('set.osz', { 'easy.osu': CONSTANT_TEMPO_OSU });
    const first = await service.importFile(file);
    const second = await service.importFile(file);

    expect(second.status).toBe('duplicate');
    expect(second.status !== 'error' && first.status !== 'error' && second.map.id).toBe(
      first.status !== 'error' && first.map.id,
    );
    expect(service.maps()).toHaveLength(1);
  });

  it.each([
    ['a text file', new File(['hello'], 'notes.osz'), /not an \.osz/i],
    ['a zip without .osu files', oszFile('x.osz', { 'readme.txt': 'hi' }), /no beatmap/i],
    ['a mania-only set', oszFile('mania.osz', { 'mania.osu': NON_STANDARD_OSU }), /no osu!standard/i],
    ['a damaged zip', new File([new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3])], 'broken.osz'), /damaged/i],
  ])('rejects %s with a clear message', async (_label, file, message) => {
    const { service } = setup();
    const result = await service.importFile(file);
    expect(result.status).toBe('error');
    expect(result.status === 'error' && result.message).toMatch(message);
    expect(service.maps()).toHaveLength(0);
  });

  it('finds a difficulty by its editor ID, even before the library is loaded', async () => {
    const storage = new MemoryLibraryStore();
    const result = await setup(storage).service.importFile(
      oszFile('set.osz', { 'easy.osu': CONSTANT_TEMPO_OSU, 'hard.osu': VARIABLE_TIMING_OSU }),
    );
    if (result.status !== 'imported') throw new Error('import failed');
    const wanted = result.map.difficulties[1];

    TestBed.resetTestingModule();
    const fresh = setup(storage).service;
    const found = await fresh.findDifficulty(wanted.difficultyId);
    expect(found?.difficulty).toEqual(wanted);
    expect(found?.map.id).toBe(result.map.id);
    expect(await fresh.findDifficulty('missing')).toBeNull();
  });

  it('deletes a set and its archive', async () => {
    const { service, storage } = setup();
    const result = await service.importFile(oszFile('set.osz', { 'easy.osu': CONSTANT_TEMPO_OSU }));
    if (result.status !== 'imported') throw new Error('import failed');

    await service.remove(result.map.id);
    expect(service.maps()).toEqual([]);
    expect(await storage.get(result.map.id)).toBeNull();
    expect(await storage.getArchive(result.map.id)).toBeNull();
    expect(await service.findDifficulty(result.map.difficultyIds[0])).toBeNull();
  });

  it('exposes a storage failure as an error and can retry', async () => {
    const storage = new MemoryLibraryStore();
    const list = vi
      .spyOn(storage, 'list')
      .mockRejectedValueOnce(new LibraryStorageError('unsupported', 'IndexedDB is unavailable.'));
    const { service } = setup(storage);

    await service.load();
    expect(service.error()).toBe('IndexedDB is unavailable.');
    expect(service.loaded()).toBe(false);

    await service.load();
    expect(service.error()).toBeNull();
    expect(service.loaded()).toBe(true);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('turns a failed write into an error result', async () => {
    const storage = new MemoryLibraryStore();
    vi.spyOn(storage, 'put').mockRejectedValue(new LibraryStorageError('quota', 'Not enough storage space.'));
    const { service } = setup(storage);
    const result = await service.importFile(oszFile('set.osz', { 'easy.osu': CONSTANT_TEMPO_OSU }));
    expect(result).toEqual({ status: 'error', fileName: 'set.osz', message: 'Not enough storage space.' });
    expect(service.maps()).toEqual([]);
  });
});
