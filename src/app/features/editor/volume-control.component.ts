import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';

/** An icon that shows a vertical volume slider and its percentage on hover, focus or tap. */
@Component({
  selector: 'app-volume-control',
  template: `
    <button type="button" class="icon-button" [attr.aria-label]="label() + ', ' + percent() + '%'">
      <svg viewBox="0 0 16 16" aria-hidden="true">
        @if (kind() === 'music') {
          <path d="M6 12V3.5l7-1.5v8.5" />
          <circle class="solid" cx="4.25" cy="12" r="1.75" />
          <circle class="solid" cx="11.25" cy="10.5" r="1.75" />
        } @else {
          <circle cx="8" cy="8" r="6" />
          <circle class="solid" cx="8" cy="8" r="2.5" />
        }
        @if (percent() === 0) {
          <path class="muted" d="M2 14 14 2" />
        }
      </svg>
    </button>
    <div class="popover">
      <div class="box">
        <span class="percent">{{ percent() }}%</span>
        <input
          #slider
          type="range"
          min="0"
          max="100"
          step="1"
          [value]="percent()"
          [attr.aria-label]="label()"
          [attr.aria-valuetext]="percent() + '%'"
          (input)="volumeChange.emit(slider.valueAsNumber / 100)"
        />
      </div>
    </div>
  `,
  styles: `
    :host { position: relative; display: block; flex: none; }
    svg { fill: none; stroke: #fff; stroke-width: 1.5; stroke-linecap: round; stroke-linejoin: round; }
    .solid { fill: #fff; stroke: none; }
    .muted { stroke: var(--danger); stroke-width: 2; }
    /* The padding bridges the gap to the icon, so the pointer can cross it. */
    .popover {
      position: absolute;
      bottom: 100%;
      left: 50%;
      z-index: 2;
      padding-bottom: 0.375rem;
      transform: translateX(-50%);
      visibility: hidden;
      opacity: 0;
      transition: opacity 0.12s, visibility 0.12s;
    }
    :host(:hover) .popover, :host(:focus-within) .popover { visibility: visible; opacity: 1; }
    .box {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.5rem;
      width: 3.25rem;
      padding: 0.625rem 0 0.75rem;
      border: 1px solid var(--border);
      border-radius: var(--radius-button);
      background: var(--surface-2);
    }
    .percent { font-size: 0.875rem; font-weight: 600; font-variant-numeric: tabular-nums lining-nums; }
    /* Vertical, loudest at the top. */
    input { writing-mode: vertical-lr; direction: rtl; width: 1.25rem; height: 7rem; margin: 0; accent-color: #fff; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VolumeControlComponent {
  readonly kind = input.required<'music' | 'hitsounds'>();
  readonly label = input.required<string>();
  /** 0-1. */
  readonly volume = input.required<number>();
  readonly volumeChange = output<number>();

  protected readonly percent = computed(() => Math.round(this.volume() * 100));
}
