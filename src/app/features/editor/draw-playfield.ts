import {
  Point,
  PreviewMap,
  PreviewObject,
  PreviewSlider,
  reverseArrowsAt,
  sliderBallAt,
} from '../../core/beatmap/preview-objects';

const PLAYFIELD_WIDTH = 512;
const PLAYFIELD_HEIGHT = 384;
/** Room around the playfield for circles on its edge, in playfield px. */
const MARGIN = 48;
/** Fades in faster than osu!, so notes spend more time in their full colour. */
const FADE_IN_SHARE = 0.5;
/** How long an object takes to disappear after it ends. */
const FADE_OUT_MS = 200;
const SPINNER_RADIUS = 180;
const FULL_TURN = Math.PI * 2;
/** Share of the radius inside the white border. */
const INNER = 0.88;

/** Draws the objects on screen at `timeMs`, scaled to fit the canvas and centred. */
export function drawPlayfield(
  context: CanvasRenderingContext2D,
  layer: CanvasRenderingContext2D,
  map: PreviewMap | null,
  timeMs: number,
): void {
  const { width, height } = context.canvas;
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.globalAlpha = 1;
  context.clearRect(0, 0, width, height);
  const scale = Math.min(
    width / (PLAYFIELD_WIDTH + MARGIN * 2),
    height / (PLAYFIELD_HEIGHT + MARGIN * 2),
  );
  const left = (width - PLAYFIELD_WIDTH * scale) / 2;
  const top = (height - PLAYFIELD_HEIGHT * scale) / 2;
  context.setTransform(scale, 0, 0, scale, left, top);
  if (!map) return;

  // Later objects go underneath earlier ones.
  for (let i = map.objects.length - 1; i >= 0; i--) {
    const object = map.objects[i];
    const alpha = opacityAt(object, map, timeMs);
    if (alpha <= 0) continue;
    if (object.kind === 'slider' && alpha < 1) {
      // Overlapping strokes would show through each other, so fade the finished slider instead.
      layer.setTransform(1, 0, 0, 1, 0, 0);
      layer.clearRect(0, 0, width, height);
      layer.setTransform(scale, 0, 0, scale, left, top);
      drawObject(layer, object, map, timeMs);
      context.save();
      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalAlpha = alpha;
      context.drawImage(layer.canvas, 0, 0);
      context.restore();
    } else {
      context.globalAlpha = alpha;
      drawObject(context, object, map, timeMs);
    }
  }
}

function opacityAt(object: PreviewObject, map: PreviewMap, timeMs: number): number {
  if (timeMs > object.endMs) return 1 - (timeMs - object.endMs) / FADE_OUT_MS;
  return Math.min(1, (timeMs - (object.startMs - map.preemptMs)) / (map.fadeInMs * FADE_IN_SHARE));
}

function drawObject(
  context: CanvasRenderingContext2D,
  object: PreviewObject,
  map: PreviewMap,
  timeMs: number,
): void {
  if (object.kind === 'spinner') {
    drawSpinner(context, object, timeMs);
    return;
  }
  const { radius } = map;
  if (object.kind === 'slider') drawSlider(context, object, radius, timeMs);
  const untilHit = object.startMs - timeMs;
  if (untilHit > 0) {
    drawNote(context, object, radius);
    const approach = radius * (1 + (3 * untilHit) / map.preemptMs);
    ring(context, object, approach, 4, object.color);
  } else if (object.kind === 'circle') {
    drawNote(context, object, radius * (1 + (0.3 * -untilHit) / FADE_OUT_MS));
  }
}

function drawNote(context: CanvasRenderingContext2D, object: PreviewObject, radius: number): void {
  disc(context, object, radius, '#fff');
  disc(context, object, radius * INNER, object.color);
  context.fillStyle = '#fff';
  context.font = `600 ${radius * 0.9}px 'Raleway Variable', sans-serif`;
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(String(object.comboNumber), object.x, object.y);
}

function drawSlider(
  context: CanvasRenderingContext2D,
  slider: PreviewSlider,
  radius: number,
  timeMs: number,
): void {
  line(context, slider.path, radius * 2, '#fff');
  line(context, slider.path, radius * 2 * INNER, slider.trackColor);
  const arrows = reverseArrowsAt(slider, timeMs);
  if (arrows.tail) drawArrow(context, [...slider.path].reverse(), radius);
  if (arrows.head) drawArrow(context, slider.path, radius);
  if (timeMs >= slider.startMs && timeMs <= slider.endMs) {
    const ball = sliderBallAt(slider, timeMs);
    disc(context, ball, radius * 0.85, slider.color);
    ring(context, ball, radius * 1.5, 4, '#ffbf00');
  }
}

/** A chevron on the first point of `path`, pointing along it. */
function drawArrow(
  context: CanvasRenderingContext2D,
  path: readonly Point[],
  radius: number,
): void {
  const [end] = path;
  // Skip points too close to the end to give a direction.
  const next = path.find((point) => Math.hypot(point.x - end.x, point.y - end.y) > radius / 4);
  if (!next) return;
  const angle = Math.atan2(next.y - end.y, next.x - end.x);
  const size = radius * 0.4;
  const at = (forward: number, side: number): Point => ({
    x: end.x + Math.cos(angle) * forward - Math.sin(angle) * side,
    y: end.y + Math.sin(angle) * forward + Math.cos(angle) * side,
  });
  line(
    context,
    [at(-size / 2, -size), at(size / 2, 0), at(-size / 2, size)],
    radius * 0.18,
    '#fff',
  );
}

/** A blue ring closes in on the centre and reaches it when the spinner ends. */
function drawSpinner(
  context: CanvasRenderingContext2D,
  spinner: PreviewObject,
  timeMs: number,
): void {
  const centre = { x: PLAYFIELD_WIDTH / 2, y: PLAYFIELD_HEIGHT / 2 };
  const left = (spinner.endMs - timeMs) / Math.max(1, spinner.endMs - spinner.startMs);
  ring(context, centre, SPINNER_RADIUS, 4, '#fff');
  if (left > 0) ring(context, centre, SPINNER_RADIUS * Math.min(1, left), 5, '#4a8fe0');
  ring(context, centre, 7, 4, '#fff');
}

function disc(
  context: CanvasRenderingContext2D,
  { x, y }: Point,
  radius: number,
  color: string,
): void {
  context.beginPath();
  context.arc(x, y, radius, 0, FULL_TURN);
  context.fillStyle = color;
  context.fill();
}

function ring(
  context: CanvasRenderingContext2D,
  { x, y }: Point,
  radius: number,
  width: number,
  color: string,
): void {
  context.beginPath();
  context.arc(x, y, radius, 0, FULL_TURN);
  context.lineWidth = width;
  context.strokeStyle = color;
  context.stroke();
}

function line(
  context: CanvasRenderingContext2D,
  path: readonly Point[],
  width: number,
  color: string,
): void {
  context.beginPath();
  path.forEach(({ x, y }, i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
  context.lineWidth = width;
  context.lineCap = 'round';
  context.lineJoin = 'round';
  context.strokeStyle = color;
  context.stroke();
}
