import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatusMessageComponent } from '../../shared/status-message.component';
import { DifficultySettingsComponent } from './difficulty-settings.component';
import { EditorStore, MAX_LEAD_IN_MS, MAX_OFFSET_MS, MIN_SECTION_MS } from './editor.store';
import { ExportPanelComponent } from './export-panel.component';
import { PreviewPlayerComponent } from './preview-player.component';
import { SectionInputsComponent } from './section-inputs.component';
import { SectionTimelineComponent } from './section-timeline.component';
import { SpeedSettingsComponent, SpeedStat } from './speed-settings.component';
import { approachRateAtRate, overallDifficultyAtRate } from '../../core/difficulty/rate';
import { previewClip, samePreviewClip } from '../../core/audio/preview-clip';
import { SETTING_MAX } from '../../core/difficulty/apply-settings';

@Component({
  selector: 'app-editor-page',
  imports: [
    RouterLink,
    StatusMessageComponent,
    SectionTimelineComponent,
    SectionInputsComponent,
    PreviewPlayerComponent,
    DifficultySettingsComponent,
    SpeedSettingsComponent,
    ExportPanelComponent,
  ],
  providers: [EditorStore],
  template: `
    @switch (store.loadState().status) {
      @case ('loading') {
        <app-status-message kind="loading" title="Loading difficulty…" />
      }
      @case ('not-found') {
        <app-status-message kind="error" title="Difficulty not found">
          <p>It may have been deleted from your library, or the link is from another device.</p>
          <p><a routerLink="/library">Back to the library</a></p>
        </app-status-message>
      }
      @case ('error') {
        <app-status-message kind="error" title="Couldn't open this difficulty">
          <p>{{ loadError() }}</p>
          <p><a routerLink="/library">Back to the library</a></p>
        </app-status-message>
      }
      @case ('ready') {
        @if (store.session(); as s) {
          <header class="head" [class.has-bg]="backgroundUrl()">
            @if (backgroundUrl(); as url) {
              <img class="bg" [src]="url" alt="" aria-hidden="true" />
            }
            <h1>
              {{ s.difficulty.version }}
              @if (stars(); as rating) {
                <span class="stars">({{ rating }}★)</span>
              }
            </h1>
            <p class="mapper">Mapped by <strong>{{ s.map.creator }}</strong></p>
          </header>

          <section class="panel" aria-labelledby="section-heading">
            <div class="section-head">
              <h2 id="section-heading">Section</h2>
              <div class="section-tools" role="group" aria-label="Sections">
                @for (section of store.sections(); track $index) {
                  <button
                    type="button"
                    class="tool"
                    [class.active]="$index === store.activeIndex()"
                    [attr.aria-pressed]="$index === store.activeIndex()"
                    [attr.aria-label]="'Section ' + ($index + 1)"
                    [disabled]="store.exporting()"
                    (click)="store.selectSection($index)"
                  >
                    {{ $index + 1 }}
                  </button>
                }
                <button
                  type="button"
                  class="tool"
                  aria-label="Add section"
                  title="Add section"
                  [disabled]="!store.canAddSection() || store.exporting()"
                  (click)="store.addSection()"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
                </button>
                <button
                  type="button"
                  class="tool"
                  [attr.aria-label]="'Remove section ' + (store.activeIndex() + 1)"
                  [title]="'Remove section ' + (store.activeIndex() + 1)"
                  [disabled]="!store.canRemoveSection() || store.exporting()"
                  (click)="store.removeSection()"
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10" /></svg>
                </button>
              </div>
            </div>
            <app-section-timeline
              [startTimes]="s.startTimes"
              [durationMs]="s.timelineEndMs"
              [section]="store.section()"
              (sectionChange)="store.setSection($event)"
              [sections]="store.sections()"
              [activeIndex]="store.activeIndex()"
              (activate)="store.selectSection($event)"
              [expandedSection]="expandedSection()"
              [audioStartMs]="audioStartMs()"
              [minSectionMs]="minSectionMs"
              [disabled]="store.exporting()"
              (dragging)="dragging.set($event)"
            />
            <app-section-inputs
              class="inputs"
              [section]="store.section()"
              (sectionChange)="store.setSection($event)"
              [(leadInMs)]="store.leadInMs"
              [durationMs]="s.timelineEndMs"
              [minSectionMs]="minSectionMs"
              [maxLeadInMs]="maxLeadInMs"
              [expandedSection]="expandedSection()"
              [dragging]="dragging()"
            />
          </section>

          <section class="panel" aria-labelledby="preview-heading">
            <div class="section-head">
              <h2 id="preview-heading">Preview</h2>
              <div class="section-tools" role="group" aria-label="Section to preview">
                @for (section of store.sections(); track $index) {
                  <button
                    type="button"
                    class="tool"
                    [class.active]="$index === store.activeIndex()"
                    [attr.aria-pressed]="$index === store.activeIndex()"
                    [attr.aria-label]="'Preview section ' + ($index + 1)"
                    [disabled]="store.exporting()"
                    (click)="store.selectSection($index)"
                  >
                    {{ $index + 1 }}
                  </button>
                }
              </div>
            </div>
            <app-preview-player [clip]="previewClip()" [songBytes]="songBytes()" />
          </section>

          <section class="panel" aria-labelledby="settings-heading">
            <div class="section-head">
              <h2 id="settings-heading">
                Difficulty settings
                @if (store.settingsLocked()) {
                  <span class="sr-only">for every section</span>
                } @else if (store.sections().length > 1) {
                  <span class="sr-only">for section {{ store.activeIndex() + 1 }}</span>
                }
              </h2>
              <button
                type="button"
                class="tool active lock"
                aria-label="Same settings for every section"
                [attr.aria-pressed]="store.settingsLocked()"
                [title]="store.settingsLocked() ? 'Unlock: let each section have its own settings' : 'Lock: use these settings for every section'"
                (click)="store.setSettingsLocked(!store.settingsLocked())"
              >
                @if (store.settingsLocked()) {
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
                    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
                  </svg>
                } @else {
                  <span aria-hidden="true">{{ store.activeIndex() + 1 }}</span>
                }
              </button>
            </div>
            <app-difficulty-settings
              [settings]="store.writtenSettings()"
              (settingsChange)="store.setWrittenSettings($event)"
              [original]="store.originalAtRate() ?? s.originalSettings"
              (reset)="store.resetSettings()"
            />
          </section>

          <section class="panel" aria-labelledby="speed-heading">
            <div class="section-head">
              <h2 id="speed-heading">
                Speed
                @if (store.rateLocked()) {
                  <span class="sr-only">for every section</span>
                } @else if (store.sections().length > 1) {
                  <span class="sr-only">for section {{ store.activeIndex() + 1 }}</span>
                }
              </h2>
              <button
                type="button"
                class="tool active lock"
                aria-label="Same speed for every section"
                [attr.aria-pressed]="store.rateLocked()"
                [title]="store.rateLocked() ? 'Unlock: let each section have its own speed' : 'Lock: use this speed for every section'"
                (click)="store.setRateLocked(!store.rateLocked())"
              >
                @if (store.rateLocked()) {
                  <svg viewBox="0 0 16 16" aria-hidden="true">
                    <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
                    <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
                  </svg>
                } @else {
                  <span aria-hidden="true">{{ store.activeIndex() + 1 }}</span>
                }
              </button>
            </div>
            <app-speed-settings
              [rate]="store.rate()"
              (rateChange)="store.setRate($event)"
              [stats]="speedStats()"
            />
          </section>

          <section class="panel" aria-labelledby="export-heading">
            <h2 id="export-heading">Export</h2>
            <app-export-panel
              [plan]="plan()"
              [planError]="planError()"
              [difficultyCount]="store.sections().length"
              [activeNumber]="store.activeIndex() + 1"
              [rate]="store.rate()"
              [state]="store.exportState()"
              [stale]="stale()"
              [offsetMs]="store.offsetMs()"
              [maxOffsetMs]="maxOffsetMs"
              (exportMap)="store.exportMap()"
              (offsetChange)="store.setOffset($event)"
            />
          </section>
        }
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1rem; }
    /* A card like the library's, with the set's background art behind it at 40% opacity. */
    .head {
      position: relative;
      z-index: 0;
      padding: 1.25rem 1.5rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    /* A soft shadow keeps the text readable on bright or busy images. */
    .head.has-bg { background: var(--bg); text-shadow: 0 1px 3px rgb(0 0 0 / 0.9), 0 0 8px rgb(0 0 0 / 0.6); }
    .bg {
      position: absolute;
      inset: 0;
      z-index: -1;
      width: 100%;
      height: 100%;
      object-fit: cover;
      border-radius: inherit;
      opacity: 0.4;
      pointer-events: none;
    }
    h1 { margin: 0 0 0.25rem; font-size: 1.375rem; overflow-wrap: anywhere; }
    .stars { color: var(--gold); font-weight: 600; white-space: nowrap; }
    .mapper { margin: 0; }
    .panel {
      padding: 1rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    h2 { margin: 0 0 0.75rem; font-size: 1.0625rem; }
    /* Section buttons sit on the heading's line, so they take no extra room. */
    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.75rem;
    }
    .section-head h2 { margin: 0; }
    .section-tools { display: flex; gap: 0.25rem; }
    .tool {
      box-sizing: border-box;
      flex: none;
      width: 2rem;
      height: 2rem;
      min-width: 0;
      min-height: 0;
      padding: 0;
      border-radius: 50%;
      font-size: 0.875rem;
      font-variant-numeric: tabular-nums lining-nums;
    }
    .tool.active { border-color: #fff; color: #fff; }
    .lock { font-weight: 600; }
    .tool svg { width: 0.875rem; height: 0.875rem; stroke: currentColor; stroke-width: 2; stroke-linecap: round; fill: none; }
    .inputs { display: block; margin-top: 1rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorPageComponent {
  /** Bound from the `:difficultyId` route parameter. */
  readonly difficultyId = input.required<string>();

  protected readonly store = inject(EditorStore);
  protected readonly minSectionMs = MIN_SECTION_MS;
  protected readonly maxLeadInMs = MAX_LEAD_IN_MS;
  protected readonly maxOffsetMs = MAX_OFFSET_MS;
  /** True while a timeline handle or the section is being dragged. */
  protected readonly dragging = signal(false);

  /** Plan of the edited section, for the timeline and inputs. */
  private readonly activePlan = computed(() => {
    const state = this.store.plan();
    return state?.ok ? state.plan : null;
  });
  /** The edited section's plan, shown in the export summary; null while any section can't export. */
  protected readonly plan = computed(() => (this.planError() ? null : this.activePlan()));
  protected readonly planError = computed(() => {
    const plans = this.store.plans();
    const index = plans.findIndex((state) => !state.ok);
    const state = plans[index];
    if (!state || state.ok) return null;
    return plans.length > 1 ? `Section ${index + 1}: ${state.message}` : state.message;
  });
  protected readonly expandedSection = computed(() => this.activePlan()?.section ?? null);
  protected readonly audioStartMs = computed(() => this.activePlan()?.audioStartMs ?? null);
  /** What the preview plays; keeps its identity while nothing about it changes, so playback goes on. */
  protected readonly previewClip = computed(
    () => {
      const plan = this.activePlan();
      return plan ? previewClip(plan, this.store.rate(), this.store.offsetMs()) : null;
    },
    { equal: samePreviewClip },
  );
  protected readonly songBytes = computed(() => {
    const session = this.store.session();
    const file = session?.difficulty.audioFile;
    return (file && session.files[file]) || null;
  });
  protected readonly stale = computed(() => {
    const state = this.store.exportState();
    return state.status === 'done' && state.key !== this.store.exportKey();
  });
  protected readonly loadError = computed(() => {
    const state = this.store.loadState();
    return state.status === 'error' ? state.message : '';
  });

  /** What the rate of the edited section does to BPM, length, AR and OD. */
  protected readonly speedStats = computed<SpeedStat[]>(() => {
    const rate = this.store.rate();
    const settings = this.store.settings();
    const written = this.store.writtenSettings();
    const bpm = this.store.bpm();
    const plan = this.activePlan();
    const stats: SpeedStat[] = [];
    if (bpm !== null) {
      stats.push({ label: 'BPM', from: formatBpm(bpm), to: formatBpm(bpm * rate) });
    }
    if (plan) {
      const length = plan.section.endMs - plan.section.startMs;
      stats.push({ label: 'Length', from: seconds(length), to: seconds(length / rate) });
    }
    stats.push(
      {
        label: 'AR',
        from: decimal(settings.approachRate),
        to: decimal(written.approachRate),
        capped: approachRateAtRate(settings.approachRate, rate) > SETTING_MAX + 0.05,
      },
      {
        label: 'OD',
        from: decimal(settings.overallDifficulty),
        to: decimal(written.overallDifficulty),
        capped: overallDifficultyAtRate(settings.overallDifficulty, rate) > SETTING_MAX + 0.05,
      },
    );
    return stats;
  });

  /** Star rating with two decimals, or null when the difficulty has none. */
  protected readonly stars = computed(() => {
    const rating = this.store.session()?.difficulty.starRating;
    return rating != null ? rating.toFixed(2) : null;
  });
  /** Object URL of the set's background thumbnail, revoked when the set changes or the page closes. */
  protected readonly backgroundUrl = signal<string | null>(null);

  constructor() {
    effect(() => {
      const id = this.difficultyId();
      untracked(() => void this.store.load(id));
    });
    effect((onCleanup) => {
      const background = this.store.session()?.map.background;
      if (!background) {
        this.backgroundUrl.set(null);
        return;
      }
      const url = URL.createObjectURL(background);
      this.backgroundUrl.set(url);
      onCleanup(() => URL.revokeObjectURL(url));
    });
  }
}

function formatBpm(bpm: number): string {
  return String(Math.round(bpm * 10) / 10);
}

function seconds(ms: number): string {
  return `${(ms / 1000).toFixed(1)} s`;
}

/** One decimal at most: 9.67 → "9.7", 8 → "8". */
function decimal(value: number): string {
  return String(Math.round(value * 10) / 10);
}
