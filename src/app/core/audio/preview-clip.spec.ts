import { planSection } from '../cut/plan-section';
import { previewClip, samePreviewClip, slicePreview } from './preview-clip';

describe('previewClip', () => {
  const spans = [
    { startTime: 5000, endTime: 5000 },
    { startTime: 8000, endTime: 9000 },
  ];
  const section = { startMs: 5000, endMs: 8500 };

  it('covers the lead-in and the expanded section, without the tail', () => {
    expect(previewClip(planSection(spans, section))).toEqual({
      startMs: 3000,
      endMs: 9000,
      rate: 1,
      leadInMs: 2000,
      durationMs: 6000,
    });
  });

  it('gives lengths as heard at the rate, and moves the window by the offset', () => {
    const rate = 2;
    expect(previewClip(planSection(spans, section, { rate }), rate, 10)).toEqual({
      startMs: 1020,
      endMs: 9020,
      rate: 2,
      leadInMs: 2000,
      durationMs: 4000,
    });
  });

  it('has a shorter lead-in when the section is near the start of the song', () => {
    const plan = planSection([{ startTime: 500, endTime: 500 }], { startMs: 500, endMs: 2000 });
    expect(previewClip(plan).leadInMs).toBe(500);
  });

  it('slices the window and compares clips by value', () => {
    const clip = previewClip(planSection(spans, section));
    const song = { sampleRate: 1000, channels: [Float32Array.from({ length: 10_000 }, (_, i) => i)] };
    const [samples] = slicePreview(song, clip).channels;
    expect(samples.length).toBe(6000);
    expect(samples[100]).toBe(3100);
    expect(samePreviewClip(clip, { ...clip })).toBe(true);
    expect(samePreviewClip(clip, { ...clip, rate: 1.5 })).toBe(false);
    expect(samePreviewClip(clip, null)).toBe(false);
  });
});
