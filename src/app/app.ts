import { ChangeDetectionStrategy, Component, ElementRef, inject, viewChild } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { filter, skip } from 'rxjs';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header>
      <div class="bar">
        <a routerLink="/" class="brand" aria-label="beat!cut home">
          <img class="logo" src="logo.svg" alt="" width="443" height="294" />
          <span aria-hidden="true">beat!<span class="cut">cut</span></span>
        </a>
        <nav aria-label="Main">
          <a routerLink="/" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }">Import</a>
          <a routerLink="/library" routerLinkActive="active" ariaCurrentWhenActive="page">Library</a>
        </nav>
      </div>
    </header>
    <main #main tabindex="-1">
      <router-outlet />
    </main>
    <p class="disclaimer">not affiliated or endorsed by ppy Pty Ltd</p>
  `,
  styles: `
    header {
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
    }
    .logo { width: 2.25rem; height: auto; }
    .brand .cut { color: var(--accent); }
    nav { display: flex; gap: 0.25rem; }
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
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {
  private readonly main = viewChild.required<ElementRef<HTMLElement>>('main');

  constructor() {
    // After moving to another page, put keyboard focus at the start of the new content, so the
    // next Tab lands on the page instead of starting again from the header. Not on the first load.
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        skip(1),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.main().nativeElement.focus({ preventScroll: true }));
  }
}
