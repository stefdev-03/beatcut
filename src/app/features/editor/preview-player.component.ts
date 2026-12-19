import { ChangeDetectionStrategy, Component, computed, effect, inject, input, untracked } from '@angular/core';
import { decodeAudio } from '../../core/audio/decode-audio';
import { PreviewClip, slicePreview } from '../../core/audio/preview-clip';
import { PcmAudio } from '../../core/audio/slice-pcm';
import { formatClock } from '../../core/time-format';
import { stretchAudio } from '../../workers/stretch.client';
import { PreviewPlayer } from './preview-player';

/** How far the arrow keys move the position slider. */
const KEY_STEP_MS = 1000;

/** One-row music player for the section being edited: play/pause, position, lead-in, volume. */
@Component({
  selector: 'app-preview-player',
  providers: [PreviewPlayer],
  template: `
    <div class="player">
      <div class="transport">
        <button
          type="button"
          class="play"
          [disabled]="!clip()"
          [attr.aria-label]="active() ? 'Pause' : 'Play'"
          [title]="active() ? 'Pause' : 'Play'"
          [attr.aria-busy]="player.status() === 'loading'"
          (click)="toggle()"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            @if (player.status() === 'loading') {
              <circle class="spinner" cx="8" cy="8" r="5.5" />
            } @else if (active()) {
              <path d="M4 3h3v10H4zM9 3h3v10H9z" />
            } @else {
              <path d="M5 2.5v11l8.5-5.5z" />
            }
          </svg>
        </button>
        <span class="time">{{ clock(elapsedMs()) }}</span>
        <input
          #position
          type="range"
          class="position"
          [class.lead-in]="player.inLeadIn()"
          [min]="player.startMs()"
          [max]="clip()?.durationMs ?? 0"
          step="1"
          [value]="player.positionMs()"
          [disabled]="!clip()"
          aria-label="Preview position"
          [attr.aria-valuetext]="clock(elapsedMs()) + ' of ' + clock(totalMs()) + (player.inLeadIn() ? ', lead-in' : '')"
          (input)="player.scrub(position.valueAsNumber)"
          (change)="player.endScrub()"
          (pointerup)="player.endScrub()"
          (pointercancel)="player.endScrub()"
          (keydown)="onKey($event)"
        />
        <span class="time">{{ clock(totalMs()) }}</span>
      </div>
      <div class="options">
        <label class="check">
          <input
            #leadIn
            type="checkbox"
            [checked]="player.includeLeadIn()"
            (change)="player.setIncludeLeadIn(leadIn.checked)"
          />
          Include lead-in
        </label>
        <div class="volume">
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path class="solid" d="M2 6h2.5L8 3v10l-3.5-3H2z" />
            <path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.5 3.5a6.4 6.4 0 0 1 0 9" />
          </svg>
          <input
            #volume
            type="range"
            min="0"
            max="100"
            step="1"
            [value]="volumePercent()"
            aria-label="Preview volume"
            [attr.aria-valuetext]="volumePercent() + '%'"
            (input)="player.setVolume(volume.valueAsNumber / 100)"
          />
          <span class="percent">{{ volumePercent() }}%</span>
        </div>
      </div>
    </div>
    <p class="error" aria-live="polite">{{ player.status() === 'error' ? player.errorMessage() : '' }}</p>
  `,
  styles: `
    :host { display: block; color: #fff; }
    .player { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.5rem; }
    .transport { flex: 1 1 18rem; min-width: 0; display: flex; align-items: center; gap: 0.75rem; }
    .options { flex: 0 1 auto; display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1rem; }
    .play { flex: none; width: 2.5rem; min-height: 2.5rem; padding: 0; border-radius: 50%; }
    svg { width: 1.125rem; height: 1.125rem; flex: none; fill: #fff; }
    .spinner {
      fill: none;
      stroke: #fff;
      stroke-width: 2;
      stroke-dasharray: 22 13;
      transform-origin: center;
      animation: spin 0.9s linear infinite;
    }
    @keyframes spin { to { transform: rotate(1turn); } }
    .time, .percent { flex: none; font-size: 0.875rem; font-weight: 600; font-variant-numeric: tabular-nums lining-nums; }
    input[type='range'] { margin: 0; min-width: 0; accent-color: #fff; }
    .position { flex: 1; }
    /* Yellow while the lead-in plays, white during the section itself. */
    .position.lead-in { accent-color: var(--gold); }
    .check { display: flex; align-items: center; gap: 0.5rem; font-size: 0.875rem; font-weight: 600; cursor: pointer; }
    .check input { width: 1.125rem; height: 1.125rem; margin: 0; accent-color: var(--focus); }
    .volume { display: flex; align-items: center; gap: 0.5rem; }
    .volume svg path { fill: none; stroke: #fff; stroke-width: 1.5; stroke-linecap: round; }
    .volume svg .solid { fill: #fff; stroke: none; }
    .volume input { width: 6rem; }
    .percent { width: 2.75rem; }
    .error { margin: 0.5rem 0 0; color: var(--danger); font-size: 0.875rem; font-weight: 600; }
    .error:empty { margin: 0; }
    /* On phones the volume slider takes the room left beside the tick box. */
    @media (max-width: 40rem) {
      .options { flex: 1 1 100%; flex-wrap: nowrap; }
      .check { flex: none; }
      .volume { flex: 1; min-width: 0; }
      .volume input { flex: 1; width: 0; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreviewPlayerComponent {
  /** What to play; null while the section can't be cut. Compared by value by the parent. */
  readonly clip = input.required<PreviewClip | null>();
  /** The song file's bytes, or null when the set has none. */
  readonly songBytes = input.required<Uint8Array | null>();

  protected readonly player = inject(PreviewPlayer);
  protected readonly clock = formatClock;
  protected readonly active = computed(() => ['playing', 'loading'].includes(this.player.status()));
  protected readonly elapsedMs = computed(() => this.player.positionMs() - this.player.startMs());
  protected readonly totalMs = computed(() => (this.clip()?.durationMs ?? 0) - this.player.startMs());
  protected readonly volumePercent = computed(() => Math.round(this.player.volume() * 100));

  constructor() {
    effect(() => {
      const clip = this.clip();
      untracked(() => this.player.setClip(clip));
    });
  }

  protected toggle(): void {
    if (this.active()) {
      this.player.pause();
    } else {
      void this.player.play((clip) => this.loadClip(clip));
    }
  }

  protected onKey(event: KeyboardEvent): void {
    const direction = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[event.key];
    if (!direction) return;
    event.preventDefault();
    this.player.scrub(this.player.positionMs() + direction * KEY_STEP_MS);
    this.player.endScrub();
  }

  /** Decodes the song and keeps only the clip, at the section's speed, like the export. */
  private async loadClip(clip: PreviewClip): Promise<PcmAudio> {
    const bytes = this.songBytes();
    if (!bytes) throw new Error('The song file is missing from this set.');
    const slice = slicePreview(await decodeAudio(bytes), clip);
    return stretchAudio(slice, clip.rate);
  }
}
