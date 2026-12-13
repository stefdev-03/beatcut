import { densityBins } from './density';

describe('densityBins', () => {
  it('counts objects per equal-width bin', () => {
    expect(densityBins([0, 100, 999, 1000, 2500, 3999], 4000, 4)).toEqual([3, 1, 1, 1]);
  });

  it('puts times outside the song into the first or last bin', () => {
    expect(densityBins([-10, 4000, 5000], 4000, 4)).toEqual([1, 0, 0, 2]);
  });

  it('returns empty bins for no objects', () => {
    expect(densityBins([], 1000, 3)).toEqual([0, 0, 0]);
  });

  it('handles zero or invalid sizes without throwing', () => {
    expect(densityBins([100], 0, 3)).toEqual([0, 0, 0]);
    expect(densityBins([100], 1000, 0)).toEqual([]);
    expect(densityBins([Number.NaN, 100], 1000, 2)).toEqual([1, 0]);
  });
});
