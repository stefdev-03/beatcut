import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { SectionPlan } from '../../core/cut/plan-section';
import { formatTime } from '../../core/time-format';
import { StatusMessageComponent } from '../../shared/status-message.component';
import { TrianglesComponent } from '../../shared/triangles.component';
import { ExportStage, ExportState } from './editor.store';

const STAGE_TEXT: Record<ExportStage, string> = {
  'decoding-audio': 'Decoding the song…',
  cutting: 'Cutting the map…',
  'slicing-audio': 'Cutting the audio…',
  'changing-speed': 'Changing the speed…',
  'encoding-audio': 'Encoding WAV…',
  packaging: 'Packaging .osz…',
};

/** Summary of what will be exported, the Export button, progress, and the download link. */
@Component({
  selector: 'app-export-panel',
  imports: [StatusMessageComponent, TrianglesComponent],
  template: `
    <!-- Summary packed on the left, with the export button right after it. -->
    <div class="bar">
      @if (plan(); as p) {
        <dl class="summary">
          <div>
            <!-- With several sections: which one is shown, and how many difficulties the export makes. -->
            <dt>
              Section
              @if (difficultyCount() > 1) {
                {{ activeNumber() }} of {{ difficultyCount() }}
              }
            </dt>
            <dd>{{ time(p.section.startMs) }} – {{ time(p.section.endMs) }}</dd>
          </div>
          <div>
            <dt>Length</dt>
            <dd>{{ seconds((p.section.endMs - p.section.startMs) / rate()) }}</dd>
          </div>
          <div>
            <dt>Objects</dt>
            <dd>{{ p.objectCount }}</dd>
          </div>
          <div>
            <dt>Audio</dt>
            <dd>{{ time(p.audioStartMs) }} – {{ time(p.audioEndMs) }}</dd>
          </div>
        </dl>
      } @else if (planError(); as message) {
        <app-status-message kind="error" title="Nothing to export">
          <p>{{ message }} Choose a section that contains notes.</p>
        </app-status-message>
      }

      <div class="actions">
        <button type="button" class="triangle-button" [disabled]="!plan() || busy()" (click)="exportMap.emit()">
          <app-triangles [count]="18" [seed]="11" />
          <span class="label">{{ buttonLabel() }}</span>
        </button>
        @if (download(); as file) {
          <a
            class="button download"
            [href]="file.url"
            [download]="file.fileName"
            [attr.aria-label]="'Download ' + file.fileName + ' (' + megabytes(file.sizeBytes) + ' MB)'"
            [title]="file.fileName"
          >
            Download .osz
          </a>
        }
      </div>
    </div>

    @if (largeExportWarning()) {
      <p class="warning" role="status">
        Large export (~{{ megabytes(estimatedExportBytes()) }} MB). Exporting many long sections may take a
        moment on mobile.
      </p>
    }

    <p class="note" [class.error]="state().status === 'error'" aria-live="polite">{{ note() }}</p>

    <details class="advanced">
      <summary>Audio offset</summary>
      <!-- Help sits beside the box on wide screens, below it when there's no room. -->
      <div class="offset-row">
        <div class="offset-field">
          <label for="audio-offset">Offset (ms)</label>
          <input
            #offset
            id="audio-offset"
            type="number"
            step="1"
            [min]="-maxOffsetMs()"
            [max]="maxOffsetMs()"
            [value]="offsetMs()"
            aria-describedby="audio-offset-help"
            (change)="commitOffset(offset)"
          />
        </div>
        <p id="audio-offset-help" class="help">
          Only change this if notes feel <strong>early or late in game</strong>. Positive values make the
          notes come <strong>later</strong> relative to the music. Remembered for every map.
        </p>
      </div>
    </details>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1rem; }
    .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem 1rem; }
    .bar > app-status-message { flex: 1 1 100%; }
    .summary {
      display: grid;
      grid-template-columns: 10.75rem 4.25rem 3.25rem 10.75rem;
      gap: 0.75rem 1rem;
      margin: 0;
    }
    @media (max-width: 720px) {
      .summary { display: flex; flex-wrap: wrap; gap: 0.75rem 1.25rem; }
    }
    dt { font-size: 0.8125rem; white-space: nowrap; }
    dd { margin: 0.125rem 0 0; font-weight: 700; font-variant-numeric: tabular-nums lining-nums; white-space: nowrap; }
    .advanced summary { cursor: pointer; font-weight: 600; font-size: 0.875rem; }
    .advanced[open] summary { margin-bottom: 0.5rem; }
    .advanced label { display: block; font-weight: 700; font-size: 0.875rem; margin-bottom: 0.25rem; }
    .advanced input { width: 8rem; }
    .offset-row { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 0.75rem 1rem; }
    .help { flex: 1 1 16rem; margin: 0; font-size: 0.8125rem; line-height: 1.45; max-width: 36rem; }
    /* Both buttons stay together on the summary's row; smaller than the page's big buttons to fit. */
    .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
    .actions .triangle-button,
    .download { min-height: 2.5rem; padding: 0.375rem 0.95rem; font-size: 0.9375rem; white-space: nowrap; }
    .note { margin: -0.5rem 0 0; font-size: 0.8125rem; }
    .note.error { color: var(--danger); font-weight: 600; }
    .note:empty { display: none; }
    .warning {
      margin: -0.25rem 0 0;
      padding: 0.5rem 0.75rem;
      border: 1px solid rgb(255 182 46 / 0.4);
      border-radius: var(--radius);
      background: rgb(255 182 46 / 0.1);
      color: var(--warning);
      font-size: 0.8125rem;
      font-weight: 600;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportPanelComponent {
  readonly plan = input<SectionPlan | null>(null);
  readonly planError = input<string | null>(null);
  /** How many practice difficulties the export makes. */
  readonly difficultyCount = input(1);
  /** Estimated output size in bytes. */
  readonly estimatedExportBytes = input(0);
  /** True when the estimated export size exceeds the soft warning threshold. */
  readonly largeExportWarning = input(false);
  /** Number (from 1) of the section the summary shows. */
  readonly activeNumber = input(1);
  /** Playback rate of the section shown; the length is the one heard in game. */
  readonly rate = input(1);
  readonly state = input.required<ExportState>();
  /** True when the finished export was made with different inputs than the current ones. */
  readonly stale = input(false);
  readonly offsetMs = input.required<number>();
  readonly maxOffsetMs = input(500);
  readonly exportMap = output<void>();
  readonly offsetChange = output<number>();

  protected readonly busy = computed(() => this.state().status === 'running');
  protected readonly buttonLabel = computed(() => {
    if (this.busy()) return 'Exporting…';
    return this.difficultyCount() > 1 ? 'Export practice maps' : 'Export practice map';
  });
  /** One short line under the buttons: progress, an error, or that the download is out of date. */
  protected readonly note = computed(() => {
    const state = this.state();
    switch (state.status) {
      case 'running': {
        if (state.current != null && state.total != null && state.total > 1) {
          if (state.stage === 'changing-speed') {
            return `Changing the speed (${state.current} / ${state.total})…`;
          }
          if (state.stage === 'encoding-audio') {
            return `Encoding WAV (${state.current} / ${state.total})…`;
          }
        }
        return STAGE_TEXT[state.stage];
      }
      case 'error':
        return `Export failed: ${state.message}`;
      case 'done':
        return this.stale() ? 'Settings changed since this export. Export again to include them.' : '';
      default:
        return '';
    }
  });
  protected readonly download = computed(() => {
    const state = this.state();
    return state.status === 'done' ? state : null;
  });

  protected time(ms: number): string {
    return formatTime(ms);
  }

  protected seconds(ms: number): string {
    return `${(ms / 1000).toFixed(1)} s`;
  }

  protected megabytes(bytes: number): string {
    return (bytes / 1_048_576).toFixed(1);
  }

  protected commitOffset(element: HTMLInputElement): void {
    const value = element.valueAsNumber;
    const max = this.maxOffsetMs();
    if (!Number.isFinite(value)) {
      element.value = String(this.offsetMs());
      return;
    }
    const clean = Math.max(-max, Math.min(max, Math.round(value)));
    element.value = String(clean);
    this.offsetChange.emit(clean);
  }
}
