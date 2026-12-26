import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';

/**
 * Round toggle in a panel's heading: a padlock while the panel's values are shared by every
 * section, or the number of the section being edited while each section has its own.
 */
@Component({
  selector: 'app-lock-button',
  template: `
    <button
      type="button"
      class="tool active"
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
      } @else {
        <span aria-hidden="true">{{ sectionNumber() }}</span>
      }
    </button>
  `,
  styles: `:host { display: inline-flex; flex: none; }`,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LockButtonComponent {
  /** What is locked; used in the label and tooltip. */
  readonly subject = input.required<'settings' | 'speed'>();
  /** Number (from 1) of the section being edited. */
  readonly sectionNumber = input.required<number>();
  readonly locked = model.required<boolean>();

  protected readonly title = computed(() => {
    const subject = this.subject();
    if (this.locked()) return `Unlock: let each section have its own ${subject}`;
    return `Lock: use ${subject === 'settings' ? 'these' : 'this'} ${subject} for every section`;
  });
}
