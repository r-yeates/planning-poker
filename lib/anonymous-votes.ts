import { randomInt } from 'crypto';

type Votes = Record<string, { value: number | string }>;

/**
 * Drops who cast each vote: the values are shuffled and re-keyed "0", "1", "2"…
 * Server only. Keeps the shape of `votes`, so results and history read it the same way.
 */
export function anonymiseVotes(votes: Votes): Votes {
  const values = Object.values(votes).map(({ value }) => value);
  for (let i = values.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [values[i], values[j]] = [values[j], values[i]];
  }
  return Object.fromEntries(values.map((value, i) => [String(i), { value }]));
}
