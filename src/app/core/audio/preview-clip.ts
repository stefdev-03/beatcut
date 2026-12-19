import { SectionPlan } from '../cut/plan-section';
import { PcmAudio, practiceAudioWindow, slicePcm } from './slice-pcm';

/** The part of the song a preview plays: the lead-in, then the cut section (without the tail). */
export interface PreviewClip {
  /** Window in original song time, audio offset included. */
  startMs: number;
  endMs: number;
  rate: number;
  /** Length of the lead-in as heard (at `rate`). */
  leadInMs: number;
  /** Length of lead-in plus section as heard (at `rate`). */
  durationMs: number;
}

export function previewClip(plan: SectionPlan, rate = 1, offsetMs = 0): PreviewClip {
  const { section, audioStartMs } = plan;
  return {
    // Like the export: the offset is heard at the new speed, so it covers rate times the song.
    ...practiceAudioWindow(audioStartMs, section.endMs, offsetMs * rate),
    rate,
    leadInMs: Math.round((section.startMs - audioStartMs) / rate),
    durationMs: Math.round((section.endMs - audioStartMs) / rate),
  };
}

export function samePreviewClip(a: PreviewClip | null, b: PreviewClip | null): boolean {
  if (!a || !b) return a === b;
  return (
    a.startMs === b.startMs &&
    a.endMs === b.endMs &&
    a.rate === b.rate &&
    a.leadInMs === b.leadInMs &&
    a.durationMs === b.durationMs
  );
}

/** Cuts the clip out of the decoded song, still at 1x speed. */
export function slicePreview(song: PcmAudio, clip: PreviewClip): PcmAudio {
  return slicePcm(song, { startMs: clip.startMs, endMs: clip.endMs });
}
