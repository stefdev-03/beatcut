import { describe, expect, it } from 'vitest';
import { CENTER_SIZE, ringLayout } from './ring-layout';

describe('ringLayout', () => {
  it('has no ring for zero or one difficulty', () => {
    expect(ringLayout(0)).toEqual([]);
    expect(ringLayout(1)).toEqual([]);
  });

  it('starts at 12 o’clock and goes clockwise', () => {
    const [first, second, third, fourth] = ringLayout(4);
    expect(first.x).toBeCloseTo(50);
    expect(first.y).toBeLessThan(50);
    expect(second.x).toBeGreaterThan(50); // 3 o'clock
    expect(second.y).toBeCloseTo(50);
    expect(third.y).toBeGreaterThan(50); // 6 o'clock
    expect(fourth.x).toBeLessThan(50); // 9 o'clock
  });

  it.each([2, 3, 5, 8, 12, 20, 30])('keeps %i circles apart, clear of the centre and inside the box', (n) => {
    const slots = ringLayout(n);
    expect(slots).toHaveLength(n);
    for (let i = 0; i < n; i++) {
      const a = slots[i];
      const b = slots[(i + 1) % n];
      const fromCentre = Math.hypot(a.x - 50, a.y - 50);
      expect(fromCentre - a.size / 2).toBeGreaterThan(CENTER_SIZE / 2);
      expect(fromCentre + a.size / 2).toBeLessThanOrEqual(50);
      if (n > 2 || i === 0) {
        expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThan(a.size);
      }
    }
  });

  it('colours the first blue and the last purple', () => {
    const slots = ringLayout(6);
    expect(slots[0].hue).toBe(200);
    expect(slots[5].hue).toBe(300);
  });
});
