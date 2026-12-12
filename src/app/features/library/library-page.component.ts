import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-library-page',
  template: `
    <h1>Library</h1>
    <p>Your imported maps will appear here.</p>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LibraryPageComponent {}
