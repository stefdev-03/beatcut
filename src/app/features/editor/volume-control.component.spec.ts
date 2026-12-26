import { TestBed } from '@angular/core/testing';
import { VolumeControlComponent } from './volume-control.component';

describe('VolumeControlComponent', () => {
  it('shows its volume in percent and reports changes as 0-1', () => {
    const fixture = TestBed.createComponent(VolumeControlComponent);
    fixture.componentRef.setInput('kind', 'hitsounds');
    fixture.componentRef.setInput('label', 'Hitsound volume');
    fixture.componentRef.setInput('volume', 0.5);
    const changes: number[] = [];
    fixture.componentInstance.volumeChange.subscribe((volume) => changes.push(volume));
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;

    expect(host.querySelector('.percent')!.textContent).toBe('50%');
    expect(host.querySelector('button')!.getAttribute('aria-label')).toBe('Hitsound volume, 50%');

    const slider = host.querySelector('input')!;
    slider.value = '80';
    slider.dispatchEvent(new Event('input'));
    expect(changes).toEqual([0.8]);
  });
});
