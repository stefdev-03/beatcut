import { ChangeDetectionStrategy, Component, input } from '@angular/core';

@Component({
  selector: 'app-editor-page',
  template: `
    <h1>Editor</h1>
    <p>Difficulty: <code>{{ difficultyId() }}</code></p>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EditorPageComponent {
  /** Bound from the `:difficultyId` route parameter. */
  readonly difficultyId = input.required<string>();
}
