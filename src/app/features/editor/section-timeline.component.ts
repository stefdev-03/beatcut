import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  effect,
  ElementRef,
  inject,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { densityBins } from '../../core/beatmap/density';
import { Section } from '../../core/cut/expand-section';
import { formatClock, formatTime } from '../../core/time-format';

type DragMode = 'start' | 'end' | 'move' | 'create';

interface Drag {
  mode: DragMode;
  pointerId: number;
  /** Where the pointer went down, in px and ms. */
  downX: number;
  downMs: number;
  /** Section when the drag started. */
  origin: Section;
  moved: boolean;
}

/** Narrowest bar (CSS px) and the gap between bars. */
const MIN_BAR_WIDTH = 3;
const BAR_GAP = 1;
/** A bar never covers less time than this, so short maps read as a graph, not a barcode. */
const MIN_BIN_MS = 500;
const AXIS_HEIGHT = 22;
const HANDLE_WIDTH = 10;
const HANDLE_HEIGHT = 22;
/** Ticks are at least this far apart, in CSS px. */
const MIN_TICK_SPACING = 64;
const TICK_STEPS_MS = [1, 2, 5, 10, 15, 30, 60, 120, 300].map((s) => s * 1000);
/** Arrow keys move the whole section by this much (Shift: the big step). */
const KEY_STEP_MS = 1000;
const KEY_BIG_STEP_MS = 5000;

/**
 * Object-density graph of the whole map with the selected section on top.
 * Drag a handle to move one edge, drag inside to move the section, drag elsewhere to draw a new
 * one, or click to start the section there. With focus, the arrow keys move the section; exact
 * times are typed in the section inputs. Both share the same `section` model.
 */
@Component({
  selector: 'app-section-timeline',
  template: `
    <canvas
      #canvas
      role="img"
      [attr.aria-label]="label()"
      aria-keyshortcuts="ArrowLeft ArrowRight Shift+ArrowLeft Shift+ArrowRight Home End"
      [attr.tabindex]="disabled() ? -1 : 0"
      [style.cursor]="cursor()"
      (keydown)="onKeyDown($event)"
      (pointerdown)="onPointerDown($event)"
      (pointermove)="onPointerMove($event)"
      (pointerup)="onPointerUp($event)"
      (pointercancel)="onPointerCancel()"
      (lostpointercapture)="onPointerCancel()"
    ></canvas>
  `,
  styles: `
    :host { display: block; }
    canvas {
      display: block;
      width: 100%;
      height: 9.5rem;
      touch-action: none;
      user-select: none;
      border: 1px solid var(--border);
      border-radius: var(--radius);
      background: var(--surface);
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionTimelineComponent {
  /** Start time of every hit object (ms). */
  readonly startTimes = input.required<readonly number[]>();
  /** Length of the timeline (ms). */
  readonly durationMs = input.required<number>();
  /** The selected section; changed by dragging. */
  readonly section = model.required<Section>();
  /** The section after expansion, if objects made it wider. */
  readonly expandedSection = input<Section | null>(null);
  /** Where the practice audio starts (lead-in), in ms. */
  readonly audioStartMs = input<number | null>(null);
  readonly minSectionMs = input(250);
  readonly disabled = input(false);
  /** Every section, the edited one included; the others are drawn faintly and can be clicked. */
  readonly sections = input<readonly Section[]>([]);
  /** Index of `section` in `sections`. */
  readonly activeIndex = input(0);
  /** True once a drag starts moving the section, false when it ends. */
  readonly dragging = output<boolean>();
  /** Asks to edit another section (its index in `sections`). */
  readonly activate = output<number>();

  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  /** Canvas size in CSS px; set by a ResizeObserver. */
  private readonly size = signal({ width: 0, height: 0, ratio: 1 });
  private readonly hover = signal<DragMode | 'other' | null>(null);
  private drag: Drag | null = null;

  protected readonly cursor = computed(() => {
    if (this.disabled()) return 'default';
    switch (this.hover()) {
      case 'start':
      case 'end':
        return 'ew-resize';
      case 'move':
        return this.drag ? 'grabbing' : 'grab';
      case 'other':
        return 'pointer';
      default:
        return 'crosshair';
    }
  });

  protected readonly label = computed(() => {
    const { startMs, endMs } = this.section();
    return (
      `Object density across the map. Selected section ${formatTime(startMs)} to ${formatTime(endMs)}. ` +
      'Left and Right arrow keys move the section.'
    );
  });

  private readonly bins = computed(() => {
    const byWidth = Math.floor(this.size().width / (MIN_BAR_WIDTH + BAR_GAP));
    const byTime = Math.floor(this.durationMs() / MIN_BIN_MS);
    const count = Math.max(1, Math.min(byWidth, byTime));
    return densityBins(this.startTimes(), this.durationMs(), count);
  });

  constructor() {
    afterNextRender(() => {
      const canvas = this.canvas().nativeElement;
      const observer = new ResizeObserver(() => this.measure());
      observer.observe(canvas);
      this.measure();
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
    // Redraw whenever anything drawn changes.
    effect(() => this.draw());
  }

  private measure(): void {
    const canvas = this.canvas().nativeElement;
    const rect = canvas.getBoundingClientRect();
    this.size.set({ width: rect.width, height: rect.height, ratio: window.devicePixelRatio || 1 });
  }

  // ---- Drawing -------------------------------------------------------------------------------

  private draw(): void {
    const { width, height, ratio } = this.size();
    const bins = this.bins();
    const section = this.section();
    const expanded = this.expandedSection();
    const audioStart = this.audioStartMs();
    const duration = this.durationMs();
    const disabled = this.disabled();
    const sections = this.sections();
    const activeIndex = this.activeIndex();
    const canvas = this.canvas().nativeElement;
    if (width === 0 || height === 0) return;

    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    ctx.clearRect(0, 0, width, height);

    const colors = this.colors();
    const graphTop = 8;
    const graphBottom = height - AXIS_HEIGHT;
    const graphHeight = graphBottom - graphTop;
    const x = (ms: number) => (ms / duration) * width;
    const max = Math.max(1, ...bins);
    const binMs = duration / bins.length;
    const slot = width / bins.length;
    const barWidth = Math.max(1, slot - BAR_GAP);

    // Lead-in: the audio before the section.
    if (audioStart !== null) {
      const from = x(audioStart);
      const to = x(expanded?.startMs ?? section.startMs);
      if (to > from) {
        ctx.fillStyle = colors.gold;
        ctx.globalAlpha = 0.12;
        ctx.fillRect(from, graphTop, to - from, graphHeight);
        ctx.globalAlpha = 1;
      }
    }

    // The other sections: a faint band with thin edges.
    sections.forEach((other, i) => {
      if (i === activeIndex) return;
      const from = x(other.startMs);
      const to = x(other.endMs);
      ctx.fillStyle = colors.text;
      ctx.globalAlpha = 0.07;
      ctx.fillRect(from, 0, to - from, graphBottom);
      ctx.globalAlpha = 0.4;
      ctx.fillRect(Math.round(from), 0, 1, graphBottom);
      ctx.fillRect(Math.round(to) - 1, 0, 1, graphBottom);
      ctx.globalAlpha = 1;
    });

    // Selection background.
    const selFrom = x(section.startMs);
    const selTo = x(section.endMs);
    ctx.fillStyle = colors.accent;
    ctx.globalAlpha = 0.14;
    ctx.fillRect(selFrom, 0, selTo - selFrom, graphBottom);
    ctx.globalAlpha = 1;

    // Density bars; brighter inside the (expanded) section.
    const keepFrom = expanded?.startMs ?? section.startMs;
    const keepTo = expanded?.endMs ?? section.endMs;
    bins.forEach((count, i) => {
      if (count === 0) return;
      const binStart = i * binMs;
      const inside = binStart + binMs > keepFrom && binStart <= keepTo;
      const h = Math.max(2, (count / max) * graphHeight);
      ctx.fillStyle = inside ? colors.accent : colors.muted;
      ctx.globalAlpha = inside ? 1 : 0.45;
      ctx.fillRect(i * slot, graphBottom - h, barWidth, h);
    });
    ctx.globalAlpha = 1;

    // Expansion: where objects pushed the section wider.
    if (expanded && (expanded.startMs !== section.startMs || expanded.endMs !== section.endMs)) {
      ctx.strokeStyle = colors.gold;
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      for (const ms of [expanded.startMs, expanded.endMs]) {
        const px = Math.round(x(ms)) + 0.5;
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, graphBottom);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }

    // Selection edges and handles.
    ctx.fillStyle = disabled ? colors.muted : colors.text;
    for (const px of [selFrom, selTo]) {
      ctx.fillRect(Math.round(px) - 1, 0, 2, graphBottom);
      ctx.beginPath();
      ctx.roundRect(px - HANDLE_WIDTH / 2, (graphBottom - HANDLE_HEIGHT) / 2, HANDLE_WIDTH, HANDLE_HEIGHT, 3);
      ctx.fill();
    }
    ctx.fillStyle = colors.surface;
    for (const px of [selFrom, selTo]) {
      ctx.fillRect(Math.round(px) - 1, graphBottom / 2 - 5, 2, 10);
    }

    // Section numbers, once there is more than one.
    if (sections.length > 1) {
      ctx.font = `700 11px ${getComputedStyle(this.host.nativeElement).fontFamily}`;
      ctx.textBaseline = 'top';
      sections.forEach((s, i) => {
        ctx.fillStyle = colors.text;
        ctx.globalAlpha = i === activeIndex ? 1 : 0.6;
        ctx.fillText(String(i + 1), x(s.startMs) + 5, 4);
      });
      ctx.globalAlpha = 1;
    }

    // Time axis.
    ctx.fillStyle = colors.border;
    ctx.fillRect(0, graphBottom, width, 1);
    const step = TICK_STEPS_MS.find((s) => (s / duration) * width >= MIN_TICK_SPACING) ?? TICK_STEPS_MS.at(-1)!;
    ctx.font = `600 11px ${getComputedStyle(this.host.nativeElement).fontFamily}`;
    ctx.textBaseline = 'middle';
    // Tick marks and time labels in white, like the rest of the editor's text.
    ctx.fillStyle = colors.text;
    for (let t = 0; t <= duration; t += step) {
      const px = Math.round(x(t)) + 0.5;
      ctx.fillRect(px - 0.5, graphBottom, 1, 4);
      const text = formatClock(t);
      const w = ctx.measureText(text).width;
      ctx.fillText(text, Math.min(Math.max(px - w / 2, 2), width - w - 2), graphBottom + AXIS_HEIGHT / 2 + 1);
    }
  }

  private colors() {
    const style = getComputedStyle(this.host.nativeElement);
    const read = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
    return {
      accent: read('--accent', '#ff7ab8'),
      gold: read('--gold', '#ffcc33'),
      muted: read('--text-muted', '#b5adc2'),
      text: read('--text', '#f1eef6'),
      border: read('--border', '#2e2e2e'),
      surface: read('--surface', '#1c1c1c'),
    };
  }

  // ---- Keyboard interaction ------------------------------------------------------------------

  /**
   * Moves the whole section, keeping its length: Left/Right by 1 s (Shift: 5 s), Home/End to the
   * start/end of the map. Start and end are set exactly with the section inputs.
   */
  protected onKeyDown(event: KeyboardEvent): void {
    if (this.disabled() || event.altKey || event.ctrlKey || event.metaKey) return;
    const { startMs, endMs } = this.section();
    const length = endMs - startMs;
    const lastStart = Math.max(0, this.durationMs() - length);
    const step = event.shiftKey ? KEY_BIG_STEP_MS : KEY_STEP_MS;
    let start: number;
    switch (event.key) {
      case 'ArrowLeft':
        start = startMs - step;
        break;
      case 'ArrowRight':
        start = startMs + step;
        break;
      case 'Home':
        start = 0;
        break;
      case 'End':
        start = lastStart;
        break;
      default:
        return;
    }
    event.preventDefault();
    start = clamp(start, 0, lastStart);
    this.update(start, start + length);
  }

  // ---- Pointer interaction -------------------------------------------------------------------

  protected onPointerDown(event: PointerEvent): void {
    if (this.disabled() || event.button !== 0) return;
    const px = this.localX(event);
    const mode = this.hitTest(px, event.pointerType);
    if (mode === null) {
      const other = this.otherAt(px);
      if (other !== null) {
        this.activate.emit(other);
        event.preventDefault();
        return;
      }
    }
    this.drag = {
      mode: mode ?? 'create',
      pointerId: event.pointerId,
      downX: px,
      downMs: this.toMs(px),
      origin: this.section(),
      moved: false,
    };
    this.canvas().nativeElement.setPointerCapture(event.pointerId);
    this.hover.set(mode);
    event.preventDefault();
  }

  protected onPointerMove(event: PointerEvent): void {
    const px = this.localX(event);
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) {
      if (!this.disabled()) this.hover.set(this.hoverAt(px, event.pointerType));
      return;
    }
    if (!drag.moved && Math.abs(px - drag.downX) < 3) return;
    if (!drag.moved) this.dragging.emit(true);
    drag.moved = true;
    const ms = this.toMs(px);
    const duration = this.durationMs();
    const min = this.minSectionMs();
    const { startMs, endMs } = drag.origin;
    switch (drag.mode) {
      case 'start':
        this.update(Math.min(ms, endMs - min), endMs);
        break;
      case 'end':
        this.update(startMs, Math.max(ms, startMs + min));
        break;
      case 'move': {
        const length = endMs - startMs;
        const start = clamp(startMs + (ms - drag.downMs), 0, duration - length);
        this.update(start, start + length);
        break;
      }
      case 'create': {
        const from = Math.min(drag.downMs, ms);
        const to = Math.max(drag.downMs, ms);
        if (to - from >= min) this.update(from, to);
        break;
      }
    }
  }

  protected onPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.pointerId !== event.pointerId) return;
    this.drag = null;
    if (drag.moved) this.dragging.emit(false);
    if (!drag.moved && drag.mode === 'create') {
      // A click: start the section here and keep its length.
      const length = drag.origin.endMs - drag.origin.startMs;
      const start = clamp(drag.downMs, 0, this.durationMs() - this.minSectionMs());
      this.update(start, Math.min(this.durationMs(), start + length));
    }
    this.hover.set(this.hoverAt(this.localX(event), event.pointerType));
  }

  protected onPointerCancel(): void {
    if (this.drag?.moved) this.dragging.emit(false);
    this.drag = null;
  }

  private update(startMs: number, endMs: number): void {
    const duration = this.durationMs();
    const start = Math.round(clamp(startMs, 0, duration));
    const end = Math.round(clamp(endMs, 0, duration));
    const current = this.section();
    if (current.startMs !== start || current.endMs !== end) {
      this.section.set({ startMs: start, endMs: end });
    }
  }

  private hoverAt(px: number, pointerType: string): DragMode | 'other' | null {
    return this.hitTest(px, pointerType) ?? (this.otherAt(px) !== null ? 'other' : null);
  }

  /** Index of the section under `px` that is not being edited, or null. */
  private otherAt(px: number): number | null {
    const ms = this.toMs(px);
    const active = this.activeIndex();
    const index = this.sections().findIndex((s, i) => i !== active && ms >= s.startMs && ms <= s.endMs);
    return index < 0 ? null : index;
  }

  private hitTest(px: number, pointerType: string): DragMode | null {
    const { startMs, endMs } = this.section();
    const startX = this.toPx(startMs);
    const endX = this.toPx(endMs);
    const tolerance = pointerType === 'touch' ? 18 : 8;
    const toStart = Math.abs(px - startX);
    const toEnd = Math.abs(px - endX);
    if (Math.min(toStart, toEnd) <= tolerance) {
      return toStart < toEnd || (toStart === toEnd && px < startX) ? 'start' : 'end';
    }
    return px > startX && px < endX ? 'move' : null;
  }

  private localX(event: PointerEvent): number {
    return event.clientX - this.canvas().nativeElement.getBoundingClientRect().left;
  }

  private toMs(px: number): number {
    const width = this.size().width || 1;
    return clamp((px / width) * this.durationMs(), 0, this.durationMs());
  }

  private toPx(ms: number): number {
    return (ms / this.durationMs()) * this.size().width;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
