import { test, expect } from '@playwright/test';
import { withoutVoter } from '../../lib/forget-voter';

test('withoutVoter drops one person from every round and keeps the estimates', () => {
  const history = [
    { votes: { ana: { value: 3 }, bo: { value: 5 } }, voterNames: { ana: 'Ana', bo: 'Bo' }, finalEstimate: 5 },
    { votes: { '0': { value: 8 } }, finalEstimate: 8 }, // anonymous
  ];
  expect(withoutVoter(history, 'ana')).toEqual([
    { votes: { bo: { value: 5 } }, voterNames: { bo: 'Bo' }, finalEstimate: 5 },
    history[1],
  ]);
  expect(history[0].votes).toHaveProperty('ana'); // the original is untouched
});

test('withoutVoter returns null when there is nothing to change', () => {
  expect(withoutVoter(undefined, 'ana')).toBeNull();
  expect(withoutVoter([{ votes: { '0': { value: 8 } } }], 'ana')).toBeNull();
});
