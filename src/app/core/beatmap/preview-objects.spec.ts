import { cutBeatmap } from '../cut/cut-beatmap';
import { CONSTANT_TEMPO_OSU } from '../testing/fixtures';
import { parseBeatmap, parseBeatmapSource } from './parse';
import { serializeBeatmap } from './serialize';
import { PreviewSlider, previewObjects, reverseArrowsAt, sliderBallAt } from './preview-objects';

const withObjects = (lines: string, extra = '') =>
  CONSTANT_TEMPO_OSU.replace(/\[HitObjects\][\s\S]*$/, `${extra}\n[HitObjects]\n${lines}\n`);

describe('previewObjects', () => {
  it('lists every object with its kind, times and position', () => {
    const { objects } = previewObjects(parseBeatmap(CONSTANT_TEMPO_OSU));
    expect(objects.map((o) => [o.kind, o.startMs, o.endMs, o.x, o.y])).toEqual([
      ['circle', 1000, 1000, 256, 192],
      ['slider', 1500, 2500, 100, 100],
      ['spinner', 4000, 5000, 256, 192],
      ['circle', 12000, 12000, 256, 192],
    ]);
    const slider = objects[1] as PreviewSlider;
    expect(slider.repeats).toBe(1);
    expect(slider.path[0]).toEqual({ x: 100, y: 100 });
    expect(slider.path.at(-1)).toEqual({ x: 240, y: 100 });
  });

  it('takes the circle size from CS and the approach time from AR', () => {
    const map = previewObjects(parseBeatmap(CONSTANT_TEMPO_OSU));
    expect(map.radius).toBeCloseTo(54.4 - 4.48 * 4, 1);
    expect(map.preemptMs).toBeCloseTo(600);
    expect(map.fadeInMs).toBeCloseTo(400);
  });

  it('counts combo numbers and changes colour with each new combo', () => {
    const { objects } = previewObjects(
      parseBeatmap(withObjects('0,0,1000,5,0\n99,0,2000,1,0\n0,99,3000,5,0\n99,99,4000,1,0')),
    );
    expect(objects.map((o) => o.comboNumber)).toEqual([1, 2, 1, 2]);
    expect(objects[0].color).toBe(objects[1].color);
    expect(objects[2].color).not.toBe(objects[0].color);
  });

  it("uses vivid versions of the map's own combo colours, and replaces grey ones", () => {
    const colours = '[Colours]\nCombo1 : 200,200,200\nCombo2 : 200,150,150\n';
    const { objects } = previewObjects(
      parseBeatmap(withObjects('0,0,1000,5,0\n99,0,2000,5,0', colours)),
    );
    // Like osu!, the first combo of a map gets the second colour.
    expect(objects.map((o) => o.color)).toEqual(['hsl(0 95% 55%)', 'hsl(213 95% 54%)']);
  });

  it('stacks notes on the same spot up and to the left', () => {
    const { objects } = previewObjects(
      parseBeatmap(withObjects('200,200,1000,5,0\n200,200,1100,1,0\n200,200,1200,1,0')),
    );
    expect(objects[0].x).toBeLessThan(objects[1].x);
    expect(objects[1].x).toBeLessThan(objects[2].x);
    expect(objects[2]).toMatchObject({ x: 200, y: 200 });
  });

  it('follows the cut map: times from the audio start, at the new speed and settings', () => {
    const { beatmap } = cutBeatmap(
      parseBeatmapSource(CONSTANT_TEMPO_OSU),
      { startMs: 4000, endMs: 12_500 },
      { leadInMs: 1000, rate: 2, settings: { circleSize: 7, approachRate: 5 } },
    );
    const map = previewObjects(beatmap);
    // 1000 ms of lead-in as heard, then everything at half its length.
    expect(map.objects.map((o) => [o.startMs, o.endMs])).toEqual([
      [1000, 1500],
      [5000, 5000],
    ]);
    expect(map.radius).toBeCloseTo(54.4 - 4.48 * 7, 1);
    expect(map.preemptMs).toBeCloseTo(600);
  });

  it('does not change the beatmap', () => {
    const beatmap = parseBeatmap(CONSTANT_TEMPO_OSU);
    const before = serializeBeatmap(beatmap);
    previewObjects(beatmap);
    expect(serializeBeatmap(beatmap)).toBe(before);
  });
});

describe('slider ball and reverse arrows', () => {
  // 100 px right, then 100 px down; three passes of 1000 ms.
  const slider: PreviewSlider = {
    kind: 'slider',
    x: 0,
    y: 0,
    startMs: 1000,
    endMs: 4000,
    comboNumber: 1,
    color: '',
    trackColor: '',
    repeats: 2,
    path: [
      { x: 0, y: 0 },
      { x: 100, y: 0 },
      { x: 100, y: 100 },
    ],
  };

  it('moves the ball along the path and back at an even speed', () => {
    expect(sliderBallAt(slider, 500)).toEqual({ x: 0, y: 0 });
    expect(sliderBallAt(slider, 1250)).toEqual({ x: 50, y: 0 });
    expect(sliderBallAt(slider, 1750)).toEqual({ x: 100, y: 50 });
    expect(sliderBallAt(slider, 2000)).toEqual({ x: 100, y: 100 });
    expect(sliderBallAt(slider, 2250)).toEqual({ x: 100, y: 50 });
    expect(sliderBallAt(slider, 3000)).toEqual({ x: 0, y: 0 });
    expect(sliderBallAt(slider, 9000)).toEqual({ x: 100, y: 100 });
  });

  it('shows an arrow on an end only while the ball still turns around there', () => {
    expect(reverseArrowsAt(slider, 500)).toEqual({ head: false, tail: true });
    expect(reverseArrowsAt(slider, 1500)).toEqual({ head: true, tail: true });
    expect(reverseArrowsAt(slider, 2500)).toEqual({ head: true, tail: false });
    expect(reverseArrowsAt(slider, 3500)).toEqual({ head: false, tail: false });
    expect(reverseArrowsAt({ ...slider, repeats: 0 }, 500)).toEqual({ head: false, tail: false });
  });
});
