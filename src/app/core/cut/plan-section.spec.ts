import { parseBeatmap, parseBeatmapSource } from '../beatmap/parse';
import { CONSTANT_TEMPO_OSU } from '../testing/fixtures';
import { cutBeatmap } from './cut-beatmap';
import { CutError, densestWindow, objectSpans, planSection } from './plan-section';

// Objects: circle 1000, slider 1500 (2 slides -> ends 2500), spinner 4000-5000, circle 12000.
const spans = objectSpans(parseBeatmap(CONSTANT_TEMPO_OSU));

describe('objectSpans', () => {
  it('lists the start and end time of every object', () => {
    expect(spans).toEqual([
      { startTime: 1000, endTime: 1000 },
      { startTime: 1500, endTime: 2500 },
      { startTime: 4000, endTime: 5000 },
      { startTime: 12000, endTime: 12000 },
    ]);
  });
});

describe('planSection', () => {
  it('finds the objects and audio window of a section', () => {
    const plan = planSection(spans, { startMs: 3000, endMs: 13000 }, { leadInMs: 2000, tailMs: 1000 });
    expect(plan.keptIndexes).toEqual([2, 3]);
    expect(plan.objectCount).toBe(2);
    expect(plan.expanded).toBe(false);
    expect(plan).toMatchObject({ firstObjectMs: 4000, lastObjectEndMs: 12000, audioStartMs: 1000, audioEndMs: 14000 });
  });

  it('expands a section that cuts a slider or spinner in half', () => {
    const plan = planSection(spans, { startMs: 2000, endMs: 4500 });
    expect(plan.section).toEqual({ startMs: 1500, endMs: 5000 });
    expect(plan.expanded).toBe(true);
    expect(plan.requestedSection).toEqual({ startMs: 2000, endMs: 4500 });
  });

  it('clamps the audio window to the song length and to 0', () => {
    const plan = planSection(spans, { startMs: 500, endMs: 12500 }, { songLengthMs: 12600 });
    expect(plan.audioStartMs).toBe(0);
    expect(plan.audioEndMs).toBe(12600);
  });

  it('agrees with cutBeatmap', () => {
    const section = { startMs: 2000, endMs: 4500 };
    const plan = planSection(spans, section, { leadInMs: 700 });
    const cut = cutBeatmap(parseBeatmapSource(CONSTANT_TEMPO_OSU), section, { leadInMs: 700 });
    expect(cut).toMatchObject({
      section: plan.section,
      expanded: plan.expanded,
      audioStartMs: plan.audioStartMs,
      audioEndMs: plan.audioEndMs,
      objectCount: plan.objectCount,
    });
  });

  it.each([
    [{ startMs: 5000, endMs: 5000 }, 'invalid-section'],
    [{ startMs: 6000, endMs: 5000 }, 'invalid-section'],
    [{ startMs: Number.NaN, endMs: 5000 }, 'invalid-section'],
    [{ startMs: 6000, endMs: 11000 }, 'empty-section'],
  ])('rejects %o with %s', (section, code) => {
    expect(() => planSection(spans, section)).toThrow(CutError);
    try {
      planSection(spans, section);
    } catch (error) {
      expect((error as CutError).code).toBe(code);
    }
  });
});

describe('densestWindow', () => {
  it('picks the window with the most object starts, starting at an object', () => {
    expect(densestWindow([0, 10_000, 11_000, 12_000, 13_000, 40_000], 5000)).toEqual({
      startMs: 10_000,
      endMs: 15_000,
    });
  });

  it('prefers the earliest window on a tie and ignores order', () => {
    expect(densestWindow([30_000, 0, 1000, 31_000], 5000)).toEqual({ startMs: 0, endMs: 5000 });
  });

  it('returns null without objects', () => {
    expect(densestWindow([], 5000)).toBeNull();
  });
});
