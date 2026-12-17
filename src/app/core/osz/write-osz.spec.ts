import { unzipSync, zipSync } from 'fflate';
import { WAV_HEADER_BYTES } from '../audio/encode-wav';
import { parseBeatmapSource } from '../beatmap/parse';
import { cutBeatmap } from '../cut/cut-beatmap';
import { CONSTANT_TEMPO_OSU, VARIABLE_TIMING_OSU, textBytes } from '../testing/fixtures';
import { readOsz } from './read-osz';
import {
  buildPracticeOsz,
  createExportJob,
  customSampleFiles,
  ExportStage,
  practiceOszFileName,
  practiceOsuFileName,
  sanitizeFileName,
  selectPracticeAssets,
  writeOsz,
} from './write-osz';

const bytes = (...values: number[]) => new Uint8Array(values);

/** A set with one osu!standard difficulty plus every kind of extra file. */
const ORIGINAL_SET = {
  'Test Artist - Test Song (Tester) [Hard].osu': textBytes(CONSTANT_TEMPO_OSU),
  'Other [Easy].osu': textBytes(VARIABLE_TIMING_OSU),
  'audio.mp3': bytes(1, 1, 1),
  'bg.jpg': bytes(2),
  'video.mp4': bytes(3),
  'Test Song.osb': bytes(4),
  'sb/sprite.png': bytes(5),
  'soft-hitclap.wav': bytes(6),
  'normal-hitwhistle2.ogg': bytes(7),
  'drum-sliderslide.wav': bytes(8),
  'sb/soft-hitclap.wav': bytes(9),
  'custom-boom.wav': bytes(10),
  'unused.wav': bytes(11),
};

describe('writeOsz', () => {
  it('produces a ZIP that unzips to the same files', () => {
    const entries = { 'a.osu': textBytes('hello'), 'bg.jpg': bytes(1, 2, 3), 'sub/x.wav': bytes(4) };
    const unzipped = unzipSync(writeOsz(entries));
    expect(Object.keys(unzipped).sort()).toEqual(Object.keys(entries).sort());
    for (const [path, data] of Object.entries(entries)) {
      expect(Array.from(unzipped[path])).toEqual(Array.from(data));
    }
  });
});

describe('customSampleFiles', () => {
  it('reads the file name of each object type from the right field', () => {
    expect(
      customSampleFiles([
        '256,192,1000,5,0,0:0:0:0:boom.wav',
        '100,100,1500,2,0,L|240:100,2,140,2|0|0,0:0|0:0|0:0,0:0:0:70:slide.ogg',
        '256,192,4000,12,0,5000,0:0:0:0:spin.mp3',
        '256,192,6000,1,0,0:0:0:0:',
        '256,192,7000,1,0',
        '256,192,8000,1,0,0:0:0:0:notes.txt',
        '256,192,9000,1,0,0:0:0:0:boom.wav',
      ]),
    ).toEqual(['boom.wav', 'slide.ogg', 'spin.mp3']);
  });
});

describe('selectPracticeAssets', () => {
  it('keeps the background and hitsounds and drops song, video, storyboard and other files', () => {
    const assets = selectPracticeAssets(ORIGINAL_SET, {
      backgroundFile: 'bg.jpg',
      hitObjectLines: ['256,192,1000,5,0,0:0:0:0:Custom-Boom.wav'],
      songFiles: ['audio.mp3'],
    });
    expect(Object.keys(assets).sort()).toEqual([
      'bg.jpg',
      'custom-boom.wav',
      'drum-sliderslide.wav',
      'normal-hitwhistle2.ogg',
      'soft-hitclap.wav',
    ]);
    expect(assets['bg.jpg']).toBe(ORIGINAL_SET['bg.jpg']);
  });

  it('never copies song audio, even if it looks like a hitsound', () => {
    const assets = selectPracticeAssets(
      { 'soft-hitnormal.ogg': bytes(1) },
      { backgroundFile: null, hitObjectLines: null, songFiles: ['SOFT-HITNORMAL.ogg'] },
    );
    expect(assets).toEqual({});
  });
});

describe('file names', () => {
  it('sanitizes characters that are not allowed in file names', () => {
    expect(sanitizeFileName('a:b/c\\d*e?f"g<h>i|j')).toBe('a-b-c-d-e-f-g-h-i-j');
    expect(sanitizeFileName('  name.  ')).toBe('name');
    expect(sanitizeFileName('tab\there')).toBe('tab here');
    expect(sanitizeFileName('...')).toBe('beatmap');
  });

  it('names the .osz after artist, title and section', () => {
    expect(
      practiceOszFileName('Camellia', 'Flamewall?', [{ startMs: 98_658, endMs: 203_478 }]),
    ).toBe('Camellia - Flamewall- (Practice 01-38 to 03-23).osz');
    expect(
      practiceOszFileName('Camellia', 'Flamewall', [
        { startMs: 98_658, endMs: 203_478, rate: 1.5 },
        { startMs: 0, endMs: 10_000 },
      ]),
    ).toBe('Camellia - Flamewall (Practice 01-38 to 03-23 1.5x, 00-00 to 00-10).osz');
  });

  it('names the .osu like osu! does, without the colons of the practice version', () => {
    const cut = cutBeatmap(parseBeatmapSource(CONSTANT_TEMPO_OSU), { startMs: 1000, endMs: 5000 });
    expect(practiceOsuFileName(cut)).toBe(
      'Test Artist - Test Song (Tester) [Hard [Practice 00-01–00-05]].osu',
    );
  });
});

describe('createExportJob + buildPracticeOsz', () => {
  const contents = readOsz(zipSync(ORIGINAL_SET));
  const hard = contents.difficulties.find((d) => d.version === 'Hard');
  if (!hard) {
    throw new Error('fixture difficulty missing');
  }
  const source = parseBeatmapSource(CONSTANT_TEMPO_OSU);
  const cut = cutBeatmap(source, { startMs: 1000, endMs: 5000 }, { leadInMs: 1000 });
  const audio = { sampleRate: 1000, channels: [new Float32Array(5000), new Float32Array(5000)] };
  const job = createExportJob({
    files: contents.files,
    cuts: [cut],
    backgroundFile: hard.backgroundFile,
    songFiles: contents.difficulties.flatMap((d) => (d.audioFile ? [d.audioFile] : [])),
    audio: [audio],
  });

  it('builds a .osz with the new .osu, practice.wav, background and hitsounds only', () => {
    const stages: ExportStage[] = [];
    const files = unzipSync(buildPracticeOsz(job, (stage) => stages.push(stage)));

    expect(stages).toEqual(['encoding-audio', 'packaging']);
    expect(Object.keys(files).sort()).toEqual([
      'Test Artist - Test Song (Tester) [Hard [Practice 00-01–00-05]].osu',
      'bg.jpg',
      'drum-sliderslide.wav',
      'normal-hitwhistle2.ogg',
      'practice.wav',
      'soft-hitclap.wav',
    ]);
    expect(files['practice.wav'].byteLength).toBe(WAV_HEADER_BYTES + 5000 * 2 * 2);
    expect(job.oszFileName).toBe('Test Artist - Test Song (Practice 00-01 to 00-05).osz');
  });

  it('puts several cuts in one .osz, each with its own audio file', () => {
    const first = cutBeatmap(source, { startMs: 1000, endMs: 3000 }, { audioFileName: 'practice-1.wav' });
    const second = cutBeatmap(source, { startMs: 4000, endMs: 5000 }, { audioFileName: 'practice-2.wav' });
    const sliced = () => ({ sampleRate: 1000, channels: [new Float32Array(100)] });
    const multi = createExportJob({
      files: contents.files,
      cuts: [first, second],
      backgroundFile: hard.backgroundFile,
      songFiles: ['audio.mp3'],
      audio: [sliced(), sliced()],
    });
    const reread = readOsz(buildPracticeOsz(multi));
    expect(reread.difficulties.map((d) => [d.version, d.audioFile]).sort()).toEqual([
      ['Hard [Practice 00:01–00:03]', 'practice-1.wav'],
      ['Hard [Practice 00:04–00:05]', 'practice-2.wav'],
    ]);
    expect(reread.files['practice-1.wav']).toBeDefined();
    expect(reread.files['practice-2.wav']).toBeDefined();
    expect(multi.oszFileName).toBe('Test Artist - Test Song (Practice 00-01 to 00-03, 00-04 to 00-05).osz');
  });

  it('writes a .osu that uses practice.wav, keeps the background and reads back as osu!standard', () => {
    const files = unzipSync(buildPracticeOsz(job));
    const reread = readOsz(zipSync(files));
    expect(reread.difficulties).toHaveLength(1);
    const [practice] = reread.difficulties;
    expect(practice.version).toBe('Hard [Practice 00:01–00:05]');
    expect(practice.audioFile).toBe('practice.wav');
    expect(practice.backgroundFile).toBe('bg.jpg');
    expect(practice.objectCount).toBe(cut.objectCount);
    expect(new TextDecoder().decode(files[job.difficulties[0].osuFileName])).not.toContain('video.mp4');
  });
});
