import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

interface Triangle {
  /** Horizontal position of the left edge, % of the host width. */
  left: number;
  /** Width in px; the height is width * sqrt(3) / 2 (equilateral). */
  size: number;
  /** Vertical position of the top edge, % of the host height. */
  top: number;
  /** One of the shade classes. */
  shade: number;
}

const SHADES = 4;

export type PatternShape = 'triangle' | 'circle';

/**
 * Static background of equilateral triangles (or circles), in the style of osu!'s buttons.
 * Place it as the first child of a `position: relative; overflow: hidden` element; it fills it.
 * Colours are shades of `--triangles-color` (defaults to the accent). Purely decorative.
 */
@Component({
  selector: 'app-triangles',
  host: { 'aria-hidden': 'true' },
  template: `
    @for (t of triangles(); track $index) {
      <span
        class="shape"
        [class]="shape() + ' shade-' + t.shade"
        [style.left.%]="t.left"
        [style.top.%]="t.top"
        [style.width.px]="t.size"
        [style.height.px]="shape() === 'circle' ? t.size : t.size * 0.866"
      ></span>
    }
  `,
  styles: `
    :host {
      position: absolute;
      inset: 0;
      overflow: hidden;
      pointer-events: none;
    }
    .shape { position: absolute; }
    .triangle { clip-path: polygon(50% 0, 100% 100%, 0 100%); }
    .circle { border-radius: 50%; }
    .shade-0 { background: color-mix(in srgb, var(--triangles-color, var(--accent)) 80%, white); }
    .shade-1 { background: color-mix(in srgb, var(--triangles-color, var(--accent)) 90%, white); }
    .shade-2 { background: color-mix(in srgb, var(--triangles-color, var(--accent)) 92%, black); }
    .shade-3 { background: color-mix(in srgb, var(--triangles-color, var(--accent)) 84%, black); }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TrianglesComponent {
  /** Number of triangles. */
  readonly count = input(14);
  /** Seed for the layout, so a given element always looks the same. */
  readonly seed = input(1);
  /** Triangles (default) or circles. */
  readonly shape = input<PatternShape>('triangle');

  protected readonly triangles = computed<Triangle[]>(() => {
    const random = mulberry32(this.seed());
    // Spread slightly past the edges so the clipped triangles fill the whole surface.
    return Array.from({ length: this.count() }, () => ({
      left: random() * 108 - 8,
      top: random() * 115 - 25,
      size: 10 + random() * 30,
      shade: Math.floor(random() * SHADES),
    }));
  });
}

/** Small seeded PRNG (mulberry32): returns numbers in [0, 1). */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
