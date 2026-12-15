import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { TrianglesComponent } from '../../shared/triangles.component';

/** What the last import did: drives the waveform colour and the line under it. */
export type DropZoneStatus = 'idle' | 'busy' | 'success' | 'error';

/**
 * Drop area plus a "Choose files" button. The button works on its own (no drag and drop on
 * mobile). No `accept` filter is set, because some mobile browsers grey out `.osz` files when one
 * is; files are validated by their contents after they are picked.
 */
@Component({
  selector: 'app-file-drop-zone',
  imports: [TrianglesComponent],
  template: `
    <div
      class="zone"
      [class.over]="dragOver()"
      [class.disabled]="disabled()"
      (dragenter)="onDragEnter($event)"
      (dragover)="onDragOver($event)"
      (dragleave)="onDragLeave()"
      (drop)="onDrop($event)"
    >
      <!-- The white waveform PNG used as a mask, so it can be tinted green or red. -->
      <span class="art" [class]="status()" aria-hidden="true"></span>
      <p class="status" [class]="status()" role="status">{{ message() }}</p>
      <p class="lead">Drop <strong>.osz</strong> files here</p>
      <p class="or">or</p>
      <button type="button" class="primary choose" [disabled]="disabled()" (click)="picker.click()">
        <app-triangles [count]="16" [seed]="7" />
        <span class="label">Choose files</span>
      </button>
      <input
        #picker
        type="file"
        multiple
        hidden
        [disabled]="disabled()"
        (change)="onPicked(picker)"
        aria-label="Choose .osz files"
      />
    </div>
  `,
  styles: `
    .zone {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
      padding: 2.5rem 1.5rem;
      border: 2px dashed var(--border-strong);
      border-radius: var(--radius);
      background: var(--surface);
      text-align: center;
      transition: border-color 0.15s, background-color 0.15s;
    }
    .zone.over {
      border-color: var(--accent);
      background: var(--accent-bg);
    }
    .zone.disabled { opacity: 0.6; }
    .art {
      width: 6rem;
      aspect-ratio: 443 / 294;
      background: var(--text);
      -webkit-mask: url('/waveform.png') center / contain no-repeat;
      mask: url('/waveform.png') center / contain no-repeat;
      transition: background-color 0.2s;
    }
    .art.success { background: var(--success); }
    .art.error { background: var(--danger); }
    .art.busy { animation: pulse 1s ease-in-out infinite alternate; }
    @keyframes pulse { to { opacity: 0.35; } }
    @media (prefers-reduced-motion: reduce) { .art.busy { animation: none; opacity: 0.6; } }
    p { margin: 0; }
    .status { max-width: 32rem; font-size: 0.875rem; font-weight: 600; color: var(--text-muted); overflow-wrap: anywhere; }
    .status:empty { display: none; }
    .status.success { color: var(--success); }
    .status.error { color: var(--danger); }
    .status + .lead { margin-top: 0.5rem; }
    .lead { font-size: 1.125rem; }
    .or { color: var(--text-muted); font-size: 0.875rem; }
    .choose {
      position: relative;
      overflow: hidden;
      isolation: isolate;
      min-width: 12rem;
      min-height: 3rem;
      padding: 0.5rem 1.75rem;
      font-size: 1.0625rem;
      /* Deeper pink than the accent so the white label keeps enough contrast. */
      --triangles-color: #c4246b;
      border-color: #c4246b;
      background: #c4246b;
    }
    .choose:hover:not(:disabled) {
      border-color: #fff;
      background: #c4246b;
    }
    .choose .label {
      position: relative;
      color: #fff;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileDropZoneComponent {
  readonly disabled = input(false);
  readonly status = input<DropZoneStatus>('idle');
  /** One short line about the last import (or the one in progress), shown under the waveform. */
  readonly message = input<string | null>(null);
  readonly filesSelected = output<File[]>();

  protected readonly dragOver = signal(false);
  /** dragenter/dragleave also fire for child elements; count them so the highlight doesn't flicker. */
  private dragDepth = 0;

  protected onDragEnter(event: DragEvent): void {
    if (!hasFiles(event)) {
      return;
    }
    event.preventDefault();
    this.dragDepth++;
    this.dragOver.set(true);
  }

  protected onDragOver(event: DragEvent): void {
    if (!hasFiles(event)) {
      return;
    }
    // Required for the drop event to fire.
    event.preventDefault();
    if (event.dataTransfer) {
      event.dataTransfer.dropEffect = this.disabled() ? 'none' : 'copy';
    }
  }

  protected onDragLeave(): void {
    this.dragDepth = Math.max(0, this.dragDepth - 1);
    if (this.dragDepth === 0) {
      this.dragOver.set(false);
    }
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragDepth = 0;
    this.dragOver.set(false);
    const files = Array.from(event.dataTransfer?.files ?? []);
    if (!this.disabled() && files.length > 0) {
      this.filesSelected.emit(files);
    }
  }

  protected onPicked(input: HTMLInputElement): void {
    const files = Array.from(input.files ?? []);
    // Reset so picking the same file again still fires `change`.
    input.value = '';
    if (files.length > 0) {
      this.filesSelected.emit(files);
    }
  }
}

function hasFiles(event: DragEvent): boolean {
  return event.dataTransfer?.types.includes('Files') ?? false;
}
