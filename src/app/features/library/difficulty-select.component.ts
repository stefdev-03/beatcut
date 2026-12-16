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
import { NgTemplateOutlet } from '@angular/common';
import { isDarkColor, starRatingColor, starRatingTextColor } from '../../core/difficulty/star-rating';
import { LibraryDifficulty, LibraryMap } from '../../data/library-entry';

/** Rows visible in the open list before it scrolls. */
const VISIBLE_ROWS = 4;

/** Height kept free for the fixed disclaimer line at the bottom of the window. */
const FOOTER_ALLOWANCE_PX = 32;

/**
 * Drop-down list of a set's difficulties (a select-only combobox). The open list shows up to
 * four difficulties and scrolls for the rest. Keyboard: arrows, Home/End, Enter/Space, Escape.
 */
@Component({
  selector: 'app-difficulty-select',
  imports: [NgTemplateOutlet],
  host: { '(focusout)': 'onFocusOut($event)' },
  template: `
    <ng-template #icon let-d>
      @if (d.starRating != null) {
        <svg
          class="stars"
          [class.dark]="isDark(d)"
          viewBox="0 0 20 20"
          [style.color]="color(d)"
          role="img"
          [attr.aria-label]="starLabel(d)"
        >
          <title>{{ starLabel(d) }}</title>
          <circle class="ring" cx="10" cy="10" r="8" />
          <circle class="dot" cx="10" cy="10" r="4.25" />
        </svg>
      }
    </ng-template>

    <span class="label" [id]="baseId() + '-label'">Difficulty</span>
    <div class="field">
      <button
        #trigger
        type="button"
        class="trigger"
        [class.list-wider]="open() && listWider()"
        [class.open-down]="open() && !openUp()"
        [class.open-up]="open() && openUp()"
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
        @if (selected(); as d) {
          <ng-container *ngTemplateOutlet="icon; context: { $implicit: d }" />
        }
        <span class="caret" aria-hidden="true"></span>
      </button>

      @if (open()) {
        <ul
          #list
          class="list"
          [class.wider]="listWider()"
          [class.up]="openUp()"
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
              <span
                class="name"
                [style.color]="i === active() || d.difficultyId === selectedId() ? textColor(d) : null"
                >{{ d.version }}</span
              >
              <ng-container *ngTemplateOutlet="icon; context: { $implicit: d }" />
            </li>
          }
        </ul>
      }
    </div>
  `,
  styles: `
    /* The box is as wide as the chosen name (up to the available width). */
    :host { display: block; max-width: 100%; }
    .label { display: block; margin-bottom: 0.3rem; font-size: 0.8125rem; }
    .field { position: relative; width: fit-content; max-width: 100%; }
    .trigger {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      max-width: 100%;
      min-height: 2.75rem;
      padding: 0.5rem 0.85rem;
      border: 1px solid var(--border-strong);
      border-radius: var(--radius);
      background: rgb(28 28 28 / 0.45); /* see-through: the set background shows behind it */
      color: var(--text);
      font: inherit;
      text-align: left;
      cursor: pointer;
    }
    .trigger:hover { border-color: var(--text-muted); }
    .trigger[aria-expanded='true'] { border-color: var(--text-muted); }
    /* The corners the list attaches to are square; the right one stays round if the list is wider. */
    .trigger.open-down { border-bottom-left-radius: 0; }
    .trigger.open-down:not(.list-wider) { border-bottom-right-radius: 0; }
    .trigger.open-up { border-top-left-radius: 0; }
    .trigger.open-up:not(.list-wider) { border-top-right-radius: 0; }
    /*
     * Long names wrap onto a new line instead of reaching the set's right-hand column: about 66
     * characters of this font fit before it at full width, so lines stop at about 48 (36ch).
     */
    .value, .name { min-width: 0; max-width: 36ch; overflow-wrap: anywhere; line-height: 1.3; }
    .caret {
      flex-shrink: 0;
      width: 0;
      height: 0;
      margin-left: 0.25rem;
      border-inline: 0.35rem solid transparent;
      border-top: 0.45rem solid currentColor;
      transition: rotate 0.15s;
    }
    .trigger[aria-expanded='true'] .caret { rotate: 180deg; }
    /* The list is as wide as its longest name, and never narrower than the box. */
    .list {
      position: absolute;
      z-index: 10;
      left: 0;
      top: 100%;
      min-width: 100%;
      width: max-content;
      max-width: calc(100vw - 2rem);
      margin: 0;
      padding: 0;
      list-style: none;
      overflow-y: auto;
      border: 1px solid var(--text-muted);
      border-top: 0;
      border-radius: 0 0 var(--radius) var(--radius);
      background: rgb(28 28 28 / 0.6);
      /* Blurs what is behind the open list (the card, or the next set) so names stay readable. */
      backdrop-filter: blur(12px);
      box-shadow: 0 0.5rem 1.25rem rgb(0 0 0 / 0.45);
    }
    .list.wider:not(.up) { border-top: 1px solid var(--text-muted); border-top-right-radius: var(--radius); }
    /* Opens above the box when there is no room below, so it never makes the page longer. */
    .list.up {
      top: auto;
      bottom: 100%;
      border-top: 1px solid var(--text-muted);
      border-bottom: 0;
      border-radius: var(--radius) var(--radius) 0 0;
      box-shadow: 0 -0.5rem 1.25rem rgb(0 0 0 / 0.45);
    }
    .list.up.wider { border-bottom: 1px solid var(--text-muted); border-bottom-right-radius: var(--radius); }
    .option {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      min-height: 2.5rem;
      padding: 0.4rem 0.85rem;
      cursor: pointer;
    }
    .option.active { background: rgb(255 255 255 / 0.1); }
    .stars { flex-shrink: 0; width: 1.25rem; height: 1.25rem; }
    .ring { fill: none; stroke: currentColor; stroke-width: 2.25; }
    .dot { fill: currentColor; }
    /* Very high ratings are near black: a faint light edge keeps them visible on the dark theme. */
    .stars.dark .ring, .stars.dark .dot { stroke: rgb(255 255 255 / 0.4); }
    .stars.dark .dot { stroke-width: 1; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class DifficultySelectComponent {
  readonly map = input.required<LibraryMap>();
  readonly selectedId = model<string | null>(null);

  protected readonly open = signal(false);
  /** Highlighted row while the list is open. */
  protected readonly active = signal(-1);
  /** True while the open list is wider than the box (a longer name than the chosen one). */
  protected readonly listWider = signal(false);
  /** True while the list opens above the box (not enough page left below it). */
  protected readonly openUp = signal(false);
  protected readonly listHeight = `${VISIBLE_ROWS * 2.5}rem`;

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly list = viewChild<ElementRef<HTMLUListElement>>('list');

  protected readonly baseId = computed(() => `diff-${this.map().id}`);
  protected readonly selected = computed(
    () => this.map().difficulties.find((d) => d.difficultyId === this.selectedId()) ?? null,
  );

  protected color(d: LibraryDifficulty): string {
    return starRatingColor(d.starRating ?? 0);
  }

  /** Name colour for the chosen and the highlighted row; null (normal text) without a rating. */
  protected textColor(d: LibraryDifficulty): string | null {
    return d.starRating != null ? starRatingTextColor(d.starRating) : null;
  }

  protected isDark(d: LibraryDifficulty): boolean {
    return isDarkColor(this.color(d));
  }

  protected starLabel(d: LibraryDifficulty): string {
    return `${(d.starRating ?? 0).toFixed(2)} stars`;
  }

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
    this.openUp.set(this.shouldOpenUp());
    this.active.set(this.selectedIndex());
    this.open.set(true);
    this.scrollActiveIntoView();
  }

  private close(): void {
    this.open.set(false);
    this.active.set(-1);
  }

  /**
   * Opens upwards when the list would reach past the end of the page (which would make the page
   * longer) and there is more room above the box than below it.
   */
  private shouldOpenUp(): boolean {
    const box = this.trigger().nativeElement.getBoundingClientRect();
    const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
    const rows = Math.min(VISIBLE_ROWS, this.map().difficulties.length);
    const listPx = rows * 2.5 * rem + 2;
    const pageBottom = document.documentElement.scrollHeight - window.scrollY;
    // The fixed disclaimer line at the bottom of the window would cover the last row.
    const windowBottom = window.innerHeight - FOOTER_ALLOWANCE_PX;
    const below = Math.min(pageBottom, Math.max(windowBottom, box.bottom)) - box.bottom;
    const above = box.top;
    return listPx > below && above > below;
  }

  /** Runs after the list renders so the highlighted row is in view. */
  private scrollActiveIntoView(): void {
    requestAnimationFrame(() => {
      const list = this.list()?.nativeElement;
      if (list) {
        this.listWider.set(list.offsetWidth > this.trigger().nativeElement.offsetWidth + 1);
      }
      const row = list?.querySelector<HTMLElement>(`#${CSS.escape(this.optionId(this.active()))}`);
      row?.scrollIntoView({ block: 'nearest' });
    });
  }
}
