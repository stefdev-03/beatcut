import { TestBed } from '@angular/core/testing';
import { SectionSummaryItem, SectionSwitcherComponent } from './section-switcher.component';

const ITEMS: SectionSummaryItem[] = [
  { index: 0, range: '00:10–00:30', rateLabel: '', settingsLabel: '', hasError: false },
  { index: 1, range: '00:40–01:00', rateLabel: '1.2x', settingsLabel: 'AR10', hasError: false },
  { index: 2, range: '01:10–01:30', rateLabel: '', settingsLabel: '', hasError: true },
];

describe('SectionSwitcherComponent', () => {
  function setup(activeIndex = 1, canRemove = true) {
    const fixture = TestBed.createComponent(SectionSwitcherComponent);
    fixture.componentRef.setInput('items', ITEMS);
    fixture.componentRef.setInput('activeIndex', activeIndex);
    fixture.componentRef.setInput('canRemove', canRemove);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;
    return {
      fixture,
      el,
      trigger: () => el.querySelector<HTMLButtonElement>('button[role="combobox"]')!,
      button: (label: string) => el.querySelector<HTMLButtonElement>(`button[aria-label="${label}"]`)!,
      options: () => Array.from(el.querySelectorAll<HTMLLIElement>('li[role="option"]')),
    };
  }

  it('displays the active difficulty count and navigates with prev/next buttons', () => {
    const t = setup(1);
    const text = t.trigger().textContent?.replace(/\s+/g, '') ?? '';
    expect(text).toBe('2/3');

    const selected: number[] = [];
    t.fixture.componentInstance.selectSection.subscribe((i) => selected.push(i));

    t.button('Previous section').click();
    t.button('Next section').click();
    expect(selected).toEqual([0, 2]);
  });

  it('opens the listbox, supports keyboard navigation, and selects an option', () => {
    const t = setup(0);
    const selected: number[] = [];
    t.fixture.componentInstance.selectSection.subscribe((i) => selected.push(i));

    t.trigger().click();
    t.fixture.detectChanges();
    expect(t.options()).toHaveLength(3);
    expect(t.options()[1].textContent).toContain('AR10');

    // Keyboard down twice (0 -> 1 -> 2) and Enter.
    t.trigger().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    t.trigger().dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    t.trigger().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    t.fixture.detectChanges();

    expect(selected).toEqual([2]);
    expect(t.options()).toHaveLength(0);
  });

  it('emits add, duplicate and remove actions and disables remove when only 1 exists', () => {
    const t = setup(0, false);
    expect(t.button('Remove section 1').disabled).toBe(true);
    expect(t.button('Previous section').disabled).toBe(true);

    let added = 0;
    let duplicated = 0;
    t.fixture.componentInstance.add.subscribe(() => added++);
    t.fixture.componentInstance.duplicate.subscribe(() => duplicated++);
    t.button('Add section').click();
    t.button('Duplicate section 1').click();
    expect(added).toBe(1);
    expect(duplicated).toBe(1);
  });
});
