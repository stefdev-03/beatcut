import { ChangeDetectionStrategy, Component, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatusMessageComponent } from '../../shared/status-message.component';
import { DifficultySettingsComponent } from './difficulty-settings.component';
import { EditorStore, MAX_LEAD_IN_MS, MAX_OFFSET_MS, MIN_SECTION_MS } from './editor.store';
import { ExportPanelComponent } from './export-panel.component';
import { SectionInputsComponent } from './section-inputs.component';
import { SectionTimelineComponent } from './section-timeline.component';

@Component({
  selector: 'app-editor-page',
  imports: [
    RouterLink,
    StatusMessageComponent,
    SectionTimelineComponent,
    SectionInputsComponent,
    DifficultySettingsComponent,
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
            <h2 id="section-heading">Section</h2>
            <app-section-timeline
              [startTimes]="s.startTimes"
              [durationMs]="s.timelineEndMs"
              [(section)]="store.section"
              [expandedSection]="expandedSection()"
              [audioStartMs]="audioStartMs()"
              [minSectionMs]="minSectionMs"
              [disabled]="store.exporting()"
              (dragging)="dragging.set($event)"
            />
            <app-section-inputs
              class="inputs"
              [(section)]="store.section"
              [(leadInMs)]="store.leadInMs"
              [durationMs]="s.timelineEndMs"
              [minSectionMs]="minSectionMs"
              [maxLeadInMs]="maxLeadInMs"
              [expandedSection]="expandedSection()"
              [dragging]="dragging()"
            />
          </section>

          <section class="panel" aria-labelledby="settings-heading">
            <h2 id="settings-heading">Difficulty settings</h2>
            <app-difficulty-settings [(settings)]="store.settings" [original]="s.originalSettings" />
          </section>

          <section class="panel" aria-labelledby="export-heading">
            <h2 id="export-heading">Export</h2>
            <app-export-panel
              [plan]="plan()"
              [planError]="planError()"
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

  protected readonly plan = computed(() => {
    const state = this.store.plan();
    return state?.ok ? state.plan : null;
  });
  protected readonly planError = computed(() => {
    const state = this.store.plan();
    return state && !state.ok ? state.message : null;
  });
  protected readonly expandedSection = computed(() => this.plan()?.section ?? null);
  protected readonly audioStartMs = computed(() => this.plan()?.audioStartMs ?? null);
  protected readonly stale = computed(() => {
    const state = this.store.exportState();
    return state.status === 'done' && state.key !== this.store.exportKey();
  });
  protected readonly loadError = computed(() => {
    const state = this.store.loadState();
    return state.status === 'error' ? state.message : '';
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
