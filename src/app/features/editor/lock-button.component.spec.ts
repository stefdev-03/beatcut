import { TestBed } from '@angular/core/testing';
import { LockButtonComponent } from './lock-button.component';

describe('LockButtonComponent', () => {
  function setup(subject: 'timestamps' | 'settings' | 'speed') {
    const fixture = TestBed.createComponent(LockButtonComponent);
    fixture.componentRef.setInput('subject', subject);
    fixture.componentRef.setInput('sectionNumber', 2);
    fixture.componentRef.setInput('locked', false);
    fixture.detectChanges();
    const button = (fixture.nativeElement as HTMLElement).querySelector('button')!;
    const click = () => {
      button.click();
      fixture.detectChanges();
    };
    return { fixture, button, click };
  }

  it('shows the section number while unlocked and a padlock while locked', () => {
    const { fixture, button, click } = setup('settings');
    expect(button.textContent?.trim()).toBe('2');
    expect(button.getAttribute('aria-pressed')).toBe('false');
    expect(button.querySelector('svg')).toBeNull();

    click();
    expect(fixture.componentInstance.locked()).toBe(true);
    expect(button.getAttribute('aria-pressed')).toBe('true');
    expect(button.querySelector('svg')).not.toBeNull();

    click();
    expect(fixture.componentInstance.locked()).toBe(false);
  });

  it('names what it locks', () => {
    const { button, click } = setup('speed');
    expect(button.getAttribute('aria-label')).toBe('Same speed for every section');
    expect(button.title).toBe('Lock: use this speed for every section');
    click();
    expect(button.title).toBe('Unlock: let each section have its own speed');
  });

  it('shows "All N" when locked with multiple sections', () => {
    const { fixture, button, click } = setup('settings');
    fixture.componentRef.setInput('sectionCount', 12);
    fixture.detectChanges();
    expect(button.textContent?.trim()).toBe('2');

    click();
    expect(button.textContent?.trim()).toBe('All 12');
  });

  it('supports locking section timestamps and hides the number when showNumber is false', () => {
    const { fixture, button, click } = setup('timestamps');
    fixture.componentRef.setInput('showNumber', false);
    fixture.detectChanges();
    expect(button.getAttribute('aria-label')).toBe('Same timestamps for every section');
    expect(button.title).toBe('Lock: use these timestamps for every section');
    expect(button.textContent?.trim()).toBe('');
    expect(button.querySelector('svg')).not.toBeNull();
    expect(button.classList.contains('active')).toBe(false);

    click();
    expect(button.title).toBe('Unlock: let each section have its own timestamps');
    expect(button.classList.contains('active')).toBe(true);
  });
});
