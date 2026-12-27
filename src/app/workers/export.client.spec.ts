import { unzipSync, zipSync } from 'fflate';
import { WAV_HEADER_BYTES } from '../core/audio/encode-wav';
import { parseBeatmapSource } from '../core/beatmap/parse';
import { cutBeatmap } from '../core/cut/cut-beatmap';
import { readOsz } from '../core/osz/read-osz';
import { CONSTANT_TEMPO_OSU, textBytes } from '../core/testing/fixtures';
import { ExportClientProgress, exportPracticeMap, OSZ_MIME_TYPE } from './export.client';

async function blobBytes(blob: Blob): Promise<Uint8Array> {
  return new Uint8Array(await blob.arrayBuffer());
}

describe('exportPracticeMap (main-thread fallback)', () => {
  const contents = readOsz(
    zipSync({ 'hard.osu': textBytes(CONSTANT_TEMPO_OSU), 'audio.mp3': new Uint8Array(3) }),
  );
  const source = parseBeatmapSource(CONSTANT_TEMPO_OSU);
  const cut = cutBeatmap(source, { startMs: 1000, endMs: 5000 });
  // 1 kHz song, 13 s long; sample i holds i / 100000 so the slice start can be checked.
  const song = {
    sampleRate: 1000,
    channels: [Float32Array.from({ length: 13_000 }, (_, i) => i / 100_000)],
  };

  it('slices the audio window, applies the offset and returns a named .osz blob', async () => {
    const progress: ExportClientProgress[] = [];
    const result = await exportPracticeMap(
      {
        files: contents.files,
        cuts: [cut],
        backgroundFile: null,
        songFiles: ['audio.mp3'],
        song,
        offsetMs: 100,
      },
      (p) => progress.push(p),
    );

    expect(progress).toEqual([
      { stage: 'slicing-audio' },
      { stage: 'encoding-audio', current: 1, total: 1 },
      { stage: 'packaging' },
    ]);
    expect(result.fileName).toBe('Test Artist - Test Song (Practice 00-01 to 00-05).osz');
    expect(result.blob.type).toBe(OSZ_MIME_TYPE);

    const files = unzipSync(await blobBytes(result.blob));
    expect(Object.keys(files).sort()).toEqual([
      'Test Artist - Test Song (Tester) [Hard [Practice 00-01–00-05]].osu',
      'practice.wav',
    ]);
    const wav = files['practice.wav'];
    const frames = (cut.audioEndMs - cut.audioStartMs) * (song.sampleRate / 1000);
    expect(wav.byteLength).toBe(WAV_HEADER_BYTES + frames * 2);
    // First sample after the 10 ms fade comes from (audioStart + offset + 10 ms).
    const samples = new Int16Array(wav.slice(WAV_HEADER_BYTES).buffer);
    const expected = Math.round(((cut.audioStartMs + 100 + 10) / 100_000) * 0x7fff);
    expect(samples[10]).toBe(expected);
    // The song passed in is not detached or changed.
    expect(song.channels[0].length).toBe(13_000);
  });

  it('deduplicates 3 difficulties sharing the same window & rate into 1 practice.wav', async () => {
    const cuts = [
      cutBeatmap(source, { startMs: 1000, endMs: 5000 }, { settings: { approachRate: 8 }, versionLabel: 'AR8' }),
      cutBeatmap(source, { startMs: 1000, endMs: 5000 }, { settings: { approachRate: 9 }, versionLabel: 'AR9' }),
      cutBeatmap(source, { startMs: 1000, endMs: 5000 }, { settings: { approachRate: 10 }, versionLabel: 'AR10' }),
    ];
    const progress: ExportClientProgress[] = [];
    const result = await exportPracticeMap(
      {
        files: contents.files,
        cuts,
        backgroundFile: null,
        songFiles: ['audio.mp3'],
        song,
      },
      (p) => progress.push(p),
    );

    expect(progress).toEqual([
      { stage: 'slicing-audio' },
      { stage: 'encoding-audio', current: 1, total: 1 },
      { stage: 'packaging' },
    ]);
    const files = unzipSync(await blobBytes(result.blob));
    const wavFiles = Object.keys(files).filter((f) => f.endsWith('.wav'));
    const osuFiles = Object.keys(files).filter((f) => f.endsWith('.osu'));
    expect(wavFiles).toEqual(['practice.wav']);
    expect(osuFiles).toHaveLength(3);

    const reread = readOsz(await blobBytes(result.blob));
    expect(reread.difficulties).toHaveLength(3);
    expect(reread.difficulties.every((d) => d.audioFile === 'practice.wav')).toBe(true);
  });
});
