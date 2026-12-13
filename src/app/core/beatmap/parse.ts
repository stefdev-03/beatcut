import { Beatmap } from 'osu-classes';
import { BeatmapDecoder } from 'osu-parsers';
import { readHitObjectLines } from './hit-object-lines';

/** Thrown when text cannot be read as a `.osu` file. */
export class BeatmapParseError extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'BeatmapParseError';
  }
}

/**
 * A decoded beatmap plus the original [HitObjects] lines.
 * `hitObjectLines[i]` is the line of `beatmap.hitObjects[i]`, or the whole list is null if the
 * lines could not be matched to the decoded objects one to one.
 */
export interface ParsedBeatmap {
  beatmap: Beatmap;
  hitObjectLines: readonly string[] | null;
}

const HEADER = /^\s*osu file format v\d+/;

/**
 * Decodes `.osu` text into a beatmap (string API only, no file system).
 * Hit object end times are calculated by the library during decoding.
 */
export function parseBeatmap(text: string): Beatmap {
  const clean = stripBom(text);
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
  return parseBeatmap(decodeText(bytes));
}

/** Decodes `.osu` text and keeps its original hit object lines (needed for cutting). */
export function parseBeatmapSource(text: string): ParsedBeatmap {
  const beatmap = parseBeatmap(text);
  return { beatmap, hitObjectLines: readHitObjectLines(stripBom(text), beatmap.hitObjects) };
}

export function parseBeatmapSourceBytes(bytes: Uint8Array): ParsedBeatmap {
  return parseBeatmapSource(decodeText(bytes));
}

function decodeText(bytes: Uint8Array): string {
  return new TextDecoder('utf-8').decode(bytes);
}

function stripBom(text: string): string {
  return text.replace(/^﻿/, '');
}
