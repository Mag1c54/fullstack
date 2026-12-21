import { buildPaginationMeta, calculateSkip } from './pagination.js';

describe('pagination helpers', () => {
  it('builds metadata for a middle page', () => {
    expect(buildPaginationMeta(2, 10, 35)).toEqual({
      page: 2,
      limit: 10,
      total: 35,
      totalPages: 4,
      hasNextPage: true,
      hasPreviousPage: true,
    });
  });

  it('handles an empty result set', () => {
    expect(buildPaginationMeta(1, 20, 0)).toEqual({
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPreviousPage: false,
    });
  });

  it('calculates the SQL offset', () => {
    expect(calculateSkip(1, 10)).toBe(0);
    expect(calculateSkip(3, 25)).toBe(50);
  });
});
