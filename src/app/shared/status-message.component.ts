import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type StatusKind = 'loading' | 'empty' | 'error' | 'success' | 'info';

/**
 * A loading / empty / error / success message. Errors are announced immediately (`role="alert"`),
 * everything else politely (`role="status"`). Extra content (details, actions) is projected.
 */
@Component({
  selector: 'app-status-message',
  template: `
    <div class="status" [class]="kind()" [attr.role]="role()" [attr.aria-busy]="kind() === 'loading'">
      <span class="icon" aria-hidden="true">
        @switch (kind()) {
          @case ('loading') { <span class="spinner"></span> }
          @case ('error') { ! }
          @case ('success') { ✓ }
          @case ('empty') { ○ }
          @default { i }
        }
      </span>
      <div class="body">
        <p class="title">{{ title() }}</p>
        <ng-content />
      </div>
    </div>
  `,
  styles: `
    .status {
      display: flex;
      gap: 0.75rem;
      align-items: flex-start;
      padding: 0.75rem 1rem;
      border-radius: var(--radius);
      border: 1px solid var(--border);
      background: var(--surface);
    }
    .error { border-color: var(--danger); background: var(--danger-bg); }
    .success { border-color: var(--success); background: var(--success-bg); }
    .empty { border-style: dashed; }
    .icon {
      flex: none;
      display: grid;
      place-items: center;
      width: 1.5rem;
      height: 1.5rem;
      border-radius: 50%;
      font-weight: 700;
      font-size: 0.875rem;
      background: var(--surface-2);
    }
    .error .icon { background: var(--danger); color: #fff; }
    .success .icon { background: var(--success); color: #0b1a10; }
    .body { min-width: 0; }
    .title { margin: 0; font-weight: 600; overflow-wrap: anywhere; }
    .body ::ng-deep p:not(.title) { margin: 0.25rem 0 0; color: var(--text-muted); }
    .spinner {
      width: 1rem;
      height: 1rem;
      border: 2px solid var(--text-muted);
      border-top-color: transparent;
      border-radius: 50%;
      animation: spin 0.8s linear infinite;
    }
    @keyframes spin { to { transform: rotate(360deg); } }
    @media (prefers-reduced-motion: reduce) { .spinner { animation-duration: 2.4s; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatusMessageComponent {
  readonly kind = input<StatusKind>('info');
  readonly title = input.required<string>();

  protected readonly role = computed(() => (this.kind() === 'error' ? 'alert' : 'status'));
}
