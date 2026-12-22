import { test, expect } from '@playwright/test';
import { anonymiseVotes } from '../../lib/anonymous-votes';

const votes = { alice: { value: 3 }, bob: { value: 8 }, carol: { value: '?' }, dave: { value: 8 } };

test('keeps every value but no voter ids', () => {
  const result = anonymiseVotes(votes);
  expect(Object.keys(result)).toEqual(['0', '1', '2', '3']);
  expect(Object.values(result).map((v) => String(v.value)).sort()).toEqual(['3', '8', '8', '?']);
  expect(anonymiseVotes({})).toEqual({});
});

test('the order does not follow the order the votes came in', () => {
  const firsts = new Set(Array.from({ length: 200 }, () => anonymiseVotes(votes)['0'].value));
  expect(firsts).toEqual(new Set([3, 8, '?']));
});
