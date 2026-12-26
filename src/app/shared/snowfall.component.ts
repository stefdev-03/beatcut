import { ChangeDetectionStrategy, Component } from '@angular/core';

interface Flake {
  /** Horizontal position, % of the viewport width. */
  left: number;
  /** Diameter in px. */
  size: number;
  opacity: number;
  /** Seconds to fall from top to bottom. */
  fall: number;
  /** Seconds for one sideways swing. */
  sway: number;
  /** Negative, so flakes are already spread over the page on load. */
  delay: number;
}

const FLAKE_COUNT = 50;

/**
 * Light snowfall behind the page content. CSS transforms only, so it costs no script time.
 * Purely decorative; hidden for people who prefer reduced motion.
 */
@Component({
  selector: 'app-snowfall',
  host: { 'aria-hidden': 'true' },
  template: `
    @for (f of flakes; track $index) {
      <span
        class="flake"
        [style.left.%]="f.left"
        [style.width.px]="f.size"
        [style.height.px]="f.size"
        [style.opacity]="f.opacity"
        [style.animation-duration.s]="f.fall"
        [style.animation-delay.s]="f.delay"
      ><span class="dot" [style.animation-duration.s]="f.sway" [style.animation-delay.s]="f.delay"></span></span>
    }
  `,
  styles: `
    /* Behind the content, above the page background. */
    :host {
      position: fixed;
      inset: 0;
      z-index: -1;
      overflow: hidden;
      pointer-events: none;
    }
    .flake {
      position: absolute;
      top: -10px;
      animation: fall linear infinite;
    }
    .dot {
      display: block;
      height: 100%;
      border-radius: 50%;
      background: #fff;
      animation: sway ease-in-out infinite alternate;
    }
    @keyframes fall { to { transform: translateY(calc(100vh + 20px)); } }
    @keyframes sway { from { transform: translateX(-6px); } to { transform: translateX(6px); } }
    @media (prefers-reduced-motion: reduce) { :host { display: none; } }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SnowfallComponent {
  protected readonly flakes: readonly Flake[] = Array.from({ length: FLAKE_COUNT }, () => {
    // Bigger flakes look closer: brighter and faster.
    const depth = Math.random();
    return {
      left: Math.random() * 100,
      size: 2 + depth * 3,
      opacity: 0.2 + depth * 0.45,
      fall: 30 - depth * 13 + Math.random() * 4,
      sway: 4 + Math.random() * 3,
      delay: Math.random() * -34,
    };
  });
}
