import { ChangeDetectionStrategy, Component, input, output, signal } from '@angular/core';
import { TrianglesComponent } from '../../shared/triangles.component';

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
      <svg class="art" viewBox="0 0 48 48" aria-hidden="true">
        <circle cx="24" cy="24" r="21" />
        <circle cx="24" cy="24" r="13" />
        <path d="M24 17v14M18 25l6 6 6-6" />
      </svg>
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
      <p class="hint">Beatmap sets downloaded from osu! (.osz). Nothing is uploaded: files stay on this device.</p>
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
      width: 3.5rem;
      height: 3.5rem;
      fill: none;
      stroke: var(--accent);
      stroke-width: 2.5;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    p { margin: 0; }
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
      text-shadow: 0 1px 2px rgb(0 0 0 / 0.25);
      color: #fff;
    }
    .hint { margin-top: 0.5rem; color: var(--text-muted); font-size: 0.875rem; max-width: 32rem; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class FileDropZoneComponent {
  readonly disabled = input(false);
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
