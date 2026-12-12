import { TestBed } from '@angular/core/testing';
import { provideRouter, Router, withComponentInputBinding } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { App } from './app';
import { routes } from './app.routes';

describe('App', () => {
  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(routes, withComponentInputBinding())],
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

  it('should pass the difficulty id to the editor page', async () => {
    const harness = await RouterTestingHarness.create('/map/abc-123');
    expect(harness.routeNativeElement?.textContent).toContain('abc-123');
  });

  it('should redirect unknown paths to /', async () => {
    const harness = await RouterTestingHarness.create('/does-not-exist');
    expect(TestBed.inject(Router).url).toBe('/');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Import');
  });
});
