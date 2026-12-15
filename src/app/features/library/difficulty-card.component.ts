import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatClock } from '../../core/time-format';
import { LibraryDifficulty } from '../../data/library-entry';

/** One osu!standard difficulty, linking to the editor. */
@Component({
  selector: 'app-difficulty-card',
  imports: [RouterLink],
  template: `
    <a class="card" [routerLink]="['/map', difficulty().difficultyId]" [attr.aria-label]="label()">
      <span class="version">{{ difficulty().version }}</span>
      <span class="facts">
        <span>{{ difficulty().objectCount }} objects</span>
        <span class="length">({{ length() }})</span>
      </span>
      @if (!difficulty().audioFile) {
        <span class="warning">Song file missing: can't export</span>
      }
      <span class="open" aria-hidden="true">Open</span>
    </a>
  `,
  styles: `
    .card {
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
      height: 100%;
      box-sizing: border-box;
      padding: 0.75rem 1rem;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface-2);
      color: inherit;
      text-decoration: none;
      transition: border-color 0.15s, transform 0.15s;
    }
    .card:hover { border-color: var(--accent); }
    .version { font-weight: 600; overflow-wrap: anywhere; }
    .facts { display: flex; gap: 0.4rem; color: var(--text-muted); font-size: 0.875rem; }
    .length { color: var(--gold); font-weight: 700; }
    .warning { color: var(--warning); font-size: 0.8125rem; }
    .open { margin-top: auto; padding-top: 0.25rem; color: var(--accent); font-size: 0.875rem; font-weight: 600; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DifficultyCardComponent {
  readonly difficulty = input.required<LibraryDifficulty>();

  protected readonly length = computed(() => formatClock(this.difficulty().lengthMs));
  protected readonly label = computed(() => {
    const d = this.difficulty();
    return `Open ${d.version} in the editor (${d.objectCount} objects, ${this.length()})`;
  });
}
