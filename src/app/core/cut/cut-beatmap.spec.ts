import { Beatmap } from 'osu-classes';
import { parseBeatmap, parseBeatmapSource } from '../beatmap/parse';
import { serializeBeatmap } from '../beatmap/serialize';
import { objectEndTime } from '../beatmap/timing';
import { readSettings } from '../difficulty/apply-settings';
import { CONSTANT_TEMPO_OSU, VARIABLE_TIMING_OSU } from '../testing/fixtures';
import { CutOptions, cutBeatmap, Section, serializeCut } from './cut-beatmap';
import { CutError } from './plan-section';

const constant = () => parseBeatmapSource(CONSTANT_TEMPO_OSU);
const variable = () => parseBeatmapSource(VARIABLE_TIMING_OSU);

function cut(source: ReturnType<typeof constant>, section: Section, options?: CutOptions) {
  const result = cutBeatmap(source, section, options);
  const text = serializeCut(result);
  return { result, text, lines: text.split('\n'), reparsed: parseBeatmap(text) };
}

function sectionLines(text: string, name: string): string[] {
  const lines = text.split('\n');
  const start = lines.indexOf(`[${name}]`) + 1;
  const end = lines.findIndex((line, i) => i >= start && (line === '' || line.startsWith('[')));
  return lines.slice(start, end === -1 ? undefined : end);
}

const startTimes = (beatmap: Beatmap) => beatmap.hitObjects.map((o) => o.startTime);
const endTimes = (beatmap: Beatmap) => beatmap.hitObjects.map((o) => objectEndTime(beatmap, o));

describe('cutBeatmap — constant tempo', () => {
  // Section 3000-13000 with a 2000 ms lead-in: audio starts at 1000, everything moves by -1000.
  const { result, text, reparsed } = cut(constant(), { startMs: 3000, endMs: 13000 });

  it('chooses the audio window from the lead-in and tail', () => {
    expect(result.audioStartMs).toBe(1000);
    expect(result.audioEndMs).toBe(14000);
    expect(result.expanded).toBe(false);
    expect(result.objectCount).toBe(2);
  });

  it('keeps and shifts the objects inside the section', () => {
    expect(startTimes(reparsed)).toEqual([3000, 11000]);
    expect(endTimes(reparsed)).toEqual([4000, 11000]);
    expect(sectionLines(text, 'HitObjects')).toEqual([
      '256,192,3000,12,0,4000,0:0:0:0:',
      '256,192,11000,5,0,0:0:0:0:',
    ]);
  });

  it('shifts breaks, preview time and bookmarks', () => {
    expect(reparsed.events.breaks.map((b) => [b.startTime, b.endTime])).toEqual([[5000, 10000]]);
    expect(reparsed.general.previewTime).toBe(4000);
    expect(reparsed.editor.bookmarks).toEqual([0, 5000]);
  });

  it('keeps the red point when it sits in the lead-in', () => {
    expect(sectionLines(text, 'TimingPoints')).toEqual(['0,500,4,2,0,60,1,0']);
  });

  it('drops breaks, preview and bookmarks outside the window', () => {
    // Section 11500-12500: audio 9500-13500. The break (6000-11000) is outside the section.
    const { reparsed: late } = cut(constant(), { startMs: 11500, endMs: 12500 });
    expect(late.events.breaks).toEqual([]);
    expect(late.general.previewTime).toBe(0);
    expect(late.editor.bookmarks).toEqual([]);
  });

  it('clamps the audio window to the song', () => {
    const early = cutBeatmap(constant(), { startMs: 500, endMs: 1200 }, { songLengthMs: 1800 });
    expect(early.audioStartMs).toBe(0);
    expect(early.audioEndMs).toBe(1800);
  });
});

describe('cutBeatmap — section expansion', () => {
  it('grows a section that starts mid-slider and ends mid-spinner', () => {
    // Slider 1500-2500, spinner 4000-5000.
    const { result, reparsed } = cut(constant(), { startMs: 2000, endMs: 4500 }, { leadInMs: 300 });
    expect(result.requestedSection).toEqual({ startMs: 2000, endMs: 4500 });
    expect(result.section).toEqual({ startMs: 1500, endMs: 5000 });
    expect(result.expanded).toBe(true);
    expect(result.audioStartMs).toBe(1200);
    expect(startTimes(reparsed)).toEqual([300, 2800]);
    expect(endTimes(reparsed)).toEqual([1300, 3800]);
  });
});

describe('cutBeatmap — timing carry-over', () => {
  it('places the first red point on the original beat grid after a tempo change', () => {
    // Red at 6000 (400 ms, 3/4). Lead-in 500 -> audio starts at 6500.
    // Bar lines (every 1200 ms) at 7200 would be after the slider at 7000, so use the beat grid: 6800.
    // The audio runs to 9000 (section end + 1000 ms tail), so the red + green at 9000 are kept too.
    const { result, text, reparsed } = cut(
      variable(),
      { startMs: 7000, endMs: 8000 },
      { leadInMs: 500 },
    );
    expect(result.audioStartMs).toBe(6500);
    expect(result.audioEndMs).toBe(9000);
    expect(sectionLines(text, 'TimingPoints')).toEqual([
      '300,400,3,2,0,60,1,0',
      '2500,300,4,2,0,60,1,0',
      '2500,-200,4,2,0,60,0,0',
    ]);
    expect(startTimes(reparsed)).toEqual([500]);
    expect(endTimes(reparsed)[0]).toBeCloseTo(1300);
  });

  it('prefers a bar line when it is not after the first object', () => {
    // Red at 1000 (500 ms, 4/4). Audio starts at 9500; next bar line is 11000, before the circle at 12000.
    const { text, result } = cut(constant(), { startMs: 11500, endMs: 12500 });
    expect(result.audioStartMs).toBe(9500);
    expect(sectionLines(text, 'TimingPoints')).toEqual(['1500,500,4,2,0,60,1,0']);
  });

  it('carries the slider speed and kiai active before the cut, after the red point', () => {
    // Green SV x2 + kiai at 3000. Audio starts at 3500, which is on the beat grid.
    const { text, reparsed } = cut(variable(), { startMs: 4000, endMs: 4500 }, { leadInMs: 500 });
    expect(sectionLines(text, 'TimingPoints')).toEqual([
      '0,500,4,2,0,60,1,1',
      '0,-50,4,2,0,60,0,1',
    ]);
    expect(startTimes(reparsed)).toEqual([500]);
    expect(endTimes(reparsed)[0]).toBeCloseTo(750);
  });

  it('keeps and shifts several tempo and SV changes inside the section', () => {
    const { text, reparsed, result } = cut(
      variable(),
      { startMs: 2000, endMs: 11000 },
      { leadInMs: 1000 },
    );
    expect(result.audioStartMs).toBe(1000);
    expect(sectionLines(text, 'TimingPoints')).toEqual([
      '0,500,4,2,0,60,1,0',
      '2000,-50,4,2,0,60,0,1',
      '5000,400,3,2,0,60,1,0',
      '8000,300,4,2,0,60,1,0',
      '8000,-200,4,2,0,60,0,0',
    ]);
    const ends = endTimes(reparsed);
    [1500, 3250, 6800, 9100, 10000].forEach((end, i) => expect(ends[i]).toBeCloseTo(end));
  });

  it('keeps every object in sync: new end time = original end time - audio start', () => {
    const source = variable();
    for (const [startMs, endMs, leadInMs] of [
      [2000, 3000, 2000],
      [4000, 4500, 700],
      [6900, 9600, 250],
      [9400, 11000, 3000],
    ]) {
      const { result, reparsed } = cut(source, { startMs, endMs }, { leadInMs });
      const originalEnds = source.beatmap.hitObjects
        .filter((o) => o.startTime >= result.section.startMs && o.startTime <= result.section.endMs)
        .map((o) => objectEndTime(source.beatmap, o) - result.audioStartMs);
      const label = `section ${startMs}-${endMs}`;
      expect(endTimes(reparsed).length, label).toBe(originalEnds.length);
      endTimes(reparsed).forEach((end, i) => expect(end, label).toBeCloseTo(originalEnds[i]));
      // The library's own slider end times (recalculated on the new timing) agree too.
      result.beatmap.hitObjects.forEach((o, i) =>
        expect(objectEndTime(result.beatmap, o), label).toBeCloseTo(originalEnds[i]),
      );
    }
  });
});

describe('cutBeatmap — playback rate', () => {
  // Section 3500-13000 at 2x with a 1000 ms lead-in: the lead-in covers 2000 ms of the song, so
  // the audio starts at 1500, and every time becomes (t - 1500) / 2.
  const { result, text, lines, reparsed } = cut(
    constant(),
    { startMs: 3500, endMs: 13000 },
    { leadInMs: 1000, rate: 2 },
  );

  it('keeps lead-in and tail as long in game as asked', () => {
    expect(result.rate).toBe(2);
    expect(result.audioStartMs).toBe(1500);
    // The 1000 ms tail covers 2000 ms of the song.
    expect(result.audioEndMs).toBe(15000);
  });

  it('divides object, break, preview and bookmark times by the rate', () => {
    expect(sectionLines(text, 'HitObjects')).toEqual([
      '256,192,1250,12,0,1750,0:0:0:0:',
      '256,192,5250,5,0,0:0:0:0:',
    ]);
    expect(reparsed.events.breaks.map((b) => [b.startTime, b.endTime])).toEqual([[2250, 4750]]);
    expect(reparsed.general.previewTime).toBe(1750);
    expect(reparsed.editor.bookmarks).toEqual([2250]);
  });

  it('divides beat lengths by the rate and keeps the beat grid', () => {
    // Original bar line at 3000 (from the red point at 1000, 4 x 500 ms) -> 750, 250 ms per beat.
    expect(sectionLines(text, 'TimingPoints')).toEqual(['750,250,4,2,0,60,1,0']);
  });

  it('converts AR and OD for the rate, clamped to 10, and keeps CS and HP', () => {
    expect(readSettings(reparsed.difficulty)).toEqual({
      approachRate: 10,
      circleSize: 4,
      overallDifficulty: 10,
      drainRate: 5,
    });
    const slower = cutBeatmap(constant(), { startMs: 3500, endMs: 13000 }, { rate: 0.75, settings: { circleSize: 5 } });
    // AR 9 = 600 ms -> 800 ms = AR 7.7; OD 8 = 32 ms -> 42.67 ms = OD 6.2.
    expect(readSettings(slower.beatmap.difficulty)).toEqual({
      approachRate: 7.7,
      circleSize: 5,
      overallDifficulty: 6.2,
      drainRate: 5,
    });
  });

  it('puts the rate in the difficulty name', () => {
    expect(lines).toContain('Version:Hard [Practice 00:03–00:13 2x]');
    const labelled = cutBeatmap(constant(), { startMs: 3500, endMs: 13000 }, { rate: 0.75, versionLabel: 'CS5' });
    expect(labelled.beatmap.metadata.version).toBe('Hard [Practice 00:03–00:13 0.75x CS5]');
  });

  it('keeps every object in sync with tempo and SV changes: new end = (end - audio start) / rate', () => {
    const source = variable();
    for (const rate of [0.5, 0.85, 1.3, 2]) {
      for (const [startMs, endMs] of [
        [2000, 3000],
        [6900, 9600],
        [4000, 11000],
      ]) {
        const { result, reparsed } = cut(source, { startMs, endMs }, { leadInMs: 1000, rate });
        const expected = source.beatmap.hitObjects
          .filter((o) => o.startTime >= result.section.startMs && o.startTime <= result.section.endMs)
          .map((o) => (objectEndTime(source.beatmap, o) - result.audioStartMs) / rate);
        const label = `${rate}x section ${startMs}-${endMs}`;
        const ends = endTimes(reparsed);
        expect(ends.length, label).toBe(expected.length);
        // Times are whole milliseconds, so each may be off by up to 1 ms.
        ends.forEach((end, i) => expect(Math.abs(end - expected[i]), label).toBeLessThanOrEqual(1));
      }
    }
  });

  it('rejects rates that are not positive', () => {
    expect(() => cutBeatmap(constant(), { startMs: 3500, endMs: 13000 }, { rate: 0 })).toThrow(RangeError);
  });
});

describe('cutBeatmap — map cleanup', () => {
  const source = constant();
  const before = serializeBeatmap(source.beatmap, source.hitObjectLines);
  const { result, text, reparsed } = cut(source, { startMs: 3000, endMs: 13000 });

  it('sets the new-combo bit on the first kept object', () => {
    const { reparsed: fromSlider, text: sliderText } = cut(
      variable(),
      { startMs: 4000, endMs: 4500 },
      { leadInMs: 500 },
    );
    expect(fromSlider.hitObjects[0].hitType & 4).toBe(4);
    expect(sectionLines(sliderText, 'HitObjects')[0]).toBe('100,100,500,6,0,L|240:100,1,140');
  });

  it('removes the storyboard and video but keeps the background', () => {
    expect(text).not.toMatch(/^Video,/m);
    expect(text).not.toContain('video.mp4');
    expect(result.beatmap.events.storyboard).toBeNull();
    expect(reparsed.events.backgroundPath).toBe('bg.jpg');
  });

  it('rewrites metadata so the export cannot overwrite the original', () => {
    expect(reparsed.metadata.version).toBe('Hard [Practice 00:03–00:13]');
    expect(reparsed.metadata.beatmapId).toBe(0);
    expect(reparsed.metadata.beatmapSetId).toBe(-1);
    expect(reparsed.metadata.tags).toEqual(['test', 'fixture', 'practice']);
    expect(reparsed.general.audioFilename).toBe('practice.wav');
    expect(reparsed.metadata.title).toBe('Test Song');
  });

  it('does not change the source beatmap', () => {
    expect(serializeBeatmap(source.beatmap, source.hitObjectLines)).toBe(before);
    expect(source.beatmap.metadata.version).toBe('Hard');
    expect(source.beatmap.hitObjects[0].startTime).toBe(1000);
  });

  it('applies clamped difficulty settings', () => {
    const { reparsed: tuned, lines } = cut(
      constant(),
      { startMs: 3000, endMs: 13000 },
      { settings: { approachRate: 11, circleSize: -1, overallDifficulty: 7.25 } },
    );
    expect(readSettings(tuned.difficulty)).toEqual({
      approachRate: 10,
      circleSize: 0,
      overallDifficulty: 7.3,
      drainRate: 5,
    });
    expect(lines).toContain('OverallDifficulty:7.3');
  });
});

describe('cutBeatmap — hitsounds', () => {
  const withHitsounds = CONSTANT_TEMPO_OSU.replace(
    '100,100,1500,2,0,L|240:100,2,140',
    '100,100,1500,2,2,L|240:100,2,140,2|0|8,0:0|1:2|0:0,0:0:0:0:',
  ).replace('256,192,12000,5,0,0:0:0:0:', '256,192,12000,5,2,3:2:1:40:');

  it('keeps every hitsound setting of the original lines', () => {
    const { text } = cut(
      parseBeatmapSource(withHitsounds),
      { startMs: 1000, endMs: 13000 },
      { leadInMs: 0 },
    );
    expect(sectionLines(text, 'HitObjects')).toEqual([
      '256,192,0,5,0,0:0:0:0:',
      '100,100,500,2,2,L|240:100,2,140,2|0|8,0:0|1:2|0:0,0:0:0:0:',
      '256,192,3000,12,0,4000,0:0:0:0:',
      '256,192,11000,5,2,3:2:1:40:',
    ]);
  });

  it('keeps custom sample indexes on timing points', () => {
    const custom = withHitsounds.replace('1000,500,4,2,0,60,1,0', '1000,500,4,2,3,60,1,0');
    const { text } = cut(parseBeatmapSource(custom), { startMs: 11500, endMs: 12500 });
    expect(sectionLines(text, 'TimingPoints')).toEqual(['1500,500,4,2,3,60,1,0']);
  });
});

describe('cutBeatmap — old file formats', () => {
  it("adds osu!'s 24 ms offset for v4 files and writes v14", () => {
    const v4 = parseBeatmapSource(
      CONSTANT_TEMPO_OSU.replace('osu file format v14', 'osu file format v4'),
    );
    const { result, text, reparsed } = cut(v4, { startMs: 3000, endMs: 13000 });
    expect(result.audioStartMs).toBe(1000);
    expect(text.startsWith('osu file format v14')).toBe(true);
    expect(startTimes(reparsed)).toEqual([3024, 11024]);
    expect(sectionLines(text, 'TimingPoints')).toEqual(['24,500,4,2,0,60,1,0']);
    expect(reparsed.events.breaks.map((b) => [b.startTime, b.endTime])).toEqual([[5024, 10024]]);
  });
});

describe('cutBeatmap — errors', () => {
  const codeOf = (fn: () => unknown) => {
    try {
      fn();
    } catch (error) {
      return error instanceof CutError ? error.code : 'other';
    }
    return 'none';
  };

  it('rejects an empty or reversed section', () => {
    expect(codeOf(() => cutBeatmap(constant(), { startMs: 5000, endMs: 5000 }))).toBe(
      'invalid-section',
    );
    expect(codeOf(() => cutBeatmap(constant(), { startMs: 5000, endMs: 4000 }))).toBe(
      'invalid-section',
    );
    expect(codeOf(() => cutBeatmap(constant(), { startMs: Number.NaN, endMs: 4000 }))).toBe(
      'invalid-section',
    );
  });

  it('rejects a section without objects', () => {
    expect(codeOf(() => cutBeatmap(constant(), { startMs: 6000, endMs: 11000 }))).toBe(
      'empty-section',
    );
  });

  it('rejects a map without timing points', () => {
    const noTiming = CONSTANT_TEMPO_OSU.replace('1000,500,4,2,0,60,1,0', '');
    expect(
      codeOf(() => cutBeatmap(parseBeatmapSource(noTiming), { startMs: 0, endMs: 2000 })),
    ).toBe('no-timing');
  });
});
