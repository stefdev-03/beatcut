import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { Router } from '@angular/router';
import { LibraryDifficulty, LibraryMap } from '../../data/library-entry';
import { TrianglesComponent } from '../../shared/triangles.component';
import { DifficultySelectComponent } from './difficulty-select.component';

/**
 * Imported sets: title and artist, a drop-down of the set's osu!standard difficulties (first one
 * chosen by default) and a Continue button that opens the chosen one in the editor. "Delete set" deletes straight away.
 */
@Component({
  selector: 'app-map-library',
  imports: [DatePipe, DifficultySelectComponent, TrianglesComponent],
  template: `
    <ul class="sets">
      @for (map of maps(); track map.id) {
        <li class="set" [class.has-bg]="backgroundUrls()[map.id]">
          @if (backgroundUrls()[map.id]; as url) {
            <img class="bg" [src]="url" alt="" aria-hidden="true" />
          }
          <div class="main">
            <hgroup class="song">
              <h2 class="title">{{ map.title }}</h2>
              <p class="artist">{{ map.artist }}</p>
            </hgroup>
            <app-difficulty-select
              [map]="map"
              [selectedId]="selectedFor(map)"
              (selectedIdChange)="select(map.id, $event)"
            />
          </div>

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
              class="triangle-button continue"
              [disabled]="!selectedFor(map)"
              [attr.aria-label]="continueLabel(map)"
              (click)="open(map)"
            >
              <app-triangles [count]="14" [seed]="5" />
              <span class="label">Continue</span>
            </button>

            @if (allowDelete()) {
              <div class="actions">
                <button
                  type="button"
                  class="quiet"
                  [disabled]="busyId() === map.id"
                  [attr.aria-label]="'Delete ' + map.title + ' by ' + map.artist"
                  (click)="deleteMap.emit(map.id)"
                >
                  {{ busyId() === map.id ? 'Deleting…' : 'Delete set' }}
                </button>
              </div>
            }
          </div>
        </li>
      }
    </ul>
  `,
  styles: `
    ul { list-style: none; margin: 0; padding: 0; }
    /* Each set is a card with its background image behind it (40% opacity). */
    .set {
      position: relative;
      z-index: 1;
      display: flex;
      flex-wrap: wrap;
      /* Both columns are centred vertically in the card. */
      align-items: center;
      justify-content: space-between;
      gap: 1.5rem 2.5rem;
      padding: 1.5rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
    /* A set whose difficulty list is open sits above the next set, so the list isn't covered. */
    .set:has([aria-expanded='true']) { z-index: 2; }
    .set + .set { margin-top: 1rem; }
    /* A soft shadow keeps the text readable on bright or busy images. */
    .set.has-bg { background: var(--bg); text-shadow: 0 1px 3px rgb(0 0 0 / 0.9), 0 0 8px rgb(0 0 0 / 0.6); }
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
    .main { display: flex; flex-direction: column; gap: 1rem; flex: 1 1 18rem; min-width: 0; }
    .song { margin: 0; min-width: 0; }
    /*
     * The title uses the whole left column (it wraps 2.5rem before the right-hand column).
     * The artist wraps earlier: at full width about 74 characters fit, lines stop at about 55 (41ch).
     */
    .title {
      margin: 0;
      font-size: clamp(1.35rem, 4vw, 1.9rem);
      font-weight: 800;
      line-height: 1.15;
      letter-spacing: 0.01em;
      overflow-wrap: anywhere;
    }
    .artist { max-width: 41ch; margin: 0.15rem 0 0; font-size: 1.05rem; font-weight: 400; overflow-wrap: anywhere; }
    .side {
      display: flex;
      flex-direction: column;
      align-items: flex-start;
      gap: 0.75rem;
      /* Fixed column width so notes, warnings or longer metadata don't shift the column across cards. */
      flex: 0 1 12rem;
      width: 12rem;
      max-width: 100%;
      /* Sits a little in from the card's right edge. */
      margin-right: 1rem;
    }
    .meta { display: grid; grid-template-columns: minmax(0, 1fr) minmax(4.25rem, auto); gap: 0.5rem 1.25rem; width: 100%; margin: 0; }
    dt { font-size: 0.75rem; }
    dd { margin: 0; font-weight: 700; font-size: 0.875rem; overflow-wrap: anywhere; }
    .note { margin: 0; font-size: 0.8125rem; }
    .warning { margin: 0; color: var(--warning); font-size: 0.8125rem; }
    .continue { padding-inline: 2.25rem; }
    .actions { display: flex; flex-wrap: wrap; gap: 0.5rem; align-items: center; }
    .actions .quiet { padding-inline: 0; min-height: 2rem; border: 0; background: transparent; color: var(--text); font-size: 0.875rem; font-weight: 400; }
    .actions .quiet:hover:not(:disabled) { color: var(--danger); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class MapLibraryComponent {
  readonly maps = input.required<readonly LibraryMap[]>();
  readonly allowDelete = input(true);
  /** ID of a set that is being deleted, to disable its button. */
  readonly busyId = input<string | null>(null);
  readonly deleteMap = output<string>();

  /** Chosen difficulty per set ID. */
  private readonly selections = signal<Readonly<Record<string, string>>>({});
  private readonly router = inject(Router);

  /** Object URL per background thumbnail, kept while its set is listed and revoked after. */
  private readonly objectUrls = new Map<Blob, string>();
  /** Background image URL per set ID (sets without a thumbnail are left out). */
  protected readonly backgroundUrls = computed(() => {
    const urls: Record<string, string> = {};
    const used = new Set<Blob>();
    for (const map of this.maps()) {
      if (map.background) {
        let url = this.objectUrls.get(map.background);
        if (!url) {
          url = URL.createObjectURL(map.background);
          this.objectUrls.set(map.background, url);
        }
        urls[map.id] = url;
        used.add(map.background);
      }
    }
    for (const [blob, url] of this.objectUrls) {
      if (!used.has(blob)) {
        URL.revokeObjectURL(url);
        this.objectUrls.delete(blob);
      }
    }
    return urls;
  });

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      for (const url of this.objectUrls.values()) URL.revokeObjectURL(url);
      this.objectUrls.clear();
    });
  }

  /** The chosen difficulty of a set; the first difficulty until the user picks another. */
  protected selectedFor(map: LibraryMap): string | null {
    return this.selections()[map.id] ?? map.difficulties[0]?.difficultyId ?? null;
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

  protected megabytes(bytes: number): string {
    return (bytes / 1_048_576).toFixed(1);
  }
}
