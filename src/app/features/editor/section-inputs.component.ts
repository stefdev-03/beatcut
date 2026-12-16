import { ChangeDetectionStrategy, Component, computed, effect, input, model, signal, untracked } from '@angular/core';
import { Section } from '../../core/cut/expand-section';
import { formatTime, parseTime } from '../../core/time-format';

type Field = 'start' | 'end' | 'leadIn';

/** Keyboard steps for the time fields: Arrow Up/Down, with Shift for bigger steps. */
const STEP_MS = 100;
const BIG_STEP_MS = 1000;

/**
 * Start / end of the section as "mm:ss.mmm" text, plus the lead-in. Values are applied when the
 * field is committed (Enter or leaving the field), so half-typed times never move the timeline.
 * Arrow Up/Down nudge a time by 100 ms (Shift: 1 s).
 */
@Component({
  selector: 'app-section-inputs',
  template: `
    <div class="fields">
      <div class="field">
        <label for="section-start">Start</label>
        <input
          #start
          id="section-start"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          spellcheck="false"
          [value]="startText()"
          [attr.aria-invalid]="!!errors().start"
          [attr.aria-describedby]="errors().start ? 'section-start-error' : 'section-format'"
          (change)="commitTime('start', start)"
          (keydown)="nudge('start', start, $event)"
        />
        @if (errors().start; as error) {
          <p class="error" id="section-start-error">{{ error }}</p>
        }
      </div>

      <div class="field">
        <label for="section-end">End</label>
        <input
          #end
          id="section-end"
          type="text"
          inputmode="decimal"
          autocomplete="off"
          spellcheck="false"
          [value]="endText()"
          [attr.aria-invalid]="!!errors().end"
          [attr.aria-describedby]="errors().end ? 'section-end-error' : 'section-format'"
          (change)="commitTime('end', end)"
          (keydown)="nudge('end', end, $event)"
        />
        @if (errors().end; as error) {
          <p class="error" id="section-end-error">{{ error }}</p>
        }
      </div>

      <div class="field">
        <label for="lead-in">Lead-in (ms)</label>
        <input
          #lead
          id="lead-in"
          type="number"
          min="0"
          [max]="maxLeadInMs()"
          step="100"
          [value]="leadInMs()"
          [attr.aria-invalid]="!!errors().leadIn"
          aria-describedby="lead-in-help"
          (change)="commitLeadIn(lead)"
        />
        @if (errors().leadIn; as error) {
          <p class="error">{{ error }}</p>
        }
      </div>

      <!-- Beside the boxes on wide screens, below them when there's no room. -->
      <div class="notes">
        <p class="help" id="section-format">
          Times as <code><strong>mm:ss.mmm</strong></code>.<br />
          <strong>Arrow Up/Down</strong> nudges by 0.1 s, with <strong>Shift</strong> by 1 s.
        </p>
        <p class="help" id="lead-in-help"><strong>Lead-in</strong> is the music played before the first note of the section.</p>
        <p class="help"><strong>Left/Right</strong> on the graph moves the section by 1&nbsp;s, with <strong>Shift</strong> by 5&nbsp;s.</p>
      </div>
    </div>

    @if (expandedNote(); as note) {
      <p class="expanded" role="status">{{ note }}</p>
    }
  `,
  styles: `
    .fields {
      display: flex;
      flex-wrap: wrap;
      gap: 0.75rem 1rem;
    }
    /* Fixed, compact width: fits "mm:ss.mmm" and the lead-in number with room to spare. */
    .field { display: flex; flex-direction: column; gap: 0.25rem; width: 8.5rem; }
    label { font-weight: 700; font-size: 0.875rem; }
    input { width: 100%; font-variant-numeric: tabular-nums lining-nums; }
    .error { margin: 0; color: var(--danger); font-size: 0.8125rem; }
    .notes {
      flex: 1 1 16rem;
      align-self: flex-end;
      display: flex;
      flex-direction: column;
    }
    .help { margin: 0; font-size: 0.8125rem; line-height: 1.45; }
    .expanded { margin: 0.75rem 0 0; color: var(--gold); font-size: 0.875rem; font-weight: 600; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionInputsComponent {
  readonly section = model.required<Section>();
  readonly leadInMs = model.required<number>();
  readonly durationMs = input.required<number>();
  readonly minSectionMs = input(250);
  readonly maxLeadInMs = input(10_000);
  /** The section after expansion (shown when it differs from the selected one). */
  readonly expandedSection = input<Section | null>(null);
  /** True while the section is being dragged on the timeline; the widened note waits until it stops. */
  readonly dragging = input(false);

  protected readonly errors = signal<Partial<Record<Field, string>>>({});
  protected readonly startText = computed(() => formatTime(this.section().startMs));
  protected readonly endText = computed(() => formatTime(this.section().endMs));

  protected readonly expandedNote = computed(() => {
    const expanded = this.expandedSection();
    const { startMs, endMs } = this.section();
    if (this.dragging() || !expanded || (expanded.startMs === startMs && expanded.endMs === endMs)) {
      return null;
    }
    return `Widened to ${formatTime(expanded.startMs)} – ${formatTime(expanded.endMs)} so no slider or spinner is cut in half.`;
  });

  constructor() {
    // When the timeline moves the section, the fields show the new times: old errors no longer apply.
    effect(() => {
      this.section();
      untracked(() => {
        this.setError('start', null);
        this.setError('end', null);
      });
    });
  }

  protected commitTime(field: 'start' | 'end', element: HTMLInputElement): void {
    const ms = parseTime(element.value);
    if (ms === null) {
      this.setError(field, 'Enter a time like 01:05.250.');
      return;
    }
    if (this.apply(field, ms)) {
      // Show the normalised form even when the value didn't change ("1:5" → "01:05.000").
      element.value = formatTime(ms);
    }
  }

  protected nudge(field: 'start' | 'end', element: HTMLInputElement, event: KeyboardEvent): void {
    if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') {
      return;
    }
    event.preventDefault();
    const current = parseTime(element.value) ?? this.section()[field === 'start' ? 'startMs' : 'endMs'];
    const step = (event.shiftKey ? BIG_STEP_MS : STEP_MS) * (event.key === 'ArrowUp' ? 1 : -1);
    const ms = Math.max(0, current + step);
    if (this.apply(field, ms)) {
      element.value = formatTime(ms);
    }
  }

  protected commitLeadIn(element: HTMLInputElement): void {
    const value = Number(element.value);
    if (element.value.trim() === '' || !Number.isFinite(value) || value < 0 || value > this.maxLeadInMs()) {
      this.setError('leadIn', `Enter a lead-in from 0 to ${this.maxLeadInMs()} ms.`);
      return;
    }
    this.setError('leadIn', null);
    this.leadInMs.set(Math.round(value));
  }

  /** Validates and applies a new start or end. Returns false (and shows why) if invalid. */
  private apply(field: 'start' | 'end', ms: number): boolean {
    const { startMs, endMs } = this.section();
    const min = this.minSectionMs();
    const duration = this.durationMs();
    if (field === 'start') {
      if (ms > endMs - min) {
        this.setError('start', `Start must be at least ${min} ms before the end (${formatTime(endMs)}).`);
        return false;
      }
      this.setError('start', null);
      this.section.set({ startMs: ms, endMs });
    } else {
      if (ms > duration) {
        this.setError('end', `End must be inside the map (up to ${formatTime(duration)}).`);
        return false;
      }
      if (ms < startMs + min) {
        this.setError('end', `End must be at least ${min} ms after the start (${formatTime(startMs)}).`);
        return false;
      }
      this.setError('end', null);
      this.section.set({ startMs, endMs: ms });
    }
    return true;
  }

  private setError(field: Field, message: string | null): void {
    this.errors.update((errors) => {
      const next = { ...errors };
      if (message) {
        next[field] = message;
      } else {
        delete next[field];
      }
      return next;
    });
  }
}
