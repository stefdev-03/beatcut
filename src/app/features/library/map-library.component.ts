import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { LibraryMap } from '../../data/library-entry';
import { DifficultyCardComponent } from './difficulty-card.component';

/** Imported sets with their osu!standard difficulties. Deleting asks for confirmation inline. */
@Component({
  selector: 'app-map-library',
  imports: [DatePipe, DifficultyCardComponent],
  template: `
    <ul class="sets">
      @for (map of maps(); track map.id) {
        <li class="set" [attr.aria-labelledby]="'set-' + map.id + ' artist-' + map.id">
          <div class="head">
            <div class="names">
              <h2 class="title" [id]="'set-' + map.id">{{ map.title }}</h2>
              <p class="artist" [id]="'artist-' + map.id">{{ map.artist }}</p>
              <p class="meta">
                <span>Mapped by <strong>{{ map.creator }}</strong></span>
                <span>Imported <strong>{{ map.importedAt | date: 'mediumDate' }}</strong></span>
                <span><strong>{{ megabytes(map.sizeBytes) }} MB</strong></span>
              </p>
            </div>
            @if (allowDelete()) {
              <div class="actions">
                @if (confirmingId() === map.id) {
                  <span class="confirm-text" [id]="'confirm-' + map.id">Delete this set?</span>
                  <button
                    type="button"
                    class="danger"
                    [disabled]="busyId() === map.id"
                    [attr.aria-describedby]="'confirm-' + map.id"
                    (click)="confirmDelete(map.id)"
                  >
                    {{ busyId() === map.id ? 'Deleting…' : 'Delete' }}
                  </button>
                  <button type="button" (click)="confirmingId.set(null)">Cancel</button>
                } @else {
                  <button
                    type="button"
                    class="quiet"
                    [attr.aria-label]="'Delete ' + map.title + ' by ' + map.artist"
                    (click)="confirmingId.set(map.id)"
                  >
                    Delete
                  </button>
                }
              </div>
            }
          </div>

          <ul class="difficulties" [attr.aria-label]="'Difficulties of ' + map.title">
            @for (difficulty of map.difficulties; track difficulty.difficultyId) {
              <li><app-difficulty-card [difficulty]="difficulty" /></li>
            }
          </ul>
          @if (map.skipped.length > 0) {
            <p class="skipped">
              {{ map.skipped.length }} other {{ map.skipped.length === 1 ? 'difficulty' : 'difficulties' }}
              skipped (not osu!standard, or unreadable).
            </p>
          }
        </li>
      }
    </ul>
  `,
  styles: `
    ul { list-style: none; margin: 0; padding: 0; }
    .sets { display: flex; flex-direction: column; gap: 1rem; }
    .set {
      padding: 1rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    .head { display: flex; flex-wrap: wrap; gap: 0.75rem; justify-content: space-between; align-items: flex-start; }
    .names { min-width: 0; flex: 1 1 16rem; }
    .title { margin: 0; font-size: 1.125rem; overflow-wrap: anywhere; }
    .artist { margin: 0.125rem 0 0; color: var(--text); font-size: 0.9375rem; font-weight: 700; overflow-wrap: anywhere; }
    .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 0.125rem 1rem;
      margin: 0.375rem 0 0;
      color: var(--text-muted);
      font-size: 0.75rem;
    }
    .meta strong { color: var(--text); font-weight: 700; }
    .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
    .confirm-text { font-size: 0.875rem; }
    .difficulties {
      display: grid;
      grid-template-columns: repeat(auto-fill, minmax(12rem, 1fr));
      gap: 0.5rem;
      margin-top: 0.75rem;
    }
    .skipped { margin: 0.5rem 0 0; color: var(--text-muted); font-size: 0.8125rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapLibraryComponent {
  readonly maps = input.required<readonly LibraryMap[]>();
  readonly allowDelete = input(true);
  /** ID of a set that is being deleted, to disable its button. */
  readonly busyId = input<string | null>(null);
  readonly deleteMap = output<string>();

  protected readonly confirmingId = signal<string | null>(null);

  protected confirmDelete(id: string): void {
    this.deleteMap.emit(id);
  }

  protected megabytes(bytes: number): string {
    return (bytes / 1_048_576).toFixed(1);
  }
}
