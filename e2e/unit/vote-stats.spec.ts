import { test, expect } from '@playwright/test';
import { computeStats } from '../../lib/vote-stats';

/** A revealed Fibonacci round from a list of votes; voter n is called "Pn". */
function round(values: (number | string)[]) {
  const votes = Object.fromEntries(values.map((value, i) => [`u${i}`, { value }]));
  const participants = Object.fromEntries(values.map((_, i) => [`u${i}`, { name: `P${i}`, isHost: i === 0, role: 'voter' as const }]));
  return computeStats({ votes, participants, votesRevealed: true, scaleType: 'fibonacci' });
}

const consensus = (values: (number | string)[]) => round(values)?.summary?.consensus;

test('one outlier in a big team is not a wide spread', () => {
  expect(consensus([...Array(11).fill(5), 21])).toBe('strong'); // 11 of 12 on one card
});

test('agreement bands follow the share on one card or two neighbouring cards', () => {
  expect(consensus([5, 5, 5])).toBe('perfect');
  expect(consensus([3, 5, 5, 5, 5])).toBe('strong'); // all on neighbouring cards
  expect(consensus([3, 5, 5, 13])).toBe('moderate'); // 3 of 4 on neighbours
  expect(consensus([2, 3, 8])).toBe('moderate'); // 2 of 3
  expect(consensus([1, 13])).toBe('wide');
  expect(consensus([1, 5, 13, 34])).toBe('wide');
});

test('"?" and coffee do not count towards agreement', () => {
  expect(consensus([5, 5, '?', '☕'])).toBe('perfect');
  expect(round(['?', '☕'])?.summary).toBeNull();
});

test('suggests a clear favourite, otherwise the higher middle card', () => {
  expect(round([3, 5, 5, 13])?.summary?.suggested).toBe(5);
  expect(round([2, 3, 8])?.summary?.suggested).toBe(3);
  expect(round([3, 8])?.summary?.suggested).toBe(8);
});

test('the distribution includes empty cards inside the range', () => {
  expect(round([2, 8])?.distribution.map((d) => [d.value, d.count])).toEqual([[2, 1], [3, 0], [5, 0], [8, 1]]);
});
