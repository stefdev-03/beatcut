import { ChangeDetectionStrategy, Component, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { LibraryDifficulty, LibraryMap } from '../../data/library-entry';
import { TrianglesComponent } from '../../shared/triangles.component';
import { DifficultyRingComponent } from './difficulty-ring.component';

/**
 * Imported sets, each as a ring of its osu!standard difficulties plus a Continue button that opens
 * the chosen one in the editor. Deleting asks for confirmation inline.
 */
@Component({
  selector: 'app-map-library',
  imports: [DatePipe, DifficultyRingComponent, TrianglesComponent],
  template: `
    <ul class="sets">
      @for (map of maps(); track map.id) {
        <li class="set">
          <app-difficulty-ring
            [map]="map"
            [selectedId]="selectedFor(map)"
            (selectedIdChange)="select(map.id, $event)"
          />

          <div class="side">
            <dl class="meta">
              <div><dt>Mapped by</dt><dd>{{ map.creator }}</dd></div>
              <div><dt>Objects</dt><dd>{{ selectedDifficulty(map)?.objectCount ?? '–' }}</dd></div>
              <div><dt>Imported</dt><dd>{{ map.importedAt | date: 'mediumDate' }}</dd></div>
              <div><dt>Size</dt><dd>{{ megabytes(map.sizeBytes) }} MB</dd></div>
            </dl>

            @if (map.skipped.length > 0) {
              <p class="note">
                {{ map.skipped.length }} other {{ map.skipped.length === 1 ? 'difficulty' : 'difficulties' }}
                skipped (not osu!standard, or unreadable).
              </p>
            }
            @if (selectedDifficulty(map); as d) {
              @if (!d.audioFile) {
                <p class="warning">Song file missing: this difficulty can't be exported.</p>
              }
            }

            <button
              type="button"
              class="continue"
              [disabled]="!selectedFor(map)"
              [attr.aria-label]="continueLabel(map)"
              (click)="open(map)"
            >
              <app-triangles [count]="14" [seed]="5" />
              <span class="label">Continue</span>
            </button>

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
                    Delete set
                  </button>
                }
              </div>
            }
          </div>
        </li>
      }
    </ul>
  `,
  styles: `
    ul { list-style: none; margin: 0; padding: 0; }
    .set {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 1.5rem 2.5rem;
      padding: 1.5rem 0;
    }
    .set + .set { border-top: 1px solid var(--border); }
    .side {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.75rem;
      flex: 0 1 15rem;
      min-width: 12rem;
    }
    .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 0.5rem 1.25rem; margin: 0; }
    dt { color: var(--text-muted); font-size: 0.75rem; }
    dd { margin: 0; font-weight: 700; font-size: 0.875rem; overflow-wrap: anywhere; }
    .note { margin: 0; color: var(--text-muted); font-size: 0.8125rem; }
    .warning { margin: 0; color: var(--warning); font-size: 0.8125rem; }
    .continue {
      position: relative;
      overflow: hidden;
      isolation: isolate;
      min-height: 3rem;
      padding: 0.5rem 2.25rem;
      font-size: 1.0625rem;
      --triangles-color: #c4246b;
      border-color: #c4246b;
      background: #c4246b;
    }
    .continue:hover:not(:disabled) { border-color: #fff; }
    .continue .label { position: relative; color: #fff; }
    .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
    .actions .quiet { padding-inline: 0; min-height: 2rem; border: 0; font-size: 0.875rem; }
    .actions .quiet:hover:not(:disabled) { text-decoration: underline; }
    .confirm-text { font-size: 0.875rem; }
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
  /** Chosen difficulty per set ID. */
  private readonly selections = signal<Readonly<Record<string, string>>>({});
  private readonly router = inject(Router);

  /** The chosen difficulty of a set; a set with one difficulty has it chosen already. */
  protected selectedFor(map: LibraryMap): string | null {
    return this.selections()[map.id] ?? (map.difficulties.length === 1 ? map.difficulties[0].difficultyId : null);
  }

  protected selectedDifficulty(map: LibraryMap): LibraryDifficulty | null {
    const id = this.selectedFor(map);
    return map.difficulties.find((d) => d.difficultyId === id) ?? null;
  }

  protected select(setId: string, difficultyId: string | null): void {
    if (difficultyId) {
      this.selections.update((all) => ({ ...all, [setId]: difficultyId }));
    }
  }

  protected continueLabel(map: LibraryMap): string {
    const d = this.selectedDifficulty(map);
    return d ? `Continue with ${d.version} of ${map.title}` : `Pick a difficulty of ${map.title} first`;
  }

  protected open(map: LibraryMap): void {
    const id = this.selectedFor(map);
    if (id) {
      void this.router.navigate(['/map', id]);
    }
  }

  protected confirmDelete(id: string): void {
    this.deleteMap.emit(id);
  }

  protected megabytes(bytes: number): string {
    return (bytes / 1_048_576).toFixed(1);
  }
}
