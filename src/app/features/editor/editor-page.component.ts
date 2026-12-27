import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatusMessageComponent } from '../../shared/status-message.component';
import { DifficultySettingsComponent } from './difficulty-settings.component';
import { EditorStore, MAX_LEAD_IN_MS, MAX_OFFSET_MS, MIN_SECTION_MS, settingsLabel } from './editor.store';
import { ExportPanelComponent } from './export-panel.component';
import { LockButtonComponent } from './lock-button.component';
import { PreviewPlayerComponent } from './preview-player.component';
import { SectionInputsComponent } from './section-inputs.component';
import { SectionSummaryItem, SectionSwitcherComponent } from './section-switcher.component';
import { SectionTimelineComponent } from './section-timeline.component';
import { SpeedSettingsComponent, SpeedStat } from './speed-settings.component';
import { approachRateAtRate, formatRate, overallDifficultyAtRate, settingsAtRate } from '../../core/difficulty/rate';
import { previewClip, samePreviewClip } from '../../core/audio/preview-clip';
import { SETTING_MAX } from '../../core/difficulty/apply-settings';
import { formatClock } from '../../core/time-format';

@Component({
  selector: 'app-editor-page',
  imports: [
    RouterLink,
    StatusMessageComponent,
    SectionSwitcherComponent,
    SectionTimelineComponent,
    SectionInputsComponent,
    PreviewPlayerComponent,
    LockButtonComponent,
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
              <h2 id="section-heading">
                Section
                @if (store.sectionLocked()) {
                  <span class="sr-only">timestamps shared for every section</span>
                }
              </h2>
              <div class="section-controls">
                <app-section-switcher
                  [items]="sectionItems()"
                  [activeIndex]="store.activeIndex()"
                  [canRemove]="store.canRemoveSection()"
                  [disabled]="store.exporting()"
                  (selectSection)="store.selectSection($event)"
                  (add)="store.addSection()"
                  (duplicate)="store.duplicateSection()"
                  (remove)="store.removeSection()"
                >
                  <span class="section-divider" aria-hidden="true"></span>
                  <app-lock-button
                    subject="timestamps"
                    [sectionNumber]="store.activeIndex() + 1"
                    [sectionCount]="store.sections().length"
                    [showNumber]="false"
                    [locked]="store.sectionLocked()"
                    (lockedChange)="store.setSectionLocked($event)"
                  />
                </app-section-switcher>
              </div>
            </div>
            <app-section-timeline
              [startTimes]="s.startTimes"
              [durationMs]="s.timelineEndMs"
              [section]="store.section()"
              (sectionChange)="store.setSection($event)"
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
              @if (store.sections().length > 1) {
                <div class="preview-stepper" role="group" aria-label="Section to preview">
                  <button
                    type="button"
                    class="tool"
                    aria-label="Previous section to preview"
                    title="Previous section"
                    [disabled]="store.exporting() || store.activeIndex() <= 0"
                    (click)="store.selectSection(store.activeIndex() - 1)"
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg>
                  </button>
                  <span class="stepper-label" aria-live="polite">
                    {{ store.activeIndex() + 1 }} / {{ store.sections().length }}
                  </span>
                  <button
                    type="button"
                    class="tool"
                    aria-label="Next section to preview"
                    title="Next section"
                    [disabled]="store.exporting() || store.activeIndex() >= store.sections().length - 1"
                    (click)="store.selectSection(store.activeIndex() + 1)"
                  >
                    <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
                  </button>
                </div>
              }
            </div>
            <app-preview-player [clip]="previewClip()" [map]="store.previewMap()" [hits]="store.previewHits()" [songBytes]="songBytes()" />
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
              <div class="section-controls">
                <button
                  type="button"
                  class="reset-button"
                  aria-label="Reset difficulty settings to original"
                  title="Reset to original"
                  [disabled]="!settingsChanged()"
                  (click)="store.resetSettings()"
                >
                  Reset
                </button>
                <app-lock-button
                  subject="settings"
                  [sectionNumber]="store.activeIndex() + 1"
                  [sectionCount]="store.sections().length"
                  [locked]="store.settingsLocked()"
                  (lockedChange)="store.setSettingsLocked($event)"
                />
              </div>
            </div>
            <app-difficulty-settings
              [settings]="store.writtenSettings()"
              (settingsChange)="store.setWrittenSettings($event)"
              [original]="store.originalAtRate() ?? s.originalSettings"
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
              <div class="section-controls">
                <button
                  type="button"
                  class="reset-button"
                  aria-label="Reset speed to 1x"
                  title="Reset to 1x"
                  [disabled]="store.rate() === 1"
                  (click)="store.setRate(1)"
                >
                  Reset
                </button>
                <app-lock-button
                  subject="speed"
                  [sectionNumber]="store.activeIndex() + 1"
                  [sectionCount]="store.sections().length"
                  [locked]="store.rateLocked()"
                  (lockedChange)="store.setRateLocked($event)"
                />
              </div>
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
              [estimatedExportBytes]="store.estimatedExportBytes()"
              [largeExportWarning]="store.largeExportWarning()"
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
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      margin-bottom: 0.75rem;
    }
    .section-head h2 { margin: 0; flex: 1 1 4.5rem; }
    .section-controls {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem;
      max-width: 100%;
    }
    .section-divider {
      width: 1px;
      height: 1.25rem;
      margin: 0 0.125rem;
      background: var(--border);
    }
    .reset-button {
      height: 2rem;
      min-height: 0;
      padding: 0 0.65rem;
      border-radius: 9999px;
      font-size: 0.8125rem;
      white-space: nowrap;
    }
    .preview-stepper {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
    }
    .stepper-label {
      min-width: 3.25rem;
      text-align: center;
      font-size: 0.8125rem;
      font-weight: 700;
      font-variant-numeric: tabular-nums lining-nums;
      color: var(--text);
    }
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

  /** Summaries of every section for the section switcher dropdown. */
  protected readonly sectionItems = computed<SectionSummaryItem[]>(() => {
    const session = this.store.session();
    const sections = this.store.sections();
    const rates = this.store.sectionRates();
    const settingsList = this.store.sectionSettings();
    const plans = this.store.plans();
    return sections.map((section, index) => {
      const rate = rates[index] ?? 1;
      const settings = settingsList[index];
      const plan = plans[index];
      return {
        index,
        range: `${formatClock(section.startMs)}–${formatClock(section.endMs)}`,
        rateLabel: rate !== 1 ? formatRate(rate) : '',
        settingsLabel:
          session && settings
            ? settingsLabel(
                settingsAtRate(settings, rate),
                settingsAtRate(session.originalSettings, rate),
              )
            : '',
        hasError: plan ? !plan.ok : false,
      };
    });
  });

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

  protected readonly settingsChanged = computed(() => {
    const session = this.store.session();
    if (!session) return false;
    const current = this.store.writtenSettings();
    const original = this.store.originalAtRate() ?? session.originalSettings;
    return (
      current.approachRate !== original.approachRate ||
      current.circleSize !== original.circleSize ||
      current.overallDifficulty !== original.overallDifficulty ||
      current.drainRate !== original.drainRate
    );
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
