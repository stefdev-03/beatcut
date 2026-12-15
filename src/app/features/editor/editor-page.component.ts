import { ChangeDetectionStrategy, Component, inject, input, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LibraryService } from '../../data/library.service';
import { StatusMessageComponent } from '../../shared/status-message.component';

/**
 * Editor page. Step 5 only looks the difficulty up (so library links and deep links work);
 * the timeline, inputs, settings and export panel come in Step 6.
 */
@Component({
  selector: 'app-editor-page',
  imports: [RouterLink, StatusMessageComponent],
  template: `
    @if (lookup.isLoading()) {
      <app-status-message kind="loading" title="Loading difficulty…" />
    } @else if (lookup.error()) {
      <app-status-message kind="error" title="Couldn't open your library">
        <p>{{ errorMessage() }}</p>
      </app-status-message>
    } @else if (lookup.value(); as found) {
      <p class="song">{{ found.map.title }}</p>
      <p class="artist">{{ found.map.artist }}</p>
      <h1>{{ found.difficulty.version }}</h1>
      <p class="muted">Mapped by {{ found.map.creator }}</p>
      <p class="muted">The section editor is coming next.</p>
    } @else {
      <app-status-message kind="error" title="Difficulty not found">
        <p>It may have been deleted from your library, or the link is from another device.</p>
        <p><a routerLink="/library">Back to the library</a></p>
      </app-status-message>
    }
  `,
  styles: `
    .song { margin: 0; font-size: 1.125rem; font-weight: 700; overflow-wrap: anywhere; }
    .artist { margin: 0.125rem 0 0; font-size: 0.9375rem; font-weight: 700; overflow-wrap: anywhere; }
    h1 { margin: 0.75rem 0 0.25rem; font-size: 1.375rem; overflow-wrap: anywhere; }
    .muted { color: var(--text-muted); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorPageComponent {
  /** Bound from the `:difficultyId` route parameter. */
  readonly difficultyId = input.required<string>();

  private readonly library = inject(LibraryService);

  protected readonly lookup = resource({
    params: () => this.difficultyId(),
    loader: ({ params }) => this.library.findDifficulty(params),
  });

  protected errorMessage(): string {
    const error = this.lookup.error();
    return error instanceof Error ? error.message : String(error);
  }
}
