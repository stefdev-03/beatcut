import { Beatmap } from 'osu-classes';
import { BeatmapDecoder } from 'osu-parsers';

/** Thrown when text cannot be read as a `.osu` file. */
export class BeatmapParseError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'BeatmapParseError';
  }
}

const HEADER = /^\s*osu file format v\d+/;

/**
 * Decodes `.osu` text into a beatmap (string API only, no file system).
 * Hit object end times are calculated by the library during decoding.
 */
export function parseBeatmap(text: string): Beatmap {
  const clean = text.replace(/^﻿/, '');
  if (!HEADER.test(clean)) {
    throw new BeatmapParseError('Missing "osu file format" header.');
  }
  try {
    return new BeatmapDecoder().decodeFromString(clean);
  } catch (error) {
    throw new BeatmapParseError('Could not decode the .osu file.', { cause: error });
  }
}

/** Decodes `.osu` file bytes (UTF-8). */
export function parseBeatmapBytes(bytes: Uint8Array): Beatmap {
  return parseBeatmap(new TextDecoder('utf-8').decode(bytes));
}
