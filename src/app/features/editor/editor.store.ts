import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { AudioDecodeError, decodeAudio } from '../../core/audio/decode-audio';
import { pcmDurationMs } from '../../core/audio/slice-pcm';
import { parseBeatmapSourceBytes, ParsedBeatmap } from '../../core/beatmap/parse';
import { cutBeatmap } from '../../core/cut/cut-beatmap';
import { Section, TimeSpan } from '../../core/cut/expand-section';
import {
  CutError,
  DEFAULT_LEAD_IN_MS,
  densestWindow,
  objectSpans,
  planSection,
  SectionPlan,
} from '../../core/cut/plan-section';
import { DifficultySettings, readSettings } from '../../core/difficulty/apply-settings';
import { OszFiles, unzipOsz } from '../../core/osz/read-osz';
import { LibraryDifficulty, LibraryMap } from '../../data/library-entry';
import { LibraryService } from '../../data/library.service';
import { exportPracticeMap, ExportProgressStage } from '../../workers/export.client';

/** Length of the selection picked when a difficulty opens (the densest stretch of the map). */
export const DEFAULT_SELECTION_MS = 20_000;
/** Shortest section the editor allows. */
export const MIN_SECTION_MS = 250;
export const MAX_LEAD_IN_MS = 10_000;
export const MAX_OFFSET_MS = 500;
const OFFSET_STORAGE_KEY = 'beatcut.audioOffsetMs';

/** Everything the editor needs about the open difficulty. */
export interface EditorSession {
  map: LibraryMap;
  difficulty: LibraryDifficulty;
  files: OszFiles;
  parsed: ParsedBeatmap;
  spans: TimeSpan[];
  startTimes: number[];
  /** End of the timeline: a little after the last object ends. */
  timelineEndMs: number;
  originalSettings: DifficultySettings;
}

export type LoadState =
  | { status: 'loading' }
  | { status: 'ready' }
  | { status: 'not-found' }
  | { status: 'error'; message: string };

export type PlanState = { ok: true; plan: SectionPlan } | { ok: false; message: string };

export type ExportStage = 'decoding-audio' | 'cutting' | ExportProgressStage;

export type ExportState =
  | { status: 'idle' }
  | { status: 'running'; stage: ExportStage }
  | { status: 'done'; url: string; fileName: string; sizeBytes: number; key: string }
  | { status: 'error'; message: string };

/**
 * State of the editor page (provided by the page, so it lives as long as the page).
 * Timeline and inputs share `section`, so they always agree.
 */
@Injectable()
export class EditorStore implements OnDestroy {
  private readonly library = inject(LibraryService);
  private loadToken = 0;

  readonly loadState = signal<LoadState>({ status: 'loading' });
  readonly session = signal<EditorSession | null>(null);

  /** The section the player asked for, in original song time. */
  readonly section = signal<Section>({ startMs: 0, endMs: DEFAULT_SELECTION_MS });
  readonly leadInMs = signal(DEFAULT_LEAD_IN_MS);
  readonly settings = signal<DifficultySettings>({
    approachRate: 5,
    circleSize: 5,
    overallDifficulty: 5,
    drainRate: 5,
  });
  /** Global audio offset (± ms), remembered across maps. */
  readonly offsetMs = signal(readStoredOffset());

  readonly exportState = signal<ExportState>({ status: 'idle' });

  /** What the current selection will export: expanded section, objects, audio window. */
  readonly plan = computed<PlanState | null>(() => {
    const session = this.session();
    if (!session) {
      return null;
    }
    try {
      return { ok: true, plan: planSection(session.spans, this.section(), { leadInMs: this.leadInMs() }) };
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  });

  /** Identifies the inputs of an export, to tell whether a finished export is still current. */
  readonly exportKey = computed(() =>
    JSON.stringify([this.section(), this.leadInMs(), this.settings(), this.offsetMs()]),
  );

  readonly exporting = computed(() => this.exportState().status === 'running');

  /** Loads a difficulty from the library. Later calls win over earlier ones still loading. */
  async load(difficultyId: string): Promise<void> {
    const token = ++this.loadToken;
    this.loadState.set({ status: 'loading' });
    this.session.set(null);
    this.clearExport();
    try {
      const found = await this.library.findDifficulty(difficultyId);
      if (token !== this.loadToken) return;
      if (!found) {
        this.loadState.set({ status: 'not-found' });
        return;
      }
      const archive = await this.library.readArchive(found.map.id);
      if (token !== this.loadToken) return;
      if (!archive) {
        this.loadState.set({ status: 'not-found' });
        return;
      }
      const files = unzipOsz(archive);
      const osuBytes = files[found.difficulty.fileName];
      if (!osuBytes) {
        throw new Error('The difficulty file is missing from the stored set. Try importing it again.');
      }
      const parsed = parseBeatmapSourceBytes(osuBytes);
      const spans = objectSpans(parsed.beatmap);
      const startTimes = spans.map((s) => s.startTime);
      const lastEnd = Math.max(0, ...spans.map((s) => s.endTime));
      const session: EditorSession = {
        map: found.map,
        difficulty: found.difficulty,
        files,
        parsed,
        spans,
        startTimes,
        timelineEndMs: Math.ceil((lastEnd + 1000) / 1000) * 1000,
        originalSettings: readSettings(parsed.beatmap.difficulty),
      };
      this.settings.set({ ...session.originalSettings });
      this.leadInMs.set(DEFAULT_LEAD_IN_MS);
      this.section.set(defaultSection(startTimes, session.timelineEndMs));
      this.session.set(session);
      this.loadState.set({ status: 'ready' });
    } catch (error) {
      if (token !== this.loadToken) return;
      this.loadState.set({
        status: 'error',
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }

  setSection(section: Section): void {
    this.section.set(section);
  }

  setOffset(offsetMs: number): void {
    this.offsetMs.set(offsetMs);
    try {
      localStorage.setItem(OFFSET_STORAGE_KEY, String(offsetMs));
    } catch {
      // Storage may be unavailable (private mode); the offset then lasts for this visit only.
    }
  }

  resetSettings(): void {
    const session = this.session();
    if (session) {
      this.settings.set({ ...session.originalSettings });
    }
  }

  /**
   * Cuts the section and builds the practice .osz. The song is decoded for this export only and
   * not kept afterwards, so a long song doesn't stay in memory.
   */
  async exportMap(): Promise<void> {
    const session = this.session();
    if (!session || this.exporting()) {
      return;
    }
    const key = this.exportKey();
    const section = this.section();
    const audioFile = session.difficulty.audioFile;
    this.clearExport();
    if (!audioFile) {
      this.exportState.set({ status: 'error', message: 'The song file is missing from this set, so it cannot be cut.' });
      return;
    }
    try {
      this.exportState.set({ status: 'running', stage: 'decoding-audio' });
      const song = await decodeAudio(session.files[audioFile]);
      this.exportState.set({ status: 'running', stage: 'cutting' });
      const cut = cutBeatmap(session.parsed, section, {
        leadInMs: this.leadInMs(),
        songLengthMs: pcmDurationMs(song),
        settings: this.settings(),
      });
      const result = await exportPracticeMap(
        {
          files: session.files,
          cut,
          backgroundFile: session.difficulty.backgroundFile,
          songFiles: session.map.difficulties.flatMap((d) => (d.audioFile ? [d.audioFile] : [])),
          song,
          offsetMs: this.offsetMs(),
        },
        (stage) => this.exportState.set({ status: 'running', stage }),
      );
      this.exportState.set({
        status: 'done',
        url: URL.createObjectURL(result.blob),
        fileName: result.fileName,
        sizeBytes: result.blob.size,
        key,
      });
    } catch (error) {
      this.exportState.set({ status: 'error', message: exportErrorMessage(error) });
    }
  }

  ngOnDestroy(): void {
    this.loadToken++;
    this.clearExport();
  }

  /** Forgets the last export and frees its download URL. */
  clearExport(): void {
    const state = this.exportState();
    if (state.status === 'done') {
      URL.revokeObjectURL(state.url);
    }
    this.exportState.set({ status: 'idle' });
  }
}

/** The densest stretch of the map, kept inside the timeline. */
function defaultSection(startTimes: readonly number[], timelineEndMs: number): Section {
  const window = densestWindow(startTimes, DEFAULT_SELECTION_MS) ?? { startMs: 0, endMs: DEFAULT_SELECTION_MS };
  const endMs = Math.min(window.endMs, timelineEndMs);
  return { startMs: Math.max(0, Math.min(window.startMs, endMs - MIN_SECTION_MS)), endMs };
}

function readStoredOffset(): number {
  try {
    const value = Number(localStorage.getItem(OFFSET_STORAGE_KEY));
    return Number.isFinite(value) ? Math.max(-MAX_OFFSET_MS, Math.min(MAX_OFFSET_MS, Math.round(value))) : 0;
  } catch {
    return 0;
  }
}

function exportErrorMessage(error: unknown): string {
  if (error instanceof AudioDecodeError) {
    return error.message;
  }
  if (error instanceof CutError) {
    return error.message;
  }
  return `The export failed: ${error instanceof Error ? error.message : String(error)}`;
}
