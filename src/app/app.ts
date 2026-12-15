import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <header>
      <div class="bar">
        <a routerLink="/" class="brand">beat<span>cut</span></a>
        <nav aria-label="Main">
          <a routerLink="/" routerLinkActive="active" ariaCurrentWhenActive="page" [routerLinkActiveOptions]="{ exact: true }">Import</a>
          <a routerLink="/library" routerLinkActive="active" ariaCurrentWhenActive="page">Library</a>
        </nav>
      </div>
    </header>
    <main>
      <router-outlet />
    </main>
    <footer>
      <p>
        beatcut is a fan-made tool and is not affiliated with, endorsed by or connected to ppy Pty Ltd.
        osu! is a trademark of ppy Pty Ltd.
      </p>
    </footer>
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
      font-weight: 800;
      font-size: 1.25rem;
      letter-spacing: -0.02em;
      color: var(--text);
      text-decoration: none;
    }
    .brand span { color: var(--accent); }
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
    footer {
      border-top: 1px solid var(--border);
      padding: 1rem;
      color: var(--text-muted);
      font-size: 0.8125rem;
      text-align: center;
    }
    footer p { max-width: var(--max-width); margin: 0 auto; }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
