import { ChangeDetectionStrategy, Component, computed, input, model, signal } from '@angular/core';
import { formatClock } from '../../core/time-format';
import { LibraryDifficulty, LibraryMap } from '../../data/library-entry';
import { ringLayout } from './ring-layout';

/**
 * A set's difficulties as small circles around a centre circle (first at 12 o'clock, clockwise).
 * The centre shows the song, the artist and the selected (or hovered) difficulty.
 * The circles are native radio buttons, so arrow keys move the selection.
 */
@Component({
  selector: 'app-difficulty-ring',
  template: `
    <div
      class="ring"
      [attr.role]="slots().length ? 'radiogroup' : null"
      [attr.aria-label]="slots().length ? 'Difficulties of ' + map().title : null"
    >
      <div class="center" [class.chosen]="shown()" [style.--hue]="shownHue()">
        <h2 class="title">{{ map().title }}</h2>
        <p class="artist">{{ map().artist }}</p>
        @if (shown(); as d) {
          <p class="version">{{ d.version }}</p>
        } @else {
          <p class="hint">Pick a difficulty</p>
        }
      </div>

      @for (slot of slots(); track slot.difficulty.difficultyId) {
        <input
          type="radio"
          class="radio"
          [id]="'diff-' + slot.difficulty.difficultyId"
          [name]="'set-' + map().id"
          [checked]="selectedId() === slot.difficulty.difficultyId"
          (change)="selectedId.set(slot.difficulty.difficultyId)"
        />
        <label
          class="dot"
          [for]="'diff-' + slot.difficulty.difficultyId"
          [title]="slot.difficulty.version"
          [style.left.%]="slot.x"
          [style.top.%]="slot.y"
          [style.width.%]="slot.size"
          [style.--hue]="slot.hue"
          (pointerenter)="hoveredId.set(slot.difficulty.difficultyId)"
          (pointerleave)="hoveredId.set(null)"
        >
          <span class="pip" aria-hidden="true"></span>
          <span class="sr-only">
            {{ slot.difficulty.version }}, {{ slot.difficulty.objectCount }} objects,
            {{ clock(slot.difficulty.lengthMs) }}
          </span>
        </label>
      }
    </div>
  `,
  styles: `
    :host { display: block; width: min(21rem, 100%); }
    .ring {
      position: relative;
      aspect-ratio: 1;
      container-type: inline-size;
    }
    .center {
      position: absolute;
      inset: 25%;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 0.15rem;
      padding: 6%;
      border: 0.25rem solid var(--border-strong);
      border-radius: 50%;
      background: var(--bg);
      text-align: center;
      transition: border-color 0.2s;
    }
    /* A lone difficulty has no ring around it, so the centre fills the box. */
    .ring:not([role]) .center { inset: 14%; }
    .center.chosen {
      border-color: hsl(var(--hue) 90% 60%);
    }
    .center p, .center h2 { margin: 0; max-width: 100%; flex-shrink: 0; overflow-wrap: anywhere; }
    .title {
      font-size: clamp(0.8rem, 5.2cqi, 1.15rem);
      line-height: 1.15;
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
    }
    .artist {
      font-size: clamp(0.7rem, 4cqi, 0.9rem);
      font-weight: 700;
      color: var(--text-muted);
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .version {
      margin-top: 0.25rem !important;
      font-size: clamp(0.7rem, 4cqi, 0.9rem);
      font-weight: 700;
      color: hsl(var(--hue) 90% 68%);
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      overflow: hidden;
    }
    .hint { font-size: clamp(0.65rem, 3.4cqi, 0.8rem); color: var(--text-muted); }
    .hint { margin-top: 0.25rem !important; }

    .radio { position: absolute; opacity: 0; pointer-events: none; }
    .dot {
      position: absolute;
      aspect-ratio: 1;
      translate: -50% -50%;
      display: grid;
      place-items: center;
      border: 0.2rem solid hsl(var(--hue) 90% 60%);
      border-radius: 50%;
      background: var(--bg);
      color: hsl(var(--hue) 90% 60%);
      font-weight: 800;
      cursor: pointer;
      transition: scale 0.15s, background 0.15s;
    }
    /* Solid inner dot, like the osu!standard mode icon. Takes the text colour. */
    .pip { width: 42%; aspect-ratio: 1; border-radius: 50%; background: currentColor; }
    .dot:hover { scale: 1.12; }
    .radio:checked + .dot {
      scale: 1.1;
      background: hsl(var(--hue) 90% 60%);
      color: #120f18;
    }
    .radio:focus-visible + .dot { outline: 3px solid var(--focus); outline-offset: 3px; }
    .sr-only {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
      white-space: nowrap;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DifficultyRingComponent {
  readonly map = input.required<LibraryMap>();
  /** The chosen difficulty. With a single difficulty the parent should preselect it. */
  readonly selectedId = model<string | null>(null);

  protected readonly hoveredId = signal<string | null>(null);

  protected readonly slots = computed(() => {
    const difficulties = this.map().difficulties;
    return ringLayout(difficulties.length).map((slot, i) => ({ ...slot, difficulty: difficulties[i] }));
  });

  /** Hovering previews a difficulty in the centre; otherwise the selected one is shown. */
  protected readonly shown = computed<LibraryDifficulty | null>(() => {
    const difficulties = this.map().difficulties;
    const id = this.hoveredId() ?? this.selectedId();
    return difficulties.find((d) => d.difficultyId === id) ?? (difficulties.length === 1 ? difficulties[0] : null);
  });

  protected readonly shownHue = computed(() => {
    const d = this.shown();
    const slot = d && this.slots().find((s) => s.difficulty.difficultyId === d.difficultyId);
    return slot ? slot.hue : 200;
  });

  protected clock(ms: number): string {
    return formatClock(ms);
  }
}
