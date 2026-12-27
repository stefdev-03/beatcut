import { computed, inject, Injectable, OnDestroy, signal } from '@angular/core';
import { AudioDecodeError, decodeAudio } from '../../core/audio/decode-audio';
import { pcmDurationMs } from '../../core/audio/slice-pcm';
import { PreviewHit, previewHits } from '../../core/beatmap/preview-hits';
import { PreviewMap, previewObjects } from '../../core/beatmap/preview-objects';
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
import {
  clampRate,
  DEFAULT_RATE,
  settingsAtRate,
  settingsBeforeRate,
} from '../../core/difficulty/rate';
import { beatLengthAt } from '../../core/beatmap/timing';
import { OszFiles, unzipOsz } from '../../core/osz/read-osz';
import { assignAudioFileNames, audioClipKey } from '../../core/osz/write-osz';
import { LibraryDifficulty, LibraryMap } from '../../data/library-entry';
import { LibraryService } from '../../data/library.service';
import { exportPracticeMap, ExportProgressStage } from '../../workers/export.client';

/** Length of the selection picked when a difficulty opens (the densest stretch of the map). */
export const DEFAULT_SELECTION_MS = 20_000;
/** Shortest section the editor allows. */
export const MIN_SECTION_MS = 250;
export const MAX_LEAD_IN_MS = 10_000;
export const MAX_OFFSET_MS = 500;
/** Soft warning threshold for estimated export size (100 MB). */
export const LARGE_EXPORT_BYTES = 100 * 1024 * 1024;
/** 44.1 kHz, 16-bit stereo WAV bytes per second. */
const WAV_BYTES_PER_SECOND = 44_100 * 2 * 2;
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
  | { status: 'running'; stage: ExportStage; current?: number; total?: number }
  | { status: 'done'; url: string; fileName: string; sizeBytes: number; key: string }
  | { status: 'error'; message: string };

interface CachedPlan {
  spans: readonly TimeSpan[];
  leadInMs: number;
  rate: number;
  state: PlanState;
}

/**
 * State of the editor page (provided by the page, so it lives as long as the page).
 * Timeline and inputs share `section`, so they always agree.
 */
@Injectable()
export class EditorStore implements OnDestroy {
  private readonly library = inject(LibraryService);
  private loadToken = 0;
  private readonly planCache = new WeakMap<Section, CachedPlan>();

  readonly loadState = signal<LoadState>({ status: 'loading' });
  readonly session = signal<EditorSession | null>(null);

  /** The sections the player asked for, in original song time; each becomes one difficulty. */
  readonly sections = signal<readonly Section[]>([{ startMs: 0, endMs: DEFAULT_SELECTION_MS }]);
  /** Which of `sections` the timeline and inputs edit. */
  readonly activeIndex = signal(0);
  /** The section being edited. */
  readonly section = computed(() => this.sections()[this.activeIndex()]);
  readonly canAddSection = computed(() => this.session() !== null);
  readonly canRemoveSection = computed(() => this.sections().length > 1);
  readonly leadInMs = signal(DEFAULT_LEAD_IN_MS);
  /** AR / CS / OD / HP of each section's difficulty, in the order of `sections`. */
  readonly sectionSettings = signal<readonly DifficultySettings[]>([
    { approachRate: 5, circleSize: 5, overallDifficulty: 5, drainRate: 5 },
  ]);
  /** Settings of the section being edited, at 1x speed. */
  readonly settings = computed(() => this.sectionSettings()[this.activeIndex()]);
  /** Playback rate of each section's difficulty (1 = normal speed), in the order of `sections`. */
  readonly sectionRates = signal<readonly number[]>([DEFAULT_RATE]);
  /** Rate of the section being edited. */
  readonly rate = computed(() => this.sectionRates()[this.activeIndex()] ?? DEFAULT_RATE);
  /**
   * Settings of the section being edited as they will be written: AR and OD converted for its
   * rate (they get higher when sped up), clamped to 0-10.
   */
  readonly writtenSettings = computed(() => settingsAtRate(this.settings(), this.rate()));
  /** The difficulty's own settings converted for the rate of the section being edited. */
  readonly originalAtRate = computed(() => {
    const session = this.session();
    return session ? settingsAtRate(session.originalSettings, this.rate()) : null;
  });
  /** BPM at the start of the section being edited, at 1x. Null before a map is loaded. */
  readonly bpm = computed(() => {
    const session = this.session();
    if (!session) return null;
    const state = this.plan();
    const at = state?.ok ? state.plan.firstObjectMs : this.section().startMs;
    return 60_000 / beatLengthAt(session.parsed.beatmap.controlPoints, at);
  });
  /** While true, timestamp range changes apply to every section, and new sections copy it. */
  readonly sectionLocked = signal(false);
  /** While true, AR / CS / OD / HP changes apply to every section, and new sections copy them. */
  readonly settingsLocked = signal(false);
  /** While true, speed changes apply to every section, and new sections copy it. */
  readonly rateLocked = signal(false);
  /** Global audio offset (± ms), remembered across maps. */
  readonly offsetMs = signal(readStoredOffset());

  readonly exportState = signal<ExportState>({ status: 'idle' });

  /** What each section will export: expanded section, objects, audio window. Memoized per section object. */
  readonly plans = computed<PlanState[]>(() => {
    const session = this.session();
    if (!session) {
      return [];
    }
    const leadInMs = this.leadInMs();
    const rates = this.sectionRates();
    return this.sections().map((section, i): PlanState => {
      const rate = rates[i] ?? DEFAULT_RATE;
      const cached = this.planCache.get(section);
      if (
        cached &&
        cached.spans === session.spans &&
        cached.leadInMs === leadInMs &&
        cached.rate === rate
      ) {
        return cached.state;
      }
      let state: PlanState;
      try {
        state = { ok: true, plan: planSection(session.spans, section, { leadInMs, rate }) };
      } catch (error) {
        state = { ok: false, message: error instanceof Error ? error.message : String(error) };
      }
      this.planCache.set(section, { spans: session.spans, leadInMs, rate, state });
      return state;
    });
  });

  /** Estimated export size and unique audio clip count across all valid sections. */
  private readonly exportEstimate = computed(() => {
    const session = this.session();
    const plans = this.plans();
    const rates = this.sectionRates();
    const offsetMs = this.offsetMs();
    const seen = new Set<string>();
    let audioBytes = 0;

    plans.forEach((state, i) => {
      if (!state.ok) return;
      const rate = rates[i] ?? DEFAULT_RATE;
      const { audioStartMs, audioEndMs } = state.plan;
      const key = audioClipKey(audioStartMs, audioEndMs, rate, offsetMs);
      if (seen.has(key)) return;
      seen.add(key);
      const durationSec = Math.max(0, audioEndMs - audioStartMs) / 1000 / rate;
      audioBytes += Math.round(durationSec * WAV_BYTES_PER_SECOND) + 44;
    });

    const bgFile = session?.difficulty.backgroundFile;
    const bgBytes = bgFile && session?.files[bgFile] ? session.files[bgFile].byteLength : 0;
    const osuOverhead = plans.length * 4096;
    return {
      uniqueClips: seen.size,
      estimatedBytes: audioBytes + bgBytes + osuOverhead,
    };
  });

  readonly uniqueAudioClipCount = computed(() => this.exportEstimate().uniqueClips);
  readonly estimatedExportBytes = computed(() => this.exportEstimate().estimatedBytes);
  readonly largeExportWarning = computed(() => this.estimatedExportBytes() > LARGE_EXPORT_BYTES);

  /** The plan of the section being edited. */
  readonly plan = computed<PlanState | null>(() => this.plans()[this.activeIndex()] ?? null);

  /**
   * The section being edited, cut the same way an export does, so the preview has its real sizes,
   * speed and timing. Null while the section can't be cut.
   */
  private readonly previewCut = computed(() => {
    const session = this.session();
    if (!session || !this.plan()?.ok) return null;
    try {
      return cutBeatmap(session.parsed, this.section(), {
        leadInMs: this.leadInMs(),
        settings: this.settings(),
        rate: this.rate(),
      }).beatmap;
    } catch {
      // The export reports what is wrong with the map.
      return null;
    }
  });

  /** Objects of the section being edited, for the preview. */
  readonly previewMap = computed<PreviewMap | null>(() => {
    const beatmap = this.previewCut();
    return beatmap && previewObjects(beatmap);
  });
  /** Hitsounds of the section being edited, for the preview. */
  readonly previewHits = computed<PreviewHit[]>(() => {
    const beatmap = this.previewCut();
    return beatmap ? previewHits(beatmap) : [];
  });

  /** Identifies the inputs of an export, to tell whether a finished export is still current. */
  readonly exportKey = computed(() =>
    JSON.stringify([
      this.sections(),
      this.leadInMs(),
      this.sectionSettings(),
      this.sectionRates(),
      this.offsetMs(),
    ]),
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
      this.sectionSettings.set([{ ...session.originalSettings }]);
      this.sectionRates.set([DEFAULT_RATE]);
      this.leadInMs.set(DEFAULT_LEAD_IN_MS);
      this.sections.set([defaultSection(startTimes, session.timelineEndMs)]);
      this.activeIndex.set(0);
      this.sectionLocked.set(false);
      this.settingsLocked.set(false);
      this.rateLocked.set(false);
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

  /** Replaces the section being edited, or every section while locked. */
  setSection(section: Section): void {
    const index = this.activeIndex();
    const locked = this.sectionLocked();
    this.sections.update((sections) =>
      sections.map((s, i) => (locked || i === index ? { ...section } : s)),
    );
  }

  /**
   * Locks or unlocks the section timestamps. Locking gives every section the range of the one
   * being edited; unlocking keeps them, and each section can then be changed on its own again.
   */
  setSectionLocked(locked: boolean): void {
    this.sectionLocked.set(locked);
    if (locked) {
      this.setSection(this.section());
    }
  }

  /** Replaces the settings of the section being edited, or of every section while locked. */
  setSettings(settings: DifficultySettings): void {
    const index = this.activeIndex();
    const locked = this.settingsLocked();
    this.sectionSettings.update((all) => all.map((s, i) => (locked || i === index ? { ...settings } : s)));
  }

  /**
   * Locks or unlocks the settings. Locking gives every section the settings of the one being
   * edited; unlocking keeps them, and each section can then be changed on its own again.
   */
  setSettingsLocked(locked: boolean): void {
    this.settingsLocked.set(locked);
    if (locked) {
      this.setSettings(this.settings());
    }
  }

  /**
   * Locks or unlocks the speed. Locking gives every section the rate of the one being edited;
   * unlocking keeps it, and each section can then be changed on its own again.
   */
  setRateLocked(locked: boolean): void {
    this.rateLocked.set(locked);
    if (locked) {
      this.setRate(this.rate());
    }
  }

  /**
   * Sets the settings of the section being edited from values as they will be written (what the
   * settings sliders show). Only the values that changed are converted back to 1x, so the others
   * keep their exact value.
   */
  setWrittenSettings(written: DifficultySettings): void {
    const rate = this.rate();
    const current = this.writtenSettings();
    const before = settingsBeforeRate(written, rate);
    const settings = { ...this.settings() };
    for (const key of Object.keys(written) as (keyof DifficultySettings)[]) {
      if (written[key] !== current[key]) {
        settings[key] = rate === 1 ? written[key] : before[key];
      }
    }
    this.setSettings(settings);
  }

  /** Sets the playback rate of the section being edited, or of every section while locked (clamped to 0.1-2). */
  setRate(rate: number): void {
    const clean = clampRate(rate);
    if (clean === null) return;
    const index = this.activeIndex();
    const locked = this.rateLocked();
    this.sectionRates.update((all) => all.map((r, i) => (locked || i === index ? clean : r)));
  }

  selectSection(index: number): void {
    if (index >= 0 && index < this.sections().length) {
      this.activeIndex.set(index);
    }
  }

  /**
   * Adds a section as long as the one being edited, in the first free spot: right after it,
   * right before it, then next to any other section. Its settings start at the original values
   * (or the shared ones while locked), and its rate at the rate of the section being edited.
   * Then edits it.
   */
  addSection(): void {
    const session = this.session();
    if (!session || !this.canAddSection()) {
      return;
    }
    const sections = this.sections();
    const current = this.section();
    let nextSection: Section;
    if (this.sectionLocked()) {
      nextSection = { ...current };
    } else {
      const { startMs, endMs } = current;
      const length = endMs - startMs;
      const end = session.timelineEndMs;
      const fits = (start: number) =>
        start >= 0 &&
        start + length <= end &&
        sections.every((s) => start + length <= s.startMs || start >= s.endMs);
      const candidates = [
        endMs,
        startMs - length,
        ...sections.flatMap((s) => [s.endMs, s.startMs - length]),
        0,
        end - length,
      ];
      // With no free spot, it goes right after (it may overlap; the player moves it).
      const start = candidates.find(fits) ?? Math.max(0, Math.min(endMs, end - length));
      nextSection = { startMs: start, endMs: Math.min(end, start + length) };
    }
    this.sections.set([...sections, nextSection]);
    const settings = this.settingsLocked() ? this.settings() : session.originalSettings;
    this.sectionSettings.update((all) => [...all, { ...settings }]);
    this.sectionRates.update((all) => [...all, this.rate()]);
    this.activeIndex.set(sections.length);
  }

  /**
   * Duplicates a section (the active one by default) with its exact range, settings, and rate,
   * inserting the copy right after it and selecting the new copy.
   */
  duplicateSection(index = this.activeIndex()): void {
    const sections = this.sections();
    if (!this.session() || index < 0 || index >= sections.length) {
      return;
    }
    const insertAt = index + 1;
    const copySection: Section = { ...sections[index] };
    const copySettings: DifficultySettings = { ...this.sectionSettings()[index] };
    const copyRate = this.sectionRates()[index] ?? DEFAULT_RATE;

    this.sections.set([
      ...sections.slice(0, insertAt),
      copySection,
      ...sections.slice(insertAt),
    ]);
    this.sectionSettings.update((all) => [
      ...all.slice(0, insertAt),
      copySettings,
      ...all.slice(insertAt),
    ]);
    this.sectionRates.update((all) => [
      ...all.slice(0, insertAt),
      copyRate,
      ...all.slice(insertAt),
    ]);
    this.activeIndex.set(insertAt);
  }

  /** Removes a section (the one being edited by default); the last one left stays. */
  removeSection(index = this.activeIndex()): void {
    const sections = this.sections();
    if (sections.length <= 1 || index < 0 || index >= sections.length) {
      return;
    }
    this.sections.set(sections.filter((_, i) => i !== index));
    this.sectionSettings.update((all) => all.filter((_, i) => i !== index));
    this.sectionRates.update((all) => all.filter((_, i) => i !== index));
    const active = this.activeIndex();
    if (active > index || active === sections.length - 1) {
      this.activeIndex.set(active - 1);
    }
  }

  setOffset(offsetMs: number): void {
    this.offsetMs.set(offsetMs);
    try {
      localStorage.setItem(OFFSET_STORAGE_KEY, String(offsetMs));
    } catch {
      // Storage may be unavailable (private mode); the offset then lasts for this visit only.
    }
  }

  /** Puts the settings of the section being edited (every section while locked) back to the original values. */
  resetSettings(): void {
    const session = this.session();
    if (session) {
      this.setSettings({ ...session.originalSettings });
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
    const difficulties = uniqueDifficulties(this.sections(), this.sectionSettings(), this.sectionRates());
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
      const songLengthMs = pcmDurationMs(song);
      const leadInMs = this.leadInMs();
      const offsetMs = this.offsetMs();
      const planned = difficulties.map(({ section, rate }) => {
        const plan = planSection(session.spans, section, { leadInMs, songLengthMs, rate });
        return { audioStartMs: plan.audioStartMs, audioEndMs: plan.audioEndMs, rate };
      });
      const { fileNames: audioFileNames } = assignAudioFileNames(planned, offsetMs);
      const cuts = difficulties.map(({ section, settings, rate }, i) =>
        cutBeatmap(session.parsed, section, {
          leadInMs,
          songLengthMs,
          settings,
          rate,
          // Difficulties with the same audio slice and rate share one WAV file.
          audioFileName: audioFileNames[i],
          // Changed settings in the name, so difficulties of the same range are told apart.
          // At another rate, AR and OD only count as changed when they differ from the
          // original converted for that rate.
          versionLabel: settingsLabel(
            settingsAtRate(settings, rate),
            settingsAtRate(session.originalSettings, rate),
          ),
        }),
      );
      const result = await exportPracticeMap(
        {
          files: session.files,
          cuts,
          backgroundFile: session.difficulty.backgroundFile,
          songFiles: session.map.difficulties.flatMap((d) => (d.audioFile ? [d.audioFile] : [])),
          song,
          offsetMs,
        },
        (progress) => this.exportState.set({ status: 'running', ...progress }),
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

interface PracticeDifficulty {
  section: Section;
  settings: DifficultySettings;
  rate: number;
}

/**
 * Each section with its settings and rate, in order of start time, without exact duplicates
 * (same range, settings and rate would be the same difficulty).
 */
export function uniqueDifficulties(
  sections: readonly Section[],
  settings: readonly DifficultySettings[],
  rates: readonly number[] = [],
): PracticeDifficulty[] {
  const seen = new Set<string>();
  return sections
    .map((section, i) => ({ section, settings: settings[i], rate: rates[i] ?? DEFAULT_RATE }))
    .sort(
      (a, b) =>
        a.section.startMs - b.section.startMs || a.section.endMs - b.section.endMs || a.rate - b.rate,
    )
    .filter((difficulty) => {
      const key = JSON.stringify(difficulty);
      return !seen.has(key) && seen.add(key);
    });
}

const SETTING_LABELS: [keyof DifficultySettings, string][] = [
  ['approachRate', 'AR'],
  ['circleSize', 'CS'],
  ['overallDifficulty', 'OD'],
  ['drainRate', 'HP'],
];

/** The settings that differ from the original, e.g. "AR10 OD9"; empty when none do. */
export function settingsLabel(settings: DifficultySettings, original: DifficultySettings): string {
  return SETTING_LABELS.filter(([key]) => settings[key] !== original[key])
    .map(([key, short]) => `${short}${settings[key]}`)
    .join(' ');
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
