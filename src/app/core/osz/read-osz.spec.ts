import { zipSync } from 'fflate';
import {
  CONSTANT_TEMPO_OSU,
  NON_STANDARD_OSU,
  VARIABLE_TIMING_OSU,
  textBytes,
} from '../testing/fixtures';
import { OszReadError, findFile, normalizePath, readOsz } from './read-osz';

const AUDIO = new Uint8Array([1, 2, 3]);
const IMAGE = new Uint8Array([4, 5]);

function buildOsz(entries: Record<string, Uint8Array>): Uint8Array {
  return zipSync(entries);
}

function readError(bytes: Uint8Array): OszReadError {
  try {
    readOsz(bytes);
  } catch (error) {
    if (error instanceof OszReadError) {
      return error;
    }
    throw error;
  }
  throw new Error('Expected readOsz to throw');
}

describe('readOsz', () => {
  it('lists osu!standard difficulties with their metadata', () => {
    const contents = readOsz(
      buildOsz({
        'Test Artist - Test Song (Tester) [Hard].osu': textBytes(CONSTANT_TEMPO_OSU),
        'audio.mp3': AUDIO,
        'bg.jpg': IMAGE,
      }),
    );
    expect(contents.difficulties).toEqual([
      {
        fileName: 'Test Artist - Test Song (Tester) [Hard].osu',
        title: 'Test Song',
        artist: 'Test Artist',
        creator: 'Tester',
        version: 'Hard',
        beatmapId: 123,
        beatmapSetId: 45,
        objectCount: 4,
        starRating: expect.any(Number),
        lengthMs: 12000,
        audioFile: 'audio.mp3',
        backgroundFile: 'bg.jpg',
      },
    ]);
    expect(contents.skipped).toEqual([]);
    expect(contents.files['audio.mp3']).toEqual(AUDIO);
  });

  it('skips non-standard difficulties and unreadable .osu files', () => {
    const contents = readOsz(
      buildOsz({
        'hard.osu': textBytes(CONSTANT_TEMPO_OSU),
        'insane.osu': textBytes(VARIABLE_TIMING_OSU),
        'mania.osu': textBytes(NON_STANDARD_OSU),
        'broken.osu': textBytes('not a beatmap'),
        'audio.mp3': AUDIO,
      }),
    );
    expect(contents.difficulties.map((d) => d.version)).toEqual(['Hard', 'Insane']);
    expect(contents.skipped).toEqual(
      expect.arrayContaining([
        { fileName: 'mania.osu', reason: 'not-standard' },
        { fileName: 'broken.osu', reason: 'parse-error' },
      ]),
    );
  });

  it('reports missing audio and background as null', () => {
    const [difficulty] = readOsz(
      buildOsz({ 'hard.osu': textBytes(CONSTANT_TEMPO_OSU) }),
    ).difficulties;
    expect(difficulty.audioFile).toBeNull();
    expect(difficulty.backgroundFile).toBeNull();
  });

  it('matches asset names case-insensitively', () => {
    const [difficulty] = readOsz(
      buildOsz({ 'hard.osu': textBytes(CONSTANT_TEMPO_OSU), 'Audio.MP3': AUDIO, 'BG.jpg': IMAGE }),
    ).difficulties;
    expect(difficulty.audioFile).toBe('Audio.MP3');
    expect(difficulty.backgroundFile).toBe('BG.jpg');
  });

  it('ignores folder entries', () => {
    const contents = readOsz(
      buildOsz({ 'hard.osu': textBytes(CONSTANT_TEMPO_OSU), 'sb/': new Uint8Array() }),
    );
    expect(Object.keys(contents.files)).toEqual(['hard.osu']);
  });

  it('rejects a file that is not a ZIP', () => {
    expect(readError(textBytes('definitely not a zip')).code).toBe('not-a-zip');
  });

  it('rejects a ZIP without .osu files', () => {
    expect(readError(buildOsz({ 'audio.mp3': AUDIO })).code).toBe('no-osu-files');
  });

  it('rejects a ZIP with only non-standard difficulties', () => {
    expect(readError(buildOsz({ 'mania.osu': textBytes(NON_STANDARD_OSU) })).code).toBe(
      'no-standard-difficulties',
    );
  });
});

describe('findFile / normalizePath', () => {
  const files = { 'SB/Background.PNG': IMAGE, 'audio.mp3': AUDIO };

  it('normalises slashes, leading "./" and case', () => {
    expect(normalizePath('.\\SB\\Background.PNG')).toBe('sb/background.png');
  });

  it('finds files by the name a .osu file uses', () => {
    expect(findFile(files, 'sb\\background.png')).toBe('SB/Background.PNG');
    expect(findFile(files, 'AUDIO.mp3')).toBe('audio.mp3');
    expect(findFile(files, 'missing.ogg')).toBeNull();
    expect(findFile(files, '')).toBeNull();
  });
});
