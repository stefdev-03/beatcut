import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  model,
  signal,
  viewChild,
} from '@angular/core';
import { LibraryMap } from '../../data/library-entry';

/** Rows visible in the open list before it scrolls. */
const VISIBLE_ROWS = 4;

/**
 * Drop-down list of a set's difficulties (a select-only combobox). The open list shows up to
 * four difficulties and scrolls for the rest. Keyboard: arrows, Home/End, Enter/Space, Escape.
 */
@Component({
  selector: 'app-difficulty-select',
  host: { '(focusout)': 'onFocusOut($event)' },
  template: `
    <span class="label" [id]="baseId() + '-label'">Difficulty</span>
    <div class="field">
      <button
        #trigger
        type="button"
        class="trigger"
        role="combobox"
        aria-haspopup="listbox"
        [attr.aria-expanded]="open()"
        [attr.aria-controls]="baseId() + '-list'"
        [attr.aria-labelledby]="baseId() + '-label ' + baseId() + '-value'"
        [attr.aria-activedescendant]="open() && active() >= 0 ? optionId(active()) : null"
        (click)="toggle()"
        (keydown)="onKey($event)"
      >
        <span class="value" [id]="baseId() + '-value'">{{ selected()?.version ?? '– Select –' }}</span>
        <span class="caret" aria-hidden="true"></span>
      </button>

      @if (open()) {
        <ul
          #list
          class="list"
          role="listbox"
          [id]="baseId() + '-list'"
          [attr.aria-labelledby]="baseId() + '-label'"
          [style.max-height]="listHeight"
        >
          @for (d of map().difficulties; track d.difficultyId; let i = $index) {
            <li
              role="option"
              class="option"
              [id]="optionId(i)"
              [class.active]="i === active()"
              [attr.aria-selected]="d.difficultyId === selectedId()"
              (mousedown)="$event.preventDefault()"
              (mouseenter)="active.set(i)"
              (click)="choose(i)"
            >
              <span class="name">{{ d.version }}</span>
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    :host { display: block; width: min(20rem, 100%); }
    .label { display: block; margin-bottom: 0.3rem; font-size: 0.8125rem; color: var(--text-muted); }
    .field { position: relative; }
    .trigger {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.75rem;
      width: 100%;
      min-height: 2.75rem;
      padding: 0.5rem 0.85rem;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius);
      background: var(--surface);
      color: var(--text);
      font: inherit;
      font-weight: 700;
      text-align: left;
      cursor: pointer;
    }
    .trigger:hover { border-color: var(--text-muted); }
    .trigger[aria-expanded='true'] { border-color: var(--text-muted); border-radius: var(--radius) var(--radius) 0 0; }
    .value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .caret {
      flex-shrink: 0;
      width: 0;
      height: 0;
      border-inline: 0.35rem solid transparent;
      border-top: 0.45rem solid currentColor;
      transition: rotate 0.15s;
    }
    .trigger[aria-expanded='true'] .caret { rotate: 180deg; }
    .list {
      position: absolute;
      z-index: 10;
      inset-inline: 0;
      top: 100%;
      margin: 0;
      padding: 0;
      list-style: none;
      overflow-y: auto;
      border: 1px solid var(--text-muted);
      border-top: 0;
      border-radius: 0 0 var(--radius) var(--radius);
      background: var(--surface);
      box-shadow: 0 0.5rem 1.25rem rgb(0 0 0 / 0.45);
    }
    .option {
      display: flex;
      align-items: center;
      height: 2.5rem;
      padding: 0 0.85rem;
      cursor: pointer;
    }
    .option.active { background: var(--surface-2); }
    .option[aria-selected='true'] .name { color: var(--accent); }
    .name { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DifficultySelectComponent {
  readonly map = input.required<LibraryMap>();
  readonly selectedId = model<string | null>(null);

  protected readonly open = signal(false);
  /** Highlighted row while the list is open. */
  protected readonly active = signal(-1);
  protected readonly listHeight = `${VISIBLE_ROWS * 2.5}rem`;

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly list = viewChild<ElementRef<HTMLUListElement>>('list');

  protected readonly baseId = computed(() => `diff-${this.map().id}`);
  protected readonly selected = computed(
    () => this.map().difficulties.find((d) => d.difficultyId === this.selectedId()) ?? null,
  );

  protected optionId(index: number): string {
    return `${this.baseId()}-opt-${index}`;
  }

  protected toggle(): void {
    if (this.open()) {
      this.close();
    } else {
      this.show();
    }
  }

  protected choose(index: number): void {
    const d = this.map().difficulties[index];
    if (d) {
      this.selectedId.set(d.difficultyId);
    }
    this.close();
    this.trigger().nativeElement.focus();
  }

  protected onKey(event: KeyboardEvent): void {
    const count = this.map().difficulties.length;
    if (count === 0) {
      return;
    }
    const move = (index: number): void => {
      event.preventDefault();
      if (!this.open()) {
        this.show();
      }
      this.active.set(Math.max(0, Math.min(count - 1, index)));
      this.scrollActiveIntoView();
    };
    switch (event.key) {
      case 'ArrowDown':
        return this.open() ? move(this.active() + 1) : move(this.selectedIndex());
      case 'ArrowUp':
        return this.open() ? move(this.active() - 1) : move(this.selectedIndex());
      case 'Home':
        return move(0);
      case 'End':
        return move(count - 1);
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (this.open()) {
          this.choose(this.active());
        } else {
          this.show();
        }
        return;
      case 'Escape':
        if (this.open()) {
          event.preventDefault();
          this.close();
        }
        return;
      case 'Tab':
        this.close();
        return;
    }
  }

  protected onFocusOut(event: FocusEvent): void {
    const host = (event.currentTarget as HTMLElement | null) ?? null;
    if (!host || !host.contains(event.relatedTarget as Node | null)) {
      this.close();
    }
  }

  private selectedIndex(): number {
    return Math.max(0, this.map().difficulties.findIndex((d) => d.difficultyId === this.selectedId()));
  }

  private show(): void {
    this.active.set(this.selectedIndex());
    this.open.set(true);
    this.scrollActiveIntoView();
  }

  private close(): void {
    this.open.set(false);
    this.active.set(-1);
  }

  /** Runs after the list renders so the highlighted row is in view. */
  private scrollActiveIntoView(): void {
    requestAnimationFrame(() => {
      const list = this.list()?.nativeElement;
      const row = list?.querySelector<HTMLElement>(`#${CSS.escape(this.optionId(this.active()))}`);
      row?.scrollIntoView({ block: 'nearest' });
    });
  }
}
