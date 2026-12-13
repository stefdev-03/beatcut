import { formatClock, formatTime, parseTime } from './time-format';

describe('formatTime', () => {
  it('formats milliseconds as mm:ss.mmm', () => {
    expect(formatTime(0)).toBe('00:00.000');
    expect(formatTime(1)).toBe('00:00.001');
    expect(formatTime(61_234)).toBe('01:01.234');
    expect(formatTime(599_999)).toBe('09:59.999');
  });

  it('lets minutes grow past two digits', () => {
    expect(formatTime(100 * 60_000 + 5_000)).toBe('100:05.000');
  });

  it('rounds to whole milliseconds and clamps invalid values to 0', () => {
    expect(formatTime(1234.6)).toBe('00:01.235');
    expect(formatTime(-50)).toBe('00:00.000');
    expect(formatTime(Number.NaN)).toBe('00:00.000');
  });
});

describe('formatClock', () => {
  it('formats mm:ss with seconds rounded down', () => {
    expect(formatClock(0)).toBe('00:00');
    expect(formatClock(61_999)).toBe('01:01');
    expect(formatClock(754_321)).toBe('12:34');
  });

  it('accepts a separator for file names', () => {
    expect(formatClock(61_000, '-')).toBe('01-01');
  });
});

describe('parseTime', () => {
  it('parses mm:ss.mmm', () => {
    expect(parseTime('01:01.234')).toBe(61_234);
    expect(parseTime('00:00.000')).toBe(0);
  });

  it('accepts short forms and treats the fraction as a decimal', () => {
    expect(parseTime('1:05')).toBe(65_000);
    expect(parseTime('0:01.5')).toBe(1_500);
    expect(parseTime('0:01.05')).toBe(1_050);
    expect(parseTime('  02:00.000 ')).toBe(120_000);
  });

  it('rejects invalid text', () => {
    for (const text of ['', 'abc', '1:60', '1:5.1234', '-1:00', '1.5', '1:00.']) {
      expect(parseTime(text), text).toBeNull();
    }
  });

  it('round-trips with formatTime', () => {
    for (const ms of [0, 999, 1000, 59_999, 60_000, 754_321]) {
      expect(parseTime(formatTime(ms))).toBe(ms);
    }
  });
});
