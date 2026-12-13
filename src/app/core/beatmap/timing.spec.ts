import { CONSTANT_TEMPO_OSU, VARIABLE_TIMING_OSU } from '../testing/fixtures';
import { parseBeatmap } from './parse';
import {
  activeGreenPoint,
  activeRedPoint,
  beatLengthAt,
  isSlider,
  isSpinner,
  lastObjectEndTime,
  objectEndTime,
  sliderDuration,
  sliderVelocityAt,
} from './timing';

describe('timing', () => {
  const constant = parseBeatmap(CONSTANT_TEMPO_OSU);
  const variable = parseBeatmap(VARIABLE_TIMING_OSU);

  describe('activeRedPoint', () => {
    it('uses the first red point before it starts', () => {
      expect(activeRedPoint(variable.controlPoints, 0)?.startTime).toBe(1000);
    });

    it('finds the latest red point at or before t', () => {
      const at = (t: number) => activeRedPoint(variable.controlPoints, t)?.startTime;
      expect(at(1000)).toBe(1000);
      expect(at(5999)).toBe(1000);
      expect(at(6000)).toBe(6000);
      expect(at(8999)).toBe(6000);
      expect(at(20000)).toBe(9000);
    });

    it('exposes tempo and meter', () => {
      const red = activeRedPoint(variable.controlPoints, 7000);
      expect(red?.beatLength).toBe(400);
      expect(red?.timeSignature).toBe(3);
      expect(beatLengthAt(variable.controlPoints, 9500)).toBe(300);
    });
  });

  describe('activeGreenPoint / sliderVelocityAt', () => {
    const sv = (t: number) => sliderVelocityAt(variable.controlPoints, t);

    it('is 1 before any green point', () => {
      expect(activeGreenPoint(variable.controlPoints, 2000)).toBeNull();
      expect(sv(2000)).toBe(1);
    });

    it('applies a green point from its time on', () => {
      expect(sv(2999)).toBe(1);
      expect(sv(3000)).toBe(2);
      expect(sv(5999)).toBe(2);
    });

    it('resets to 1 at a later red point', () => {
      expect(sv(6000)).toBe(1);
      expect(sv(8000)).toBe(1);
    });

    it('applies a green point at the same time as a red point', () => {
      expect(sv(9000)).toBe(0.5);
      expect(sv(12000)).toBe(0.5);
    });

    it('is 1 for a map with no green points', () => {
      expect(sliderVelocityAt(constant.controlPoints, 5000)).toBe(1);
    });
  });

  describe('sliderDuration', () => {
    it('follows length / (SliderMultiplier * 100 * SV) * beatLength * slides', () => {
      expect(
        sliderDuration({
          length: 140,
          slides: 2,
          sliderMultiplier: 1.4,
          beatLength: 500,
          sliderVelocity: 1,
        }),
      ).toBe(1000);
      expect(
        sliderDuration({
          length: 210,
          slides: 1,
          sliderMultiplier: 1.4,
          beatLength: 400,
          sliderVelocity: 1.5,
        }),
      ).toBeCloseTo(400);
    });
  });

  describe('objectEndTime', () => {
    it('handles circles, sliders and spinners in a constant-tempo map', () => {
      const [circle, slider, spinner, last] = constant.hitObjects;
      expect(isSlider(slider)).toBe(true);
      expect(isSpinner(spinner)).toBe(true);
      expect(objectEndTime(constant, circle)).toBe(1000);
      expect(objectEndTime(constant, slider)).toBe(2500);
      expect(objectEndTime(constant, spinner)).toBe(5000);
      expect(objectEndTime(constant, last)).toBe(12000);
      expect(lastObjectEndTime(constant)).toBe(12000);
    });

    it('uses the tempo and SV active at the slider start', () => {
      const ends = variable.hitObjects.map((object) => objectEndTime(variable, object));
      expect(ends[0]).toBeCloseTo(2500);
      expect(ends[1]).toBeCloseTo(4250);
      expect(ends[2]).toBeCloseTo(7800);
      expect(ends[3]).toBeCloseTo(10100);
      expect(ends[4]).toBe(11000);
    });

    it('agrees with the end times osu-parsers calculates', () => {
      for (const beatmap of [constant, variable]) {
        for (const object of beatmap.hitObjects.filter(isSlider)) {
          expect(objectEndTime(beatmap, object)).toBeCloseTo(object.endTime, 6);
        }
      }
    });
  });
});
