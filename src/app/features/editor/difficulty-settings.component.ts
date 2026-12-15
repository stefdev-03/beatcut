import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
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
        <div class="row" [class.changed]="settings()[row.key] !== original()[row.key]">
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
              was {{ original()[row.key] }}
            }
          </span>
        </div>
      }
    </div>
    <button type="button" [disabled]="!changed()" (click)="reset()">Reset to original</button>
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
    .name span { color: var(--text-muted); font-size: 0.875rem; }
    .changed .name strong, .changed .number { color: var(--gold); }
    input[type='range'] { width: 100%; accent-color: var(--accent); }
    .number { width: 100%; font-variant-numeric: tabular-nums lining-nums; }
    .original { color: var(--text-muted); font-size: 0.8125rem; white-space: nowrap; }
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

  protected readonly rows = ROWS;
  protected readonly min = SETTING_MIN;
  protected readonly max = SETTING_MAX;
  protected readonly changed = computed(() => {
    const current = this.settings();
    const original = this.original();
    return ROWS.some(({ key }) => current[key] !== original[key]);
  });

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

  protected reset(): void {
    this.settings.set({ ...this.original() });
  }
}
