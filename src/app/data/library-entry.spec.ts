import { zipSync } from 'fflate';
import { readOsz } from '../core/osz/read-osz';
import { CONSTANT_TEMPO_OSU, NON_STANDARD_OSU, textBytes } from '../core/testing/fixtures';
import {
  createLibraryEntry,
  looksLikeZip,
  needsStarRatings,
  sha256Hex,
  sortLibrary,
  LibraryMap,
  withStarRatings,
} from './library-entry';

function contents() {
  return readOsz(
    zipSync({
      'map.osu': textBytes(CONSTANT_TEMPO_OSU),
      'mania.osu': textBytes(NON_STANDARD_OSU),
    }),
  );
}

describe('createLibraryEntry', () => {
  it('builds a record with an ID per set and per difficulty', () => {
    let next = 0;
    const entry = createLibraryEntry({
      contents: contents(),
      fileName: 'set.osz',
      sizeBytes: 1234,
      sha256: 'abc',
      importedAt: 42,
      newId: () => `id-${next++}`,
    });
    expect(entry.id).toBe('id-1');
    expect(entry.difficulties.map((d) => d.difficultyId)).toEqual(['id-0']);
    expect(entry.difficultyIds).toEqual(['id-0']);
    expect(entry).toMatchObject({ fileName: 'set.osz', sizeBytes: 1234, sha256: 'abc', importedAt: 42 });
    expect(entry.title).toBe(entry.difficulties[0].title);
    expect(entry.artist).toBe(entry.difficulties[0].artist);
    expect(entry.skipped).toEqual([{ fileName: 'mania.osu', reason: 'not-standard' }]);
  });

  it('does not include the archive files and can be structured-cloned (IndexedDB)', () => {
    const entry = createLibraryEntry({
      contents: contents(),
      fileName: 'set.osz',
      sizeBytes: 1,
      sha256: '',
      importedAt: 0,
      newId: () => crypto.randomUUID(),
    });
    expect('files' in entry).toBe(false);
    expect(structuredClone(entry)).toEqual(entry);
  });
});

describe('withStarRatings', () => {
  it('fills in missing ratings from the archive and leaves known ones alone', () => {
    const entry = createLibraryEntry({
      contents: contents(),
      fileName: 'set.osz',
      sizeBytes: 1,
      sha256: '',
      importedAt: 0,
      newId: () => crypto.randomUUID(),
    });
    expect(needsStarRatings(entry)).toBe(false);
    const rated = entry.difficulties[0].starRating;
    expect(rated).toBeGreaterThan(0);

    // An entry stored before star ratings existed has no field at all.
    const { starRating: _, ...legacy } = entry.difficulties[0];
    const old = { ...entry, difficulties: [legacy] } as unknown as LibraryMap;
    expect(needsStarRatings(old)).toBe(true);

    const updated = withStarRatings(old, { 'map.osu': textBytes(CONSTANT_TEMPO_OSU) });
    expect(updated.difficulties[0].starRating).toBe(rated);
    expect(needsStarRatings(updated)).toBe(false);
    expect(old.difficulties[0]).not.toHaveProperty('starRating');

    const missing = withStarRatings(old, {});
    expect(missing.difficulties[0].starRating).toBeNull();
  });
});

describe('sortLibrary', () => {
  const map = (id: string, importedAt: number, artist = 'A', title = 'T') =>
    ({ id, importedAt, artist, title }) as LibraryMap;

  it('puts the newest import first and breaks ties by artist and title', () => {
    const sorted = sortLibrary([map('old', 1), map('b', 5, 'B'), map('a2', 5, 'A', 'Z'), map('a1', 5, 'A', 'B')]);
    expect(sorted.map((m) => m.id)).toEqual(['a1', 'a2', 'b', 'old']);
  });

  it('does not change the input array', () => {
    const input = [map('a', 1), map('b', 2)];
    sortLibrary(input);
    expect(input.map((m) => m.id)).toEqual(['a', 'b']);
  });
});

describe('looksLikeZip', () => {
  it('accepts ZIP archives, including empty ones', () => {
    expect(looksLikeZip(zipSync({ 'a.txt': textBytes('x') }))).toBe(true);
    expect(looksLikeZip(zipSync({}))).toBe(true);
  });

  it('rejects other content', () => {
    expect(looksLikeZip(textBytes('osu file format v14'))).toBe(false);
    expect(looksLikeZip(new Uint8Array([0x50, 0x4b]))).toBe(false);
    expect(looksLikeZip(new Uint8Array())).toBe(false);
  });
});

describe('sha256Hex', () => {
  it('hashes bytes as lower-case hex', async () => {
    expect(await sha256Hex(textBytes('abc'))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    );
  });
});
