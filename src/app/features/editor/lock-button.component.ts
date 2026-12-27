import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

/**
 * Pill toggle in a panel's heading: a padlock (with "All N" when there are multiple sections) while
 * the panel's values are shared by every section, or the number of the section being edited while
 * each section has its own.
 */
@Component({
  selector: 'app-lock-button',
  template: `
    <button
      type="button"
      class="tool"
      [class.active]="showNumber() || locked()"
      [attr.aria-label]="'Same ' + subject() + ' for every section'"
      [attr.aria-pressed]="locked()"
      [title]="title()"
      (click)="locked.set(!locked())"
    >
      @if (locked()) {
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
          <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
        </svg>
        @if (sectionCount() > 1) {
          <span class="lock-count" aria-hidden="true">All {{ sectionCount() }}</span>
        }
      } @else if (showNumber()) {
        <span aria-hidden="true">{{ sectionNumber() }}</span>
      } @else {
        <svg viewBox="0 0 16 16" aria-hidden="true">
          <rect x="3.5" y="7" width="9" height="6.5" rx="1" />
          <path d="M5.5 7V5a2.5 2.5 0 0 1 4.7-1.2" />
        </svg>
      }
    </button>
  `,
  styles: `
    :host { display: inline-flex; flex: none; }
    .lock-count { font-size: 0.75rem; font-weight: 700; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LockButtonComponent {
  /** What is locked; used in the label and tooltip. */
  readonly subject = input.required<'timestamps' | 'settings' | 'speed'>();
  /** Number (from 1) of the section being edited. */
  readonly sectionNumber = input.required<number>();
  /** Total number of practice sections. */
  readonly sectionCount = input(1);
  /** When false, shows an unlocked padlock icon instead of the section number while unlocked. */
  readonly showNumber = input(true);
  readonly locked = model.required<boolean>();

  protected readonly title = computed(() => {
    const subject = this.subject();
    if (this.locked()) return `Unlock: let each section have its own ${subject}`;
    const determiner = subject === 'speed' ? 'this' : 'these';
    return `Lock: use ${determiner} ${subject} for every section`;
  });
}
