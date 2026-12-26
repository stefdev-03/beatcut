import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { PreviewMap } from '../../core/beatmap/preview-objects';
import { drawPlayfield } from './draw-playfield';

/** The map's objects on the osu! playfield at one moment, like in the osu! editor. */
@Component({
  selector: 'app-object-preview',
  template: `<canvas #canvas role="img" aria-label="Map objects at the preview position"></canvas>`,
  styles: `
    :host {
      display: block;
    }
    canvas {
      display: block;
      width: 100%;
      height: clamp(15rem, 45vw, 24rem);
      border-radius: var(--radius);
      background: #000;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ObjectPreviewComponent {
  readonly map = input.required<PreviewMap | null>();
  /** Moment to show, in the map's own time. */
  readonly positionMs = input.required<number>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly destroyRef = inject(DestroyRef);
  /** Canvas size in device px; set by a ResizeObserver. */
  private readonly size = signal(
    { width: 0, height: 0 },
    { equal: (a, b) => a.width === b.width && a.height === b.height },
  );
  /** Off-screen canvas for fading sliders. */
  private layer: CanvasRenderingContext2D | null = null;

  constructor() {
    afterNextRender(() => {
      const canvas = this.canvas().nativeElement;
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(canvas);
      this.measure();
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
    effect(() => this.draw());
  }

  private measure(): void {
    const { clientWidth, clientHeight } = this.canvas().nativeElement;
    const ratio = window.devicePixelRatio || 1;
    this.size.set({
      width: Math.round(clientWidth * ratio),
      height: Math.round(clientHeight * ratio),
    });
  }

  private draw(): void {
    const map = this.map();
    const positionMs = this.positionMs();
    const { width, height } = this.size();
    if (width === 0 || height === 0) return;
    const canvas = this.canvas().nativeElement;
    const context = canvas.getContext('2d');
    this.layer ??= document.createElement('canvas').getContext('2d');
    if (!context || !this.layer) return;
    for (const target of [canvas, this.layer.canvas]) {
      if (target.width !== width) target.width = width;
      if (target.height !== height) target.height = height;
    }
    drawPlayfield(context, this.layer, map, positionMs);
  }
}
