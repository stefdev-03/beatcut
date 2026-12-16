import { computed, inject, Injectable, signal } from '@angular/core';
import { OszReadError, readOsz, unzipOsz } from '../core/osz/read-osz';
import {
  createLibraryEntry,
  LibraryDifficulty,
  LibraryMap,
  looksLikeZip,
  needsStarRatings,
  sha256Hex,
  sortLibrary,
  withStarRatings,
} from './library-entry';
import { makeBackgroundThumbnail } from './thumbnail';
import { LIBRARY_STORAGE } from './library.store';

export type ImportResult =
  | { status: 'imported'; fileName: string; map: LibraryMap }
  /** The same file was imported before; `map` is the existing entry. */
  | { status: 'duplicate'; fileName: string; map: LibraryMap }
  | { status: 'error'; fileName: string; message: string };

export interface DifficultyLookup {
  map: LibraryMap;
  difficulty: LibraryDifficulty;
}

/** The local map library: imported sets, kept in IndexedDB and exposed as signals. */
@Injectable({ providedIn: 'root' })
export class LibraryService {
  private readonly storage = inject(LIBRARY_STORAGE);

  private readonly mapsState = signal<LibraryMap[]>([]);
  private readonly loadingState = signal(false);
  private readonly errorState = signal<string | null>(null);
  private readonly loadedState = signal(false);
  private loadPromise: Promise<void> | null = null;

  /** Imported sets, newest first. */
  readonly maps = this.mapsState.asReadonly();
  readonly loading = this.loadingState.asReadonly();
  /** Message of the last failed library read, or null. */
  readonly error = this.errorState.asReadonly();
  /** True once the library has been read at least once. */
  readonly loaded = this.loadedState.asReadonly();
  readonly difficultyCount = computed(() =>
    this.mapsState().reduce((sum, map) => sum + map.difficulties.length, 0),
  );

  /** Reads the library from storage. Repeated calls share the first read; pass `force` to re-read. */
  load(force = false): Promise<void> {
    if (!this.loadPromise || force) {
      this.loadPromise = this.readAll();
    }
    return this.loadPromise;
  }

  /** Validates, reads and stores one .osz. Never throws: failures come back as an `error` result. */
  async importFile(file: File): Promise<ImportResult> {
    const fileName = file.name;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      // Validate by contents: mobile pickers may not filter by extension, and names can lie.
      if (!looksLikeZip(bytes)) {
        return { status: 'error', fileName, message: 'Not an .osz file.' };
      }
      const sha256 = await sha256Hex(bytes);
      const existing = await this.storage.findBySha256(sha256);
      if (existing) {
        return { status: 'duplicate', fileName, map: existing };
      }
      const contents = readOsz(bytes);
      const entry = createLibraryEntry({
        contents,
        fileName,
        sizeBytes: bytes.length,
        sha256,
        importedAt: Date.now(),
        newId: () => crypto.randomUUID(),
      });
      const background = await makeBackgroundThumbnail(
        contents.files,
        contents.difficulties.map((d) => d.backgroundFile),
      );
      const map: LibraryMap = { ...entry, background };
      await this.storage.put(map, new Blob([bytes], { type: 'application/x-osu-beatmap-archive' }));
      this.mapsState.update((maps) => sortLibrary([...maps, map]));
      return { status: 'imported', fileName, map };
    } catch (error) {
      return { status: 'error', fileName, message: importErrorMessage(error) };
    }
  }

  /** Deletes a set and its archive. */
  async remove(id: string): Promise<void> {
    await this.storage.delete(id);
    this.mapsState.update((maps) => maps.filter((m) => m.id !== id));
  }

  /** Finds a difficulty by its editor ID, reading storage directly so deep links work before `load()`. */
  async findDifficulty(difficultyId: string): Promise<DifficultyLookup | null> {
    const map = await this.storage.findByDifficulty(difficultyId);
    const difficulty = map?.difficulties.find((d) => d.difficultyId === difficultyId);
    return map && difficulty ? { map, difficulty } : null;
  }

  /** The raw .osz bytes of a set, or null if it is gone. */
  async readArchive(mapId: string): Promise<Uint8Array | null> {
    const blob = await this.storage.getArchive(mapId);
    return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
  }

  private async readAll(): Promise<void> {
    this.loadingState.set(true);
    this.errorState.set(null);
    try {
      const maps = await this.storage.list();
      this.mapsState.set(sortLibrary(maps));
      this.loadedState.set(true);
      void this.upgradeOldEntries(maps);
    } catch (error) {
      this.errorState.set(errorMessage(error));
      this.loadPromise = null; // allow a retry
    } finally {
      this.loadingState.set(false);
    }
  }

  /**
   * Sets imported before star ratings or background thumbnails existed get them made once from
   * their archive and saved. Runs after the list is shown; a set that fails keeps showing without.
   */
  private async upgradeOldEntries(maps: readonly LibraryMap[]): Promise<void> {
    for (const map of maps.filter((m) => needsStarRatings(m) || m.background === undefined)) {
      try {
        const archive = await this.storage.getArchive(map.id);
        if (!archive) {
          continue;
        }
        const files = unzipOsz(new Uint8Array(await archive.arrayBuffer()));
        let updated = needsStarRatings(map) ? withStarRatings(map, files) : map;
        if (updated.background === undefined) {
          const background = await makeBackgroundThumbnail(
            files,
            updated.difficulties.map((d) => d.backgroundFile),
          );
          updated = { ...updated, background };
        }
        await this.storage.put(updated, archive);
        this.mapsState.update((all) => all.map((m) => (m.id === updated.id ? updated : m)));
      } catch {
        // Leave this set as it is: no colour circles and/or no background.
      }
    }
  }
}

function importErrorMessage(error: unknown): string {
  if (error instanceof OszReadError) {
    switch (error.code) {
      case 'not-a-zip':
        return 'Damaged or not an .osz file.';
      case 'no-osu-files':
        return 'No beatmaps in this file.';
      case 'no-standard-difficulties':
        return 'No osu!standard difficulties (taiko, catch and mania aren\'t supported).';
    }
  }
  return errorMessage(error);
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
