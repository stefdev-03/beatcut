/** Position and size of one difficulty circle around the centre circle, in % of the ring's width. */
export interface RingSlot {
  /** Centre of the circle, % from the left edge. */
  x: number;
  /** Centre of the circle, % from the top edge. */
  y: number;
  /** Diameter, % of the ring's width. */
  size: number;
  /** Hue for the difficulty colour, easiest (blue) to hardest (purple). */
  hue: number;
}

/** Diameter of the centre circle, % of the ring's width. */
export const CENTER_SIZE = 50;
/** Space between the centre circle and the small circles, and between neighbours. */
const GAP = 4;
const MAX_SIZE = 18;
const MIN_SIZE = 6;

/**
 * Lays out `count` circles evenly around the centre circle, first one at 12 o'clock, then clockwise.
 * Circles shrink when there are many so neighbours never overlap. One difficulty gets no ring.
 */
export function ringLayout(count: number): RingSlot[] {
  if (count < 2) {
    return [];
  }
  const sin = Math.sin(Math.PI / count);
  const inner = CENTER_SIZE / 2 + GAP;
  // Neighbours on an orbit of radius r = inner + d/2 are 2r·sin(π/n) apart; keep d + GAP below that.
  const fit = sin >= 1 ? MAX_SIZE : (2 * inner * sin - GAP) / (1 - sin);
  const size = Math.max(MIN_SIZE, Math.min(MAX_SIZE, fit));
  const radius = inner + size / 2;
  return Array.from({ length: count }, (_, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / count;
    const t = i / (count - 1);
    return {
      x: 50 + radius * Math.cos(angle),
      y: 50 + radius * Math.sin(angle),
      size,
      // 200 (blue) → green → yellow → red → 300 (purple), like osu!'s difficulty colours.
      hue: (((200 - t * 260) % 360) + 360) % 360,
    };
  });
}
