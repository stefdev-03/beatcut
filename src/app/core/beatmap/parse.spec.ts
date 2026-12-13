import { Beatmap, HitObject } from 'osu-classes';
import { CONSTANT_TEMPO_OSU, VARIABLE_TIMING_OSU, textBytes } from '../testing/fixtures';
import { BeatmapParseError, parseBeatmap, parseBeatmapBytes } from './parse';
import { serializeBeatmap } from './serialize';
import { isSlider, isSpinner, objectEndTime, sliderVelocityAt } from './timing';

describe('parseBeatmap', () => {
  it('reads the sections the cutter needs', () => {
    const beatmap = parseBeatmap(CONSTANT_TEMPO_OSU);
    expect(beatmap.originalMode).toBe(0);
    expect(beatmap.general.audioFilename).toBe('audio.mp3');
    expect(beatmap.general.previewTime).toBe(5000);
    expect(beatmap.editor.bookmarks).toEqual([1000, 6000]);
    expect(beatmap.metadata).toMatchObject({
      title: 'Test Song',
      artist: 'Test Artist',
      creator: 'Tester',
      version: 'Hard',
      beatmapId: 123,
      beatmapSetId: 45,
      tags: ['test', 'fixture'],
    });
    expect(beatmap.difficulty).toMatchObject({
      drainRate: 5,
      circleSize: 4,
      overallDifficulty: 8,
      approachRate: 9,
      sliderMultiplier: 1.4,
    });
    expect(beatmap.events.backgroundPath).toBe('bg.jpg');
    expect(beatmap.events.breaks.map((b) => [b.startTime, b.endTime])).toEqual([[6000, 11000]]);
    expect(beatmap.hitObjects).toHaveLength(4);
  });

  it('accepts a UTF-8 byte order mark and Windows line endings', () => {
    const text = '﻿' + CONSTANT_TEMPO_OSU.replace(/\n/g, '\r\n');
    expect(parseBeatmapBytes(textBytes(text)).hitObjects).toHaveLength(4);
  });

  it('rejects text that is not a .osu file', () => {
    expect(() => parseBeatmap('hello')).toThrow(BeatmapParseError);
    expect(() => parseBeatmap('')).toThrow(BeatmapParseError);
  });
});

/** The parts of a hit object that affect gameplay. */
function gameplayShape(beatmap: Beatmap, object: HitObject) {
  return {
    startTime: object.startTime,
    hitType: object.hitType,
    x: object.startX,
    y: object.startY,
    endTime: objectEndTime(beatmap, object),
    slider: isSlider(object)
      ? {
          curveType: object.path.curveType,
          controlPoints: object.path.controlPoints.map((p) => [p.position.x, p.position.y]),
          length: object.path.expectedDistance,
          repeats: object.repeats,
        }
      : null,
    spinnerEnd: isSpinner(object) ? object.endTime : null,
  };
}

function controlPointTimes(beatmap: Beatmap): number[] {
  return [...new Set(beatmap.controlPoints.allPoints.map((p) => p.startTime))].sort(
    (a, b) => a - b,
  );
}

describe('osu-parsers round trip (decode -> encode -> decode)', () => {
  for (const [name, text] of [
    ['constant tempo', CONSTANT_TEMPO_OSU],
    ['tempo and SV changes', VARIABLE_TIMING_OSU],
  ] as const) {
    describe(name, () => {
      const original = parseBeatmap(text);
      const roundTripped = parseBeatmap(serializeBeatmap(original));

      it('keeps hit objects', () => {
        expect(roundTripped.hitObjects.map((o) => gameplayShape(roundTripped, o))).toEqual(
          original.hitObjects.map((o) => gameplayShape(original, o)),
        );
      });

      it('keeps red points', () => {
        const reds = (b: Beatmap) =>
          b.controlPoints.timingPoints.map((p) => [p.startTime, p.beatLength, p.timeSignature]);
        expect(reds(roundTripped)).toEqual(reds(original));
      });

      it('keeps slider velocity and kiai everywhere (ignoring the extra SV x1 lines)', () => {
        const times = [
          ...controlPointTimes(original),
          ...original.hitObjects.map((o) => o.startTime),
        ];
        for (const t of times) {
          expect(sliderVelocityAt(roundTripped.controlPoints, t), `SV at ${t}`).toBe(
            sliderVelocityAt(original.controlPoints, t),
          );
          expect(roundTripped.controlPoints.effectPointAt(t).kiai, `kiai at ${t}`).toBe(
            original.controlPoints.effectPointAt(t).kiai,
          );
        }
      });

      it('keeps events, bookmarks and metadata', () => {
        expect(roundTripped.events.backgroundPath).toBe(original.events.backgroundPath);
        expect(roundTripped.events.breaks).toEqual(original.events.breaks);
        expect(roundTripped.editor.bookmarks).toEqual(original.editor.bookmarks);
        expect(roundTripped.general.previewTime).toBe(original.general.previewTime);
        expect(roundTripped.metadata.version).toBe(original.metadata.version);
        expect(roundTripped.metadata.beatmapId).toBe(original.metadata.beatmapId);
      });
    });
  }

  it('loses some hit object sample settings without the original lines (library behaviour)', () => {
    // A circle with sample set 3, addition set 2 and custom sample index 1:
    // the custom index is written back as 0. This is why serializeBeatmap takes the original
    // lines (see hit-object-lines.spec.ts for the lossless path).
    const text = CONSTANT_TEMPO_OSU.replace(
      '256,192,1000,5,0,0:0:0:0:',
      '256,192,1000,5,2,3:2:1:40:',
    );
    const lines = serializeBeatmap(parseBeatmap(text)).split(/\r?\n/);
    expect(lines).toContain('256,192,1000,5,2,3:2:0:40:');
  });
});

describe('serializeBeatmap', () => {
  const timingSection = (text: string) => {
    const lines = text.split(/\r?\n/);
    const start = lines.indexOf('[TimingPoints]') + 1;
    const end = lines.findIndex((line, i) => i >= start && (line === '' || line.startsWith('[')));
    return lines.slice(start, end);
  };

  it('writes timing lines like the original file, without extra SV x1 lines', () => {
    expect(timingSection(serializeBeatmap(parseBeatmap(VARIABLE_TIMING_OSU)))).toEqual([
      '1000,500,4,2,0,60,1,0',
      '3000,-50,4,2,0,60,0,1',
      '6000,400,3,2,0,60,1,0',
      '9000,300,4,2,0,60,1,0',
      '9000,-200,4,2,0,60,0,0',
    ]);
  });

  it('does not leak timing state from a previously encoded map', () => {
    // osu-parsers' own encoder keeps SV/kiai/sample state in static fields; encoding the
    // variable map first made the constant map come out at SV x0.5.
    const fresh = serializeBeatmap(parseBeatmap(CONSTANT_TEMPO_OSU));
    serializeBeatmap(parseBeatmap(VARIABLE_TIMING_OSU));
    const afterOther = serializeBeatmap(parseBeatmap(CONSTANT_TEMPO_OSU));
    expect(afterOther).toBe(fresh);
    expect(timingSection(afterOther)).toEqual(['1000,500,4,2,0,60,1,0']);
  });

  it('writes a green line for kiai or sample changes without a red line', () => {
    const text = CONSTANT_TEMPO_OSU.replace(
      '1000,500,4,2,0,60,1,0',
      '1000,500,4,2,0,60,1,0\n2000,-100,4,1,0,80,0,1',
    );
    expect(timingSection(serializeBeatmap(parseBeatmap(text)))).toEqual([
      '1000,500,4,2,0,60,1,0',
      '2000,-100,4,1,0,80,0,1',
    ]);
  });

  it('keeps green points that sit before the first red point', () => {
    const text = CONSTANT_TEMPO_OSU.replace(
      '1000,500,4,2,0,60,1,0',
      '500,-50,4,2,0,60,0,0\n1000,500,4,2,0,60,1,0',
    );
    expect(timingSection(serializeBeatmap(parseBeatmap(text)))).toEqual([
      '500,-50,4,2,0,60,0,0',
      '1000,500,4,2,0,60,1,0',
    ]);
  });

  it('does not write an empty Bookmarks line', () => {
    const text = serializeBeatmap(parseBeatmap(VARIABLE_TIMING_OSU));
    expect(text).not.toMatch(/^Bookmarks:\s*$/m);
    expect(parseBeatmap(text).editor.bookmarks).toEqual([]);
  });
});
