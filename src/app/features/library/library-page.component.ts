import { ChangeDetectionStrategy, Component, inject, OnInit, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LibraryService } from '../../data/library.service';
import { StatusMessageComponent } from '../../shared/status-message.component';
import { TrianglesComponent } from '../../shared/triangles.component';
import { MapLibraryComponent } from './map-library.component';

@Component({
  selector: 'app-library-page',
  imports: [RouterLink, MapLibraryComponent, StatusMessageComponent, TrianglesComponent],
  template: `
    <div class="page-head">
      <!-- Not shown, but keeps a page heading for screen readers. -->
      <h1 class="sr-only">Library</h1>
      @if (library.maps().length > 0) {
        <p class="count">
          {{ library.maps().length }} {{ library.maps().length === 1 ? 'set' : 'sets' }},
          {{ library.difficultyCount() }} {{ library.difficultyCount() === 1 ? 'difficulty' : 'difficulties' }}
        </p>
        <a routerLink="/" class="button triangle-button purple import-more">
          <app-triangles shape="circle" [count]="16" [seed]="10" />
          <span class="label">Import more</span>
        </a>
      }
    </div>

    @if (library.error(); as error) {
      <app-status-message kind="error" title="Couldn't open your library">
        <p>{{ error }}</p>
        <p><button type="button" (click)="library.load(true)">Try again</button></p>
      </app-status-message>
    } @else if (!library.loaded()) {
      <app-status-message kind="loading" title="Loading your library…" />
    } @else if (library.maps().length === 0) {
      <div class="empty">
        <h2>Your library is empty</h2>
        <p>Import an <strong>.osz</strong> beatmap set to start making practice maps.</p>
        <a routerLink="/" class="button triangle-button purple">
          <app-triangles shape="circle" [count]="16" [seed]="10" />
          <span class="label">Import maps</span>
        </a>
      </div>
    } @else {
      @if (deleteError(); as message) {
        <app-status-message kind="error" title="Couldn't delete the set" class="spaced">
          <p>{{ message }}</p>
        </app-status-message>
      }
      <app-map-library [maps]="library.maps()" [busyId]="deletingId()" (deleteMap)="remove($event)" />
    }
  `,
  styles: `
    .page-head { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; margin-bottom: 1rem; }
    .count { margin: 0; color: var(--text); font-weight: 700; }
    .import-more { margin-left: auto; }
    .spaced { display: block; margin-bottom: 1rem; }
    .empty {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
      padding: 2rem 1rem;
      color: var(--text);
      text-align: center;
    }
    .empty h2 { margin: 0; font-size: 1.25rem; }
    .empty p { margin: 0 0 0.75rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LibraryPageComponent implements OnInit {
  protected readonly library = inject(LibraryService);
  protected readonly deletingId = signal<string | null>(null);
  protected readonly deleteError = signal<string | null>(null);

  ngOnInit(): void {
    void this.library.load();
  }

  protected async remove(id: string): Promise<void> {
    this.deletingId.set(id);
    this.deleteError.set(null);
    try {
      await this.library.remove(id);
    } catch (error) {
      this.deleteError.set(error instanceof Error ? error.message : String(error));
    } finally {
      this.deletingId.set(null);
    }
  }
}
