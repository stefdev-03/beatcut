import { TestBed } from '@angular/core/testing';
import { Section } from '../../core/cut/expand-section';
import { SectionTimelineComponent } from './section-timeline.component';

describe('SectionTimelineComponent keyboard', () => {
  function setup(section: Section, disabled = false) {
    const fixture = TestBed.createComponent(SectionTimelineComponent);
    fixture.componentRef.setInput('startTimes', [1000, 5000, 20000]);
    fixture.componentRef.setInput('durationMs', 60_000);
    fixture.componentRef.setInput('section', section);
    fixture.componentRef.setInput('disabled', disabled);
    fixture.detectChanges();
    const canvas = (fixture.nativeElement as HTMLElement).querySelector('canvas')!;
    const press = (key: string, shiftKey = false) => {
      const event = new KeyboardEvent('keydown', { key, shiftKey, cancelable: true });
      canvas.dispatchEvent(event);
      fixture.detectChanges();
      return event;
    };
    return { fixture, canvas, press, section: () => fixture.componentInstance.section() };
  }

  it('is focusable with Tab', () => {
    const { canvas } = setup({ startMs: 10_000, endMs: 20_000 });
    expect(canvas.getAttribute('tabindex')).toBe('0');
  });

  it('is not focusable while disabled', () => {
    const { canvas } = setup({ startMs: 10_000, endMs: 20_000 }, true);
    expect(canvas.getAttribute('tabindex')).toBe('-1');
  });

  it('moves the whole section by 1 s with the arrow keys, keeping its length', () => {
    const t = setup({ startMs: 10_000, endMs: 20_000 });
    expect(t.press('ArrowRight').defaultPrevented).toBe(true);
    expect(t.section()).toEqual({ startMs: 11_000, endMs: 21_000 });
    t.press('ArrowLeft');
    t.press('ArrowLeft');
    expect(t.section()).toEqual({ startMs: 9_000, endMs: 19_000 });
  });

  it('moves by 5 s with Shift', () => {
    const t = setup({ startMs: 10_000, endMs: 20_000 });
    t.press('ArrowRight', true);
    expect(t.section()).toEqual({ startMs: 15_000, endMs: 25_000 });
  });

  it('stops at both ends of the map', () => {
    const t = setup({ startMs: 500, endMs: 10_500 });
    t.press('ArrowLeft');
    expect(t.section()).toEqual({ startMs: 0, endMs: 10_000 });
    t.press('End');
    expect(t.section()).toEqual({ startMs: 50_000, endMs: 60_000 });
    t.press('ArrowRight', true);
    expect(t.section()).toEqual({ startMs: 50_000, endMs: 60_000 });
    t.press('Home');
    expect(t.section()).toEqual({ startMs: 0, endMs: 10_000 });
  });

  it('ignores other keys and does nothing while disabled', () => {
    const t = setup({ startMs: 10_000, endMs: 20_000 });
    expect(t.press('Tab').defaultPrevented).toBe(false);
    expect(t.section()).toEqual({ startMs: 10_000, endMs: 20_000 });

    const d = setup({ startMs: 10_000, endMs: 20_000 }, true);
    d.press('ArrowRight');
    expect(d.section()).toEqual({ startMs: 10_000, endMs: 20_000 });
  });
});
