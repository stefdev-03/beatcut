import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';

export interface SectionSummaryItem {
  readonly index: number;
  readonly range: string;
  readonly rateLabel: string;
  readonly settingsLabel: string;
  readonly hasError: boolean;
}

/**
 * Compact, keyboard-accessible section switcher for unlimited practice difficulties:
 * prev/next arrows, combobox dropdown with per-section summary, plus Add, Duplicate, and Remove.
 */
@Component({
  selector: 'app-section-switcher',
  host: { '(focusout)': 'onFocusOut($event)' },
  template: `
    <div class="switcher" role="group" aria-label="Practice sections">
      <div class="group">
        <button
          type="button"
          class="tool"
          aria-label="Previous section"
          title="Previous section"
          [disabled]="disabled() || activeIndex() <= 0"
          (click)="selectSection.emit(activeIndex() - 1)"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg>
        </button>

        <div class="combo">
          <button
            #trigger
            type="button"
            class="trigger"
            [class.open]="open()"
            role="combobox"
            aria-haspopup="listbox"
            aria-label="Select practice section"
            [attr.aria-expanded]="open()"
            aria-controls="section-switcher-list"
            [attr.aria-activedescendant]="open() && highlighted() >= 0 ? optionId(highlighted()) : null"
            [disabled]="disabled()"
            (click)="toggle()"
            (keydown)="onKey($event)"
          >
            @if (current(); as item) {
              @if (item.hasError) {
                <span class="error-dot" aria-hidden="true"></span>
              }
              <span class="trigger-text">
                <strong class="index">{{ activeIndex() + 1 }}</strong>
                <span class="of">/ {{ items().length }}</span>
              </span>
            }
            <span class="caret" aria-hidden="true"></span>
          </button>

          @if (open()) {
            <ul
              #list
              id="section-switcher-list"
              class="list"
              role="listbox"
              aria-label="Practice sections"
            >
              @for (item of items(); track item.index) {
                <li
                  role="option"
                  class="option"
                  [id]="optionId(item.index)"
                  [class.highlighted]="item.index === highlighted()"
                  [class.selected]="item.index === activeIndex()"
                  [attr.aria-selected]="item.index === activeIndex()"
                  (mousedown)="$event.preventDefault()"
                  (mouseenter)="highlighted.set(item.index)"
                  (click)="choose(item.index)"
                >
                  <span class="opt-main">
                    @if (item.hasError) {
                      <span class="error-dot" title="Section has no notes" aria-hidden="true"></span>
                    }
                    <strong class="opt-num">{{ item.index + 1 }}:</strong>
                    <span class="opt-range">{{ item.range }}</span>
                  </span>
                  @if (item.rateLabel || item.settingsLabel) {
                    <span class="opt-badges">
                      @if (item.rateLabel) {
                        <span class="badge rate-badge">{{ item.rateLabel }}</span>
                      }
                      @if (item.settingsLabel) {
                        <span class="badge">{{ item.settingsLabel }}</span>
                      }
                    </span>
                  }
                </li>
              }
            </ul>
          }
        </div>

        <button
          type="button"
          class="tool"
          aria-label="Next section"
          title="Next section"
          [disabled]="disabled() || activeIndex() >= items().length - 1"
          (click)="selectSection.emit(activeIndex() + 1)"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg>
        </button>
      </div>

      <span class="divider" aria-hidden="true"></span>

      <div class="group">
        <button
          type="button"
          class="tool"
          aria-label="Add section"
          title="Add section"
          [disabled]="disabled()"
          (click)="add.emit()"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3v10M3 8h10" /></svg>
        </button>

        <button
          type="button"
          class="tool"
          [attr.aria-label]="'Duplicate section ' + (activeIndex() + 1)"
          [title]="'Duplicate section ' + (activeIndex() + 1)"
          [disabled]="disabled()"
          (click)="duplicate.emit()"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <rect x="5.5" y="5.5" width="7.5" height="7.5" rx="1.2" />
            <path d="M10.5 5.5V4.2A1.2 1.2 0 0 0 9.3 3H4.2A1.2 1.2 0 0 0 3 4.2v5.1a1.2 1.2 0 0 0 1.2 1.2h1.3" />
          </svg>
        </button>

        <button
          type="button"
          class="tool"
          [attr.aria-label]="'Remove section ' + (activeIndex() + 1)"
          [title]="'Remove section ' + (activeIndex() + 1)"
          [disabled]="disabled() || !canRemove()"
          (click)="remove.emit()"
        >
          <svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10" /></svg>
        </button>

        <ng-content />
      </div>
    </div>
  `,
  styles: `
    :host { display: block; min-width: 0; max-width: 100%; }
    .switcher {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.35rem 0.25rem;
      max-width: 100%;
    }
    .group {
      display: inline-flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 0.25rem;
      max-width: 100%;
    }
    .divider {
      width: 1px;
      height: 1.25rem;
      margin: 0 0.125rem;
      background: var(--border);
    }
    .combo {
      position: relative;
      min-width: 0;
      max-width: 100%;
    }
    .trigger {
      display: inline-flex;
      align-items: center;
      gap: 0.4rem;
      height: 2rem;
      min-height: 0;
      max-width: 100%;
      padding: 0 0.65rem;
      border: 1px solid var(--border);
      border-radius: 9999px;
      background: var(--surface-2);
      color: var(--text);
      font-size: 0.8125rem;
      font-weight: 600;
      font-variant-numeric: tabular-nums lining-nums;
      white-space: nowrap;
    }
    .trigger:hover:not(:disabled),
    .trigger.open {
      border-color: var(--text-muted);
    }
    .trigger-text {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      min-width: 0;
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .index { color: #fff; }
    .of, .sep { color: var(--text-muted); font-weight: 500; }
    .rate { color: var(--accent); font-weight: 700; }
    .caret {
      flex-shrink: 0;
      width: 0;
      height: 0;
      margin-left: 0.1rem;
      border-inline: 0.3rem solid transparent;
      border-top: 0.38rem solid currentColor;
      transition: rotate 0.15s;
    }
    .trigger.open .caret { rotate: 180deg; }
    .error-dot {
      flex-shrink: 0;
      width: 0.5rem;
      height: 0.5rem;
      border-radius: 50%;
      background: var(--danger);
    }
    .list {
      position: absolute;
      z-index: 20;
      right: 0;
      top: calc(100% + 0.3rem);
      min-width: 100%;
      width: max-content;
      max-width: min(22rem, calc(100vw - 2rem));
      max-height: 15.5rem;
      margin: 0;
      padding: 0.25rem 0;
      list-style: none;
      overflow-x: hidden;
      overflow-y: auto;
      scrollbar-gutter: stable;
      scrollbar-width: thin;
      border: 1px solid var(--text-muted);
      border-radius: var(--radius);
      background: rgb(28 28 28 / 0.94);
      backdrop-filter: blur(12px);
      box-shadow: 0 0.5rem 1.25rem rgb(0 0 0 / 0.5);
    }
    .option {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 0.5rem;
      min-height: 2.15rem;
      padding: 0.3rem 0.6rem 0.3rem 0.5rem;
      font-size: 0.8125rem;
      font-variant-numeric: tabular-nums lining-nums;
      cursor: pointer;
    }
    .option.highlighted { background: rgb(255 255 255 / 0.1); }
    .option.selected { color: #fff; }
    .option.selected .opt-num { color: var(--accent); }
    .opt-main {
      display: inline-flex;
      align-items: center;
      gap: 0.35rem;
      min-width: 0;
    }
    .opt-num { flex-shrink: 0; }
    .opt-range { white-space: nowrap; }
    .opt-badges {
      display: inline-flex;
      align-items: center;
      gap: 0.25rem;
      flex-shrink: 0;
    }
    .badge {
      padding: 0.1rem 0.35rem;
      border-radius: 9999px;
      background: rgb(255 255 255 / 0.1);
      color: var(--text);
      font-size: 0.75rem;
      font-weight: 700;
      white-space: nowrap;
    }
    .rate-badge {
      background: var(--accent-bg);
      color: var(--accent);
    }
    @media (max-width: 560px) {
      .list { left: 0; right: auto; }
    }
    @media (max-width: 420px) {
      .switcher { column-gap: 0.5rem; }
      .divider { display: none; }
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionSwitcherComponent {
  readonly items = input.required<readonly SectionSummaryItem[]>();
  readonly activeIndex = input.required<number>();
  readonly canRemove = input(false);
  readonly disabled = input(false);

  readonly selectSection = output<number>();
  readonly add = output<void>();
  readonly duplicate = output<void>();
  readonly remove = output<void>();

  protected readonly open = signal(false);
  protected readonly highlighted = signal(-1);

  private readonly trigger = viewChild.required<ElementRef<HTMLButtonElement>>('trigger');
  private readonly list = viewChild<ElementRef<HTMLUListElement>>('list');

  protected readonly current = computed(() => this.items()[this.activeIndex()] ?? null);

  protected optionId(index: number): string {
    return `section-switcher-opt-${index}`;
  }

  protected toggle(): void {
    if (this.open()) {
      this.close();
    } else {
      this.show();
    }
  }

  protected choose(index: number): void {
    if (index >= 0 && index < this.items().length) {
      this.selectSection.emit(index);
    }
    this.close();
    this.trigger().nativeElement.focus();
  }

  protected onKey(event: KeyboardEvent): void {
    const count = this.items().length;
    if (count === 0 || this.disabled()) return;
    const move = (index: number): void => {
      event.preventDefault();
      if (!this.open()) {
        this.show();
      }
      this.highlighted.set(Math.max(0, Math.min(count - 1, index)));
      this.scrollHighlightedIntoView();
    };
    switch (event.key) {
      case 'ArrowDown':
        return this.open() ? move(this.highlighted() + 1) : move(this.activeIndex());
      case 'ArrowUp':
        return this.open() ? move(this.highlighted() - 1) : move(this.activeIndex());
      case 'Home':
        return move(0);
      case 'End':
        return move(count - 1);
      case 'Enter':
      case ' ':
        event.preventDefault();
        if (this.open()) {
          this.choose(this.highlighted());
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

  private show(): void {
    this.highlighted.set(this.activeIndex());
    this.open.set(true);
    this.scrollHighlightedIntoView();
  }

  private close(): void {
    this.open.set(false);
    this.highlighted.set(-1);
  }

  private scrollHighlightedIntoView(): void {
    requestAnimationFrame(() => {
      const list = this.list()?.nativeElement;
      const row = list?.querySelector<HTMLElement>(`#${CSS.escape(this.optionId(this.highlighted()))}`);
      row?.scrollIntoView?.({ block: 'nearest' });
    });
  }
}
