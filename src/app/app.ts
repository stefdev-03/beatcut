import { ChangeDetectionStrategy, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, skip } from 'rxjs';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  host: {
    '(document:keydown.escape)': 'closeMenu()',
    '(document:click)': 'onDocumentClick($event)',
    '(window:scroll)': 'onWindowScroll()',
  },
  template: `
    <header #header>
      <div class="bar">
        <a routerLink="/" class="brand" aria-label="beat!cut home" (click)="closeMenu()">
          <img class="logo" src="logo.svg" alt="" width="443" height="294" />
          <span aria-hidden="true">beat!<span class="cut">cut</span></span>
        </a>
        <nav class="desktop-nav" aria-label="Main">
          <a routerLink="/" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }">Import</a>
          <a routerLink="/library" routerLinkActive="active" ariaCurrentWhenActive="page">Library</a>
          <a routerLink="/faq" routerLinkActive="active" ariaCurrentWhenActive="page">FAQ</a>
        </nav>
        <button
          type="button"
          class="menu-toggle"
          aria-label="Toggle navigation menu"
          aria-controls="mobile-nav"
          [attr.aria-expanded]="menuOpen()"
          (click)="toggleMenu()"
        >
          @if (menuOpen()) {
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
              <line x1="6" y1="6" x2="18" y2="18" />
              <line x1="18" y1="6" x2="6" y2="18" />
            </svg>
          } @else {
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true">
              <line x1="4" y1="7" x2="20" y2="7" />
              <line x1="4" y1="12" x2="20" y2="12" />
              <line x1="4" y1="17" x2="20" y2="17" />
            </svg>
          }
        </button>
      </div>
      @if (menuOpen()) {
        <nav id="mobile-nav" class="mobile-nav" aria-label="Main">
          <a routerLink="/" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }" (click)="closeMenu()">Import</a>
          <a routerLink="/library" routerLinkActive="active" ariaCurrentWhenActive="page" (click)="closeMenu()">Library</a>
          <a routerLink="/faq" routerLinkActive="active" ariaCurrentWhenActive="page" (click)="closeMenu()">FAQ</a>
        </nav>
      }
    </header>
    <main #main tabindex="-1">
      <router-outlet />
    </main>
    <p class="disclaimer">not affiliated or endorsed by ppy Pty Ltd</p>
    <button
      type="button"
      class="back-to-top"
      [class.visible]="showBackToTop()"
      [tabIndex]="showBackToTop() ? 0 : -1"
      [attr.aria-hidden]="!showBackToTop()"
      aria-label="Back to top"
      title="Back to top"
      (click)="scrollToTop()"
    >
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <line x1="12" y1="19" x2="12" y2="5" />
        <polyline points="6 11 12 5 18 11" />
      </svg>
    </button>
  `,
  styles: `
    header {
      position: relative;
      z-index: 20;
      width: 100%;
      max-width: var(--max-width);
      margin: 0 auto;
      padding: 1rem 1rem 0;
    }
    main {
      max-width: var(--max-width);
      margin: 0 auto;
      padding: 0 1rem;
    }
    .bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 1rem;
      min-height: 3.5rem;
      padding: 0.4rem 0.5rem 0.4rem 1.25rem;
      border: 2.5px solid rgb(255 52 147 / 0.45);
      border-radius: 12px;
      background: rgb(20 18 24 / 0.62);
      -webkit-backdrop-filter: blur(14px) saturate(1.2);
      backdrop-filter: blur(14px) saturate(1.2);
      box-shadow:
        0 12px 32px rgb(0 0 0 / 0.4),
        inset 0 1px 0 rgb(255 255 255 / 0.08);
    }
    .brand {
      font-family: 'Clash Display', 'Raleway Variable', sans-serif;
      font-weight: 700;
      font-size: 1.25rem;
      color: var(--text);
      text-decoration: none;
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      white-space: nowrap;
      flex-shrink: 0;
    }
    .logo { width: 2.25rem; height: auto; }
    .brand .cut { color: var(--accent); }
    .desktop-nav { display: flex; gap: 0.25rem; }
    nav a {
      padding: 0.45rem 1.1rem;
      border-radius: var(--radius-button);
      color: var(--text);
      text-decoration: none;
      font-weight: 600;
      transition: background-color 0.15s, box-shadow 0.15s;
    }
    nav a:hover { background: rgb(255 255 255 / 0.08); }
    nav a.active {
      background: #c4246b;
      color: #fff;
    }
    nav a.active:hover { background: #d62a77; }
    .menu-toggle {
      display: none;
      align-items: center;
      justify-content: center;
      width: 2.5rem;
      height: 2.5rem;
      min-height: 0;
      padding: 0;
      border: 1px solid rgb(255 255 255 / 0.14);
      border-radius: var(--radius-button);
      background: rgb(255 255 255 / 0.06);
      color: #fff;
      flex-shrink: 0;
    }
    .menu-toggle:hover {
      border-color: rgb(255 52 147 / 0.6);
      background: rgb(255 255 255 / 0.12);
    }
    .mobile-nav {
      display: none;
      position: absolute;
      top: calc(100% + 0.4rem);
      right: 1rem;
      flex-direction: column;
      gap: 0.15rem;
      min-width: 8.5rem;
      padding: 0.4rem;
      border: 2px solid rgb(255 52 147 / 0.45);
      border-radius: 12px;
      background: rgb(20 18 24 / 0.94);
      -webkit-backdrop-filter: blur(14px) saturate(1.2);
      backdrop-filter: blur(14px) saturate(1.2);
      box-shadow:
        0 12px 32px rgb(0 0 0 / 0.5),
        inset 0 1px 0 rgb(255 255 255 / 0.08);
    }
    .mobile-nav a {
      display: block;
      padding: 0.45rem 0.9rem;
      color: #fff;
      white-space: nowrap;
    }
    @media (max-width: 560px) {
      .bar {
        padding: 0.4rem 0.5rem 0.4rem 1rem;
      }
      .desktop-nav { display: none; }
      .menu-toggle { display: inline-flex; }
      .mobile-nav { display: flex; }
    }
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
    }
    main { flex: 1; width: 100%; padding-top: 1.5rem; padding-bottom: 3rem; }
    /* Focused by code after navigation (see below); no ring around the whole page. */
    main:focus { outline: none; }
    /* Last thing on the page: only seen after scrolling all the way down. */
    .disclaimer {
      margin: 0;
      padding: 0 1rem 0.75rem;
      color: var(--text-muted);
      font-size: 0.75rem;
      text-align: center;
    }
    .back-to-top {
      position: fixed;
      right: 1.25rem;
      bottom: 1.25rem;
      z-index: 30;
      width: 2.75rem;
      height: 2.75rem;
      min-height: 0;
      padding: 0;
      border: 1.5px solid rgb(255 52 147 / 0.5);
      border-radius: var(--radius);
      background: rgb(20 18 24 / 0.82);
      -webkit-backdrop-filter: blur(10px);
      backdrop-filter: blur(10px);
      color: var(--text);
      box-shadow: 0 6px 20px rgb(0 0 0 / 0.45);
      opacity: 0;
      visibility: hidden;
      pointer-events: none;
      transform: translateY(6px);
      transition: opacity 0.2s ease, transform 0.2s ease, visibility 0.2s, border-color 0.15s, background-color 0.15s;
    }
    .back-to-top.visible {
      opacity: 1;
      visibility: visible;
      pointer-events: auto;
      transform: translateY(0);
    }
    .back-to-top:hover {
      border-color: var(--accent);
      background: rgb(38 34 47 / 0.95);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly header = viewChild.required<ElementRef<HTMLElement>>('header');
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');
  protected readonly menuOpen = signal(false);
  protected readonly showBackToTop = signal(false);

  constructor() {
    const router = inject(Router);
    // Close the mobile menu on any navigation.
    router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.menuOpen.set(false));

    // After moving to another page, put keyboard focus at the start of the new content, so the
    // next Tab lands on the page instead of starting again from the header. Not on the first load.
    router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        skip(1),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.main().nativeElement.focus({ preventScroll: true }));
  }

  protected toggleMenu(): void {
    this.menuOpen.update((open) => !open);
  }

  protected closeMenu(): void {
    this.menuOpen.set(false);
  }

  protected onDocumentClick(event: MouseEvent): void {
    if (!this.menuOpen()) return;
    const target = event.target as Node | null;
    if (target && !this.header().nativeElement.contains(target)) {
      this.menuOpen.set(false);
    }
  }

  protected onWindowScroll(): void {
    this.showBackToTop.set(window.scrollY >= 80);
  }

  protected scrollToTop(): void {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
    window.scrollTo({ top: 0, behavior: reduced ? 'instant' : 'smooth' });
  }
}
