import { TestBed } from '@angular/core/testing';
import { FaqPageComponent } from './faq-page.component';

describe('FaqPageComponent', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [FaqPageComponent],
    }).compileComponents();
  });

  it('renders all FAQ questions with the first item expanded by default', () => {
    const fixture = TestBed.createComponent(FaqPageComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const buttons = el.querySelectorAll<HTMLButtonElement>('.faq-trigger');
    expect(buttons.length).toBe(11);
    expect(buttons[0].getAttribute('aria-expanded')).toBe('true');
    expect(buttons[1].getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelectorAll('.faq-answer').length).toBe(1);
  });

  it('toggles FAQ cards open and closed when clicked', () => {
    const fixture = TestBed.createComponent(FaqPageComponent);
    fixture.detectChanges();
    const el = fixture.nativeElement as HTMLElement;

    const buttons = el.querySelectorAll<HTMLButtonElement>('.faq-trigger');
    buttons[1].click();
    fixture.detectChanges();

    expect(buttons[1].getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelectorAll('.faq-answer').length).toBe(2);

    buttons[0].click();
    fixture.detectChanges();

    expect(buttons[0].getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelectorAll('.faq-answer').length).toBe(1);
  });
});
