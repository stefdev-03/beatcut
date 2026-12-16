import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header>
      <div class="bar">
        <a routerLink="/" class="brand" aria-label="beat!cut home">
          <img class="logo" src="waveform.png" alt="" width="443" height="294" />
          <span aria-hidden="true">beat!<span class="cut">cut</span></span>
        </a>
        <nav aria-label="Main">
          <a routerLink="/" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }">Import</a>
          <a routerLink="/library" routerLinkActive="active" ariaCurrentWhenActive="page">Library</a>
        </nav>
      </div>
    </header>
    <main>
      <router-outlet />
    </main>
    <p class="disclaimer">not affiliated or endorsed by ppy Pty Ltd</p>
  `,
  styles: `
    header {
      border-bottom: 1px solid var(--border);
      background: var(--surface);
    }
    .bar, main {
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
      padding: 0.5rem 0.75rem;
      border-radius: var(--radius-button);
      color: var(--text-muted);
      text-decoration: none;
      font-weight: 600;
    }
    nav a:hover { color: var(--text); }
    nav a.active { color: var(--text); background: var(--surface-2); }
    :host {
      display: flex;
      flex-direction: column;
      min-height: 100vh;
    }
    main { flex: 1; width: 100%; padding-top: 1.5rem; padding-bottom: 3rem; }
    /* Always on screen, pinned to the bottom of the window. */
    .disclaimer {
      position: fixed;
      inset: auto 0 0;
      margin: 0;
      padding: 0.375rem 1rem;
      color: var(--text-muted);
      font-size: 0.75rem;
      text-align: center;
      /* Same colour as the page, so content scrolling underneath never shows through the text. */
      background: var(--bg);
      pointer-events: none;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
