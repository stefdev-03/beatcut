import { unzipSync, zipSync } from 'fflate';
import { WAV_HEADER_BYTES } from '../audio/encode-wav';
import { parseBeatmapSource } from '../beatmap/parse';
import { cutBeatmap } from '../cut/cut-beatmap';
import { CONSTANT_TEMPO_OSU, VARIABLE_TIMING_OSU, textBytes } from '../testing/fixtures';
import { readOsz } from './read-osz';
import {
  assignAudioFileNames,
  buildPracticeOsz,
  createExportJob,
  customSampleFiles,
  disambiguateDifficultyNames,
  ExportProgress,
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

  it('uses a compact .osz name for 3+ sections or very long titles, well under 255 characters', () => {
    const twelve = Array.from({ length: 12 }, (_, i) => ({
      startMs: i * 10_000,
      endMs: i * 10_000 + 5_000,
    }));
    expect(practiceOszFileName('Camellia', 'Flamewall', twelve)).toBe(
      'Camellia - Flamewall (Practice - 12 difficulties).osz',
    );

    const longArtist = 'A'.repeat(120);
    const longTitle = 'B'.repeat(120);
    const longTwo = practiceOszFileName(longArtist, longTitle, [
      { startMs: 0, endMs: 10_000 },
      { startMs: 10_000, endMs: 20_000 },
    ]);
    expect(longTwo).toContain('(Practice - 2 difficulties).osz');
    expect(longTwo.length).toBeLessThan(200);

    const longTwelve = practiceOszFileName(longArtist, longTitle, twelve);
    expect(longTwelve).toContain('(Practice - 12 difficulties).osz');
    expect(longTwelve.length).toBeLessThan(200);
  });

  it('names the .osu like osu! does, without the colons of the practice version', () => {
    const cut = cutBeatmap(parseBeatmapSource(CONSTANT_TEMPO_OSU), { startMs: 1000, endMs: 5000 });
    expect(practiceOsuFileName(cut)).toBe(
      'Test Artist - Test Song (Tester) [Hard [Practice 00-01–00-05]].osu',
    );
  });

  it('disambiguates colliding .osu Versions and filenames without mutating input cuts', () => {
    const source = parseBeatmapSource(CONSTANT_TEMPO_OSU);
    // Two distinct cuts that both format to 00:01–00:05.
    const a = cutBeatmap(source, { startMs: 1000, endMs: 5000 });
    const b = cutBeatmap(source, { startMs: 1400, endMs: 5000 });
    expect(a.beatmap.metadata.version).toBe(b.beatmap.metadata.version);

    const resolved = disambiguateDifficultyNames([a, b]);
    expect(resolved[0].beatmap.metadata.version).toBe('Hard [Practice 00:01–00:05]');
    expect(resolved[1].beatmap.metadata.version).toBe('Hard [Practice 00:01–00:05] (2)');
    expect(practiceOsuFileName(resolved[0])).not.toBe(practiceOsuFileName(resolved[1]));
    // Original cut was not mutated.
    expect(b.beatmap.metadata.version).toBe('Hard [Practice 00:01–00:05]');
  });

  it('deduplicates audio filenames by window, rate and offset', () => {
    const shared = assignAudioFileNames([
      { audioStartMs: 0, audioEndMs: 5000, rate: 1 },
      { audioStartMs: 0, audioEndMs: 5000, rate: 1 },
    ]);
    expect(shared).toEqual({ fileNames: ['practice.wav', 'practice.wav'], uniqueCount: 1 });

    const mixed = assignAudioFileNames([
      { audioStartMs: 0, audioEndMs: 5000, rate: 1 },
      { audioStartMs: 0, audioEndMs: 5000, rate: 1.2 },
      { audioStartMs: 0, audioEndMs: 5000, rate: 1 },
    ]);
    expect(mixed).toEqual({
      fileNames: ['practice-1.wav', 'practice-2.wav', 'practice-1.wav'],
      uniqueCount: 2,
    });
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
  const makeAudio = (len = 5000) => ({
    sampleRate: 1000,
    channels: [new Float32Array(len), new Float32Array(len)],
  });
  const makeSingleJob = () =>
    createExportJob({
      files: contents.files,
      cuts: [cut],
      backgroundFile: hard.backgroundFile,
      songFiles: contents.difficulties.flatMap((d) => (d.audioFile ? [d.audioFile] : [])),
      audioClips: [{ fileName: 'practice.wav', audio: makeAudio(), rate: cut.rate }],
    });

  it('builds a .osz with the new .osu, practice.wav, background and hitsounds only', () => {
    const progress: ExportProgress[] = [];
    const job = makeSingleJob();
    const files = unzipSync(buildPracticeOsz(job, (p) => progress.push(p)));

    expect(progress).toEqual([
      { stage: 'encoding-audio', current: 1, total: 1 },
      { stage: 'packaging' },
    ]);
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
      audioClips: [
        { fileName: 'practice-1.wav', audio: sliced(), rate: first.rate },
        { fileName: 'practice-2.wav', audio: sliced(), rate: second.rate },
      ],
    });
    const progress: ExportProgress[] = [];
    const reread = readOsz(buildPracticeOsz(multi, (p) => progress.push(p)));
    expect(progress).toEqual([
      { stage: 'encoding-audio', current: 1, total: 2 },
      { stage: 'encoding-audio', current: 2, total: 2 },
      { stage: 'packaging' },
    ]);
    expect(reread.difficulties.map((d) => [d.version, d.audioFile]).sort()).toEqual([
      ['Hard [Practice 00:01–00:03]', 'practice-1.wav'],
      ['Hard [Practice 00:04–00:05]', 'practice-2.wav'],
    ]);
    expect(reread.files['practice-1.wav']).toBeDefined();
    expect(reread.files['practice-2.wav']).toBeDefined();
    expect(multi.oszFileName).toBe('Test Artist - Test Song (Practice 00-01 to 00-03, 00-04 to 00-05).osz');
  });

  it('packages 12 difficulties with disambiguated names and distinct clips into a valid .osz', () => {
    const cuts = Array.from({ length: 12 }, (_, i) =>
      cutBeatmap(
        source,
        { startMs: 1000, endMs: 5000 },
        { audioFileName: `practice-${i + 1}.wav`, settings: { approachRate: 5 + i * 0.4 } },
      ),
    );
    const audioClips = cuts.map((c, i) => ({
      fileName: `practice-${i + 1}.wav`,
      audio: { sampleRate: 1000, channels: [new Float32Array(100)] },
      rate: c.rate,
    }));
    const job = createExportJob({
      files: contents.files,
      cuts,
      backgroundFile: hard.backgroundFile,
      songFiles: ['audio.mp3'],
      audioClips,
    });
    expect(job.oszFileName).toBe('Test Artist - Test Song (Practice - 12 difficulties).osz');
    const reread = readOsz(buildPracticeOsz(job));
    expect(reread.difficulties).toHaveLength(12);
    expect(new Set(reread.difficulties.map((d) => d.version)).size).toBe(12);
  });

  it('writes a .osu that uses practice.wav, keeps the background and reads back as osu!standard', () => {
    const job = makeSingleJob();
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
