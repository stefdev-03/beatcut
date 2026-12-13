/**
 * Formats milliseconds as "mm:ss.mmm" (minutes may grow past two digits).
 * Values are rounded to whole milliseconds; negative values are clamped to 0.
 */
export function formatTime(ms: number): string {
  const total = Number.isFinite(ms) ? Math.max(0, Math.round(ms)) : 0;
  const minutes = Math.floor(total / 60_000);
  const seconds = Math.floor((total % 60_000) / 1000);
  const millis = total % 1000;
  return `${pad(minutes, 2)}:${pad(seconds, 2)}.${pad(millis, 3)}`;
}

/**
 * Formats milliseconds as "mm:ss" (seconds rounded down), e.g. for practice difficulty names.
 * Pass "-" as the separator for file names, where ":" is not allowed.
 */
export function formatClock(ms: number, separator = ':'): string {
  const [minutesAndSeconds] = formatTime(Math.floor(Math.max(0, ms) / 1000) * 1000).split('.');
  return minutesAndSeconds.replace(':', separator);
}

const TIME_PATTERN = /^(\d+):([0-5]?\d)(?:\.(\d{1,3}))?$/;

/**
 * Parses "m:ss", "mm:ss.m", "mm:ss.mmm" (and longer minute counts) into milliseconds.
 * A fraction is read as a decimal: ".5" is 500 ms. Returns null when the text is invalid.
 */
export function parseTime(text: string): number | null {
  const match = TIME_PATTERN.exec(text.trim());
  if (!match) {
    return null;
  }
  const [, minutes, seconds, fraction = ''] = match;
  return Number(minutes) * 60_000 + Number(seconds) * 1000 + Number(fraction.padEnd(3, '0'));
}

function pad(value: number, length: number): string {
  return String(value).padStart(length, '0');
}
