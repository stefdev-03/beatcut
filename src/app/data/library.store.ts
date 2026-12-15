import { InjectionToken } from '@angular/core';
import { LibraryMap } from './library-entry';

/** Persistent storage for imported sets: metadata plus the raw .osz archive. */
export interface LibraryStorage {
  list(): Promise<LibraryMap[]>;
  /** Adds a set and its archive in one transaction. */
  put(map: LibraryMap, archive: Blob): Promise<void>;
  get(id: string): Promise<LibraryMap | null>;
  getArchive(id: string): Promise<Blob | null>;
  findByDifficulty(difficultyId: string): Promise<LibraryMap | null>;
  findBySha256(sha256: string): Promise<LibraryMap | null>;
  /** Removes a set and its archive. Does nothing if the ID is unknown. */
  delete(id: string): Promise<void>;
}

export class LibraryStorageError extends Error {
  constructor(
    readonly code: 'unsupported' | 'quota' | 'failed',
    message: string,
  ) {
    super(message);
    this.name = 'LibraryStorageError';
  }
}

export const LIBRARY_STORAGE = new InjectionToken<LibraryStorage>('LIBRARY_STORAGE', {
  providedIn: 'root',
  factory: () => new IndexedDbLibraryStore(),
});

const DB_NAME = 'beatcut';
const DB_VERSION = 1;
/** Set metadata (`LibraryMap`), keyed by `id`. */
const MAPS = 'maps';
/** Raw archives, keyed by the set's `id`. Kept apart so listing never loads them. */
const ARCHIVES = 'archives';

interface ArchiveRecord {
  id: string;
  blob: Blob;
}

/** IndexedDB implementation. The database is opened lazily on first use. */
export class IndexedDbLibraryStore implements LibraryStorage {
  private db: Promise<IDBDatabase> | null = null;

  async list(): Promise<LibraryMap[]> {
    const store = await this.store(MAPS, 'readonly');
    return request<LibraryMap[]>(store.getAll());
  }

  async put(map: LibraryMap, archive: Blob): Promise<void> {
    const tx = (await this.open()).transaction([MAPS, ARCHIVES], 'readwrite');
    tx.objectStore(MAPS).put(map);
    tx.objectStore(ARCHIVES).put({ id: map.id, blob: archive } satisfies ArchiveRecord);
    await complete(tx);
  }

  async get(id: string): Promise<LibraryMap | null> {
    const store = await this.store(MAPS, 'readonly');
    return (await request<LibraryMap | undefined>(store.get(id))) ?? null;
  }

  async getArchive(id: string): Promise<Blob | null> {
    const store = await this.store(ARCHIVES, 'readonly');
    const record = await request<ArchiveRecord | undefined>(store.get(id));
    return record?.blob ?? null;
  }

  async findByDifficulty(difficultyId: string): Promise<LibraryMap | null> {
    const store = await this.store(MAPS, 'readonly');
    const found = await request<LibraryMap | undefined>(store.index('byDifficulty').get(difficultyId));
    return found ?? null;
  }

  async findBySha256(sha256: string): Promise<LibraryMap | null> {
    if (!sha256) {
      return null;
    }
    const store = await this.store(MAPS, 'readonly');
    const found = await request<LibraryMap | undefined>(store.index('bySha256').get(sha256));
    return found ?? null;
  }

  async delete(id: string): Promise<void> {
    const tx = (await this.open()).transaction([MAPS, ARCHIVES], 'readwrite');
    tx.objectStore(MAPS).delete(id);
    tx.objectStore(ARCHIVES).delete(id);
    await complete(tx);
  }

  private async store(name: string, mode: IDBTransactionMode): Promise<IDBObjectStore> {
    return (await this.open()).transaction(name, mode).objectStore(name);
  }

  private open(): Promise<IDBDatabase> {
    this.db ??= openDatabase().catch((error: unknown) => {
      this.db = null; // allow a retry
      throw error;
    });
    return this.db;
  }
}

function openDatabase(): Promise<IDBDatabase> {
  if (typeof indexedDB === 'undefined') {
    return Promise.reject(
      new LibraryStorageError('unsupported', 'This browser cannot store maps (IndexedDB is unavailable).'),
    );
  }
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(DB_NAME, DB_VERSION);
    open.onupgradeneeded = () => {
      const db = open.result;
      const maps = db.createObjectStore(MAPS, { keyPath: 'id' });
      maps.createIndex('byDifficulty', 'difficultyIds', { unique: true, multiEntry: true });
      maps.createIndex('bySha256', 'sha256', { unique: false });
      db.createObjectStore(ARCHIVES, { keyPath: 'id' });
    };
    open.onsuccess = () => {
      const db = open.result;
      // Another tab upgraded the schema: close so it isn't blocked; the next call reopens.
      db.onversionchange = () => db.close();
      resolve(db);
    };
    open.onerror = () => reject(toStorageError(open.error));
    open.onblocked = () =>
      reject(new LibraryStorageError('failed', 'The library is open in another tab with an older version.'));
  });
}

function request<T>(req: IDBRequest): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result as T);
    req.onerror = () => reject(toStorageError(req.error));
  });
}

function complete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(toStorageError(tx.error));
    tx.onabort = () => reject(toStorageError(tx.error));
  });
}

function toStorageError(error: DOMException | null): LibraryStorageError {
  if (error?.name === 'QuotaExceededError') {
    return new LibraryStorageError(
      'quota',
      'Not enough storage space. Delete some maps from the library and try again.',
    );
  }
  return new LibraryStorageError('failed', `Could not access the library${error ? `: ${error.message}` : '.'}`);
}

/** In-memory storage, for tests. */
export class MemoryLibraryStore implements LibraryStorage {
  private readonly maps = new Map<string, { map: LibraryMap; archive: Blob }>();

  async list(): Promise<LibraryMap[]> {
    return [...this.maps.values()].map((e) => structuredClone(e.map));
  }
  async put(map: LibraryMap, archive: Blob): Promise<void> {
    this.maps.set(map.id, { map: structuredClone(map), archive });
  }
  async get(id: string): Promise<LibraryMap | null> {
    const entry = this.maps.get(id);
    return entry ? structuredClone(entry.map) : null;
  }
  async getArchive(id: string): Promise<Blob | null> {
    return this.maps.get(id)?.archive ?? null;
  }
  async findByDifficulty(difficultyId: string): Promise<LibraryMap | null> {
    const entry = [...this.maps.values()].find((e) => e.map.difficultyIds.includes(difficultyId));
    return entry ? structuredClone(entry.map) : null;
  }
  async findBySha256(sha256: string): Promise<LibraryMap | null> {
    const entry = sha256 ? [...this.maps.values()].find((e) => e.map.sha256 === sha256) : undefined;
    return entry ? structuredClone(entry.map) : null;
  }
  async delete(id: string): Promise<void> {
    this.maps.delete(id);
  }
}
