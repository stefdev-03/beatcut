import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LibraryMap } from '../../data/library-entry';
import { ImportResult, LibraryService } from '../../data/library.service';
import { StatusMessageComponent } from '../../shared/status-message.component';
import { MapLibraryComponent } from '../library/map-library.component';
import { FileDropZoneComponent } from './file-drop-zone.component';

@Component({
  selector: 'app-import-page',
  imports: [RouterLink, FileDropZoneComponent, MapLibraryComponent, StatusMessageComponent],
  template: `
    <h1>Import a beatmap</h1>
    <p class="intro">
      Turn the hardest part of a map into its own short practice map. Start by adding an osu! beatmap set.
    </p>

    <app-file-drop-zone [disabled]="busy()" (filesSelected)="import($event)" />

    <div class="results" aria-live="polite">
      @if (busy()) {
        <app-status-message kind="loading" [title]="progress()" />
      }
      @for (result of errors(); track $index) {
        <app-status-message kind="error" [title]="'Couldn\\'t import ' + result.fileName">
          <p>{{ result.message }}</p>
        </app-status-message>
      }
      @if (summary(); as text) {
        <app-status-message kind="success" [title]="text">
          <p>Pick a difficulty to open it in the editor, or find it later in the <a routerLink="/library">library</a>.</p>
        </app-status-message>
      }
    </div>

    @if (importedMaps().length > 0) {
      <app-map-library [maps]="importedMaps()" [allowDelete]="false" />
    }
  `,
  styles: `
    .intro { color: var(--text-muted); margin-top: 0; }
    .results { display: flex; flex-direction: column; gap: 0.75rem; margin: 1rem 0; }
    .results:empty { margin: 0; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportPageComponent {
  private readonly library = inject(LibraryService);

  protected readonly busy = signal(false);
  protected readonly progress = signal('');
  protected readonly results = signal<ImportResult[]>([]);

  protected readonly errors = computed(() =>
    this.results().filter((r): r is Extract<ImportResult, { status: 'error' }> => r.status === 'error'),
  );
  /** Sets that were imported, or were already in the library, in this batch. */
  protected readonly importedMaps = computed(() => {
    const maps: LibraryMap[] = [];
    for (const result of this.results()) {
      // Show the live library entry so a set deleted elsewhere disappears here too.
      const live = result.status !== 'error' ? this.library.maps().find((m) => m.id === result.map.id) : undefined;
      if (live && !maps.includes(live)) {
        maps.push(live);
      }
    }
    return maps;
  });
  protected readonly summary = computed(() => {
    const imported = this.results().filter((r) => r.status === 'imported').length;
    const duplicates = this.results().filter((r) => r.status === 'duplicate').length;
    const parts: string[] = [];
    if (imported > 0) {
      parts.push(`Imported ${imported} ${imported === 1 ? 'set' : 'sets'}`);
    }
    if (duplicates > 0) {
      parts.push(`${duplicates} already in your library`);
    }
    return parts.join(' · ');
  });

  protected async import(files: File[]): Promise<void> {
    this.busy.set(true);
    this.results.set([]);
    const results: ImportResult[] = [];
    try {
      await this.library.load();
      for (const [index, file] of files.entries()) {
        this.progress.set(
          files.length === 1 ? `Reading ${file.name}…` : `Reading ${file.name} (${index + 1} of ${files.length})…`,
        );
        results.push(await this.library.importFile(file));
        this.results.set([...results]);
      }
    } finally {
      this.busy.set(false);
    }
  }
}
