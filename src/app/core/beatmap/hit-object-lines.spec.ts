import { CONSTANT_TEMPO_OSU } from '../testing/fixtures';
import { readHitObjectLines, rewriteHitObjectLine } from './hit-object-lines';
import { parseBeatmap, parseBeatmapSource } from './parse';
import { serializeBeatmap } from './serialize';

describe('readHitObjectLines', () => {
  it('returns the original lines in object order', () => {
    expect(parseBeatmapSource(CONSTANT_TEMPO_OSU).hitObjectLines).toEqual([
      '256,192,1000,5,0,0:0:0:0:',
      '100,100,1500,2,0,L|240:100,2,140',
      '256,192,4000,12,0,5000,0:0:0:0:',
      '256,192,12000,5,0,0:0:0:0:',
    ]);
  });

  it('matches objects listed out of time order (osu-parsers sorts them)', () => {
    const text = CONSTANT_TEMPO_OSU.replace(
      '256,192,1000,5,0,0:0:0:0:\n100,100,1500,2,0,L|240:100,2,140',
      '100,100,1500,2,0,L|240:100,2,140\n256,192,1000,5,0,0:0:0:0:',
    );
    const { beatmap, hitObjectLines } = parseBeatmapSource(text);
    expect(beatmap.hitObjects.map((o) => o.startTime)).toEqual([1000, 1500, 4000, 12000]);
    expect(hitObjectLines?.[0]).toBe('256,192,1000,5,0,0:0:0:0:');
    expect(hitObjectLines?.[1]).toBe('100,100,1500,2,0,L|240:100,2,140');
  });

  it('skips comments and blank lines', () => {
    const text = CONSTANT_TEMPO_OSU.replace(
      '[HitObjects]\n',
      '[HitObjects]\n// a comment\n\n',
    ).replace('256,192,12000,5,0,0:0:0:0:', '256,192,12000,5,0,0:0:0:0: // trailing note');
    expect(parseBeatmapSource(text).hitObjectLines?.[3]).toBe('256,192,12000,5,0,0:0:0:0:');
  });

  it('skips lines that osu-parsers could not decode', () => {
    // Experimental maps use coordinates the library rejects, and junk lines like "0,0,0,0,0".
    const text = CONSTANT_TEMPO_OSU.replace(
      '256,192,4000,12',
      '99999999,5,2000,1,0,0:0:0:0:\n0,0,0,0,0\n256,192,4000,12',
    );
    const { beatmap, hitObjectLines } = parseBeatmapSource(text);
    expect(beatmap.hitObjects).toHaveLength(4);
    expect(hitObjectLines).toEqual(parseBeatmapSource(CONSTANT_TEMPO_OSU).hitObjectLines);
  });

  it('tells objects at the same time apart by position', () => {
    const text = CONSTANT_TEMPO_OSU.replace(
      '256,192,1000,5,0,0:0:0:0:',
      '10,10,1000,5,0,1:0:0:0:\n20,20,1000,1,0,2:0:0:0:',
    );
    const { beatmap, hitObjectLines } = parseBeatmapSource(text);
    expect(beatmap.hitObjects.slice(0, 2).map((o) => o.startX)).toEqual([10, 20]);
    expect(hitObjectLines?.slice(0, 2)).toEqual([
      '10,10,1000,5,0,1:0:0:0:',
      '20,20,1000,1,0,2:0:0:0:',
    ]);
  });

  it('returns null when an object has no matching line', () => {
    const beatmap = parseBeatmap(CONSTANT_TEMPO_OSU);
    const shiftedText = CONSTANT_TEMPO_OSU.replace('256,192,4000,12', '256,192,4100,12');
    expect(readHitObjectLines(shiftedText, beatmap.hitObjects)).toBeNull();
  });

  it('makes a full decode -> encode -> decode keep hitsounds exactly', () => {
    const text = CONSTANT_TEMPO_OSU.replace(
      '256,192,1000,5,0,0:0:0:0:',
      '256,192,1000,5,2,3:2:1:40:',
    ).replace(
      '100,100,1500,2,0,L|240:100,2,140',
      '100,100,1500,2,2,L|240:100,2,140,2|0|8,0:0|1:2|0:0,0:0:0:0:',
    );
    const { beatmap, hitObjectLines } = parseBeatmapSource(text);
    const again = parseBeatmapSource(serializeBeatmap(beatmap, hitObjectLines));
    expect(again.hitObjectLines).toEqual(hitObjectLines);
  });
});

describe('rewriteHitObjectLine', () => {
  it('changes only the start time of circles and sliders', () => {
    expect(rewriteHitObjectLine('256,192,1000,5,2,3:2:1:40:', { startTime: 0 })).toBe(
      '256,192,0,5,2,3:2:1:40:',
    );
    expect(
      rewriteHitObjectLine('1,2,1500,2,2,L|240:100,2,140,2|0|8,0:0|1:2|0:0,0:0:0:0:', {
        startTime: 500,
      }),
    ).toBe('1,2,500,2,2,L|240:100,2,140,2|0|8,0:0|1:2|0:0,0:0:0:0:');
  });

  it('changes the end time of spinners', () => {
    expect(
      rewriteHitObjectLine('256,192,4000,12,0,5000,0:0:0:0:', { startTime: 3000, endTime: 4000 }),
    ).toBe('256,192,3000,12,0,4000,0:0:0:0:');
  });

  it('sets the new-combo bit and keeps other type bits', () => {
    expect(rewriteHitObjectLine('1,2,100,2,0,L|3:4,1,10', { startTime: 0, newCombo: true })).toBe(
      '1,2,0,6,0,L|3:4,1,10',
    );
    expect(rewriteHitObjectLine('1,2,100,21,0,0:0:0:0:', { startTime: 0, newCombo: true })).toBe(
      '1,2,0,21,0,0:0:0:0:',
    );
  });

  it('writes whole milliseconds', () => {
    expect(rewriteHitObjectLine('1,2,100,1,0', { startTime: 99.6 })).toBe('1,2,100,1,0');
  });
});
