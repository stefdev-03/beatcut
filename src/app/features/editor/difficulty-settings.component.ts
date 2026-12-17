import { ChangeDetectionStrategy, Component, computed, input, model, output } from '@angular/core';
import {
  clampSetting,
  DifficultySettings,
  SETTING_MAX,
  SETTING_MIN,
} from '../../core/difficulty/apply-settings';

interface SettingRow {
  key: keyof DifficultySettings;
  short: string;
  name: string;
}

const ROWS: readonly SettingRow[] = [
  { key: 'approachRate', short: 'AR', name: 'Approach rate' },
  { key: 'circleSize', short: 'CS', name: 'Circle size' },
  { key: 'overallDifficulty', short: 'OD', name: 'Overall difficulty' },
  { key: 'drainRate', short: 'HP', name: 'HP drain' },
];

/** AR / CS / OD / HP, each as a slider plus a number field (0–10, step 0.1). */
@Component({
  selector: 'app-difficulty-settings',
  template: `
    <div class="rows">
      @for (row of rows; track row.key) {
        <div
          class="row"
          [class.changed]="settings()[row.key] !== original()[row.key]"
          [class.easier]="settings()[row.key] < original()[row.key]"
          [style.--drift.%]="drift(row.key)"
        >
          <label [for]="'setting-' + row.key" class="name">
            <strong>{{ row.short }}</strong>
            <span>{{ row.name }}</span>
          </label>
          <input
            #range
            type="range"
            [min]="min"
            [max]="max"
            step="0.1"
            [value]="settings()[row.key]"
            [attr.aria-label]="row.name + ' (' + row.short + ')'"
            (input)="set(row.key, range.valueAsNumber)"
          />
          <input
            #number
            type="number"
            class="number"
            [id]="'setting-' + row.key"
            [min]="min"
            [max]="max"
            step="0.1"
            [value]="settings()[row.key]"
            (change)="commitNumber(row.key, number)"
          />
          <span class="original" [attr.aria-hidden]="settings()[row.key] === original()[row.key]">
            @if (settings()[row.key] !== original()[row.key]) {
              was <strong>{{ original()[row.key] }}</strong>
            }
          </span>
        </div>
      }
    </div>
    <button type="button" [disabled]="!changed()" (click)="resetToOriginal()">Reset to original</button>
  `,
  styles: `
    .rows { display: flex; flex-direction: column; gap: 0.5rem; margin-bottom: 0.75rem; }
    .row {
      display: grid;
      grid-template-columns: 10.5rem 1fr 4.75rem 4rem;
      align-items: center;
      gap: 0.75rem;
    }
    .name { display: flex; gap: 0.5rem; align-items: baseline; }
    .name strong { width: 1.75rem; }
    .name span { font-size: 0.875rem; }
    .changed .name strong, .changed .number { color: var(--gold); }
    /*
     * Blue at the original value. Harder (higher) turns red and easier (lower) turns green,
     * more so the further it moves (see drift()).
     */
    input[type='range'] {
      width: 100%;
      accent-color: color-mix(in oklch, var(--drift-color) var(--drift, 0%), #4ba2ff);
    }
    .row { --drift-color: #ff3b3b; }
    .row.easier { --drift-color: #2fd16b; }
    .number { width: 100%; font-variant-numeric: tabular-nums lining-nums; }
    .original { font-size: 0.8125rem; white-space: nowrap; }
    @media (max-width: 40rem) {
      .row { grid-template-columns: 1fr 4.75rem; }
      .name { grid-column: 1 / -1; }
      .original { grid-column: 1 / -1; }
      .original:empty { display: none; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DifficultySettingsComponent {
  readonly settings = model.required<DifficultySettings>();
  /** The difficulty's own values, for "was …" and reset. */
  readonly original = input.required<DifficultySettings>();
  /**
   * Emitted by "Reset to original", after `settings` is set to `original`. Lets the parent reset
   * the values behind the shown ones (e.g. the 1x settings when a speed change converts them).
   */
  readonly reset = output<void>();

  protected readonly rows = ROWS;
  protected readonly min = SETTING_MIN;
  protected readonly max = SETTING_MAX;
  protected readonly changed = computed(() => {
    const current = this.settings();
    const original = this.original();
    return ROWS.some(({ key }) => current[key] !== original[key]);
  });

  /**
   * 0–100: how far the setting has moved from its original value, as a share of the room
   * there was in that direction. At the end of the slider it is always 100 (fully red at the
   * max, fully green at the min), whatever the original value was.
   */
  protected drift(key: keyof DifficultySettings): number {
    const current = this.settings()[key];
    const original = this.original()[key];
    const room = current > original ? SETTING_MAX - original : original - SETTING_MIN;
    if (room <= 0) return 0;
    return Math.min(Math.abs(current - original) / room, 1) * 100;
  }

  protected set(key: keyof DifficultySettings, value: number): void {
    const clean = clampSetting(value);
    if (clean !== null && clean !== this.settings()[key]) {
      this.settings.update((settings) => ({ ...settings, [key]: clean }));
    }
  }

  protected commitNumber(key: keyof DifficultySettings, element: HTMLInputElement): void {
    const clean = clampSetting(element.valueAsNumber);
    if (clean === null) {
      // Not a number: show the current value again.
      element.value = String(this.settings()[key]);
      return;
    }
    // Show the clamped/rounded value even when it equals the current one (e.g. 12 → 10).
    element.value = String(clean);
    this.set(key, clean);
  }

  protected resetToOriginal(): void {
    this.settings.set({ ...this.original() });
    this.reset.emit();
  }
}
