import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'app-import-page',
  template: `
    <h1>Import a beatmap</h1>
    <p>Drop an <code>.osz</code> file here to start making a practice map.</p>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportPageComponent {}
