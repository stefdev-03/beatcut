import { expandSection } from './expand-section';

describe('expandSection', () => {
  const spans = [
    { startTime: 1000, endTime: 1000 }, // circle
    { startTime: 1500, endTime: 2500 }, // slider
    { startTime: 4000, endTime: 5000 }, // spinner
  ];

  it('leaves a section alone when no object crosses its edges', () => {
    expect(expandSection(spans, { startMs: 1200, endMs: 3000 })).toEqual({
      startMs: 1200,
      endMs: 3000,
    });
  });

  it('moves the start back to a slider that is still going', () => {
    expect(expandSection(spans, { startMs: 2000, endMs: 3000 }).startMs).toBe(1500);
  });

  it('moves the end forward to the end of a spinner', () => {
    expect(expandSection(spans, { startMs: 3000, endMs: 4500 }).endMs).toBe(5000);
  });

  it('extends to the end of an object that starts exactly at the end', () => {
    expect(expandSection(spans, { startMs: 3000, endMs: 4000 }).endMs).toBe(5000);
  });

  it('does not expand for objects that only touch the start', () => {
    expect(expandSection(spans, { startMs: 2500, endMs: 3000 }).startMs).toBe(2500);
  });

  it('repeats until stable', () => {
    // Moving the end to 3000 catches a second slider that runs to 4000.
    const chained = [
      { startTime: 1000, endTime: 3000 },
      { startTime: 2900, endTime: 4000 },
    ];
    expect(expandSection(chained, { startMs: 500, endMs: 2000 })).toEqual({
      startMs: 500,
      endMs: 4000,
    });
  });
});
