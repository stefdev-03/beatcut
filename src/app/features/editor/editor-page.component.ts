import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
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
          <header class="head">
            <p class="song">{{ s.map.title }}</p>
            <p class="artist">{{ s.map.artist }}</p>
            <h1>{{ s.difficulty.version }}</h1>
            <p class="muted">Mapped by {{ s.map.creator }}</p>
          </header>

          <section class="panel" aria-labelledby="section-heading">
            <h2 id="section-heading">Section</h2>
            <p class="hint">
              Drag on the graph to pick the part you want to practise. Taller bars mean more notes.
            </p>
            <app-section-timeline
              [startTimes]="s.startTimes"
              [durationMs]="s.timelineEndMs"
              [(section)]="store.section"
              [expandedSection]="expandedSection()"
              [audioStartMs]="audioStartMs()"
              [minSectionMs]="minSectionMs"
              [disabled]="store.exporting()"
            />
            <app-section-inputs
              class="inputs"
              [(section)]="store.section"
              [(leadInMs)]="store.leadInMs"
              [durationMs]="s.timelineEndMs"
              [minSectionMs]="minSectionMs"
              [maxLeadInMs]="maxLeadInMs"
              [expandedSection]="expandedSection()"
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
    .head { margin-bottom: 0.25rem; }
    .song { margin: 0; font-size: 1.125rem; font-weight: 700; overflow-wrap: anywhere; }
    .artist { margin: 0.125rem 0 0; font-size: 0.9375rem; font-weight: 700; overflow-wrap: anywhere; }
    h1 { margin: 0.75rem 0 0.25rem; font-size: 1.375rem; overflow-wrap: anywhere; }
    .muted { margin: 0; color: var(--text-muted); }
    .panel {
      padding: 1rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    h2 { margin: 0 0 0.75rem; font-size: 1.0625rem; }
    .hint { margin: -0.25rem 0 0.75rem; color: var(--text-muted); font-size: 0.875rem; }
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

  constructor() {
    effect(() => {
      const id = this.difficultyId();
      untracked(() => void this.store.load(id));
    });
  }
}
