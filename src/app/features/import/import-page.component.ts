import { ChangeDetectionStrategy, Component, OnDestroy, signal } from '@angular/core';
import { decodeAudio } from '../../core/audio/decode-audio';
import { pcmDurationMs } from '../../core/audio/slice-pcm';
import { parseBeatmapSourceBytes } from '../../core/beatmap/parse';
import { cutBeatmap } from '../../core/cut/cut-beatmap';
import { OszContents, readOsz } from '../../core/osz/read-osz';
import { formatTime, parseTime } from '../../core/time-format';
import { exportPracticeMap, ExportProgressStage } from '../../workers/export.client';

/**
 * Import page.
 *
 * TEMPORARY (Step 4): a hard-coded test flow that cuts one section of a picked .osz and offers the
 * practice .osz for download, to check the export worker and the in-game sync. It is replaced by
 * the real drop zone (Step 5) and editor (Step 6).
 */
@Component({
  selector: 'app-import-page',
  template: `
    <h1>Import a beatmap</h1>
    <p>Drop an <code>.osz</code> file here to start making a practice map.</p>

    <section aria-labelledby="test-export-heading">
      <h2 id="test-export-heading">Test export (temporary)</h2>
      <p>
        <label>
          Beatmap set (.osz)
          <input type="file" accept=".osz" (change)="onFile($event)" />
        </label>
      </p>

      @if (contents(); as set) {
        <p>
          <label>
            Difficulty
            <select #diff (change)="difficultyIndex.set(diff.selectedIndex)">
              @for (d of set.difficulties; track d.fileName) {
                <option>{{ d.version }} ({{ d.objectCount }} objects)</option>
              }
            </select>
          </label>
        </p>
        <p>
          <label>Start <input #start [value]="startText()" (input)="startText.set(start.value)" /></label>
          <label>End <input #end [value]="endText()" (input)="endText.set(end.value)" /></label>
          <label>
            Audio offset (ms)
            <input #offset type="number" [value]="offsetMs()" (input)="offsetMs.set(+offset.value)" />
          </label>
        </p>
        <button type="button" (click)="export()" [disabled]="busy()">Export practice .osz</button>
      }

      <p aria-live="polite">{{ status() }}</p>
      @if (download(); as file) {
        <p><a [href]="file.url" [download]="file.name">Download {{ file.name }}</a></p>
      }
    </section>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportPageComponent implements OnDestroy {
  protected readonly contents = signal<OszContents | null>(null);
  protected readonly difficultyIndex = signal(0);
  protected readonly startText = signal('00:00.000');
  protected readonly endText = signal('00:20.000');
  protected readonly offsetMs = signal(0);
  protected readonly busy = signal(false);
  protected readonly status = signal('');
  protected readonly download = signal<{ url: string; name: string } | null>(null);

  protected async onFile(event: Event): Promise<void> {
    const file = (event.target as HTMLInputElement).files?.[0];
    this.clearDownload();
    this.contents.set(null);
    if (!file) {
      return;
    }
    try {
      const set = readOsz(new Uint8Array(await file.arrayBuffer()));
      this.contents.set(set);
      this.difficultyIndex.set(0);
      const length = set.difficulties[0].lengthMs;
      this.startText.set(formatTime(length * 0.4));
      this.endText.set(formatTime(length * 0.4 + 20_000));
      this.status.set(`Read ${set.difficulties.length} osu!standard difficulties.`);
    } catch (error) {
      this.status.set(`Error: ${message(error)}`);
    }
  }

  protected async export(): Promise<void> {
    const set = this.contents();
    const difficulty = set?.difficulties[this.difficultyIndex()];
    const startMs = parseTime(this.startText());
    const endMs = parseTime(this.endText());
    if (!set || !difficulty || startMs === null || endMs === null) {
      this.status.set('Error: enter start and end as mm:ss.mmm.');
      return;
    }
    if (!difficulty.audioFile) {
      this.status.set('Error: the song file is missing from this set.');
      return;
    }
    this.busy.set(true);
    this.clearDownload();
    try {
      this.status.set('Decoding audio…');
      const song = await decodeAudio(set.files[difficulty.audioFile]);
      const cut = cutBeatmap(
        parseBeatmapSourceBytes(set.files[difficulty.fileName]),
        { startMs, endMs },
        { songLengthMs: pcmDurationMs(song) },
      );
      const result = await exportPracticeMap(
        {
          files: set.files,
          cut,
          backgroundFile: difficulty.backgroundFile,
          songFiles: set.difficulties.flatMap((d) => (d.audioFile ? [d.audioFile] : [])),
          song,
          offsetMs: this.offsetMs(),
        },
        (stage) => this.status.set(STAGE_TEXT[stage]),
      );
      this.download.set({ url: URL.createObjectURL(result.blob), name: result.fileName });
      this.status.set(
        `Done: ${cut.objectCount} objects, ${formatTime(cut.section.startMs)}–${formatTime(cut.section.endMs)}` +
          `${cut.expanded ? ' (expanded)' : ''}, audio from ${formatTime(cut.audioStartMs)}.`,
      );
    } catch (error) {
      this.status.set(`Error: ${message(error)}`);
    } finally {
      this.busy.set(false);
    }
  }

  ngOnDestroy(): void {
    this.clearDownload();
  }

  private clearDownload(): void {
    const current = this.download();
    if (current) {
      URL.revokeObjectURL(current.url);
      this.download.set(null);
    }
  }
}

const STAGE_TEXT: Record<ExportProgressStage, string> = {
  'slicing-audio': 'Cutting audio…',
  'encoding-audio': 'Encoding WAV…',
  packaging: 'Packaging .osz…',
};

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
