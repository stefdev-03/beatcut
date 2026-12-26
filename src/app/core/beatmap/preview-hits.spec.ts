import { CONSTANT_TEMPO_OSU } from '../testing/fixtures';
import { parseBeatmap } from './parse';
import { previewHits } from './preview-hits';

const withObjects = (lines: string) =>
  parseBeatmap(CONSTANT_TEMPO_OSU.replace(/\[HitObjects\][\s\S]*$/, `[HitObjects]\n${lines}\n`));

describe('previewHits', () => {
  it('plays on circles, slider starts, turns and ends, and spinner ends', () => {
    const hits = previewHits(parseBeatmap(CONSTANT_TEMPO_OSU));
    expect(hits.map((hit) => hit.timeMs)).toEqual([1000, 1500, 2000, 2500, 5000, 12000]);
  });

  it('adds whistle, finish and clap to the normal sound', () => {
    const hits = previewHits(
      withObjects('0,0,1000,5,0\n0,0,2000,1,2\n0,0,3000,1,4\n0,0,4000,1,8\n0,0,5000,1,14'),
    );
    expect(hits.map((hit) => hit.sounds)).toEqual([
      ['normal'],
      ['normal', 'whistle'],
      ['normal', 'finish'],
      ['normal', 'clap'],
      ['normal', 'whistle', 'finish', 'clap'],
    ]);
  });

  it('gives each slider edge its own sounds', () => {
    const hits = previewHits(withObjects('100,100,1500,6,0,L|240:100,2,140,2|0|8,0:0|0:0|0:0'));
    expect(hits.map((hit) => hit.sounds)).toEqual([
      ['normal', 'whistle'],
      ['normal'],
      ['normal', 'clap'],
    ]);
  });

  it("uses the note's own volume, else the timing point's, and never goes silent", () => {
    const hits = previewHits(
      withObjects('0,0,1000,5,0,0:0:0:0:\n0,0,2000,1,0,0:0:0:30:\n0,0,3000,1,0,0:0:0:2:'),
    );
    expect(hits.map((hit) => hit.volume)).toEqual([0.6, 0.3, 0.08]);
  });
});
