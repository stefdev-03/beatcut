import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { App } from './app';
import { routes } from './app.routes';
import { LIBRARY_STORAGE, MemoryLibraryStore } from './data/library.store';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes, withComponentInputBinding()),
        { provide: LIBRARY_STORAGE, useValue: new MemoryLibraryStore() },
      ],
    }).compileComponents();
  });

  it('should create the app shell with navigation and a router outlet', () => {
    const fixture = TestBed.createComponent(App);
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('nav')).not.toBeNull();
    expect(compiled.querySelector('router-outlet')).not.toBeNull();
  });

  it('should render the import page at /', async () => {
    const harness = await RouterTestingHarness.create('/');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Import');
  });

  it('should render the library page at /library', async () => {
    const harness = await RouterTestingHarness.create('/library');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Library');
  });

  it('should render the FAQ page at /faq', async () => {
    const harness = await RouterTestingHarness.create('/faq');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('FAQ');
  });

  it('should show "not found" for an unknown difficulty id', async () => {
    const harness = await RouterTestingHarness.create('/map/abc-123');
    await harness.fixture.whenStable();
    harness.detectChanges();
    expect(harness.routeNativeElement?.textContent).toContain('Difficulty not found');
  });

  it('should redirect unknown paths to /', async () => {
    const harness = await RouterTestingHarness.create('/does-not-exist');
    expect(TestBed.inject(Router).url).toBe('/');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Import');
  });

  it('should toggle the mobile navigation menu when the burger button is clicked', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const toggle = compiled.querySelector<HTMLButtonElement>('.menu-toggle');

    expect(toggle).not.toBeNull();
    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(compiled.querySelector('#mobile-nav')).toBeNull();

    toggle?.click();
    fixture.detectChanges();

    expect(toggle?.getAttribute('aria-expanded')).toBe('true');
    expect(compiled.querySelectorAll('#mobile-nav a').length).toBe(3);

    toggle?.click();
    fixture.detectChanges();

    expect(toggle?.getAttribute('aria-expanded')).toBe('false');
    expect(compiled.querySelector('#mobile-nav')).toBeNull();
  });

  it('should show the back-to-top button after scrolling and scroll smoothly to the top on click', () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    const btn = compiled.querySelector<HTMLButtonElement>('.back-to-top');

    expect(btn).not.toBeNull();
    expect(btn?.classList.contains('visible')).toBe(false);

    const scrollSpy = vi.spyOn(window, 'scrollTo').mockImplementation(() => {});
    Object.defineProperty(window, 'scrollY', { value: 120, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();

    expect(btn?.classList.contains('visible')).toBe(true);

    btn?.click();
    expect(scrollSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });

    Object.defineProperty(window, 'scrollY', { value: 0, configurable: true });
    window.dispatchEvent(new Event('scroll'));
    fixture.detectChanges();

    expect(btn?.classList.contains('visible')).toBe(false);
    scrollSpy.mockRestore();
  });
});
