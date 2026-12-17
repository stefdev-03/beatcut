import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { clampRate, DEFAULT_RATE, formatRate, RATE_MAX, RATE_MIN } from '../../core/difficulty/rate';

/** One value before and after the speed change, e.g. BPM 180 > 270. */
export interface SpeedStat {
  label: string;
  from: string;
  to: string;
  /** The new value hit osu!'s limit of 10 (shown with "max"). */
  capped?: boolean;
}

/**
 * Playback rate of a practice difficulty: a slider from 0.1x to 2x with 1x in the middle, a
 * number field, and what the rate does to BPM, length, AR and OD.
 *
 * The slider runs from -1 to 1: the left half covers 0.1x-1x and the right half 1x-2x, so 1x
 * sits exactly in the middle although the two halves cover different ranges.
 */
@Component({
  selector: 'app-speed-settings',
  template: `
    <div class="row" [class.faster]="rate() > 1" [class.slower]="rate() < 1" [style.--drift.%]="drift()">
      <label for="speed-rate" class="name"><strong>Rate</strong></label>
      <div class="track">
        <input
          #range
          type="range"
          min="-1"
          max="1"
          step="0.01"
          list="speed-marks"
          [value]="position()"
          aria-label="Speed"
          [attr.aria-valuetext]="label()"
          (input)="setPosition(range.valueAsNumber)"
        />
        <datalist id="speed-marks">
          <option value="-1"></option>
          <option value="0"></option>
          <option value="1"></option>
        </datalist>
        <div class="marks" aria-hidden="true">
          <span>{{ minLabel }}</span>
          <span>1x</span>
          <span>{{ maxLabel }}</span>
        </div>
      </div>
      <div class="number-field">
        <input
          #number
          id="speed-rate"
          type="number"
          class="number"
          [min]="min"
          [max]="max"
          step="0.05"
          [value]="rate()"
          (change)="commitNumber(number)"
        />
        <span aria-hidden="true">x</span>
      </div>
    </div>

    <!-- Stats packed together on the left, with the reset button right after them. -->
    <div class="footer">
      <dl class="stats">
        @for (stat of stats(); track stat.label) {
          <div [class.changed]="stat.from !== stat.to" [attr.data-stat]="stat.label">
            <dt>{{ stat.label }}</dt>
            <dd>
              @if (stat.from === stat.to) {
                {{ stat.to }}
              } @else {
                {{ stat.from }}<span class="arrow" aria-label="to">&gt;</span><strong>{{ stat.to }}</strong>
                @if (stat.capped) {
                  <span class="cap">max</span>
                }
              }
            </dd>
          </div>
        }
      </dl>

      <button type="button" [disabled]="rate() === defaultRate" (click)="rate.set(defaultRate)">Reset to 1x</button>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1rem; }
    .row {
      display: grid;
      grid-template-columns: 10.5rem 1fr 6rem;
      align-items: start;
      gap: 0.75rem;
      --drift-color: #ff3b3b;
    }
    .row.slower { --drift-color: #2fd16b; }
    .name { padding-top: 0.6rem; }
    .track { display: flex; flex-direction: column; gap: 0.125rem; padding-top: 0.55rem; }
    /* Blue at 1x. Faster turns red and slower turns green, more so the further it moves. */
    input[type='range'] {
      width: 100%;
      margin: 0;
      accent-color: color-mix(in oklch, var(--drift-color) var(--drift, 0%), #4ba2ff);
    }
    .marks { display: flex; justify-content: space-between; font-size: 0.8125rem; font-weight: 600; }
    .number-field { display: flex; align-items: center; gap: 0.375rem; font-weight: 700; }
    .number { width: 100%; min-width: 0; font-variant-numeric: tabular-nums lining-nums; }
    .faster .number, .slower .number, .faster .name, .slower .name { color: var(--gold); }
    .footer { display: flex; flex-wrap: wrap; align-items: center; gap: 1rem 2.5rem; }
    .stats { display: flex; flex-wrap: wrap; gap: 0.75rem 1rem; margin: 0; }
    /*
     * Each stat is as wide as its longest usual "old > new" value (e.g. "12.0 s > 120.0 s"), so the
     * reset button stays put while the rate changes. Only an unusually long value pushes it.
     */
    .stats > div { min-width: 5rem; }
    .stats > [data-stat='BPM'] { min-width: 7.5rem; }
    .stats > [data-stat='Length'] { min-width: 10rem; }
    .stats > [data-stat='AR'],
    .stats > [data-stat='OD'] { min-width: 6.75rem; }
    dt { font-size: 0.8125rem; }
    dd { margin: 0.125rem 0 0; font-weight: 700; font-variant-numeric: tabular-nums lining-nums; white-space: nowrap; }
    .changed strong { color: var(--gold); }
    .arrow { padding: 0 0.375rem; }
    .cap {
      margin-left: 0.25rem;
      padding: 0 0.375rem;
      border: 1px solid var(--gold);
      border-radius: 999px;
      color: var(--gold);
      font-size: 0.75rem;
    }
    @media (max-width: 40rem) {
      .row { grid-template-columns: 1fr 6rem; }
      .name { grid-column: 1 / -1; padding-top: 0; }
      .track { padding-top: 0.25rem; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SpeedSettingsComponent {
  readonly rate = model.required<number>();
  /** Before and after values to show under the slider. */
  readonly stats = input.required<readonly SpeedStat[]>();

  protected readonly min = RATE_MIN;
  protected readonly max = RATE_MAX;
  protected readonly defaultRate = DEFAULT_RATE;
  protected readonly minLabel = formatRate(RATE_MIN);
  protected readonly maxLabel = formatRate(RATE_MAX);

  protected readonly position = computed(() => rateToPosition(this.rate()));
  protected readonly label = computed(() => formatRate(this.rate()));
  /** 0-100: how far the slider is from 1x towards its end. */
  protected readonly drift = computed(() => Math.abs(this.position()) * 100);

  protected setPosition(position: number): void {
    const rate = clampRate(positionToRate(position));
    if (rate !== null && rate !== this.rate()) {
      this.rate.set(rate);
    }
  }

  protected commitNumber(element: HTMLInputElement): void {
    const rate = clampRate(element.valueAsNumber);
    if (rate === null) {
      element.value = String(this.rate());
      return;
    }
    element.value = String(rate);
    this.rate.set(rate);
  }
}

/** Slider position (-1 to 1) of a rate: 0.1x at -1, 1x at 0, 2x at 1. */
export function rateToPosition(rate: number): number {
  return rate < DEFAULT_RATE
    ? (rate - DEFAULT_RATE) / (DEFAULT_RATE - RATE_MIN)
    : (rate - DEFAULT_RATE) / (RATE_MAX - DEFAULT_RATE);
}

/** Rate of a slider position (the inverse of rateToPosition). */
export function positionToRate(position: number): number {
  return position < 0
    ? DEFAULT_RATE + position * (DEFAULT_RATE - RATE_MIN)
    : DEFAULT_RATE + position * (RATE_MAX - DEFAULT_RATE);
}
