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
  'encoding-audio': 'Encoding WAV…',
  packaging: 'Packaging .osz…',
};

/** Summary of what will be exported, the Export button, progress, and the download link. */
@Component({
  selector: 'app-export-panel',
  imports: [StatusMessageComponent, TrianglesComponent],
  template: `
    @if (plan(); as p) {
      <dl class="summary">
        <div>
          <dt>Section</dt>
          <dd>{{ time(p.section.startMs) }} – {{ time(p.section.endMs) }}</dd>
        </div>
        <div>
          <dt>Length</dt>
          <dd>{{ seconds(p.section.endMs - p.section.startMs) }}</dd>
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

    <details class="advanced">
      <summary>Audio offset</summary>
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
      <p id="audio-offset-help" class="help">
        Only change this if notes feel early or late in game. Positive values make the notes come
        later relative to the music. Remembered for every map.
      </p>
    </details>

    <button type="button" class="export" [disabled]="!plan() || busy()" (click)="exportMap.emit()">
      <app-triangles [count]="18" [seed]="11" />
      <span class="label">{{ busy() ? 'Exporting…' : 'Export practice map' }}</span>
    </button>

    <div class="result" aria-live="polite">
      @switch (state().status) {
        @case ('running') {
          <app-status-message kind="loading" [title]="stageText()" />
        }
        @case ('error') {
          <app-status-message kind="error" title="Export failed">
            <p>{{ errorMessage() }}</p>
          </app-status-message>
        }
        @case ('done') {
          @if (download(); as file) {
            <app-status-message [kind]="stale() ? 'info' : 'success'" [title]="stale() ? 'Settings changed since this export' : 'Practice map ready'">
              <p>{{ file.fileName }} ({{ megabytes(file.sizeBytes) }} MB)</p>
              <p><a class="button" [href]="file.url" [download]="file.fileName">Download .osz</a></p>
              <p>
                Open the file to import it into osu!. It shows up as a new difficulty, so your
                original map stays untouched.
              </p>
            </app-status-message>
          }
        }
      }
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1rem; }
    .summary {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(8.5rem, 1fr));
      gap: 0.75rem 1rem;
      margin: 0;
    }
    dt { color: var(--text-muted); font-size: 0.8125rem; }
    dd { margin: 0.125rem 0 0; font-weight: 700; font-variant-numeric: tabular-nums lining-nums; }
    .advanced summary { cursor: pointer; color: var(--text-muted); font-weight: 600; font-size: 0.875rem; }
    .advanced[open] summary { margin-bottom: 0.5rem; }
    .advanced label { display: block; font-weight: 700; font-size: 0.875rem; margin-bottom: 0.25rem; }
    .advanced input { width: 8rem; }
    .help { margin: 0.375rem 0 0; color: var(--text-muted); font-size: 0.8125rem; max-width: 36rem; }
    .export {
      position: relative;
      overflow: hidden;
      isolation: isolate;
      align-self: flex-start;
      min-height: 3rem;
      padding: 0.5rem 1.75rem;
      font-size: 1.0625rem;
      --triangles-color: #c4246b;
      border-color: #c4246b;
      background: #c4246b;
    }
    .export:hover:not(:disabled) { border-color: #fff; }
    .export .label { position: relative; color: #fff; text-shadow: 0 1px 2px rgb(0 0 0 / 0.25); }
    .result:empty { display: none; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ExportPanelComponent {
  readonly plan = input<SectionPlan | null>(null);
  readonly planError = input<string | null>(null);
  readonly state = input.required<ExportState>();
  /** True when the finished export was made with different inputs than the current ones. */
  readonly stale = input(false);
  readonly offsetMs = input.required<number>();
  readonly maxOffsetMs = input(500);
  readonly exportMap = output<void>();
  readonly offsetChange = output<number>();

  protected readonly busy = computed(() => this.state().status === 'running');
  protected readonly stageText = computed(() => {
    const state = this.state();
    return state.status === 'running' ? STAGE_TEXT[state.stage] : '';
  });
  protected readonly errorMessage = computed(() => {
    const state = this.state();
    return state.status === 'error' ? state.message : '';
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
