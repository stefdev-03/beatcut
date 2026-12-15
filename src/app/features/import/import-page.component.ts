import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { LibraryMap } from '../../data/library-entry';
import { ImportResult, LibraryService } from '../../data/library.service';
import { MapLibraryComponent } from '../library/map-library.component';
import { DropZoneStatus, FileDropZoneComponent } from './file-drop-zone.component';

@Component({
  selector: 'app-import-page',
  imports: [FileDropZoneComponent, MapLibraryComponent],
  template: `
    <!-- Not shown, but keeps a page heading for screen readers. -->
    <h1 class="sr-only">Import a beatmap</h1>

    <app-file-drop-zone
      [disabled]="busy()"
      [status]="status()"
      [message]="message()"
      (filesSelected)="import($event)"
    />
    <p class="intro">
      Turn the hardest part of a map into its own short practice map. Start by adding an osu! beatmap set.
    </p>

    @if (importedMaps().length > 0) {
      <app-map-library class="imported" [maps]="importedMaps()" [allowDelete]="false" />
    }
  `,
  styles: `
    .intro { margin: 0.75rem 0 0; color: var(--text-muted); text-align: center; }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      margin: 0;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
    .imported { display: block; margin-top: 1rem; }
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
  protected readonly status = computed<DropZoneStatus>(() => {
    if (this.busy()) return 'busy';
    if (this.results().length === 0) return 'idle';
    return this.errors().length > 0 ? 'error' : 'success';
  });
  /** One short line under the waveform: progress, what was imported, or what went wrong. */
  protected readonly message = computed(() => {
    if (this.busy()) return this.progress();
    const errors = this.errors();
    if (errors.length === 0) return this.summary() || null;
    if (this.results().length === 1) return errors[0].message;
    const failed = errors.length === 1 ? `${errors[0].fileName}: ${errors[0].message}` : `${errors.length} files couldn't be imported`;
    return [this.summary(), failed].filter(Boolean).join(' · ');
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
